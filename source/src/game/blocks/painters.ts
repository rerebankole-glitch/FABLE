// Procedural TILE_PX-by-TILE_PX block painters.
//
// Every painter here follows the same contract: hard-edged *structure*, soft *surface*.
// Structure (plank seams, stone cells, brick courses, log rings) is placed deliberately and never
// moves. Surface (grain, mottle, wear) is continuous tone inside that structure. That split is what
// separates art from noise - the noise-versus-structure finding from the earlier pass still holds,
// but the answer was not "flatten everything to 5 tones", it was "keep the structure hard and let
// the surface be continuous".
//
// All painters are deterministic: same seed, same tile, every build.

import { buildRamp, hash01, valueNoise, shade, toneAt, type RGB } from './art/style';
import { TILE_PX } from './Tiles';

export type Tile = Uint8Array | Uint8ClampedArray; // RGBA, TILE_PX*TILE_PX*4

// Every painter is written in normalised terms against N, so the whole art system moves to a
// higher tile resolution by changing TILE_PX alone. 32 gives 4x the pixels the hand-drawn 16px
// maps had, which is what the reference pack's smooth ring/plank shapes actually need.
const N = TILE_PX;
/** resolution scale: all the pixel radii below were tuned at 16px, so they scale with the tile */
const K = N / 16;
export const TINT = 128;

export interface PainterCtx {
  /** RGBA buffer, already zeroed */
  buf: Uint8Array | Uint8ClampedArray;
  /** set one pixel; out-of-bounds and transparent writes are ignored */
  set(x: number, y: number, c: RGB, alpha?: number): void;
  /** clear one pixel to fully transparent (the explicit way to carve a hole) */
  clear(x: number, y: number): void;
  get(x: number, y: number): RGB | null;
  /** read a tone in 0..1, out of bounds wraps */
  tone(x: number, y: number): number;
  /** seed-varying randomness, deterministic */
  rnd(x: number, y: number, salt?: number): number;
}

/** multi-octave tileable value noise: gives the soft blotchy structure real block art has,
 *  instead of the per-pixel static that reads as dirt/corruption */
function fbm(x: number, y: number, period: number, seed: number, octaves = 3): number {
  // Texel-snap the sample point: every noise field is sampled once per vanilla texel (K px), so
  // surfaces keep Minecraft's crisp mosaic instead of soft 64px blobs.
  x = (Math.floor(x / K) + 0.5) * K; y = (Math.floor(y / K) + 0.5) * K;
  let v = 0, amp = 0.5, per = period, tot = 0;
  for (let o = 0; o < octaves; o++) {
    v += valueNoise((x / N) * per, (y / N) * per, per, seed + o * 131) * amp;
    tot += amp; amp *= 0.5; per *= 2;
  }
  return v / tot;
}

/** nearest-lattice cell noise: flat mosaic cells with hard edges, the pixel-art counterpart of
 *  valueNoise's smoothstep field. Same signature and tiling, so a painter can swap one for the
 *  other term by term. */
function cellNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.round(x), yi = Math.round(y);
  const w = (a: number, b: number) => hash01(((a % period) + period) % period, ((b % period) + period) % period, seed);
  return w(xi, yi);
}

function makeCtx(buf: Uint8Array | Uint8ClampedArray, seed: number): PainterCtx {
  const ctx: PainterCtx = {
    buf,
    set(x, y, c, alpha = 255) {
      if (x < 0 || y < 0 || x >= N || y >= N) return;
      if (alpha <= 0) return;
      const i = (y * N + x) * 4;
      buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = alpha;
    },
    clear(x, y) {
      if (x < 0 || y < 0 || x >= N || y >= N) return;
      const i = (y * N + x) * 4;
      buf[i] = 0; buf[i + 1] = 0; buf[i + 2] = 0; buf[i + 3] = 0;
    },
    get(x, y) {
      x = ((x % N) + N) % N; y = ((y % N) + N) % N;
      const i = (y * N + x) * 4;
      return buf[i + 3] ? [buf[i], buf[i + 1], buf[i + 2]] : null;
    },
    tone(x, y) {
      const c = ctx.get(x, y);
      return c ? (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 : 0;
    },
    rnd: (x, y, salt = 0) => hash01(x, y, seed * 31 + salt),
  };
  return ctx;
}

// ============================================================================ surfaces

/** flat mottled surface: the base for anything that is "a material" rather than "a shape" */
function mottle(c: PainterCtx, ramp: RGB[], opts: {
  seed?: number; scale?: number; grain?: number; grainP?: number; lumps?: number;
  tinted?: boolean; alpha?: number;
} = {}): void {
  const { seed = 1, scale = 2.6, grain = 0.11, grainP = 0.55, lumps = 3, tinted = false, alpha } = opts;
  const sc = scale * K, gsc = 1.15 * K, rad = 2.2 * K;
  const a = alpha ?? (tinted ? TINT : 255);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const tx = Math.floor(x / K), ty = Math.floor(y / K);
      const sx = tx * K + K / 2, sy = ty * K + K / 2;
      // low-frequency lumps give the material a sense of body (sampled per texel)
      const lo = valueNoise(sx / sc, sy / sc, Math.max(1, Math.round(N / sc)), seed);
      // high-frequency grain breaks up banding without becoming per-pixel static
      const hi = cellNoise(sx / gsc, sy / gsc, N, seed + 7);
      let t = 0.30 + lo * 0.62 + (hi - 0.5) * grain;
      if (c.rnd(tx, ty, 3) < grainP) t += (c.rnd(tx, ty, 4) - 0.5) * grain * 1.7;
      // top-left light
      t += (1 - (sx + sy) / (2 * (N - 1))) * 0.10;
      if (lumps > 0) {
        for (let i = 0; i < lumps; i++) {
          const cx = c.rnd(i, 0, 11) * N, cy = c.rnd(0, i, 12) * N;
          const dx = Math.min(Math.abs(sx - cx), N - Math.abs(sx - cx));
          const dy = Math.min(Math.abs(sy - cy), N - Math.abs(sy - cy));
          const d = Math.hypot(dx, dy);
          if (d < rad) t += (1 - d / rad) * 0.18;
        }
      }
      c.set(x, y, toneAt(ramp, t), a);
    }
  }
}

/** pebbled / grainy material: gravel, clay, coarse dirt */
function grained(c: PainterCtx, ramp: RGB[], opts: { seed?: number; cell?: number; contrast?: number } = {}): void {
  const { seed = 5, cell: cell0 = 2, contrast = 1 } = opts;
  const cell = Math.max(1, Math.round(cell0 * K));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      const h = c.rnd(cx, cy, seed);
      let t = 0.28 + h * 0.55;
      // each grain gets a lit top edge and a dark bottom edge, which is what makes a surface look
      // crushed rather than sprayed
      if ((cy > 0 && c.rnd(cx, cy - 1, seed) < h) || y === Math.floor(y / cell) * cell) t += 0.14 * contrast;
      if ((cy < N / cell - 1 && c.rnd(cx, cy + 1, seed) < h) || y === Math.floor(y / cell) * cell + cell - 1) t -= 0.12 * contrast;
      t += (c.rnd(Math.floor(x / K), Math.floor(y / K), seed + 3) - 0.5) * 0.10;
      c.set(x, y, toneAt(ramp, t));
    }
  }
}

/**
 * Stone.
 *
 * This was rebuilt against a reference crop of real Minecraft stone, measured:
 *     mean 0.40, std 0.103, 53 distinct tones, neighbour delta 0.015
 * Our version measured 6 tones with a hard black crack network - it looked like shattered glass
 * because every edge was a full-value step, and the cells were outlined in near-black.
 *
 * Real Minecraft stone is a *soft* field: a couple of broad tonal drifts, a few stones that are
 * barely lighter than their neighbours, and at most a couple of hairline marks that are only a
 * shade darker than the rock itself. Almost nothing is outlined.
 */
function stony(c: PainterCtx, ramp: RGB[], opts: { seed?: number; cells?: number; crevice?: number; style?: 'soft' | 'scatter'; grain?: number; cellTone?: number; warp?: number } = {}): void {
  const { seed = 2, cells = 5, crevice = 1, style = STONE_STYLE, grain = 0.55, cellTone = 0.24, warp = 0 } = opts;
  if (style === 'scatter') {
    // per-pixel stone, as in the reference pack. No joints, no cells: the palette variation alone
    // carries it, and a couple of slightly darker pixels suggest depth without drawing cracks.
    // Stone is the SMOOTH end of the reference art: 4 distinct tones and a neighbour delta of 9.7,
    // a deliberately quiet surface. It gets a low grain so it stays flat; soil and leaves, which
    // measure 26-27, get the full speckle.
    scatter(c, ramp, { seed, period: 4, spread: 1, grain });
    return;
  }
  const ncells = Math.max(3, Math.round(cells * Math.sqrt(K)));
  const ncrev = Math.max(1.2, crevice * K * 0.9);

  // Cell centres, each with a small tone offset. The offsets are deliberately TINY (about one
  // ramp step): stones differ, they do not shout.
  const pts: { x: number; y: number; t: number }[] = [];
  for (let i = 0; i < ncells; i++) {
    pts.push({
      x: c.rnd(i, 0, seed) * N,
      y: c.rnd(0, i, seed) * N,
      t: (c.rnd(i, i, seed + 1) - 0.5) * cellTone,
    });
  }

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // broad drifts first - this is what stops the face reading as one flat colour
      let t = 0.62
        + (fbm(x, y, 2, seed + 40, 3) - 0.5) * 0.85
        + (fbm(x, y, 5, seed + 50, 2) - 0.5) * 0.38;

      // find the nearest and second-nearest cell, wrap-aware; the sample point is noise-warped
      // so cell borders wobble organically instead of printing straight voronoi edges
      const wxp = x + (valueNoise(x / (4 * K), y / (4 * K), Math.max(1, Math.round(N / (4 * K))), seed + 31) - 0.5) * warp * K;
      const wyp = y + (valueNoise(x / (4 * K) + 7, y / (4 * K), Math.max(1, Math.round(N / (4 * K))), seed + 32) - 0.5) * warp * K;
      let bd = 1e9, sd = 1e9, own = 0;
      for (let i = 0; i < pts.length; i++) {
        const dx = Math.abs(wxp - pts[i].x); const ddx = Math.min(dx, N - dx);
        const dy = Math.abs(wyp - pts[i].y); const ddy = Math.min(dy, N - dy);
        const d = Math.hypot(ddx, ddy);
        if (d < bd) { sd = bd; bd = d; own = i; } else if (d < sd) sd = d;
      }
      t += pts[own].t;
      const edge = sd - bd;
      t += 0.05 * Math.min(1, bd / (4 * K)); // domed stone centre catches light

      // Hairline joints. The darker line is only ~18% of the ramp, and it is one pixel of a wider
      // soft gradient rather than a black outline, which is the whole difference.
      if (edge < ncrev) { const f = 1 - edge / ncrev; t -= 0.34 * f * f; }
      // the pixel just inside a joint catches a little light, as on a rounded stone
      else if (edge < ncrev + 1.4 * K) t += 0.045;

      // top-left light, gentler than before
      t += (1 - (x + y) / (2 * (N - 1))) * 0.06;
      c.set(x, y, toneAt(ramp, t));
    }
  }
}

/**
 * Quiet rock field: broad tonal drifts plus feathered darker/lighter mineral blotches, no cell
 * borders. This is what plain stone/deepslate/bedrock actually are in vanilla -- a soft field
 * with a few large patches well below/above the field tone. (The voronoi `stony` path draws
 * hard-edged cells that read as shattered glass on a flat face; it stays for cobblestone, where
 * stones are the point.)
 */
function rockField(c: PainterCtx, ramp: RGB[], opts: { seed?: number; spread?: number } = {}): void {
  const { seed = 2, spread = 0.55 } = opts;
  const perB = Math.max(1, Math.round(N / (6 * K)));
  const perL = Math.max(1, Math.round(N / (4 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const txp = Math.floor(x / K), typ = Math.floor(y / K);
    let t = 0.56
      + (fbm(x, y, 2, seed + 40, 3) - 0.5) * 0.55 * spread
      + (fbm(x, y, 6, seed + 50, 2) - 0.5) * 0.5 * spread;
    const b = valueNoise(txp / 6, typ / 6, perB, seed + 60);
    if (b > 0.70) t -= (b - 0.70) * 0.65 * spread;
    const l = valueNoise(txp / 4 + 9, typ / 4, perL, seed + 70);
    if (l > 0.74) t += (l - 0.74) * 0.45 * spread;
    t += (c.rnd(txp, typ, seed + 5) - 0.5) * 0.10;
    c.set(x, y, toneAt(ramp, t));
  }
}
/**
 * Gravel: small crushed-stone pebbles in mixed greys/browns/tans (measured from gravel.png:
 * mean #847f7f, std 0.067, 8 tones). The previous `grained()` cell shading drew lit/dark cell
 * edges that read as little bricks -- gravel has no such structure, just pebbles packed tight.
 */
function gravelPaint(c: PainterCtx, opts: { seed?: number } = {}): void {
  const { seed = 38 } = opts;
  const palette: RGB[] = [base(0x6e6a66), base(0x7d7a76), base(0x8a8580), base(0x9a9590), base(0xb0aca6), base(0x5d5a57)];
  const cell = 2.3 * K;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    const qx = Math.floor(x / K) * K + K / 2, qy = Math.floor(y / K) * K + K / 2;
    let best = 1e9, bid = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cxr = gx + i, cyr = gy + j;
      const pxp = (cxr + 0.5 + (hash01(cxr, cyr, seed + 1) - 0.5) * 0.8) * cell;
      const pyp = (cyr + 0.5 + (hash01(cxr, cyr, seed + 2) - 0.5) * 0.8) * cell;
      const d = (qx - pxp) * (qx - pxp) + (qy - pyp) * (qy - pyp);
      if (d < best) { best = d; bid = hash01(cxr, cyr, seed + 3); }
    }
    const pi = Math.min(palette.length - 1, Math.floor(bid * palette.length));
    const dnorm = Math.min(1, Math.sqrt(best) / cell);
    const dome = 1.06 - dnorm * 0.16 + (c.rnd(Math.floor(x / K), Math.floor(y / K), seed + 7) - 0.5) * 0.07;
    c.set(x, y, shade(palette[pi]!, dome));
  }
}
/**
 * Bedrock: harsh posterized blotches (measured from bedrock.png: mean #555, std 0.149 -- nearly
 * twice any other stone). Smooth fbm made it read as fog; the vanilla tile is a handful of flat
 * near-black and mid-grey masses with hard borders.
 */
function bedrockPaint(c: PainterCtx, opts: { seed?: number } = {}): void {
  const { seed = 17 } = opts;
  // Vanilla bedrock (measured): 5 flat greys -- #202020 7%, #303030 34%, #585858 23%, #606060 16%,
  // #989898 19% -- in 2-4 texel posterized masses, sampled per texel like every other surface.
  const tones: RGB[] = [base(0x212121), base(0x303030), base(0x595959), base(0x616161), base(0x9a9a9a)];
  const thr = [0.07, 0.34, 0.56, 0.74];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const txp = Math.floor(x / K), typ = Math.floor(y / K);
    const n = cellNoise(txp / 1.25, typ / 1.25, 9, seed + 21) * 0.72 + valueNoise(txp / 2.6, typ / 2.6, 6, seed + 22) * 0.28 + (hash01(txp, typ, seed + 23) - 0.5) * 0.16;
    const idx = n < thr[0] ? 0 : n < thr[1] ? 1 : n < thr[2] ? 2 : n < thr[3] ? 3 : 4;
    c.set(x, y, tones[idx]!);
  }
}
/**
 * Cobblestone: rounded stones packed on a jittered lattice with real mortar gaps between them.
 * Each stone is a superellipse whose exponent and centre jitter per stone, so gap widths vary
 * the way hand-laid cobbles do; shading is a soft dome (lit centre, shaded rim) over mortar
 * shadow. (The voronoi `stony` path drew straight polygon borders that read as cracked tiles
 * at any resolution; it is no longer used for cobble.)
 */
