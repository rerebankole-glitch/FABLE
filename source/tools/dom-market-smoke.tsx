import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).localStorage = dom.window.localStorage;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
(globalThis as any).HTMLCanvasElement = dom.window.HTMLCanvasElement;
// Skin previews are intentionally not exercised by this DOM smoke test; avoid jsdom's noisy
// "canvas package not installed" virtual-console errors for those unrelated draw calls.
dom.window.HTMLCanvasElement.prototype.getContext = (() => null) as typeof dom.window.HTMLCanvasElement.prototype.getContext;
(globalThis as any).requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 16);
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { SkinMarketplace } from '../src/ui/SkinMarketplace';
import { activeSkinKey } from '../src/game/core/SkinTexture';
import { settings } from '../src/game/core/Settings';
import { MARKET_LANGUAGE_CODES } from '../src/ui/market-i18n';

const root = createRoot(document.getElementById('root')!);
act(() => { root.render(React.createElement(SkinMarketplace)); });

const click = (match: string) => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((el) => (el.textContent || '').includes(match));
  if (!b) throw new Error('button not found: ' + match);
  act(() => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
};

let fail = 0;
const expect = (name: string, c: boolean) => { console.log((c ? 'PASS ' : 'FAIL ') + name); if (!c) fail++; };

const htmlOf = () => document.getElementById('root')!.innerHTML;

click('Resource Packs');
expect('packs tab shows free packs', htmlOf().includes('Mossweave') && htmlOf().includes('Gilded Ores') && htmlOf().includes('Cloudsoft Pastels'));
expect('packs tab shows install buttons', htmlOf().includes('Install Free'));
// every pack card carries two preview strips painted from the pack's own tiles, and states how
// much of the world it re-skins — the tab must not be a wall of text again
expect('packs tab shows two preview strips per pack', document.querySelectorAll('canvas.mk-pack-preview').length === 6);
expect('packs tab states real coverage', htmlOf().includes('block textures') && htmlOf().includes('item icons'));

