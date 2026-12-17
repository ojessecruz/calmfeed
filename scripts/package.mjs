// npm run package
// Builds the extension and zips only what it needs into dist/calmfeed-<version>.zip,
// ready to upload to the Chrome Web Store.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));

execFileSync('node', [join(root, 'scripts/build.mjs')], { stdio: 'inherit' });

const files = [
  'manifest.json',
  'LICENSE',
  ...readdirSync(join(root, 'icons')).map((f) => `icons/${f}`),
  ...readdirSync(join(root, '_locales')).map((lang) => `_locales/${lang}/messages.json`),
  ...readdirSync(join(root, 'models')).filter((f) => f.endsWith('.wasm')).map((f) => `models/${f}`),
  // src/offscreen.js is only the bundle's source: offscreen.html loads offscreen.bundle.js.
  ...readdirSync(join(root, 'src'), { recursive: true })
    .map((f) => `src/${f}`)
    .filter((f) => /\.(js|html|css)$/.test(f) && f !== 'src/offscreen.js'),
];
for (const f of files) if (!existsSync(join(root, f))) throw new Error(`Missing ${f}`);

const out = join(root, 'dist', `calmfeed-${version}.zip`);
mkdirSync(dirname(out), { recursive: true });
rmSync(out, { force: true });
execFileSync('zip', ['-q', '-X', out, ...files], { cwd: root, stdio: 'inherit' });
console.log(`\n${out}\n${files.length} files`);