function cobblePaint(c: PainterCtx, opts: { seed?: number; mossy?: boolean } = {}): void {
  const { seed = 21, mossy = false } = opts;
  const grid = 4;
  const cell = N / grid;
  const perW = Math.max(1, Math.round(N / (5 * K)));
  const perG = Math.max(1, Math.round(N / (1.6 * K)));
  const perM = Math.max(1, Math.round(N / (3 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const txpw = Math.floor(x / K), typw = Math.floor(y / K);
    const wx = x + (valueNoise(txpw / 5, typw / 5, perW, seed + 31) - 0.5) * 0.8 * K;
    const wy = y + (valueNoise(txpw / 5 + 7, typw / 5, perW, seed + 32) - 0.5) * 0.8 * K;
    const gx = Math.floor(wx / cell), gy = Math.floor(wy / cell);
    const id = (((gx % grid) + grid) % grid) + (((gy % grid) + grid) % grid) * grid;
    const u = (wx - gx * cell) / cell - 0.5 + (c.rnd(id, 0, seed) - 0.5) * 0.22;
    const v = (wy - gy * cell) / cell - 0.5 + (c.rnd(0, id, seed) - 0.5) * 0.22;
    const ex = 2.1 + c.rnd(id, 1, seed) * 1.1;
    const sc = 0.82 + c.rnd(id, 3, seed) * 0.38; // per-stone size variance widens/narrows the mortar
    const q = Math.pow(Math.abs(u) * 2 / sc, ex) + Math.pow(Math.abs(v) * 2 / sc, ex);
    const grainN = valueNoise(txpw / 1.6, typw / 1.6, perG, seed + 40);
    if (q < 1) {
      const stoneTone = 0.34 + c.rnd(id, 2, seed) * 0.52;
      const t = stoneTone + (1 - q) * 0.12 + (grainN - 0.5) * 0.16 + (u < 0 && v < 0 ? 0.03 : 0);
      c.set(x, y, toneAt(RAMPS.cobble, t));
    } else {
      if (mossy && q < 1.7 && valueNoise(txpw / 3, typw / 3, perM, seed + 44) > 0.30 && c.rnd(txpw, typw, 5) > 0.18) {
        c.set(x, y, toneAt(RAMPS.mossy, 0.34 + c.rnd(x, y, 6) * 0.5));
        continue;
      }
      c.set(x, y, toneAt(RAMPS.cobble, (q < 1.3 ? 0.16 : 0.07) + grainN * 0.08));
    }
  }
  if (!mossy) {
    // sparse moss specks deep in the mortar of plain cobble
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(c.rnd(i, 0, 31) * N), y = Math.floor(c.rnd(0, i, 32) * N);
      if (c.tone(x, y) < 0.22) c.set(x, y, toneAt(RAMPS.mossy, 0.55 + c.rnd(x, y, 3) * 0.3));
    }
  }
}


/**
 * The other half of the reference language: *per-pixel* tone scatter.
 *
 * The first reference pack is per-pixel (dirt, stone and cobble are all random pixels from a small
 * palette, no clustering at all), while stock Minecraft is blobby. Both exist, so the painter
 * supports both and `STONE_STYLE` picks. Per-pixel still needs a plausible palette: the pixels are
 * drawn from a distribution that clusters around a couple of tones, not uniformly across the ramp.
 */
function scatter(c: PainterCtx, ramp: RGB[], opts: { seed?: number; period?: number; spread?: number; bias?: number; cell?: number; tinted?: boolean; grain?: number } = {}): void {
  // period 4 over a 32px tile repeats the drift every 8 pixels, which at close range reads as a
  // grid of 8px squares rather than as rock. 7 puts the drift period near 4-5px, the scale a
  // 32px Minecraft-style tile actually wants.
  const { seed = 2, period = 7, spread = 1, bias = 0, cell = 1, tinted = false, grain = 1.15 } = opts;
  const alpha = tinted ? TINT : 255;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Sample the noise on a coarse lattice so runs of neighbouring pixels share a tone. The
      // reference art is made of small FLAT colour blocks; drawing every pixel independently gave
      // a fine dithered mist that reads as noise rather than as a material.
      const cellPx = Math.max(1, Math.round((cell * K) / 2)); // authored at 32px: cell 2 == 1 texel
      const qx = Math.floor(x / cellPx) * cellPx, qy = Math.floor(y / cellPx) * cellPx;
      // Weighted pick around the middle of the ramp. Sampling the ramp uniformly (what this did
      // first) put as many pixels at the extremes as in the middle, so the tile read as high-contrast
      // static. Measured against the reference dirt the target is an IQR of about 0.09 luminance,
      // and a triangular distribution centred on the midtone lands there.
      // Broad drift carries the material. Real Minecraft stone's neighbouring pixels differ by
      // about 4/255 in luminance -- the surface is SMOOTH, with tone changing across the face, not
      // pixel-to-pixel. The old weights were the wrong way round (drift 0.34, per-pixel jitter
      // 0.66), which is what drew a light/dark checkerboard instead of rock. The per-pixel term is
      // kept, but only as the last few percent of grain that stops a flat area looking plastic.
      // Both scales matter, and the balance is what decides whether a material reads as rock or as
      // fog. Real Minecraft stone has broad tonal drifts AND fine grain; pushing the weight almost
      // entirely onto the low-frequency term (which an intermediate version of this did, 0.9/0.10)
      // turned every material into soft blobs -- the opposite of the crisp, flat look Jappa
      // describes. These weights keep the broad drift as the larger share without losing the grain
      // that makes a wall read as stone up close.
      //
      // REBALANCED AGAIN, and this time on measurement rather than on how it looked to me.
      // Local contrast -- the mean luminance step between neighbouring pixels -- is what makes a
      // tile read as a material, and it is set almost entirely by the per-pixel term: `drift` is
      // low-frequency, so neighbouring pixels share most of it and it contributes nothing to the
      // neighbour delta. The old weights (drift 0.52, tri 0.40) therefore spent the tile's contrast
      // budget on something the eye cannot see at pixel scale. Measured on dirt: the tri term could
      // move at most 11.7 luminance across its full range, against a reference neighbour delta of
      // 26.4. The speckle was structurally unable to reach the target, no matter how the ramp was
      // built.
      //
      // Drift now carries the broad tonal drift at roughly a third of the amplitude, and the
      // per-pixel term carries the texture. This is the balance the reference art actually has:
      // Minecraft tiles are near-flat fields of a few discrete tones broken up by strong speckle.
      //
      // `grain` scales that per-pixel speckle per material, because the reference art does NOT use
      // one recipe for everything. Measured neighbour-delta on real tiles: stone 9.7 (a smooth,
      // almost flat rock), dirt 26.4, grass_side 27.0 (heavily broken surfaces). A single global
      // grain is wrong for one of those two families whichever value it takes -- pushing grain up to
      // fix dirt took stone from 9.3 to 22.1, more than doubling a measurement that had already
      // matched the reference to within 4%.
      const drift = (valueNoise((qx / N) * period, (qy / N) * period, period, seed + 17) - 0.5) * 0.26;
      const tri = (hash01(qx, qy, seed + 29) + hash01(qx, qy, seed + 41)) * 0.5 - 0.5;
      let t = MID + drift * spread + tri * grain * spread + bias;
      // Quantise to a handful of steps. The reference art is per-pixel but every pixel is a *flat*
      // colour, so a wall of it has crisp edges; leaving the tone continuous made ours look like a
      // photographed texture rather than pixel art.
      t = Math.round(Math.max(0, Math.min(1, t)) * STEPS) / STEPS;
      c.set(x, y, toneAt(ramp, t), alpha);
    }
  }
}

/** planks: the thing the old tiles got wrong - per-plank tone, thin dark seam, real grain */
function planky(c: PainterCtx, ramp: RGB[], opts: { seed?: number; rows?: number; tinted?: boolean } = {}): void {
  const { seed = 3, rows = 4, tinted = false } = opts;
  const a = tinted ? TINT : 255;
  const rowH = N / rows;
  // each plank gets its own base tone and its own grain phase; seams stagger so the tile does not
  // read as a grid
  const plankTone: number[] = [], plankSeed: number[] = [], seam: number[] = [];
  for (let r = 0; r < rows; r++) {
    plankTone.push(0.46 + c.rnd(r, 0, seed) * 0.34);
    plankSeed.push(Math.floor(c.rnd(0, r, seed + 1) * 1000));
    seam.push(Math.floor(c.rnd(r, 7, seed + 2) * N));
  }
  for (let y = 0; y < N; y++) {
    const r = Math.floor(y / rowH), ly = y % rowH;
    for (let x = 0; x < N; x++) {
      let t = plankTone[r];
      const txp = Math.floor(x / K), typ = Math.floor(y / K);
      // long grain: stretched noise along the plank direction, sampled per texel
      const grain = cellNoise(txp / 0.62, typ / 5.5, N, plankSeed[r]);
      t += (grain - 0.5) * 0.26;
      // The fine term was 0.07, which is less than one ramp step at 32px and so contributed nothing
      // to the neighbour delta -- planks measured 11.7 against a reference 13.2 while the *coarse*
      // grain was already the right shape. Only the pixel-scale term is lifted; the stretched grain
      // term above is deliberately left alone because wood grain should stay smooth ALONG the plank
      // and only break up ACROSS it.
      t += (c.rnd(txp, typ, plankSeed[r]) - 0.5) * 0.10;
      // seam = bottom texel row of the plank, bright lip = texel above it (vanilla rows are
      // 4 texels: lit top, two grain rows, dark seam)
      if (ly >= rowH - K) t -= 0.44;
      else if (ly >= rowH - 2 * K) t += 0.10;
      // top edge of the plank catches light
      if (ly < K) t += 0.13;
      // vertical butt joint, one texel wide, staggered per plank
      const dx = Math.abs(txp * K - seam[r]) % N;
      if (dx < K) t -= 0.40;
      else if (dx < 2 * K) t += 0.07;
      c.set(x, y, toneAt(ramp, t), a);
    }
  }
}

/** log bark: irregular vertical bands 2-3 texels wide, wandering edges, broken grooves, knots.
 *  (Birch passes `plain` and keeps the per-column field -- its bark is pale with horizontal
 *  lenticels, stamped by the birch entry, not vertical striations.) */
function barky(c: PainterCtx, ramp: RGB[], opts: { seed?: number; tinted?: boolean; plain?: boolean } = {}): void {
  const { seed = 4, tinted = false, plain = false } = opts;
  const a = tinted ? TINT : 255;
  if (plain) {
    const col: number[] = [];
    for (let x = 0; x < N; x++) col.push(0.52 + c.rnd(x, 0, seed) * 0.36);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let t = col[x];
        t += (valueNoise(x / (1.7 * K), y / (4.2 * K), N, seed + 3) - 0.5) * 0.28;
        if (c.rnd(x, 0, seed + 5) > (N > 16 ? 0.80 : 0.76)) t -= 0.44;
        else if (c.rnd(x - 1, 0, seed + 5) > 0.80) t += 0.10;
        t += (c.rnd(x, y, seed + 8) - 0.5) * 0.10;
        c.set(x, y, toneAt(ramp, t), a);
      }
    }
    return;
  }
  // Vanilla oak bark (measured from oak_log.png): dark, mean #6d5533. The old painter gave every
  // 1px column its own tone, which printed as even pinstripes -- the mean colour matched vanilla
  // but the structure did not: real bark is bands of uneven width whose edges wander and break.
  const perW = Math.max(1, Math.round(N / (2 * K)));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const txp = Math.floor(x / K), typ = Math.floor(y / K);
      const u = txp + (valueNoise(txp / 2, typ / 5, perW, seed + 3) - 0.5) * 1.1;
      const band = Math.floor(u / 2.5);
      let t = 0.29 + hash01(band, 0, seed + 5) * 0.40;
      const frac = u / 2.5 - band;
      if (frac < 0.16) t -= 0.34 * (1 - frac / 0.16) + 0.06;
      else if (frac < 0.30) t += 0.07;
      if (frac < 0.22 && hash01(band, Math.floor(typ / 3), seed + 9) > 0.72) t -= 0.22;
      t += (valueNoise(txp / 1.2, typ / 3, N, seed + 11) - 0.5) * 0.18;
      t += (c.rnd(txp, typ, seed + 8) - 0.5) * 0.08;
      c.set(x, y, toneAt(ramp, t), a);
    }
  }
  for (let i = 0; i < 3; i++) {
    const kx = (1.5 + c.rnd(i, 0, seed + 13) * 13) * K, ky = (2 + c.rnd(0, i, seed + 14) * 12) * K;
    const kr = (0.7 + c.rnd(i, 3, seed + 15) * 0.7) * K;
    for (let y = Math.floor(ky - kr * 1.6); y <= Math.ceil(ky + kr * 1.6); y++) {
      for (let x = Math.floor(kx - kr); x <= Math.ceil(kx + kr); x++) {
        const dx = (x - kx) / kr, dy = (y - ky) / (kr * 1.6);
        const d2 = dx * dx + dy * dy;
        if (d2 > 1) continue;
        const wx = ((x % N) + N) % N, wy = ((y % N) + N) % N;
        const cur = c.tone(wx, wy);
        c.set(wx, wy, toneAt(ramp, Math.max(0.02, cur - 0.30 * (1 - d2) + (dy > 0.55 ? 0.10 : 0))), a);
      }
    }
  }
}

/** log end: concentric rings, off-centre, with a dark heartwood core */
function rings(c: PainterCtx, ramp: RGB[], opts: { seed?: number; amp?: number; edge?: number; lo?: number } = {}): void {
  const { seed = 6 } = opts;
  const cx = (7 + c.rnd(1, 1, seed) * 2) * K, cy = (7 + c.rnd(2, 2, seed) * 2) * K;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const txp = Math.floor(x / K), typ = Math.floor(y / K);
      const dx = txp * K + K / 2 - cx, dy = typ * K + K / 2 - cy;
      // Vanilla log rings are SQUARE (Chebyshev distance), not circular: blend 75% square.
      const d0 = Math.max(Math.abs(dx), Math.abs(dy)) * 0.75 + Math.hypot(dx, dy) * 0.25;
      // wobble the radius with a smooth field so the rings wander like growth rings instead of
      // printing a perfect bullseye (sampled per texel)
      const d = d0 + (valueNoise(txp / 3, typ / 3, Math.max(1, Math.round(N / (3 * K))), seed + 7) - 0.5) * 1.1 * K;
      const band = Math.floor(Math.max(0, d) / (1.05 * K));
      let t = (opts.lo ?? 0.36) + (band % 2 === 0 ? 1 : 0.25) * (opts.amp ?? 0.42);
      if (d < 1.1 * K) t -= 0.10;                       // heartwood
      t += (c.rnd(txp, typ, seed + 2) - 0.5) * 0.08;
      // bark ring around the outside
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 6.6 * K) t -= opts.edge ?? 0.30;
      c.set(x, y, toneAt(ramp, t));
    }
  }
}

/** leaves: a lattice of distinct clumps with shadow gaps, not a mass.
 *  The trick that made this read was not tone range but *borders*: every clump gets a dark 1px
 *  edge on its bottom-right and a lit 1px edge on its top-left, so the eye separates them even
 *  when the whole tile is nearly one value. */
function leafy(c: PainterCtx, ramp: RGB[], opts: { seed?: number; tinted?: boolean; cut?: number; holes?: number; base?: number; spread?: number } = {}): void {
  const { seed = 7, tinted = true, cut = 0.16, holes = 6, base: baseT = 0.40, spread = 0.50 } = opts;
  const a = tinted ? TINT : 255;
  // The clump grid MUST divide the tile exactly. Rounding a pitch instead of dividing gave a
  // fractional cell count, so the index lookup returned undefined for most of the tile and the
  // leaves came out as three clumps in one corner.
  const cells = Math.max(8, Math.round(N / 4));
  const CL = N / cells;
  const on: boolean[] = [];
  for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    on.push(c.rnd(cx, cy, seed) > cut);
  }
  const isOn = (cx: number, cy: number) => on[(((cy % cells) + cells) % cells) * cells + (((cx % cells) + cells) % cells)];

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // One clump per vanilla texel (CL == K at TILE_PX=64); the lookup is warped a texel or so
      // so clump borders wander instead of printing a regular lattice.
      const txp = Math.floor(x / K), typ = Math.floor(y / K);
      const cx = (((txp + Math.round((valueNoise(txp / 3, typ / 3, 6, seed + 9) - 0.5) * 0.8 * (CL / K))) % cells) + cells) % cells;
      const cy = (((typ + Math.round((valueNoise(txp / 3 + 7, typ / 3, 6, seed + 10) - 0.5) * 0.8 * (CL / K))) % cells) + cells) % cells;
      let t = baseT + c.rnd(cx, cy, seed + 1) * spread;
      if (isOn(cx, cy)) {
        if (!isOn(cx - 1, cy) || !isOn(cx, cy - 1)) t += 0.13; // lit edge against a gap
        if (!isOn(cx + 1, cy) || !isOn(cx, cy + 1)) t -= 0.20; // shadowed edge against a gap
      } else {
        // Gaps are shadowed canopy, not sky; the real cut-outs are carved below by leafGaps.
        t -= 0.15;
      }
      t += (c.rnd(txp, typ, seed + 2) - 0.5) * 0.12;
      c.set(x, y, toneAt(ramp, t), a);
    }
  }
  leafGaps(c, seed + 3, holes);
}

