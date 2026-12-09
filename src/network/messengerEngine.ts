import {
  P2PWirePacketSchema,
  makeDirectConversationId,
  type DiscoveryScope,
  type P2PAttachmentMeta,
  type P2PChatMessagePayload,
  type P2PWirePacket,
  type SignalingPeerInfo,
} from '../../shared/protocol';
import {
  applyMessageAck,
  applyReactionUpdate,
  db,
  ensureLocalIdentity,
  formatMessagePreview,
  nextLamportTick,
  requestPersistentStorage,
  upsertGroupConversation,
  upsertIncomingMessage,
  type LocalProfile,
  type StoredAccount,
  type StoredAttachment,
  type StoredConversation,
  type StoredMessage,
  type ThemePreference,
} from '../db/database';
import { compressImageToDataUrl } from '../identity/profile';
import {
  createAccount,
  rememberSession,
  saveProfileToAccount,
  verifyAccount,
} from '../identity/accounts';
import {
  SignalingClient,
  type DiscoveredPeer,
  type ServerRuntimeInfo,
  type SignalingStatus,
} from './signalingClient';
import {
  buildSyncHelloForPeer,
  computeMissingSyncBatches,
  queueOutboxPacket,
  toWireGroupState,
  toWireMessage,
} from './syncEngine';
import {
  MEDIA_CHUNK_SIZE,
  WebRTCManager,
  type PeerConnectionStatus,
  type PeerTransportStats,
} from './webrtcManager';

export interface ToastNotice {
  id: string;
  title: string;
  body: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  conversationId?: string;
}

export interface EngineSnapshot {
  initialized: boolean;
  signalingStatus: SignalingStatus;
  signalingUrl: string;
  serverInfo: ServerRuntimeInfo | null;
  discoveredPeers: DiscoveredPeer[];
  latestLanPeer: { peerId: string; displayName: string; animalId?: string } | null;
  rtcStatuses: Record<string, PeerConnectionStatus>;
  typingByConversation: Record<string, string[]>; // convId -> peerIds typing
  activePairKey: { pairKey: string; expiresAt: number } | null;
  storageInfo: { supported: boolean; persisted: boolean; usageBytes?: number; quotaBytes?: number };
  toasts: ToastNotice[];
}

interface ChunkAccumulator {
  totalChunks: number;
  receivedCount: number;
  chunks: Array<Uint8Array | undefined>;
  bytesReceived: number;
  lastDbUpdate: number;
}

export class MessengerEngine {
  private signaling: SignalingClient;
  private webrtc: WebRTCManager;
  private selfProfile: LocalProfile | null = null;
  private activeConversationId: string | null = null;
  private listeners = new Set<() => void>();
  private typingTimers = new Map<string, number>();
  private incomingChunks = new Map<string, ChunkAccumulator>();
  private completedBlobCache = new Map<string, Blob>();
  private peersLeftSignaling = new Set<string>();
  private seenOnlinePeerIds = new Set<string>();
  private outboxTimer: number | null = null;
  private outboxInFlight = new Set<string>();
  private reconnectState = new Map<string, { attempts: number; nextAt: number }>();
  private flushRunning = false;

  private snapshot: EngineSnapshot = {
    initialized: false,
    signalingStatus: 'disconnected',
    signalingUrl: '',
    serverInfo: null,
    discoveredPeers: [],
    latestLanPeer: null,
    rtcStatuses: {},
    typingByConversation: {},
    activePairKey: null,
    storageInfo: { supported: false, persisted: false },
    toasts: [],
  };

