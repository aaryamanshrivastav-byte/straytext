import {
  ServerSignalMessageSchema,
  type ClientSignalMessage,
  type DiscoveryScope,
  type ServerSignalMessage,
  type SignalingPeerInfo,
  type WebRTCSignalData,
} from '../../shared/protocol';

export interface DiscoveredPeer {
  peer: SignalingPeerInfo;
  scopes: Set<DiscoveryScope>;
  scopeKeys: Set<string>;
}

export type SignalingStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ServerRuntimeInfo {
  mode: 'lan' | 'hosted';
  lanUrls: string[];
  isPrivateClient: boolean;
  serverVersion: string;
}

export type SignalingEventHandler = {
  onStatusChange?: (status: SignalingStatus, url: string) => void;
  onWelcome?: (info: ServerRuntimeInfo) => void;
  onPeersChanged?: (peers: DiscoveredPeer[]) => void;
  onPeerJoined?: (peer: SignalingPeerInfo, scope: DiscoveryScope) => void;
  onPeerUpdated?: (peer: SignalingPeerInfo) => void;
  onPeerLeft?: (peerId: string) => void;
  onPairKey?: (pairKey: string, expiresAt: number) => void;
  onPairSuccess?: (peer: SignalingPeerInfo, roomSecret: string) => void;
  onPairError?: (reason: string) => void;
  onSignal?: (from: string, data: WebRTCSignalData) => void;
};

export function resolveDefaultSignalingUrl(customUrl?: string): string {
  if (customUrl && customUrl.trim().length > 0) {
    const trimmed = customUrl.trim();
    if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
      return trimmed.endsWith('/ws') ? trimmed : `${trimmed.replace(/\/+$/, '')}/ws`;
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const wsProto = trimmed.startsWith('https://') ? 'wss://' : 'ws://';
      const rest = trimmed.replace(/^https?:\/\//, '').replace(/\/+$/, '');
      return rest.endsWith('/ws') ? `${wsProto}${rest}` : `${wsProto}${rest}/ws`;
    }
    // Bare host:port like 192.168.1.42:3000
    const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss://' : 'ws://';
    const clean = trimmed.replace(/\/+$/, '');
    return clean.endsWith('/ws') ? `${proto}${clean}` : `${proto}${clean}/ws`;
  }

  const envUrl = import.meta.env.VITE_SIGNALING_URL as string | undefined;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim();
  }

  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }
  return 'ws://127.0.0.1:3000/ws';
}

export class SignalingClient {
  private ws: WebSocket | null = null;
  private status: SignalingStatus = 'disconnected';
  private url: string = '';
  private selfPeer: SignalingPeerInfo | null = null;
  private roomSecrets: string[] = [];
  private joinedRooms: string[] = [];
  private allowNetworkDiscovery = true;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempt = 0;
  private intentionalClose = false;
  private pendingMessages: ClientSignalMessage[] = [];
  private discovered = new Map<string, DiscoveredPeer>();
  private handlers: SignalingEventHandler;

  constructor(handlers: SignalingEventHandler) {
    this.handlers = handlers;
  }

  public getStatus(): SignalingStatus {
    return this.status;
  }

  public getUrl(): string {
    return this.url;
  }

  public getDiscoveredPeers(): DiscoveredPeer[] {
    return Array.from(this.discovered.values());
  }

