import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  ClientSignalMessageSchema,
  type DiscoveryScope,
  type ServerSignalMessage,
  type SignalingPeerInfo,
} from '../shared/protocol.js';

export interface SignalingServerOptions {
  hostedMode: boolean;
  trustProxy?: boolean;
  networkSalt?: string;
}

interface ClientRecord {
  ws: WebSocket;
  peer: SignalingPeerInfo;
  scopes: Map<string, { scope: DiscoveryScope; scopeKey: string }>;
  isPrivateClient: boolean;
  isAlive: boolean;
}

interface PairRequest {
  initiatorPeerId: string;
  expiresAt: number;
}

export function normalizeIp(rawIp: string | undefined): string {
  if (!rawIp) return '';
  let ip = rawIp.trim();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }
  return ip;
}

export function isPrivateOrLoopbackIp(rawIp: string): boolean {
  const ip = normalizeIp(rawIp);
  if (!ip) return false;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;

  // IPv4 private / link-local
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }

  // IPv6 link-local (fe80::/10) or unique local (fc00::/7)
  const lower = ip.toLowerCase();
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  return false;
}

export function getNetworkPrefix(rawIp: string): string {
  const ip = normalizeIp(rawIp);
  if (!ip) return 'unknown';
  if (ip.includes('.')) return ip;
  // Normalize IPv6 to /64 prefix
  const parts = ip.split(':').filter(Boolean);
  return parts.slice(0, 4).join(':') || ip;
}

export class SignalingHub {
  private clients = new Map<string, ClientRecord>();
  private socketToPeerId = new Map<WebSocket, string>();
  private scopeMembers = new Map<string, Set<string>>();
  private pairRequests = new Map<string, PairRequest>();
  private readonly salt: string;
  private readonly options: SignalingServerOptions;

  constructor(options: SignalingServerOptions) {
    this.options = options;
    this.salt = options.networkSalt ?? crypto.randomBytes(16).toString('hex');
  }

  public get clientCount(): number {
    return this.clients.size;
  }

  public handleConnection(ws: WebSocket, remoteAddress: string | undefined, lanUrls: string[]): void {
    const ip = normalizeIp(remoteAddress);
    const isPrivate = isPrivateOrLoopbackIp(ip);

    ws.on('message', (raw) => {
      let parsedJson: unknown;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        if (text.length > 128 * 1024) return;
        parsedJson = JSON.parse(text);
      } catch {
        return;
      }

      const result = ClientSignalMessageSchema.safeParse(parsedJson);
      if (!result.success) return;

      this.handleMessage(ws, result.data, ip, isPrivate, lanUrls);
    });

    ws.on('close', () => {
      this.handleDisconnect(ws);
    });

