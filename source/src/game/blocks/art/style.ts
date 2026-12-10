// Shared art-language helpers for the procedural tile painters.
//
// These exist because a hand-drawn pixel grid is a good way to art-direct *one* tile but a terrible
// way to art-direct 133 of them: every map has to be redrawn by hand, and a hand-drawn ramp can only
// afford 4-5 flat tones. The reference packs the player liked are richer than that, and measured
// against them the flat-ramp tiles lost on three counts:
//
//   1. value range - reference ramps span 0.68x..2.05x of their mid tone; ours spanned 0.57x..1.55x
//   2. hue - reference ramps drift +7 degrees warmer from shadow to highlight. Ours were pure
//      value-scaled greys, which reads as plastic
//   3. structure - reference planks have thin dark seams and per-plank tone shifts; ours were one
//      continuous tone field, so a wall of planks read as a single flat slab
//
// So the painters below work in *continuous* tone within deliberate, hard-edged structure. That is
// the real Minecraft rule: hard geometry, soft surface.

export type RGB = [number, number, number];

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/** deterministic 0..1 hash - the painters must produce the same tile on every device and rebuild */
export function hash01(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** smooth 2D value noise, tileable over `period` cells */
export function valueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (a: number, b: number) => hash01(((a % period) + period) % period, ((b % period) + period) % period, seed);
  const a = w(xi, yi), b = w(xi + 1, yi), c = w(xi, yi + 1), d = w(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/**
 * Build a ramp from a base colour the way the reference art does it:
 * low = deep shadow, high = lit highlight, with the hue rotating warm as it brightens.
 *
 * `warm` is in degrees. +8 is the reference's average drift; cool materials (stone, ice) want 2-4.
 */
/** rotate a colour's hue by `deg` without touching its value or saturation */
function rotateHue(c: RGB, deg: number): RGB {
  const rn = c[0] / 255, gn = c[1] / 255, bn = c[2] / 255;
  const mx = Math.max(rn, gn, bn), mn = Math.min(rn, gn, bn), d = mx - mn;
  if (d < 1e-6) return c;
  let h: number;
  if (mx === rn) h = ((gn - bn) / d) % 6;
  else if (mx === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h = (((h * 60 + deg) % 360) + 360) % 360;
  const sat = d / mx, v = mx;
  const cc = v * sat, xx = cc * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - cc;
  let rr = 0, gg = 0, bb = 0;
  if (h < 60) { rr = cc; gg = xx; }
  else if (h < 120) { rr = xx; gg = cc; }
  else if (h < 180) { gg = cc; bb = xx; }
  else if (h < 240) { gg = xx; bb = cc; }
  else if (h < 300) { rr = xx; bb = cc; }
  else { rr = cc; bb = xx; }
  return [clamp255((rr + m) * 255), clamp255((gg + m) * 255), clamp255((bb + m) * 255)];
}

/**
 * Build a ramp around `base`, which sits in the MIDDLE of the ramp.
 *
 * The earlier version scaled the base colour multiplicatively and clamped to 255, which clipped
 * every highlight on a bright material to pure white: sand averaged 0.89 luminance and read as a
 * sheet of paper. Instead the shadow end is the base darkened, the highlight end is the base mixed
 * toward white, and the two are interpolated through the base. Nothing clips, the midpoint is
 * exactly the colour requested, and highlights desaturate the way real pixel-art highlights do.
 *
 * `warm` is the hue rotation in degrees from shadow (-warm/2) to highlight (+warm/2); the reference
 * pack measures about +7 degrees overall, and rotating hue is what stops ramps looking like plastic.
 */
export function buildRamp(base: RGB, tones = 5, low = 0.44, high = 0.34, warm = 8): RGB[] {
  const shadow = shade(rotateHue(base, -warm / 2), low);
  const highlight = mix(rotateHue(base, warm / 2), [255, 255, 255], high);
  const out: RGB[] = [];
  for (let i = 0; i < tones; i++) {
    const t = tones === 1 ? 0.5 : i / (tones - 1);
    out.push(t < 0.5 ? mix(shadow, base, t * 2) : mix(base, highlight, (t - 0.5) * 2));
  }
  return out;
}

/** midpoint of a ramp - the tone a material "is" before light hits it */
export function mid(ramp: RGB[]): RGB {
  return ramp[(ramp.length - 1) >> 1];
}

/** pick a ramp entry from a continuous 0..1 tone, so callers can work smoothly */
export function toneAt(ramp: RGB[], t: number): RGB {
  // INTERPOLATE the ramp, do not snap to its stops.
  //
  // This was the single biggest reason the tiles looked wrong. A 6-tone ramp sampled with
  // Math.round() gives a 6-colour texture, and a 6-colour field has hard steps at every edge - that
  // is the "shattered glass" look. Measured against real Minecraft stone (53 distinct tones,
  // neighbour delta 0.015) our stone had 6 tones and the same average neighbour delta, so the
  // texture read as a handful of flat plates instead of a surface.
  //
  // Interpolating costs nothing, keeps the authored colour language, and restores the hundreds of
  // near-neighbour values that make a surface look like a material.
  const n = ramp.length - 1;
  const x = Math.max(0, Math.min(1, t)) * n;
  const i = Math.floor(x), f = x - i;
  if (i >= n) return ramp[n];
  const a = ramp[i], b = ramp[i + 1];
  return [clamp255(a[0] + (b[0] - a[0]) * f), clamp255(a[1] + (b[1] - a[1]) * f), clamp255(a[2] + (b[2] - a[2]) * f)];
}

/** multiply a colour by a factor (used for AO, seams and shadow bands) */
export function shade(c: RGB, f: number): RGB {
  return [clamp255(c[0] * f), clamp255(c[1] * f), clamp255(c[2] * f)];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [clamp255(a[0] + (b[0] - a[0]) * t), clamp255(a[1] + (b[1] - a[1]) * t), clamp255(a[2] + (b[2] - a[2]) * t)];
}

/** luminance 0..1, for keeping ramps honest */
export function lumOf(c: RGB): number {
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
}
