// Generate Minecraft's GUI surfaces as real pixel textures, then emit them as CSS.
//
// The thing that gives Minecraft's interface its character is not its colour -- our palette already
// matches #c6c6c6 / #8b8b8b / #555555 -- but the fact that every surface is a *dithered* pixel
// texture: a 16x16 tile of #c6c6c6 with single #bcbcbc and #d0d0d0 pixels scattered through it.
// A flat CSS fill of the same colour reads as a plastic web button at any size; the dither reads as
// stone. Slots are worse: a flat #8b8b8b square with a border looks like a form input, where the real
// thing is a 1px dark inner shadow inside a lighter #8b8b8b well.
//
// Everything here is generated, not copied: the dither pattern is produced from a seeded hash so it
// is stable between builds, and every surface is authored at exactly the size it is displayed at.
//
//   npx esbuild tools/gui-textures.ts --bundle --platform=node --format=esm --outfile=dist/gui.mjs \
//     --external:@napi-rs/canvas && node dist/gui.mjs
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';

// ------------------------------------------------------------------ palette (vanilla GUI)
const PANEL = [198, 198, 198]; // #c6c6c6 container face
const PANEL_LO = [176, 176, 176]; // scattered dark dither pixel
const PANEL_HI = [216, 216, 216]; // scattered light dither pixel
const BEVEL_HI = [255, 255, 255]; // #ffffff top/left bevel
const BEVEL_LO = [85, 85, 85]; // #555555 bottom/right bevel
const OUTLINE = [0, 0, 0];
const SLOT = [139, 139, 139]; // #8b8b8b slot face
const SLOT_LO = [55, 55, 55]; // #373737
const SLOT_HI = [255, 255, 255];
const BTN = [111, 111, 111]; // #6f6f6f
const BTN_HI = [160, 160, 160];
const BTN_LO = [56, 56, 56];

type Ctx = ReturnType<ReturnType<typeof createCanvas>['getContext']>;

/** Deterministic noise so a rebuild produces byte-identical textures. */
function hash2(x: number, y: number, seed = 1): number {
  let h = x * 374761393 + y * 668265263 + seed * 1442695040888963407;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function rgba(v: number[]): string {
  return `rgba(${v[0]},${v[1]},${v[2]},255)`;
}

/** Paint a dithered panel face: base colour with ~6% light and ~6% dark single pixels. */
function ditherFace(ctx: Ctx, x0: number, y0: number, w: number, h: number, seed: number): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = hash2(x + x0, y + y0, seed);
      // Vanilla's panel is *almost flat*: a handful of slightly darker and lighter pixels scattered
      // over #c6c6c6, enough to break up the fill without reading as noise. Denser than this and it
      // looks like JPEG grain; completely flat and it looks like a plastic web button.
      const col = r < 0.002 ? PANEL_LO : r > 0.998 ? PANEL_HI : PANEL;
      ctx.fillStyle = rgba(col);
      ctx.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }
}

/** Solid rectangle helper. */
function rect(ctx: Ctx, x: number, y: number, w: number, h: number, col: number[]): void {
  ctx.fillStyle = rgba(col);
  ctx.fillRect(x, y, w, h);
}

/**
 * A container panel, drawn the way vanilla draws one: NO black outline (that belongs to buttons
 * and the hotbar, which keep theirs) -- the bevel sits on the very edge of the texture, white along
 * the top and left, #555 along the bottom and right, over a flat #c6c6c6 face. Measured against a
 * real inventory mock, the old black frame plus 3% dither noise was the single biggest reason the
 * GUI read as a web panel instead of a Minecraft container: vanilla's face is flat.
 */
function panel(w: number, h: number, opts: { bevel?: boolean } = {}): ReturnType<typeof createCanvas> {
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  rect(ctx, 0, 0, w, h, PANEL);
  ditherFace(ctx, 0, 0, w, h, 7);
  if (opts.bevel !== false) {
    rect(ctx, 0, 0, w, 1, BEVEL_HI);
    rect(ctx, 0, 0, 1, h, BEVEL_HI);
    rect(ctx, 0, h - 1, w, 1, BEVEL_LO);
    rect(ctx, w - 1, 0, 1, h, BEVEL_LO);
  }
  return c;
}

