import pkg from '@napi-rs/canvas';
const { createCanvas, loadImage } = pkg;
import fs from 'node:fs';
import { eggCanvas, spriteData } from './hud-entry.mjs';

const W = 960, H = 540;
const cv = createCanvas(W, H);
const g = cv.getContext('2d');
g.imageSmoothingEnabled = false;

// simple scene backdrop: sky gradient + ground band so the HUD reads against a "world"
const sky = g.createLinearGradient(0, 0, 0, H);
sky.addColorStop(0, '#7eb6e8'); sky.addColorStop(0.55, '#a8d0f0'); sky.addColorStop(0.56, '#6a9a4a'); sky.addColorStop(1, '#547c38');
g.fillStyle = sky; g.fillRect(0, 0, W, H);

// crosshair: gapped plus, white with dark keyline (difference blend in-game)
g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(W / 2 - 1, H / 2 - 15, 3, 30); g.fillRect(W / 2 - 15, H / 2 - 1, 30, 3);
g.fillStyle = '#fff';
g.fillRect(W / 2 - 1, H / 2 - 14, 2, 10); g.fillRect(W / 2 - 1, H / 2 + 4, 2, 10);
g.fillRect(W / 2 - 14, H / 2 - 1, 10, 2); g.fillRect(W / 2 + 4, H / 2 - 1, 10, 2);

const spr = async (name) => {
  const url = spriteData(name);
  return loadImage(url.replace(/^url\("/, '').replace(/"\)$/, ''));
};
const heartBg = await spr('--spr-heart-bg'), heartFull = await spr('--spr-heart-full'), heartHalf = await spr('--spr-heart-half');
const drumBg = await spr('--spr-drum-bg'), drumFull = await spr('--spr-drum-full'), drumHalf = await spr('--spr-drum-half');
const armorBg = await spr('--spr-armor-bg'), armorFull = await spr('--spr-armor-full'), armorHalf = await spr('--spr-armor-half');
const bubble = await spr('--spr-bubble');

const SLOT = 48, BARW = SLOT * 9, X0 = (W - BARW) / 2;
const icon = 20, rowGap = 4;

// armour row (17 points: 8 full, 1 half, 1 empty) above hearts
let y = H - SLOT - 12 - 22 - 24;
for (let i = 0; i < 10; i++) {
  const img = i < 8 ? armorFull : i === 8 ? armorHalf : armorBg;
  g.drawImage(img, X0 + i * (icon - 2), y, icon, icon);
}
// hearts (17hp) left, hunger (19) right
y += 24;
for (let i = 0; i < 10; i++) {
  const img = i < 8 ? heartFull : i === 8 ? heartHalf : heartBg;
  g.drawImage(img, X0 + i * (icon - 2), y, icon, icon);
}
const hx = W - X0 - 10 * (icon - 2);
for (let i = 0; i < 10; i++) {
  const img = i < 9 ? drumFull : drumHalf;
  g.drawImage(img, hx + i * (icon - 2), y, icon, icon);
}
// bubbles above hunger
for (let i = 0; i < 10; i++) g.drawImage(bubble, hx + i * (icon - 2), y - 18, 16, 16);

// XP bar + level
const xpy = H - SLOT - 12 - 4;
g.fillStyle = '#000'; g.fillRect(X0 - 2, xpy - 2, BARW + 4, 12);
g.fillStyle = '#0d1206'; g.fillRect(X0, xpy, BARW, 8);
const grad = g.createLinearGradient(0, xpy, 0, xpy + 8);
grad.addColorStop(0, '#baff70'); grad.addColorStop(0.12, '#8df226'); grad.addColorStop(0.34, '#64d60e'); grad.addColorStop(0.68, '#4cae08'); grad.addColorStop(1, '#4cae08');
g.fillStyle = grad; g.fillRect(X0, xpy, BARW * 0.72, 8);
g.font = 'bold 16px monospace'; g.textAlign = 'center';
g.fillStyle = '#254a00'; g.fillText('12', W / 2 + 2, xpy - 4);
g.fillStyle = '#7dff26'; g.fillText('12', W / 2, xpy - 6);
g.textAlign = 'left';

// hotbar wells + items
const items = ['iron_sword', 'iron_pickaxe', 'bow', 'arrow', 'cooked_beef', 'oak_planks', 'torch', 'sky_crystal', 'creeper_spawn_egg'];
const hy = H - SLOT;
for (let i = 0; i < 9; i++) {
  const x = X0 + i * SLOT;
  g.fillStyle = 'rgba(18,18,18,0.62)'; g.fillRect(x, hy, SLOT, SLOT);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(x, hy, SLOT, 3); g.fillRect(x, hy, 3, SLOT); // inner top-left shade
  g.fillStyle = 'rgba(255,255,255,0.32)';
  g.fillRect(x, hy + SLOT - 3, SLOT, 3); g.fillRect(x + SLOT - 3, hy, 3, SLOT); // inner bottom-right light
  g.strokeStyle = 'rgba(0,0,0,0.65)'; g.strokeRect(x + 0.5, hy + 0.5, SLOT - 1, SLOT - 1);
  const c = eggCanvas(items[i]);
  if (c) g.drawImage(c, x + 6, hy + 6, SLOT - 12, SLOT - 12);
  else console.log('no icon', items[i]);
  if (i === 4) { g.fillStyle = '#fff'; g.font = 'bold 13px monospace'; g.fillText('16', x + SLOT - 18, hy + SLOT - 6); }
}
// offhand well left of the bar (vanilla), holding a shield
{
  const x = X0 - SLOT - 6;
  g.fillStyle = 'rgba(18,18,18,0.62)'; g.fillRect(x, hy, SLOT, SLOT);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(x, hy, SLOT, 3); g.fillRect(x, hy, 3, SLOT);
  g.fillStyle = 'rgba(255,255,255,0.32)';
  g.fillRect(x, hy + SLOT - 3, SLOT, 3); g.fillRect(x + SLOT - 3, hy, 3, SLOT);
  g.strokeStyle = 'rgba(0,0,0,0.65)'; g.strokeRect(x + 0.5, hy + 0.5, SLOT - 1, SLOT - 1);
  const c = eggCanvas('shield');
  if (c) g.drawImage(c, x + 6, hy + 6, SLOT - 12, SLOT - 12);
}
// selector hugging slot 0
g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(X0 - 3, hy - 3, SLOT + 6, SLOT + 6);
g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.strokeRect(X0 - 5, hy - 5, SLOT + 10, SLOT + 10);

g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(12, 12, 430, 30);
g.fillStyle = '#fff'; g.font = '15px sans-serif';
g.fillText('FABLE HUD — vanilla style (mock render of the real sprites/CSS values)', 20, 32);

fs.writeFileSync('../docs/shots/hud-ingame.png', cv.toBuffer('image/png'));
console.log('wrote hud-ingame.png');