  constructor() {
    this.webrtc = new WebRTCManager('uninitialized', {
      sendSignal: (to, data) => this.signaling.sendSignal(to, data),
      onChannelOpen: (peerId) => {
        void this.handlePeerChannelOpen(peerId);
      },
      onChannelClose: (peerId) => {
        void this.schedulePeerReconnect(peerId);
        this.emit();
      },
      onConnectionStatusChange: (peerId, status) => {
        this.snapshot = {
          ...this.snapshot,
          rtcStatuses: { ...this.snapshot.rtcStatuses, [peerId]: status },
        };
        this.emit();
        if (status === 'failed' || status === 'disconnected') {
          void this.schedulePeerReconnect(peerId);
        }
      },
      onPacket: (peerId, packet) => {
        void this.handleIncomingPacket(peerId, packet);
      },
      onMediaChunk: (peerId, chunk) => {
        void this.handleIncomingMediaChunk(peerId, chunk);
      },
    });

    this.signaling = new SignalingClient({
      onStatusChange: (status, url) => {
        this.snapshot = { ...this.snapshot, signalingStatus: status, signalingUrl: url };
        this.emit();
      },
      onWelcome: (info) => {
        this.snapshot = { ...this.snapshot, serverInfo: info };
        this.emit();
      },
      onPeersChanged: (peers) => {
        let nextLatest = this.snapshot.latestLanPeer;
        for (const dp of peers) {
          void this.persistDiscoveredPeer(dp.peer);
          const wasOffline = this.peersLeftSignaling.delete(dp.peer.peerId);
          this.webrtc.ensureConnection(dp.peer.peerId, wasOffline);
          if (!this.seenOnlinePeerIds.has(dp.peer.peerId)) {
            this.seenOnlinePeerIds.add(dp.peer.peerId);
            nextLatest = {
              peerId: dp.peer.peerId,
              displayName: dp.peer.displayName,
              animalId: dp.peer.animalId,
            };
          }
        }
        // Clear latestLanPeer if that peer went offline
        if (nextLatest && !peers.some((p) => p.peer.peerId === nextLatest!.peerId)) {
          nextLatest = null;
        }
        this.snapshot = { ...this.snapshot, discoveredPeers: peers, latestLanPeer: nextLatest };
        this.emit();
      },
      onPeerJoined: (peer, scope: DiscoveryScope) => {
        void this.persistDiscoveredPeer(peer);
        const wasOffline = this.peersLeftSignaling.delete(peer.peerId);
        this.webrtc.ensureConnection(peer.peerId, wasOffline);
        this.seenOnlinePeerIds.add(peer.peerId);
        this.snapshot = {
          ...this.snapshot,
          latestLanPeer: {
            peerId: peer.peerId,
            displayName: peer.displayName,
            animalId: peer.animalId,
          },
        };
        if (scope === 'paired') {
          this.pushToast({
            title: 'Paired Device Online',
            body: `${peer.displayName} is online.`,
            tone: 'info',
          });
        }
        this.emit();
      },
      onPeerUpdated: (peer) => {
        void this.persistDiscoveredPeer(peer);
        if (this.snapshot.latestLanPeer?.peerId === peer.peerId) {
          this.snapshot = {
            ...this.snapshot,
            latestLanPeer: {
              peerId: peer.peerId,
              displayName: peer.displayName,
              animalId: peer.animalId,
            },
          };
          this.emit();
        }
      },
      onPeerLeft: (peerId) => {
        this.peersLeftSignaling.add(peerId);
        this.seenOnlinePeerIds.delete(peerId);
        if (this.snapshot.latestLanPeer?.peerId === peerId) {
          this.snapshot = { ...this.snapshot, latestLanPeer: null };
        }
        this.emit();
      },
      onPairKey: (pairKey, expiresAt) => {
        this.snapshot = { ...this.snapshot, activePairKey: { pairKey, expiresAt } };
        this.emit();
      },
      onPairSuccess: (peer, roomSecret) => {
        this.snapshot = { ...this.snapshot, activePairKey: null };
        void this.handlePairSuccess(peer, roomSecret);
      },
      onPairError: (reason) => {
        this.pushToast({ title: 'Pairing Failed', body: reason, tone: 'error' });
      },
      onSignal: (from, data) => {
        void this.webrtc.handleSignal(from, data);
      },
    });
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  public getSnapshot = (): EngineSnapshot => this.snapshot;

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public dismissToast(id: string): void {
    this.snapshot = {
      ...this.snapshot,
      toasts: this.snapshot.toasts.filter((t) => t.id !== id),
    };
    this.emit();
  }

  private pushToast(toast: Omit<ToastNotice, 'id'>): void {
    const id = crypto.randomUUID();
    this.snapshot = {
      ...this.snapshot,
      toasts: [...this.snapshot.toasts.slice(-3), { ...toast, id }],
    };
    this.emit();
    window.setTimeout(() => this.dismissToast(id), 4500);
  }

  public dismissLatestLanPeer(): void {
    if (!this.snapshot.latestLanPeer) return;
    this.snapshot = { ...this.snapshot, latestLanPeer: null };
    this.emit();
  }

  public async init(): Promise<LocalProfile> {
    const profile = await ensureLocalIdentity();
    this.selfProfile = profile;
    this.webrtc.setSelfPeerId(profile.peerId);

    const storageInfo = await requestPersistentStorage();
    this.snapshot = {
      ...this.snapshot,
      initialized: true,
      storageInfo,
    };
    this.emit();

    this.startOutboxTimer();

    if (profile.hasCompletedOnboarding) {
      await this.connectSignalingForProfile(profile);
    }

    return profile;
  }

  // ─── Accounts ──────────────────────────────────────────────────────────────

  public async signIn(
    username: string,
    pin: string
  ): Promise<{ ok: boolean; error?: string }> {
    const result = await verifyAccount(username, pin);
    if (!result.ok) return { ok: false, error: result.error };
    await this.applyAccountProfile(result.account);
    return { ok: true };
  }

  public async signUp(
    username: string,
    pin: string
  ): Promise<{ ok: boolean; error?: string }> {
    const created = await createAccount({ username, pin });
    if (!created.ok) return { ok: false, error: created.error };
    await this.applyAccountProfile(created.account);
    return { ok: true };
  }

  private async applyAccountProfile(account: StoredAccount): Promise<void> {
    const current = await ensureLocalIdentity();
    const next: LocalProfile = {
      ...current,
      displayName: account.displayName || account.username,
      avatarColor: account.avatarColor,
      animalId: account.animalId,
      avatarDataUrl: account.avatarDataUrl,
      theme: account.theme,
      accountUsername: account.username,
      isGuest: false,
      hasCompletedOnboarding: true,
    };
    await db.profile.put(next);
    this.selfProfile = next;
    rememberSession(account.username);
    await this.connectSignalingForProfile(next);
  }

  public async continueAsGuest(params: { displayName: string; animalId: string }): Promise<void> {
    const current = await ensureLocalIdentity();
    const next: LocalProfile = {
      ...current,
      displayName: params.displayName.trim() || current.displayName,
      animalId: params.animalId || current.animalId,
      accountUsername: undefined,
      isGuest: true,
      hasCompletedOnboarding: true,
    };
    await db.profile.put(next);
    this.selfProfile = next;
    rememberSession(null);
    await this.connectSignalingForProfile(next);
  }

  public async logOut(): Promise<void> {
    const current = await ensureLocalIdentity();
    this.signaling.disconnect();
    this.webrtc.closeAll();
    const next: LocalProfile = {
      ...current,
      accountUsername: undefined,
      isGuest: undefined,
      hasCompletedOnboarding: false,
    };
    await db.profile.put(next);
    this.selfProfile = next;
    rememberSession(null);
    this.emit();
  }

  public async completeOnboarding(params: {
    displayName: string;
    animalId: string;
    avatarDataUrl?: string;
  }): Promise<void> {
    const current = await ensureLocalIdentity();
    const next: LocalProfile = {
      ...current,
      displayName: params.displayName.trim() || current.displayName,
      animalId: params.animalId || current.animalId,
      avatarDataUrl: params.avatarDataUrl ?? current.avatarDataUrl,
      hasCompletedOnboarding: true,
    };
    await db.profile.put(next);
    this.selfProfile = next;
    await this.connectSignalingForProfile(next);
  }

  private async connectSignalingForProfile(profile: LocalProfile): Promise<void> {
    const pairedPeers = await db.peers.filter((p) => p.isPaired && Boolean(p.roomSecret)).toArray();
    const roomSecrets = pairedPeers
      .map((p) => p.roomSecret)
      .filter((s): s is string => Boolean(s));

    this.signaling.connect({
      peer: this.toSignalingPeerInfo(profile),
      roomSecrets,
      joinedRooms: profile.joinedRooms ?? [],
      allowNetworkDiscovery: profile.allowNetworkDiscovery,
      customSignalingUrl: profile.customSignalingUrl,
    });

    // Check URL query params for QR pairing / room join links (?pair=123456 or ?room=ABCDE)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const pairParam = params.get('pair');
      const roomParam = params.get('room');
      if (pairParam && /^\d{6}$/.test(pairParam)) {
        window.setTimeout(() => this.joinPairingCode(pairParam), 800);
      }
      if (roomParam && /^[A-Za-z0-9]{5}$/.test(roomParam)) {
        const cleanRoom = roomParam.toUpperCase();
        window.setTimeout(() => {
          void this.joinRoom(cleanRoom);
        }, 600);
      }
      if (pairParam || roomParam) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }

  public setActiveConversation(conversationId: string | null): void {
    this.activeConversationId = conversationId;
    if (conversationId) {
      void this.markConversationRead(conversationId);
    }
  }

  public async updateProfile(updates: {
    displayName?: string;
    avatarColor?: string;
    animalId?: string;
    avatarDataUrl?: string | null;
    theme?: ThemePreference;
    customSignalingUrl?: string;
    allowNetworkDiscovery?: boolean;
  }): Promise<void> {
    const current = await ensureLocalIdentity();
    const normalizedCustomUrl =
      updates.customSignalingUrl !== undefined
        ? updates.customSignalingUrl.trim() || undefined
        : current.customSignalingUrl;

    const next: LocalProfile = {
      ...current,
      displayName: updates.displayName?.trim() || current.displayName,
      avatarColor: updates.avatarColor ?? current.avatarColor,
      animalId: updates.animalId ?? current.animalId,
      avatarDataUrl:
        updates.avatarDataUrl === null
          ? undefined
          : updates.avatarDataUrl ?? current.avatarDataUrl,
      theme: updates.theme ?? current.theme,
      customSignalingUrl: normalizedCustomUrl,
      allowNetworkDiscovery:
        updates.allowNetworkDiscovery ?? current.allowNetworkDiscovery,
    };

    await db.profile.put(next);
    this.selfProfile = next;
    await saveProfileToAccount(next);

    const signalingChanged =
      normalizedCustomUrl !== current.customSignalingUrl ||
      next.allowNetworkDiscovery !== current.allowNetworkDiscovery;

    if (signalingChanged) {
      const pairedPeers = await db.peers.filter((p) => p.isPaired && Boolean(p.roomSecret)).toArray();
      const roomSecrets = pairedPeers.map((p) => p.roomSecret).filter((s): s is string => Boolean(s));
      this.signaling.connect({
        peer: this.toSignalingPeerInfo(next),
        roomSecrets,
        joinedRooms: next.joinedRooms ?? [],
        allowNetworkDiscovery: next.allowNetworkDiscovery,
        customSignalingUrl: next.customSignalingUrl,
      });
    } else {
      const pairedPeers = await db.peers.filter((p) => p.isPaired && Boolean(p.roomSecret)).toArray();
      const roomSecrets = pairedPeers.map((p) => p.roomSecret).filter((s): s is string => Boolean(s));
      this.signaling.updateRegistration({
        peer: this.toSignalingPeerInfo(next),
        roomSecrets,
        allowNetworkDiscovery: next.allowNetworkDiscovery,
      });
      // Announce full profile including avatar over WebRTC to connected peers
      for (const peerId of this.webrtc.getOpenPeerIds()) {
        this.sendProfileAnnounce(peerId, next);
      }
    }
  }

  public initiatePairing(): void {
    this.signaling.initiatePairing();
  }

  public joinPairingCode(pairKey: string): void {
    if (!/^\d{6}$/.test(pairKey.trim())) {
      this.pushToast({
        title: 'Invalid Code',
        body: 'Enter a 6-digit pairing code.',
        tone: 'warning',
      });
      return;
    }
    this.signaling.joinPairing(pairKey.trim());
  }

  public async unpairPeer(peerId: string): Promise<void> {
    const peer = await db.peers.get(peerId);
    if (peer?.roomSecret) {
      this.signaling.unpair(peer.roomSecret);
    }
    if (peer) {
      await db.peers.update(peerId, { isPaired: false, roomSecret: undefined });
    }
    this.pushToast({ title: 'Device Unpaired', body: `${peer?.displayName ?? 'Device'} was removed from paired devices.`, tone: 'info' });
  }

  public async joinRoom(roomCode: string): Promise<boolean> {
    const normalized = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(normalized)) {
      this.pushToast({
        title: 'Invalid Room Code',
        body: 'Room codes must be 5 letters/numbers (e.g. A7K9P).',
        tone: 'warning',
      });
      return false;
    }
    const profile = await ensureLocalIdentity();
    const rooms = Array.from(new Set([...(profile.joinedRooms ?? []), normalized]));
    await db.profile.update('self', { joinedRooms: rooms });
    this.selfProfile = { ...profile, joinedRooms: rooms };
    this.signaling.joinRoom(normalized);
    this.pushToast({
      title: `Joined Room ${normalized}`,
      body: 'Peers with this room code will appear under Nearby Devices.',
      tone: 'success',
    });
    return true;
  }

