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
      // low-frequency lumps give the material a sense of body
      const lo = valueNoise(x / sc, y / sc, Math.max(1, Math.round(N / sc)), seed);
      // high-frequency grain breaks up banding without becoming per-pixel static
      const hi = cellNoise(x / gsc, y / gsc, N, seed + 7);
      let t = 0.30 + lo * 0.62 + (hi - 0.5) * grain;
      if (c.rnd(x, y, 3) < grainP) t += (c.rnd(x, y, 4) - 0.5) * grain * 1.7;
      // top-left light
      t += (1 - (x + y) / (2 * (N - 1))) * 0.10;
      if (lumps > 0) {
        for (let i = 0; i < lumps; i++) {
          const cx = c.rnd(i, 0, 11) * N, cy = c.rnd(0, i, 12) * N;
          const dx = Math.min(Math.abs(x - cx), N - Math.abs(x - cx));
          const dy = Math.min(Math.abs(y - cy), N - Math.abs(y - cy));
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
      t += (c.rnd(x, y, seed + 3) - 0.5) * 0.10;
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
    let t = 0.56
      + (fbm(x, y, 2, seed + 40, 3) - 0.5) * 0.55 * spread
      + (fbm(x, y, 6, seed + 50, 2) - 0.5) * 0.5 * spread;
    const b = valueNoise(x / (6 * K), y / (6 * K), perB, seed + 60);
    if (b > 0.70) t -= (b - 0.70) * 0.65 * spread;
    const l = valueNoise(x / (4 * K) + 9, y / (4 * K), perL, seed + 70);
    if (l > 0.74) t += (l - 0.74) * 0.45 * spread;
    t += (c.rnd(x, y, seed + 5) - 0.5) * 0.10;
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
  const palette: RGB[] = [base(0x6f6a66), base(0x8a8580), base(0x9a8d78), base(0x7d6c5c), base(0xa79e93), base(0x5d5a57)];
  const cell = 2.3 * K;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    let best = 1e9, bid = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cxr = gx + i, cyr = gy + j;
      const pxp = (cxr + 0.5 + (hash01(cxr, cyr, seed + 1) - 0.5) * 0.8) * cell;
      const pyp = (cyr + 0.5 + (hash01(cxr, cyr, seed + 2) - 0.5) * 0.8) * cell;
      const d = (x - pxp) * (x - pxp) + (y - pyp) * (y - pyp);
      if (d < best) { best = d; bid = hash01(cxr, cyr, seed + 3); }
    }
    const pi = Math.min(palette.length - 1, Math.floor(bid * palette.length));
    const dnorm = Math.min(1, Math.sqrt(best) / cell);
    const dome = 1.06 - dnorm * 0.16 + (c.rnd(x, y, seed + 7) - 0.5) * 0.07;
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
  const per = Math.max(1, Math.ceil(N / (2.6 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let n = valueNoise(x / (2.6 * K), y / (2.6 * K), per, seed + 21) * 0.72
      + valueNoise(x / (1.1 * K), y / (1.1 * K), N, seed + 22) * 0.28;
    n = Math.round(n * 4) / 4; // posterize: flat masses, hard borders
    const t = n < 0.28 ? 0.02 : n < 0.5 ? 0.28 : n < 0.72 ? 0.62 : 0.97;
    c.set(x, y, toneAt(RAMPS.bedrock, t));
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
  const grid = 5;
  const cell = N / grid;
  const perW = Math.max(1, Math.round(N / (5 * K)));
  const perG = Math.max(1, Math.round(N / (1.6 * K)));
  const perM = Math.max(1, Math.round(N / (3 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wx = x + (valueNoise(x / (5 * K), y / (5 * K), perW, seed + 31) - 0.5) * 2.0 * K;
    const wy = y + (valueNoise(x / (5 * K) + 7, y / (5 * K), perW, seed + 32) - 0.5) * 2.0 * K;
    const gx = Math.floor(wx / cell), gy = Math.floor(wy / cell);
    const id = (((gx % grid) + grid) % grid) + (((gy % grid) + grid) % grid) * grid;
    const u = (wx - gx * cell) / cell - 0.5 + (c.rnd(id, 0, seed) - 0.5) * 0.22;
    const v = (wy - gy * cell) / cell - 0.5 + (c.rnd(0, id, seed) - 0.5) * 0.22;
    const ex = 2.1 + c.rnd(id, 1, seed) * 1.1;
    const sc = 0.86 + c.rnd(id, 3, seed) * 0.26; // per-stone size variance widens/narrows the mortar
    const q = Math.pow(Math.abs(u) * 2 / sc, ex) + Math.pow(Math.abs(v) * 2 / sc, ex);
    const grainN = valueNoise(x / (1.6 * K), y / (1.6 * K), perG, seed + 40);
    if (q < 1) {
      const stoneTone = 0.40 + c.rnd(id, 2, seed) * 0.30;
      const t = stoneTone + (1 - q) * 0.16 + (grainN - 0.5) * 0.14 + (u < 0 && v < 0 ? 0.03 : 0);
      c.set(x, y, toneAt(RAMPS.cobble, t));
    } else {
      if (mossy && q < 1.7 && valueNoise(x / (3 * K), y / (3 * K), perM, seed + 44) > 0.42 && c.rnd(x, y, 5) > 0.32) {
        c.set(x, y, toneAt(RAMPS.mossy, 0.34 + c.rnd(x, y, 6) * 0.5));
        continue;
      }
      c.set(x, y, toneAt(RAMPS.cobble, 0.10 + grainN * 0.12));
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
      // long grain: stretched noise along the plank direction
      const grain = cellNoise(x / (0.62 * K), y / (5.5 * K), N, plankSeed[r]);
      t += (grain - 0.5) * 0.30;
      // The fine term was 0.07, which is less than one ramp step at 32px and so contributed nothing
      // to the neighbour delta -- planks measured 11.7 against a reference 13.2 while the *coarse*
      // grain was already the right shape. Only the pixel-scale term is lifted; the stretched grain
      // term above is deliberately left alone because wood grain should stay smooth ALONG the plank
      // and only break up ACROSS it.
      t += (c.rnd(x, y, plankSeed[r]) - 0.5) * 0.10;
      // thin dark seam at the bottom of each plank, bright lip just above it
      if (ly >= rowH - 1) t -= 0.52;
      else if (ly === rowH - 2) t += 0.10;
      // top edge of the plank catches light
      if (ly === 0) t += 0.13;
      // vertical butt joint, one per plank, staggered
      const dx = Math.abs(x - seam[r]) % N;
      if (dx === 0 || dx === 1) t -= 0.40;
      else if (dx === 2) t += 0.07;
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
      const u = x / K + (valueNoise(x / (2 * K), y / (5 * K), perW, seed + 3) - 0.5) * 1.1;
      const band = Math.floor(u / 2.5);
      let t = 0.29 + hash01(band, 0, seed + 5) * 0.40;
      const frac = u / 2.5 - band;
      if (frac < 0.16) t -= 0.34 * (1 - frac / 0.16) + 0.06;
      else if (frac < 0.30) t += 0.07;
      if (frac < 0.22 && hash01(band, Math.floor(y / (3 * K)), seed + 9) > 0.72) t -= 0.22;
      t += (valueNoise(x / (1.2 * K), y / (3 * K), N, seed + 11) - 0.5) * 0.18;
      t += (c.rnd(x, y, seed + 8) - 0.5) * 0.08;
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
function rings(c: PainterCtx, ramp: RGB[], opts: { seed?: number; amp?: number } = {}): void {
  const { seed = 6 } = opts;
  const cx = (7 + c.rnd(1, 1, seed) * 2) * K, cy = (7 + c.rnd(2, 2, seed) * 2) * K;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x - cx, dy = (y - cy) * 0.92;
      const d0 = Math.hypot(dx, dy);
      // wobble the radius with a smooth field so the rings wander like growth rings instead of
      // printing a perfect bullseye
      const d = d0 + (valueNoise(x / (3 * K), y / (3 * K), Math.max(1, Math.round(N / (3 * K))), seed + 7) - 0.5) * 3.4 * K;
      const ring = Math.sin(d * (1.85 / K) * (N / 16) * 1 + c.rnd(Math.floor(Math.max(0, d0)), 0, seed) * 0.4) * 0.5 + 0.5;
      let t = 0.36 + ring * (opts.amp ?? 0.42);
      if (d < 1.1 * K) t -= 0.10;                       // heartwood
      t += (c.rnd(x, y, seed + 2) - 0.5) * 0.08;
      // bark ring around the outside
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 6.6 * K) t -= 0.30;
      c.set(x, y, toneAt(ramp, t));
    }
  }
}

/** leaves: a lattice of distinct clumps with shadow gaps, not a mass.
 *  The trick that made this read was not tone range but *borders*: every clump gets a dark 1px
 *  edge on its bottom-right and a lit 1px edge on its top-left, so the eye separates them even
 *  when the whole tile is nearly one value. */
function leafy(c: PainterCtx, ramp: RGB[], opts: { seed?: number; tinted?: boolean; cut?: number; holes?: number } = {}): void {
  const { seed = 7, tinted = true, cut = 0.16, holes = 6 } = opts;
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
      const jx = Math.floor(x + (valueNoise(x / (3 * K), y / (3 * K), 16, seed + 9) - 0.5) * CL * 1.7);
      const jy = Math.floor(y + (valueNoise(x / (3 * K) + 7, y / (3 * K), 16, seed + 10) - 0.5) * CL * 1.7);
      const cx = Math.floor(jx / CL), cy = Math.floor(jy / CL);
      const lx = ((jx % CL) + CL) % CL, ly = ((jy % CL) + CL) % CL;
      let t = 0.50 + c.rnd(cx, cy, seed + 1) * 0.42;
      if (isOn(cx, cy)) {
        // lit top-left edge of the clump
        if (lx === 0 && ly === 0) t += 0.22;
        else if (lx === 0 || ly === 0) t += 0.09;
        // dark bottom-right border, where a clump overlaps the one behind it
        if (lx === CL - 1 || ly === CL - 1) t -= 0.24;
        // a clump that has an empty neighbour below is self-shadowed
        if (!isOn(cx, cy + 1) && ly === CL - 1) t -= 0.12;
      } else {
        // The gaps between clumps are shadowed canopy, not sky: a transparent 4x4 cell read as a
        // sieve once the tile moved to 32px. The actual cut-outs are carved below, small and few.
        t -= 0.15;
      }
      t += (c.rnd(x, y, seed + 2) - 0.5) * 0.07;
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
function courses(c: PainterCtx, ramp: RGB[], opts: { seed?: number; bh?: number; bw?: number; mortar?: number } = {}): void {
  const { seed = 8, bh: bh0 = 4, bw: bw0 = 8, mortar = 0.40 } = opts;
  const bh = Math.round(bh0 * K), bw = Math.round(bw0 * K);
  for (let y = 0; y < N; y++) {
    const row = Math.floor(y / bh), ly = y % bh;
    const off = (row % 2) * (bw / 2);
    for (let x = 0; x < N; x++) {
      const bx = Math.floor(((x + off) % N) / bw);
      let t = 0.46 + c.rnd(bx, row, seed) * 0.30;
      t += (valueNoise(x / 1.9, y / 1.9, N, seed + 3) - 0.5) * 0.20;
      if (ly === bh - 1 || ((x + off) % bw) === bw - 1) t -= mortar;
      else if (ly === 0) t += 0.10;
      t += (c.rnd(x, y, seed + 4) - 0.5) * 0.07;
      c.set(x, y, toneAt(ramp, t));
    }
  }
}

/** ore: stone body plus a mineral blob with a bright core and dark outline */
function ore(c: PainterCtx, stoneRamp: RGB[], oreRamp: RGB[], opts: { seed?: number; blobs?: number; size?: number } = {}): void {
  const { seed = 9, blobs = 4, size: size0 = 1.9 } = opts;
  const size = size0 * K;
  stony(c, stoneRamp, { seed: seed + 11, cells: 4 });
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < blobs; i++) pts.push({ x: (2 + c.rnd(i, 1, seed) * 12) * K, y: (2 + c.rnd(1, i, seed) * 12) * K });
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let best = 1e9;
      for (const p of pts) best = Math.min(best, Math.hypot(x - p.x, y - p.y));
      if (best < size) {
        // a lit top-left facet and a hot specular pixel give the blob volume; a flat fill made
        // ores look like stickers
        const core = best < size * 0.34;
        const lit = (x - y) < 0;
        let t = core ? 1.0 : (lit ? 0.72 : 0.40) + c.rnd(x, y, seed) * 0.12;
        if (core && c.rnd(x, y, seed + 4) > 0.6) t = 1.0;
        c.set(x, y, toneAt(oreRamp, t));
      } else if (best < size + 0.9) {
        // dark rim so the mineral separates from the rock rather than floating on it
        const prev = c.get(x, y);
        if (prev) c.set(x, y, shade(prev, 0.62));
      }
    }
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
  stone: buildRamp(base(0x7f7f7f), 6, 0.13, 0.13, 3),
  deepStone: buildRamp(base(0x4a4a52), 24, 0.26, 0.44, 3),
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
  redSand: buildRamp(base(0xa85f30), 5, LOW, HIGH, 8),
  gravel: buildRamp(base(0x8a8580), 6, LOW, HIGH, 4),
  clay: buildRamp(base(0xa0a49a), 5, LOW, HIGH, 3),
  mud: buildRamp(base(0x38342f), 6, LOW, HIGH, 4),
  snow: buildRamp(base(0xf6fafc), 4, 0.92, 0.03, 2),
  ice: buildRamp(base(0x8fb4e8), 5, LOW, HIGH, 2),
  packedIce: buildRamp(base(0x8ab2e8), 5, LOW, HIGH, 2),
  terracotta: buildRamp(base(0xb86d4f), 6, LOW, HIGH, 10),
  bedrock: buildRamp(base(0x4c4c4a), 5, 0.72, 0.62, 3),
  sandstone: buildRamp(base(0xd4c894), 5, LOW, HIGH, 6),
  bricks: buildRamp(base(0x9a5040), 5, LOW, HIGH, 10),
  stoneBricks: buildRamp(base(0x8c8c8c), 14, LOW, HIGH, 3),
  oak: buildRamp(base(0xab8850), 6, LOW, HIGH, 10),
  oakBark: buildRamp(base(0x785a31), 6, LOW, HIGH, 9),
  birch: buildRamp(base(0xc2b69c), 5, LOW, HIGH, 4),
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
  stone: mk((c) => rockField(c, RAMPS.stone, { seed: 2, spread: 0.68 })),
  deep_stone: mk((c) => rockField(c, RAMPS.deepStone, { seed: 12, spread: 0.68 })),
  cobblestone: mk((c) => cobblePaint(c, { seed: 21 })),
  mossy_cobblestone: mk((c) => { cobblePaint(c, { seed: 22, mossy: true }); shadeAll(c, 0.87); }),
  stone_bricks: mk((c) => courses(c, RAMPS.stoneBricks, { bh: 4, bw: 8, mortar: 0.44, seed: 9 })),
  bricks: mk((c) => courses(c, RAMPS.bricks, { bh: 4, bw: 8, mortar: 0.46, seed: 15 })),
  bedrock: mk((c) => bedrockPaint(c)),
  // deepslate is the one stone that is *darker* than stone but should not be *flatter*: measured at
  // std 0.036 it sat just under the 0.038 floor that separates a surface from a flat fill. Same
  // stone recipe, slightly stronger grain, so it keeps stone's quiet-rock character at a lower value.
  voidstone: mk((c) => rockField(c, RAMPS.deepStone, { seed: 19, spread: 0.5 })),
  hellstone: mk((c) => rockField(c, RAMPS.bricks, { seed: 23, spread: 0.6 })),
  terracotta: mk((c) => {
    // Vanilla terracotta is a flat fired-clay face with faint streaking (measured std 0.006 --
    // nearly uniform). The old painter ran brick courses under it, which vanilla does not have on
    // this block: measured std 0.059, ten times the source, and the courses read as bricks.
    mottle(c, buildRamp(base(0x9a5f45), 6, 0.10, 0.10, 10), { seed: 25, scale: 2.6, lumps: 2, grain: 0.02 });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = valueNoise(x / 1.3, y / 4.5, N, 26);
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
      for (let y = Math.floor(cyp - ry - 1); y <= Math.ceil(cyp + ry + 1); y++) {
        for (let x = Math.floor(cxp - rx - 1); x <= Math.ceil(cxp + rx + 1); x++) {
          const dx = (x - cxp) / rx, dy = (y - cyp) / ry;
          const d2 = dx * dx + dy * dy;
          if (d2 > 1) continue;
          const tt = cbase + (0.5 - dy) * 0.26 * (1 - d2 * 0.4);
          c.set(((x % N) + N) % N, ((y % N) + N) % N, toneAt(RAMPS.dirt, tt));
        }
      }
    }
    const pebble = buildRamp(base(0x9aa0a6), 4, 0.62, 0.20, 2);
    for (let i = 0; i < 4; i++) {
      const x = Math.floor(c.rnd(i, 7, 133) * N), y = Math.floor(c.rnd(7, i, 134) * N);
      c.set(x, y, toneAt(pebble, 0.5));
    }
  }),
  grass_top: mk((c) => {
    // Speckled lawn base, then sparse blade clusters (short bright strokes with a darker
    // companion stroke): at 16px vanilla grass is speckle with bright blade-tip pixels, and at
    // 64px the clusters are what stops a close-up face reading as television static.
    scatter(c, RAMPS.grass, { seed: 32, period: 3, spread: 0.90, bias: 0.10, cell: 2, tinted: true });
    for (let i = 0; i < N * 2; i++) {
      const x = Math.floor(c.rnd(i, 2, 121) * N), y = Math.floor(c.rnd(2, i, 122) * N);
      c.set(x, y, toneAt(RAMPS.grass, 0.86), TINT); // occasional sunlit blade tip
    }
    // blade clusters: a few dozen short strokes, roughly half sunlit, half in shade
    for (let i = 0; i < 70; i++) {
      const bx = Math.floor(c.rnd(i, 5, 131) * N), by = Math.floor(c.rnd(5, i, 132) * N);
      const len = 3 + Math.floor(c.rnd(i, 9, 133) * 5) * Math.max(1, Math.round(K / 2));
      const bt = c.rnd(i, 3, 134) > 0.45 ? 0.78 : 0.46;
      for (let s = 0; s < len; s++) {
        const yy = by - s;
        if (yy < 0) break;
        c.set(bx, yy, toneAt(RAMPS.grass, bt), TINT);
        if (s < len / 2) c.set(bx + 1, yy, toneAt(RAMPS.grass, bt - 0.12), TINT);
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
    scatter(ctx, RAMPS.dirt, { seed: 33, period: 3, spread: 1.30, bias: 0.0, cell: 2 });
    // then the grass skirt, with a ragged lower edge rather than a straight line: 3-5 texels
    // deep, the vanilla grass-block fringe (at the old 32px tile size a 3px skirt read as a
    // thin green stripe over plain dirt).
    for (let x = 0; x < N; x++) {
      // smooth noise depth (neighbours differ by a pixel or two, never a sawtooth step), with
      // an occasional longer tooth of turf hanging down
      let depth = Math.round((2.4 + valueNoise(x / (2.6 * K), 0, 32, 77) * 1.8) * K);
      if (hash01(x, 9, 77) > 0.88) depth += Math.round(K * 1.4);
      for (let y = 0; y < depth && y < N; y++) {
        let t = 0.46 + valueNoise(x / 1.8, y / 1.8, N, 78) * 0.42;
        if (y > depth - 3) t -= 0.16; // shadowed lower edge of the skirt
        ctx.set(x, y, toneAt(RAMPS.grass, t), TINT);
      }
    }
  }),
  snow_grass_side: mk((c) => {
    mottle(c, RAMPS.dirt, { seed: 34, scale: 2.4, lumps: 4 });
    for (let x = 0; x < N; x++) {
      const depth = Math.round((3.0 + valueNoise(x / (2.6 * K), 0, 32, 79) * 1.0) * K);
      for (let y = 0; y < depth && y < N; y++) {
        let t = 0.52 + valueNoise(x / 1.6, y / 1.6, N, 80) * 0.34;
        if (y > depth - 3) t -= 0.14;
        c.set(x, y, toneAt(RAMPS.snow, t));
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
    scatter(c, RAMPS.sand, { seed: 36, period: 4, spread: 0.62, bias: 0.06, cell: 1, grain: 0.85 });
    // "A few slightly coarser grains" used to be `toneAt(RAMPS.sand, 0.30)` on 6% of pixels -- a
    // tone from the deep-shadow end of the ramp stamped onto a beach. Measured, the darkest grain
    // sat 45% below the mean and was scattered over a third of the tile once the quantiser's own
    // dark end was counted, which is what read as fly specks. Grain that is 4% darker than its
    // neighbours is invisible as structure but still breaks the uniformity.
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        const px = c.get(x, y);
        if (!px) continue;
        const h = hash01(x, y, 137);
        if (h > 0.88) c.set(x, y, shade(px, 0.90));
        else if (h > 0.80) c.set(x, y, shade(px, 1.05));
      }
    }
  }),
  red_sand: mk((c) => {
    scatter(c, RAMPS.redSand, { seed: 37, period: 4, spread: 0.50, bias: 0.0, cell: 1 });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (hash01(x, y, 138) > 0.97) c.set(x, y, toneAt(RAMPS.redSand, 0.38));
    }
  }),
  gravel: mk((c) => gravelPaint(c)),
  clay: mk((c) => mottle(c, RAMPS.clay, { seed: 39, scale: 3.0, lumps: 3, grain: 0.05 })),
  mud: mk((c) => grained(c, RAMPS.mud, { cell: 2, seed: 40, contrast: 0.22 })),
  sandstone_top: mk((c) => mottle(c, RAMPS.sandstone, { seed: 41, scale: 3.2, lumps: 2, grain: 0.08 })),
  sandstone_side: mk((c) => courses(c, RAMPS.sandstone, { bh: 5, bw: 16, mortar: 0.34, seed: 42 })),
  farmland: mk((c) => {
    mottle(c, RAMPS.dirt, { seed: 43, scale: 2.4, lumps: 3 });
    const furrow = Math.max(2, Math.round(2.5 * K));
    for (let y = Math.round(1.5 * K); y < N; y += furrow) for (let x = 0; x < N; x++) c.set(x, y, shade(c.get(x, y) ?? [0, 0, 0], 0.66));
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
        const swell = valueNoise(x / (7.0 * K), y / (7.0 * K), Math.max(2, Math.round(N / (7 * K))), 51);
        const ripple = valueNoise(x / (2.4 * K), y / (2.4 * K), Math.max(3, Math.round(N / (2.4 * K))), 52);
        let t = 0.52 + (swell - 0.5) * 0.20 + (ripple - 0.5) * 0.10;
        // sparse crests: only where the swell peaks, so highlights stay as accents
        if (swell > 0.78 && ripple > 0.62) t += 0.20;
        c.set(x, y, toneAt(r, t), 168);
      }
    }
  }),
  lava: mk((c) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = valueNoise(x / (2.6 * K), y / (2.6 * K), 6, 52) * 0.6 + valueNoise(x / (1.2 * K), y / (1.2 * K), N, 53) * 0.4;
      c.set(x, y, toneAt(buildRamp(base(0xe2561a), 6, LOW, HIGH, 16), n));
    }
  }),
  ice: mk((c) => {
    mottle(c, RAMPS.ice, { seed: 54, scale: 3.6, lumps: 2, grain: 0.07 });
    for (let i = 0; i < 5; i++) {
      const x0 = Math.floor(c.rnd(i, 3, 55) * N);
      for (let y = 0; y < N; y++) {
        const x = (x0 + Math.floor(y * 0.5)) % N;
        c.set(x, y, shade(c.get(x, y) ?? [0, 0, 0], 1.14));
      }
    }
  }),
  packed_ice: mk((c) => grained(c, RAMPS.packedIce, { cell: 2, seed: 56, contrast: 0.18 })),

  // ---------------------------------------------------------------- wood
  oak_planks: mk((c) => planky(c, RAMPS.oak)),
  birch_planks: mk((c) => planky(c, RAMPS.birch, { seed: 61 })),
  spruce_planks: mk((c) => planky(c, RAMPS.spruce, { seed: 62 })),
  dark_planks: mk((c) => planky(c, RAMPS.dark, { seed: 63 })),
  oak_log: mk((c) => barky(c, RAMPS.oakBark)),
  birch_log: mk((c) => {
    barky(c, RAMPS.birchBark, { seed: 64, plain: true });
    // birch's dark lenticels
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(c.rnd(i, 5, 65) * N), y = Math.floor(c.rnd(5, i, 66) * N);
      const w = 1 + Math.floor(c.rnd(i, i, 67) * 2);
      for (let k = 0; k < w; k++) c.set(x + k, y, shade(c.get(x + k, y) ?? [0, 0, 0], 0.34));
    }
  }),
  spruce_log: mk((c) => barky(c, RAMPS.spruceBark, { seed: 68 })),
  dark_log: mk((c) => barky(c, RAMPS.darkBark, { seed: 69 })),
  stripped_log: mk((c) => {
    const r = RAMPS.oak;
    for (let x = 0; x < N; x++) {
      const colTone = 0.42 + c.rnd(x, 0, 70) * 0.34;
      for (let y = 0; y < N; y++) {
        let t = colTone + (valueNoise(x / 1.1, y / 6, N, 71) - 0.5) * 0.22;
        if (c.rnd(x, 0, 72) > 0.86) t -= 0.28;
        c.set(x, y, toneAt(r, t));
      }
    }
  }),
  stripped_log_top: mk((c) => rings(c, RAMPS.oak, { seed: 73 })),
  oak_log_top: mk((c) => rings(c, RAMPS.oak, { seed: 74 })),
  birch_log_top: mk((c) => rings(c, buildRamp(base(0xcfc7ae), 5, LOW, HIGH, 4), { seed: 75 })),
  spruce_log_top: mk((c) => rings(c, RAMPS.spruce, { seed: 76 })),
  dark_log_top: mk((c) => rings(c, buildRamp(base(0x40301c), 6, LOW, HIGH, 9), { seed: 77, amp: 0.18 })),
  oak_leaves: mk((c) => {
    // Reference oak leaves are a dense speckle of dark and light greens with small holes, NOT the
    // clump lattice tried earlier - that read as a tiled pattern. Holes are sparse and irregular.
    scatter(c, RAMPS.leaves, { seed: 81, period: 4, spread: 1.5, cell: 2, tinted: true });
    // A handful of 1-2px gaps, not a 7%-of-the-tile speckle: `set(..., 0)` used to be a no-op,
    // which is why this tile had no holes at all despite the code looking like it carved them.
    leafGaps(c, 91, 9);
    // deepen the holes' rims so the canopy has depth
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (c.get(x, y) && c.rnd(x, y, 92) > 0.86) c.set(x, y, toneAt(RAMPS.leaves, 0.22), TINT);
      }
    }
  }),
  birch_leaves: mk((c) => leafy(c, buildRamp(base(0xb8b8b8), 6, LOW, HIGH, 0), { seed: 82, cut: 0.16, holes: 9 })),
  spruce_leaves: mk((c) => leafy(c, buildRamp(base(0xa0a0a0), 6, LOW, HIGH, 0), { seed: 83, cut: 0.04, holes: 6 })),
  dark_leaves: mk((c) => leafy(c, buildRamp(base(0x929292), 6, LOW, HIGH, 0), { seed: 84, cut: 0.03, holes: 5 })),

  // ---------------------------------------------------------------- ores
  coal_ore: mk((c) => ore(c, RAMPS.stone, RAMPS.coal, { seed: 90, blobs: 4, size: 2.0 })),
  iron_ore: mk((c) => ore(c, RAMPS.stone, RAMPS.iron, { seed: 91, blobs: 4, size: 1.9 })),
  gold_ore: mk((c) => ore(c, RAMPS.stone, RAMPS.gold, { seed: 92, blobs: 4, size: 1.9 })),
  copper_ore: mk((c) => ore(c, RAMPS.stone, buildRamp(base(0xc0743c), 5, LOW, HIGH, 10), { seed: 93, blobs: 4, size: 1.9 })),
  ember_ore: mk((c) => ore(c, RAMPS.deepStone, RAMPS.ember, { seed: 94, blobs: 5, size: 1.8 })),
  crystal_ore: mk((c) => ore(c, RAMPS.deepStone, RAMPS.crystal, { seed: 95, blobs: 5, size: 1.8 })),
  // ---------------------------------------------------------- furniture & functional tiles
  glass: mk((c) => {
    const t = Math.max(1, Math.round(K / 2));
    const frame = base(0xb7cfd3);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (x < t || y < t || x >= N - t || y >= N - t) c.set(x, y, frame);
      else { const s = x + y; if (((s >= 5 * K && s < 5 * K + t) && x < 10 * K) || ((s >= 19 * K && s < 19 * K + t) && x >= 9 * K)) c.set(x, y, [255, 255, 255], 175); }
    }
  }),
  wool: mk((c) => woolPaint(c, 0xe9ecec)),
  lumen: mk((c) => {
    mottle(c, dyeRamp(0xb8862c, 0.72, 1.04, 5), { seed: 3, scale: 3 });
    const glow = [base(0xd8a83a), base(0xf2cc5a), base(0xfff0a8)];
    for (let i = 0; i < 6; i++) {
      const lx = c.rnd(i, 0, 11) * N, ly = c.rnd(0, i, 12) * N;
      const r = (1.5 + c.rnd(i, 0, 13)) * K * 0.8;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - lx, y - ly);
        if (d <= r) c.set(x, y, glow[d < r * 0.45 ? 2 : d < r * 0.75 ? 1 : 0]!);
      }
      c.set(Math.round(lx), Math.round(ly), base(0xfffbe0));
    }
  }),
  crafting_table_top: mk((c) => {
    // Vanilla top (measured: mean #78492a, the darkest wood face): a screwed-down frame around a
    // 3x3 grid of slightly varied cells with dark grooves -- NOT planks. The old painter ran
    // planky() underneath, so plank seams fought the grid lines all over the face.
    const frame = shadeRGB(OAKC, 0.50), frameLite = shadeRGB(OAKC, 0.82), groove = base(0x3d2817);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = Math.floor((x / K) / 5.33), v = Math.floor((y / K) / 5.33);
      let t = 0.30 + hash01(u, v, 651) * 0.26;
      t += (valueNoise(x / (1.4 * K), y / (1.4 * K), N, 652) - 0.5) * 0.14;
      t += (c.rnd(x, y, 653) - 0.5) * 0.08;
      c.set(x, y, toneAt(RAMPS.oak, t));
    }
    rectZ(c, 0, 0, 15, 1, frame); rectZ(c, 0, 14, 15, 15, frame);
    rectZ(c, 0, 0, 1, 15, frame); rectZ(c, 14, 0, 15, 15, frame);
    rectZ(c, 2, 2, 13, 2, frameLite); rectZ(c, 2, 13, 13, 13, frameLite);
    rectZ(c, 2, 2, 2, 13, frameLite); rectZ(c, 13, 2, 13, 13, frameLite);
    for (const v of [5, 10]) {
      rectZ(c, v, 2, v, 13, groove); rectZ(c, 2, v, 13, v, groove);
      rectZ(c, v + 1, 2, v + 1, 13, shadeRGB(OAKC, 1.05)); rectZ(c, 2, v + 1, 13, v + 1, shadeRGB(OAKC, 1.05));
    }
  }),
  crafting_table_side: mk((c) => {
    planky(c, RAMPS.oak, { seed: 66 });
    shadeAll(c, 0.82);
    // The vanilla side hangs tools on the planks -- a hammer left, a saw right, near-silhouette.
    // Ours were small grey rectangles floating on too-light planks (measured +0.117 lum).
    const dark = base(0x4a3320);
    rectZ(c, 0, 0, 15, 1, shadeRGB(OAKC, 0.62));
    rectZ(c, 0, 2, 15, 2, shadeRGB(OAKC, 0.95));
    rectZ(c, 3, 4, 6, 5, base(0xb8b8b8)); rectZ(c, 3, 4, 6, 4, base(0xd8d8d8));
    rectZ(c, 4, 6, 5, 12, dark);
    rectZ(c, 9, 4, 13, 5, base(0xa8a8a8)); rectZ(c, 9, 4, 13, 4, base(0xc8c8c8));
    rectZ(c, 9, 6, 10, 9, dark);
    rectZ(c, 11, 6, 13, 8, dark);
  }),
  furnace_side: mk((c) => { cobblePaint(c, { seed: 9 }); shadeAll(c, 0.94); }),
  furnace_front: mk((c) => {
    cobbleBase(c); shadeAll(c, 0.88);
    // Vanilla mouth is wide and tall (measured std 0.209 needs the black area): it starts under a
    // lit stone lip, sides fall straight, floor catches a faint bounce. The old 8x7 hole was less
    // than half the vanilla area.
    const g = (v: number): RGB => [v, v, v];
    rectZ(c, 3, 8, 12, 14, g(10));
    rectZ(c, 4, 7, 11, 7, g(16));
    rectZ(c, 3, 8, 12, 8, g(34));
    rectZ(c, 3, 14, 12, 14, g(44));
    rectZ(c, 3, 8, 3, 13, g(44));
    rectZ(c, 12, 8, 12, 13, g(44));
    rectZ(c, 3, 7, 12, 7, g(118));
    rectZ(c, 2, 7, 2, 14, g(118));
    rectZ(c, 13, 7, 13, 14, g(96));
    rectZ(c, 3, 15, 12, 15, g(84));
  }),
  furnace_front_lit: mk((c) => {
    cobbleBase(c); shadeAll(c, 0.88);
    const g = (v: number): RGB => [v, v, v];
    rectZ(c, 3, 8, 12, 14, g(10));
    rectZ(c, 3, 7, 12, 7, g(118));
    rectZ(c, 2, 7, 2, 14, g(118));
    const hot = base(0xff6a00), hotTop = base(0xffe066);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / K, v = y / K;
      if (u >= 4 && u <= 11 && v >= 9 && v <= 14 && c.rnd(x, y, 21) > 0.12) {
        const f = Math.min(1, c.rnd(x, y, 22) + (14 - v) * 0.1);
        c.set(x, y, [hot[0] + (hotTop[0] - hot[0]) * f, hot[1] + (hotTop[1] - hot[1]) * f, hot[2] + (hotTop[2] - hot[2]) * f]);
      }
    }
  }),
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
    rectZ(c, 5, 7, 10, 15, base(0xffd870));
    rectZ(c, 6, 8, 9, 14, base(0xfff0b0));
    const iron = base(0x3a3a44);
    rectZ(c, 5, 7, 10, 7, iron); rectZ(c, 5, 15, 10, 15, iron);
    rectZ(c, 5, 7, 5, 15, iron); rectZ(c, 10, 7, 10, 15, iron);
    rectZ(c, 5, 11, 10, 11, iron);
    rectZ(c, 7, 4, 8, 6, iron);
    rectZ(c, 7, 12, 8, 13, base(0xffffff));
  }),
  ladder: mk((c) => {
    rectZ(c, 1, 0, 2, 15, base(0x8a6a3a));
    rectZ(c, 13, 0, 14, 15, base(0x8a6a3a));
    rectZ(c, 1, 0, 1, 15, base(0xa48050));
    rectZ(c, 13, 0, 13, 15, base(0xa48050));
    for (let v = 1; v < 16; v += 4) {
      rectZ(c, 1, v, 14, v + 1, base(0xa07a44));
      rectZ(c, 1, v, 14, v, base(0xb89058));
    }
  }),
  door_top: mk((c) => {
    planky(c, RAMPS.oak, { seed: 69 });
    const s06 = shadeRGB(OAKC, 0.6), s062 = shadeRGB(OAKC, 0.62);
    rectZ(c, 0, 0, 15, 0, s06); rectZ(c, 0, 0, 0, 15, s06); rectZ(c, 15, 0, 15, 15, s06);
    rectZ(c, 5, 3, 10, 8, s06);
    rectZ(c, 6, 4, 9, 7, base(0xbfe8ff));
    rectZ(c, 6, 4, 6, 4, base(0xffffff));
    rectZ(c, 7, 5, 7, 5, base(0xe8f8ff));
    rectZ(c, 9, 7, 9, 7, base(0x9fd4ee));
    rectZ(c, 8, 4, 8, 7, s062);
    rectZ(c, 6, 6, 9, 6, s062);
    rectZ(c, 0, 11, 2, 12, shadeRGB(OAKC, 0.5));
  }),
  door_bottom: mk((c) => {
    planky(c, RAMPS.oak, { seed: 69 });
    const s06 = shadeRGB(OAKC, 0.6);
    rectZ(c, 0, 15, 15, 15, s06); rectZ(c, 0, 0, 0, 15, s06); rectZ(c, 15, 0, 15, 15, s06);
    rectZ(c, 4, 4, 11, 12, shadeRGB(OAKC, 0.62));
    rectZ(c, 5, 5, 10, 11, shadeRGB(OAKC, 0.82));
    rectZ(c, 5, 5, 10, 5, shadeRGB(OAKC, 1.08));
    rectZ(c, 10, 5, 10, 11, shadeRGB(OAKC, 0.68));
    rectZ(c, 12, 2, 13, 4, base(0x8f8f98));
    rectZ(c, 12, 2, 12, 2, base(0xe8e8ee));
    rectZ(c, 13, 3, 13, 3, base(0x55555e));
    rectZ(c, 0, 3, 2, 4, shadeRGB(OAKC, 0.5));
    rectZ(c, 0, 12, 2, 13, shadeRGB(OAKC, 0.5));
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
      const f = 0.85 + (xm === 0 ? -0.18 : xm === 1 ? 0.08 : 0) + c.rnd(x, y, 26) * 0.1;
      c.set(x, y, shadeRGB(wood, f));
    }
    rectZ(c, 0, 2, 15, 3, base(0x4a4a50)); rectZ(c, 0, 2, 15, 2, base(0x6a6a72));
    rectZ(c, 0, 12, 15, 13, base(0x4a4a50)); rectZ(c, 0, 12, 15, 12, base(0x6a6a72));
  }),
  barrel_top: mk((c) => {
    planky(c, BARREL_RAMP, { seed: 71 });
    const cx = (N - 1) / 2, iron = base(0x4a4a50);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - cx, y - cx);
      if (d > 6.5 * K && d < 7.6 * K) c.set(x, y, iron);
    }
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
    for (let i = 0; i < 4; i++) {
      const dir = i % 2 ? 1 : -1;
      for (let s = 0; s < 8; s++) {
        const x16 = 7 + dir * s, y16 = 14 - i * 2 - Math.floor(s * 0.7);
        rectZ(c, x16, y16, x16, y16, gr(130 + Math.floor(c.rnd(s, i, 61) * 70)), TINT);
        if (s % 2) rectZ(c, x16, y16 - 1, x16, y16 - 1, gr(170), TINT);
      }
    }
    rectZ(c, 7, 4, 8, 15, gr(120), TINT);
    rectZ(c, 7, 4, 7, 15, gr(150), TINT);
  }),
  flower_red: mk((c) => flowerPaint(c, 0xd83030, 0x2a2a2a)),
  flower_yellow: mk((c) => flowerPaint(c, 0xf2d843, 0xc88a20)),
  flower_blue: mk((c) => flowerPaint(c, 0x4a70e0, 0xf0e060)),
  mushroom_brown: mk((c) => mushroomPaint(c, 0x8a6a4a, false)),
  mushroom_red: mk((c) => mushroomPaint(c, 0xd03030, true)),
  dead_bush: mk((c) => {
    const w = Math.max(2, Math.round(K)), x0 = Math.round(N / 2 - w / 2);
    crossSprite(c, (x, y) => {
      const u = x / K, v = y / K;
      if (x >= x0 && x < x0 + w && v >= 8) return base(0x7a5a2a);
      if (Math.abs(u - 7.5) < (14 - v) * 0.9 && v > 2 && v < 12 && c.rnd(x, y, 63) > 0.72) return base(0x8a6a3a);
      return null;
    });
    spriteRim(c);
  }),
  cactus_side: mk((c) => {
    const green = base(0x59822d);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = Math.floor(x / K);
      if (xm < 1 || xm > 14) continue;
      const f = (xm % 4 === 2 ? 0.78 : xm % 4 === 3 ? 1.08 : 1) + (c.rnd(x, y, 31) > 0.92 ? 0.3 : 0) + c.rnd(x, y, 32) * 0.06;
      c.set(x, y, shadeRGB(green, f));
    }
  }),
  cactus_top: mk((c) => {
    const green = base(0x59822d), edge = base(0x33511a);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = Math.floor(x / K), ym = Math.floor(y / K);
      if (xm < 1 || xm > 14 || ym < 1 || ym > 14) c.set(x, y, edge);
      else c.set(x, y, shadeRGB(green, 0.9 + c.rnd(x, y, 33) * 0.15));
    }
  }),
  reeds: mk((c) => {
    crossSprite(c, (x, y) => {
      const u = Math.floor(x / K), v = Math.floor(y / K);
      if (u >= 6 && u <= 9) return shadeRGB(base(0x9ac86a), (v % 5 === 0 ? 0.75 : 1) + c.rnd(x, y, 64) * 0.1);
      return null;
    });
    spriteRim(c);
  }),
  wheat_0: mk((c) => cropPaint(c, 0, 3, 0x6fbf4a)),
  wheat_1: mk((c) => cropPaint(c, 1, 3, 0x7fc04a)),
  wheat_2: mk((c) => cropPaint(c, 2, 3, 0xa8b848)),
  wheat_3: mk((c) => cropPaint(c, 3, 3, 0xc8a840, 0xe8c860)),
  carrot_0: mk((c) => cropPaint(c, 0, 2, 0x4faa3a)),
  carrot_1: mk((c) => cropPaint(c, 1, 2, 0x4faa3a)),
  carrot_2: mk((c) => {
    cropPaint(c, 2, 2, 0x3f9a30);
    for (let gx = 2; gx < 15; gx += 4) {
      rectZ(c, gx, 14, gx + 1, 15, base(0xf08030));
      rectZ(c, gx, 14, gx, 14, base(0xffa050));
    }
  }),
  potato_0: mk((c) => cropPaint(c, 0, 2, 0x5fa04a)),
  potato_1: mk((c) => cropPaint(c, 1, 2, 0x5fa04a)),
  potato_2: mk((c) => {
    cropPaint(c, 2, 2, 0x4f9040);
    for (let gx = 3; gx < 15; gx += 5) {
      rectZ(c, gx, 13, gx + 1, 14, base(0xd8b060));
      rectZ(c, gx, 13, gx, 13, base(0xe8c880));
    }
  }),
  pumpkin_side: mk((c) => {
    const orange = base(0xd67a1a), edge = base(0xa85a10);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = Math.floor(x / K), ym = Math.floor(y / K);
      if (ym < 1 || ym > 14) { c.set(x, y, edge); continue; }
      const f = (xm % 5 === 0 ? 0.72 : xm % 5 === 1 ? 1.1 : 1) + c.rnd(x, y, 34) * 0.08;
      c.set(x, y, shadeRGB(orange, f));
    }
  }),
  pumpkin_top: mk((c) => {
    const orange = base(0xd67a1a), stem = base(0x5a8a2a);
    const cx = (N - 1) / 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (Math.abs(x - cx) < 1.5 * K && Math.abs(y - cx) < 1.5 * K) { c.set(x, y, stem); continue; }
      const f = (Math.hypot(x - cx, y - cx) > 7 * K ? 0.78 : 1) + c.rnd(x, y, 35) * 0.08;
      c.set(x, y, shadeRGB(orange, f));
    }
  }),
  melon_side: mk((c) => {
    const green = base(0x6fae4a);
    const per = Math.max(1, Math.round(N / (2.6 * K)));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const f = (cellNoise(x / (2.6 * K), y / (1.1 * K), per, 36) > 0.5 ? 0.66 : 1.06) + c.rnd(x, y, 37) * 0.08;
      c.set(x, y, shadeRGB(green, f));
    }
  }),
  melon_top: mk((c) => {
    const green = base(0x6fae4a);
    const per = Math.max(1, Math.round(N / (2.6 * K)));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const f = (cellNoise(y / (2.6 * K), x / (1.1 * K), per, 36) > 0.5 ? 0.66 : 1.06) + c.rnd(x, y, 37) * 0.08;
      c.set(x, y, shadeRGB(green, f));
    }
  }),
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
    const deep = base(0x5a1a9a), bright = base(0xc06aff);
    const per = Math.max(1, Math.round(N / (2 * K)));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = cellNoise(x / (2 * K), y / (2 * K), per, 35);
      c.set(x, y, [deep[0] + (bright[0] - deep[0]) * t, deep[1] + (bright[1] - deep[1]) * t, deep[2] + (bright[2] - deep[2]) * t], 200);
    }
  }),
  oak_sapling: mk((c) => saplingPaint(c, 0x6a4f2c, 0x4d9a34, false)),
  birch_sapling: mk((c) => saplingPaint(c, 0xd8d0c0, 0x74b34a, false)),
  spruce_sapling: mk((c) => saplingPaint(c, 0x4a3320, 0x2f6b3a, true)),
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
  const w = Math.max(1, Math.round(K / 2));
  for (let i = 0; i < 10; i++) {
    const gx = 1 + Math.floor(c.rnd(i, 0, 51) * 14);
    const x0 = Math.round(gx * K);
    const h16 = 6 + Math.floor(c.rnd(i, 0, 52) * 9);
    const tone = 130 + Math.floor(c.rnd(i, 0, 53) * 70);
    const leanDir = i % 2 === 0 ? 1 : -1;
    for (let yy = N - 1; yy >= N - Math.round(h16 * K); yy--) {
      const v = yy / K;
      const lean = v < 15 - h16 + 3 ? leanDir * K : 0;
      const t = Math.max(0, Math.min(255, v > 15 - h16 + 2 ? tone - 20 : tone + 30));
      for (let j = 0; j < w; j++) c.set(x0 + lean + j, yy, [t, t, t], TINT);
    }
  }
}

