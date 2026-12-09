import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DriftDatabase,
  applyMessageAck,
  applyReactionUpdate,
  ensureLocalIdentity,
  upsertGroupConversation,
  upsertIncomingMessage,
} from '../../src/db/database';
import {
  buildSyncHelloForPeer,
  computeMissingSyncBatches,
} from '../../src/network/syncEngine';
import { makeDirectConversationId } from '../../shared/protocol';

describe('IndexedDB Persistence, Deduplication, CRDT Merge & Group Sync', () => {
  let dbA: DriftDatabase;
  let dbB: DriftDatabase;
  let dbC: DriftDatabase;

  const peerA = '11111111-1111-4111-8111-111111111111';
  const peerB = '22222222-2222-4222-8222-222222222222';
  const peerC = '33333333-3333-4333-8333-333333333333';

  beforeEach(async () => {
    dbA = new DriftDatabase(`TestDB_A_${Math.random()}`);
    dbB = new DriftDatabase(`TestDB_B_${Math.random()}`);
    dbC = new DriftDatabase(`TestDB_C_${Math.random()}`);
    await dbA.open();
    await dbB.open();
    await dbC.open();
  });

  it('persists independent UUID identity per device database', async () => {
    const id1 = await ensureLocalIdentity(dbA);
    const id2 = await ensureLocalIdentity(dbA);
    expect(id1.peerId).toBe(id2.peerId);

    const other = await ensureLocalIdentity(dbB);
    expect(other.peerId).not.toBe(id1.peerId);
  });

  it('deduplicates incoming messages and merges reactions & monotonic receipts without losing state', async () => {
    const convId = makeDirectConversationId(peerA, peerB);
    await dbA.conversations.put({
      id: convId,
      type: 'direct',
      title: 'Peer B',
      avatarColor: '#007AFF',
      participantIds: [peerA, peerB],
      epoch: 1,
      createdAt: 1000,
      updatedAt: 1000,
      lastMessageText: '',
      lastMessageAt: 0,
      unreadCount: 0,
      pinned: false,
      muted: false,
    });

    const msgId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const payload = {
      id: msgId,
      conversationId: convId,
      conversationType: 'direct' as const,
      senderId: peerA,
      senderName: 'Peer A',
      kind: 'text' as const,
      text: 'Hello over WebRTC!',
      createdAt: 2000,
      lamport: 2,
      reactions: {},
    };

    const first = await upsertIncomingMessage(payload, peerA, { database: dbA });
    const duplicate = await upsertIncomingMessage(payload, peerA, { database: dbA });
    expect(first.inserted).toBe(true);
    expect(duplicate.inserted).toBe(false);
    expect(await dbA.messages.count()).toBe(1);

    // Out-of-order reaction CRDT merge: newer 'add' wins over older 'remove'
    await applyReactionUpdate(
      { messageId: msgId, emoji: '❤️', peerId: peerB, action: 'add', at: 5000 },
      dbA
    );
    await applyReactionUpdate(
      { messageId: msgId, emoji: '❤️', peerId: peerB, action: 'remove', at: 4000 },
      dbA
    );
    const afterReact = await dbA.messages.get(msgId);
    expect(afterReact?.reactions['❤️']).toEqual([peerB]);

    // Monotonic receipts: read cannot regress to delivered
    await applyMessageAck({ messageIds: [msgId], status: 'read', byPeerId: peerB }, dbA);
    await applyMessageAck({ messageIds: [msgId], status: 'delivered', byPeerId: peerB }, dbA);
    const afterAck = await dbA.messages.get(msgId);
    expect(afterAck?.status).toBe('read');
  });

  it('reconciles missed group messages to an offline member via another group member (gossip sync)', async () => {
    const groupId = 'gggggggg-gggg-4ggg-8ggg-gggggggggggg';
    const groupState = {
      groupId,
      name: 'Project Team',
      adminId: peerA,
      participantIds: [peerA, peerB, peerC],
      participantProfiles: {
        [peerA]: { peerId: peerA, displayName: 'Alice', avatarColor: '#007AFF' },
        [peerB]: { peerId: peerB, displayName: 'Bob', avatarColor: '#34C759' },
        [peerC]: { peerId: peerC, displayName: 'Charlie', avatarColor: '#FF9500' },
      },
      epoch: 1,
      updatedAt: 1000,
      createdAt: 1000,
    };

    // Bob has the group and 2 messages from Alice while Charlie was completely offline
    await upsertGroupConversation(groupState, dbB);
    await upsertIncomingMessage(
      {
        id: 'bbbbbbbb-1111-4111-8111-111111111111',
        conversationId: groupId,
        conversationType: 'group',
        senderId: peerA,
        senderName: 'Alice',
        kind: 'text',
        text: 'First group message while Charlie offline',
        createdAt: 2000,
        lamport: 2,
        reactions: {},
      },
      peerB,
      { database: dbB }
    );
    await upsertIncomingMessage(
      {
        id: 'bbbbbbbb-2222-4222-8222-222222222222',
        conversationId: groupId,
        conversationType: 'group',
        senderId: peerB,
        senderName: 'Bob',
        kind: 'text',
        text: 'Second message from Bob',
        createdAt: 3000,
        lamport: 3,
        reactions: {},
      },
      peerB,
      { database: dbB }
    );

    // Charlie comes online and connects ONLY to Bob (Alice is now offline)
    const charlieHello = await buildSyncHelloForPeer(peerC, peerB, dbC);
    const { groupInvites, batches } = await computeMissingSyncBatches(
      peerB,
      peerC,
      charlieHello,
      dbB
    );

    expect(groupInvites).toHaveLength(1);
    expect(batches).toHaveLength(1);
    expect(batches[0].messages).toHaveLength(2);
  });
});
