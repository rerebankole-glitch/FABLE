import pkg from '@napi-rs/canvas';
const { createCanvas, loadImage } = pkg;
import fs from 'node:fs';
import { eggCanvas, spriteData } from './hud-entry.mjs';

const W = 960, H = 540;
const cv = createCanvas(W, H);
const g = cv.getContext('2d');
g.imageSmoothingEnabled = false;
const V = (n) => `src/ui/assets/vanilla/${n}`;

// simple scene backdrop: sky gradient + ground band so the HUD reads against a "world"
const sky = g.createLinearGradient(0, 0, 0, H);
sky.addColorStop(0, '#7eb6e8'); sky.addColorStop(0.55, '#a8d0f0'); sky.addColorStop(0.56, '#6a9a4a'); sky.addColorStop(1, '#547c38');
g.fillStyle = sky; g.fillRect(0, 0, W, H);

const spr = async (name) => {
  const url = spriteData(name);
  return loadImage(url.replace(/^url\("/, '').replace(/"\)$/, ''));
};
const heartBg = await spr('--spr-heart-bg'), heartFull = await spr('--spr-heart-full'), heartHalf = await spr('--spr-heart-half');
const heartHalfBlink = await spr('--spr-heart-half-blink');
const drumBgH = await spr('--spr-drum-bg-hunger'), drumFullH = await spr('--spr-drum-full-hunger'), drumHalfH = await spr('--spr-drum-half-hunger');
const armorBg = await spr('--spr-armor-bg'), armorFull = await spr('--spr-armor-full'), armorHalf = await spr('--spr-armor-half');
const bubble = await spr('--spr-bubble'), bubblePop = await spr('--spr-bubble-pop'), bubbleBurst = await spr('--spr-bubble-burst');
const crosshair = await spr('--spr-crosshair');
const hotbarStrip = await loadImage(V('hotbar.png'));
const hotbarSel = await loadImage(V('hotbar_selection.png'));
const xpBg = await loadImage(V('experience_bar_background.png'));
const xpFg = await loadImage(V('experience_bar_progress.png'));
const glintImg = await loadImage(V('enchanted_glint_item.png'));

// crosshair: the vanilla sprite, drawn dark-underlaid (in-game it blends by difference)
g.drawImage(crosshair, W / 2 - 15, H / 2 - 14, 30, 30);
g.globalAlpha = 0.9;
g.drawImage(crosshair, W / 2 - 15, H / 2 - 15, 30, 30);
g.globalAlpha = 1;

const SLOT = 40, BARW = 364, X0 = (W - BARW) / 2;
const icon = 20;

// armour row (17 points: 8 full, 1 half, 1 empty) above hearts
let y = H - 44 - 12 - 26 - 24;
for (let i = 0; i < 10; i++) {
  const img = i < 8 ? armorFull : i === 8 ? armorHalf : armorBg;
  g.drawImage(img, X0 + i * (icon - 2), y, icon, icon);
}
// hearts (15 hp: 7 full, blinking half, 2 empty — low-health blink phase), hunger starving (19)
y += 24;
for (let i = 0; i < 10; i++) {
  const img = i < 7 ? heartFull : i === 7 ? heartHalfBlink : heartBg;
  g.drawImage(img, X0 + i * (icon - 2), y, icon, icon);
}
const hx = W - X0 - 10 * (icon - 2);
for (let i = 0; i < 10; i++) {
  const img = i < 9 ? drumFullH : drumHalfH;
  g.drawImage(img, hx + i * (icon - 2), y, icon, icon);
}
// bubbles above hunger: 7 popped (empty outline), 2 full, last bursting (air nearly gone)
for (let i = 0; i < 10; i++) {
  const img = i < 7 ? bubblePop : i === 9 ? bubbleBurst : bubble;
  g.drawImage(img, hx + i * (icon - 2), y - 18, icon, icon);
}

// XP bar: vanilla background + progress sprites at 2x, progress clipped to 72%
const xpy = H - 44 - 12 - 4;
g.drawImage(xpBg, X0, xpy, BARW, 10);
g.drawImage(xpFg, 0, 0, 182 * 0.72, 5, X0, xpy, BARW * 0.72, 10);
g.font = 'bold 16px monospace'; g.textAlign = 'center';
g.fillStyle = '#254a00'; g.fillText('12', W / 2 + 2, xpy - 4);
g.fillStyle = '#7dff26'; g.fillText('12', W / 2, xpy - 6);
g.textAlign = 'left';

