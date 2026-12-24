/**
 * Release-layout integrity.
 *
 * The Pages workflow builds the deployable site into `source/site-dist/` and uploads that exact directory.
 * Set `FABLE_SITE_DIR=site-dist` (from the source package) to validate the built artifact; without it, the test
 * falls back to the checked-in legacy branch-root output so `npm test` still works on a clean checkout.
 *
 * These checks pin the important release invariants: every precached URL exists, the game's hashed assets exist,
 * the downloadable single-file build is present, and every version string agrees.
 */
import { existsSync, readFileSync } from 'node:fs';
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
const siteRoot = process.env.FABLE_SITE_DIR ? resolve(process.cwd(), process.env.FABLE_SITE_DIR) : repo;
const siteAt = (p: string): string => resolve(siteRoot, p);
const readSite = (p: string): string => readFileSync(siteAt(p), 'utf8');
const siteExists = (p: string): boolean => existsSync(siteAt(p));

console.log('=== service worker precaches only files that exist');
{
  const sw = readSite('sw.js');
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

  const entryVersion = /const GAME_ENTRY = '\.\/game\/index\.html\?v=([^']+)'/.exec(sw)?.[1];
  ok(!!entryVersion, 'service worker precaches the versioned game entry');
  ok(sw.includes('GAME_ENTRY, ...SITE_ASSETS'), 'service worker installs the versioned game entry');
  if (entryVersion) ok(readSite('play.html').includes(`frame.src = 'game/index.html?v=${entryVersion}'`), 'play page opens the matching current game build');

  for (const url of [...siteAssets, ...gameAssets]) {
    const p = url.replace(/^\.\//, '');
    ok(siteExists(p), `precached file exists: ${p}`);
  }

  // The literal CORE entries in sw.js are part of the install too.
  for (const p of [
    'index.html', 'play.html', 'privacy.html', 'style.css', 'font.css',
    'manifest.webmanifest', 'assets/logo.svg', 'assets/icon.svg', 'game/index.html',
  ]) {
    ok(siteExists(p), `precache core file exists: ${p}`);
  }

  // The current game page must reference current, existing hashed assets.
  const gameIndex = readSite('game/index.html');
  const refs = [...gameIndex.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => !u.startsWith('http') && !u.startsWith('#') && !u.startsWith('data:'));
  ok(refs.length > 0, 'game page references at least one local asset');
  for (const u of refs) {
    const p = resolve(siteRoot, 'game', u);
    ok(existsSync(p), `game page asset exists: ${u}`);
  }

  // A loose hashed bundle in game/assets that nothing references is the stale-deploy smell.
  const jsOnPage = refs.filter((u) => u.endsWith('.js')).map((u) => u.replace(/^\.\//, ''));
  ok(jsOnPage.length > 0, 'game page loads a hashed JS bundle');
  for (const js of jsOnPage) {
    ok(gameAssets.some((a) => a.endsWith(js)), `service worker precaches the live bundle: ${js}`);
  }
}

console.log('=== downloadable single-file build');
{
  ok(siteExists('game/fable.html'), 'game/fable.html exists');
  if (siteExists('game/fable.html')) {
    const html = readSite('game/fable.html');
    ok(html.includes('<script type="module">'), 'single-file build keeps module semantics');
    ok(html.includes('Fullscreen'), 'single-file build includes the title-screen fullscreen shortcut');
    ok(!html.includes('Minecraft Realms'), 'single-file build excludes the Minecraft Realms menu');
    ok(html.length > 1_000_000, `single-file build is self-contained (${(html.length / 1024 / 1024).toFixed(2)} MB)`);
    ok(!/(?:src|href)="\.?\/?assets\//.test(html), 'single-file build does not reference ./assets/');
  }
  const landing = readSite('index.html');
  ok(/href="game\/fable\.html" download="fable\.html"/.test(landing), 'deployed landing page links directly to the named single-file download');
  const sourceLanding = read('source/site/index.html');
  ok((sourceLanding.match(/href="game\/fable\.html" download="fable\.html"/g) ?? []).length >= 2, 'source landing page exposes the download in its header and hero');
  ok(!sourceLanding.includes('assets/shot-title.webp'), 'source gallery does not show the stale title-screen capture');
  if (process.env.FABLE_SITE_DIR) ok(!landing.includes('assets/shot-title.webp'), 'deployed gallery does not show the stale title-screen capture');
}

console.log('=== responsive site and accessible play gate');
{
  const landing = read('source/site/index.html');
  const play = read('source/site/play.html');
  const privacy = read('source/site/privacy.html');
  const styles = read('source/site/style.css');
  ok(landing.includes('class="skip-link" href="#main"') && landing.includes('<main id="main">'), 'landing page has a working skip link');
  ok(landing.includes('<details class="mobile-nav">') && landing.includes('aria-label="Sections, mobile"'), 'landing page has a native mobile section menu');
  ok(landing.includes('<h1 class="hero-title">'), 'landing page has a descriptive primary heading');
  ok(landing.includes('assets/shot-marketplace.svg') && existsSync(at('source/site/assets/shot-marketplace.svg')), 'landing gallery includes the updated Marketplace screenshot');
  ok(landing.includes('<dialog class="screen-lightbox"') && landing.includes('lightbox-prev') && landing.includes('lightbox-next'), 'screenshot gallery has an accessible lightbox and navigation controls');
  ok(landing.includes('lightbox.showModal()') && landing.includes("event.key === 'ArrowRight'"), 'screenshot lightbox supports click and keyboard navigation');
  ok(styles.includes('@media (max-width: 580px)') && styles.includes('.site-home .hero'), 'landing page has a dedicated small-screen layout');
  ok(styles.includes('.site-home .screen-lightbox') && styles.includes('image-rendering: pixelated'), 'site uses pixel-art framing and responsive lightbox styling');
  ok(play.includes('role="progressbar"') && play.includes('aria-valuenow="0"') && play.includes('aria-live="polite"'), 'play gate exposes accessible loading status');
  ok(play.includes('class="skip-link" href="#game"') && play.includes('class="play-gate-title" id="play-gate-title"'), 'play page has a skip link and named main landmark');
  ok(privacy.includes('<h1>Privacy<small>'), 'privacy page has a primary heading');
}

console.log('=== manifest icons exist');
{
  const manifest = JSON.parse(readSite('manifest.webmanifest')) as { icons?: { src: string }[] };
  ok(!!manifest.icons && manifest.icons.length > 0, 'manifest declares icons');
  for (const icon of manifest.icons ?? []) ok(siteExists(icon.src), `manifest icon exists: ${icon.src}`);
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

  ok(read('source/site/index.html').includes(`FABLE ${GAME_VERSION}`), 'source/site/index.html footer says current version');
  ok(readSite('index.html').includes(`FABLE ${GAME_VERSION}`), 'deployed landing page footer says current version');
  ok(read('README.md').startsWith(`# FABLE ${GAME_VERSION}`), `README title says FABLE ${GAME_VERSION}`);
  ok(read('source/README.md').startsWith(`# FABLE ${GAME_VERSION}`), `source README title says FABLE ${GAME_VERSION}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
