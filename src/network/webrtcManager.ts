import { P2PWirePacketSchema, type P2PWirePacket, type WebRTCSignalData } from '../../shared/protocol';

const DEFAULT_STUN: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
];

/** Free community TURN relay. Best effort for strict networks; STUN covers most homes. */
const FREE_TURN: RTCIceServer[] = [
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

/**
 * ICE servers for peer connections.
 *
 * Set VITE_ICE_SERVERS (JSON array) to replace the whole list, or set
 * VITE_TURN_URL / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL to use your own relay.
 * Without those, the free public relay is used so devices on different networks
 * can still connect when a direct path fails.
 */
export function buildIceServers(): RTCIceServer[] {
  const env = import.meta.env as unknown as Record<string, string | undefined>;

  const custom = env.VITE_ICE_SERVERS?.trim();
  if (custom) {
    try {
      const parsed: unknown = JSON.parse(custom);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as RTCIceServer[];
      }
    } catch {
      // Bad JSON: fall through to the defaults instead of breaking WebRTC.
    }
  }

  const servers: RTCIceServer[] = [...DEFAULT_STUN];
  const turnUrls = env.VITE_TURN_URL?.split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  const username = env.VITE_TURN_USERNAME?.trim();
  const credential = env.VITE_TURN_CREDENTIAL?.trim();

  if (turnUrls && turnUrls.length > 0 && username && credential) {
    servers.push({ urls: turnUrls, username, credential });
  } else {
    servers.push(...FREE_TURN);
  }

  return servers;
}

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = buildIceServers();

export const MEDIA_CHUNK_SIZE = 32 * 1024; // 32 KB
const BUFFER_HIGH_WATER = 512 * 1024; // 512 KB
const BUFFER_LOW_WATER = 128 * 1024;

export type PeerConnectionStatus = 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed';

export interface PeerTransportStats {
  peerId: string;
  connectionState: PeerConnectionStatus;
  iceConnectionState: RTCIceConnectionState;
  chatChannelState: RTCDataChannelState | 'none';
  mediaChannelState: RTCDataChannelState | 'none';
  localCandidateType?: string;
  remoteCandidateType?: string;
  bytesSent: number;
  bytesReceived: number;
}

interface ManagedPeer {
  peerId: string;
  pc: RTCPeerConnection;
  chatChannel: RTCDataChannel;
  mediaChannel: RTCDataChannel;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingIceCandidates: RTCIceCandidateInit[];
  signalQueue: Promise<void>;
  status: PeerConnectionStatus;
}

export interface WebRTCManagerHandlers {
  sendSignal: (toPeerId: string, data: WebRTCSignalData) => void;
  onChannelOpen: (peerId: string) => void;
  onChannelClose: (peerId: string) => void;
  onConnectionStatusChange: (peerId: string, status: PeerConnectionStatus) => void;
  onPacket: (peerId: string, packet: P2PWirePacket) => void;
  onMediaChunk: (
    peerId: string,
    chunk: { attachmentId: string; chunkIndex: number; totalChunks: number; data: Uint8Array }
  ) => void;
}

export function encodeMediaChunkFrame(
  attachmentId: string,
  chunkIndex: number,
  totalChunks: number,
  payload: Uint8Array
): ArrayBuffer {
  const idBytes = new TextEncoder().encode(attachmentId);
  if (idBytes.length !== 36) {
    throw new Error('Invalid attachmentId UUID length');
  }
  const buffer = new ArrayBuffer(44 + payload.byteLength);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  bytes.set(idBytes, 0);
  view.setUint32(36, chunkIndex, false);
  view.setUint32(40, totalChunks, false);
  bytes.set(payload, 44);
  return buffer;
}

export function decodeMediaChunkFrame(buffer: ArrayBuffer): {
  attachmentId: string;
  chunkIndex: number;
  totalChunks: number;
  data: Uint8Array;
} | null {
  if (buffer.byteLength < 45) return null;
  const bytes = new Uint8Array(buffer);
  const attachmentId = new TextDecoder().decode(bytes.subarray(0, 36));
  const view = new DataView(buffer);
  const chunkIndex = view.getUint32(36, false);
  const totalChunks = view.getUint32(40, false);
  const data = bytes.subarray(44);
  return { attachmentId, chunkIndex, totalChunks, data };
}

export class WebRTCManager {
  private selfPeerId: string;
  private peers = new Map<string, ManagedPeer>();
  private handlers: WebRTCManagerHandlers;
  private iceServers: RTCIceServer[];

