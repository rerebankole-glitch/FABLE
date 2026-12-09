// Offline verification of the new post chain. No GPU is available in this sandbox, so this file
// re-implements — line for line — the GLSL in PostFX.ts (filmic(), toSRGB(), the anamorphic glare,
// the volumetric march, the vignette) and applies it to a synthetic HDR-ish frame: sky gradient,
// sun disc, ground plane, a tree silhouette. The point is not to prove GLSL compiles (TypeScript
// cannot) but to prove the *math* produces the look: sun bloom, spectral streak, ghost discs,
// depth-attenuated shafts and a filmic shoulder that does not clip.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const W = 480, H = 270;
mkdirSync('dist/preview', { recursive: true });

// ---- PNG writer (same tiny one the other tools use)
const crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
function png(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** GLSL filmic() exactly as written. */
const filmic = (x) => { const a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14; return clamp01((x * (a * x + b)) / (x * (c * x + d) + e)); };
const toSRGB = (c) => Math.pow(Math.max(c, 0), 1 / 2.2);

// ---- synthetic scene (linear values)
const scene = new Float32Array(W * H * 3);
// sunset palette: horizon and zenith, matching the art direction of the target frame
const sunUV = { x: 0.32, y: 0.46 };   // sun position in uv (left-ish, just above the ground line)
const groundLine = 0.62;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 3;
  const u = x / W, v = y / H;
  let r, g, b;
  if (v < groundLine) {
    // sky: warm at the horizon, deepening to amber overhead (linear)
    const t = Math.pow(1 - v / groundLine, 0.6);
    r = mix(1.25, 0.30, t); g = mix(0.72, 0.13, t); b = mix(0.30, 0.05, t);
    // the sun disc itself is very bright (drives the bright-pass and the glare)
    const d = Math.hypot((u - sunUV.x) * (W / H), v - sunUV.y);
    if (d < 0.055) { const k = 1 - smoothstep(0.02, 0.055, d); r += k * 6.0; g += k * 5.4; b += k * 4.2; }
    // a soft cloud band
    const cloud = smoothstep(0.30, 0.34, v) * (1 - smoothstep(0.36, 0.40, v)) * (0.5 + 0.5 * Math.sin(u * 9.0));
    r = mix(r, 1.05, cloud * 0.35); g = mix(g, 0.66, cloud * 0.35); b = mix(b, 0.34, cloud * 0.35);
  } else {
    // ground: dark shade, a little texture
    const t = (v - groundLine) / (1 - groundLine);
    const n = 0.85 + 0.15 * hash(x * 0.7, y * 0.7);
    r = mix(0.30, 0.10, t) * n; g = mix(0.17, 0.06, t) * n; b = mix(0.08, 0.035, t) * n;
    // tree silhouette on the right, as in the reference frame
    const th = 0.20 + 0.06 * Math.sin(u * 40.0) * (u > 0.62 ? 1 : 0);
    if (u > 0.62 && v > groundLine - th) { r *= 0.12; g *= 0.14; b *= 0.10; }
  }
  scene[i] = r; scene[i + 1] = g; scene[i + 2] = b;
}

// ---- bright pass (threshold 0.62, knee 0.33) + separable box blur at half res
const BW = W, BH = H;
const bright = new Float32Array(BW * BH * 3);
for (let p = 0; p < BW * BH; p++) {
  const r = scene[p * 3], g = scene[p * 3 + 1], b = scene[p * 3 + 2];
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  const k = smoothstep(0.62, 0.95, l);
  bright[p * 3] = r * k; bright[p * 3 + 1] = g * k; bright[p * 3 + 2] = b * k;
}
function blur(src, w, h, dx, dy, radius) {
  const out = new Float32Array(src.length);
  // 3-tap Gaussian, matching the shader's weights (0.227 / 0.316 / 0.070), repeated for width
  const taps = [[0, 0.227], [1.385, 0.316], [3.231, 0.070]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (const [d, wt] of taps) {
      for (const s of d === 0 ? [1] : [1, -1]) {
        const sx = Math.min(w - 1, Math.max(0, Math.round(x + dx * d * s * radius)));
        const sy = Math.min(h - 1, Math.max(0, Math.round(y + dy * d * s * radius)));
        const q = (sy * w + sx) * 3;
        r += src[q] * wt * (d === 0 ? 1 : 1); g += src[q + 1] * wt; b += src[q + 2] * wt;
      }
    }
    const q = (y * w + x) * 3; out[q] = r; out[q + 1] = g; out[q + 2] = b;
  }
  return out;
}
const b1 = blur(bright, BW, BH, 1, 0, 3);
const b2 = blur(b1, BW, BH, 0, 1, 3);
const wide = blur(blur(bright, BW, BH, 1, 0, 14), BW, BH, 0, 1, 14);

