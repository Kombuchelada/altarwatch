// Renders assets/social-preview.html to docs/images/social-preview.png (1280x640): the
// image the site uses for og:image and the repository's social preview. It shoots the top
// of the page from demo mode first, so the preview shows the real page.
//
//   pnpm build && node scripts/render-social-preview.ts [out.png]

import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = join(import.meta.dirname, '..');
const out = process.argv[2] ?? join(root, 'docs/images/social-preview.png');
const port = 8894;
const work = mkdtempSync(join(tmpdir(), 'altarwatch-preview-'));

const server = spawn(process.execPath, [join(root, 'server/main.ts')], {
  env: { ...process.env, ALTARWATCH_DEMO: '1', ALTARWATCH_PORT: String(port) },
  stdio: 'ignore',
});
try {
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok, () => false)) break;
    if (i > 50) throw new Error('The demo server didn’t start');
    await new Promise((done) => setTimeout(done, 100));
  }
  const browser = await chromium.launch();

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce', deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForSelector('.opening');
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.opening').screenshot({ path: join(work, 'opening.png') });
  await page.close();

  copyFileSync(join(root, 'assets/social-preview.html'), join(work, 'index.html'));
  copyFileSync(join(root, 'assets/icon.svg'), join(work, 'icon.svg'));
  copyFileSync(join(root, 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2'), join(work, 'archivo.woff2'));
  const card = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await card.goto(`file://${join(work, 'index.html')}`);
  await card.evaluate(() => document.fonts.ready);
  await card.screenshot({ path: out });
  const size = await card.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  if (size[0] !== 1280 || size[1] !== 640) throw new Error(`Expected 1280x640, got ${size.join('x')}`);
  await browser.close();
  console.log(`Wrote ${out}`);
} finally {
  server.kill();
  rmSync(work, { recursive: true, force: true });
}
