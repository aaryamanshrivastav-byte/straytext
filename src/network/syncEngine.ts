import {
  makeDirectConversationId,
  type P2PChatMessagePayload,
  type P2PGroupState,
  type P2PWirePacket,
} from '../../shared/protocol';
import { db, type DriftDatabase, type StoredConversation, type StoredMessage } from '../db/database';

export function toWireMessage(msg: StoredMessage): P2PChatMessagePayload {
  return {
    id: msg.id,
    conversationId: msg.conversationId,
    conversationType: msg.conversationType,
    senderId: msg.senderId,
    senderName: msg.senderName,
    kind: msg.kind,
    text: msg.text,
    replyToId: msg.replyToId,
    attachment: msg.attachmentMeta,
    createdAt: msg.createdAt,
    lamport: msg.lamport,
    reactions: msg.reactions ?? {},
  };
}

export async function toWireGroupState(
  conv: StoredConversation,
  database: DriftDatabase = db
): Promise<P2PGroupState> {
  const participantProfiles: P2PGroupState['participantProfiles'] = {};
  const selfProf = await database.profile.get('self');

  for (const pid of conv.participantIds) {
    if (selfProf && pid === selfProf.peerId) {
      participantProfiles[pid] = {
        peerId: pid,
        displayName: selfProf.displayName,
        avatarColor: selfProf.avatarColor,
        animalId: selfProf.animalId,
        avatarDataUrl: selfProf.avatarDataUrl,
      };
    } else {
      const peer = await database.peers.get(pid);
      participantProfiles[pid] = {
        peerId: pid,
        displayName: peer?.displayName ?? 'Peer',
        avatarColor: peer?.avatarColor ?? '#007AFF',
        animalId: peer?.animalId,
        avatarDataUrl: peer?.avatarDataUrl,
      };
    }
  }

  return {
    groupId: conv.id,
    name: conv.title,
    avatarDataUrl: conv.avatarDataUrl,
    adminId: conv.adminId ?? conv.participantIds[0],
    participantIds: conv.participantIds,
    participantProfiles,
    epoch: conv.epoch,
    updatedAt: conv.updatedAt,
    createdAt: conv.createdAt,
  };
}

export async function queueOutboxPacket(
  targetPeerId: string,
  conversationId: string,
  packetKey: string,
  packet: P2PWirePacket,
  database: DriftDatabase = db
): Promise<void> {
  const id = `${targetPeerId}::${packetKey}`;
  await database.outbox.put({
    id,
    targetPeerId,
    conversationId,
    packetJson: JSON.stringify(packet),
    createdAt: Date.now(),
    attempts: 0,
  });
}

export async function buildSyncHelloForPeer(
  selfPeerId: string,
  remotePeerId: string,
  database: DriftDatabase = db
): Promise<Extract<P2PWirePacket, { type: 'sync-hello' }>> {
  const conversations = await database.conversations.toArray();
  const directId = makeDirectConversationId(selfPeerId, remotePeerId);

  const relevant = conversations.filter(
    (c) => c.id === directId || (c.type === 'group' && c.participantIds.includes(remotePeerId))
  );

  const summaries = await Promise.all(
    relevant.map(async (conv) => {
      const msgs = await database.messages
        .where('[conversationId+createdAt]')
        .between([conv.id, 0], [conv.id, Number.MAX_SAFE_INTEGER])
        .reverse()
        .limit(2000)
        .toArray();

      return {
        conversationId: conv.id,
        conversationType: conv.type,
        knownMessageIds: msgs.map((m) => m.id),
        groupEpoch: conv.type === 'group' ? conv.epoch : undefined,
      };
    })
  );

  return {
    type: 'sync-hello',
    conversations: summaries,
  };
}

export async function computeMissingSyncBatches(
  selfPeerId: string,
  remotePeerId: string,
  hello: Extract<P2PWirePacket, { type: 'sync-hello' }>,
  database: DriftDatabase = db
): Promise<{
  batches: Array<Extract<P2PWirePacket, { type: 'sync-batch' }>>;
  groupInvites: Array<Extract<P2PWirePacket, { type: 'group-invite' }>>;
  attachmentIdsToSend: string[];
}> {
  const batches: Array<Extract<P2PWirePacket, { type: 'sync-batch' }>> = [];
  const groupInvites: Array<Extract<P2PWirePacket, { type: 'group-invite' }>> = [];
  const attachmentIdsToSend: string[] = [];

  const remoteSeenConvs = new Set<string>();
  const directId = makeDirectConversationId(selfPeerId, remotePeerId);

  for (const item of hello.conversations) {
    remoteSeenConvs.add(item.conversationId);
    const conv = await database.conversations.get(item.conversationId);
    if (!conv) continue;

    // Authorization check: only sync conversations where remotePeerId is a legitimate participant
    const isDirect = conv.id === directId && conv.type === 'direct';
    const isGroupMember = conv.type === 'group' && conv.participantIds.includes(remotePeerId);
    if (!isDirect && !isGroupMember) continue;

    const knownSet = new Set(item.knownMessageIds);
    const allMsgs = await database.messages
      .where('[conversationId+createdAt]')
      .between([conv.id, 0], [conv.id, Number.MAX_SAFE_INTEGER])
      .toArray();

    const missing = allMsgs.filter((m) => !knownSet.has(m.id));
    const needsGroupSync =
      conv.type === 'group' && (item.groupEpoch === undefined || conv.epoch > item.groupEpoch);

    if (missing.length > 0 || needsGroupSync) {
      const groupState = conv.type === 'group' ? await toWireGroupState(conv, database) : undefined;
      // Chunk into batches of 100 messages
      if (missing.length === 0 && groupState) {
        batches.push({
          type: 'sync-batch',
          conversationId: conv.id,
          messages: [],
          group: groupState,
        });
      } else {
        for (let i = 0; i < missing.length; i += 100) {
          const slice = missing.slice(i, i + 100);
          batches.push({
            type: 'sync-batch',
            conversationId: conv.id,
            messages: slice.map(toWireMessage),
            group: i === 0 ? groupState : undefined,
          });
          for (const m of slice) {
            if (m.attachmentId) {
              attachmentIdsToSend.push(m.attachmentId);
            }
          }
        }
      }
    }
  }

  // Also check any group conversations we hold where remotePeerId is a participant but didn't list it
  const allConvs = await database.conversations.where('type').equals('group').toArray();
  for (const conv of allConvs) {
    if (remoteSeenConvs.has(conv.id)) continue;
    if (!conv.participantIds.includes(remotePeerId)) continue;

    const groupState = await toWireGroupState(conv, database);
    groupInvites.push({
      type: 'group-invite',
      group: groupState,
      invitedBy: selfPeerId,
    });

    const msgs = await database.messages
      .where('[conversationId+createdAt]')
      .between([conv.id, 0], [conv.id, Number.MAX_SAFE_INTEGER])
      .toArray();

    for (let i = 0; i < msgs.length; i += 100) {
      const slice = msgs.slice(i, i + 100);
      batches.push({
        type: 'sync-batch',
        conversationId: conv.id,
        messages: slice.map(toWireMessage),
      });
      for (const m of slice) {
        if (m.attachmentId) attachmentIdsToSend.push(m.attachmentId);
      }
    }
  }

  return { batches, groupInvites, attachmentIdsToSend };
}