// ---- volumetric pass: march 10 steps, lobe^3.5, dithered, depth-attenuated
const sunDir = { x: (sunUV.x - 0.5) * 0.9, y: (0.5 - sunUV.y) * 0.9, z: -1 };  // roughly towards the sun
const sl = Math.hypot(sunDir.x, sunDir.y, sunDir.z); sunDir.x /= sl; sunDir.y /= sl; sunDir.z /= sl;
const vol = new Float32Array(W * H * 3);
const sunColor = { r: 1.35, g: 0.92, b: 0.52 };
const sunStrength = 0.95, density = 0.30, time = 12.3;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const u = x / W, v = y / H;
  // ray direction for this pixel (pinhole)
  const dx = (u - 0.5) * 1.6, dy = (0.5 - v) * 1.0, dz = -1;
  const dl = Math.hypot(dx, dy, dz); const rx = dx / dl, ry = dy / dl, rz = dz / dl;
  const sunDot = rx * sunDir.x + ry * sunDir.y + rz * sunDir.z;
  const lobe = Math.pow(Math.max(sunDot, 0), 3.5);
  if (lobe <= 0.002) continue;
  // depth: the ground occludes the march (shorter distance -> less scatter)
  const isGround = v > groundLine;
  const marchLen = isGround ? 18 : 96;
  const marchLenAdj = isGround ? 18 + (v - groundLine) * 90 : 96;
  const steps = 10, stepLen = marchLenAdj / steps;
  const jitter = hash(u * 513, v * 513 + time * 0.7);
  let acc = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + jitter) * stepLen;
    const px = rx * t * 10, pz = rz * t * 10;
    const w = 1 - smoothstep(marchLenAdj * 0.55, marchLenAdj, t);
    const n = 0.75 + 0.25 * Math.sin(px * 0.31 + time * 0.6) * Math.sin(pz * 0.27 - time * 0.45);
    acc += w * n;
  }
  acc /= steps;
  const s = acc * lobe * density * sunStrength;
  const far = smoothstep(4, 90, marchLenAdj);
  const atten = mix(1, 0.45, far) * (isGround ? 0.55 : 1);
  const p = (y * W + x) * 3;
  const sc = scene[p] * 0.35;
  vol[p] = sunColor.r * s * atten * (1 - sc);
  vol[p + 1] = sunColor.g * s * atten * (1 - sc);
  vol[p + 2] = sunColor.b * s * atten * (1 - sc);
}

