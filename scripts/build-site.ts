// Assembles the project site (https://kombuchelada.github.io/altarwatch/) into a static
// directory: everything under site/, plus the screenshots, the icon, the social preview,
// and the font from node_modules.
//
//   node scripts/build-site.ts [out-dir]   default: build/site, which is cleared first
//
// Any other out-dir must be empty or not exist yet. The Pages workflow runs this and
// deploys the result. To look at it locally:
//   python3 -m http.server --bind 127.0.0.1 8890 --directory build/site

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = join(import.meta.dirname, '..');
const given = process.argv[2];
const out = resolve(given ?? join(root, 'build/site'));

if (!given) rmSync(out, { recursive: true, force: true });
else if (existsSync(out) && readdirSync(out).length > 0) {
  console.error(`${out} isn't empty; pass a new or empty directory`);
  process.exit(2);
}

mkdirSync(join(out, 'images'), { recursive: true });
mkdirSync(join(out, 'fonts'), { recursive: true });
cpSync(join(root, 'site'), out, { recursive: true });
for (const shot of ['desktop-dark.png', 'opening-dark.png', 'opening-light.png', 'phone-dark.png']) cpSync(join(root, 'docs/screenshots', shot), join(out, 'images', shot));
for (const image of ['icon.png', 'social-preview.png']) cpSync(join(root, 'docs/images', image), join(out, 'images', image));
cpSync(join(root, 'assets/icon.svg'), join(out, 'images/icon.svg'));
const fonts = join(root, 'node_modules/@fontsource-variable/archivo/files');
for (const font of ['archivo-latin-wdth-normal.woff2', 'archivo-latin-ext-wdth-normal.woff2']) cpSync(join(fonts, font), join(out, 'fonts', font));

console.log(`Site written to ${out}`);