    ws.on('error', () => {
      this.handleDisconnect(ws);
    });
  }

  public pruneStalePairRequests(now = Date.now()): void {
    for (const [key, req] of this.pairRequests.entries()) {
      if (req.expiresAt <= now) {
        this.pairRequests.delete(key);
      }
    }
  }

  public heartbeat(): void {
    for (const [peerId, client] of this.clients.entries()) {
      if (!client.isAlive) {
        this.removePeer(peerId);
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        this.removePeer(peerId);
      }
    }
  }

  public markAlive(ws: WebSocket): void {
    const peerId = this.socketToPeerId.get(ws);
    if (!peerId) return;
    const client = this.clients.get(peerId);
    if (client) client.isAlive = true;
  }

  private send(ws: WebSocket, msg: ServerSignalMessage): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private handleMessage(
    ws: WebSocket,
    msg: ReturnType<typeof ClientSignalMessageSchema.parse>,
    ip: string,
    isPrivate: boolean,
    lanUrls: string[]
  ): void {
    if (msg.type === 'ping') {
      this.markAlive(ws);
      this.send(ws, { type: 'pong' });
      return;
    }

    if (msg.type === 'register') {
      // Disconnect previous socket for same peerId if reconnecting rapidly
      const existing = this.clients.get(msg.peer.peerId);
      if (existing && existing.ws !== ws) {
        this.removePeer(msg.peer.peerId);
        try {
          existing.ws.close(1000, 'Replaced by new connection');
        } catch {
          // ignore
        }
      }

      const record: ClientRecord = {
        ws,
        peer: msg.peer,
        scopes: new Map(),
        isPrivateClient: isPrivate,
        isAlive: true,
      };
      this.clients.set(msg.peer.peerId, record);
      this.socketToPeerId.set(ws, msg.peer.peerId);

      this.send(ws, {
        type: 'welcome',
        peerId: msg.peer.peerId,
        mode: this.options.hostedMode ? 'hosted' : 'lan',
        lanUrls,
        isPrivateClient: isPrivate,
        serverVersion: '1.0.0',
      });

      // Primary LAN scope: in LAN mode, private/local clients join local LAN discovery
      if (!this.options.hostedMode && isPrivate) {
        this.joinScope(msg.peer.peerId, 'lan', 'lan:local');
      } else if (this.options.hostedMode && msg.allowNetworkDiscovery && ip) {
        // Optional network heuristic in Hosted mode (never presented as verified LAN)
        const prefix = getNetworkPrefix(ip);
        const hash = crypto.createHmac('sha256', this.salt).update(prefix).digest('hex').slice(0, 16);
        this.joinScope(msg.peer.peerId, 'network-hint', `net:${hash}`);
      }

      // Join persistent paired device channels
      for (const secret of msg.roomSecrets) {
        this.joinScope(msg.peer.peerId, 'paired', `paired:${secret}`);
      }
      return;
    }

    const peerId = this.socketToPeerId.get(ws);
    if (!peerId) return;
    const client = this.clients.get(peerId);
    if (!client) return;
    client.isAlive = true;

    switch (msg.type) {
      case 'update-profile': {
        client.peer = {
          ...client.peer,
          displayName: msg.displayName,
          avatarColor: msg.avatarColor,
          animalId: msg.animalId ?? client.peer.animalId,
        };
        const notified = new Set<string>();
        for (const fullKey of client.scopes.keys()) {
          const members = this.scopeMembers.get(fullKey);
          if (!members) continue;
          for (const memberId of members) {
            if (memberId === peerId || notified.has(memberId)) continue;
            notified.add(memberId);
            const target = this.clients.get(memberId);
            if (target) {
              this.send(target.ws, { type: 'peer-updated', peer: client.peer });
            }
          }
        }
        break;
      }

      case 'pair-initiate': {
        this.pruneStalePairRequests();
        // Remove any previous pending pair request from this peer
        for (const [key, req] of this.pairRequests.entries()) {
          if (req.initiatorPeerId === peerId) {
            this.pairRequests.delete(key);
          }
        }
        let pairKey = '';
        for (let i = 0; i < 10; i++) {
          const candidate = String(crypto.randomInt(100000, 1000000));
          if (!this.pairRequests.has(candidate)) {
            pairKey = candidate;
            break;
          }
        }
        if (!pairKey) return;
        const expiresAt = Date.now() + 5 * 60 * 1000;
        this.pairRequests.set(pairKey, { initiatorPeerId: peerId, expiresAt });
        this.send(ws, { type: 'pair-key', pairKey, expiresAt });
        break;
      }

      case 'pair-join': {
        this.pruneStalePairRequests();
        const req = this.pairRequests.get(msg.pairKey);
        if (!req) {
          this.send(ws, { type: 'pair-error', reason: 'Invalid or expired pairing code.' });
          return;
        }
        if (req.initiatorPeerId === peerId) {
          this.send(ws, { type: 'pair-error', reason: 'Cannot pair a device with itself.' });
          return;
        }
        const initiator = this.clients.get(req.initiatorPeerId);
        if (!initiator) {
          this.pairRequests.delete(msg.pairKey);
          this.send(ws, { type: 'pair-error', reason: 'The other device is no longer online.' });
          return;
        }
        this.pairRequests.delete(msg.pairKey);

        const roomSecret = crypto.randomBytes(24).toString('hex');
        const scopeKey = `paired:${roomSecret}`;
        this.joinScope(peerId, 'paired', scopeKey);
        this.joinScope(req.initiatorPeerId, 'paired', scopeKey);

        this.send(ws, {
          type: 'pair-success',
          peer: initiator.peer,
          roomSecret,
        });
        this.send(initiator.ws, {
          type: 'pair-success',
          peer: client.peer,
          roomSecret,
        });
        break;
      }

      case 'unpair': {
        this.leaveScope(peerId, `paired:${msg.roomSecret}`);
        break;
      }

      case 'room-join': {
        this.joinScope(peerId, 'room', `room:${msg.roomCode}`);
        break;
      }

      case 'room-leave': {
        this.leaveScope(peerId, `room:${msg.roomCode}`);
        break;
      }

      case 'signal': {
        const target = this.clients.get(msg.to);
        if (!target) return;
        // Verify sender and target share at least one discovery scope
        let sharesScope = false;
        for (const scopeKey of client.scopes.keys()) {
          if (target.scopes.has(scopeKey)) {
            sharesScope = true;
            break;
          }
        }
        if (!sharesScope) return;
        this.send(target.ws, {
          type: 'signal',
          from: peerId,
          data: msg.data,
        });
        break;
      }
    }
  }

  private joinScope(peerId: string, scope: DiscoveryScope, fullScopeKey: string): void {
    const client = this.clients.get(peerId);
    if (!client) return;
    if (client.scopes.has(fullScopeKey)) return;

    let members = this.scopeMembers.get(fullScopeKey);
    if (!members) {
      members = new Set();
      this.scopeMembers.set(fullScopeKey, members);
    }

    const existingPeers: SignalingPeerInfo[] = [];
    for (const otherId of members) {
      if (otherId === peerId) continue;
      const other = this.clients.get(otherId);
      if (other) {
        existingPeers.push(other.peer);
        this.send(other.ws, {
          type: 'peer-joined',
          scope,
          scopeKey: fullScopeKey,
          peer: client.peer,
        });
      }
    }

    members.add(peerId);
    client.scopes.set(fullScopeKey, { scope, scopeKey: fullScopeKey });

    this.send(client.ws, {
      type: 'peers',
      scope,
      scopeKey: fullScopeKey,
      peers: existingPeers,
    });
  }

  private leaveScope(peerId: string, fullScopeKey: string): void {
    const client = this.clients.get(peerId);
    const meta = client?.scopes.get(fullScopeKey);
    client?.scopes.delete(fullScopeKey);

    const members = this.scopeMembers.get(fullScopeKey);
    if (!members) return;
    members.delete(peerId);

    if (meta) {
      for (const otherId of members) {
        const other = this.clients.get(otherId);
        if (other) {
          this.send(other.ws, {
            type: 'peer-left',
            scope: meta.scope,
            scopeKey: fullScopeKey,
            peerId,
          });
        }
      }
    }

    if (members.size === 0) {
      this.scopeMembers.delete(fullScopeKey);
    }
  }

  private handleDisconnect(ws: WebSocket): void {
    const peerId = this.socketToPeerId.get(ws);
    if (!peerId) return;
    this.socketToPeerId.delete(ws);
    const existing = this.clients.get(peerId);
    if (existing && existing.ws === ws) {
      this.removePeer(peerId);
    }
  }

  private removePeer(peerId: string): void {
    const client = this.clients.get(peerId);
    if (!client) return;
    for (const fullScopeKey of Array.from(client.scopes.keys())) {
      this.leaveScope(peerId, fullScopeKey);
    }
    this.clients.delete(peerId);
  }
}
