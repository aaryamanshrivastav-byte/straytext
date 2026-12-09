import Dexie, { type Table } from 'dexie';
import type {
  DeviceType,
  P2PAttachmentMeta,
  P2PChatMessagePayload,
  P2PGroupState,
} from '../../shared/protocol';
import {
  detectDeviceInfo,
  generateRandomDisplayName,
  pickRandomAvatarColor,
} from '../identity/profile';
import { pickRandomAnimalId } from '../identity/animals';

export type ThemePreference = 'system' | 'light' | 'dark';
export type MessageDeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read';

export interface LocalProfile {
  id: 'self';
  peerId: string;
  displayName: string;
  avatarColor: string;
  animalId: string;
  avatarDataUrl?: string;
  hasCompletedOnboarding: boolean;
  deviceType: DeviceType;
  osLabel: string;
  theme: ThemePreference;
  customSignalingUrl?: string;
  allowNetworkDiscovery: boolean;
  joinedRooms: string[];
  lamportClock: number;
  createdAt: number;
  /** Lower-case account name when the person signed in with an account (not a guest). */
  accountUsername?: string;
  /** True when the person joined with only a name. */
  isGuest?: boolean;
}

export interface StoredAccount {
  /** Normalised, lower-case account name. */
  username: string;
  displayName: string;
  salt: string;
  pinHash: string;
  iterations: number;
  avatarColor: string;
  animalId: string;
  avatarDataUrl?: string;
  theme: ThemePreference;
  createdAt: number;
  lastLoginAt: number;
}

export interface StoredPeer {
  peerId: string;
  displayName: string;
  avatarColor: string;
  animalId?: string;
  avatarDataUrl?: string;
  deviceType: DeviceType;
  osLabel: string;
  roomSecret?: string;
  isPaired: boolean;
  lastSeenAt: number;
}

export interface StoredConversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  avatarColor: string;
  avatarDataUrl?: string;
  participantIds: string[];
  adminId?: string;
  epoch: number;
  createdAt: number;
  updatedAt: number;
  lastMessageText: string;
  lastMessageAt: number;
  unreadCount: number;
  pinned: boolean;
  muted: boolean;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  conversationType: 'direct' | 'group';
  senderId: string;
  senderName: string;
  kind: 'text' | 'image' | 'file' | 'system';
  text: string;
  replyToId?: string;
  attachmentId?: string;
  attachmentMeta?: P2PAttachmentMeta;
  createdAt: number;
  lamport: number;
  reactions: Record<string, string[]>;
  reactionOps?: Record<string, { action: 'add' | 'remove'; at: number }>;
  status: MessageDeliveryStatus;
  deliveredTo: string[];
  readBy: string[];
}

export interface StoredAttachment {
  id: string;
  messageId: string;
  conversationId: string;
  fileName: string;
  mimeType: string;
  size: number;
  isImage: boolean;
  width?: number;
  height?: number;
  thumbnailDataUrl?: string;
  blob?: Blob;
  transferState: 'pending' | 'transferring' | 'complete' | 'failed';
  bytesTransferred: number;
  createdAt: number;
}

export interface OutboxEntry {
  id: string; // `${targetPeerId}::${packetKey}`
  targetPeerId: string;
  conversationId: string;
  packetJson: string;
  createdAt: number;
  attempts: number;
}

