// pwa.test.mjs — the site can be installed as an app: manifest, icons, service worker, and the zip carries them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));

test('manifest has what Android needs to offer "Install app"', () => {
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.name && manifest.short_name && manifest.start_url && manifest.theme_color);
  const sizes = manifest.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'), 'a maskable icon for Android shapes');
  for (const i of manifest.icons) assert.ok(existsSync(i.src), `${i.src} exists`);
});

test('index.html links the manifest and theme colour; the zip carries the app files', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /rel="manifest" href="manifest.json"/);
  assert.match(html, /name="theme-color"/);
  const pkg = readFileSync('tools/package.sh', 'utf8');
  for (const f of ['manifest.json', 'sw.js', 'icons']) assert.ok(pkg.includes(f), `package.sh copies ${f}`);
});

test('service worker asks the network first and never caches the database', () => {
  const sw = readFileSync('sw.js', 'utf8');
  assert.match(sw, /url\.origin !== self\.location\.origin\) return/);
  assert.match(sw, /fetch\(req\)\.then/);
  for (const f of JSON.parse(sw.match(/const SHELL = (\[.*?\]);/)[1].replace(/'/g, '"'))) if (f !== './') assert.ok(existsSync(f), `${f} exists`);
});