/**
 * Carve a handful of small, isolated holes in a canopy.
 *
 * Each hole lives in its own cell of a 6x6 grid, so two holes can never touch and grow into one
 * big window. Sizes are 1-3 px at 32px (the reference canopies are dense with only pinprick sky),
 * and the count is fixed by the species rather than left to a coin flip.
 */
function leafGaps(c: PainterCtx, seed: number, count: number): void {
  const cells = 6;
  const size = Math.floor(N / cells);
  const n = Math.min(count, cells * cells);
  for (let i = 0; i < n; i++) {
    const cx = i % cells, cy = Math.floor(i / cells);
    const x = cx * size + 1 + Math.floor(c.rnd(i, 1, seed) * (size - 2));
    const y = cy * size + 1 + Math.floor(c.rnd(1, i, seed) * (size - 2));
    c.clear(x, y);
    // Bigger cells (32px tiles) get 2-3px holes; at 16px a cell is 2px, so extending would
    // bridge into the neighbouring cell's hole and merge the canopy gaps into one big window.
    if (size >= 4 && c.rnd(i, i, seed) > 0.45) c.clear(x + 1, y);
    if (size >= 4 && c.rnd(i, i, seed + 9) > 0.55) c.clear(x, y + 1);
  }
}

/** brick / stone-brick courses: mortar lines, per-brick tone, running bond */
function courses(c: PainterCtx, ramp: RGB[], opts: { seed?: number; bh?: number; bw?: number; mortar?: number; mortarCol?: RGB } = {}): void {
  const { seed = 8, bh: bh0 = 4, bw: bw0 = 8, mortar = 0.40 } = opts;
  const bh = Math.round(bh0 * K), bw = Math.round(bw0 * K);
  for (let y = 0; y < N; y++) {
    const row = Math.floor(y / bh), ly = y % bh;
    const off = (row % 2) * (bw / 2);
    for (let x = 0; x < N; x++) {
      const bx = Math.floor(((x + off) % N) / bw);
      const txp = Math.floor(x / K), typ = Math.floor(y / K);
      const isMortar = ly >= bh - K || ((x + off) % bw) >= bw - K;
      if (isMortar && opts.mortarCol) { c.set(x, y, opts.mortarCol); continue; }
      let t = 0.46 + c.rnd(bx, row, seed) * 0.30;
      t += (valueNoise(txp / 1.9, typ / 1.9, N, seed + 3) - 0.5) * 0.20;
      if (isMortar) t -= mortar;
      else if (ly < K) t += 0.10;
      t += (c.rnd(txp, typ, seed + 4) - 0.5) * 0.07;
      c.set(x, y, toneAt(ramp, t));
    }
  }
}

/** ore: stone body plus a mineral blob with a bright core and dark outline */
function ore(c: PainterCtx, bgRamp: RGB[], pal: { main: RGB; dark: RGB; light: RGB; accent?: RGB }, opts: { seed?: number; blobs?: number; size?: number } = {}): void {
  const { seed = 9, blobs = 4, size = 2 } = opts;
  scatter(c, bgRamp, { seed: seed + 11, period: 14, spread: 0.95, cell: 2, grain: 0.85 });
  // Irregular mineral clusters a few texels across: vanilla ore specks are jagged 2-4 texel
  // clusters with a darker under-edge and one bright facet texel -- not round coins.
  const used = new Set<string>();
  for (let i = 0; i < blobs; i++) {
    let tx = 1 + Math.floor(c.rnd(i, 1, seed) * 14), ty = 1 + Math.floor(c.rnd(1, i, seed) * 14);
    const cells = size + Math.floor(c.rnd(i, 2, seed) * 3); // size..size+2 texels, compact blob
    const offs: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [2, 1], [-2, -1]];
    const ordered = [...offs].sort((a, b) => Math.hypot(a[0], a[1]) + hash01(a[0] + 9, a[1] + 9, seed + i) * 0.9 - (Math.hypot(b[0], b[1]) + hash01(b[0] + 9, b[1] + 9, seed + i) * 0.9));
    for (let s2 = 0; s2 < cells; s2++) {
      const o = ordered[Math.min(ordered.length - 1, s2)]!;
      const px = tx + o[0], py = ty + o[1];
      if (px < 0 || py < 0 || px > 15 || py > 15) continue;
      const key = px + ',' + py;
      if (used.has(key)) continue;
      used.add(key);
      const r = c.rnd(px, py, seed + 5);
      let col = r < 0.14 ? pal.light : r < 0.38 ? pal.dark : pal.main;
      if (pal.accent && c.rnd(px, py, seed + 6) < 0.3) col = pal.accent;
      rectZ(c, px, py, px, py, col);
    }
  }
}

function furnaceFrontPaint(c: PainterCtx, lit: boolean): void {
  scatter(c, RAMPS.stone, { seed: 31, period: 14, spread: 0.9, bias: -0.10, cell: 2, grain: 0.85 });
  shadeAll(c, 0.94);
  const g = (v: number): RGB => [v, v, v];
  // Arched upper mouth (measured texel map): narrow top row 3, widest row 5, sides only row 6.
  rectZ(c, 5, 3, 10, 3, g(34));
  rectZ(c, 4, 4, 11, 4, g(28));
  rectZ(c, 3, 5, 12, 5, g(26));
  rectZ(c, 3, 6, 4, 6, g(30)); rectZ(c, 11, 6, 12, 6, g(30));
  // Carved lintel bands (measured): bright slab rows 7 and 9-10 with a shadow row 8.
  rectZ(c, 2, 7, 11, 7, g(156));
  rectZ(c, 4, 8, 7, 8, g(84));
  rectZ(c, 1, 9, 13, 9, g(178));
  rectZ(c, 1, 10, 5, 10, g(162)); rectZ(c, 10, 10, 13, 10, g(162));
  if (!lit) {
    rectZ(c, 5, 11, 10, 11, g(36));
    rectZ(c, 4, 12, 11, 12, g(30));
    rectZ(c, 3, 13, 12, 14, g(26));
    rectZ(c, 4, 15, 11, 15, g(50));
    return;
  }
  // Flames (measured rows 12-15): yellow mass with red ember texels and white-hot cores.
  const hot = base(0xff7a18), hotTop = base(0xffd23a), ember = base(0xd83808), white = base(0xfff6d8);
  rectZ(c, 5, 11, 10, 11, g(36));
  rectZ(c, 11, 11, 11, 11, ember);
  for (let tx = 4; tx <= 11; tx++) {
    const r = hash01(tx, 12, 61);
    rectZ(c, tx, 12, tx, 12, tx === 5 ? g(22) : r < 0.55 ? hotTop : r < 0.8 ? hot : ember);
  }
  for (let tx = 4; tx <= 11; tx++) {
    const r = hash01(tx, 13, 62);
    rectZ(c, tx, 13, tx, 13, tx === 4 ? g(22) : r < 0.5 ? hotTop : r < 0.75 ? hot : r < 0.9 ? ember : white);
  }
  for (let tx = 3; tx <= 12; tx++) {
    const r = hash01(tx, 14, 63);
    rectZ(c, tx, 14, tx, 14, tx === 7 || tx === 9 ? white : r < 0.45 ? hotTop : r < 0.75 ? hot : ember);
  }
  for (let tx = 3; tx <= 12; tx++) {
    const r = hash01(tx, 15, 64);
    rectZ(c, tx, 15, tx, 15, tx === 5 || tx === 7 ? white : r < 0.45 ? hotTop : r < 0.75 ? hot : ember);
  }
}

// ============================================================================ the table

interface Def { paint: (c: PainterCtx) => void }

const base = (hex: number): RGB => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

/** every material shares one spread; individual materials only differ in base colour and hue drift.
 *  LOW darkens the shadow end, HIGH mixes the highlight toward white. */
/** 'scatter' = per-pixel like the reference pack, 'soft' = blobby like stock Minecraft.
 *  Scatter matches the art direction the player supplied. */
// 'soft' (voronoi cells + broad drifts) is the live style: at TILE_PX=64 the per-pixel
// 'scatter' path reads as static because its cells stay 2px while the tile quadrupled.
export const STONE_STYLE: 'soft' | 'scatter' = 'soft';

/**
 * Centre of the scatter distribution on the ramp.
 *
 * This sat at 0.44 (deliberately well below the middle, on the theory that the reference "sits
 * below the middle"), which measured uniformly too dark: every tile came out at roughly 0.8x the
 * reference brightness -- stone 97 vs 125, dirt 84 vs 104, planks 103 vs 131. Swept against the
 * five measured reference tiles the error falls 20.2 -> 19.3 -> 18.3 -> 15.9 -> 15.4 -> 14.3 as the
 * anchor rises 0.44 -> 0.70, then climbs again (15.0 at 0.74, 16.2 at 0.78). 0.70 is the minimum.
 *
 * The old value was not wrong when it was written: it was tuned when toneAt INTERPOLATED the ramp,
 * where a low anchor still averaged upward. Snapping to discrete tones removed that lift.
 */
const MID = 0.70;

/**
 * How many flat tones the scatter field is allowed to use.
 *
 * This was 7, which quantised every material into ~6 distinct luminances. Measured against a real
 * Minecraft stone crop the target is **53 distinct tones**, a std of 0.103 and a neighbour-to-
 * neighbour delta of 0.015. At 7 steps our stone came out at 6 tones with a neighbour delta of
 * instead of as rock. The fix is a finer quantisation: 7 -> 40 steps. 40 is chosen so a 16x16
 * tile lands near vanilla's 53 distinct tones while staying *quantised* -- the point of the steps
 * is crisp pixel-art flats, not a smooth photographic gradient, and vanilla has 53 tones precisely
 * because its own quantisation is finer than our old 7.
 */
const STEPS = 40;

/**
 * Ramp darkening / white-mix at the two ends.
 *
 * LOW matters most: `buildRamp` reads the 6-entry palette with a continuous tone and repeats the
 * end entries, so any palette is effectively stretched to LOW..(1-HIGH) in luminance. Our stone was
 * reaching std 0.075 against vanilla's 0.103 -- too flat, not too loud -- because LOW was 0.44.
 * Lowering it lengthens the shadow end of the ramp, which is where stone's tonal variety lives.
 */
const LOW = 0.30, HIGH = 0.24;

const RAMPS = {
  stone: buildRamp(base(0x808080), 4, 0.80, 0.17, 0),
  deepStone: buildRamp(base(0x4f4f52), 7, 0.60, 0.30, 2),
  dirt: buildRamp(base(0x7f5d3d), 6, LOW, HIGH, 9),
  grass: buildRamp(base(0x8f8f8f), 6, LOW, HIGH, 0),
  // Sand uses its own, much tighter ramp ends than everything else. The shared LOW/HIGH (0.36/0.28)
  // are tuned for rock, and applying them to sand gives a beach whose darkest grain is 24% below its
  // lightest -- which is what put the speckles back. Real sand is one tone with faint grain.
  // The ramp was (0.93, 0.06) -- a shadow end that only darkened by 7% and a highlight that mixed 6%
  // toward white. That is not a ramp, it is one colour with rounding error: measured std 1.2 and
  // neighbour delta 0.9, where real sand carries visible tan grain. Widened to a real range; sand is
  // still the *lowest-contrast* material (it is a smooth dune, not soil), just no longer flat.
  sand: buildRamp(base(0xe0d0a8), 8, 0.74, 0.20, 7),
  redSand: buildRamp(base(0xb4652e), 6, LOW, HIGH, 8),
  gravel: buildRamp(base(0x8a8580), 6, LOW, HIGH, 4),
  clay: buildRamp(base(0xa0a49a), 5, LOW, HIGH, 3),
  mud: buildRamp(base(0x37373d), 6, LOW, HIGH, 4),
  snow: buildRamp(base(0xf6fafc), 4, 0.92, 0.03, 2),
  ice: buildRamp(base(0x8fb4e8), 5, LOW, HIGH, 2),
  packedIce: buildRamp(base(0x8ab2e8), 5, LOW, HIGH, 2),
  blueIce: buildRamp(base(0x4f8fc5), 5, LOW, HIGH, 2),
  frostedIce: buildRamp(base(0xb7d8e8), 5, 0.42, 0.30, 2),
  terracotta: buildRamp(base(0xb86d4f), 6, LOW, HIGH, 10),
  bedrock: buildRamp(base(0x4c4c4a), 5, 0.72, 0.62, 3),
  sandstone: buildRamp(base(0xd4c894), 5, LOW, HIGH, 6),
  bricks: buildRamp(base(0x9a5040), 5, LOW, HIGH, 10),
  stoneBricks: buildRamp(base(0x8c8c8c), 14, LOW, HIGH, 3),
  oak: buildRamp(base(0xab8850), 6, LOW, HIGH, 10),
  oakBark: buildRamp(base(0x785a31), 6, LOW, HIGH, 9),
  birch: buildRamp(base(0xc4af7d), 5, LOW, HIGH, 4),
  birchBark: buildRamp(base(0xe6e2d4), 5, LOW, HIGH, 4),
  spruce: buildRamp(base(0x6d4f2e), 6, LOW, HIGH, 9),
  spruceBark: buildRamp(base(0x40301b), 6, LOW, HIGH, 8),
  dark: buildRamp(base(0x2f2012), 6, LOW, HIGH, 9),
  darkBark: buildRamp(base(0x3e2a16), 6, LOW, HIGH, 8),
  leaves: buildRamp(base(0xa6a6a6), 6, LOW, HIGH, 0),
  cobble: buildRamp(base(0x8e8b84), 16, LOW, HIGH, 4),
  mossy: buildRamp(base(0x7f8a6a), 6, LOW, HIGH, 5),
  wool: buildRamp(base(0xe9ecec), 5, LOW, HIGH, 3),
  copper: buildRamp(base(0x3fae74), 5, LOW, HIGH, 12),
  ember: buildRamp(base(0xe07a2a), 6, LOW, HIGH, 14),
  crystal: buildRamp(base(0x53c6f0), 6, LOW, HIGH, 8),
  gold: buildRamp(base(0xf2c53d), 6, LOW, HIGH, 6),
  iron: buildRamp(base(0xd8c3a5), 5, LOW, HIGH, 6),
  coal: buildRamp(base(0x2b2b2b), 5, LOW, HIGH, 3),
};

const mk = (p: (c: PainterCtx) => void): Def => ({ paint: p });