const STATUS_RANK: Record<MessageDeliveryStatus, number> = {
  queued: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

export function maxDeliveryStatus(
  a: MessageDeliveryStatus,
  b: MessageDeliveryStatus
): MessageDeliveryStatus {
  return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

export class DriftDatabase extends Dexie {
  profile!: Table<LocalProfile, 'self'>;
  peers!: Table<StoredPeer, string>;
  conversations!: Table<StoredConversation, string>;
  messages!: Table<StoredMessage, string>;
  attachments!: Table<StoredAttachment, string>;
  outbox!: Table<OutboxEntry, string>;
  accounts!: Table<StoredAccount, string>;

  constructor(name = 'StraytextDB') {
    super(name);
    this.version(1).stores({
      profile: 'id',
      peers: 'peerId, isPaired, lastSeenAt',
      conversations: 'id, type, updatedAt, pinned',
      messages: 'id, conversationId, [conversationId+createdAt], createdAt, senderId',
      attachments: 'id, messageId, conversationId, createdAt',
      outbox: 'id, targetPeerId, conversationId, createdAt',
    });
    // v2 adds local accounts so a signed-in person keeps their name, photo and theme.
    this.version(2).stores({
      accounts: '&username, lastLoginAt',
    });
  }
}

export const db = new DriftDatabase();

let identityPromise: Promise<LocalProfile> | null = null;

export async function ensureLocalIdentity(database: DriftDatabase = db): Promise<LocalProfile> {
  if (database === db && identityPromise) {
    return identityPromise;
  }

  const run = async (): Promise<LocalProfile> => {
    const existing = await database.profile.get('self');
    if (existing) {
      const detected = detectDeviceInfo();
      const animalId = existing.animalId || pickRandomAnimalId();
      const hasCompletedOnboarding = existing.hasCompletedOnboarding ?? false;
      if (
        existing.deviceType !== detected.deviceType ||
        existing.osLabel !== detected.osLabel ||
        existing.animalId !== animalId ||
        existing.hasCompletedOnboarding !== hasCompletedOnboarding
      ) {
        const patched: LocalProfile = {
          ...existing,
          ...detected,
          animalId,
          hasCompletedOnboarding,
        };
        await database.profile.put(patched);
        return patched;
      }
      return existing;
    }

    const detected = detectDeviceInfo();
    const created: LocalProfile = {
      id: 'self',
      peerId: crypto.randomUUID(),
      displayName: generateRandomDisplayName(),
      avatarColor: pickRandomAvatarColor(),
      animalId: pickRandomAnimalId(),
      hasCompletedOnboarding: false,
      deviceType: detected.deviceType,
      osLabel: detected.osLabel,
      theme: 'system',
      allowNetworkDiscovery: true,
      joinedRooms: [],
      lamportClock: 1,
      createdAt: Date.now(),
    };
    await database.profile.put(created);
    return created;
  };

  if (database === db) {
    identityPromise = run().finally(() => {
      identityPromise = null;
    });
    return identityPromise;
  }
  return run();
}

export async function nextLamportTick(
  observedLamport = 0,
  database: DriftDatabase = db
): Promise<number> {
  return database.transaction('rw', database.profile, async () => {
    const prof = await database.profile.get('self');
    const current = prof?.lamportClock ?? 1;
    const next = Math.max(current, observedLamport) + 1;
    if (prof) {
      await database.profile.update('self', { lamportClock: next });
    }
    return next;
  });
}

export async function upsertIncomingMessage(
  payload: P2PChatMessagePayload,
  selfPeerId: string,
  options?: { incrementUnread?: boolean; database?: DriftDatabase }
): Promise<{ inserted: boolean; message: StoredMessage }> {
  const database = options?.database ?? db;
  const incrementUnread = options?.incrementUnread ?? payload.senderId !== selfPeerId;

  return database.transaction(
    'rw',
    database.messages,
    database.conversations,
    database.attachments,
    async () => {
      const existing = await database.messages.get(payload.id);
      if (existing) {
        // Merge reactions safely
        const mergedReactions: Record<string, string[]> = { ...existing.reactions };
        for (const [emoji, peerIds] of Object.entries(payload.reactions ?? {})) {
          const set = new Set([...(mergedReactions[emoji] ?? []), ...peerIds]);
          if (set.size > 0) mergedReactions[emoji] = Array.from(set);
        }
        const updated: StoredMessage = {
          ...existing,
          reactions: mergedReactions,
        };
        await database.messages.put(updated);
        return { inserted: false, message: updated };
      }

      const stored: StoredMessage = {
        id: payload.id,
        conversationId: payload.conversationId,
        conversationType: payload.conversationType,
        senderId: payload.senderId,
        senderName: payload.senderName,
        kind: payload.kind,
        text: payload.text,
        replyToId: payload.replyToId,
        attachmentId: payload.attachment?.attachmentId,
        attachmentMeta: payload.attachment,
        createdAt: payload.createdAt,
        lamport: payload.lamport,
        reactions: payload.reactions ?? {},
        reactionOps: {},
        status: payload.senderId === selfPeerId ? 'sent' : 'delivered',
        deliveredTo: payload.senderId === selfPeerId ? [] : [selfPeerId],
        readBy: [],
      };

      await database.messages.put(stored);

      // Create attachment placeholder if needed
      if (payload.attachment) {
        const existingAtt = await database.attachments.get(payload.attachment.attachmentId);
        if (!existingAtt) {
          await database.attachments.put({
            id: payload.attachment.attachmentId,
            messageId: payload.id,
            conversationId: payload.conversationId,
            fileName: payload.attachment.fileName,
            mimeType: payload.attachment.mimeType,
            size: payload.attachment.size,
            isImage: payload.attachment.isImage,
            width: payload.attachment.width,
            height: payload.attachment.height,
            thumbnailDataUrl: payload.attachment.thumbnailDataUrl,
            transferState: payload.attachment.size === 0 ? 'complete' : 'pending',
            bytesTransferred: 0,
            createdAt: payload.createdAt,
          });
        }
      }

      const conv = await database.conversations.get(payload.conversationId);
      const preview = formatMessagePreview(stored);
      if (conv) {
        const isNewer = payload.createdAt >= conv.lastMessageAt;
        await database.conversations.update(payload.conversationId, {
          updatedAt: Math.max(conv.updatedAt, payload.createdAt),
          lastMessageAt: isNewer ? payload.createdAt : conv.lastMessageAt,
          lastMessageText: isNewer ? preview : conv.lastMessageText,
          unreadCount: incrementUnread ? conv.unreadCount + 1 : conv.unreadCount,
        });
      }

      return { inserted: true, message: stored };
    }
  );
}

export function formatMessagePreview(msg: Pick<StoredMessage, 'kind' | 'text' | 'attachmentMeta'>): string {
  if (msg.kind === 'image') return msg.text ? `📷 ${msg.text}` : '📷 Photo';
  if (msg.kind === 'file') {
    return `📎 ${msg.attachmentMeta?.fileName ?? 'Attachment'}`;
  }
  return msg.text;
}

export async function applyReactionUpdate(
  params: {
    messageId: string;
    emoji: string;
    peerId: string;
    action: 'add' | 'remove';
    at: number;
  },
  database: DriftDatabase = db
): Promise<void> {
  await database.transaction('rw', database.messages, async () => {
    const msg = await database.messages.get(params.messageId);
    if (!msg) return;

    const opKey = `${params.peerId}::${params.emoji}`;
    const prevOp = msg.reactionOps?.[opKey];
    if (prevOp && prevOp.at > params.at) {
      return; // Ignore stale reaction update (CRDT LWW)
    }

    const reactions: Record<string, string[]> = { ...msg.reactions };
    const current = new Set(reactions[params.emoji] ?? []);
    if (params.action === 'add') {
      current.add(params.peerId);
    } else {
      current.delete(params.peerId);
    }
    if (current.size === 0) {
      delete reactions[params.emoji];
    } else {
      reactions[params.emoji] = Array.from(current);
    }

    await database.messages.update(params.messageId, {
      reactions,
      reactionOps: {
        ...(msg.reactionOps ?? {}),
        [opKey]: { action: params.action, at: params.at },
      },
    });
  });
}

export async function applyMessageAck(
  params: {
    messageIds: string[];
    status: 'delivered' | 'read';
    byPeerId: string;
  },
  database: DriftDatabase = db
): Promise<void> {
  await database.transaction('rw', database.messages, async () => {
    for (const id of params.messageIds) {
      const msg = await database.messages.get(id);
      if (!msg) continue;

      const deliveredTo = new Set(msg.deliveredTo ?? []);
      const readBy = new Set(msg.readBy ?? []);
      deliveredTo.add(params.byPeerId);
      if (params.status === 'read') {
        readBy.add(params.byPeerId);
      }

      await database.messages.update(id, {
        status: maxDeliveryStatus(msg.status, params.status),
        deliveredTo: Array.from(deliveredTo),
        readBy: Array.from(readBy),
      });
    }
  });
}

export async function upsertGroupConversation(
  group: P2PGroupState,
  database: DriftDatabase = db
): Promise<boolean> {
  return database.transaction('rw', database.conversations, database.peers, async () => {
    const existing = await database.conversations.get(group.groupId);
    // Conflict resolution: only accept higher epoch, or equal epoch with newer updatedAt
    if (existing) {
      if (
        existing.epoch > group.epoch ||
        (existing.epoch === group.epoch && existing.updatedAt >= group.updatedAt)
      ) {
        return false;
      }
    }

    // Cache participant profiles locally so offline group members still have names/avatars
    for (const profile of Object.values(group.participantProfiles)) {
      const known = await database.peers.get(profile.peerId);
      if (!known) {
        await database.peers.put({
          peerId: profile.peerId,
          displayName: profile.displayName,
          avatarColor: profile.avatarColor,
          animalId: profile.animalId,
          avatarDataUrl: profile.avatarDataUrl,
          deviceType: 'desktop',
          osLabel: 'Peer',
          isPaired: false,
          lastSeenAt: group.updatedAt,
        });
      }
    }

    await database.conversations.put({
      id: group.groupId,
      type: 'group',
      title: group.name,
      avatarColor: '#5856D6',
      avatarDataUrl: group.avatarDataUrl ?? existing?.avatarDataUrl,
      participantIds: group.participantIds,
      adminId: group.adminId,
      epoch: group.epoch,
      createdAt: existing?.createdAt ?? group.createdAt,
      updatedAt: group.updatedAt,
      lastMessageText: existing?.lastMessageText ?? `Group created • ${group.participantIds.length} members`,
      lastMessageAt: existing?.lastMessageAt ?? group.createdAt,
      unreadCount: existing?.unreadCount ?? 0,
      pinned: existing?.pinned ?? false,
      muted: existing?.muted ?? false,
    });

    return true;
  });
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }
  let persisted = false;
  try {
    if (navigator.storage.persisted) {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && navigator.storage.persist) {
      persisted = await navigator.storage.persist();
    }
  } catch {
    persisted = false;
  }

  let usageBytes: number | undefined;
  let quotaBytes: number | undefined;
  try {
    if (navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage;
      quotaBytes = est.quota;
    }
  } catch {
    // ignore
  }

  return { supported: true, persisted, usageBytes, quotaBytes };
}