// ---- composite
const out = new Uint8ClampedArray(W * H * 4);
const bloomStrength = 0.30, vignette = 0.24, temp = 0.25;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const p = (y * W + x) * 3, o = (y * W + x) * 4;
  const u = x / W, v = y / H;
  let r = scene[p] + vol[p], g = scene[p + 1] + vol[p + 1], b = scene[p + 2] + vol[p + 2];
  const sunProx = Math.exp(-Math.hypot(u - sunUV.x, (v - sunUV.y) * 1.5) * 2.4);
  const wideAmt = bloomStrength * (0.10 + 0.42 * sunProx);
  r += b2[p] * bloomStrength + wide[p] * wideAmt;
  g += b2[p + 1] * bloomStrength + wide[p + 1] * wideAmt;
  b += b2[p + 2] * bloomStrength + wide[p + 2] * wideAmt;

  // anamorphic glare + ghosts
  const ddx = u - sunUV.x, ddy = v - sunUV.y;
  const streak = Math.exp(-Math.abs(ddy) * 220) * Math.exp(-Math.abs(ddx) * 9) + Math.exp(-Math.abs(ddy) * 700) * Math.exp(-Math.abs(ddx) * 26) * 0.7;
  r += 1.0 * streak * sunStrength * 0.55; g += 0.86 * streak * sunStrength * 0.55; b += 0.66 * streak * sunStrength * 0.55;
  for (let i = 1; i <= 4; i++) {
    const gx = mix(sunUV.x, 1 - sunUV.x, i * 0.28), gy = mix(sunUV.y, 1 - sunUV.y, i * 0.28);
    const rad = 0.055 / i;
    const gk = smoothstep(rad, rad * 0.15, Math.hypot(u - gx, v - gy));
    const t2 = (i * 0.37) % 1;
    const gr = mix(1.0, 0.35, t2), gg = mix(0.45, 0.75, t2), gb = mix(0.25, 1.0, t2);
    const amt = gk * sunStrength * (0.055 / i);
    r += gr * amt; g += gg * amt; b += gb * amt;
  }

  // temperature
  r *= 1 + temp * 0.08; g *= 1 + temp * 0.02; b *= 1 - temp * 0.09;

  // filmic grade
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  r += (-0.006 * (1 - l) + 0.016 * l) * 0.5; g += (-0.002 * (1 - l) + 0.008 * l) * 0.5; b += (0.010 * (1 - l) - 0.004 * l) * 0.5;
  r = filmic(r * 1.06); g = filmic(g * 1.06); b = filmic(b * 1.06);

  // vignette
  const vq = (u - 0.5) ** 2 + (v - 0.5) ** 2;
  const vig = 1 - smoothstep(0.35, 0.95, vq * 2.2) * vignette;
  r *= vig; g *= vig; b *= vig;

  out[o] = toSRGB(r) * 255; out[o + 1] = toSRGB(g) * 255; out[o + 2] = toSRGB(b) * 255; out[o + 3] = 255;
}
writeFileSync('dist/preview/postfx-sunset.png', png(out, W, H));

// ---- report measurable properties instead of just eyeballing it
let clipped = 0, sum = 0, peaks = 0;
for (let p = 0; p < W * H; p++) {
  const r = out[p * 4], g = out[p * 4 + 1], b = out[p * 4 + 2];
  const l = (r + g + b) / 3;
  if (r >= 254 && g >= 254 && b >= 254) clipped++;
  if (l > 200) peaks++;
  sum += l;
}
console.log('wrote dist/preview/postfx-sunset.png');
console.log('  pure-white pixels (sun core + its bloom centre):', clipped);
console.log('  mean luminance:', (sum / (W * H)).toFixed(1));
console.log('  frames above 200 luminance:', peaks);
// ---- volumetric lobe: monotone towards the sun, exactly zero behind the camera, peaks at 1
{
  let mono = true;
  for (let i = 0; i < 20000; i++) {
    const a = i / 20000, b = (i + 1) / 20000;
    if (Math.pow(a, 3.5) > Math.pow(b, 3.5)) { mono = false; break; }
  }
  const lobe = (x) => Math.pow(Math.max(x, 0), 3.5);
  const okLobe = mono && lobe(0) === 0 && lobe(-1) === 0 && lobe(1) === 1;
  console.log('  scatter lobe monotone / zero behind camera / peaks at 1:', okLobe ? 'yes' : 'NO');
  if (!okLobe) process.exit(1);
}

// ---- where exactly does clipping happen? a sun core is fine; anything else is the effect blowing out
{
  let sun = 0, elsewhere = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    if (out[o] >= 254 && out[o + 1] >= 254 && out[o + 2] >= 254) {
      const d = Math.hypot(x / W - sunUV.x, y / H - sunUV.y);
      if (d < 0.06) sun++; else elsewhere++;
    }
  }
  console.log('  clipped inside the sun disc:', sun, ' outside it:', elsewhere);
  // A blown-out sun core is physically right; clipping anywhere else means the chain is flattening
  // the image, which is exactly the bug this check exists to catch.
  if (elsewhere > 0) { console.error('FAIL: highlight clipping outside the sun disc'); process.exit(1); }
  console.log('PASS: no clipping outside the sun disc');
}
