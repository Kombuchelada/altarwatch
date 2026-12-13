// The README's screenshots, from demo mode's made-up server: dark and light
// on a desktop, and dark on a phone, the top of the page each.
//
//   pnpm build && node scripts/screenshots.ts [out-dir] [--full]
//
// Writes desktop-dark.png, desktop-light.png and phone-dark.png to out-dir
// (default docs/screenshots), and opening-dark.png and opening-light.png: the top of the
// page alone, sharp, for the project site. --full shoots whole pages instead, for review.

import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const full = args.includes('--full');
const out = args.find((a) => !a.startsWith('--')) ?? join(import.meta.dirname, '../docs/screenshots');
const port = 8895;

const server = spawn(process.execPath, [join(import.meta.dirname, '../server/main.ts')], {
  env: { ...process.env, ALTARWATCH_DEMO: '1', ALTARWATCH_PASSWORD: 'demo', ALTARWATCH_PORT: String(port) },
  stdio: 'ignore',
});
try {
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok, () => false)) break;
    if (i > 50) throw new Error('The demo server didn’t start');
    await new Promise((done) => setTimeout(done, 100));
  }
  const browser = await chromium.launch();
  const shots = [
    ['desktop-dark', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' }],
    ['desktop-light', { viewport: { width: 1440, height: 900 }, colorScheme: 'light' }],
    ['phone-dark', { viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 }],
  ] as const;
  for (const [name, options] of shots) {
    const page = await browser.newPage({ ...options, reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForSelector('.opening');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(out, `${name}.png`), fullPage: full });
    await page.close();
  }
  for (const scheme of ['dark', 'light'] as const) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: scheme, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForSelector('.opening');
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.opening').screenshot({ path: join(out, `opening-${scheme}.png`) });
    await page.close();
  }
  await browser.close();
} finally {
  server.kill();
}