/** An inventory slot: an #8b8b8b well with a dark top/left shadow, as in a container's grid. */
function slot(size = 18): ReturnType<typeof createCanvas> {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  rect(ctx, 0, 0, size, size, SLOT);
  // The well is cut *into* the panel, so its shadow falls on the top and left and its lip catches
  // light on the bottom and right -- the opposite of a raised button.
  rect(ctx, 0, 0, size, 1, SLOT_LO);
  rect(ctx, 0, 0, 1, size, SLOT_LO);
  rect(ctx, 0, size - 1, size, 1, SLOT_HI);
  rect(ctx, size - 1, 0, 1, size, SLOT_HI);
  return c;
}

/** The HUD hotbar: a black strip with nine slot wells, exactly as widgets.png draws it. */
function hotbar(w = 182, h = 22): ReturnType<typeof createCanvas> {
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  rect(ctx, 0, 0, w, h, OUTLINE);
  for (let i = 0; i < 9; i++) {
    const x = 1 + i * 20, y = 2, s = 18;
    rect(ctx, x, y, s, s, SLOT);
    rect(ctx, x, y, s, 1, SLOT_LO);
    rect(ctx, x, y, 1, s, SLOT_LO);
    rect(ctx, x, y + s - 1, s, 1, SLOT_HI);
    rect(ctx, x + s - 1, y, 1, s, SLOT_HI);
  }
  return c;
}

/** A button face: vanilla's raised stone button, with the darker pressed state as a second variant. */
function button(w: number, h: number, state: 'idle' | 'hover' | 'disabled' = 'idle'): ReturnType<typeof createCanvas> {
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  const face = state === 'hover' ? [125, 129, 168] : state === 'disabled' ? [44, 44, 44] : BTN;
  const hi = state === 'hover' ? [177, 179, 209] : state === 'disabled' ? [68, 68, 68] : BTN_HI;
  const lo = state === 'hover' ? [71, 72, 106] : state === 'disabled' ? [26, 26, 26] : BTN_LO;
  rect(ctx, 0, 0, w, h, OUTLINE);
  rect(ctx, 1, 1, w - 2, h - 2, face);
  rect(ctx, 1, 1, w - 2, 1, hi);
  rect(ctx, 1, 1, 1, h - 2, hi);
  rect(ctx, 1, h - 2, w - 2, 1, lo);
  rect(ctx, w - 2, 1, 1, h - 2, lo);
  return c;
}

function dataUrl(c: ReturnType<typeof createCanvas>): string {
  return `url("data:image/png;base64,${c.toBuffer('image/png').toString('base64')}")`;
}

// ------------------------------------------------------------------ emit CSS
const parts: string[] = [];
parts.push('/* Generated by tools/gui-textures.ts -- do not edit by hand. Run `npm run art:gui`. */');
parts.push('/* Minecraft\'s GUI surfaces are dithered pixel textures, not flat fills. The palette was already');
parts.push('   correct; the texture is what was missing. Each surface below is authored at the exact size');
parts.push('   vanilla draws it, and is scaled with image-rendering:pixelated so it stays crisp. */');
parts.push(':root {');
parts.push(`  --tex-panel: ${dataUrl(panel(176, 166))};`);
parts.push(`  --tex-panel-sm: ${dataUrl(panel(64, 64))};`);
parts.push(`  --tex-slot: ${dataUrl(slot(18))};`);
parts.push(`  --tex-btn: ${dataUrl(button(200, 20))};`);
parts.push(`  --tex-btn-hover: ${dataUrl(button(200, 20, 'hover'))};`);
parts.push(`  --tex-btn-disabled: ${dataUrl(button(200, 20, 'disabled'))};`);
parts.push(`  --tex-hotbar: ${dataUrl(hotbar())};`);
parts.push('}');

