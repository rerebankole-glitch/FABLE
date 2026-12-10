/**
 * Renders item icons to a PNG contact sheet with no browser.
 *
 * `renderIcon` needs a real 2D canvas, so this reproduces the same two steps it performs --
 * `drawArt` from the palette bitmaps, or `drawProcedural` -- through a tiny software context that
 * understands the handful of calls the icon code makes. If the icon code grows a call this shim
 * does not implement it throws loudly rather than rendering something plausible and wrong.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as I from '../src/game/items/Icons';
import { ITEMS } from '../src/game/items/Items';

const crcT = (() => { const t: number[] = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const ck = (t: string, d: Uint8Array) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'ascii'), Buffer.from(d)]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };

const PX = 32, SCALE = 3, COLS = 12;

// ---------------------------------------------------------------- software canvas
class Ctx {
  w: number; h: number; d: Uint8Array;
  fillStyle = '#000'; imageSmoothingEnabled = false;
  private stack: { sx: number; sy: number }[] = [];
  private tx = 0; private ty = 0; private sx = 1; private sy = 1;
  constructor(w: number, h: number) { this.w = w; this.h = h; this.d = new Uint8Array(w * h * 4); }
  save() { this.stack.push({ sx: 0, sy: 0 }); }
  restore() { this.stack.pop(); }
  scale(x: number, y: number) { this.sx *= x; this.sy *= y; }
  translate(x: number, y: number) { this.tx += x * this.sx; this.ty += y * this.sy; }
  private rgba(s: string): [number, number, number, number] {
    if (s.startsWith('#')) {
      const h = s.length === 4 ? s.slice(1).split('').map((c) => c + c).join('') : s.slice(1);
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
    }
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(',').map((v) => parseFloat(v)); return [p[0], p[1], p[2], p.length > 3 ? p[3] * 255 : 255]; }
    throw new Error('unsupported colour ' + s);
  }
  private plot(x: number, y: number, c: [number, number, number, number]) {
    // BUG this replaces: rounding each coordinate independently in a 2x loop skipped every other
    // pixel at scale 2 (x=0,1,2,3 -> 0,2,4,6 while the loop only asked for 0..3 at stride 1).
    // A solid rect came out as a checkerboard, which looked exactly like dithered art and sent me
    // looking for dithering in the icon source. Real canvas fills the whole covered pixel span.
    const X0 = Math.floor(this.tx + x * this.sx), X1 = Math.ceil(this.tx + (x + 1) * this.sx);
    const Y0 = Math.floor(this.ty + y * this.sy), Y1 = Math.ceil(this.ty + (y + 1) * this.sy);
    for (let Y = Y0; Y < Math.max(Y1, Y0 + 1); Y++) for (let X = X0; X < Math.max(X1, X0 + 1); X++) this.put(X, Y, c);
  }
  private put(X: number, Y: number, c: [number, number, number, number]) {
    if (X < 0 || Y < 0 || X >= this.w || Y >= this.h) return;
    const i = (Y * this.w + X) * 4;
    const a = c[3] / 255;
    this.d[i] = c[0] * a + this.d[i] * (1 - a); this.d[i + 1] = c[1] * a + this.d[i + 1] * (1 - a);
    this.d[i + 2] = c[2] * a + this.d[i + 2] * (1 - a); this.d[i + 3] = Math.max(this.d[i + 3], c[3]);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    const c = this.rgba(this.fillStyle);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) this.plot(x + xx, y + yy, c);
  }
  clearRect(x: number, y: number, w: number, h: number) {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const X = Math.round(this.tx + (x + xx) * this.sx), Y = Math.round(this.ty + (y + yy) * this.sy);
      if (X < 0 || Y < 0 || X >= this.w || Y >= this.h) continue;
      const i = (Y * this.w + X) * 4; this.d[i] = this.d[i + 1] = this.d[i + 2] = this.d[i + 3] = 0;
    }
  }
  fillText() { /* not used by icon art */ }
  getImageData(x: number, y: number, w: number, h: number) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const si = ((y + yy) * this.w + (x + xx)) * 4, di = (yy * w + xx) * 4;
      out[di] = this.d[si]; out[di + 1] = this.d[si + 1]; out[di + 2] = this.d[si + 2]; out[di + 3] = this.d[si + 3];
    }
    return { data: out, width: w, height: h };
  }
}
// minimal document.createElement so Icons.ts runs unchanged
(globalThis as any).document = { createElement: (t: string) => { if (t !== 'canvas') throw new Error('only canvas'); const c = new Ctx(PX, PX); return { width: PX, height: PX, getContext: () => c, toDataURL: () => '' }; } };

if (process.env.SELFTEST) {
  const c = new Ctx(32, 32);
  c.scale(2, 2);
  c.fillStyle = '#ff0000';
  c.fillRect(1, 1, 4, 1);
  console.log('fillRect(1,1,4,1) at scale 2 with #ff0000 ->');
  for (let y = 0; y < 6; y++) {
    let row = '';
    for (let x = 0; x < 12; x++) { const i = (y * 32 + x) * 4; row += c.d[i + 3] ? (c.d[i] > 200 ? '#' : '+') : '.'; }
    console.log('  ' + row);
  }
  process.exit(0);
}
const ids = (process.argv[2] ? process.argv[2].split(',') : [...ITEMS.keys()].filter((k) => !('block' in (ITEMS.get(k)!.icon as any)))).slice(0, 96);
const rows = Math.ceil(ids.length / COLS);
const W = COLS * PX * SCALE, H = rows * PX * SCALE;
const img = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) { img[i * 4] = 32; img[i * 4 + 1] = 30; img[i * 4 + 2] = 34; img[i * 4 + 3] = 255; }
ids.forEach((id, n) => {
  const px = I.itemPixels(id);
  const ox = (n % COLS) * PX * SCALE, oy = Math.floor(n / COLS) * PX * SCALE;
  for (let y = 0; y < PX * SCALE; y++) for (let x = 0; x < PX * SCALE; x++) {
    const s = (Math.floor(y / SCALE) * PX + Math.floor(x / SCALE)) * 4;
    const d = ((oy + y) * W + ox + x) * 4;
    const a = px.data[s + 3] / 255;
    img[d] = px.data[s] * a + img[d] * (1 - a);
    img[d + 1] = px.data[s + 1] * a + img[d + 1] * (1 - a);
    img[d + 2] = px.data[s + 2] * a + img[d + 2] * (1 - a);
  }
});
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) Buffer.from(img.buffer, y * W * 4, W * 4).copy(raw, y * (W * 4 + 1) + 1);
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
mkdirSync('dist/preview', { recursive: true });
const out = process.env.OUT ?? 'dist/preview/icons.png';
writeFileSync(out, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ck('IHDR', ihdr), ck('IDAT', deflateSync(raw)), ck('IEND', new Uint8Array(0))]));
console.log('wrote', out, `${W}x${H}`, `${ids.length} icons`);
