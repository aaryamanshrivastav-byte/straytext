# Drift Networking & Sync Architecture

Drift follows the PairDrop networking model: **WebSockets for discovery and signaling only**, **WebRTC (`RTCPeerConnection` + `RTCDataChannel`) for all peer-to-peer messaging and media**, and **IndexedDB (Dexie.js) for independent local persistence on every device**.

---

## 1. Zero Server Message Storage

The signaling server (`server/index.ts` & `server/signalingCore.ts`) maintains only an in-memory map of currently online WebSocket sessions (`peerId -> { ws, peerInfo, scopes }`).

- It **never** receives, inspects, logs, or persists chat text, reactions, read receipts, avatars, group memberships, or file attachments.
- Signaling payloads are validated with Zod (`shared/protocol.ts`) and strictly limited to peer discovery metadata, pairing codes, room membership, and WebRTC SDP/ICE relay packets (`offer`, `answer`, `candidate`).
- WebRTC `signal` messages are only relayed if the sender and recipient share at least one active discovery scope (`lan`, `paired`, `room`, or `network-hint`), preventing unsolicited signaling injection.

---

## 2. Two Operating Modes

### LAN Mode (Primary)
- **Topology:** One machine on the local Wi-Fi/LAN runs the Node.js server (`npm start` or `npm run dev`), serving both the static PWA frontend and the `/ws` WebSocket signaling endpoint on `0.0.0.0:3000`.
- **Discovery:** The server inspects socket addresses and detects private/RFC1918/loopback/link-local addresses (`127.0.0.1`, `::1`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fe80::/10`). All private/local clients on the LAN server join the `lan:local` discovery scope, allowing `http://localhost:3000` on the host and `http://192.168.x.x:3000` on phones/other laptops to discover each other automatically.
- **QR & Manual IP Fallback:** `/api/info` enumerates local IPv4 LAN addresses so the UI renders a scannable QR code (`PairingModal -> Open on Phone`) and users can also enter a manual signaling URL (`ws://192.168.x.x:3000/ws`).
- **WebRTC Transport:** On the same LAN, WebRTC gathers `host` ICE candidates and establishes direct local UDP/DTLS DataChannels without requiring external internet access.

### Hosted Mode (Secondary)
- **Topology:** The static React PWA frontend is deployed to Vercel's free tier (`vercel.json`), while the lightweight Node.js WebSocket signaling service runs on a free-tier-compatible WebSocket host (e.g., Render via `render.yaml`, Railway, or Fly.io) with `HOSTED_MODE=true`.
- **Important Transparency:** Hosted Mode uses a stateful WebSocket signaling server for discovery and SDP/ICE exchange—it is **not** completely serverless or LAN-only for signaling. However, all chat content, attachments, and histories still travel exclusively peer-to-peer over WebRTC DataChannels and are stored only in each user's IndexedDB.
- **No Blind Public-IP Trust:** Public-IP grouping alone is unreliable on CGNAT, VPNs, or dual-stack networks. In `HOSTED_MODE=true`, public-IP prefix hashing (`network-hint`) is optional and never presented as verified LAN; primary discovery relies on **6-digit Pair Codes / QR codes** (`paired` scope via `roomSecret`) and **5-character Temporary Room Codes** (`room` scope).

---

## 3. WebRTC DataChannel Protocol

Each connected peer pair maintains one `RTCPeerConnection` using the **Perfect Negotiation** pattern (`polite = selfPeerId < remotePeerId`) to eliminate offer collisions.

Two symmetric, pre-negotiated, ordered `RTCDataChannel`s are opened:
1. **`drift-chat` (`id: 0`)**: JSON envelopes validated by `P2PWirePacketSchema`:
   - `profile-announce`: Syncs display name, color, device type, and compressed profile photo directly P2P.
   - `chat-message`: Text, replies, and attachment metadata.
   - `message-ack`: Monotonic `delivered` and `read` receipts.
   - `reaction-update`: Per-user Tapback reactions merged with Last-Write-Wins timestamps.
   - `typing`: Ephemeral typing indicators.
   - `group-invite` / `group-state-update`: Group metadata, member list, admin ID, and `epoch` version.
   - `sync-hello` / `sync-batch`: Anti-entropy reconciliation on reconnect.
   - `attachment-request`: On-demand retry for interrupted attachments.
2. **`drift-media` (`id: 1`)**: Raw binary frames (`44-byte header + 32 KB chunk`) with `bufferedAmountLowThreshold` backpressure control so large images/files never stall chat messages.

---

## 4. Offline Queueing & P2P Group Gossip Synchronization

- Every device owns an independent `DriftMessengerDB` in **IndexedDB** (via Dexie.js) and requests `navigator.storage.persist()`.
- When a recipient is offline, outbound packets (`chat-message`, `reaction-update`, `message-ack`, `group-invite`, `group-state-update`) are persisted to the local `outbox` table (`targetPeerId::packetKey`).
- When a DataChannel opens:
  1. Queued `outbox` entries for that peer are flushed immediately.
  2. Both peers exchange `sync-hello` summarizing known message IDs and group `epoch`s for every shared 1:1 and group conversation.
  3. Any missing messages, attachments, or newer group epochs are sent via `sync-batch` and deduplicated by UUID.
- **Group Resilience:** Because every group member retains the full group history locally, if Peer A sends a message to Peer B while Peer C is offline, and Peer A later goes offline before Peer C returns, Peer C automatically receives the missed messages from Peer B during their `sync-hello` handshake.