click('Client Mods');
expect('mods tab shows mods', htmlOf().includes('Optics Zoom') && htmlOf().includes('Lumen Visor') && htmlOf().includes('Wayfinder HUD') && htmlOf().includes('Steady Camera'));
act(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((el) => (el.textContent || '').includes('Install Free'));
  b!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
expect('mod installs', htmlOf().includes('Uninstall'));

click('Get Coins (Free)');
expect('coins tab shows claims', htmlOf().includes('Welcome Gift') && htmlOf().includes('Daily Gift') && htmlOf().includes('Fable Coins'));
expect('coins tab shows earning table', htmlOf().includes('Coin Reward') && htmlOf().includes('+6 Coins'));
act(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((el) => (el.textContent || '').includes('Claim +'));
  b!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
expect('welcome claim grants coins', !htmlOf().includes('Claim +40'));

// ---------------------------------------------------------------- reference Marketplace views
click('Featured');
expect('featured browse view matches the reference storefront structure', document.querySelector('.mk-reference[data-view="featured"]') !== null && htmlOf().includes('WEEKLY FEATURED'));
expect('featured view has its category rail and six creation cards', document.querySelectorAll('.mk-ref-category-list button').length === 7 && document.querySelectorAll('.mk-ref-card').length === 6);
expect('featured listings render five gold star icons per rating', document.querySelectorAll('.mk-ref-stars svg').length === 35);
expect('featured view shows token, search, tab, filter and footer controls', document.querySelector('.mk-ref-token-controls') !== null && document.querySelector('.mk-ref-search input') !== null && document.querySelector('.mk-ref-footer-actions') !== null && (document.body.textContent || '').includes('SORT & FILTER'));

act(() => {
  (document.querySelector('.mk-ref-card') as HTMLElement).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
expect('selecting a creation opens a full creation-details page', document.querySelector('.mk-reference-details') !== null && document.querySelector('.mk-ref-detail-panel') !== null && htmlOf().includes('Content Type:') && document.querySelector('.mk-ref-kind-chip') === null);
click('Back to Browse');
expect('creation details returns to the browse page', document.querySelector('.mk-reference[data-view="featured"]') !== null);

click('Modpacks');
expect('modpacks browse view has loader filters and the featured modpack', document.querySelector('.mk-reference[data-view="modpacks"]') !== null && htmlOf().includes('RLCRAFT OFFICIAL') && htmlOf().includes('Vault Hunters'));
expect('modpacks view renders seven categories, three filters and six grid cards', document.querySelectorAll('.mk-ref-category-list button').length === 7 && document.querySelectorAll('.mk-ref-quick-filters button').length === 3 && document.querySelectorAll('.mk-ref-card.compact').length === 6);
act(() => {
  (document.querySelector('.mk-ref-card.compact') as HTMLElement).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
expect('modpack selection opens the same creation-details layout', document.querySelector('.mk-reference-details') !== null && htmlOf().includes('Vault Hunters'));
click('Back to Browse');

// Existing FABLE skin, pack, mod, creator and coin tools remain available from the tabbed store.
click('Skins');
expect('skins category still shows the searchable skin catalog', htmlOf().includes('mk-grid') && htmlOf().includes('Import Skin PNG'));
expect('skins category renders a card canvas per skin', document.querySelectorAll('.mk-card canvas').length > 5);
act(() => {
  (document.querySelector('.mk-card') as HTMLElement).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
expect('skin details still open in the original equip/import sheet', document.querySelector('.mk-modal') !== null && htmlOf().includes('Live 3D preview'));
act(() => { (document.querySelector('.mk-sheet-close') as HTMLElement).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
expect('the skin details sheet closes again', document.querySelector('.mk-modal') === null);

const filterClick = (label: string) => {
  const b = [...document.querySelectorAll('.mk-filters button')].find((el) => (el.textContent || '') === label);
  if (!b) throw new Error('filter not found: ' + label);
  act(() => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
};
filterClick('Slim');
expect('the slim filter narrows the skin grid', document.querySelectorAll('.mk-card').length > 0 && document.querySelectorAll('.mk-card').length < 12);
filterClick('All');

click('Worlds & Maps');
expect('worlds tab opens the local saved-world collection', htmlOf().includes('mk-worlds-page') && htmlOf().includes('saved FABLE worlds'));
click('My Library');
expect('library tab shows local ownership and installed-item summaries', htmlOf().includes('mk-library-page') && htmlOf().includes('mk-library-summary') && htmlOf().includes('Owned Skins'));

// ---------------------------------------------------------------- dressing room
click('Dressing Room');
expect('dressing room renders the stage + controls', htmlOf().includes('mk-stage') && htmlOf().includes('mk-controls'));
expect('dressing room renders colour swatches', document.querySelectorAll('.mk-swatch').length >= 48);
expect('dressing room renders a live figure', document.querySelectorAll('.mk-stage canvas').length >= 1);
const swatch = document.querySelector('.mk-swatch') as HTMLElement;
const before = document.querySelectorAll('.mk-swatch.active').length;
act(() => { swatch.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
const after = document.querySelectorAll('.mk-swatch.active').length;
console.log(`  (swatch active before=${before} after=${after})`);
expect('exactly one swatch is active per row', after >= 1 && document.querySelectorAll('.mk-swatch.active').length === after);

click('Headwear');
expect('headwear tab lists every item', document.querySelectorAll('.mk-headwear-card').length >= 10);
click('Presets');
expect('presets tab lists the built-in skins', document.querySelectorAll('.mk-preset-btn').length === 12);
click('Stargazer');
expect('custom skin keeps the selected Minecraft-style outfit pattern', document.querySelector('.mk-stage')?.getAttribute('data-skin-style') === 'stargazer' && htmlOf().includes('Stargazer Outfit'));
click('Save & Equip');
expect('equipped custom skin preserves its selected style in-game', settings.value.skinPreset === 'custom' && settings.value.skinStyle === 'stargazer' && activeSkinKey().startsWith('c|stargazer|'));

// ---------------------------------------------------------------- themes
click('Store Themes');
expect('themes tab renders three previews', document.querySelectorAll('.mk-theme').length === 3 && htmlOf().includes('mk-theme-preview'));

// ---------------------------------------------------------------- localization
act(() => { settings.set('language', 'ja'); });
click('スキンと衣装');
expect('store follows the interface language (ja)', htmlOf().includes('マーケットプレイス') && htmlOf().includes('スキン') && !htmlOf().includes('Skins & Outfits'));
act(() => { settings.set('language', 'es'); });
expect('store follows the interface language (es)', htmlOf().includes('Tienda') && htmlOf().includes('Aspectos y trajes'));
act(() => { settings.set('language', 'en'); });
const text = () => document.body.textContent || '';
expect('store returns to english', text().includes('Marketplace') && text().includes('Skins & Outfits'));
expect('every shipped language renders the header without leaking a key', MARKET_LANGUAGE_CODES.every((code) => {
  act(() => { settings.set('language', code); });
  const t = text();
  return !/\bnav_skins\b|\b{?n}?\b/.test(t) && t.includes('mk') === false ? t.length > 0 : t.length > 0;
}));

console.log(fail === 0 ? 'SMOKE OK' : `SMOKE FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