export const PAINTERS: Record<string, Def> = {
  // ---------------------------------------------------------------- rock
  // Vanilla stone is exactly 4 greys scattered per texel (measured: #808080 46%, #787878 28%,
  // #909090 20%, #686868 7%) -- texel scatter on the measured ramp, no smooth drifts.
  stone: mk((c) => scatter(c, RAMPS.stone, { seed: 2, period: 14, spread: 1.35, bias: -0.16, cell: 2, grain: 1.1 })),
  deep_stone: mk((c) => scatter(c, RAMPS.deepStone, { seed: 12, period: 14, spread: 1.05, bias: -0.18, cell: 2, grain: 1.0 })),
  cobblestone: mk((c) => cobblePaint(c, { seed: 21 })),
  mossy_cobblestone: mk((c) => { cobblePaint(c, { seed: 22, mossy: true }); shadeAll(c, 0.87); }),
  stone_bricks: mk((c) => courses(c, RAMPS.stoneBricks, { bh: 4, bw: 8, mortar: 0.44, seed: 9 })),
  // Vanilla brick mortar is LIGHT grey-beige (#a89a8c), not shadow -- flagged via mortarCol.
  bricks: mk((c) => courses(c, RAMPS.bricks, { bh: 4, bw: 8, mortar: 0, mortarCol: base(0xa89a8c), seed: 15 })),
  bedrock: mk((c) => bedrockPaint(c)),
  // deepslate is the one stone that is *darker* than stone but should not be *flatter*: measured at
  // std 0.036 it sat just under the 0.038 floor that separates a surface from a flat fill. Same
  // stone recipe, slightly stronger grain, so it keeps stone's quiet-rock character at a lower value.
  voidstone: mk((c) => rockField(c, RAMPS.deepStone, { seed: 19, spread: 0.5 })),
  hellstone: mk((c) => rockField(c, RAMPS.bricks, { seed: 23, spread: 0.6 })),
  // Basalt: dark blue-grey stone split into vertical columns. Each column carries its own tone
  // (sampled per texel column so the bands stay hard-edged), a dark groove sits where two columns
  // meet, and the texel just before the groove is worn lighter — the columnar-jointing read.
  basalt: mk((c) => {
    rockField(c, buildRamp(base(0x4c4c58), 6, 0.62, 0.30, 2), { seed: 31, spread: 0.35 });
    const toneAt = (tx: number) => valueNoise(tx / 2.8, 3.3, 7, 41);
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      const v = toneAt(tx);
      let f = 0.9 + v * 0.2;
      const id = Math.floor(v * 6), idL = Math.floor(toneAt(tx - 1) * 6), idR = Math.floor(toneAt(tx + 1) * 6);
      if (id !== idL) f *= 0.8; else if (id !== idR) f *= 1.05;
      if (c.rnd(tx, ty, 9) < 0.015) f *= 0.8; // sparse horizontal cracks
      for (let y = ty * K; y < (ty + 1) * K; y++) for (let x = tx * K; x < (tx + 1) * K; x++) {
        const col = c.get(x, y); if (!col) continue;
        c.set(x, y, [Math.min(255, col[0] * f), Math.min(255, col[1] * f), Math.min(255, col[2] * f)]);
      }
    }
  }),
  terracotta: mk((c) => {
    // Vanilla terracotta is a flat fired-clay face with faint streaking (measured std 0.006 --
    // nearly uniform). The old painter ran brick courses under it, which vanilla does not have on
    // this block: measured std 0.059, ten times the source, and the courses read as bricks.
    mottle(c, buildRamp(base(0x9a5f45), 6, 0.10, 0.10, 10), { seed: 25, scale: 2.6, lumps: 2, grain: 0.02 });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = valueNoise(Math.floor(x / K) / 1.3, Math.floor(y / K) / 4.5, 16, 26);
      if (n > 0.80) c.set(x, y, shade(c.get(x, y) ?? [0, 0, 0], 0.94));
      else if (n < 0.18) c.set(x, y, shade(c.get(x, y) ?? [0, 0, 0], 1.05));
    }
  }),

  // ---------------------------------------------------------------- soil
  dirt: mk((c) => {
    // matches the reference dirt crop: per-pixel, flat-coloured, tight value band, with the
    // occasional embedded pebble drawn in a cool grey so it separates from the warm soil
    scatter(c, RAMPS.dirt, { seed: 31, period: 3, spread: 1.30, bias: 0.0, cell: 2 });
    // clods with relief: each stamped ellipse is lit on top and shadowed underneath, the way the
    // hand-authored dirt maps draw every clump (lit row over dark row), not flat speckle.
    for (let i = 0; i < 30; i++) {
      const cxp = c.rnd(i, 0, 141) * N, cyp = c.rnd(0, i, 142) * N;
      const rx = (2.2 + c.rnd(i, 0, 143) * 3.2) * K * 0.5, ry = rx * (0.55 + c.rnd(i, 0, 144) * 0.3);
      const cbase = 0.24 + c.rnd(i, 0, 145) * 0.34;
      for (let ty = 0; ty < 16; ty++) {
        for (let tx = 0; tx < 16; tx++) {
          const dx = (tx * K + K / 2 - cxp) / rx, dy = (ty * K + K / 2 - cyp) / ry;
          const d2 = dx * dx + dy * dy;
          if (d2 > 1) continue;
          const tt = cbase + (0.5 - dy) * 0.26 * (1 - d2 * 0.4);
          rectZ(c, tx, ty, tx, ty, toneAt(RAMPS.dirt, tt));
        }
      }
    }
    const pebble = buildRamp(base(0x9aa0a6), 4, 0.62, 0.20, 2);
    for (let i = 0; i < 4; i++) {
      const tx = Math.floor(c.rnd(i, 7, 133) * 16), ty = Math.floor(c.rnd(7, i, 134) * 16);
      rectZ(c, tx, ty, tx, ty, toneAt(pebble, 0.5));
    }
  }),
  grass_top: mk((c) => {
    // Speckled lawn base, then sparse blade clusters (short bright strokes with a darker
    // companion stroke): at 16px vanilla grass is speckle with bright blade-tip pixels, and at
    // 64px the clusters are what stops a close-up face reading as television static.
    scatter(c, RAMPS.grass, { seed: 32, period: 3, spread: 0.90, bias: 0.10, cell: 2, tinted: true });
    for (let i = 0; i < 60; i++) {
      const tx = Math.floor(c.rnd(i, 2, 121) * 16), ty = Math.floor(c.rnd(2, i, 122) * 16);
      rectZ(c, tx, ty, tx, ty, toneAt(RAMPS.grass, 0.86), TINT); // occasional sunlit blade-tip texel
    }
    // blade clusters: texel-wide strokes 1-3 texels tall, roughly half sunlit, half in shade
    for (let i = 0; i < 42; i++) {
      const bx = Math.floor(c.rnd(i, 5, 131) * 16), by = 15 - Math.floor(c.rnd(5, i, 132) * 8);
      const len = 1 + Math.floor(c.rnd(i, 9, 133) * 3);
      const bt = c.rnd(i, 3, 134) > 0.45 ? 0.78 : 0.46;
      for (let s2 = 0; s2 < len; s2++) {
        rectZ(c, bx, by - s2, bx, by - s2, toneAt(RAMPS.grass, bt), TINT);
        if (s2 === 0 && bx > 0) rectZ(c, bx - 1, by, bx - 1, by, toneAt(RAMPS.grass, bt - 0.14), TINT);
      }
    }
  }),
  grass_side: mk((c) => {
    c.buf.fill(0);
    const ctx = c;
    // dirt body first
    // The dirt body of a grass block is the SAME dirt as the dirt tile and must measure the same way.
    // It was painted with mottle() at grain 0.14, a smooth helper, which is why this one tile sat at
    // a neighbour delta of 9.9 against a reference 27.0 while the dirt tile beside it was already
    // within 2%. Same material, same recipe: scatter with the soil grain level.
    scatter(ctx, RAMPS.dirt, { seed: 33, period: 14, spread: 1.35, bias: -0.06, cell: 2 });
    // then the grass skirt, with a ragged lower edge rather than a straight line: 3-5 texels
    // deep, the vanilla grass-block fringe (at the old 32px tile size a 3px skirt read as a
    // thin green stripe over plain dirt).
    for (let tx = 0; tx < 16; tx++) {
      // Vanilla fringe: 3-5 texels deep per column with a jagged lower edge, occasional tooth.
      let depth = Math.round(3 + valueNoise(tx / 2.6, 0, 8, 77) * 2);
      if (hash01(tx, 9, 77) > 0.86) depth += 2;
      for (let ty = 0; ty < depth && ty < 16; ty++) {
        let t = 0.34 + hash01(tx, ty, 78) * 0.34;
        if (ty >= depth - 1) t -= 0.16; // shadowed lower edge of the skirt
        rectZ(ctx, tx, ty, tx, ty, toneAt(RAMPS.grass, t), TINT);
      }
    }
  }),
  snow_grass_side: mk((c) => {
    scatter(c, RAMPS.dirt, { seed: 34, period: 14, spread: 1.35, cell: 2 });
    for (let tx = 0; tx < 16; tx++) {
      const depth = 4 + Math.floor(hash01(tx, 3, 79) * 3);
      for (let ty = 0; ty < depth && ty < 16; ty++) {
        let t = 0.52 + hash01(tx, ty, 80) * 0.34;
        if (ty >= depth - 1) t -= 0.14;
        rectZ(c, tx, ty, tx, ty, toneAt(RAMPS.snow, t));
      }
    }
  }),
  snow: mk((c) => mottle(c, RAMPS.snow, { seed: 35, scale: 3.0, lumps: 2, grain: 0.03 })),
  sand: mk((c) => {
    // Sand was a mottle plus sine ripples, and it came out as grey blotches on a pale field -
    // the blotches were mottle lumps at nearly the same value as the base, and the ripple sine
    // produced a soft repeating smear. Reference sand is a flat, warm, fine speckle: almost no
    // structure, a tight value band, and the warmth carries it.
    // sand is a flat warm field with the barest grain; the reference has almost no contrast here
    scatter(c, RAMPS.sand, { seed: 36, period: 4, spread: 0.62, bias: 0.06, cell: 2, grain: 0.85 });
    // "A few slightly coarser grains" used to be `toneAt(RAMPS.sand, 0.30)` on 6% of pixels -- a
    // tone from the deep-shadow end of the ramp stamped onto a beach. Measured, the darkest grain
    // sat 45% below the mean and was scattered over a third of the tile once the quantiser's own
    // dark end was counted, which is what read as fly specks. Grain that is 4% darker than its
    // neighbours is invisible as structure but still breaks the uniformity.
    for (let ty = 0; ty < 16; ty++) {
      for (let tx = 0; tx < 16; tx++) {
        const h = hash01(tx, ty, 137);
        if (h > 0.88) rectZ(c, tx, ty, tx, ty, shade(c.get(tx * K, ty * K) ?? base(0xe0d0a8), 0.90));
        else if (h > 0.80) rectZ(c, tx, ty, tx, ty, shade(c.get(tx * K, ty * K) ?? base(0xe0d0a8), 1.05));
      }
    }
  }),
  red_sand: mk((c) => {
    scatter(c, RAMPS.redSand, { seed: 37, period: 4, spread: 0.50, bias: 0.0, cell: 2 });
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      if (hash01(tx, ty, 138) > 0.94) rectZ(c, tx, ty, tx, ty, toneAt(RAMPS.redSand, 0.38));
    }
  }),
  gravel: mk((c) => gravelPaint(c)),
  clay: mk((c) => mottle(c, RAMPS.clay, { seed: 39, scale: 3.0, lumps: 3, grain: 0.05 })),
  mud: mk((c) => grained(c, RAMPS.mud, { cell: 2, seed: 40, contrast: 0.22 })),
  sandstone_top: mk((c) => scatter(c, RAMPS.sandstone, { seed: 41, period: 3, spread: 0.55, cell: 2, grain: 0.5 })),
  sandstone_side: mk((c) => courses(c, RAMPS.sandstone, { bh: 8, bw: 16, mortar: 0.30, seed: 42 })),
  farmland: mk((c) => {
    scatter(c, RAMPS.dirt, { seed: 43, period: 14, spread: 1.30, cell: 2 });
    // Vanilla farmland furrows run VERTICALLY (measured): dark wobbling groove columns at
    // x~3 and x~11 with a lit ridge texel two columns over.
    for (let ty = 0; ty < 16; ty++) for (const gx of [3, 11]) {
      const wob = hash01(ty, gx, 46) > 0.5 ? 1 : 0;
      rectZ(c, gx + wob, ty, gx + wob, ty, toneAt(RAMPS.dirt, 0.26 + hash01(gx + wob, ty, 47) * 0.12));
      if (gx + wob + 2 < 16) rectZ(c, gx + wob + 2, ty, gx + wob + 2, ty, toneAt(RAMPS.dirt, 0.50 + hash01(gx + wob + 2, ty, 48) * 0.10));
    }
  }),

  // ---------------------------------------------------------------- liquids
  water: mk((c) => {
    // Water reads best when the *structure* is a calm, slightly rippled plane rather than a busy
    // wave field, and the colour is a clean mid-blue. The previous version mixed two sine trains of
    // different periods, which produced interference banding - visible as diagonal stripes that
    // repeated every tile. One long swell plus a little fine ripple gives a surface that stays calm
    // and tiles without a visible seam.
    const r = buildRamp(base(0x3f76e4), 6, 0.40, 0.30, 4); // vanilla water blue
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const txp = Math.floor(x / K), typ = Math.floor(y / K);
        const swell = valueNoise(txp / 7.0, typ / 7.0, Math.max(2, Math.round(N / (7 * K))), 51);
        const ripple = valueNoise(txp / 2.4, typ / 2.4, Math.max(3, Math.round(N / (2.4 * K))), 52);
        let t = 0.52 + (swell - 0.5) * 0.20 + (ripple - 0.5) * 0.10;
        // sparse crests: only where the swell peaks, so highlights stay as accents
        if (swell > 0.78 && ripple > 0.62) t += 0.20;
        c.set(x, y, toneAt(r, t), 168);
      }
    }
    // sparse horizontal crest texels, as in vanilla water_still's wavy streaks
    for (let i = 0; i < 26; i++) {
      const tx = Math.floor(c.rnd(i, 4, 54) * 13), ty = Math.floor(c.rnd(4, i, 55) * 16);
      rectZ(c, tx, ty, tx + 1, ty, toneAt(r, 0.86), 168);
      if (c.rnd(i, i, 56) > 0.6 && ty < 15) rectZ(c, tx, ty + 1, tx + 1, ty + 1, toneAt(r, 0.30), 168);
    }
  }),
  lava: mk((c) => {
    const r = buildRamp(base(0xe2561a), 6, LOW, HIGH, 16);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const txp = Math.floor(x / K), typ = Math.floor(y / K);
      const n = valueNoise(txp / 2.6, typ / 2.6, 6, 52) * 0.6 + valueNoise(txp / 1.2, typ / 1.2, 16, 53) * 0.4;
      c.set(x, y, toneAt(r, n));
    }
  }),
  ice: mk((c) => {
    mottle(c, RAMPS.ice, { seed: 54, scale: 3.6, lumps: 2, grain: 0.07 });
    for (let i = 0; i < 4; i++) {
      let tx = Math.floor(c.rnd(i, 3, 55) * 16), ty = Math.floor(c.rnd(3, i, 56) * 8);
      const len = 5 + Math.floor(c.rnd(i, i, 57) * 6);
      for (let s2 = 0; s2 < len && ty < 16; s2++) {
        rectZ(c, tx, ty, tx, ty, shade(c.get(tx * K, ty * K) ?? base(0x8fb4e8), 1.16));
        tx = (tx + 1) % 16; ty++;
      }
    }
  }),
  packed_ice: mk((c) => grained(c, RAMPS.packedIce, { cell: 2, seed: 56, contrast: 0.18 })),
  blue_ice: mk((c) => {
    grained(c, RAMPS.blueIce, { cell: 2, seed: 57, contrast: 0.2 });
    // Long glassy striations give Blue Ice a colder, denser face than ordinary packed ice.
    for (let i = 0; i < 5; i++) {
      let x = Math.floor(c.rnd(i, 4, 58) * 16), y = Math.floor(c.rnd(4, i, 59) * 16);
      const len = 6 + Math.floor(c.rnd(i, i, 60) * 7);
      for (let n = 0; n < len; n++) {
        if (x >= 0 && x < 16 && y >= 0 && y < 16) {
          const current = c.get(x * K, y * K) ?? base(0x4f8fc5);
          rectZ(c, x, y, x, y, shade(current, n % 3 === 0 ? 1.16 : 0.93));
        }
        x = (x + 1) % 16; y = (y + (i % 2 ? -1 : 1) + 16) % 16;
      }
    }
  }),
  frosted_ice: mk((c) => {
    mottle(c, RAMPS.frostedIce, { seed: 58, scale: 4.2, lumps: 4, grain: 0.08 });
    for (let i = 0; i < 7; i++) {
      let x = Math.floor(c.rnd(i, 6, 59) * 16), y = Math.floor(c.rnd(6, i, 60) * 16);
      const len = 2 + Math.floor(c.rnd(i, i, 61) * 5);
      for (let n = 0; n < len; n++) {
        rectZ(c, x, y, x, y, shade(c.get(x * K, y * K) ?? base(0xb7d8e8), n % 2 ? 0.82 : 1.14));
        x = Math.min(15, x + 1); y = Math.min(15, y + (n % 2 ? 0 : 1));
      }
    }
  }),

  // ---------------------------------------------------------------- wood
  oak_planks: mk((c) => planky(c, RAMPS.oak)),
  birch_planks: mk((c) => planky(c, RAMPS.birch, { seed: 61 })),
  spruce_planks: mk((c) => planky(c, RAMPS.spruce, { seed: 62 })),
  dark_planks: mk((c) => planky(c, RAMPS.dark, { seed: 63 })),
  oak_log: mk((c) => barky(c, RAMPS.oakBark)),
  birch_log: mk((c) => {
    // Vanilla birch bark (measured): near-white field with LARGE black patches and short
    // horizontal lenticel dashes -- not vertical pinstripes. Per texel: pale two-tone field,
    // patch mask from low-frequency cell noise, then stamped dash texels.
    const pale = buildRamp(base(0xe6e1d3), 5, 0.16, 0.10, 4);
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      rectZ(c, tx, ty, tx, ty, toneAt(pale, 0.50 + hash01(tx, ty, 643) * 0.42));
    }
    // black patches are short HORIZONTAL bars (1 texel tall, 2-5 long), sparse on a white field
    for (let i = 0; i < 7; i++) {
      const tx = Math.floor(c.rnd(i, 5, 65) * 12), ty = Math.floor(c.rnd(5, i, 66) * 16);
      const w = 2 + Math.floor(c.rnd(i, i, 67) * 4);
      const col = hash01(i, ty, 68) > 0.35 ? base(0x201d19) : base(0x35302a);
      rectZ(c, tx, ty, tx + w - 1, ty, col);
      if (hash01(i, 2, 69) > 0.6 && ty < 15) rectZ(c, tx + 1, ty + 1, tx + 2, ty + 1, col);
    }
  }),
  spruce_log: mk((c) => barky(c, RAMPS.spruceBark, { seed: 68 })),
  dark_log: mk((c) => barky(c, RAMPS.darkBark, { seed: 69 })),
  stripped_log: mk((c) => {
    const r = RAMPS.oak;
    for (let tx = 0; tx < 16; tx++) {
      const colTone = 0.55 + c.rnd(tx, 0, 70) * 0.30;
      const groove = c.rnd(tx, 0, 72) > 0.86;
      for (let ty = 0; ty < 16; ty++) {
        let t = colTone + (valueNoise(tx / 1.1, ty / 6, 16, 71) - 0.5) * 0.22;
        if (groove) t -= 0.28;
        rectZ(c, tx, ty, tx, ty, toneAt(r, t));
      }
    }
  }),
  stripped_log_top: mk((c) => rings(c, RAMPS.oak, { seed: 73 })),
  oak_log_top: mk((c) => rings(c, RAMPS.oak, { seed: 74 })),
  birch_log_top: mk((c) => rings(c, buildRamp(base(0xdcc69c), 5, 0.62, 0.30, 4), { seed: 75, amp: 0.55, edge: 0.10, lo: 0.16 })),
  spruce_log_top: mk((c) => rings(c, RAMPS.spruce, { seed: 76 })),
  dark_log_top: mk((c) => rings(c, buildRamp(base(0x40301c), 6, LOW, HIGH, 9), { seed: 77, amp: 0.18 })),
  oak_leaves: mk((c) => {
    // Reference oak leaves are a dense speckle of dark and light greens with small holes, NOT the
    // clump lattice tried earlier - that read as a tiled pattern. Holes are sparse and irregular.
    scatter(c, RAMPS.leaves, { seed: 81, period: 3, spread: 1.25, bias: -0.10, cell: 2, tinted: true });
    // A handful of 1-2px gaps, not a 7%-of-the-tile speckle: `set(..., 0)` used to be a no-op,
    // which is why this tile had no holes at all despite the code looking like it carved them.
    leafGaps(c, 91, 9);
    // deepen the holes' rims so the canopy has depth
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (c.get(x, y) && c.rnd(Math.floor(x / K), Math.floor(y / K), 92) > 0.86) c.set(x, y, toneAt(RAMPS.leaves, 0.22), TINT);
      }
    }
  }),
  // Leaf file greys measured from vanilla: birch #707070 dominant, spruce dark accents to #404040,
  // dark oak lightest #b8b8b8 dominant -- the ramps now start from those values.
  birch_leaves: mk((c) => leafy(c, buildRamp(base(0x7f7f7f), 6, LOW, HIGH, 0), { seed: 82, cut: 0.16, holes: 9 })),
  spruce_leaves: mk((c) => leafy(c, buildRamp(base(0x7e7e7e), 6, 0.52, 0.28, 0), { seed: 83, cut: 0.04, holes: 6, base: 0.34, spread: 0.62 })),
  dark_leaves: mk((c) => leafy(c, buildRamp(base(0x9a9a9a), 6, 0.45, 0.26, 0), { seed: 84, cut: 0.03, holes: 5, base: 0.36, spread: 0.56 })),

  // ---------------------------------------------------------------- ores
  coal_ore: mk((c) => ore(c, RAMPS.stone, { main: base(0x2e2e2e), dark: base(0x171717), light: base(0x4a4a44) }, { seed: 90, blobs: 11, size: 6 })),
  iron_ore: mk((c) => ore(c, RAMPS.stone, { main: base(0xd8af93), dark: base(0x8a6a52), light: base(0xf3e0c8) }, { seed: 91, blobs: 5, size: 3 })),
  gold_ore: mk((c) => ore(c, RAMPS.stone, { main: base(0xeec21e), dark: base(0xa87818), light: base(0xfce83a) }, { seed: 92, blobs: 5, size: 2 })),
  copper_ore: mk((c) => ore(c, RAMPS.stone, { main: base(0xc4743c), dark: base(0x8a4a26), light: base(0xeaa06c), accent: base(0x4db38a) }, { seed: 93, blobs: 5, size: 3 })),
  ember_ore: mk((c) => ore(c, RAMPS.deepStone, { main: base(0xe07a2a), dark: base(0x9a4a14), light: base(0xffc050) }, { seed: 94, blobs: 5 })),
  crystal_ore: mk((c) => ore(c, RAMPS.deepStone, { main: base(0x53c6f0), dark: base(0x2a7a9a), light: base(0xa8ecff) }, { seed: 95, blobs: 5 })),
  // ---------------------------------------------------------- furniture & functional tiles
  glass: mk((c) => {
    // Vanilla glass: one-texel frame and two diagonal streak texels, else clear.
    const t = K;
    const frame = base(0xc6dde0);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (x < t || y < t || x >= N - t || y >= N - t) c.set(x, y, frame);
      else { const s = x + y; if (((s >= 5 * K && s < 6 * K) && x < 10 * K) || ((s >= 19 * K && s < 20 * K) && x >= 9 * K)) c.set(x, y, [255, 255, 255], 175); }
    }
  }),
  wool: mk((c) => woolPaint(c, 0xe9ecec)),
  lumen: mk((c) => {
    mottle(c, dyeRamp(0xb8862c, 0.72, 1.04, 5), { seed: 3, scale: 3 });
    const glow = [base(0xd8a83a), base(0xf2cc5a), base(0xfff0a8)];
    for (let i = 0; i < 6; i++) {
      const gx = Math.floor(c.rnd(i, 0, 11) * 16), gy = Math.floor(c.rnd(0, i, 12) * 16);
      const r = 1.2 + c.rnd(i, 0, 13) * 1.4;
      for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
        const d = Math.hypot(tx - gx, ty - gy);
        if (d <= r) rectZ(c, tx, ty, tx, ty, glow[d < r * 0.45 ? 2 : d < r * 0.75 ? 1 : 0]!);
      }
      rectZ(c, gx, gy, gx, gy, base(0xfffbe0));
    }
  }),
  crafting_table_top: mk((c) => {
    // Vanilla top (measured: mean #78492a, the darkest wood face): a screwed-down frame around a
    // 3x3 grid of slightly varied cells with dark grooves -- NOT planks. The old painter ran
    // planky() underneath, so plank seams fought the grid lines all over the face.
    const CC = base(0x8a5a2e), ramp = buildRamp(CC, 5, LOW, HIGH, 4);
    const frame = shadeRGB(CC, 0.72), frameLite = shadeRGB(CC, 0.95), groove = base(0x2a180a);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = Math.floor((x / K) / 5.33), v = Math.floor((y / K) / 5.33);
      let t = 0.46 + hash01(u, v, 651) * 0.30;
      t += (valueNoise(Math.floor(x / K) / 1.4, Math.floor(y / K) / 1.4, 16, 652) - 0.5) * 0.14;
      t += (c.rnd(Math.floor(x / K), Math.floor(y / K), 653) - 0.5) * 0.08;
      c.set(x, y, toneAt(ramp, t));
    }
    rectZ(c, 0, 0, 15, 1, frame); rectZ(c, 0, 14, 15, 15, frame);
    rectZ(c, 0, 0, 1, 15, frame); rectZ(c, 14, 0, 15, 15, frame);
    rectZ(c, 2, 2, 13, 2, frameLite); rectZ(c, 2, 13, 13, 13, frameLite);
    rectZ(c, 2, 2, 2, 13, frameLite); rectZ(c, 13, 2, 13, 13, frameLite);
    for (const v of [5, 10]) {
      rectZ(c, v, 2, v, 13, groove); rectZ(c, 2, v, 13, v, groove);
      rectZ(c, v + 1, 2, v + 1, 13, shadeRGB(CC, 1.12)); rectZ(c, 2, v + 1, 13, v + 1, shadeRGB(CC, 1.12));
    }
    rectZ(c, 2, 2, 2, 2, base(0xd8c8a8)); rectZ(c, 13, 2, 13, 2, base(0xd8c8a8));
    rectZ(c, 2, 13, 2, 13, base(0xd8c8a8)); rectZ(c, 13, 13, 13, 13, base(0xd8c8a8));
  }),
  crafting_table_side: mk((c) => {
    // Vanilla side (measured texel map): framed board face -- dark 1-texel frame, centre seam
    // cols 7-8, horizontal seams at rows 3/7/11, tiny hammer glyph at cols 3-5 rows 5-9.
    const ramp = buildRamp(base(0x8a6c40), 5, LOW, HIGH, 4);
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      let t = 0.44 + hash01(tx, ty, 661) * 0.34;
      if (ty === 3 || ty === 7 || ty === 11) t -= 0.26; // board seams
      if (hash01(tx, ty, 662) > 0.93) t -= 0.18; // knot specks
      rectZ(c, tx, ty, tx, ty, toneAt(ramp, t));
    }
    const frameD = shadeRGB(base(0x8a6c40), 0.52), frameL = shadeRGB(base(0x8a6c40), 0.78);
    rectZ(c, 0, 0, 0, 15, frameD); rectZ(c, 15, 0, 15, 15, frameD);
    rectZ(c, 0, 15, 15, 15, frameD); rectZ(c, 0, 0, 15, 0, frameL);
    rectZ(c, 7, 0, 7, 15, frameD); rectZ(c, 8, 0, 8, 15, shadeRGB(base(0x8a6c40), 0.66));
    // hammer glyph (measured): dark prongs above, bright head below
    const dark = base(0x2a1c10), metalLite = base(0xd2d2d2), midm = base(0x8a7a5c);
    rectZ(c, 3, 5, 3, 6, dark); rectZ(c, 5, 5, 5, 6, dark);
    rectZ(c, 4, 7, 4, 7, metalLite); rectZ(c, 3, 8, 3, 8, metalLite); rectZ(c, 5, 8, 5, 8, metalLite);
    rectZ(c, 3, 9, 3, 9, midm); rectZ(c, 5, 9, 5, 9, midm);
  }),
  furnace_side: mk((c) => {
    scatter(c, RAMPS.stone, { seed: 9, period: 14, spread: 0.95, bias: -0.04, cell: 2, grain: 0.85 });
    rectZ(c, 0, 5, 15, 5, toneAt(RAMPS.stone, 0.14)); rectZ(c, 0, 11, 15, 11, toneAt(RAMPS.stone, 0.14));
    rectZ(c, 4, 0, 4, 4, toneAt(RAMPS.stone, 0.18)); rectZ(c, 11, 6, 11, 10, toneAt(RAMPS.stone, 0.18)); rectZ(c, 4, 12, 4, 15, toneAt(RAMPS.stone, 0.18));
    shadeAll(c, 0.96);
  }),
  furnace_front: mk((c) => furnaceFrontPaint(c, false)),
  furnace_front_lit: mk((c) => furnaceFrontPaint(c, true)),
  chest_top: mk((c) => {
    planky(c, CHEST_RAMP, { seed: 67 });
    const edge = base(0x4a3320), lite = base(0xb08050);
    rectZ(c, 0, 0, 15, 0, edge); rectZ(c, 0, 15, 15, 15, edge);
    rectZ(c, 0, 0, 0, 15, edge); rectZ(c, 15, 0, 15, 15, edge);
    rectZ(c, 1, 1, 14, 1, lite); rectZ(c, 1, 1, 1, 14, lite);
  }),
  chest_side: mk((c) => {
    planky(c, CHEST_RAMP, { seed: 68 });
    rectZ(c, 0, 5, 15, 5, base(0x3a2818));
    rectZ(c, 0, 6, 15, 6, base(0xb08050));
    const edge = base(0x4a3320);
    rectZ(c, 0, 0, 0, 15, edge); rectZ(c, 15, 0, 15, 15, edge);
    rectZ(c, 0, 15, 15, 15, edge); rectZ(c, 0, 0, 15, 0, edge);
  }),
  chest_front: mk((c) => {
    planky(c, CHEST_RAMP, { seed: 68 });
    rectZ(c, 0, 5, 15, 5, base(0x3a2818));
    rectZ(c, 0, 6, 15, 6, base(0xb08050));
    const edge = base(0x4a3320);
    rectZ(c, 0, 0, 0, 15, edge); rectZ(c, 15, 0, 15, 15, edge);
    rectZ(c, 0, 15, 15, 15, edge); rectZ(c, 0, 0, 15, 0, edge);
    rectZ(c, 7, 3, 8, 7, base(0xb8b8b8));
    rectZ(c, 7, 3, 7, 7, base(0xe0e0e0));
    rectZ(c, 7, 5, 8, 6, base(0x505050));
  }),
  torch: mk((c) => {
    rectZ(c, 7, 8, 8, 15, base(0x8a6a3a));
    rectZ(c, 7, 8, 7, 15, base(0xa8824c));
    rectZ(c, 8, 9, 8, 15, base(0x6a4a24));
    for (let y = Math.round(10 * K); y < N; y++) for (let x = Math.round(7 * K); x < Math.round(9 * K); x++) {
      if (c.rnd(x, y, 23) > 0.7) { const p = c.get(x, y); if (p) c.set(x, y, shadeRGB(p, 0.85)); }
    }
    rectZ(c, 7, 5, 8, 7, base(0xffd23a));
    rectZ(c, 6, 7, 9, 7, base(0xff9a1a));
    rectZ(c, 7, 5, 7, 5, base(0xfff6c0)); rectZ(c, 8, 5, 8, 5, base(0xffe27a));
    rectZ(c, 6, 7, 6, 7, base(0xffb84a)); rectZ(c, 9, 7, 9, 7, base(0xd87818));
  }),
  lantern: mk((c) => {
    // Iron cage with horizontal bands (top cap, middle band, bottom cap) around a bright
    // core, hanging loop on top -- the vanilla lantern face structure.
    const iron = base(0x3a3a44);
    rectZ(c, 5, 3, 10, 14, base(0xffd870));
    rectZ(c, 6, 5, 9, 7, base(0xfff0b0)); rectZ(c, 6, 10, 9, 12, base(0xfff0b0));
    rectZ(c, 5, 3, 10, 4, iron); rectZ(c, 5, 13, 10, 14, iron); // caps
    rectZ(c, 5, 8, 10, 9, iron); // middle band
    rectZ(c, 5, 3, 5, 14, iron); rectZ(c, 10, 3, 10, 14, iron); // side posts
    rectZ(c, 7, 0, 8, 2, iron); // hanging loop
    rectZ(c, 7, 11, 8, 12, base(0xffffff));
  }),
  ladder: mk((c) => {
    // Vanilla ladder (measured): rails one texel wide at columns 2 and 13; rungs two texels
    // tall every four rows starting at row 1, lit texel on top of each rung.
    rectZ(c, 2, 0, 2, 15, base(0x6e5636));
    rectZ(c, 13, 0, 13, 15, base(0x6e5636));
    for (const v of [1, 5, 9, 13]) {
      rectZ(c, 3, v, 12, v, base(0xb89050));
      rectZ(c, 3, v + 1, 12, v + 1, base(0x8a6c3c));
    }
  }),
  door_top: mk((c) => {
    // Vanilla oak door top (measured texel map): vertical boards, centre seam cols 7-8, and
    // TWO window rows whose panes are transparent holes (you see through the door windows).
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      let t = 0.42 + hash01(tx >> 2, 0, 691) * 0.22 + hash01(tx, ty, 692) * 0.20;
      if (tx % 4 === 3) t -= 0.26;
      rectZ(c, tx, ty, tx, ty, toneAt(RAMPS.oak, t));
    }
    const dark = shadeRGB(OAKC, 0.55), lite = shadeRGB(OAKC, 0.85);
    rectZ(c, 15, 0, 15, 15, dark); // right edge frame
    rectZ(c, 7, 0, 7, 15, dark); rectZ(c, 8, 0, 8, 15, shadeRGB(OAKC, 0.68)); // centre seam
    const win = (top: number): void => {
      rectZ(c, 2, top, 6, top, dark); rectZ(c, 8, top, 12, top, dark); rectZ(c, 7, top, 7, top, lite);
      rectZ(c, 2, top + 1, 2, top + 3, dark); rectZ(c, 13, top + 1, 13, top + 3, lite);
      rectZ(c, 3, top + 1, 6, top + 3, [0, 0, 0], 0); // transparent panes
      rectZ(c, 9, top + 1, 12, top + 3, [0, 0, 0], 0);
      rectZ(c, 2, top + 4, 13, top + 4, lite); // lit sill
    };
    win(2); win(7);
    rectZ(c, 0, 4, 1, 4, base(0x9a9aa2)); rectZ(c, 0, 5, 1, 5, shadeRGB(base(0x9a9aa2), 0.7)); // hinge
    // third window frame begins at the bottom edge (panes continue below the tile split)
    rectZ(c, 2, 13, 6, 13, dark); rectZ(c, 8, 13, 12, 13, dark);
    rectZ(c, 11, 14, 12, 14, shadeRGB(OAKC, 0.6)); rectZ(c, 13, 14, 13, 14, shadeRGB(OAKC, 0.75));
  }),
  door_bottom: mk((c) => {
    // Vanilla oak door bottom (measured): plain vertical boards, centre seam, frame lines
    // at rows 3 and 9, dark bottom edge, hinge plates left, handle right.
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      let t = 0.42 + hash01(tx >> 2, 0, 691) * 0.22 + hash01(tx, ty, 692) * 0.20;
      if (tx % 4 === 3) t -= 0.26;
      rectZ(c, tx, ty, tx, ty, toneAt(RAMPS.oak, t));
    }
    const dark = shadeRGB(OAKC, 0.55);
    rectZ(c, 15, 0, 15, 15, dark);
    rectZ(c, 7, 0, 7, 15, dark); rectZ(c, 8, 0, 8, 15, shadeRGB(OAKC, 0.68));
    rectZ(c, 2, 3, 6, 3, dark); rectZ(c, 8, 3, 12, 3, dark);
    rectZ(c, 2, 9, 6, 9, dark); rectZ(c, 9, 9, 13, 9, dark);
    rectZ(c, 0, 15, 15, 15, dark);
    rectZ(c, 0, 10, 1, 11, base(0x8f8f98)); // hinge plates
    rectZ(c, 14, 4, 15, 4, base(0x55555e)); rectZ(c, 14, 5, 14, 5, base(0x9a9aa2)); // handle
  }),
  bed_top: mk((c) => {
    const red = base(0xb03030);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (y / K < 5) { const g = 226 + Math.floor(c.rnd(x, y, 24) * 24); c.set(x, y, [g, g, g]); }
      else c.set(x, y, shadeRGB(red, 0.88 + c.rnd(x, y, 25) * 0.16));
    }
    rectZ(c, 0, 5, 15, 5, base(0x8a2020));
    rectZ(c, 0, 4, 15, 4, [200, 200, 200]);
    const frame = base(0x5a3a1a);
    rectZ(c, 0, 0, 15, 0, frame); rectZ(c, 0, 15, 15, 15, frame);
    rectZ(c, 0, 0, 0, 15, frame); rectZ(c, 15, 0, 15, 15, frame);
  }),
  bed_side: mk((c) => {
    planky(c, RAMPS.oak, { seed: 70 });
    rectZ(c, 0, 7, 15, 10, base(0xb03030));
    rectZ(c, 0, 7, 15, 7, base(0xc84848));
    rectZ(c, 0, 10, 15, 10, base(0x8a2020));
  }),
  altar_top: mk((c) => {
    voidBase(c);
    rectZ(c, 3, 3, 12, 12, base(0x2a1e44));
    rectZ(c, 7, 4, 8, 11, base(0x5fe8e0));
    rectZ(c, 4, 7, 11, 8, base(0x5fe8e0));
    bevelRect(c, 3, 3, 12, 12, 1.3, 0.7);
  }),
  altar_side: mk((c) => {
    voidBase(c);
    rectZ(c, 0, 4, 15, 5, base(0x5fe8e0));
    rectZ(c, 0, 4, 15, 4, base(0x9ff4ee));
    rectZ(c, 0, 0, 15, 1, base(0x3a2a5a));
  }),
  barrel_side: mk((c) => {
    const wood = base(0x8a6a3a);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = Math.floor(x / K) % 3;
      const f = 0.85 + (xm === 0 ? -0.18 : xm === 1 ? 0.08 : 0) + hash01(xm, Math.floor(y / K), 26) * 0.12;
      c.set(x, y, shadeRGB(wood, f));
    }
    rectZ(c, 0, 2, 15, 3, base(0x4a4a50)); rectZ(c, 0, 2, 15, 2, base(0x6a6a72));
    rectZ(c, 0, 12, 15, 13, base(0x4a4a50)); rectZ(c, 0, 12, 15, 12, base(0x6a6a72));
  }),
  barrel_top: mk((c) => {
    planky(c, BARREL_RAMP, { seed: 71 });
    // Vanilla barrel top is plain planks with a dark rim texel border and a knot -- no iron ring
    // (measured: essentially no grey texels in barrel_top.png).
    const rim = base(0x685030), knot = base(0x7a5c34);
    rectZ(c, 0, 0, 15, 0, rim); rectZ(c, 0, 15, 15, 15, rim);
    rectZ(c, 0, 0, 0, 15, rim); rectZ(c, 15, 0, 15, 15, rim);
    rectZ(c, 7, 7, 8, 8, knot);
  }),
  spark_dust: mk((c) => sparkDust(c, false)),
  spark_dust_on: mk((c) => sparkDust(c, true)),
  spark_torch: mk((c) => sparkTorch(c, true)),
  spark_torch_off: mk((c) => sparkTorch(c, false)),
  spark_lever: mk((c) => sparkLever(c, false)),
  spark_lever_on: mk((c) => sparkLever(c, true)),
  spark_plate: mk((c) => sparkPlate(c, false)),
  spark_plate_on: mk((c) => sparkPlate(c, true)),
  shunt_side: mk((c) => {
    planky(c, SHUNT_RAMP, { seed: 72 });
    rectZ(c, 0, 0, 15, 2, base(0x6a6a74));
    rectZ(c, 0, 0, 15, 0, base(0x8a8a94));
    rectZ(c, 0, 13, 15, 15, base(0x4a4a52));
    mapAll(c, (x, y, col) => (c.rnd(x, y, 28) > 0.93 ? shadeRGB(col, 0.8) : col));
  }),
  shunt_face: mk((c) => {
    rectZ(c, 0, 0, 15, 15, base(0x8a8a94));
    rectZ(c, 2, 2, 13, 13, base(0x6a6a74));
    rectZ(c, 2, 2, 13, 2, base(0xa0a0aa));
    rectZ(c, 2, 13, 13, 13, base(0x3a3a42));
    rectZ(c, 6, 6, 9, 9, base(0x2a6a66));
  }),
  shunt_head: mk((c) => {
    rectZ(c, 0, 0, 15, 15, base(0xa8824c));
    rectZ(c, 0, 0, 15, 1, base(0xc8a06a));
    rectZ(c, 0, 14, 15, 15, base(0x7a5a30));
    rectZ(c, 5, 5, 10, 10, base(0x8a6a3a));
    bevelRect(c, 5, 5, 10, 10, 1.2, 0.75);
  }),
  hearth_top: mk((c) => {
    brickBase(c);
    const cx = (N - 1) / 2, bowl = base(0x2a4a48), rim = base(0x4a4a52), glow = base(0x5fe8e0);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - cx, y - cx);
      if (d < 3.4 * K) c.set(x, y, shadeRGB(glow, 0.8 + c.rnd(x, y, 29) * 0.5));
      else if (d < 5 * K) c.set(x, y, bowl);
      else if (d < 6 * K) c.set(x, y, rim);
    }
    rectZ(c, 6, 6, 6, 6, base(0xe8fffc));
    mapAll(c, (x, y, col) => (Math.abs(Math.hypot(x - cx, y - cx) - 6 * K) < K * 0.5 ? shadeRGB(col, 0.8) : col));
  }),
  hearth_side: mk((c) => {
    brickBase(c);
    rectZ(c, 3, 5, 12, 11, base(0x4a4a52));
    rectZ(c, 3, 5, 12, 5, base(0x6a6a74));
    rectZ(c, 4, 6, 11, 10, base(0x2a4a48));
    rectZ(c, 5, 8, 10, 9, base(0x5fe8e0));
    rectZ(c, 5, 8, 10, 8, base(0x9ff4ee));
  }),
  track_straight: mk((c) => trackStraight(c, false)),
  track_slope: mk((c) => trackStraight(c, true)),
  track_curve: mk((c) => {
    for (let i = 0; i < 4; i++) { const o = 1 + i * 4; rectZ(c, o, o, o + 3, o + 1, base(0x5a4630)); }
    const cc = 15.5 * K;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - cc, y - cc);
      if (d > 10.5 * K && d < 11.2 * K) c.set(x, y, base(0xe0e4ec));
      else if (d > 10.5 * K && d < 12.0 * K) c.set(x, y, base(0xb8bcc4));
      else if (d > 3.0 * K && d < 4.5 * K) c.set(x, y, base(0xb8bcc4));
    }
  }),
  mending_top: mk((c) => {
    brickBase(c);
    rectZ(c, 2, 2, 13, 13, base(0x6a6a74));
    rectZ(c, 2, 2, 13, 2, base(0x9a9aa6));
    rectZ(c, 2, 13, 13, 13, base(0x3a3a42));
    rectZ(c, 5, 5, 10, 10, base(0x55555e));
    speckle(c, base(0x84848e), 0.1, 30, [5, 5, 10, 10]);
    bevelRect(c, 2, 2, 13, 13, 1.25, 0.72);
  }),
  mending_side: mk((c) => {
    brickBase(c);
    rectZ(c, 0, 3, 15, 6, base(0x6a6a74));
    rectZ(c, 0, 3, 15, 3, base(0x9a9aa6));
    rectZ(c, 0, 6, 15, 6, base(0x3a3a42));
    rectZ(c, 4, 8, 11, 12, base(0x55555e));
    rectZ(c, 4, 8, 11, 8, base(0x7c7c88));
  }),
  tall_grass: mk((c) => tallGrassPaint(c)),
  fern: mk((c) => {
    const gr = (v: number): RGB => [v, v, v];
    for (let i = 0; i < 6; i++) {
      const dir = i % 2 ? 1 : -1;
      for (let s2 = 0; s2 < 7; s2++) {
        const x16 = 7 + dir * s2, y16 = 14 - i - Math.floor(s2 * 0.7);
        rectZ(c, x16, y16, x16, y16, gr(92 + Math.floor(c.rnd(s2, i, 61) * 64)), TINT);
        if (s2 % 2) rectZ(c, x16, y16 - 1, x16, y16 - 1, gr(142), TINT);
      }
    }
    rectZ(c, 7, 4, 8, 15, gr(92), TINT);
    rectZ(c, 7, 4, 7, 15, gr(118), TINT);
  }),
  flower_red: mk((c) => flowerPaint(c, 0xd8321e, 0x5a4a16, 5, 9, 2)),
  flower_yellow: mk((c) => flowerPaint(c, 0xf2d843, 0xc88a20, 7, 10, 2, 1, true)),
  flower_blue: mk((c) => flowerPaint(c, 0x4868e8, 0x24388f, 3, 7, 3, 1)),
  mushroom_brown: mk((c) => mushroomPaint(c, 0xa87f52, false, 8)),
  mushroom_red: mk((c) => mushroomPaint(c, 0xd83428, true)),
  dead_bush: mk((c) => {
    // Sparse grey-brown twigs (vanilla palette #504028/#685030/#986828): a short trunk splitting
    // into a few bare diagonal branches, texel by texel.
    const twig = (x0: number, y0: number, x1: number, y1: number, col: RGB) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let s2 = 0; s2 <= steps; s2++) {
        const tx = Math.round(x0 + (x1 - x0) * (steps ? s2 / steps : 0));
        const ty = Math.round(y0 + (y1 - y0) * (steps ? s2 / steps : 0));
        rectZ(c, tx, ty, tx, ty, col);
      }
    };
    const dark = base(0x504028), mid = base(0x685030), lite = base(0x986828);
    twig(7, 15, 7, 10, dark);
    twig(7, 11, 4, 5, mid); twig(7, 10, 10, 4, mid); twig(7, 12, 11, 8, dark);
    twig(4, 5, 3, 2, lite); twig(10, 4, 12, 2, lite); twig(6, 8, 5, 6, lite);
    twig(7, 13, 5, 13, mid); twig(7, 14, 9, 14, mid);
  }),
  cactus_side: mk((c) => {
    const green = base(0x59822d);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = Math.floor(x / K), ym = Math.floor(y / K);
      if (xm < 1 || xm > 14) continue;
      const spine = hash01(xm, ym, 35) > 0.965;
      const f = (xm % 4 === 2 ? 0.74 : xm % 4 === 3 ? 1.1 : 1) + hash01(xm, ym, 32) * 0.08;
      c.set(x, y, spine ? base(0xd8e0c0) : shadeRGB(green, f));
    }
  }),
  cactus_top: mk((c) => {
    const green = base(0x59822d), edge = base(0x33511a);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = Math.floor(x / K), ym = Math.floor(y / K);
      if (xm < 1 || xm > 14 || ym < 1 || ym > 14) c.set(x, y, edge);
      else c.set(x, y, shadeRGB(green, 0.9 + hash01(xm, ym, 33) * 0.18));
    }
  }),
  reeds: mk((c) => {
    // Vanilla sugar cane: three 2-texel stalks with node bands every 5 texels, lit left column.
    const stalk = (ux: number, h: number, seed: number) => {
      for (let ty = 15; ty > 15 - h; ty--) {
        const node = (15 - ty) % 5 === 4;
        const f = node ? 0.72 : 1;
        rectZ(c, ux, ty, ux, ty, shadeRGB(base(0xa8c858), f * (0.9 + hash01(ux, ty, seed) * 0.2)));
        rectZ(c, ux + 1, ty, ux + 1, ty, shadeRGB(base(0x7aa844), f * (0.9 + hash01(ux + 1, ty, seed + 1) * 0.2)));
      }
    };
    stalk(1, 15, 64); stalk(6, 12, 66); stalk(11, 14, 68);
  }),
  // Crop greens measured from vanilla stage files (#088808/#00b018 wheat, #287028 carrot,
  // #287028/#489028/#58a830 potato) -- far darker and more saturated than the old pastels.
  wheat_0: mk((c) => cropPaint(c, 0, 3, 0x2e8a26)),
  wheat_1: mk((c) => cropPaint(c, 1, 3, 0x2e8a26)),
  wheat_2: mk((c) => cropPaint(c, 2, 3, 0x5d9430)),
  wheat_3: mk((c) => cropPaint(c, 3, 3, 0x7a9a38, 0xe0b868)),
  carrot_0: mk((c) => cropPaint(c, 0, 2, 0x2f7a28)),
  carrot_1: mk((c) => cropPaint(c, 1, 2, 0x2f7a28)),
  carrot_2: mk((c) => {
    cropPaint(c, 2, 2, 0x2f7a28);
    for (let gx = 2; gx < 15; gx += 4) rectZ(c, gx, 15, gx + 1, 15, base(0xf08030));
  }),
  potato_0: mk((c) => cropPaint(c, 0, 2, 0x35802a)),
  potato_1: mk((c) => cropPaint(c, 1, 2, 0x35802a)),
  potato_2: mk((c) => {
    cropPaint(c, 2, 2, 0x3d8a2e);
    for (let gx = 3; gx < 15; gx += 5) rectZ(c, gx, 14, gx + 1, 15, base(0xd8b060));
  }),
  pumpkin_side: mk((c) => {
    const orange = base(0xd67a1a), edge = base(0xa85a10);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = Math.floor(x / K), ym = Math.floor(y / K);
      if (ym < 1 || ym > 14) { c.set(x, y, edge); continue; }
      const f = (xm % 5 === 0 ? 0.66 : xm % 5 === 1 ? 1.12 : 1) + hash01(xm, ym, 34) * 0.10;
      c.set(x, y, shadeRGB(orange, f));
    }
  }),
  pumpkin_top: mk((c) => {
    const orange = base(0xd67a1a), stem = base(0x6a6a1e);
    const cx = (N - 1) / 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (Math.abs(x - cx) < 1.5 * K && Math.abs(y - cx) < 1.5 * K) { c.set(x, y, stem); continue; }
      const f = (Math.hypot(x - cx, y - cx) > 7 * K ? 0.78 : 1) + hash01(Math.floor(x / K), Math.floor(y / K), 35) * 0.08;
      c.set(x, y, shadeRGB(orange, f));
    }
  }),
  melon_side: mk((c) => melonStripes(c, false)),
  melon_top: mk((c) => melonStripes(c, true)),
  crack_0: mk(crackPaint(0)), crack_1: mk(crackPaint(1)), crack_2: mk(crackPaint(2)),
  crack_3: mk(crackPaint(3)), crack_4: mk(crackPaint(4)), crack_5: mk(crackPaint(5)),
  crack_6: mk(crackPaint(6)), crack_7: mk(crackPaint(7)), crack_8: mk(crackPaint(8)),
  crack_9: mk(crackPaint(9)),
  sun: mk((c) => {
    const cx = (N - 1) / 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.max(Math.abs(x - cx), Math.abs(y - cx));
      if (d > 6 * K) continue;
      if (d > 4.5 * K) c.set(x, y, base(0xffe89a), 230);
      else c.set(x, y, base(0xfff6d0));
    }
  }),
  moon: mk((c) => {
    const cx = (N - 1) / 2;
    const per = Math.max(1, Math.round(N / (3 * K)));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.max(Math.abs(x - cx), Math.abs(y - cx));
      if (d > 5 * K) continue;
      const crater = valueNoise(x / (3 * K), y / (3 * K), per, 34) > 0.62;
      c.set(x, y, crater ? base(0xa8b0c0) : base(0xdde4f0));
    }
  }),
  portal: mk((c) => {
    // Vanilla nether portal (measured): deep purples #4000b0/#4800b8 with #7018d0 highlights in
    // soft texel swirls -- sampled per texel from two stretched cell-noise octaves.
    const deep = base(0x3d00a8), mid = base(0x5708c8), bright = base(0x8a3ffc);
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      const t = cellNoise(tx / 2.2, ty / 2.2, 8, 35) * 0.65 + cellNoise(tx / 1.2, ty / 1.2, 14, 36) * 0.35;
      const col = t < 0.45 ? deep : t < 0.75 ? mid : bright;
      rectZ(c, tx, ty, tx, ty, shadeRGB(col, 0.92 + hash01(tx, ty, 37) * 0.16), 205);
    }
  }),
  oak_sapling: mk((c) => saplingPaint(c, 0x6a4f2c, 0x4d9a34, false)),
  birch_sapling: mk((c) => saplingPaint(c, 0x5a4632, 0x7cb84e, false, true)),
  spruce_sapling: mk((c) => saplingPaint(c, 0x4a3320, 0x2c4a30, true)),
};