function flowerPaint(c: PainterCtx, petalHex: number, centerHex: number): void {
  const petal = base(petalHex), center = base(centerHex);
  const w = Math.max(2, Math.round(K));
  const x0 = Math.round(N / 2 - w / 2);
  crossSprite(c, (x, y) => {
    const u = x / K, v = y / K;
    const dx = u - 7.5, dy = v - 5;
    const d = dx * dx + dy * dy;
    if (d < 2.2) return center;
    if (d < 9.5 && !(Math.abs(dx) > 1.6 && Math.abs(dy) > 1.6)) return shadeRGB(petal, dy < 0 || dx < 0 ? 1.08 : 0.86);
    if (x >= x0 && x < x0 + w && v >= 8) return x < N / 2 ? base(0x4a9a34) : base(0x387a26);
    if (u >= 5 && u < 7 && Math.floor(v) === 12) return base(0x4a9a30);
    if (Math.floor(u) === 5 && Math.floor(v) === 11) return base(0x5aaa3a);
    if (u >= 9 && u < 11 && Math.floor(v) === 10) return base(0x4a9a30);
    if (Math.floor(u) === 10 && Math.floor(v) === 9) return base(0x5aaa3a);
    return null;
  });
  spriteRim(c, 1.15, 0.8);
}

function mushroomPaint(c: PainterCtx, capHex: number, dots: boolean): void {
  const cap = base(capHex);
  const w = Math.max(2, Math.round(K));
  const x0 = Math.round(N / 2 - w / 2);
  crossSprite(c, (x, y) => {
    const u = x / K, v = y / K;
    if (x >= x0 && x < x0 + w && v >= 9) return x < N / 2 ? base(0xe0d0b0) : base(0xb8a888);
    const iu = Math.floor(u), iv = Math.floor(v);
    if (iv >= 5 && iv <= 9 && iu >= 4 && iu <= 11 && !(iv === 5 && (iu < 6 || iu > 9))) {
      if (dots && c.rnd(x, y, 36) > 0.8) return [245, 245, 245];
      return shadeRGB(cap, iv <= 6 ? 1.1 : iv >= 9 ? 0.72 : 0.92);
    }
    return null;
  });
  spriteRim(c);
}