  constructor(selfPeerId: string, handlers: WebRTCManagerHandlers, iceServers = DEFAULT_ICE_SERVERS) {
    this.selfPeerId = selfPeerId;
    this.handlers = handlers;
    this.iceServers = iceServers;
  }

  public setSelfPeerId(peerId: string): void {
    this.selfPeerId = peerId;
  }

  public isChannelOpen(peerId: string): boolean {
    const entry = this.peers.get(peerId);
    return Boolean(entry && entry.chatChannel.readyState === 'open');
  }

  public getStatus(peerId: string): PeerConnectionStatus {
    return this.peers.get(peerId)?.status ?? 'disconnected';
  }

  public getOpenPeerIds(): string[] {
    const ids: string[] = [];
    for (const [id, entry] of this.peers.entries()) {
      if (entry.chatChannel.readyState === 'open') ids.push(id);
    }
    return ids;
  }

  public getDebugState() {
    return Array.from(this.peers.values()).map((e) => ({
      peerId: e.peerId,
      polite: e.polite,
      status: e.status,
      signalingState: e.pc.signalingState,
      iceConnectionState: e.pc.iceConnectionState,
      iceGatheringState: e.pc.iceGatheringState,
      connectionState: e.pc.connectionState,
      chatState: e.chatChannel.readyState,
      mediaState: e.mediaChannel.readyState,
      hasLocal: Boolean(e.pc.localDescription),
      hasRemote: Boolean(e.pc.remoteDescription),
    }));
  }

  public ensureConnection(peerId: string, forceReset = false): void {
    if (peerId === this.selfPeerId) return;
    const existing = this.peers.get(peerId);
    if (existing) {
      if (
        forceReset ||
        existing.pc.connectionState === 'failed' ||
        existing.pc.connectionState === 'closed'
      ) {
        this.closePeer(peerId);
      } else {
        return;
      }
    }
    this.createPeer(peerId, true);
  }