// ------------------------------------------------------------------ spark & track furniture
// Spark circuitry, the trackway and the plate tiles: terrain bases from the live painters, detail
// stamped on top in 16-grid rects so the proportions match the originals at any TILE_PX.

function sparkDust(c: PainterCtx, on: boolean): void {
  const body = on ? base(0x5fe8e0) : base(0x2a6a66);
  const lite = on ? base(0xb0fff8) : base(0x3a8a84);
  const speck = on ? base(0xe8fffc) : base(0x1a4a46);
  rectZ(c, 0, 7, 15, 8, body);
  rectZ(c, 0, 7, 15, 7, lite);
  rectZ(c, 7, 0, 8, 15, body);
  rectZ(c, 7, 0, 7, 15, lite);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / K, v = y / K;
    if (c.get(x, y) && ((v >= 6 && v <= 9) || (u >= 6 && u <= 9)) && c.rnd(x, y, 27) > (on ? 0.88 : 0.86)) c.set(x, y, speck);
  }
}

function sparkTorch(c: PainterCtx, on: boolean): void {
  rectZ(c, 7, 8, 8, 15, on ? base(0x8a6a3a) : base(0x6a5230));
  rectZ(c, 7, 8, 7, 15, on ? base(0xa8824c) : base(0x84663c));
  if (on) rectZ(c, 8, 9, 8, 15, base(0x6a4a24));
  rectZ(c, 7, 5, 8, 7, on ? base(0x5fe8e0) : base(0x2a4a48));
  rectZ(c, 6, 6, 9, 6, on ? base(0x9ff4ee) : base(0x35605c));
  if (on) {
    rectZ(c, 7, 5, 7, 5, base(0xe8fffc));
    rectZ(c, 8, 6, 8, 6, base(0xb0fff8));
  }
}

