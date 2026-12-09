# straytext (`straytext.xyz`)

A local-first peer-to-peer LAN messenger made by [aaryaman shrivastav](https://aaryaman.xyz).

Chat, send pictures and move files between devices on the same Wi-Fi or on different networks. Sign in with a local account or join as a guest. No central server stores your messages. Everything goes device to device over WebRTC and stays in each browser's local storage.

- **No central message database:** Chat histories, attachments, reactions, and group states live independently in each device's **IndexedDB** (`Dexie.js`).
- **True Peer-to-Peer transport:** All messages, images, files, typing indicators, reactions, and read receipts travel directly between browsers over encrypted **WebRTC `RTCDataChannel`s**.
- **Minimal signaling:** The lightweight Node.js WebSocket server handles discovery and SDP/ICE relay only—it never sees or stores message contents.

---

## Features

- **Accounts & Guests:** A login page with account sign-in (name + PIN) or a guest name. An account keeps your display name, profile photo, animal icon and theme, so they come back after a reload or a later sign-in. Accounts are stored only on that device; there is no paid service and no password server.
- **Works Across Networks:** The hosted signaling relay plus STUN/TURN ICE servers connect two devices on different networks. Get a 6-digit pairing code on one device and enter it on the other, then send messages, photos and files.
- **Reliable Sending:** Every message, reaction, receipt and attachment goes to an IndexedDB outbox first. The app retries the outbox on a timer, on channel reopen and on a dead transport, with backoff, so a message cannot stay stuck in "queued".
- **Rich iMessage Experience:** 1:1 and P2P group chats, Tapback reactions (`❤️ 👍 👎 😂 ‼️ ❓`), quoted replies, emoji picker & enlarged emoji-only bubbles, inline image previews with lightbox, chunked file transfers with progress, live typing bubbles, monotonic `Queued → Sent → Delivered → Read` receipts, and global + in-chat search.
- **Offline-First Persistence:** Refreshing or closing the browser retains all conversations locally; offline messages queue in IndexedDB and automatically synchronize on reconnect (including peer-to-peer group gossip sync when members reconnect).
- **Apple-Inspired UI:** macOS Sequoia frosted glass sidebar, responsive desktop split-view + full-screen mobile navigation, Light / Dark / System themes, and PWA offline app-shell support.

---

## Quick Start — LAN Mode (Primary)

### 1. Install Dependencies
```bash
npm install
```

### 2. Run in Production LAN Mode (Recommended for Testing Across Devices)
Builds the frontend and server, then serves both the app and WebSocket signaling on `0.0.0.0:3000`:
```bash
npm run build
npm run start:lan
```
The terminal prints your machine's LAN URLs, for example:
```text
[Drift] LOCAL LAN MODE listening on http://0.0.0.0:3000
[Drift] Open on other devices on the same Wi-Fi:
        -> http://192.168.1.42:3000
```
Open `http://localhost:3000` on your desktop and open the printed `http://192.168.x.x:3000` URL (or scan the **Pair / QR → Open on Phone** QR code) on another laptop or Android phone on the same Wi-Fi!

> **Windows Firewall Note:** If another device on Wi-Fi cannot reach port `3000`, allow Node.js or TCP port `3000` on your Private/Home Wi-Fi profile in Windows Defender Firewall.
> **Camera / Clipboard / PWA Note on Mobile:** Browsers allow WebRTC (`RTCPeerConnection`), `RTCDataChannel`, and IndexedDB over plain `http://192.168.x.x:3000`, while Service Workers require `localhost` or `https://`.

### 3. Run in Development Mode
Runs Vite (`:5173`) with `/ws` proxied to the Node.js signaling server (`:3000`):
```bash
npm run dev
```

---

## Hosted Mode (Secondary: Vercel + Free-Tier Signaling)

1. **Deploy the Signaling Server** (`server/index.ts`) to a WebSocket-capable free tier (e.g., Render using the included [`render.yaml`](./render.yaml) or Docker via [`Dockerfile`](./Dockerfile)):
   - Set environment variables: `HOSTED_MODE=true` and `TRUST_PROXY=true`.
2. **Deploy the Frontend to Vercel** using [`vercel.json`](./vercel.json):
   - Set `VITE_SIGNALING_URL=wss://your-signaling-service.onrender.com/ws` in Vercel Environment Variables.
   - Optional: set `VITE_TURN_URL`, `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL` to use your own TURN relay. Without them the app uses a free public relay, so most home networks connect, but a strict network (some mobile data and office networks) can fail.
   - Optional: set `VITE_ICE_SERVERS` to a JSON array to replace the whole ICE server list.
   - Pricing: the signaling relay fits the free Render plan, the frontend fits the free Vercel plan, and TURN is the only part that can cost money above a free quota.
3. **Architecture Note:** In Hosted Mode, the external WebSocket service relays discovery and WebRTC SDP/ICE signals (it is neither serverless nor LAN-only for signaling), while all messages and files remain strictly peer-to-peer over WebRTC and are stored only in each browser's IndexedDB.

---

## Testing

### Unit & Integration Tests (Vitest + fake-indexeddb)
Tests signaling scope isolation, pairing, WebRTC binary media framing, IndexedDB persistence, deduplication, CRDT reaction merging, and group sync reconciliation:
```bash
npm test
```

### Multi-Browser WebRTC & Persistence E2E Tests (Playwright)
Spins up the real Node.js server and launches independent Chromium browser contexts to verify live peer discovery, WebRTC DataChannel messaging, offline-to-online sync, refresh/reopen IndexedDB persistence, and 3-peer group messaging:
```bash
npm run test:e2e
```

---

## Project Structure

```text
├── server/
│   ├── index.ts           # HTTP static + /api/info + WebSocket upgrade server
│   └── signalingCore.ts   # PairDrop-inspired discovery, pairing & SDP/ICE relay
├── shared/
│   └── protocol.ts        # Zod-validated signaling & WebRTC wire schemas
├── src/
│   ├── db/database.ts     # Dexie.js IndexedDB schema, sync & CRDT merge helpers
│   ├── identity/profile.ts# Persistent UUID, random names, device & image tools
│   ├── network/
│   │   ├── signalingClient.ts
│   │   ├── webrtcManager.ts
│   │   ├── syncEngine.ts
│   │   └── messengerEngine.ts
│   └── components/        # iMessage / macOS Sequoia UI components
├── docs/NETWORKING.md     # Detailed protocol & sync documentation
├── vercel.json            # Vercel SPA hosting configuration
├── render.yaml            # Free-tier WebSocket signaling deployment config
└── Dockerfile             # Container image for LAN or Hosted deployment
```

---

## License

[MIT](./LICENSE) © Aaryaman Shrivastav