  public connect(params: {
    peer: SignalingPeerInfo;
    roomSecrets: string[];
    joinedRooms: string[];
    allowNetworkDiscovery: boolean;
    customSignalingUrl?: string;
  }): void {
    this.selfPeer = params.peer;
    this.roomSecrets = params.roomSecrets;
    this.joinedRooms = params.joinedRooms;
    this.allowNetworkDiscovery = params.allowNetworkDiscovery;
    const targetUrl = resolveDefaultSignalingUrl(params.customSignalingUrl);

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) && this.url === targetUrl) {
      return;
    }

    const preserved = [...this.pendingMessages];
    this.disconnect();
    this.pendingMessages = preserved;
    this.intentionalClose = false;
    this.url = targetUrl;
    this.openSocket();
  }

  public updateRegistration(params: {
    peer: SignalingPeerInfo;
    roomSecrets: string[];
    allowNetworkDiscovery: boolean;
  }): void {
    this.selfPeer = params.peer;
    this.roomSecrets = params.roomSecrets;
    this.allowNetworkDiscovery = params.allowNetworkDiscovery;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({
        type: 'update-profile',
        displayName: params.peer.displayName,
        avatarColor: params.peer.avatarColor,
        animalId: params.peer.animalId,
      });
    }
  }

  public addRoomSecretAndSync(roomSecret: string): void {
    if (!this.roomSecrets.includes(roomSecret)) {
      this.roomSecrets = [...this.roomSecrets, roomSecret];
    }
  }

  public joinRoom(roomCode: string): void {
    const normalized = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(normalized)) return;
    if (!this.joinedRooms.includes(normalized)) {
      this.joinedRooms = [...this.joinedRooms, normalized];
    }
    this.send({ type: 'room-join', roomCode: normalized });
  }

  public leaveRoom(roomCode: string): void {
    const normalized = roomCode.trim().toUpperCase();
    this.joinedRooms = this.joinedRooms.filter((r) => r !== normalized);
    this.send({ type: 'room-leave', roomCode: normalized });
    // Remove peers only discovered via this room
    const key = `room:${normalized}`;
    for (const [peerId, entry] of this.discovered.entries()) {
      entry.scopeKeys.delete(key);
      if (entry.scopeKeys.size === 0) {
        this.discovered.delete(peerId);
        this.handlers.onPeerLeft?.(peerId);
      }
    }
    this.handlers.onPeersChanged?.(this.getDiscoveredPeers());
  }

  public initiatePairing(): void {
    this.send({ type: 'pair-initiate' });
  }

  public joinPairing(pairKey: string): void {
    this.send({ type: 'pair-join', pairKey: pairKey.trim() });
  }

  public unpair(roomSecret: string): void {
    this.roomSecrets = this.roomSecrets.filter((s) => s !== roomSecret);
    this.send({ type: 'unpair', roomSecret });
  }

  public sendSignal(to: string, data: WebRTCSignalData): void {
    this.send({ type: 'signal', to, data });
  }

  public disconnect(): void {
    this.intentionalClose = true;
    this.pendingMessages = [];
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.discovered.clear();
    this.setStatus('disconnected');
  }

  private setStatus(status: SignalingStatus): void {
    this.status = status;
    this.handlers.onStatusChange?.(status, this.url);
  }

  private openSocket(): void {
    if (!this.url || !this.selfPeer) return;
    this.setStatus('connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.setStatus('error');
      this.scheduleReconnect();
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws || !this.selfPeer) return;
      this.reconnectAttempt = 0;
      this.setStatus('connected');
      this.send({
        type: 'register',
        peer: this.selfPeer,
        roomSecrets: this.roomSecrets,
        allowNetworkDiscovery: this.allowNetworkDiscovery,
      });
      for (const roomCode of this.joinedRooms) {
        if (/^[A-Z0-9]{5}$/.test(roomCode)) {
          this.send({ type: 'room-join', roomCode });
        }
      }

      // Deliver anything requested before the socket opened (pair codes, signals).
      const queued = this.pendingMessages;
      this.pendingMessages = [];
      for (const message of queued) {
        this.send(message);
      }

      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping' });
      }, 20_000);
    };

    ws.onmessage = (event) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const parsed = ServerSignalMessageSchema.safeParse(raw);
      if (!parsed.success) return;
      this.handleMessage(parsed.data);
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.setStatus('error');
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.discovered.clear();
      this.handlers.onPeersChanged?.([]);
      this.setStatus('disconnected');
      if (!this.intentionalClose) {
        this.scheduleReconnect();
      }
    };
  }

  private scheduleReconnect(): void {
    if (this.intentionalClose) return;
    if (this.reconnectTimer !== null) return;
    const delay = Math.min(15_000, 800 * Math.pow(1.6, this.reconnectAttempt)) + Math.random() * 400;
    this.reconnectAttempt++;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private send(msg: ClientSignalMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch {
        this.enqueueMessage(msg);
      }
      return;
    }
    this.enqueueMessage(msg);
  }

  /** Hold messages until the socket opens, so a quick pair tap is not lost. */
  private enqueueMessage(msg: ClientSignalMessage): void {
    if (msg.type === 'ping') return;
    this.pendingMessages.push(msg);
    if (this.pendingMessages.length > 50) {
      this.pendingMessages.shift();
    }
  }

  private handleMessage(msg: ServerSignalMessage): void {
    switch (msg.type) {
      case 'welcome':
        this.handlers.onWelcome?.({
          mode: msg.mode,
          lanUrls: msg.lanUrls,
          isPrivateClient: msg.isPrivateClient,
          serverVersion: msg.serverVersion,
        });
        break;

      case 'peers': {
        for (const peer of msg.peers) {
          this.upsertDiscovered(peer, msg.scope, msg.scopeKey);
        }
        this.handlers.onPeersChanged?.(this.getDiscoveredPeers());
        break;
      }

      case 'peer-joined': {
        this.upsertDiscovered(msg.peer, msg.scope, msg.scopeKey);
        this.handlers.onPeerJoined?.(msg.peer, msg.scope);
        this.handlers.onPeersChanged?.(this.getDiscoveredPeers());
        break;
      }

      case 'peer-updated': {
        const entry = this.discovered.get(msg.peer.peerId);
        if (entry) {
          entry.peer = msg.peer;
          this.handlers.onPeersChanged?.(this.getDiscoveredPeers());
        }
        this.handlers.onPeerUpdated?.(msg.peer);
        break;
      }

      case 'peer-left': {
        const entry = this.discovered.get(msg.peerId);
        if (entry) {
          entry.scopeKeys.delete(msg.scopeKey);
          if (entry.scopeKeys.size === 0) {
            this.discovered.delete(msg.peerId);
            this.handlers.onPeerLeft?.(msg.peerId);
          }
          this.handlers.onPeersChanged?.(this.getDiscoveredPeers());
        }
        break;
      }

      case 'pair-key':
        this.handlers.onPairKey?.(msg.pairKey, msg.expiresAt);
        break;

      case 'pair-success':
        this.addRoomSecretAndSync(msg.roomSecret);
        this.upsertDiscovered(msg.peer, 'paired', `paired:${msg.roomSecret}`);
        this.handlers.onPairSuccess?.(msg.peer, msg.roomSecret);
        this.handlers.onPeersChanged?.(this.getDiscoveredPeers());
        break;

      case 'pair-error':
        this.handlers.onPairError?.(msg.reason);
        break;

      case 'signal':
        this.handlers.onSignal?.(msg.from, msg.data);
        break;

      case 'pong':
        break;
    }
  }

  private upsertDiscovered(peer: SignalingPeerInfo, scope: DiscoveryScope, scopeKey: string): void {
    const existing = this.discovered.get(peer.peerId);
    if (existing) {
      existing.peer = peer;
      existing.scopes.add(scope);
      existing.scopeKeys.add(scopeKey);
    } else {
      this.discovered.set(peer.peerId, {
        peer,
        scopes: new Set([scope]),
        scopeKeys: new Set([scopeKey]),
      });
    }
  }
}