// A ready-made rule block for the shared surfaces. Slots and buttons tile their texture to fill
// whatever size the component asks for, with `background-size` pinned so the pixels never resample.
parts.push(`
/* ---------------------------------------------------------------- surfaces
   Vanilla scales the whole 176x166 GUI texture (bevel included) by the GUI scale, so panels are a
   single stretched copy of the texture. Repeating it would stamp the black outline + bevel across
   the middle of every large panel. */
.tex-panel,
.mc-panel,
.inv-panel,
.recipe-book,
.inv-help,
.inv-hotbar-panel {
  background-color: transparent;
  background-image: var(--tex-panel);
  background-repeat: no-repeat;
  background-size: 100% 100%;
  image-rendering: pixelated;
  border: 0;
  border-radius: 0;
  outline: 0;
  color: #3f3f3f;
  /* The generated texture carries its own 1px outline and bevel; any CSS box-shadow or border here
     would draw a second frame on top of it. */
  box-shadow: none;
}
.mc-panel,
.recipe-book,
.inv-help,
.inv-hotbar-panel { padding: 10px; }

.slot {
  background-color: transparent;
  background-image: var(--tex-slot);
  background-size: 100% 100%;
  image-rendering: pixelated;
  border: 0;
  box-shadow: none;
}
.slot:hover, .slot-hover { box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.75); }

.mc-btn {
  background-color: transparent;
  background-image: var(--tex-btn);
  background-size: 100% 100%;
  image-rendering: pixelated;
  border: 0;
  box-shadow: none;
}
.mc-btn:hover:not(:disabled), .mc-btn:focus-visible { background-image: var(--tex-btn-hover); box-shadow: none; }
.mc-btn:active:not(:disabled) { background-image: var(--tex-btn-hover); filter: brightness(0.85); box-shadow: none; }
.mc-btn:disabled { background-image: var(--tex-btn-disabled); box-shadow: none; }

/* The hotbar is a 182x22 vanilla strip: one texture, not a flex row of boxes. The slots sit on it
   with no border of their own, which is why the strip is drawn as a single tile. */
.hotbar {
  background-image: var(--tex-hotbar);
  background-size: 100% 100%;
  image-rendering: pixelated;
  border: 0;
  box-shadow: none;
}
.hotbar .slot { background-image: none; background-color: transparent; box-shadow: none; border: 0; }
`);

writeFileSync(new URL('../src/ui/gui-textures.css', import.meta.url), parts.join('\n') + '\n');
console.log('wrote src/ui/gui-textures.css');

// Also write a contact sheet so the textures can be eyeballed.
const sheet = createCanvas(560, 400);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#3a3a3a';
sctx.fillRect(0, 0, 560, 400);
sctx.imageSmoothingEnabled = false;
sctx.drawImage(panel(176, 166), 10, 10);
sctx.drawImage(slot(18), 200, 10);
sctx.drawImage(button(200, 20), 200, 40);
sctx.drawImage(button(200, 20, 'hover'), 200, 70);
sctx.drawImage(button(200, 20, 'disabled'), 200, 100);
sctx.drawImage(panel(176, 166), 10, 190);
// a 9x9 grid of slots inside a panel, the crafting-table layout
for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) sctx.drawImage(slot(18), 20 + gx * 20, 200 + gy * 20);
sctx.drawImage(hotbar(), 200, 140);
// zoomed slot so the dither is visible
const big = createCanvas(108, 108);
const bctx = big.getContext('2d');
bctx.imageSmoothingEnabled = false;
bctx.drawImage(slot(18), 0, 0, 108, 108);
const bigPanel = createCanvas(176, 166);
const bpctx = bigPanel.getContext('2d');
bpctx.imageSmoothingEnabled = false;
bpctx.drawImage(panel(176, 166), 0, 0, 176, 166);
sctx.drawImage(big, 400, 10);
sctx.drawImage(bigPanel, 400, 130);
writeFileSync('/tmp/gui-textures.png', sheet.toBuffer('image/png'));
console.log('wrote /tmp/gui-textures.png');
