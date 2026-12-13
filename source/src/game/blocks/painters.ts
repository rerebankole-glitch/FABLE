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
      const hi = valueNoise(x / gsc, y / gsc, N, seed + 7);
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
function stony(c: PainterCtx, ramp: RGB[], opts: { seed?: number; cells?: number; crevice?: number; style?: 'soft' | 'scatter'; grain?: number } = {}): void {
  const { seed = 2, cells = 5, crevice = 1, style = STONE_STYLE, grain = 0.55 } = opts;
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
  const ncrev = Math.max(0.9, crevice * K * 0.55);

  // Cell centres, each with a small tone offset. The offsets are deliberately TINY (about one
  // ramp step): stones differ, they do not shout.
  const pts: { x: number; y: number; t: number }[] = [];
  for (let i = 0; i < ncells; i++) {
    pts.push({
      x: c.rnd(i, 0, seed) * N,
      y: c.rnd(0, i, seed) * N,
      t: (c.rnd(i, i, seed + 1) - 0.5) * 0.16,
    });
  }

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // broad drifts first - this is what stops the face reading as one flat colour
      let t = 0.44
        + (fbm(x, y, 2, seed + 40, 3) - 0.5) * 0.34
        + (fbm(x, y, 5, seed + 50, 2) - 0.5) * 0.16;

      // find the nearest and second-nearest cell, wrap-aware
      let bd = 1e9, sd = 1e9, own = 0;
      for (let i = 0; i < pts.length; i++) {
        const dx = Math.abs(x - pts[i].x); const ddx = Math.min(dx, N - dx);
        const dy = Math.abs(y - pts[i].y); const ddy = Math.min(dy, N - dy);
        const d = Math.hypot(ddx, ddy);
        if (d < bd) { sd = bd; bd = d; own = i; } else if (d < sd) sd = d;
      }
      t += pts[own].t;
      const edge = sd - bd;

      // Hairline joints. The darker line is only ~18% of the ramp, and it is one pixel of a wider
      // soft gradient rather than a black outline, which is the whole difference.
      if (edge < ncrev) t -= 0.17 * (1 - edge / ncrev);
      // the pixel just inside a joint catches a little light, as on a rounded stone
      else if (edge < ncrev + 1.4 * K) t += 0.045;

      // top-left light, gentler than before
      t += (1 - (x + y) / (2 * (N - 1))) * 0.06;
      c.set(x, y, toneAt(ramp, t));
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
      const qx = Math.floor(x / cell) * cell, qy = Math.floor(y / cell) * cell;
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
    plankTone.push(0.62 + c.rnd(r, 0, seed) * 0.28);
    plankSeed.push(Math.floor(c.rnd(0, r, seed + 1) * 1000));
    seam.push(Math.floor(c.rnd(r, 7, seed + 2) * N));
  }
  for (let y = 0; y < N; y++) {
    const r = Math.floor(y / rowH), ly = y % rowH;
    for (let x = 0; x < N; x++) {
      let t = plankTone[r];
      // long grain: stretched noise along the plank direction
      const grain = valueNoise(x / (0.62 * K), y / (5.5 * K), N, plankSeed[r]);
      t += (grain - 0.5) * 0.30;
      // The fine term was 0.07, which is less than one ramp step at 32px and so contributed nothing
      // to the neighbour delta -- planks measured 11.7 against a reference 13.2 while the *coarse*
      // grain was already the right shape. Only the pixel-scale term is lifted; the stretched grain
      // term above is deliberately left alone because wood grain should stay smooth ALONG the plank
      // and only break up ACROSS it.
      t += (c.rnd(x, y, plankSeed[r]) - 0.5) * 0.20;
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

/** log bark: deep vertical grooves, per-column tone, high contrast */
function barky(c: PainterCtx, ramp: RGB[], opts: { seed?: number; tinted?: boolean } = {}): void {
  const { seed = 4, tinted = false } = opts;
  const a = tinted ? TINT : 255;
  const col: number[] = [];
  for (let x = 0; x < N; x++) col.push(0.34 + c.rnd(x, 0, seed) * 0.44);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let t = col[x];
      t += (valueNoise(x / (1.7 * K), y / (4.2 * K), N, seed + 3) - 0.5) * 0.28;
      // groove: a near-black channel one pixel wide, with a lit lip beside it
      if (c.rnd(x, 0, seed + 5) > (N > 16 ? 0.80 : 0.76)) t -= 0.44;
      else if (c.rnd(x - 1, 0, seed + 5) > 0.80) t += 0.10;
      t += (c.rnd(x, y, seed + 8) - 0.5) * 0.10;
      c.set(x, y, toneAt(ramp, t), a);
    }
  }
}