// enchanted icon = item pixels + scrolling glint masked to the sprite (one frozen frame)
function enchanted(c, size) {
  const t = createCanvas(size, size);
  const tc = t.getContext('2d');
  tc.imageSmoothingEnabled = false;
  tc.drawImage(c, 0, 0, size, size);
  tc.globalCompositeOperation = 'source-atop';
  const gs = size * 2;
  for (let gx = -gs; gx < size; gx += gs) for (let gy = -gs; gy < size; gy += gs) tc.drawImage(glintImg, gx - size * 0.4, gy - size * 0.3, gs, gs);
  return t;
}

// hotbar: the real vanilla strip at 2x; slots transparent, icons on top
const hy = H - 44;
g.drawImage(hotbarStrip, X0, hy + 2, BARW, 44);
const items = ['diamond_sword', 'iron_axe', 'bow', 'arrow', 'mace', 'fishing_rod', 'trident', 'oak_planks', 'cooked_beef'];
for (let i = 0; i < 9; i++) {
  const x = X0 + 2 + i * SLOT;
  const c = eggCanvas(items[i]);
  if (!c) { console.log('no icon', items[i]); continue; }
  const size = 36;
  const img = (i === 0 || i === 4) ? enchanted(c, size) : c;
  g.drawImage(img, x + 2, hy + 4, size, size);
  if (i === 3) { g.fillStyle = '#fff'; g.font = 'bold 13px monospace'; g.fillText('16', x + SLOT - 16, hy + 40); }
}
// selection frame (vanilla sprite) on slot 2 (the bow)
g.drawImage(hotbarSel, X0 + 2 + 2 * SLOT - 4, hy + 2 - 2, 48, 46);
// offhand well left of the bar, holding a shield
{
  const x = X0 - SLOT - 8, oy = hy + 2;
  g.fillStyle = '#8b8b8b'; g.fillRect(x, oy, SLOT, SLOT);
  g.fillStyle = '#373737'; g.fillRect(x, oy, SLOT, 2); g.fillRect(x, oy, 2, SLOT);
  g.fillStyle = '#fff'; g.fillRect(x, oy + SLOT - 2, SLOT, 2); g.fillRect(x + SLOT - 2, oy, 2, SLOT);
  const c = eggCanvas('shield');
  if (c) g.drawImage(c, x + 2, oy + 2, SLOT - 4, SLOT - 4);
}

// inventory panel mock (top-right): flat #c6c6c6, black keyline, white/#555 bevels, slot wells
{
  const px = W - 392, py = 44, pw = 368, ph = 236;
  g.fillStyle = '#c6c6c6'; g.fillRect(px, py, pw, ph);
  g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
  g.fillStyle = '#fff'; g.fillRect(px + 2, py + 2, pw - 4, 2); g.fillRect(px + 2, py + 2, 2, ph - 4);
  g.fillStyle = '#555'; g.fillRect(px + 2, py + ph - 6, pw - 4, 4); g.fillRect(px + pw - 6, py + 2, 4, ph - 4);
  g.font = '16px monospace'; g.fillStyle = '#ffffff'; g.fillText('Inventory', px + 14, py + 27);
  g.fillStyle = '#404040'; g.fillText('Inventory', px + 12, py + 25);
  const cell = (cx, cy, s) => {
    g.fillStyle = '#8b8b8b'; g.fillRect(cx, cy, s, s);
    g.fillStyle = '#373737'; g.fillRect(cx, cy, s, 2); g.fillRect(cx, cy, 2, s);
    g.fillStyle = '#fff'; g.fillRect(cx, cy + s - 2, s, 2); g.fillRect(cx + s - 2, cy, 2, s);
  };
  const put = (cx, cy, s, id, ench) => {
    cell(cx, cy, s);
    const c = eggCanvas(id);
    if (c) g.drawImage(ench ? enchanted(c, s - 6) : c, cx + 3, cy + 3, s - 6, s - 6);
  };
  put(px + 16, py + 40, 44, 'iron_axe', true);
  put(px + 68, py + 40, 44, 'diamond_pickaxe', false);
  put(px + 120, py + 40, 44, 'fishing_rod', false);
  put(px + 172, py + 40, 44, 'mace', true);
  // a main-inventory row of wells
  for (let i = 0; i < 9; i++) cell(px + 16 + i * 38, py + 150, 36);
  const c = eggCanvas('iron_sword');
  if (c) g.drawImage(enchanted(c, 30), px + 19, py + 153, 30, 30);
  g.fillStyle = '#404040'; g.font = '13px monospace'; g.fillText('Crafting', px + 280, py + 30);
}

g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(12, 12, 470, 30);
g.fillStyle = '#fff'; g.font = '15px sans-serif';
g.fillText('FABLE HUD — exact vanilla sprites (mock render)', 20, 32);

fs.writeFileSync('../docs/shots/hud-ingame.png', cv.toBuffer('image/png'));
console.log('wrote hud-ingame.png');
