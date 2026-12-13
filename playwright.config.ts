import { defineConfig, devices } from '@playwright/test';

// One demo server per project: a restart in one run leaves the server
// restarting for a minute, which the other must not see.
const PORTS = { desktop: 8897, phone: 8896 };

const server = (port: number) => ({
  command: 'node server/main.ts',
  env: { ALTARWATCH_DEMO: '1', ALTARWATCH_PASSWORD: 'demo', ALTARWATCH_PORT: String(port) },
  url: `http://127.0.0.1:${port}/healthz`,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: 'test/ui',
  workers: 1,
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${PORTS.desktop}` } },
    { name: 'phone', use: { ...devices['Pixel 7'], baseURL: `http://127.0.0.1:${PORTS.phone}` } },
  ],
  webServer: [server(PORTS.desktop), server(PORTS.phone)],
});
