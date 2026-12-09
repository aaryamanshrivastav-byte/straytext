import { describe, expect, it } from 'vitest';
import {
  SignalingHub,
  getNetworkPrefix,
  isPrivateOrLoopbackIp,
} from '../../server/signalingCore';

class MockWebSocket {
  public OPEN = 1;
  public readyState = 1;
  public sent: Array<Record<string, unknown>> = [];
  private listeners = new Map<string, Array<(arg?: unknown) => void>>();

  public on(event: string, cb: (arg?: unknown) => void) {
    const arr = this.listeners.get(event) ?? [];
    arr.push(cb);
    this.listeners.set(event, arr);
  }

  public emit(event: string, arg?: unknown) {
    for (const cb of this.listeners.get(event) ?? []) {
      cb(arg);
    }
  }

  public send(payload: string) {
    this.sent.push(JSON.parse(payload));
  }

  public ping() {}
  public close() {
    this.readyState = 3;
  }
  public terminate() {
    this.readyState = 3;
  }
}

describe('SignalingHub & LAN/Hosted discovery isolation', () => {
  it('correctly classifies private/loopback vs public IP addresses', () => {
    expect(isPrivateOrLoopbackIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrLoopbackIp('::1')).toBe(true);
    expect(isPrivateOrLoopbackIp('::ffff:192.168.1.42')).toBe(true);
    expect(isPrivateOrLoopbackIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrLoopbackIp('172.16.5.2')).toBe(true);
    expect(isPrivateOrLoopbackIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrLoopbackIp('203.0.113.10')).toBe(false);
    expect(getNetworkPrefix('2001:db8:85a3:1:2:3:4:5')).toBe('2001:db8:85a3:1');
  });

  it('groups localhost and LAN private IPs in LAN mode while blocking unshared public IPs', () => {
    const hub = new SignalingHub({ hostedMode: false });
    const wsA = new MockWebSocket();
    const wsB = new MockWebSocket();
    const wsPublic = new MockWebSocket();

    const peerA = {
      peerId: '11111111-1111-4111-8111-111111111111',
      displayName: 'Silver Fox',
      deviceType: 'desktop' as const,
      osLabel: 'Windows',
      avatarColor: '#007AFF',
    };
    const peerB = {
      peerId: '22222222-2222-4222-8222-222222222222',
      displayName: 'Amber Otter',
      deviceType: 'mobile' as const,
      osLabel: 'Android',
      avatarColor: '#34C759',
    };
    const peerPublic = {
      peerId: '33333333-3333-4333-8333-333333333333',
      displayName: 'Remote Stranger',
      deviceType: 'desktop' as const,
      osLabel: 'Linux',
      avatarColor: '#FF2D55',
    };

    hub.handleConnection(wsA as never, '::1', ['http://192.168.1.10:3000']);
    hub.handleConnection(wsB as never, '192.168.1.55', ['http://192.168.1.10:3000']);
    hub.handleConnection(wsPublic as never, '203.0.113.99', ['http://192.168.1.10:3000']);

    wsA.emit('message', JSON.stringify({ type: 'register', peer: peerA, roomSecrets: [] }));
    wsB.emit('message', JSON.stringify({ type: 'register', peer: peerB, roomSecrets: [] }));
    wsPublic.emit('message', JSON.stringify({ type: 'register', peer: peerPublic, roomSecrets: [] }));

    // B sees A in LAN peers
    const bPeersMsg = wsB.sent.find((m) => m.type === 'peers' && m.scope === 'lan');
    expect(bPeersMsg?.peers).toHaveLength(1);

    // Public client does NOT enter lan:local and cannot relay signals to A
    expect(wsPublic.sent.some((m) => m.type === 'peers' && m.scope === 'lan')).toBe(false);
    wsPublic.emit(
      'message',
      JSON.stringify({
        type: 'signal',
        to: peerA.peerId,
        data: { sdp: { type: 'offer', sdp: 'fake' } },
      })
    );
    expect(wsA.sent.some((m) => m.type === 'signal')).toBe(false);
  });

  it('supports 6-digit pairing across different networks and relays WebRTC signals without storing messages', () => {
    const hub = new SignalingHub({ hostedMode: true });
    const wsA = new MockWebSocket();
    const wsB = new MockWebSocket();

    const peerA = {
      peerId: '11111111-1111-4111-8111-111111111111',
      displayName: 'Cobalt Lynx',
      deviceType: 'desktop' as const,
      osLabel: 'macOS',
      avatarColor: '#007AFF',
    };
    const peerB = {
      peerId: '22222222-2222-4222-8222-222222222222',
      displayName: 'Coral Finch',
      deviceType: 'mobile' as const,
      osLabel: 'Android',
      avatarColor: '#FF9500',
    };

    hub.handleConnection(wsA as never, '198.51.100.1', []);
    hub.handleConnection(wsB as never, '203.0.113.2', []);

    wsA.emit('message', JSON.stringify({ type: 'register', peer: peerA, roomSecrets: [], allowNetworkDiscovery: false }));
    wsB.emit('message', JSON.stringify({ type: 'register', peer: peerB, roomSecrets: [], allowNetworkDiscovery: false }));

    // Initiate 6-digit pair
    wsA.emit('message', JSON.stringify({ type: 'pair-initiate' }));
    const pairKeyMsg = wsA.sent.find((m) => m.type === 'pair-key') as { pairKey: string } | undefined;
    expect(pairKeyMsg?.pairKey).toMatch(/^\d{6}$/);

    // B joins with code
    wsB.emit('message', JSON.stringify({ type: 'pair-join', pairKey: pairKeyMsg!.pairKey }));
    const aSuccess = wsA.sent.find((m) => m.type === 'pair-success') as { roomSecret: string } | undefined;
    const bSuccess = wsB.sent.find((m) => m.type === 'pair-success') as { roomSecret: string } | undefined;
    expect(aSuccess?.roomSecret).toBeTruthy();
    expect(aSuccess?.roomSecret).toBe(bSuccess?.roomSecret);

    // Now they share a paired scope and can relay SDP/ICE
    wsA.emit(
      'message',
      JSON.stringify({
        type: 'signal',
        to: peerB.peerId,
        data: { sdp: { type: 'offer', sdp: 'v=0...' } },
      })
    );
    const relayed = wsB.sent.find((m) => m.type === 'signal');
    expect(relayed).toBeDefined();
  });
});