  public async leaveRoom(roomCode: string): Promise<void> {
    const normalized = roomCode.trim().toUpperCase();
    const profile = await ensureLocalIdentity();
    const rooms = (profile.joinedRooms ?? []).filter((r) => r !== normalized);
    await db.profile.update('self', { joinedRooms: rooms });
    this.selfProfile = { ...profile, joinedRooms: rooms };
    this.signaling.leaveRoom(normalized);
  }

  public async openOrCreateDirectConversation(peerId: string): Promise<string> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const convId = makeDirectConversationId(self.peerId, peerId);
    const existing = await db.conversations.get(convId);
    if (existing) return convId;

    const peer = await db.peers.get(peerId);
    const discovered = this.snapshot.discoveredPeers.find((d) => d.peer.peerId === peerId)?.peer;
    const now = Date.now();
    await db.conversations.put({
      id: convId,
      type: 'direct',
      title: peer?.displayName ?? discovered?.displayName ?? 'Peer',
      avatarColor: peer?.avatarColor ?? discovered?.avatarColor ?? '#007AFF',
      avatarDataUrl: peer?.avatarDataUrl,
      participantIds: [self.peerId, peerId],
      epoch: 1,
      createdAt: now,
      updatedAt: now,
      lastMessageText: '',
      lastMessageAt: 0,
      unreadCount: 0,
      pinned: false,
      muted: false,
    });

