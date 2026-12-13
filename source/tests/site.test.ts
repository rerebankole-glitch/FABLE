/**
 * Release-layout integrity.
 *
 * The live site is assembled by `npm run publish:pages` (build -> single-file build -> site-dist ->
 * branch root). That last step is manual enough that it shipped a service worker which precached
 * the PREVIOUS release's hashed bundle and stylesheet. `caches.addAll()` rejects if any URL 404s,
 * so the worker never installed and the advertised offline/PWA mode was silently dead.
 *
 * These checks pin the things that were wrong: every precached URL exists, the game page's hashed
 * assets exist, the downloadable single-file build is present, and every version string agrees.
 * They run against the repository root, i.e. exactly what GitHub Pages serves.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_VERSION } from '../src/game/core/brand';

let pass = 0, fail = 0;
const ok = (cond: boolean, message: string): void => {
  if (cond) pass++;
  else { fail++; console.error('FAIL: ' + message); }
};

const repo = resolve(process.cwd(), '..');
const at = (p: string): string => resolve(repo, p);
const read = (p: string): string => readFileSync(at(p), 'utf8');

console.log('=== service worker precaches only files that exist');
{
  const sw = read('sw.js');
  ok(!sw.includes('__BUILD_ID__'), 'service worker has a generated cache id');
  ok(!/const (?:SITE|GAME)_ASSETS = \[\];/.test(sw), 'service worker asset lists were generated');

  const list = (name: string): string[] => {
    const m = new RegExp(`const ${name} = (\\[[^\\]]*\\]);`).exec(sw);
    if (!m) { ok(false, `${name} is present in sw.js`); return []; }
    try { return JSON.parse(m[1]) as string[]; }
    catch { ok(false, `${name} is valid JSON`); return []; }
  };
  const siteAssets = list('SITE_ASSETS');
  const gameAssets = list('GAME_ASSETS');
  ok(siteAssets.length > 0, 'site asset list is not empty');
  ok(gameAssets.length > 0, 'game asset list is not empty');
  ok(gameAssets.some((a) => a.endsWith('game/assets/atlas.png')), 'service worker precaches the baked block atlas');

  for (const url of [...siteAssets, ...gameAssets]) {
    const p = url.replace(/^\.\//, '');
    ok(existsSync(at(p)), `precached file exists: ${p}`);
  }

  // The literal CORE entries in sw.js are part of the install too.
  for (const p of [
    'index.html', 'play.html', 'privacy.html', 'style.css', 'font.css',
    'manifest.webmanifest', 'assets/logo.svg', 'assets/icon.svg', 'game/index.html',
  ]) {
    ok(existsSync(at(p)), `precache core file exists: ${p}`);
  }

  // The current game page must reference current, existing hashed assets.
  const gameIndex = read('game/index.html');
  const refs = [...gameIndex.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => !u.startsWith('http') && !u.startsWith('#') && !u.startsWith('data:'));
  ok(refs.length > 0, 'game page references at least one local asset');
  for (const u of refs) {
    const p = resolve(repo, 'game', u);
    ok(existsSync(p), `game page asset exists: ${u}`);
  }

  // A loose hashed bundle in game/assets that nothing references is the stale-deploy smell.
  const jsOnPage = refs.filter((u) => u.endsWith('.js')).map((u) => u.replace(/^\.\//, ''));
  ok(jsOnPage.length > 0, 'game page loads a hashed JS bundle');
  for (const js of jsOnPage) {
    ok(gameAssets.some((a) => a.endsWith(js)), `service worker precaches the live bundle: ${js}`);
  }
}

console.log('=== soundtrack manifest matches the shipped files');
{
  const manifestPath = 'game/music/manifest.json';
  ok(existsSync(at(manifestPath)), `${manifestPath} exists`);
  ok(existsSync(at('source/public/music/manifest.json')), 'source manifest exists');
  let tracks: string[] = [];
  if (existsSync(at(manifestPath))) {
    try {
      const list: unknown = JSON.parse(read(manifestPath));
      ok(Array.isArray(list), 'manifest is a JSON array');
      if (Array.isArray(list)) tracks = list.filter((n): n is string => typeof n === 'string');
    } catch { ok(false, 'manifest is valid JSON'); }
  }
  ok(tracks.length > 0, `manifest lists the installed tracks (${tracks.length})`);
  for (const name of tracks) {
    ok(existsSync(at(`game/music/${name}.mp3`)), `manifest track is deployed: ${name}.mp3`);
  }
  if (existsSync(at('source/public/music/manifest.json')) && existsSync(at(manifestPath))) {
    ok(read('source/public/music/manifest.json').trim() === read(manifestPath).trim(), 'source and deployed manifests agree');
  }
}

console.log('=== baked block atlas ships in every layout');
{
  ok(existsSync(at('source/public/assets/atlas.png')), 'source atlas exists');
  ok(existsSync(at('game/assets/atlas.png')), 'site game atlas exists');
  if (existsSync(at('game/assets/atlas.png'))) {
    const size = statSync(at('game/assets/atlas.png')).size;
    ok(size > 40_000 && size < 600 * 1024, `site atlas is ${(size / 1024).toFixed(0)} KB (precache-friendly)`);
  }
}

console.log('=== downloadable single-file build');
{
  ok(existsSync(at('game/fable.html')), 'game/fable.html exists');
  if (existsSync(at('game/fable.html'))) {
    const html = read('game/fable.html');
    ok(html.includes('<script type="module">'), 'single-file build keeps module semantics');
    ok(html.length > 1_000_000, `single-file build is self-contained (${(html.length / 1024 / 1024).toFixed(2)} MB)`);
    ok(!/(?:src|href)="\.?\/?assets\//.test(html), 'single-file build does not reference ./assets/');
    ok(html.includes('window.__FABLE_ATLAS__'), 'single-file build embeds the baked block atlas');
  }
  const landing = read('index.html');
  ok(/href="game\/fable\.html"/.test(landing), 'landing page links to the single-file download');
}

console.log('=== manifest icons exist');
{
  const manifest = JSON.parse(read('manifest.webmanifest')) as { icons?: { src: string }[] };
  ok(!!manifest.icons && manifest.icons.length > 0, 'manifest declares icons');
  for (const icon of manifest.icons ?? []) ok(existsSync(at(icon.src)), `manifest icon exists: ${icon.src}`);
}

console.log('=== one version everywhere');
{
  const expected = `${GAME_VERSION}.0`;
  const pkg = JSON.parse(read('source/package.json')) as { version: string };
  const lock = JSON.parse(read('source/package-lock.json')) as { version: string; packages: Record<string, { version?: string }> };
  const desktop = JSON.parse(read('source/desktop/package.json')) as { version: string };
  ok(pkg.version === expected, `package.json is ${expected} (got ${pkg.version})`);
  ok(lock.version === expected, `package-lock.json is ${expected} (got ${lock.version})`);
  ok(lock.packages['']?.version === expected, `package-lock root package is ${expected}`);
  ok(desktop.version === expected, `desktop package is ${expected} (got ${desktop.version})`);

  for (const page of ['source/site/index.html', 'index.html']) {
    ok(read(page).includes(`FABLE ${GAME_VERSION}`), `${page} footer says FABLE ${GAME_VERSION}`);
  }
  ok(read('README.md').startsWith(`# FABLE ${GAME_VERSION}`), `README title says FABLE ${GAME_VERSION}`);
  ok(read('source/README.md').startsWith(`# FABLE ${GAME_VERSION}`), `source README title says FABLE ${GAME_VERSION}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