function cropPaint(c: PainterCtx, stage: number, max: number, colorHex: number, ripeHex?: number): void {
  const col = base(colorHex);
  const h16 = 4 + Math.round((stage / max) * 10);
  const w = Math.max(1, Math.round(K / 2));
  for (let i = 0; i < 6; i++) {
    const gx = 1 + i * 2 + Math.floor(c.rnd(i, 0, 71 + stage) * 2);
    const cx = Math.round(gx * K);
    const hh = Math.round((h16 - Math.floor(c.rnd(i, 0, 72 + stage) * 3)) * K);
    for (let yy = N - 1; yy >= N - hh; yy--) {
      for (let j = 0; j < w; j++) c.set(cx + j, yy, shadeRGB(col, 0.8 + c.rnd(cx + j, yy, 73 + stage) * 0.4));
    }
    if (ripeHex !== undefined && stage === max) {
      const ripe = base(ripeHex);
      const yTop = N - hh;
      for (let yy = yTop - K; yy < yTop; yy++) for (let j = 0; j < w + 1; j++) {
        c.set(cx + j, yy, j === w ? shadeRGB(ripe, 0.85) : ripe);
      }
    }
  }
  spriteRim(c, 1.1, 0.82);
}

function saplingPaint(c: PainterCtx, trunkHex: number, leafHex: number, spruce: boolean): void {
  const trunk = base(trunkHex), leaf = base(leafHex);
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
    if (x >= x0 && x < x0 + w && v >= yTrunk) return trunk;
    for (const [tx0, ty0, tx1, ty1] of twigs) {
      const dx = tx1 - tx0, dy = ty1 - ty0;
      const len2 = dx * dx + dy * dy;
      const tt = Math.max(0, Math.min(1, ((u - tx0) * dx + (v - ty0) * dy) / len2));
      const px = tx0 + dx * tt, py = ty0 + dy * tt;
      if ((u - px) * (u - px) + (v - py) * (v - py) < 0.36) return trunk;
    }
    for (const [cu, cv, cr] of clusters) {
      const du = (u - cu) / cr, dv = (v - cv) / (cr * 0.82);
      if (du * du + dv * dv < 1 && c.rnd(x, y, 37) > 0.16) return shadeRGB(leaf, 0.78 + c.rnd(x, y, 38) * 0.45);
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
  const R = N - 1, k = K;
  let seed = 0x9e3779b9;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const ink = (x: number, y: number, a: number): void => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi > R || yi > R) return;
    if ((c.buf[(yi * N + xi) * 4 + 3] ?? 0) < a) c.set(xi, yi, [26, 24, 22], a);
  };
  const t = stage / 9;
  const fissure = (x0: number, y0: number, dir: number, len: number, alpha: number, wobble: number): void => {
    let x = x0, y = y0, a = dir;
    for (let i = 0; i < len; i++) {
      ink(x, y, alpha);
      a += (rnd() - 0.5) * wobble;
      x += Math.cos(a); y += Math.sin(a);
      if (x < -3 || y < -3 || x > R + 3 || y > R + 3) break;
    }
  };
  const arms = 5;
  for (let arm = 0; arm < arms; arm++) {
    const dir = (arm / arms) * Math.PI * 2 + 0.35 + rnd() * 0.5;
    const len = (2.2 + t * 15) * k;
    fissure(R / 2 + (rnd() - 0.5) * 2 * k, R / 2 + (rnd() - 0.5) * 2 * k, dir, len, 190, 0.45);
    if (stage >= 3 && rnd() < 0.75) {
      fissure(R / 2 + Math.cos(dir) * len * 0.5, R / 2 + Math.sin(dir) * len * 0.5, dir + (rnd() < 0.5 ? 0.8 : -0.8), len * (0.3 + t * 0.4), 150, 0.6);
    }
  }
  if (stage >= 5) {
    const n = Math.round((stage - 4) * 2 * k);
    for (let i = 0; i < n; i++) {
      const ang = rnd() * Math.PI * 2, rad = (1.5 + rnd() * 4.5) * k;
      fissure(R / 2 + Math.cos(ang) * rad, R / 2 + Math.sin(ang) * rad, ang + 1.57, (2 + rnd() * 3) * k, 140, 0.8);
    }
  }
  if (stage >= 7) {
    const core = Math.max(1, Math.round((stage - 6) * 1.2 * k));
    for (let dy = -core; dy <= core; dy++) for (let dx = -core; dx <= core; dx++) {
      if (dx * dx + dy * dy <= core * core && rnd() > 0.35) ink(R / 2 + dx, R / 2 + dy, 225);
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
  const pal = dyeRamp(hexv, 0.93, 1.08, 5);
  const cell = Math.max(2, Math.round(K));
  const per = Math.max(1, Math.round(N / (2.2 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (Math.floor(x / cell) + Math.floor(y / cell)) % 2;
    const n = Math.floor(cellNoise(x / (2.2 * K), y / (2.2 * K), per, 41) * 3);
    const corner = x % cell === 0 && y % cell === 0 ? 1 : 0;
    c.set(x, y, pal[Math.min(4, n + k + corner)]!);
  }
}

/** Carpet: same cloth as wool seen from above, so finer and flatter. */
function carpetPaint(c: PainterCtx, hexv: number): void {
  const pal = dyeRamp(hexv, 0.92, 1.06, 4);
  const per = Math.max(1, Math.round(N / (2 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = Math.floor(cellNoise(x / (2 * K), y / (2 * K), per, 43) * 4);
    const band = (x + y) % (3 * K) < K ? 1 : 0;
    c.set(x, y, pal[Math.min(3, n + band)]!);
  }
}

/** Stained glass: flat tinted pane, lighter bevel, specular streaks; interior stays translucent. */
function stainedPaint(c: PainterCtx, hexv: number): void {
  const bcol = base(hexv);
  const t = Math.max(1, Math.round(K / 2));
  const per = Math.max(1, Math.round(N / (6 * K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (x < t || y < t) { c.set(x, y, shadeRGB(bcol, 1.35)); continue; }
    if (x >= N - t || y >= N - t) { c.set(x, y, shadeRGB(bcol, 0.72)); continue; }
    const s = x + y;
    if (((s >= 5 * K && s < 5 * K + t) && x < 10 * K) || ((s >= 19 * K && s < 19 * K + t) && x >= 9 * K)) { c.set(x, y, [255, 255, 255], 175); continue; }
    c.set(x, y, shadeRGB(bcol, 0.96 + valueNoise(x / (6 * K), y / (6 * K), per, 44) * 0.08), 215);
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
