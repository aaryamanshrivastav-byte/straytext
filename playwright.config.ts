import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3199',
    channel: 'msedge',
    headless: true,
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--disable-features=WebRtcHideLocalIpsWithMdns',
      ],
    },
  },
  webServer: {
    command: 'node dist-server/server/index.js',
    url: 'http://127.0.0.1:3199/api/health',
    env: {
      PORT: '3199',
      HOST: '127.0.0.1',
      HOSTED_MODE: 'false',
    },
    reuseExistingServer: false,
    timeout: 20_000,
  },
});