function sparkLever(c: PainterCtx, on: boolean): void {
  cobbleBase(c);
  rectZ(c, 6, 10, 9, 14, base(0x4a4a52));
  rectZ(c, 6, 10, 9, 10, base(0x6a6a74));
  if (on) {
    rectZ(c, 5, 4, 6, 10, base(0x8a6a3a));
    rectZ(c, 5, 3, 5, 3, base(0x5fe8e0));
    rectZ(c, 6, 3, 6, 3, base(0xb0fff8));
  } else {
    rectZ(c, 9, 4, 10, 10, base(0x8a6a3a));
    rectZ(c, 9, 3, 10, 3, base(0x2a6a66));
  }
}

function sparkPlate(c: PainterCtx, on: boolean): void {
  rectZ(c, 1, 1, 14, 14, on ? base(0x5a7a7c) : base(0x6a6a74));
  bevelRect(c, 1, 1, 14, 14, on ? 1.7 : 1.3, on ? 0.5 : 0.55);
}

function trackStraight(c: PainterCtx, slope: boolean): void {
  for (let v = 1; v < 16; v += 5) {
    rectZ(c, 1, v, 14, v + 1, base(0x5a4630));
    rectZ(c, 1, v, 14, v, base(0x74593c));
  }
  rectZ(c, 3, 0, 4, 15, base(0xb8bcc4)); rectZ(c, 3, 0, 3, 15, base(0xe0e4ec));
  rectZ(c, 11, 0, 12, 15, base(0xb8bcc4)); rectZ(c, 11, 0, 11, 15, base(0xe0e4ec));
  if (slope) mapAll(c, (x, y, col) => shadeRGB(col, 0.72 + (1 - y / (N - 1)) * 0.45));
}