/** log end: concentric rings, off-centre, with a dark heartwood core */
function rings(c: PainterCtx, ramp: RGB[], opts: { seed?: number } = {}): void {
  const { seed = 6 } = opts;
  const cx = (7 + c.rnd(1, 1, seed) * 2) * K, cy = (7 + c.rnd(2, 2, seed) * 2) * K;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x - cx, dy = (y - cy) * 0.92;
      const d = Math.hypot(dx, dy);
      const ring = Math.sin(d * (1.85 / K) * (N / 16) * 1 + c.rnd(Math.floor(d), 0, seed) * 0.4) * 0.5 + 0.5;
      let t = 0.30 + ring * 0.52;
      if (d < 1.6 * K) t -= 0.28;                       // heartwood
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
  const cells = 8;
  const CL = N / cells;
  const on: boolean[] = [];
  for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    on.push(c.rnd(cx, cy, seed) > cut);
  }
  const isOn = (cx: number, cy: number) => on[(((cy % cells) + cells) % cells) * cells + (((cx % cells) + cells) % cells)];

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cx = Math.floor(x / CL), cy = Math.floor(y / CL);
      const lx = x % CL, ly = y % CL;
      let t = 0.46 + c.rnd(cx, cy, seed + 1) * 0.34;
      if (isOn(cx, cy)) {
        // lit top-left edge of the clump
        if (lx === 0 && ly === 0) t += 0.30;
        else if (lx === 0 || ly === 0) t += 0.14;
        // dark bottom-right border, where a clump overlaps the one behind it
        if (lx === CL - 1 || ly === CL - 1) t -= 0.34;
        // a clump that has an empty neighbour below is self-shadowed
        if (!isOn(cx, cy + 1) && ly === CL - 1) t -= 0.18;
      } else {
        // The gaps between clumps are shadowed canopy, not sky: a transparent 4x4 cell read as a
        // sieve once the tile moved to 32px. The actual cut-outs are carved below, small and few.
        t -= 0.30;
      }
      t += (c.rnd(x, y, seed + 2) - 0.5) * 0.12;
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
    if (c.rnd(i, i, seed) > 0.45) c.clear(x + 1, y);
    if (c.rnd(i, i, seed + 9) > 0.55) c.clear(x, y + 1);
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
export const STONE_STYLE: 'soft' | 'scatter' = 'scatter';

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
const LOW = 0.36, HIGH = 0.28;