    this.webrtc.ensureConnection(peerId);
    return convId;
  }

  public async createGroup(params: {
    name: string;
    participantIds: string[];
    avatarDataUrl?: string;
  }): Promise<string> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const groupId = crypto.randomUUID();
    const allParticipants = Array.from(new Set([self.peerId, ...params.participantIds]));
    const now = Date.now();

    const conv: StoredConversation = {
      id: groupId,
      type: 'group',
      title: params.name.trim() || 'New Group',
      avatarColor: '#5856D6',
      avatarDataUrl: params.avatarDataUrl,
      participantIds: allParticipants,
      adminId: self.peerId,
      epoch: 1,
      createdAt: now,
      updatedAt: now,
      lastMessageText: `Group created • ${allParticipants.length} members`,
      lastMessageAt: now,
      unreadCount: 0,
      pinned: false,
      muted: false,
    };

    await db.conversations.put(conv);
    const groupState = await toWireGroupState(conv);

    // Send invite to every participant (or queue in outbox if offline)
    const invitePacket: P2PWirePacket = {
      type: 'group-invite',
      group: groupState,
      invitedBy: self.peerId,
    };

    for (const pid of allParticipants) {
      if (pid === self.peerId) continue;
      if (!this.webrtc.sendPacket(pid, invitePacket)) {
        await queueOutboxPacket(pid, groupId, `group-invite-${groupId}-${conv.epoch}`, invitePacket);
      }
    }

    // Create initial system message locally and broadcast
    await this.sendSystemMessage(groupId, `${self.displayName} created "${conv.title}"`);
    return groupId;
  }

  public async updateGroup(params: {
    groupId: string;
    name?: string;
    avatarDataUrl?: string;
    addParticipantIds?: string[];
    removeParticipantIds?: string[];
  }): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const conv = await db.conversations.get(params.groupId);
    if (!conv || conv.type !== 'group') return;

    const prevParticipants = new Set(conv.participantIds);
    const nextParticipants = new Set(conv.participantIds);
    for (const id of params.addParticipantIds ?? []) nextParticipants.add(id);
    for (const id of params.removeParticipantIds ?? []) {
      if (id !== conv.adminId) nextParticipants.delete(id);
    }

    const updated: StoredConversation = {
      ...conv,
      title: params.name?.trim() || conv.title,
      avatarDataUrl: params.avatarDataUrl !== undefined ? params.avatarDataUrl : conv.avatarDataUrl,
      participantIds: Array.from(nextParticipants),
      epoch: conv.epoch + 1,
      updatedAt: Date.now(),
    };

    await db.conversations.put(updated);
    const groupState = await toWireGroupState(updated);
    const updatePacket: P2PWirePacket = { type: 'group-state-update', group: groupState };
    const invitePacket: P2PWirePacket = {
      type: 'group-invite',
      group: groupState,
      invitedBy: self.peerId,
    };

    // Notify existing members of state update, and newly added members with invite + history
    for (const pid of updated.participantIds) {
      if (pid === self.peerId) continue;
      const isNew = !prevParticipants.has(pid);
      const pkt = isNew ? invitePacket : updatePacket;
      if (!this.webrtc.sendPacket(pid, pkt)) {
        await queueOutboxPacket(pid, updated.id, `group-epoch-${updated.epoch}`, pkt);
      }
    }

    // Also inform removed participants of the updated state
    for (const pid of params.removeParticipantIds ?? []) {
      if (pid !== self.peerId && pid !== conv.adminId) {
        if (!this.webrtc.sendPacket(pid, updatePacket)) {
          await queueOutboxPacket(pid, updated.id, `group-epoch-${updated.epoch}`, updatePacket);
        }
      }
    }

    if (params.name && params.name.trim() !== conv.title) {
      await this.sendSystemMessage(updated.id, `${self.displayName} renamed the group to "${updated.title}"`);
    }
    if (params.addParticipantIds && params.addParticipantIds.length > 0) {
      const names = await Promise.all(
        params.addParticipantIds.map(async (id) => (await db.peers.get(id))?.displayName ?? 'peer')
      );
      await this.sendSystemMessage(updated.id, `${self.displayName} added ${names.join(', ')}`);
    }
    if (params.removeParticipantIds && params.removeParticipantIds.length > 0) {
      const names = await Promise.all(
        params.removeParticipantIds.map(async (id) => (await db.peers.get(id))?.displayName ?? 'peer')
      );
      await this.sendSystemMessage(updated.id, `${self.displayName} removed ${names.join(', ')}`);
    }
  }

  public async leaveGroup(groupId: string): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const conv = await db.conversations.get(groupId);
    if (!conv || conv.type !== 'group') return;

    const remaining = conv.participantIds.filter((id) => id !== self.peerId);
    if (remaining.length > 0) {
      const nextAdmin = conv.adminId === self.peerId ? remaining[0] : conv.adminId;
      const updated: StoredConversation = {
        ...conv,
        participantIds: remaining,
        adminId: nextAdmin,
        epoch: conv.epoch + 1,
        updatedAt: Date.now(),
      };
      const groupState = await toWireGroupState(updated);
      const pkt: P2PWirePacket = { type: 'group-state-update', group: groupState };
      for (const pid of remaining) {
        if (!this.webrtc.sendPacket(pid, pkt)) {
          await queueOutboxPacket(pid, groupId, `group-leave-${updated.epoch}`, pkt);
        }
      }
    }

    await db.transaction('rw', db.conversations, db.messages, db.attachments, db.outbox, async () => {
      await db.conversations.delete(groupId);
      await db.messages.where('conversationId').equals(groupId).delete();
      await db.attachments.where('conversationId').equals(groupId).delete();
      await db.outbox.where('conversationId').equals(groupId).delete();
    });
  }

  public async sendMessage(params: {
    conversationId: string;
    text: string;
    replyToId?: string;
    files?: File[];
  }): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const conv = await db.conversations.get(params.conversationId);
    if (!conv) return;

    const trimmedText = params.text.trim();
    const files = params.files ?? [];
    if (!trimmedText && files.length === 0) return;

    // Send text message (if no files, or if text + files together -> attach text to first file or separate)
    if (files.length === 0) {
      await this.dispatchSingleMessage({
        conv,
        self,
        kind: 'text',
        text: trimmedText,
        replyToId: params.replyToId,
      });
      return;
    }

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const isImage = file.type.startsWith('image/');
      const attachmentId = crypto.randomUUID();
      let width: number | undefined;
      let height: number | undefined;
      let thumbnailDataUrl: string | undefined;

      if (isImage) {
        try {
          const thumb = await compressImageToDataUrl(file, 260, 0.72);
          thumbnailDataUrl = thumb.dataUrl;
          width = thumb.width;
          height = thumb.height;
        } catch {
          // ignore thumbnail generation error
        }
      }

      const totalChunks = file.size === 0 ? 0 : Math.ceil(file.size / MEDIA_CHUNK_SIZE);
      const meta: P2PAttachmentMeta = {
        attachmentId,
        fileName: file.name || 'file',
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        isImage,
        width,
        height,
        thumbnailDataUrl,
        totalChunks,
      };

      const msgId = crypto.randomUUID();
      const now = Date.now();
      const storedAtt: StoredAttachment = {
        id: attachmentId,
        messageId: msgId,
        conversationId: conv.id,
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        size: meta.size,
        isImage: meta.isImage,
        width,
        height,
        thumbnailDataUrl,
        blob: file,
        transferState: 'complete',
        bytesTransferred: file.size,
        createdAt: now,
      };
      await db.attachments.put(storedAtt);

      await this.dispatchSingleMessage({
        conv,
        self,
        messageId: msgId,
        kind: isImage ? 'image' : 'file',
        text: i === 0 ? trimmedText : '',
        replyToId: i === 0 ? params.replyToId : undefined,
        attachment: meta,
        blob: file,
      });
    }
  }

  private async sendSystemMessage(conversationId: string, text: string): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const conv = await db.conversations.get(conversationId);
    if (!conv) return;
    await this.dispatchSingleMessage({
      conv,
      self,
      kind: 'system',
      text,
    });
  }

  private async dispatchSingleMessage(params: {
    conv: StoredConversation;
    self: LocalProfile;
    messageId?: string;
    kind: 'text' | 'image' | 'file' | 'system';
    text: string;
    replyToId?: string;
    attachment?: P2PAttachmentMeta;
    blob?: Blob;
  }): Promise<void> {
    const { conv, self } = params;
    const messageId = params.messageId ?? crypto.randomUUID();
    const now = Date.now();
    const lamport = await nextLamportTick();

    const stored: StoredMessage = {
      id: messageId,
      conversationId: conv.id,
      conversationType: conv.type,
      senderId: self.peerId,
      senderName: self.displayName,
      kind: params.kind,
      text: params.text,
      replyToId: params.replyToId,
      attachmentId: params.attachment?.attachmentId,
      attachmentMeta: params.attachment,
      createdAt: now,
      lamport,
      reactions: {},
      reactionOps: {},
      status: 'queued',
      deliveredTo: [],
      readBy: [],
    };

    await db.transaction('rw', db.messages, db.conversations, async () => {
      await db.messages.put(stored);
      await db.conversations.update(conv.id, {
        updatedAt: now,
        lastMessageAt: now,
        lastMessageText: formatMessagePreview(stored),
      });
    });

    const wirePacket: P2PWirePacket = {
      type: 'chat-message',
      message: toWireMessage(stored),
    };

    const targetPeerIds = conv.participantIds.filter((id) => id !== self.peerId);
    let sentAny = false;

    for (const targetPeerId of targetPeerIds) {
      this.webrtc.ensureConnection(targetPeerId);
      // If older packets are still queued for this peer, queue this one behind them.
      const backlog = await db.outbox.where('targetPeerId').equals(targetPeerId).count();
      const sent = backlog === 0 && this.webrtc.sendPacket(targetPeerId, wirePacket);
      if (sent) {
        sentAny = true;
        if (params.attachment && params.blob && params.blob.size > 0) {
          void this.webrtc.sendBlobOverMediaChannel(
            targetPeerId,
            params.attachment.attachmentId,
            params.blob
          );
        }
      } else {
        await queueOutboxPacket(targetPeerId, conv.id, `msg-${messageId}`, wirePacket);
      }
    }

    if (sentAny) {
      await db.messages.update(messageId, { status: 'sent' });
    }
  }

  public async toggleReaction(
    conversationId: string,
    messageId: string,
    emoji: string
  ): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const msg = await db.messages.get(messageId);
    const conv = await db.conversations.get(conversationId);
    if (!msg || !conv) return;

    const currentUsers = msg.reactions[emoji] ?? [];
    const action: 'add' | 'remove' = currentUsers.includes(self.peerId) ? 'remove' : 'add';
    const at = Date.now();

    await applyReactionUpdate({
      messageId,
      emoji,
      peerId: self.peerId,
      action,
      at,
    });

    const packet: P2PWirePacket = {
      type: 'reaction-update',
      conversationId,
      messageId,
      emoji,
      peerId: self.peerId,
      action,
      at,
    };

    for (const pid of conv.participantIds) {
      if (pid === self.peerId) continue;
      if (!this.webrtc.sendPacket(pid, packet)) {
        await queueOutboxPacket(pid, conversationId, `react-${messageId}-${emoji}-${self.peerId}`, packet);
      }
    }
  }

  public sendTyping(conversationId: string, isTyping: boolean): void {
    const self = this.selfProfile;
    if (!self) return;
    void db.conversations.get(conversationId).then((conv) => {
      if (!conv) return;
      const pkt: P2PWirePacket = {
        type: 'typing',
        conversationId,
        peerId: self.peerId,
        isTyping,
      };
      for (const pid of conv.participantIds) {
        if (pid !== self.peerId) {
          this.webrtc.sendPacket(pid, pkt);
        }
      }
    });
  }

  public async markConversationRead(conversationId: string): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const conv = await db.conversations.get(conversationId);
    if (!conv) return;

    if (conv.unreadCount > 0) {
      await db.conversations.update(conversationId, { unreadCount: 0 });
    }

    const unreadIncoming = await db.messages
      .where('conversationId')
      .equals(conversationId)
      .filter(
        (m) =>
          m.senderId !== self.peerId &&
          m.kind !== 'system' &&
          !(m.readBy ?? []).includes(self.peerId)
      )
      .toArray();

    if (unreadIncoming.length === 0) return;

    const ids = unreadIncoming.map((m) => m.id);
    await applyMessageAck({ messageIds: ids, status: 'read', byPeerId: self.peerId });

    // Group message IDs by sender or notify all participants
    const pkt: P2PWirePacket = {
      type: 'message-ack',
      conversationId,
      messageIds: ids.slice(-200),
      status: 'read',
      byPeerId: self.peerId,
      at: Date.now(),
    };

    for (const pid of conv.participantIds) {
      if (pid === self.peerId) continue;
      if (!this.webrtc.sendPacket(pid, pkt)) {
        await queueOutboxPacket(pid, conversationId, `read-${conversationId}-${ids[ids.length - 1]}`, pkt);
      }
    }
  }

  public async requestAttachmentFromPeers(attachmentId: string, messageId: string, conversationId: string): Promise<void> {
    const conv = await db.conversations.get(conversationId);
    if (!conv) return;
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const pkt: P2PWirePacket = { type: 'attachment-request', attachmentId, messageId };
    for (const pid of conv.participantIds) {
      if (pid !== self.peerId && this.webrtc.sendPacket(pid, pkt)) {
        return;
      }
    }
  }

  public async togglePinConversation(conversationId: string): Promise<void> {
    const conv = await db.conversations.get(conversationId);
    if (!conv) return;
    await db.conversations.update(conversationId, { pinned: !conv.pinned });
  }

  public async deleteConversation(conversationId: string): Promise<void> {
    await db.transaction('rw', db.conversations, db.messages, db.attachments, db.outbox, async () => {
      await db.conversations.delete(conversationId);
      await db.messages.where('conversationId').equals(conversationId).delete();
      await db.attachments.where('conversationId').equals(conversationId).delete();
      await db.outbox.where('conversationId').equals(conversationId).delete();
    });
  }

  public async getPeerTransportStats(peerId: string): Promise<PeerTransportStats | null> {
    return this.webrtc.getPeerStats(peerId);
  }

  public getDebugWebRTC() {
    return this.webrtc.getDebugState();
  }

  public async exportLocalBackup(): Promise<string> {
    const [profile, peers, conversations, messages] = await Promise.all([
      db.profile.toArray(),
      db.peers.toArray(),
      db.conversations.toArray(),
      db.messages.toArray(),
    ]);
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'straytext',
        profile,
        peers,
        conversations,
        messages,
      },
      null,
      2
    );
  }

  public async clearAllLocalHistory(): Promise<void> {
    await db.transaction('rw', db.conversations, db.messages, db.attachments, db.outbox, async () => {
      await db.conversations.clear();
      await db.messages.clear();
      await db.attachments.clear();
      await db.outbox.clear();
    });
    this.pushToast({ title: 'History Cleared', body: 'All local chats and attachments were erased from this device.', tone: 'info' });
  }

  // ─── Internal P2P Handlers ────────────────────────────────────────────────

  private toSignalingPeerInfo(profile: LocalProfile): SignalingPeerInfo {
    return {
      peerId: profile.peerId,
      displayName: profile.displayName,
      deviceType: profile.deviceType,
      osLabel: profile.osLabel,
      avatarColor: profile.avatarColor,
      animalId: profile.animalId,
    };
  }

  private async persistDiscoveredPeer(peer: SignalingPeerInfo): Promise<void> {
    const existing = await db.peers.get(peer.peerId);
    const now = Date.now();
    await db.peers.put({
      peerId: peer.peerId,
      displayName: peer.displayName,
      avatarColor: peer.avatarColor,
      animalId: peer.animalId ?? existing?.animalId,
      avatarDataUrl: existing?.avatarDataUrl,
      deviceType: peer.deviceType,
      osLabel: peer.osLabel,
      roomSecret: existing?.roomSecret,
      isPaired: existing?.isPaired ?? false,
      lastSeenAt: now,
    });

    // Update 1:1 conversation title/color if it exists
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    const directId = makeDirectConversationId(self.peerId, peer.peerId);
    const conv = await db.conversations.get(directId);
    if (conv) {
      await db.conversations.update(directId, {
        title: peer.displayName,
        avatarColor: peer.avatarColor,
      });
    }
  }

  private async handlePairSuccess(peer: SignalingPeerInfo, roomSecret: string): Promise<void> {
    const existing = await db.peers.get(peer.peerId);
    await db.peers.put({
      peerId: peer.peerId,
      displayName: peer.displayName,
      avatarColor: peer.avatarColor,
      animalId: peer.animalId ?? existing?.animalId,
      avatarDataUrl: existing?.avatarDataUrl,
      deviceType: peer.deviceType,
      osLabel: peer.osLabel,
      roomSecret,
      isPaired: true,
      lastSeenAt: Date.now(),
    });
    this.webrtc.ensureConnection(peer.peerId);
    this.pushToast({
      title: 'Devices Paired',
      body: `${peer.displayName} is now paired on this device.`,
      tone: 'success',
    });
  }

  private sendProfileAnnounce(peerId: string, profile: LocalProfile): void {
    this.webrtc.sendPacket(peerId, {
      type: 'profile-announce',
      peerId: profile.peerId,
      displayName: profile.displayName,
      avatarColor: profile.avatarColor,
      animalId: profile.animalId,
      avatarDataUrl: profile.avatarDataUrl,
      deviceType: profile.deviceType,
      osLabel: profile.osLabel,
    });
  }

  private async handlePeerChannelOpen(peerId: string): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());
    this.reconnectState.delete(peerId);
    this.sendProfileAnnounce(peerId, self);

    // 1. Flush queued outbox packets targeted at this peer
    await this.flushOutboxForPeer(peerId);

    // 2. Initiate anti-entropy Sync Hello for 1:1 and shared group chats
    const hello = await buildSyncHelloForPeer(self.peerId, peerId);
    this.webrtc.sendPacket(peerId, hello);
    this.emit();
  }

  // ─── Outbox delivery ───────────────────────────────────────────────────────

  private startOutboxTimer(): void {
    if (this.outboxTimer !== null || typeof window === 'undefined') return;
    this.outboxTimer = window.setInterval(() => {
      void this.flushAllOutbox();
    }, 4000);
    window.addEventListener('online', () => {
      void this.flushAllOutbox();
    });
  }

  /** Retry every queued packet. Called on a timer, after reconnect and on reconnect events. */
  private async flushAllOutbox(): Promise<void> {
    if (this.flushRunning) return;
    this.flushRunning = true;
    try {
      const pending = await db.outbox.toArray();
      const peerIds = new Set(pending.map((entry) => entry.targetPeerId));
      for (const peerId of peerIds) {
        if (this.webrtc.isChannelOpen(peerId)) {
          await this.flushOutboxForPeer(peerId);
        } else {
          await this.schedulePeerReconnect(peerId);
        }
      }
    } catch (err) {
      console.warn('[straytext] outbox flush failed', err);
    } finally {
      this.flushRunning = false;
    }
  }

  /** Rebuild a dead peer transport with backoff, but only while work is queued. */
  private async schedulePeerReconnect(peerId: string): Promise<void> {
    const queued = await db.outbox.where('targetPeerId').equals(peerId).count();
    if (queued === 0) {
      this.reconnectState.delete(peerId);
      return;
    }

    const now = Date.now();
    const state = this.reconnectState.get(peerId) ?? { attempts: 0, nextAt: 0 };
    if (now < state.nextAt) return;

    const status = this.webrtc.getStatus(peerId);
    if (status === 'connecting') {
      // Give an in-flight negotiation time to finish before tearing it down.
      state.nextAt = now + 4000;
      this.reconnectState.set(peerId, state);
      return;
    }

    state.attempts += 1;
    state.nextAt = now + Math.min(20_000, 1500 * Math.pow(2, Math.min(state.attempts, 4)));
    this.reconnectState.set(peerId, state);
    this.webrtc.ensureConnection(peerId, true);
  }

  /** Send every stored packet for one peer, in creation order. */
  private async flushOutboxForPeer(peerId: string): Promise<void> {
    if (!this.webrtc.isChannelOpen(peerId)) return;
    const pending = await db.outbox.where('targetPeerId').equals(peerId).sortBy('createdAt');

    for (const item of pending) {
      if (this.outboxInFlight.has(item.id)) continue;
      this.outboxInFlight.add(item.id);
      try {
        let parsed: unknown;
        try {
          parsed = JSON.parse(item.packetJson);
        } catch {
          await db.outbox.delete(item.id);
          continue;
        }
        const checked = P2PWirePacketSchema.safeParse(parsed);
        if (!checked.success) {
          await db.outbox.delete(item.id);
          continue;
        }
        const sent = this.webrtc.sendPacket(peerId, checked.data);
        if (!sent) {
          await db.outbox.update(item.id, { attempts: item.attempts + 1 });
          continue;
        }

        await db.outbox.delete(item.id);
        this.reconnectState.delete(peerId);

        if (checked.data.type === 'chat-message') {
          const msg = await db.messages.get(checked.data.message.id);
          if (msg && msg.status === 'queued') {
            await db.messages.update(msg.id, { status: 'sent' });
          }
          if (checked.data.message.attachment) {
            const att = await db.attachments.get(checked.data.message.attachment.attachmentId);
            if (att?.blob && att.blob.size > 0) {
              void this.webrtc.sendBlobOverMediaChannel(peerId, att.id, att.blob);
            }
          }
        }
      } finally {
        this.outboxInFlight.delete(item.id);
      }
    }
  }

  private async handleIncomingPacket(fromPeerId: string, packet: P2PWirePacket): Promise<void> {
    const self = this.selfProfile ?? (await ensureLocalIdentity());

    switch (packet.type) {
      case 'profile-announce': {
        const existing = await db.peers.get(packet.peerId);
        await db.peers.put({
          peerId: packet.peerId,
          displayName: packet.displayName,
          avatarColor: packet.avatarColor,
          animalId: packet.animalId ?? existing?.animalId,
          avatarDataUrl: packet.avatarDataUrl ?? existing?.avatarDataUrl,
          deviceType: packet.deviceType,
          osLabel: packet.osLabel,
          roomSecret: existing?.roomSecret,
          isPaired: existing?.isPaired ?? false,
          lastSeenAt: Date.now(),
        });
        const directId = makeDirectConversationId(self.peerId, packet.peerId);
        const conv = await db.conversations.get(directId);
        if (conv) {
          await db.conversations.update(directId, {
            title: packet.displayName,
            avatarColor: packet.avatarColor,
            avatarDataUrl: packet.avatarDataUrl ?? conv.avatarDataUrl,
          });
        }
        break;
      }

      case 'chat-message': {
        await this.receiveMessagePayload(fromPeerId, packet.message, self, true);
        break;
      }

      case 'message-ack': {
        await applyMessageAck({
          messageIds: packet.messageIds,
          status: packet.status,
          byPeerId: packet.byPeerId,
        });
        break;
      }

      case 'reaction-update': {
        await applyReactionUpdate({
          messageId: packet.messageId,
          emoji: packet.emoji,
          peerId: packet.peerId,
          action: packet.action,
          at: packet.at,
        });
        break;
      }

      case 'typing': {
        const key = `${packet.conversationId}::${packet.peerId}`;
        const existingTimer = this.typingTimers.get(key);
        if (existingTimer) window.clearTimeout(existingTimer);

        const currentList = this.snapshot.typingByConversation[packet.conversationId] ?? [];
        let nextList: string[];
        if (packet.isTyping) {
          nextList = currentList.includes(packet.peerId)
            ? currentList
            : [...currentList, packet.peerId];
          const timer = window.setTimeout(() => {
            const cur = this.snapshot.typingByConversation[packet.conversationId] ?? [];
            this.snapshot = {
              ...this.snapshot,
              typingByConversation: {
                ...this.snapshot.typingByConversation,
                [packet.conversationId]: cur.filter((id) => id !== packet.peerId),
              },
            };
            this.emit();
          }, 4000);
          this.typingTimers.set(key, timer);
        } else {
          nextList = currentList.filter((id) => id !== packet.peerId);
        }

        this.snapshot = {
          ...this.snapshot,
          typingByConversation: {
            ...this.snapshot.typingByConversation,
            [packet.conversationId]: nextList,
          },
        };
        this.emit();
        break;
      }

      case 'group-invite': {
        const changed = await upsertGroupConversation(packet.group);
        if (changed) {
          const inviter = await db.peers.get(packet.invitedBy);
          this.pushToast({
            title: `Added to ${packet.group.name}`,
            body: `${inviter?.displayName ?? 'A peer'} invited you to a P2P group chat.`,
            tone: 'info',
            conversationId: packet.group.groupId,
          });
        }
        break;
      }

      case 'group-state-update': {
        await upsertGroupConversation(packet.group);
        break;
      }

      case 'sync-hello': {
        const { batches, groupInvites, attachmentIdsToSend } = await computeMissingSyncBatches(
          self.peerId,
          fromPeerId,
          packet
        );
        for (const invite of groupInvites) {
          this.webrtc.sendPacket(fromPeerId, invite);
        }
        for (const batch of batches) {
          this.webrtc.sendPacket(fromPeerId, batch);
        }
        for (const attId of attachmentIdsToSend) {
          const att = await db.attachments.get(attId);
          if (att?.blob && att.blob.size > 0) {
            void this.webrtc.sendBlobOverMediaChannel(fromPeerId, att.id, att.blob);
          }
        }
        break;
      }

      case 'sync-batch': {
        if (packet.group) {
          await upsertGroupConversation(packet.group);
        }
        for (const msg of packet.messages) {
          await this.receiveMessagePayload(fromPeerId, msg, self, false);
        }
        break;
      }

      case 'attachment-request': {
        const att = await db.attachments.get(packet.attachmentId);
        if (att?.blob && att.blob.size > 0) {
          void this.webrtc.sendBlobOverMediaChannel(fromPeerId, att.id, att.blob);
        }
        break;
      }
    }
  }

  private async receiveMessagePayload(
    fromPeerId: string,
    payload: P2PChatMessagePayload,
    self: LocalProfile,
    notifyIfInactive: boolean
  ): Promise<void> {
    await nextLamportTick(payload.lamport);

    // Ensure conversation record exists before inserting message
    if (payload.conversationType === 'direct') {
      const expectedId = makeDirectConversationId(self.peerId, fromPeerId);
      if (payload.conversationId !== expectedId) return;
      const existingConv = await db.conversations.get(expectedId);
      if (!existingConv) {
        const peer = await db.peers.get(fromPeerId);
        await db.conversations.put({
          id: expectedId,
          type: 'direct',
          title: peer?.displayName ?? payload.senderName,
          avatarColor: peer?.avatarColor ?? '#007AFF',
          avatarDataUrl: peer?.avatarDataUrl,
          participantIds: [self.peerId, fromPeerId],
          epoch: 1,
          createdAt: payload.createdAt,
          updatedAt: payload.createdAt,
          lastMessageText: '',
          lastMessageAt: 0,
          unreadCount: 0,
          pinned: false,
          muted: false,
        });
      }
    } else {
      const conv = await db.conversations.get(payload.conversationId);
      if (!conv) return;
    }

    const isActive = this.activeConversationId === payload.conversationId;
    const isFromOther = payload.senderId !== self.peerId;
    const { inserted } = await upsertIncomingMessage(payload, self.peerId, {
      incrementUnread: isFromOther && !isActive,
    });

    if (payload.attachment) {
      const cachedBlob = this.completedBlobCache.get(payload.attachment.attachmentId);
      if (cachedBlob) {
        this.completedBlobCache.delete(payload.attachment.attachmentId);
        await db.attachments.update(payload.attachment.attachmentId, {
          blob: cachedBlob,
          transferState: 'complete',
          bytesTransferred: cachedBlob.size,
        });
      }
    }

    if (inserted && isFromOther) {
      const ackStatus = isActive ? 'read' : 'delivered';
      this.webrtc.sendPacket(fromPeerId, {
        type: 'message-ack',
        conversationId: payload.conversationId,
        messageIds: [payload.id],
        status: ackStatus,
        byPeerId: self.peerId,
        at: Date.now(),
      });
      if (isActive) {
        await applyMessageAck({ messageIds: [payload.id], status: 'read', byPeerId: self.peerId });
      } else if (notifyIfInactive) {
        this.pushToast({
          title: payload.senderName,
          body: formatMessagePreview({
            kind: payload.kind,
            text: payload.text,
            attachmentMeta: payload.attachment,
          }),
          tone: 'info',
          conversationId: payload.conversationId,
        });
      }
    }
  }

  private async handleIncomingMediaChunk(
    _fromPeerId: string,
    chunk: { attachmentId: string; chunkIndex: number; totalChunks: number; data: Uint8Array }
  ): Promise<void> {
    let acc = this.incomingChunks.get(chunk.attachmentId);
    if (!acc) {
      acc = {
        totalChunks: chunk.totalChunks,
        receivedCount: 0,
        chunks: new Array<Uint8Array | undefined>(chunk.totalChunks),
        bytesReceived: 0,
        lastDbUpdate: 0,
      };
      this.incomingChunks.set(chunk.attachmentId, acc);
    }

    if (chunk.chunkIndex >= acc.totalChunks) return;
    if (!acc.chunks[chunk.chunkIndex]) {
      acc.chunks[chunk.chunkIndex] = new Uint8Array(chunk.data);
      acc.receivedCount++;
      acc.bytesReceived += chunk.data.byteLength;
    }

    const now = Date.now();
    if (acc.receivedCount >= acc.totalChunks) {
      this.incomingChunks.delete(chunk.attachmentId);
      const att = await db.attachments.get(chunk.attachmentId);
      const parts = acc.chunks.filter((c): c is Uint8Array => Boolean(c));
      const blob = new Blob(parts as BlobPart[], { type: att?.mimeType ?? 'application/octet-stream' });
      if (att) {
        await db.attachments.update(chunk.attachmentId, {
          blob,
          transferState: 'complete',
          bytesTransferred: blob.size,
        });
      } else {
        // Metadata packet on chatChannel is still committing to IndexedDB; cache blob briefly
        this.completedBlobCache.set(chunk.attachmentId, blob);
      }
    } else if (now - acc.lastDbUpdate > 250) {
      acc.lastDbUpdate = now;
      await db.attachments.update(chunk.attachmentId, {
        transferState: 'transferring',
        bytesTransferred: acc.bytesReceived,
      });
    }
  }
}

export const messengerEngine = new MessengerEngine();
if (typeof window !== 'undefined') {
  (window as unknown as { __driftEngine?: MessengerEngine }).__driftEngine = messengerEngine;
}