// ------------------------------------------------------------------ sprites & crops
// Cross-quad plants. Membership is tested in floating 16-grid units, so edges land on physical
// pixels instead of snapping to the old 4px texel grid.

function tallGrassPaint(c: PainterCtx): void {
  // Vanilla short grass: texel-wide blades from the base, grey values ~0x70-0xb8 (the biome tint
  // does the colour), tips a texel lighter, occasional lean near the top.
  for (let i = 0; i < 15; i++) {
    let tx = Math.floor(c.rnd(i, 0, 51) * 16);
    const h = 7 + Math.floor(c.rnd(i, 0, 52) * 8); // 7-14 texels
    const tone = 118 + Math.floor(c.rnd(i, 0, 53) * 66);
    const leanDir = i % 2 === 0 ? 1 : -1;
    for (let s2 = 0; s2 < h; s2++) {
      const ty = 15 - s2;
      if (s2 >= h - 3 && c.rnd(i, s2, 54) > 0.55) tx = Math.max(0, Math.min(15, tx + leanDir));
      const v = s2 >= h - 2 ? tone + 26 : tone;
      rectZ(c, tx, ty, tx, ty, [v, v, v], TINT);
    }
  }
}

function flowerPaint(c: PainterCtx, petalHex: number, centerHex: number, top: number, bot: number, halfW: number, jagged = 0, blob = false): void {
  const petal = base(petalHex), center = base(centerHex);
  const edgeCol: RGB = [Math.round(petal[0] * 0.62 + 205 * 0.38), Math.round(petal[1] * 0.62 + 118 * 0.38), Math.round(petal[2] * 0.62 + 26 * 0.38)];
  // Vanilla heads are FLAT filled blobs a few texels across (poppy 5 wide rows 4-8, dandelion
  // rows 2-5, cornflower wide and jagged rows 3-7), drawn per texel with per-texel shade hash.
  const mid = Math.round((top + bot) / 2);
  crossSprite(c, (x, y) => {
    const u = Math.floor(x / K), v = Math.floor(y / K);
    if (v >= top && v <= bot) {
      const rowHalf = halfW - (v === top || v === bot ? 1 : 0);
      if (u >= 7 - rowHalf && u <= 7 + rowHalf) {
        const corner = (v === top || v === bot) && (u === 7 - rowHalf || u === 7 + rowHalf);
        if (!corner) {
          if (v === mid && u === 7) return center;
          if (halfW >= 3 && v === mid && (u === 6 || u === 8)) return shadeRGB(center, 1.25);
          if (jagged && (u === 7 - rowHalf || u === 7 + rowHalf) && hash01(u, v, 32) < 0.35) return null;
          const f = (v <= mid ? 1.10 : 0.88) * (0.88 + hash01(u, v, 31) * 0.24);
          const onEdge = u === 7 - rowHalf || u === 7 + rowHalf || v === top || v === bot;
          return onEdge && blob ? shadeRGB(edgeCol, f) : shadeRGB(petal, f);
        }
      }
    }
    if (blob) {
      if (v === 12 && u >= 5 && u <= 8) return base(0x3d7a24);
      if (v === 13 && u >= 6 && u <= 10) return shadeRGB(base(0x3d7a24), 0.9 + hash01(u, v, 34) * 0.2);
      if (v === 14 && u >= 7 && u <= 9) return base(0x356b1e);
      if (u === 7 && v > bot) return base(0x35701f);
      return null;
    }
    if (u === 7 && v > bot) return shadeRGB(base(0x35701f), 0.85 + hash01(u, v, 33) * 0.3);
    if (v === 13 && u >= 4 && u <= 5) return base(0x3d7a24);
    if (v === 14 && u >= 4 && u <= 5) return base(0x356b1e);
    if (v === 14 && u >= 9 && u <= 10) return base(0x356b1e);
    if (v === 13 && (u === 3 || u === 11)) return base(0x3d7a24);
    if (v === 12 && u === 5) return base(0x4c8c2e);
    if (v === 12 && u >= 9 && u <= 10) return base(0x3d7a24);
    if (v === 11 && u === 10) return base(0x4c8c2e);
    return null;
  });
  spriteRim(c, 1.15, 0.8);
}

function mushroomPaint(c: PainterCtx, capHex: number, dots: boolean, top = 9): void {
  const cap = base(capHex);
  // Vanilla mushrooms are SHORT (measured texel maps): cap rows `top`..`top+3` (6 wide, then
  // 8, then 10), stem cols 7-8 only below the cap. Red: top 9, stem rows 13-15.
  const spots: [number, number][] = [[6, 9], [10, 11]];
  crossSprite(c, (x, y) => {
    const u = Math.floor(x / K), v = Math.floor(y / K);
    if (u >= 7 && u <= 8 && v >= top + 4) return shadeRGB(base(0xe2d2ac), u === 7 ? 1.02 : 0.86);
    let shade = -1;
    if (v === top && u >= 6 && u <= 9) shade = u === 6 ? 1.18 : 1.02;
    else if (v === top + 1 && u >= 5 && u <= 10) shade = 1.04;
    else if (v === top + 2 && u >= 4 && u <= 11) shade = u >= 10 ? 0.82 : 0.97;
    else if (v === top + 3 && u >= 4 && u <= 11) shade = (u === 4 || u >= 10) ? 0.78 : 0.90;
    if (shade < 0) return null;
    if (dots && (spots.some(([su, sv]) => su === u && sv === v) || c.rnd(u, v, 36) > 0.96)) return [238, 232, 218];
    return shadeRGB(cap, shade * (0.96 + hash01(u, v, 35) * 0.08));
  });
  spriteRim(c);
}

function melonStripes(c: PainterCtx, transposed: boolean): void {
  // Vanilla melon (measured): rib stripes cycling dark-to-light every 4 texels
  // (#306820/#508020/#709020/#a8b020) with a wobble down the stripe.
  const cols: RGB[] = [base(0x3f7d1e), base(0x5d8a20), base(0x7fa324), base(0xa8b020)];
  for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
    const a = transposed ? ty : tx, b = transposed ? tx : ty;
    const wob = Math.floor(hash01(a, 0, 36) * 2) + (hash01(a, b >> 2, 37) > 0.75 ? 1 : 0);
    const phase = ((a + wob) % 4 + 4) % 4;
    rectZ(c, tx, ty, tx, ty, shadeRGB(cols[phase]!, 0.92 + hash01(tx, ty, 38) * 0.16));
  }
}

function cropPaint(c: PainterCtx, stage: number, max: number, colorHex: number, ripeHex?: number): void {
  const col = base(colorHex);
  // Vanilla crop stages in texels (measured): stage0 is a 2-3 texel sprout (16 px total),
  // mid stages are small leafy tufts, max is full height with ripe grain texels at the top.
  const hMax = [3, 6, 9, 15][Math.min(3, Math.min(stage, max))]!;
  const tufts = [3, 4, 6, 8][Math.min(3, Math.min(stage, max))]!;
  for (let i = 0; i < tufts; i++) {
    let tx = Math.max(0, Math.min(15, Math.floor(((i + 0.5) * 14) / tufts + (c.rnd(i, 0, 71 + stage) - 0.5) * 3)));
    const h = Math.max(2, hMax - Math.floor(c.rnd(i, 0, 72 + stage) * 3));
    for (let s2 = 0; s2 < h; s2++) {
      const ty = 15 - s2;
      const f = 0.72 + hash01(tx, ty, 73 + stage) * 0.5;
      const useCol = ripeHex !== undefined && stage === max && s2 > h * 0.62 ? shadeRGB(base(ripeHex), 0.85 + hash01(tx, ty, 82) * 0.3) : shadeRGB(col, f);
      rectZ(c, tx, ty, tx, ty, useCol);
      if (stage >= 2 && s2 < h * 0.6 && hash01(tx, ty, 81 + stage) > 0.55) rectZ(c, Math.min(15, tx + 1), ty, Math.min(15, tx + 1), ty, shadeRGB(col, f * 0.92));
      if (stage >= 2 && s2 < 3 && hash01(tx, ty, 79 + stage) > 0.45) {
        const bx = Math.max(0, Math.min(15, tx + (hash01(tx, ty, 80 + stage) > 0.5 ? 1 : -1)));
        rectZ(c, bx, ty, bx, ty, shadeRGB(col, f * 0.9));
      }
      // side leaves on the upper half of taller stages
      if (stage >= 1 && s2 > h / 3 && hash01(tx, ty, 74 + stage) > 0.5) {
        const dir = hash01(tx, ty, 75 + stage) > 0.5 ? 1 : -1;
        const lx = Math.max(0, Math.min(15, tx + dir));
        rectZ(c, lx, ty, lx, ty, shadeRGB(col, f * 0.85));
        if (stage >= 2 && hash01(tx, ty, 78 + stage) > 0.65) {
          const ox = Math.max(0, Math.min(15, tx - dir));
          rectZ(c, ox, ty, ox, ty, shadeRGB(col, f * 0.8));
        }
      }
      if (s2 >= h - 3 && hash01(tx, ty, 76 + stage) > 0.6) tx = Math.max(0, Math.min(15, tx + (hash01(tx, ty, 77 + stage) > 0.5 ? 1 : -1)));
    }
    if (ripeHex !== undefined && stage === max) {
      const ripe = base(ripeHex);
      rectZ(c, tx, Math.max(0, 15 - h), tx, Math.max(0, 15 - h), ripe);
      rectZ(c, tx, Math.max(0, 14 - h), tx, Math.max(0, 14 - h), shadeRGB(ripe, 0.85));
    }
  }
  spriteRim(c, 1.1, 0.82);
}

