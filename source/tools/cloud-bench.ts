// Renders the cloud layer texture and a mock skyline so the sky/cloud treatment can be judged
// without a GPU. Not part of the build.
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';

const CW = 256;
const mulberry32 = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const crnd = mulberry32(99);
const cn = new Float32Array(CW * CW), cn2 = new Float32Array(CW * CW), cn3 = new Float32Array(CW * CW);
for (let i = 0; i < cn.length; i++) { cn[i] = crnd(); cn2[i] = crnd(); cn3[i] = crnd(); }
const sample = (arr: Float32Array, period: number, x: number, y: number) => {
  const fx = (x / CW) * period, fy = (y / CW) * period;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const w = (a: number, b: number) => arr[(((b % period) + period) % period) * period + (((a % period) + period) % period)];
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = w(x0, y0) + (w(x0 + 1, y0) - w(x0, y0)) * sx;
  const b = w(x0, y0 + 1) + (w(x0 + 1, y0 + 1) - w(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
};
const c = createCanvas(CW * 2, CW * 2 + 300);
const ctx = c.getContext('2d');
// sky gradient
const g = ctx.createLinearGradient(0, 0, 0, 300);
g.addColorStop(0, 'rgb(72,116,200)');
g.addColorStop(1, 'rgb(150,190,232)');
ctx.fillStyle = g; ctx.fillRect(0, 0, CW * 2, 300);
// clouds projected over it
const img = ctx.createImageData(CW, CW);
for (let i = 0; i < CW * CW; i++) {
  const x = i % CW, y = Math.floor(i / CW);
  const f = sample(cn, 8, x, y) * 0.55 + sample(cn2, 16, x, y) * 0.30 + sample(cn3, 32, x, y) * 0.15;
  const on = f > 0.545;
  img.data[i * 4] = 255; img.data[i * 4 + 1] = 255; img.data[i * 4 + 2] = 255;
  img.data[i * 4 + 3] = on ? 235 : 0;
}
const tmp = createCanvas(CW, CW);
tmp.getContext('2d').putImageData(img, 0, 0);
ctx.imageSmoothingEnabled = false;
ctx.drawImage(tmp as unknown as HTMLCanvasElement, 0, 0, CW * 2, 300);
// raw layer below for inspection
ctx.fillStyle = '#4874c8'; ctx.fillRect(0, 300, CW * 2, CW * 2);
ctx.drawImage(tmp as unknown as HTMLCanvasElement, 0, 300, CW, CW);
ctx.drawImage(tmp as unknown as HTMLCanvasElement, CW, 300, CW, CW);
writeFileSync('/home/user/FABLE/cloud-bench.png', c.toBuffer('image/png'));
console.log('wrote cloud-bench.png');