  public closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    try {
      entry.chatChannel.close();
      entry.mediaChannel.close();
      entry.pc.close();
    } catch {
      // ignore
    }
    this.handlers.onConnectionStatusChange(peerId, 'disconnected');
    this.handlers.onChannelClose(peerId);
  }

  public closeAll(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
  }

  public sendPacket(peerId: string, packet: P2PWirePacket): boolean {
    const entry = this.peers.get(peerId);
    if (!entry || entry.chatChannel.readyState !== 'open') {
      return false;
    }
    // Do not pile up packets on a congested channel; the outbox retries them.
    if (entry.chatChannel.bufferedAmount > 4 * 1024 * 1024) {
      return false;
    }
    try {
      entry.chatChannel.send(JSON.stringify(packet));
      return true;
    } catch {
      return false;
    }
  }

  public async sendBlobOverMediaChannel(
    peerId: string,
    attachmentId: string,
    blob: Blob,
    onProgress?: (bytesSent: number, totalBytes: number) => void
  ): Promise<boolean> {
    const entry = this.peers.get(peerId);
    if (!entry) return false;

    if (entry.mediaChannel.readyState === 'connecting') {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 3000);
        entry.mediaChannel.addEventListener(
          'open',
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
    }

    if (entry.mediaChannel.readyState !== 'open') {
      return false;
    }

    const totalSize = blob.size;
    if (totalSize === 0) return true;

    const totalChunks = Math.ceil(totalSize / MEDIA_CHUNK_SIZE);
    const ch = entry.mediaChannel;
    ch.bufferedAmountLowThreshold = BUFFER_LOW_WATER;

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
      if (ch.readyState !== 'open') return false;

      if (ch.bufferedAmount > BUFFER_HIGH_WATER) {
        await new Promise<void>((resolve) => {
          const onLow = () => {
            ch.removeEventListener('bufferedamountlow', onLow);
            resolve();
          };
          ch.addEventListener('bufferedamountlow', onLow);
          // Fallback timeout in case event is missed
          window.setTimeout(() => {
            ch.removeEventListener('bufferedamountlow', onLow);
            resolve();
          }, 250);
        });
      }

      if (ch.readyState !== 'open') return false;

      const start = chunkIndex * MEDIA_CHUNK_SIZE;
      const end = Math.min(totalSize, start + MEDIA_CHUNK_SIZE);
      const slice = await blob.slice(start, end).arrayBuffer();
      const frame = encodeMediaChunkFrame(
        attachmentId,
        chunkIndex,
        totalChunks,
        new Uint8Array(slice)
      );
      ch.send(frame);
      onProgress?.(end, totalSize);
    }

    return true;
  }

  public async handleSignal(fromPeerId: string, data: WebRTCSignalData): Promise<void> {
    if (fromPeerId === this.selfPeerId) return;
    let entry = this.peers.get(fromPeerId);
    if (!entry || entry.pc.connectionState === 'closed' || entry.pc.connectionState === 'failed') {
      if (entry) this.closePeer(fromPeerId);
      entry = this.createPeer(fromPeerId, false);
    }

    const targetEntry = entry;
    targetEntry.signalQueue = targetEntry.signalQueue.then(() =>
      this.processSignalSequential(fromPeerId, targetEntry, data)
    );
    return targetEntry.signalQueue;
  }

  private async processSignalSequential(
    fromPeerId: string,
    entry: ManagedPeer,
    data: WebRTCSignalData
  ): Promise<void> {
    if (this.peers.get(fromPeerId) !== entry) return;
    const { pc } = entry;

    try {
      if (data.sdp) {
        const description = new RTCSessionDescription(data.sdp);
        const readyForOffer =
          !entry.makingOffer &&
          (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
        const offerCollision = description.type === 'offer' && !readyForOffer;

        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) {
          return;
        }

        entry.isSettingRemoteAnswerPending = description.type === 'answer';
        await pc.setRemoteDescription(description);
        entry.isSettingRemoteAnswerPending = false;

        // Flush queued ICE candidates now that remoteDescription is set
        while (entry.pendingIceCandidates.length > 0) {
          const cand = entry.pendingIceCandidates.shift();
          if (cand) {
            await pc.addIceCandidate(cand).catch(() => {});
          }
        }

        if (description.type === 'offer') {
          await pc.setLocalDescription();
          if (pc.localDescription) {
            this.handlers.sendSignal(fromPeerId, {
              sdp: {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              },
            });
          }
        }
      } else if (data.candidate !== undefined) {
        if (data.candidate === null) return;
        if (!pc.remoteDescription) {
          entry.pendingIceCandidates.push(data.candidate);
        } else {
          try {
            await pc.addIceCandidate(data.candidate);
          } catch (err) {
            if (!entry.ignoreOffer) {
              console.warn('[WebRTC] Failed to add ICE candidate', err);
            }
          }
        }
      }
    } catch (err) {
      console.warn('[WebRTC] Signal handling error with', fromPeerId, err);
    }
  }

  public async getPeerStats(peerId: string): Promise<PeerTransportStats | null> {
    const entry = this.peers.get(peerId);
    if (!entry) return null;

    let localCandidateType: string | undefined;
    let remoteCandidateType: string | undefined;
    let bytesSent = 0;
    let bytesReceived = 0;

    try {
      const stats = await entry.pc.getStats();
      let selectedPairId: string | undefined;
      const localCandidates = new Map<string, string>();
      const remoteCandidates = new Map<string, string>();

      stats.forEach((report) => {
        if (report.type === 'transport' && report.selectedCandidatePairId) {
          selectedPairId = report.selectedCandidatePairId;
        }
        if (report.type === 'local-candidate') {
          localCandidates.set(report.id, report.candidateType);
        }
        if (report.type === 'remote-candidate') {
          remoteCandidates.set(report.id, report.candidateType);
        }
        if (report.type === 'data-channel') {
          bytesSent += report.bytesSent ?? 0;
          bytesReceived += report.bytesReceived ?? 0;
        }
      });

      if (selectedPairId) {
        const pair = stats.get(selectedPairId);
        if (pair) {
          localCandidateType = localCandidates.get(pair.localCandidateId);
          remoteCandidateType = remoteCandidates.get(pair.remoteCandidateId);
        }
      } else {
        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            localCandidateType = localCandidates.get(report.localCandidateId);
            remoteCandidateType = remoteCandidates.get(report.remoteCandidateId);
          }
        });
      }
    } catch {
      // ignore stats errors
    }

    return {
      peerId,
      connectionState: entry.status,
      iceConnectionState: entry.pc.iceConnectionState,
      chatChannelState: entry.chatChannel.readyState,
      mediaChannelState: entry.mediaChannel.readyState,
      localCandidateType,
      remoteCandidateType,
      bytesSent,
      bytesReceived,
    };
  }

  private createPeer(peerId: string, initiateOffer: boolean): ManagedPeer {
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceCandidatePoolSize: 2,
      bundlePolicy: 'max-bundle',
    });
    // Deterministic polite/impolite assignment for Perfect Negotiation
    const polite = this.selfPeerId < peerId;

    // Symmetric pre-negotiated DataChannels eliminate asymmetric channel-creation races
    const chatChannel = pc.createDataChannel('drift-chat', {
      ordered: true,
      negotiated: true,
      id: 0,
    });
    const mediaChannel = pc.createDataChannel('drift-media', {
      ordered: true,
      negotiated: true,
      id: 1,
    });
    mediaChannel.binaryType = 'arraybuffer';

    const entry: ManagedPeer = {
      peerId,
      pc,
      chatChannel,
      mediaChannel,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingIceCandidates: [],
      signalQueue: Promise.resolve(),
      status: 'connecting',
    };

    this.peers.set(peerId, entry);
    this.handlers.onConnectionStatusChange(peerId, 'connecting');

    chatChannel.onopen = () => {
      if (this.peers.get(peerId) !== entry) return;
      entry.status = 'connected';
      this.handlers.onConnectionStatusChange(peerId, 'connected');
      this.handlers.onChannelOpen(peerId);
    };

    chatChannel.onclose = () => {
      if (this.peers.get(peerId) !== entry) return;
      if (entry.status !== 'failed') {
        entry.status = 'disconnected';
        this.handlers.onConnectionStatusChange(peerId, 'disconnected');
      }
      this.handlers.onChannelClose(peerId);
    };

    chatChannel.onmessage = (event) => {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const res = P2PWirePacketSchema.safeParse(parsedJson);
      if (!res.success) return;
      this.handlers.onPacket(peerId, res.data);
    };

    mediaChannel.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        const decoded = decodeMediaChunkFrame(event.data);
        if (decoded) {
          this.handlers.onMediaChunk(peerId, decoded);
        }
      } else if (event.data instanceof Blob) {
        event.data.arrayBuffer().then((buf) => {
          const decoded = decodeMediaChunkFrame(buf);
          if (decoded) this.handlers.onMediaChunk(peerId, decoded);
        });
      }
    };

    pc.onicecandidate = ({ candidate }) => {
      if (this.peers.get(peerId) !== entry) return;
      if (candidate) {
        this.handlers.sendSignal(peerId, {
          candidate: {
            candidate: candidate.candidate,
            sdpMid: candidate.sdpMid,
            sdpMLineIndex: candidate.sdpMLineIndex,
            usernameFragment: candidate.usernameFragment,
          },
        });
      }
    };

    const enqueueNegotiation = () => {
      entry.signalQueue = entry.signalQueue.then(async () => {
        if (this.peers.get(peerId) !== entry) return;
        if (pc.signalingState !== 'stable') return;
        try {
          entry.makingOffer = true;
          await pc.setLocalDescription();
          if (pc.localDescription) {
            this.handlers.sendSignal(peerId, {
              sdp: {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              },
            });
          }
        } catch (err) {
          console.warn('[WebRTC] Negotiation error', err);
        } finally {
          entry.makingOffer = false;
        }
      });
    };

    pc.oniceconnectionstatechange = () => {
      if (this.peers.get(peerId) !== entry) return;
      if (pc.iceConnectionState === 'failed') {
        entry.status = 'failed';
        this.handlers.onConnectionStatusChange(peerId, 'failed');
        pc.restartIce();
        enqueueNegotiation();
      } else if (pc.iceConnectionState === 'disconnected') {
        if (chatChannel.readyState !== 'open') {
          entry.status = 'disconnected';
          this.handlers.onConnectionStatusChange(peerId, 'disconnected');
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.peers.get(peerId) !== entry) return;
      if (pc.connectionState === 'connected' && chatChannel.readyState === 'open') {
        entry.status = 'connected';
        this.handlers.onConnectionStatusChange(peerId, 'connected');
      } else if (pc.connectionState === 'failed') {
        entry.status = 'failed';
        this.handlers.onConnectionStatusChange(peerId, 'failed');
      } else if (pc.connectionState === 'closed') {
        entry.status = 'disconnected';
        this.handlers.onConnectionStatusChange(peerId, 'disconnected');
      }
    };

    // With symmetric negotiated:true DataChannels, only the impolite peer initiates immediately,
    // eliminating offer collisions; polite peer initiates after a grace period if no offer arrived.
    if (initiateOffer) {
      if (!polite) {
        queueMicrotask(() => {
          if (this.peers.get(peerId) === entry && pc.signalingState === 'stable' && !pc.localDescription) {
            enqueueNegotiation();
          }
        });
      } else {
        window.setTimeout(() => {
          if (
            this.peers.get(peerId) === entry &&
            pc.signalingState === 'stable' &&
            !pc.localDescription &&
            !pc.remoteDescription
          ) {
            enqueueNegotiation();
          }
        }, 1500);
      }
    }

    return entry;
  }
}
