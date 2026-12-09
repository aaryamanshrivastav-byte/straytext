import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { SignalingHub } from './signalingCore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';
const HOSTED_MODE = process.env.HOSTED_MODE === 'true';
const TRUST_PROXY = process.env.TRUST_PROXY === 'true' || HOSTED_MODE;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

export function getLanAddresses(port: number): string[] {
  const urls: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        urls.push(`http://${entry.address}:${port}`);
      }
    }
  }
  return urls;
}

function getClientIp(req: http.IncomingMessage): string | undefined {
  if (TRUST_PROXY) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim().length > 0) {
      return xff.split(',')[0].trim();
    }
  }
  return req.socket.remoteAddress;
}

// Resolve dist folder both from tsx (`server/index.ts`) and compiled (`dist-server/server/index.js`)
function resolveDistDir(): string | null {
  const candidates = [
    path.resolve(__dirname, '../dist'),
    path.resolve(__dirname, '../../dist'),
    path.resolve(process.cwd(), 'dist'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return null;
}

export function createSignalingServer(options?: { port?: number; hostedMode?: boolean }) {
  const hostedMode = options?.hostedMode ?? HOSTED_MODE;
  const port = options?.port ?? PORT;
  const distDir = hostedMode ? null : resolveDistDir();
  const hub = new SignalingHub({ hostedMode, trustProxy: TRUST_PROXY });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (reqUrl.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          mode: hostedMode ? 'hosted' : 'lan',
          connectedPeers: hub.clientCount,
          messageStorage: 'none',
        })
      );
      return;
    }

    if (reqUrl.pathname === '/api/info') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          mode: hostedMode ? 'hosted' : 'lan',
          lanUrls: hostedMode ? [] : getLanAddresses(port),
          version: '1.0.0',
        })
      );
      return;
    }

    if (distDir) {
      let safePath = decodeURIComponent(reqUrl.pathname);
      if (safePath === '/') safePath = '/index.html';
      const resolved = path.resolve(distDir, `.${safePath}`);
      if (resolved.startsWith(distDir) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        const ext = path.extname(resolved).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
          'Cache-Control': ext === '.html' || safePath === '/sw.js' ? 'no-cache' : 'public, max-age=31536000, immutable',
        });
        fs.createReadStream(resolved).pipe(res);
        return;
      }

      // SPA fallback
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        fs.createReadStream(indexHtml).pipe(res);
        return;
      }
    }

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        service: 'straytext signaling relay',
        mode: hostedMode ? 'hosted' : 'lan',
        note: 'Zero messages or attachments are stored on this server.',
      })
    );
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (reqUrl.pathname !== '/ws' && reqUrl.pathname !== '/') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const ip = getClientIp(req);
      const lanUrls = hostedMode ? [] : getLanAddresses(port);
      ws.on('pong', () => hub.markAlive(ws));
      hub.handleConnection(ws, ip, lanUrls);
    });
  });

  const interval = setInterval(() => {
    hub.heartbeat();
    hub.pruneStalePairRequests();
  }, 30_000);

  server.on('close', () => {
    clearInterval(interval);
    wss.close();
  });

  return { server, wss, hub };
}

// Start server when executed directly
const isDirectRun =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === path.resolve(__filename) ||
    path.resolve(process.argv[1]).endsWith(path.join('server', 'index.ts')) ||
    path.resolve(process.argv[1]).endsWith(path.join('server', 'index.js')));

if (isDirectRun) {
  const { server } = createSignalingServer({ port: PORT, hostedMode: HOSTED_MODE });
  server.listen(PORT, HOST, () => {
    const modeLabel = HOSTED_MODE ? 'HOSTED SIGNALING' : 'LOCAL LAN';
    console.log(`\n[straytext] ${modeLabel} listening on http://${HOST}:${PORT}`);
    if (!HOSTED_MODE) {
      const lanUrls = getLanAddresses(PORT);
      if (lanUrls.length > 0) {
        console.log('[straytext] Open on other devices on the same Wi-Fi:');
        for (const u of lanUrls) {
          console.log(`            -> ${u}`);
        }
      }
    }
    console.log('[straytext] Signaling only — zero messages or attachments are stored on the server.\n');
  });
}