const RAMPS = {
  stone: buildRamp(base(0x7d7d84), 24, LOW, HIGH, 3),
  deepStone: buildRamp(base(0x4a4a52), 24, 0.26, 0.44, 3),
  dirt: buildRamp(base(0x795334), 6, LOW, HIGH, 9),
  grass: buildRamp(base(0x8f8f8f), 6, LOW, HIGH, 0),
  // Sand uses its own, much tighter ramp ends than everything else. The shared LOW/HIGH (0.36/0.28)
  // are tuned for rock, and applying them to sand gives a beach whose darkest grain is 24% below its
  // lightest -- which is what put the speckles back. Real sand is one tone with faint grain.
  // The ramp was (0.93, 0.06) -- a shadow end that only darkened by 7% and a highlight that mixed 6%
  // toward white. That is not a ramp, it is one colour with rounding error: measured std 1.2 and
  // neighbour delta 0.9, where real sand carries visible tan grain. Widened to a real range; sand is
  // still the *lowest-contrast* material (it is a smooth dune, not soil), just no longer flat.
  sand: buildRamp(base(0xcbb38a), 8, 0.74, 0.20, 7),
  redSand: buildRamp(base(0xb26a3c), 5, LOW, HIGH, 8),
  gravel: buildRamp(base(0x8a8580), 6, LOW, HIGH, 4),
  clay: buildRamp(base(0xa0a49a), 5, LOW, HIGH, 3),
  mud: buildRamp(base(0x4d5355), 6, LOW, HIGH, 4),
  snow: buildRamp(base(0xeef4fb), 4, LOW, HIGH, 2),
  ice: buildRamp(base(0x9fc4e4), 5, LOW, HIGH, 2),
  packedIce: buildRamp(base(0x86b0d6), 5, LOW, HIGH, 2),
  terracotta: buildRamp(base(0xb86d4f), 6, LOW, HIGH, 10),
  bedrock: buildRamp(base(0x53534f), 6, LOW, HIGH, 3),
  sandstone: buildRamp(base(0xd4c894), 5, LOW, HIGH, 6),
  bricks: buildRamp(base(0x9a5040), 5, LOW, HIGH, 10),
  stoneBricks: buildRamp(base(0x8c8c8c), 14, LOW, HIGH, 3),
  oak: buildRamp(base(0xa8804c), 6, LOW, HIGH, 10),
  oakBark: buildRamp(base(0x8a6a3c), 6, LOW, HIGH, 9),
  birch: buildRamp(base(0xd8d2c0), 5, LOW, HIGH, 4),
  birchBark: buildRamp(base(0xd6d3c8), 5, LOW, HIGH, 4),
  spruce: buildRamp(base(0x7c5a34), 6, LOW, HIGH, 9),
  spruceBark: buildRamp(base(0x5c4220), 6, LOW, HIGH, 8),
  dark: buildRamp(base(0x54371c), 6, LOW, HIGH, 9),
  darkBark: buildRamp(base(0x3e2a16), 6, LOW, HIGH, 8),
  leaves: buildRamp(base(0x8f8f8f), 6, LOW, HIGH, 0),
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
  stone: mk((c) => stony(c, RAMPS.stone, { cells: 5 })),
  deep_stone: mk((c) => stony(c, RAMPS.deepStone, { cells: 6, seed: 12 })),
  cobblestone: mk((c) => {
    stony(c, RAMPS.cobble, { cells: 8, seed: 21, crevice: 1.15 });
    // moss creeping out of the mortar
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(c.rnd(i, 0, 31) * N), y = Math.floor(c.rnd(0, i, 32) * N);
      if (c.tone(x, y) < 0.30) c.set(x, y, toneAt(RAMPS.mossy, 0.55 + c.rnd(x, y, 3) * 0.3));
    }
  }),
  mossy_cobblestone: mk((c) => {
    stony(c, RAMPS.cobble, { cells: 8, seed: 22, crevice: 1.1 });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (valueNoise(x / 3.2, y / 3.2, 5, 44) > 0.52 && c.rnd(x, y, 5) > 0.30) {
        c.set(x, y, toneAt(RAMPS.mossy, 0.34 + c.rnd(x, y, 6) * 0.5));
      }
    }
  }),
  stone_bricks: mk((c) => courses(c, RAMPS.stoneBricks, { bh: 8, bw: 8, mortar: 0.44 })),
  bricks: mk((c) => courses(c, RAMPS.bricks, { bh: 4, bw: 8, mortar: 0.46, seed: 15 })),
  bedrock: mk((c) => stony(c, RAMPS.bedrock, { cells: 9, seed: 17, crevice: 1.3 })),
  // deepslate is the one stone that is *darker* than stone but should not be *flatter*: measured at
  // std 0.036 it sat just under the 0.038 floor that separates a surface from a flat fill. Same
  // stone recipe, slightly stronger grain, so it keeps stone's quiet-rock character at a lower value.
  voidstone: mk((c) => stony(c, RAMPS.deepStone, { cells: 7, seed: 19, crevice: 1.0, grain: 0.72 })),
  hellstone: mk((c) => { stony(c, RAMPS.bricks, { cells: 5, seed: 23 }); }),
  terracotta: mk((c) => {
    courses(c, buildRamp(base(0xa2543a), 6, 0.34, 0.50, 10), { bh: 8, bw: 16, mortar: 0.42, seed: 25 });
    // fired-clay streaking
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = valueNoise(x / 1.3, y / 4.5, N, 26);
      if (n > 0.72) c.set(x, y, shade(c.get(x, y) ?? [0, 0, 0], 0.88));
      else if (n < 0.24) c.set(x, y, shade(c.get(x, y) ?? [0, 0, 0], 1.10));
    }
  }),

  // ---------------------------------------------------------------- soil
  dirt: mk((c) => {
    // matches the reference dirt crop: per-pixel, flat-coloured, tight value band, with the
    // occasional embedded pebble drawn in a cool grey so it separates from the warm soil
    scatter(c, RAMPS.dirt, { seed: 31, period: 3, spread: 1.62, bias: 0.04, cell: 2 });
    const pebble = buildRamp(base(0x9aa0a6), 4, 0.62, 0.20, 2);
    for (let i = 0; i < 4; i++) {
      const x = Math.floor(c.rnd(i, 7, 133) * N), y = Math.floor(c.rnd(7, i, 134) * N);
      c.set(x, y, toneAt(pebble, 0.5));
    }
  }),
  grass_top: mk((c) => {
    // Per-pixel lawn, matching the reference: dense two-tone speckle with a slow drift so it does
    // not read as uniform noise. The earlier version drew blades, which was the wrong language -
    // the reference grass is a flat speckled field with no visible individual blade.
    scatter(c, RAMPS.grass, { seed: 32, period: 3, spread: 1.30, bias: 0.07, cell: 2, tinted: true });
    for (let i = 0; i < N * 2; i++) {
      const x = Math.floor(c.rnd(i, 2, 121) * N), y = Math.floor(c.rnd(2, i, 122) * N);
      c.set(x, y, toneAt(RAMPS.grass, 0.86), TINT); // occasional sunlit blade tip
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
    scatter(ctx, RAMPS.dirt, { seed: 33, period: 3, spread: 1.62, bias: 0.04, cell: 2 });
    // then the grass skirt, with a ragged lower edge rather than a straight line
    for (let x = 0; x < N; x++) {
      const drop = 3 + Math.floor(hash01(x, 0, 77) * 2.6);
      for (let y = 0; y < drop; y++) {
        const t = 0.34 + valueNoise(x / 1.8, y / 1.8, N, 78) * 0.46 + (y < 1 ? 0.14 : 0);
        ctx.set(x, y, toneAt(RAMPS.grass, t), TINT);
      }
    }
  }),
  snow_grass_side: mk((c) => {
    mottle(c, RAMPS.dirt, { seed: 34, scale: 2.4, lumps: 4 });
    for (let x = 0; x < N; x++) {
      const drop = 3 + Math.floor(hash01(x, 1, 79) * 2.6);
      for (let y = 0; y < drop; y++) c.set(x, y, toneAt(RAMPS.snow, 0.52 + valueNoise(x / 1.6, y / 1.6, N, 80) * 0.34));
    }
  }),
  snow: mk((c) => mottle(c, RAMPS.snow, { seed: 35, scale: 3.0, lumps: 2, grain: 0.08 })),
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
        if (hash01(x, y, 137) > 0.94) {
          const px = c.get(x, y);
          if (px) c.set(x, y, shade(px, 0.965));
        }
      }
    }
  }),
  red_sand: mk((c) => {
    scatter(c, RAMPS.redSand, { seed: 37, period: 4, spread: 0.95, bias: 0.10, cell: 1 });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (hash01(x, y, 138) > 0.94) c.set(x, y, toneAt(RAMPS.redSand, 0.30));
    }
  }),
  gravel: mk((c) => grained(c, RAMPS.gravel, { cell: 2, seed: 38, contrast: 1.2 })),
  clay: mk((c) => mottle(c, RAMPS.clay, { seed: 39, scale: 3.0, lumps: 3, grain: 0.12 })),
  mud: mk((c) => grained(c, RAMPS.mud, { cell: 2, seed: 40, contrast: 0.9 })),
  sandstone_top: mk((c) => mottle(c, RAMPS.sandstone, { seed: 41, scale: 3.2, lumps: 2, grain: 0.08 })),
  sandstone_side: mk((c) => courses(c, RAMPS.sandstone, { bh: 5, bw: 16, mortar: 0.34, seed: 42 })),
  farmland: mk((c) => {
    mottle(c, RAMPS.dirt, { seed: 43, scale: 2.4, lumps: 3 });
    for (let y = 3; y < N; y += 5) for (let x = 0; x < N; x++) c.set(x, y, shade(c.get(x, y) ?? [0, 0, 0], 0.66));
  }),

  // ---------------------------------------------------------------- liquids
  water: mk((c) => {
    // Water reads best when the *structure* is a calm, slightly rippled plane rather than a busy
    // wave field, and the colour is a clean mid-blue. The previous version mixed two sine trains of
    // different periods, which produced interference banding - visible as diagonal stripes that
    // repeated every tile. One long swell plus a little fine ripple gives a surface that stays calm
    // and tiles without a visible seam.
    const r = buildRamp(base(0x3f7fc4), 6, 0.40, 0.30, 4);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const swell = valueNoise(x / 7.0, y / 7.0, Math.max(2, Math.round(N / 7)), 51);
        const ripple = valueNoise(x / 2.4, y / 2.4, Math.max(3, Math.round(N / 2.4)), 52);
        let t = 0.52 + (swell - 0.5) * 0.20 + (ripple - 0.5) * 0.10;
        // sparse crests: only where the swell peaks, so highlights stay as accents
        if (swell > 0.78 && ripple > 0.62) t += 0.20;
        c.set(x, y, toneAt(r, t), 168);
      }
    }
  }),
  lava: mk((c) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = valueNoise(x / 2.6, y / 2.6, 6, 52) * 0.6 + valueNoise(x / 1.2, y / 1.2, N, 53) * 0.4;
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
  packed_ice: mk((c) => grained(c, RAMPS.packedIce, { cell: 2, seed: 56, contrast: 0.7 })),

  // ---------------------------------------------------------------- wood
  oak_planks: mk((c) => planky(c, RAMPS.oak)),
  birch_planks: mk((c) => planky(c, RAMPS.birch, { seed: 61 })),
  spruce_planks: mk((c) => planky(c, RAMPS.spruce, { seed: 62 })),
  dark_planks: mk((c) => planky(c, RAMPS.dark, { seed: 63 })),
  oak_log: mk((c) => barky(c, RAMPS.oakBark)),
  birch_log: mk((c) => {
    barky(c, RAMPS.birchBark, { seed: 64 });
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
  oak_log_top: mk((c) => rings(c, RAMPS.oakBark, { seed: 74 })),
  birch_log_top: mk((c) => rings(c, RAMPS.birch, { seed: 75 })),
  spruce_log_top: mk((c) => rings(c, RAMPS.spruce, { seed: 76 })),
  dark_log_top: mk((c) => rings(c, RAMPS.dark, { seed: 77 })),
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
  birch_leaves: mk((c) => leafy(c, buildRamp(base(0xa4a4a4), 6, LOW, HIGH, 0), { seed: 82, cut: 0.16, holes: 9 })),
  spruce_leaves: mk((c) => leafy(c, buildRamp(base(0x8a8a8a), 6, LOW, HIGH, 0), { seed: 83, cut: 0.04, holes: 6 })),
  dark_leaves: mk((c) => leafy(c, buildRamp(base(0x7e7e7e), 6, LOW, HIGH, 0), { seed: 84, cut: 0.03, holes: 5 })),

  // ---------------------------------------------------------------- ores
  coal_ore: mk((c) => ore(c, RAMPS.stone, RAMPS.coal, { seed: 90, blobs: 4, size: 2.0 })),
  iron_ore: mk((c) => ore(c, RAMPS.stone, RAMPS.iron, { seed: 91, blobs: 4, size: 1.9 })),
  gold_ore: mk((c) => ore(c, RAMPS.stone, RAMPS.gold, { seed: 92, blobs: 4, size: 1.9 })),
  copper_ore: mk((c) => ore(c, RAMPS.stone, buildRamp(base(0xc0743c), 5, LOW, HIGH, 10), { seed: 93, blobs: 4, size: 1.9 })),
  ember_ore: mk((c) => ore(c, RAMPS.deepStone, RAMPS.ember, { seed: 94, blobs: 5, size: 1.8 })),
  crystal_ore: mk((c) => ore(c, RAMPS.deepStone, RAMPS.crystal, { seed: 95, blobs: 5, size: 1.8 })),
};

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
