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
  // Step the tones EVENLY IN LUMINANCE, not evenly in the 0..1 parameter.
  //
  // The parameter was split evenly (half the tones below the base, half above) but the two halves
  // have very different luminance spans: a bright material like sand (lum 180) with low=0.44 drops
  // 100 luminance into shadow while high=0.34 only lifts 26 toward white. Spacing the entries evenly
  // in `t` therefore packed the highlight end -- sand's ramp came out 182/190/198/206, four entries
  // inside 24 luminance. Since toneAt snaps, those were four names for one tone, and the whole upper
  // half of every bright ramp had no contrast to offer. That is the measured reason our tiles sat at
  // half the reference's neighbour-delta (dirt 12.8 vs 26.4): the painter was choosing between tones
  // that were nearly the same colour.
  //
  // Walking luminance instead gives every entry real separation, so a snapped tone is a *visible*
  // step -- the discrete, hard-edged structure the reference art actually has.
  const lumOf = (c: RGB) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
  const Ls = lumOf(shadow), Lb = lumOf(base), Lh = lumOf(highlight);
  const out: RGB[] = [];
  // Split the ramp AT the base colour: entries below the base spaced evenly (in luminance)
  // between shadow and base, entries above between base and highlight. Spacing the whole ramp
  // evenly from shadow to highlight put the base colour itself at t~0.74 for a typical
  // LOW/HIGH pair, so every painter's mid-tone -- all written assuming t=0.5 is the material's
  // own colour -- landed well into the shadow end and the world rendered darker and muddier
  // than authored. Half-and-half restores that contract while keeping luminance-even spacing
  // within each half (the property that fixed sand's cramped highlight end).
  const midIdx = (tones - 1) / 2;
  for (let i = 0; i < tones; i++) {
    const target = i <= midIdx
      ? Ls + (Lb - Ls) * (midIdx === 0 ? 1 : i / midIdx)
      : Lb + (Lh - Lb) * ((i - midIdx) / Math.max(1e-6, tones - 1 - midIdx));
    out.push(
      target < Lb
        ? mix(shadow, base, (target - Ls) / Math.max(1e-6, Lb - Ls))
        : mix(base, highlight, (target - Lb) / Math.max(1e-6, Lh - Lb)),
    );
  }
  return out;
}

/** midpoint of a ramp - the tone a material "is" before light hits it */
export function mid(ramp: RGB[]): RGB {
  return ramp[(ramp.length - 1) >> 1];
}

/** pick a ramp entry from a continuous 0..1 tone, so callers can work smoothly */
export function toneAt(ramp: RGB[], t: number): RGB {
  // SNAP to the nearest ramp entry -- do NOT interpolate.
  //
  // This reverses an earlier decision, and the reason is worth recording because it took two passes
  // to get right. An intermediate version interpolated the ramp, on the theory that a 6-tone ramp
  // sampled with Math.round() gives a "6-colour field with hard steps at every edge". The theory was
  // half right: hard steps between tones are exactly what pixel art wants, and the interpolation
  // that removed them is what made the tiles look soft and photographic.
  //
  // Measured against real Minecraft textures at 16x16, the reference art is *discrete*:
  //
  //   MC stone       4 distinct tones, 93% of pixels in the top 3, neighbour delta 9.7
  //   MC dirt        7 distinct tones, 84% in the top 3,          neighbour delta 26.4
  //
  // Ours, with interpolation, carried 25-62 distinct tones at a neighbour delta of 8-13 -- half the
  // contrast of the reference, because every edge was a fraction of a step. Fewer, wider-separated
  // tones with hard edges between them is both closer to the source and *cheaper*: no blend maths.
  //
  // The ramp still needs enough entries that a material reads as a surface rather than a poster, so
  // buildRamp is asked for more tones; it is the *snapping* that makes them discrete.
  const n = ramp.length - 1;
  const x = Math.max(0, Math.min(1, t)) * n;
  return ramp[Math.round(x)];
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