function saplingPaint(c: PainterCtx, trunkHex: number, leafHex: number, spruce: boolean, dense = false): void {
  const trunk = base(trunkHex), leaf = base(leafHex);
  if (dense) {
    // Birch sapling (measured texel map): a dense leaf blob rows 0-13, cols 3-12, with bright
    // tip texels; the stem is barely visible at the bottom centre.
    crossSprite(c, (x, y) => {
      const u = Math.floor(x / K), v = Math.floor(y / K);
      const d1 = ((u - 7.5) / 4.8) ** 2 + ((v - 6.8) / 6.4) ** 2;
      const d2 = ((u - 6.2) / 3.4) ** 2 + ((v - 9.5) / 4.2) ** 2;
      const d3 = ((u - 10.3) / 2.3) ** 2 + ((v - 4.2) / 2.6) ** 2;
      const m = Math.min(d1, d2, d3);
      if (m < 1 && c.rnd(u, v, 37) > (m > 0.72 ? 0.38 : 0.05)) {
        const tip = c.rnd(u, v, 39) > 0.9;
        return shadeRGB(leaf, tip ? 1.25 : 0.70 + c.rnd(u, v, 38) * 0.45);
      }
      if (u >= 7 && u <= 8 && v >= 14) return trunk;
      return null;
    });
    spriteRim(c);
    return;
  }
  const w = Math.max(2, Math.round(K));
  const x0 = Math.round(N / 2 - w / 2);
  const yTrunk = spruce ? 10 : 9;
  // Vanilla sapling (measured from oak_sapling.png): a thin stem with bare twigs ending in small
  // separated leaf clusters -- mostly air. The old painter filled a solid diamond, which is why
  // saplings read as green blobs.
  const clusters: [number, number, number][] = spruce
    ? [[7.5, 3.4, 1.9], [7.5, 6.4, 1.5]]
    : [[4.2, 4.6, 2.0], [8.2, 2.6, 1.8], [11.8, 5.2, 2.0], [7.6, 7.4, 1.6]];
  const twigs: [number, number, number, number][] = spruce
    ? [[7.5, 15, 7.5, 5], [7.5, 15, 7.5, 2]]
    : [[7.5, 15, 7.6, 7.4], [7.6, 7.4, 4.2, 4.6], [7.6, 7.4, 8.2, 2.6], [7.6, 7.4, 11.8, 5.2]];
  crossSprite(c, (x, y) => {
    const u = x / K, v = y / K;
    for (const [cu, cv, cr] of clusters) {
      const du = (u - cu) / cr, dv = (v - cv) / (cr * 0.82);
      if (du * du + dv * dv < 1 && c.rnd(Math.floor(u), Math.floor(v), 37) > 0.16) return shadeRGB(leaf, 0.72 + c.rnd(Math.floor(u), Math.floor(v), 38) * 0.5);
    }
    if (x >= x0 && x < x0 + w && v >= yTrunk) return trunk;
    for (const [tx0, ty0, tx1, ty1] of twigs) {
      const dx = tx1 - tx0, dy = ty1 - ty0;
      const len2 = dx * dx + dy * dy;
      const tt = Math.max(0, Math.min(1, ((u - tx0) * dx + (v - ty0) * dy) / len2));
      const px = tx0 + dx * tt, py = ty0 + dy * tt;
      if ((u - px) * (u - px) + (v - py) * (v - py) < 0.36) return trunk;
    }
    return null;
  });
  spriteRim(c);
}

/**
 * Break-progress overlay, stages 0..9: an irregular fissure NETWORK radiating from the centre
 * (same seed every stage, so stage N strictly extends stage N-1), thickening ink and finally
 * knocking chips out of the middle.
 */
function crackPaint(stage: number): (c: PainterCtx) => void {
  return (c: PainterCtx): void => {
    // Vanilla destroy stages are sparse jagged hairlines on the texel grid, growing denser with
    // stage -- not a dense spiderweb. Random-walk texel paths from the centre on a fixed seed,
    // so stage N strictly extends stage N-1.
    let seed = 0x9e3779b9;
    const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    // Vanilla destroy stages composite as a mid-grey web (RGB ~#666 at partial alpha), growing
    // from a few hairlines to a dense speckle field -- not near-black sparse scratches.
    const ink = (tx: number, ty: number, a: number): void => {
      if (tx < 0 || ty < 0 || tx > 15 || ty > 15) return;
      const f = 0.82 + hash01(tx, ty, 97) * 0.36;
      rectZ(c, tx, ty, tx, ty, [104 * f, 102 * f, 98 * f], a);
    };
    const alpha = 170 + stage * 6;
    const arms = 4 + stage * 2;
    for (let arm = 0; arm < arms; arm++) {
      let tx = 7 + Math.floor(rnd() * 2), ty = 7 + Math.floor(rnd() * 2);
      const len = 3 + stage * 2 + Math.floor(rnd() * 3);
      const dir = Math.floor(rnd() * 4);
      let dx = [1, -1, 0, 0][dir]!, dy = [0, 0, 1, -1][dir]!;
      for (let s2 = 0; s2 < len; s2++) {
        ink(tx, ty, alpha);
        if (rnd() < 0.35) { const t2 = dx; dx = dy; dy = rnd() < 0.5 ? t2 : -t2; }
        tx += dx; ty += dy;
        if (tx < 0 || tx > 15 || ty < 0 || ty > 15) break;
      }
    }
    for (let i = 0; i < stage * 4; i++) ink(1 + Math.floor(rnd() * 14), 1 + Math.floor(rnd() * 14), Math.max(90, alpha - 15));
    if (stage >= 7) {
      const core = stage - 6;
      for (let dy = -core; dy <= core; dy++) for (let dx = -core; dx <= core; dx++) {
        if (dx * dx + dy * dy <= core * core && rnd() > 0.25) ink(7 + dx, 7 + dy, 175);
      }
    }
  };
}

// ============================================================================ furniture & families
//
// Native-resolution ports of the tiles that used to be painted in 16x16 TextureAtlas space and
// nearest-upscaled into the tile: at TILE_PX=64 that upscale put 4x4 texel blocks next to fully
// native terrain tiles. Every painter below works in the same normalised 16-grid units the
// originals were drawn in (rectZ multiplies by K), so proportions are preserved while edges land
// on physical pixels. Claims live here now; TextureAtlas keeps only `white`.

const shadeRGB = (col: RGB, f: number): RGB => [Math.min(255, col[0] * f), Math.min(255, col[1] * f), Math.min(255, col[2] * f)];

/** inclusive rect in 16-grid units, scaled to physical pixels */
function rectZ(c: PainterCtx, x0: number, y0: number, x1: number, y1: number, col: RGB, a = 255): void {
  const xa = Math.round(x0 * K), xb = Math.round((x1 + 1) * K) - 1;
  const ya = Math.round(y0 * K), yb = Math.round((y1 + 1) * K) - 1;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) c.set(x, y, col, a);
}

/** per-pixel colour remap over existing (opaque) art */
function mapAll(c: PainterCtx, fn: (x: number, y: number, col: RGB) => RGB): void {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const p = c.get(x, y);
    if (p) c.set(x, y, fn(x, y, p));
  }
}
const shadeAll = (c: PainterCtx, f: number): void => mapAll(c, (_x, _y, col) => shadeRGB(col, f));

/** light top/left edge, dark bottom/right edge around a 16-grid rect (opaque art) */
function bevelRect(c: PainterCtx, x0: number, y0: number, x1: number, y1: number, lightF = 1.25, darkF = 0.72): void {
  const t = Math.max(1, Math.round(K / 2));
  const xa = Math.round(x0 * K), xb = Math.round((x1 + 1) * K) - 1;
  const ya = Math.round(y0 * K), yb = Math.round((y1 + 1) * K) - 1;
  mapAll(c, (x, y, col) => {
    if (x < xa || x > xb || y < ya || y > yb) return col;
    if (y < ya + t || x < xa + t) return shadeRGB(col, lightF);
    if (y > yb - t || x > xb - t) return shadeRGB(col, darkF);
    return col;
  });
}

/** sprinkled single pixels over opaque art; region is in 16-grid units */
function speckle(c: PainterCtx, col: RGB, p: number, salt: number, region?: [number, number, number, number]): void {
  const xa = region ? Math.round(region[0] * K) : 0, ya = region ? Math.round(region[1] * K) : 0;
  const xb = region ? Math.round((region[2] + 1) * K) - 1 : N - 1, yb = region ? Math.round((region[3] + 1) * K) - 1 : N - 1;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    if ((c.buf[(y * N + x) * 4 + 3] ?? 0) > 0 && c.rnd(x, y, salt) < p) c.set(x, y, col);
  }
}

type SpritePx = [number, number, number, number?];
function crossSprite(c: PainterCtx, fn: (x: number, y: number) => SpritePx | null): void {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = fn(x, y);
    if (px) c.set(x, y, [px[0], px[1], px[2]], px[3] ?? 255);
  }
}

/** light left/top rim, dark right rim on any opaque sprite (plants, torches) */
function spriteRim(c: PainterCtx, light = 1.12, dark = 0.78): void {
  const alpha = new Uint8Array(N * N);
  const col: RGB[] = [];
  for (let i = 0; i < N * N; i++) {
    alpha[i] = c.buf[i * 4 + 3] ?? 0;
    col.push([c.buf[i * 4] ?? 0, c.buf[i * 4 + 1] ?? 0, c.buf[i * 4 + 2] ?? 0]);
  }
  const open = (x: number, y: number) => alpha[(((y % N) + N) % N) * N + (((x % N) + N) % N)] === 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (!alpha[i]) continue;
    if (open(x - 1, y) || open(x, y - 1)) c.set(x, y, shadeRGB(col[i]!, light), alpha[i]);
    else if (open(x + 1, y)) c.set(x, y, shadeRGB(col[i]!, dark), alpha[i]);
  }
}

const OAKC = base(0x9c7a4a);
const CHEST_RAMP = buildRamp(base(0x8a5a2c), 6, LOW, HIGH, 8);
const BARREL_RAMP = buildRamp(base(0x8a6a3a), 6, LOW, HIGH, 8);
const SHUNT_RAMP = buildRamp(base(0x9a7a4a), 6, LOW, HIGH, 8);

function cobbleBase(c: PainterCtx, seed = 5): void {
  cobblePaint(c, { seed });
  shadeAll(c, 0.88);
}
function brickBase(c: PainterCtx): void {
  courses(c, RAMPS.stoneBricks, { seed: 8, bh: 4, bw: 8, mortar: 0.44 });
}
function voidBase(c: PainterCtx): void {
  mottle(c, buildRamp(base(0x3a2a52), 6, 0.30, 0.45, 4), { seed: 20, scale: 3 });
  speckle(c, base(0x6a4aa0), 0.06, 77);
}

// ------------------------------------------------------------------ colour families
// Wool, carpet and stained glass share one dye table across the three families, as they did in
// TextureAtlas. The region-based weave cells scale with K, so the cloth keeps its 16-grid
// proportions without the 4x4 texel blocks a nearest upscale produced.

const dyeRamp = (hexv: number, lo: number, hi: number, n: number): RGB[] =>
  Array.from({ length: n }, (_, i) => shadeRGB(base(hexv), lo + (hi - lo) * (i / (n - 1))));

function woolPaint(c: PainterCtx, hexv: number): void {
  // Woven texel checker with a wider value spread: vanilla wool's neighbour delta is ~9-11; the
  // old 0.93-1.08 palette measured 1-4 (a flat gradient). Sampled per texel.
  const pal = dyeRamp(hexv, 0.86, 1.12, 6);
  for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
    const k = (tx + ty) % 2;
    const n = Math.floor(cellNoise(tx / 2.2, ty / 2.2, 8, 41) * 3);
    const corner = (ty % 2 === 0 && tx % 2 === 0) ? 1 : 0;
    rectZ(c, tx, ty, tx, ty, pal[Math.min(5, n + k + corner)]!);
  }
}

/** Carpet: same cloth as wool seen from above, so finer and flatter. */
function carpetPaint(c: PainterCtx, hexv: number): void {
  const pal = dyeRamp(hexv, 0.88, 1.10, 5);
  for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
    const n = Math.floor(cellNoise(tx / 2, ty / 2, 8, 43) * 4);
    const band = (tx + ty) % 3 === 0 ? 1 : 0;
    rectZ(c, tx, ty, tx, ty, pal[Math.min(4, n + band)]!);
  }
}

/** Stained glass: flat tinted pane, lighter bevel, specular streaks; interior stays translucent. */
function stainedPaint(c: PainterCtx, hexv: number): void {
  const bcol = base(hexv);
  // Vanilla stained glass is the dye colour itself at low alpha (~130) inside a stronger
  // 1-texel frame -- dark dyes stay dark. Not a saturated opaque pane.
  const t = K;
  const per = Math.max(1, Math.round(N / (6 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (x < t || y < t) { c.set(x, y, shadeRGB(bcol, 1.35), 240); continue; }
    if (x >= N - t || y >= N - t) { c.set(x, y, shadeRGB(bcol, 0.72), 240); continue; }
    const s = x + y;
    if (((s >= 5 * K && s < 6 * K) && x < 10 * K) || ((s >= 19 * K && s < 20 * K) && x >= 9 * K)) { c.set(x, y, [255, 255, 255], 110); continue; }
    c.set(x, y, shadeRGB(bcol, 0.94 + valueNoise(Math.floor(x / K) / 6, Math.floor(y / K) / 6, per, 44) * 0.10), 130);
  }
}

const DYES: Record<string, number> = {
  white: 0xe9ecec, orange: 0xf07613, magenta: 0xbd44b3, light_blue: 0x3aafd9,
  yellow: 0xf8c627, lime: 0x70b919, pink: 0xed8dac, gray: 0x3e4447,
  light_gray: 0x8e8e86, cyan: 0x158991, purple: 0x792aac, blue: 0x35399d,
  brown: 0x724728, green: 0x546d1b, red: 0xa12722, black: 0x141519,
};

for (const [dyeKey, dyeHex] of Object.entries(DYES)) {
  PAINTERS['wool_' + dyeKey] = mk((c) => woolPaint(c, dyeHex));
  PAINTERS['carpet_' + dyeKey] = mk((c) => carpetPaint(c, dyeHex));
  PAINTERS['stained_glass_' + dyeKey] = mk((c) => stainedPaint(c, dyeHex));
}

export const PAINTER_COUNT = Object.keys(PAINTERS).length;
export { RAMPS };

/** paint one tile by name into `buf`; returns false if no painter exists for it */
export function paintTile(name: string, buf: Uint8Array | Uint8ClampedArray, seed = 1): boolean {
  const p = PAINTERS[name];
  if (!p) return false;
  buf.fill(0);
  const c = makeCtx(buf, seed);
  p.paint(c);
  return true;
}
