import * as THREE from 'three';
import { TILE_NAMES, ATLAS_COLS, ATLAS_ROWS, TILE_PX, T, type TileName } from './Tiles';
import { hash2, mulberry32 } from '../world/Noise';
import { paintTile } from './painters';
import { mcPaint } from './mcTiles';

type RGBA = [number, number, number, number];
type Painter = (ctx: PaintCtx) => void;

interface PaintCtx {
  set(x: number, y: number, c: number[]): void;
  get(x: number, y: number): RGBA;
  rnd(): number;
  hash(x: number, y: number): number;
  vn(x: number, y: number, scale: number, seed?: number): number;
  fill(c: number[]): void;
  noisy(base: number[], amt: number): void;
  each(fn: (x: number, y: number) => number[] | null): void;
  rect(x0: number, y0: number, x1: number, y1: number, c: number[]): void;
}

const TINT_A = 128;
// The hand-drawn painters below (and mcTiles) are authored on a 16x16 grid. They used to run
// with N = TILE_PX (32), so every feature drawn with literal 15-based coordinates (door window,
// chest latch, furnace mouth, glass border...) landed in the top-left quarter of the tile while
// the noise fills covered the rest. N is the painters' logical size; the atlas assembly below
// upscales their 16x16 result 2x nearest into the 32px tile, like the 16px art it is.
const N = 16;
const PX = TILE_PX;

function hex(h: number, a = 255): RGBA {
  return [(h >> 16) & 255, (h >> 8) & 255, h & 255, a];
}
function shade(c: number[], f: number): number[] {
  return [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f), c[3] ?? 255];
}
function mix(a: number[], b: number[], t: number): number[] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, (a[3] ?? 255) + ((b[3] ?? 255) - (a[3] ?? 255)) * t];
}
const gray = (v: number, a = 255): RGBA => [v, v, v, a];

function makeCtx(tile: Uint8ClampedArray, seed: number): PaintCtx {
  const rnd = mulberry32(seed);
  const set = (x: number, y: number, c: number[]) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = (y * N + x) * 4;
    tile[i] = c[0]; tile[i + 1] = c[1]; tile[i + 2] = c[2]; tile[i + 3] = c[3] ?? 255;
  };
  const get = (x: number, y: number): RGBA => {
    const i = (((y + N) % N) * N + ((x + N) % N)) * 4;
    return [tile[i], tile[i + 1], tile[i + 2], tile[i + 3]];
  };
  const hash = (x: number, y: number) => hash2(seed, x, y);
  const vn = (x: number, y: number, scale: number, s = 0) => {
    const fx = (x / scale), fy = (y / scale);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const cells = Math.max(1, Math.round(N / scale));
    const h = (a: number, b: number) => hash2(seed + s * 7919, ((a % cells) + cells) % cells, ((b % cells) + cells) % cells);
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * sx;
    const b = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
  const each = (fn: (x: number, y: number) => number[] | null) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = fn(x, y); if (c) set(x, y, c); }
  };
  return {
    set, get, rnd, hash, vn, each,
    fill: (c) => each(() => c),
    noisy: (base, amt) => each((x, y) => { const d = (hash(x, y) - 0.5) * 2 * amt; return [base[0] + d, base[1] + d, base[2] + d, base[3] ?? 255]; }),
    rect: (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c); },
  };
}

// ---------- painters ----------
// Pixel-art rules used below: every material is drawn from a small palette (5-7 shades of one base
// colour), noise is quantised into those shades so it forms soft blobs instead of per-pixel static, and
// every feature (plank, stone, brick, clod, gem) is bevelled: a lighter rim towards the top-left and a
// darker rim towards the bottom-right, which is what gives the tiles their painted, rounded look.

/** quantise 0..1 into n discrete steps (0..n-1) */
const q = (v: number, n: number): number => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
/** n shades of `base` from factor lo (darkest) to hi (brightest) */
const ramp = (base: number[], lo: number, hi: number, n: number): number[][] => Array.from({ length: n }, (_, i) => shade(base, lo + (hi - lo) * (i / (n - 1))));
/**
 * The 16 dye colours, in vanilla's order. Wool, stained glass and carpet all read from this one
 * table so the three families cannot drift apart.
 */
const DYE_RGB: Record<string, number> = {
  white: 0xe9ecec, orange: 0xf07613, magenta: 0xbd44b3, light_blue: 0x3aafd9,
  yellow: 0xf8c627, lime: 0x70b919, pink: 0xed8dac, gray: 0x3e4447,
  light_gray: 0x8e8e86, cyan: 0x158991, purple: 0x792aac, blue: 0x35399d,
  brown: 0x724728, green: 0x546d1b, red: 0xa12722, black: 0x141519,
};

/**
 * The wool weave. Vanilla's 16 wool tiles are the same cloth in 16 colours, so this is one
 * painter with a colour argument rather than 16 near-identical closures.
 * The odd/even offset gives the plain-weave checker; `vn` adds the fibre noise.
 */
/**
 * Stained glass. Vanilla's stained glass is a flat tinted pane with a lighter bevel and a couple of
 * specular streaks; it is not a texture with grain, so this deliberately does less than woolWeave.
 */
function stainedGlass(c: PaintCtx, base: number[]): void {
  const bevelTop = shade(base, 1.35), bevelBottom = shade(base, 0.72);
  c.each((x, y) => {
    if (x === 0 || y === 0) return [...bevelTop, 255];
    if (x === 15 || y === 15) return [...bevelBottom, 255];
    if (x + y === 5 || x + y === 6 || x + y === 19 || x + y === 20) return [255, 255, 255, 150];
    // interior is translucent, so a stained-glass window actually lets light through
    return [...shade(base, 0.96 + c.vn(x, y, 6) * 0.08), 215];
  });
}

/** Carpet. Same cloth as wool but seen from the top, so a finer, flatter weave. */
function carpetWeave(c: PaintCtx, base: number[]): void {
  const pal = ramp(base, 0.84, 1.02, 4);
  c.each((x, y) => pal[Math.min(3, q(c.vn(x, y, 5), 4) + (((x + y) % 3 === 0) ? 1 : 0))]);
}

function woolWeave(c: PaintCtx, base: number[]): void {
  const pal = ramp(base, 0.8, 1.04, 5);
  c.each((x, y) => {
    const k = ((x >> 1) + (y >> 1)) % 2;
    const n = q(c.vn(x, y, 3), 3);
    return pal[Math.min(4, n + k + (x % 2 === 0 && y % 2 === 0 ? 1 : 0))];
  });
}
/** blobby 0..1 noise: two octaves of value noise, biased towards mid values */
const blob = (c: PaintCtx, x: number, y: number, scale: number, seed = 0): number => Math.min(0.999, Math.max(0, c.vn(x, y, scale, seed) * 0.72 + c.vn(x + 3, y + 5, scale / 2, seed + 1) * 0.28));
const wrap = (v: number) => ((v % N) + N) % N;
const ri = (c: PaintCtx, n: number) => Math.floor(c.rnd() * n);
/** Run `fn` over every pixel reading from a frozen copy of the tile (so neighbour lookups are stable). */
const pass = (c: PaintCtx, fn: (x: number, y: number, get: (x: number, y: number) => RGBA) => number[] | null): void => {
  const copy: RGBA[] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) copy.push(c.get(x, y));
  const get = (x: number, y: number) => copy[wrap(y) * N + wrap(x)];
  c.each((x, y) => fn(x, y, get));
};
/** Bevel every region defined by `inside`: light rim on the top/left, dark rim on the bottom/right. */
const bevel = (c: PaintCtx, inside: (x: number, y: number) => boolean, light = 1.14, dark = 0.8): void => {
  pass(c, (x, y, get) => {
    if (!inside(x, y)) return null;
    const up = inside(x, wrap(y - 1)), left = inside(wrap(x - 1), y), down = inside(x, wrap(y + 1)), right = inside(wrap(x + 1), y);
    if (!up || !left) return shade(get(x, y), light);
    if (!down || !right) return shade(get(x, y), dark);
    return null;
  });
};
/** Soft per-pixel darkening / lightening over the whole tile driven by large blobs (cloudy "painted" variation). */
const cloud = (c: PaintCtx, amount: number, scale = 8, seed = 5): void => pass(c, (x, y, get) => { const p = get(x, y); if (p[3] === 0) return null; return [...shade(p, 1 + (c.vn(x, y, scale, seed) - 0.5) * 2 * amount).slice(0, 3), p[3]]; });
/** Fill the tile with quantised blob noise from a ramp. */
const blobFill = (c: PaintCtx, pal: number[][], scale: number, seed = 0, alpha = 255): void => c.each((x, y) => { const col = pal[q(blob(c, x, y, scale, seed), pal.length)]; return [col[0], col[1], col[2], alpha]; });
/** a few short crack-like runs in `col`, with a light "lip" pixel below each crack pixel */
const cracksOn = (c: PaintCtx, col: number[], count: number, len: number, lip = 1.1): void => {
  for (let k = 0; k < count; k++) {
    let x = ri(c, N), y = ri(c, N);
    const horiz = c.rnd() < 0.5;
    const n = len + ri(c, 3);
    for (let i = 0; i < n; i++) {
      c.set(wrap(x), wrap(y), col);
      const lx = wrap(horiz ? x : x + 1), ly = wrap(horiz ? y + 1 : y);
      const below = c.get(lx, ly);
      if (below[3] === 255) c.set(lx, ly, shade(below, lip));
      if (horiz) { x++; if (c.rnd() < 0.3) y += c.rnd() < 0.5 ? 1 : -1; } else { y++; if (c.rnd() < 0.3) x += c.rnd() < 0.5 ? 1 : -1; }
    }
  }
};
/** Rounded pebble / lump with its own bevel. */
const lump = (c: PaintCtx, cx: number, cy: number, w: number, h: number, pal: number[][], tone = 2): void => {
  const inside = (x: number, y: number) => { const dx = (wrap(x) - cx + N / 2 + N) % N - N / 2, dy = (wrap(y) - cy + N / 2 + N) % N - N / 2; return (dx * dx) / (w * w) + (dy * dy) / (h * h) <= 1; };
  for (let y = Math.floor(cy - h - 1); y <= cy + h + 1; y++) for (let x = Math.floor(cx - w - 1); x <= cx + w + 1; x++) if (inside(x, y)) c.set(wrap(x), wrap(y), pal[tone]);
  for (let y = Math.floor(cy - h - 1); y <= cy + h + 1; y++) for (let x = Math.floor(cx - w - 1); x <= cx + w + 1; x++) {
    if (!inside(x, y)) continue;
    const up = inside(x, y - 1), left = inside(x - 1, y), down = inside(x, y + 1), right = inside(x + 1, y);
    if (!up || !left) c.set(wrap(x), wrap(y), pal[Math.min(pal.length - 1, tone + 1)]);
    else if (!down || !right) c.set(wrap(x), wrap(y), pal[Math.max(0, tone - 1)]);
  }
};

const stoneLike = (base: number[], amt: number, blotch = 0.25, pebbles = 4): Painter => (c) => {
  const k = Math.min(0.5, amt / 60);
  const pal = ramp(base, 1 - k * 0.9, 1 + k * 0.5, 7);
  // plateaus: blob noise quantised into 4 tones, then every step between plateaus gets a bevel so the
  // surface reads as layered, chipped rock instead of a smooth gradient
  const idx = (x: number, y: number) => 1 + q(blob(c, wrap(x), wrap(y), 5 + blotch * 4), 4);
  c.each((x, y) => pal[idx(x, y)]);
  c.each((x, y) => {
    const i = idx(x, y);
    if (idx(x, y - 1) < i || idx(x - 1, y) < i) return pal[Math.min(6, i + 2)];
    if (idx(x, y + 1) < i || idx(x + 1, y) < i) return pal[Math.max(0, i - 1)];
    return null;
  });
  for (let i = 0; i < pebbles; i++) lump(c, ri(c, N), ri(c, N), 1 + c.rnd() * 1.4, 0.8 + c.rnd() * 1.0, pal, 2 + ri(c, 3));
  cracksOn(c, pal[0], 2 + Math.round(blotch * 4), 3, 1.12);
  // `cloud(c, 0.04)` used to sit here: a per-pixel white sprinkle over the finished tile. On stone
  // it was pure high-frequency noise -- it is what drove the neighbour-delta to 0.077 against
  // vanilla's 0.015, i.e. every pixel shouting at its neighbour. Real Minecraft stone varies
  // *smoothly*: adjacent pixels differ by about 4/255. `cloud` attenuated by only 4% still jumps
  // whole ramp steps because `shade` works on the 7-entry palette, so it was scaled down AND
  // limited to the broad scale, where it reads as light falling across the face instead of static.
  cloud(c, 0.012, 3);
  // Real stone also has a handful of genuinely per-pixel tone breaks (53 distinct tones in a 16x16
  // tile means most pixels differ slightly). Add them at *low* amplitude so they add tonal variety
  // without adding contrast.
  c.each((x, y) => {
    const p = c.get(x, y);
    if (p[3] === 0) return null;
    const j = (c.hash(x + 11, y + 7) - 0.5) * 2 * 0.030;
    return [...shade(p, 1 + j).slice(0, 3), p[3]];
  });
};
const dirt: Painter = (c) => {
  const pal = ramp(hex(0x8b6444), 0.66, 1.14, 6);
  blobFill(c, pal, 3.2);
  for (let i = 0; i < 5; i++) lump(c, ri(c, N), ri(c, N), 1 + c.rnd() * 1.2, 0.8 + c.rnd() * 0.8, pal, 3);
  for (let i = 0; i < 4; i++) { const x = ri(c, N), y = ri(c, N); c.set(x, y, pal[0]); c.set(wrap(x + 1), y, pal[1]); }
  for (let i = 0; i < 3; i++) { const x = ri(c, N), y = ri(c, N); c.set(x, y, mix(pal[5], gray(200), 0.5)); }
  cloud(c, 0.05);
};
const grassTop: Painter = (c) => {
  // vanilla grass-block top: a fairly even base tone with per-pixel clumps of 2-3 shades, sparse
  // darker speckle and a few 1px highlight tufts; every pixel is a tint pixel so the biome colours it
  const shades = [136, 148, 159, 170, 182];
  // broad 2-4px patches of slightly darker/lighter green (like the vanilla noise layer)
  c.each((x, y) => {
    const s = q(blob(c, x, y, 2.6, 5), 5);
    let tone = shades[s];
    const v = c.vn(x, y, 7, 23);
    if (v < 0.3) tone = shades[Math.max(0, s - 1)];
    else if (v > 0.74) tone = shades[Math.min(4, s + 1)];
    return gray(tone, TINT_A);
  });
  // sparse dark speckle (soil poking through / shadowed blades) + sparse light flecks
  for (let i = 0; i < 22; i++) c.set(ri(c, N), ri(c, N), gray(120, TINT_A));
  for (let i = 0; i < 14; i++) c.set(ri(c, N), ri(c, N), gray(196, TINT_A));
  // small grass-tuft clusters: a light tip pixel with a shadowed neighbour below-right
  for (let i = 0; i < 9; i++) {
    const x = ri(c, N), y = ri(c, N);
    c.set(x, y, gray(200, TINT_A));
    c.set(wrap(x + 1), wrap(y + 1), gray(128, TINT_A));
    if (c.rnd() < 0.4) c.set(x, wrap(y + 1), gray(168, TINT_A));
  }
};
const grassSide = (snow: boolean): Painter => (c) => {
  dirt(c);
  const pal = snow ? [226, 238, 248, 255] : [128, 156, 182, 206];
  // wandering overhang height per column, smoothed so the edge looks grown rather than zippered
  const lo = snow ? 2 : 3, hi = snow ? 4 : 6;
  const edges: number[] = [];
  for (let x = 0; x < N; x++) edges.push(lo + Math.floor(c.hash(x, 99) * (hi - lo + 1)));
  for (let p = 0; p < 3; p++) {
    for (let x = 0; x < N; x++) { const l = edges[(x + N - 1) % N]; edges[x] = Math.max(l - 1, Math.min(l + 1, edges[x])); }
    for (let x = N - 1; x >= 0; x--) { const r = edges[(x + 1) % N]; edges[x] = Math.max(r - 1, Math.min(r + 1, edges[x])); }
  }
  // a couple of shallow notches break the silhouette
  for (let x = 0; x < N; x++) if (c.hash(x, 55) < 0.16) edges[x] = Math.max(1, edges[x] - 1);
  for (let x = 0; x < N; x++) {
    const edge = edges[x];
    for (let y = 0; y < edge; y++) {
      // most columns are mid tones; a few are darker top-to-bottom for texture
      const streak = c.hash(x, 33) < 0.2 && y > 0 && y < edge - 1;
      const t = y === edge - 1 ? 0 : q(blob(c, x, y, 3), 3) + 1;
      c.set(x, y, gray(pal[streak ? 0 : t], snow ? 255 : TINT_A));
    }
    // shadow line under the overhang (on the dirt)
    c.set(x, edge, shade(c.get(x, edge), 0.7));
    c.set(x, edge + 1, shade(c.get(x, edge + 1), 0.86));
  }
};
const logSide = (bark: number[], amt: number): Painter => (c) => {
  const k = Math.min(0.4, amt / 70);
  const pal = ramp(bark, 1 - k, 1 + k * 0.7, 6);
  // strips: widths 2-4 px, each with its own tone; grooves between strips
  const strips: number[] = []; let x = 0;
  while (x < N) { const w = Math.min(N - x, 2 + ri(c, 3)); strips.push(w); x += w; }
  if (strips[strips.length - 1] === 1) { strips.pop(); strips[strips.length - 1]++; }
  let sx = 0;
  strips.forEach((w, si) => {
    const tone = 2 + ri(c, 3);
    for (let y = 0; y < N; y++) {
      const wobble = c.vn(si * 5, y, 5, 3) > 0.6 ? 1 : 0;
      for (let i = 0; i < w; i++) {
        const px = wrap(sx + i);
        let t = tone + (c.vn(px, y, 3, 1) > 0.66 ? -1 : 0) - wobble;
        if (i === 0) t = Math.min(5, t + 1);          // light left rim
        if (i === w - 1) t = 0;                         // groove
        c.set(px, y, pal[Math.max(0, Math.min(5, t))]);
      }
    }
    sx += w;
  });
  // knots
  const knots = 1 + ri(c, 2);
  for (let i = 0; i < knots; i++) { const kx = 2 + ri(c, 12), ky = 2 + ri(c, 12); lump(c, kx, ky, 1.6, 2.2, pal, 1); c.set(kx, ky, pal[0]); c.set(kx, wrap(ky + 1), pal[0]); }
  cloud(c, 0.04);
};
const logTop = (bark: number[], inner: number[]): Painter => (c) => {
  const barkPal = ramp(bark, 0.8, 1.1, 4);
  const ringPal = ramp(inner, 0.72, 1.12, 6);
  c.each((x, y) => {
    const dx = x - 7.5, dy = y - 7.5, d = Math.sqrt(dx * dx + dy * dy);
    const md = Math.max(Math.abs(dx), Math.abs(dy));
    if (md > 6.5) return barkPal[q(c.vn(x, y, 3), 4)];
    if (md > 5.5) return barkPal[0];
    // spiralling growth rings (the angle term offsets the ring start so it reads as one curl)
    const ang = (Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2);
    const ring = Math.floor(d * 1.15 + ang) % 3;
    return ringPal[ring === 0 ? 1 : ring === 1 ? 4 : 3];
  });
  c.rect(7, 7, 8, 8, ringPal[0]);
  bevel(c, (x, y) => Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) <= 5.5, 1.12, 0.85);
};
const planks = (col: number[]): Painter => (c) => {
  const pal = ramp(col, 0.56, 1.14, 7);
  const rows = 4;
  c.each((x, y) => {
    const row = Math.floor(y / 4);
    const off = (row % 2) * 8;
    const plank = Math.floor((x + off) / 16) + row * 2;
    const base = 3 + (c.hash(plank, 31) > 0.5 ? 1 : 0);
    if (y % 4 === 3) return pal[0];                       // horizontal seam
    if ((x + off) % 16 === 0) return pal[0];              // vertical seam
    if (y % 4 === 0) return pal[Math.min(6, base + 2)];   // bevel: light top edge
    if (y % 4 === 2) return pal[Math.max(1, base - 1)];   // bevel: dark bottom edge
    // grain: long horizontal runs of a slightly darker shade
    const g = c.vn(x * 0.3, y * 4 + row * 11, 5, row);
    return pal[g > 0.66 ? base - 1 : g < 0.24 ? base + 1 : base];
  });
  for (let row = 0; row < rows; row++) {
    const off = (row % 2) * 8;
    // seam start pixel (light) so each plank end reads
    c.set(wrap(off + 1), row * 4, pal[6]);
    // nails at plank ends
    c.set(wrap(off + 2), row * 4 + 1, pal[1]); c.set(wrap(off + 13), row * 4 + 1, pal[1]);
    // knot on some planks
    if (c.rnd() < 0.35) { const kx = wrap(off + 5 + ri(c, 6)); c.set(kx, row * 4 + 1, pal[1]); c.set(wrap(kx + 1), row * 4 + 1, pal[2]); c.set(kx, row * 4 + 2, pal[0]); }
  }
};
const leaves = (base: number, holes: number, dark = 0.5): Painter => (c) => {
  const pal = [base * dark, base * (dark + 0.16), base * (dark + 0.3), base * (dark + 0.42), Math.min(255, base * (dark + 0.55))];
  c.each((x, y) => {
    const v = blob(c, x, y, 2.6);
    // Java-style open canopy: a large share of the tile is see-through. Two decorrelated hashes
    // are mixed so the holes land as organic per-pixel speckle (measured Java oak/birch/spruce/
    // dark oak leaves: 35-40% transparent, jungle ~21%) instead of rare clustered blobs.
    const open = c.hash(x, y) * 0.7 + c.hash(x + 7, y + 13) * 0.3;
    if (open < holes) return [0, 0, 0, 0];
    return gray(pal[q(v, 5)], TINT_A);
  });
  // leaf clusters: a light 2x1 tip with a dark pixel beneath (depth)
  for (let i = 0; i < 9; i++) {
    const x = ri(c, N), y = ri(c, N);
    if (c.get(x, y)[3] === 0) continue;
    c.set(x, y, gray(pal[4], TINT_A)); c.set(wrap(x + 1), y, gray(pal[3], TINT_A)); c.set(x, wrap(y + 1), gray(pal[0], TINT_A));
  }
};
const ore = (col: number[], count: number, glow = false): Painter => (c) => {
  stoneLike(hex(0x7d7d7d), 12)(c);
  const pal = [shade(col, 0.55), shade(col, 0.8), col, shade(col, glow ? 1.3 : 1.18), mix(col, gray(255), glow ? 0.6 : 0.45)];
  for (let i = 0; i < count; i++) {
    const x = 1 + ri(c, 13), y = 1 + ri(c, 13);
    const big = c.rnd() < 0.5;
    // faceted nugget: light top-left, mid body, dark bottom-right, half outline
    c.set(x, y, pal[3]); c.set(x + 1, y, pal[2]); c.set(x, y + 1, pal[2]); c.set(x + 1, y + 1, pal[1]);
    if (big) { c.set(x + 2, y, pal[2]); c.set(x + 2, y + 1, pal[1]); c.set(x + 1, y + 2, pal[1]); c.set(x + 2, y + 2, pal[0]); c.set(x, y + 2, pal[1]); }
    c.set(x, y, pal[4]);
    const sh = shade(c.get(x + (big ? 3 : 2), y + 1), 0.7); c.set(x + (big ? 3 : 2), y + 1, sh);
    const sh2 = shade(c.get(x + 1, y + (big ? 3 : 2)), 0.7); c.set(x + 1, y + (big ? 3 : 2), sh2);
  }
};
const cobble = (mossy: boolean): Painter => (c) => {
  const seeds: number[][] = [];
  for (let i = 0; i < 10; i++) seeds.push([c.rnd() * 16, c.rnd() * 16, q(c.rnd(), 4)]);
  const pal = ramp(hex(0x8a8a8a), 0.7, 1.18, 6);
  const moss = ramp(hex(0x5a8a3a), 0.8, 1.15, 3);
  const owner: number[] = new Array(N * N).fill(-1);
  const gap: boolean[] = new Array(N * N).fill(false);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let d1 = 99, d2 = 99, s = 0;
    seeds.forEach((sd, si) => {
      for (let wx = -16; wx <= 16; wx += 16) for (let wy = -16; wy <= 16; wy += 16) {
        const dx = sd[0] + wx - x - 0.5, dy = sd[1] + wy - y - 0.5;
        const d = Math.abs(dx) + Math.abs(dy) * 0.9; // diamond metric -> chunkier stones
        if (d < d1) { d2 = d1; d1 = d; s = si; } else if (d < d2) d2 = d;
      }
    });
    owner[y * N + x] = s; gap[y * N + x] = d2 - d1 < 1.0;
  }
  c.each((x, y) => gap[y * N + x] ? gray(58) : pal[1 + seeds[owner[y * N + x]][2]]);
  bevel(c, (x, y) => !gap[y * N + x], 1.16, 0.78);
  if (mossy) c.each((x, y) => (!gap[y * N + x] && c.vn(x, y, 5, 3) > 0.55 ? moss[q(c.vn(x, y, 2, 4), 3)] : null));
};
const brickPattern = (brick: number[], mortar: number[], bw: number, bh: number, tones = 4): Painter => (c) => {
  const pal = ramp(brick, 0.78, 1.12, tones + 2);
  const isMortar = (x: number, y: number) => { const row = Math.floor(wrap(y) / bh); const off = (row % 2) * (bw / 2); return (wrap(x) + off) % bw === 0 || wrap(y) % bh === bh - 1; };
  c.each((x, y) => {
    if (isMortar(x, y)) return mortar;
    const row = Math.floor(y / bh);
    const off = (row % 2) * (bw / 2);
    const id = Math.floor((x + off) / bw) * 3 + row;
    let i = 1 + q(c.hash(id, 77), tones);
    if (c.hash(x, y) < 0.05) i = Math.max(0, i - 2); // chip
    return pal[i];
  });
  bevel(c, (x, y) => !isMortar(x, y), 1.12, 0.82);
};
const cross = (fn: (x: number, y: number, c: PaintCtx) => number[] | null): Painter => (c) => {
  c.fill([0, 0, 0, 0]);
  c.each((x, y) => fn(x, y, c));
};
/** light left / dark right rim on any opaque sprite (plants, torches ...) */
const spriteShade = (c: PaintCtx, light = 1.12, dark = 0.78): void => pass(c, (x, y, get) => {
  const p = get(x, y); if (p[3] === 0) return null;
  const l = get(x - 1, y)[3] === 0, r = get(x + 1, y)[3] === 0, u = get(x, y - 1)[3] === 0;
  if (l || u) return [...shade(p, light).slice(0, 3), p[3]];
  if (r) return [...shade(p, dark).slice(0, 3), p[3]];
  return null;
});
const tallGrass: Painter = (c) => {
  c.fill([0, 0, 0, 0]);
  for (let i = 0; i < 10; i++) {
    const x = 1 + ri(c, 14), h = 6 + ri(c, 9);
    const tone = 130 + ri(c, 70);
    for (let y = 15; y > 15 - h; y--) {
      const lean = y < 15 - h + 3 ? (i % 2 === 0 ? 1 : -1) : 0;
      const t = y > 15 - h + 2 ? tone - 20 : tone + 30;
      c.set(x + lean, y, gray(t, TINT_A));
    }
  }
};
const flower = (petal: number[], center: number[]): Painter => (c) => {
  cross((x, y) => {
    if (x >= 7 && x <= 8 && y >= 8) return hex(x === 7 ? 0x4a9a34 : 0x387a26);
    if ((x === 5 || x === 6) && y === 12) return hex(0x4a9a30);
    if (x === 5 && y === 11) return hex(0x5aaa3a);
    if ((x === 9 || x === 10) && y === 10) return hex(0x4a9a30);
    if (x === 10 && y === 9) return hex(0x5aaa3a);
    const dx = x - 7.5, dy = y - 5;
    const d = dx * dx + dy * dy;
    if (d < 2.2) return center;
    if (d < 9.5 && !(Math.abs(dx) > 1.6 && Math.abs(dy) > 1.6)) return shade(petal, dy < 0 || dx < 0 ? 1.08 : 0.86);
    return null;
  })(c);
  spriteShade(c, 1.15, 0.8);
};
const mushroom = (cap: number[], dots: boolean): Painter => (c) => {
  cross((x, y, cc) => {
    if (x >= 7 && x <= 8 && y >= 9) return hex(x === 7 ? 0xe0d0b0 : 0xb8a888);
    if (y >= 5 && y <= 9 && x >= 4 && x <= 11 && !((y === 5) && (x < 6 || x > 9))) {
      if (dots && cc.hash(x, y) > 0.8) return gray(245);
      return shade(cap, y <= 6 ? 1.1 : y >= 9 ? 0.72 : 0.92);
    }
    return null;
  })(c);
  spriteShade(c);
};
const crop = (stage: number, max: number, color: number[], ripe?: number[]): Painter => (c) => {
  c.fill([0, 0, 0, 0]);
  const h = 4 + Math.round((stage / max) * 10);
  for (let i = 0; i < 6; i++) {
    const x = 1 + i * 2 + ri(c, 2);
    const hh = h - ri(c, 3);
    for (let y = 15; y > 15 - hh; y--) c.set(x, y, shade(color, 0.8 + c.hash(x, y) * 0.4));
    if (ripe && stage === max) { c.set(x, 15 - hh, ripe); c.set(x, 16 - hh, ripe); c.set(x + 1, 16 - hh, shade(ripe, 0.85)); }
  }
  spriteShade(c, 1.1, 0.82);
};
/**
 * Break-progress overlay, stages 0..9. Bold, high-contrast cracks radiate from a common centre so the same
 * block "shatters" progressively: each stage extends the existing cracks (same seed), thickens them and
 * finally knocks chips out of the surface. Drawn as black with a dark-grey halo so it reads on any block.
 */
const cracks = (stage: number): Painter => (c) => {
  c.fill([0, 0, 0, 0]);
  // Break-progress overlay.
  //
  // Rebuilt after the player called it out: the old one drew six straight black spokes out of the
  // middle, which read as a starburst sticker rather than a block breaking. Real destruction art is
  // an irregular NETWORK - cracks fork, wander, rejoin, and are a soft grey rather than pure black
  // so they read over any block colour.
  //
  // Two invariants matter and both were missing:
  //   * it must scale with TILE_PX (the old bounds check was hardcoded to 15, so at 32px every crack
  //     was clipped into the top-left quarter)
  //   * stage N must be a strict superset of stage N-1 - same seed, walk further - so a block cracks
  //     progressively instead of flickering between unrelated patterns
  const R = N - 1;
  const k = N / 16;
  let seed = 0x9e3779b9;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const ink = (x: number, y: number, a: number) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi > R || yi > R) return;
    const p = c.get(xi, yi);
    if (p[3] < a) c.set(xi, yi, [26, 24, 22, a]);
  };
  const t = stage / 9;

  /** one wandering fissure, drawn with a pixel-friendly Bresenham walk so it stays a clean 1px line */
  const fissure = (x0: number, y0: number, dir: number, len: number, alpha: number, wobble: number) => {
    let x = x0, y = y0, a = dir;
    for (let i = 0; i < len; i++) {
      ink(x, y, alpha);
      a += (rnd() - 0.5) * wobble;
      x += Math.cos(a); y += Math.sin(a);
      if (x < -3 || y < -3 || x > R + 3 || y > R + 3) break;
    }
  };

  // Trunk fissures radiating from the impact point. Always the same directions for a given stage
  // count, so the network grows outward instead of reshuffling.
  const arms = 5;
  for (let arm = 0; arm < arms; arm++) {
    const dir = (arm / arms) * Math.PI * 2 + 0.35 + rnd() * 0.5;
    const len = (2.2 + t * 15) * k;
    fissure(R / 2 + (rnd() - 0.5) * 2, R / 2 + (rnd() - 0.5) * 2, dir, len, 190, 0.45);
    // secondary branch once the crack is long enough to have one
    if (stage >= 3 && rnd() < 0.75) {
      fissure(R / 2 + Math.cos(dir) * len * 0.5, R / 2 + Math.sin(dir) * len * 0.5,
        dir + (rnd() < 0.5 ? 0.8 : -0.8), len * (0.3 + t * 0.4), 150, 0.6);
    }
  }
  // ring of short connecting cracks - this is what makes it read as a network rather than spokes
  if (stage >= 5) {
    const n = Math.round((stage - 4) * 2 * k);
    for (let i = 0; i < n; i++) {
      const ang = rnd() * Math.PI * 2, rad = (1.5 + rnd() * 4.5) * k;
      fissure(R / 2 + Math.cos(ang) * rad, R / 2 + Math.sin(ang) * rad, ang + 1.57, (2 + rnd() * 3) * k, 140, 0.8);
    }
  }
  // late stages: chips knocked out of the surface, drawn as a slightly darker core
  if (stage >= 7) {
    const core = Math.max(1, Math.round((stage - 6) * 1.2 * k));
    for (let dy = -core; dy <= core; dy++) {
      for (let dx = -core; dx <= core; dx++) {
        if (dx * dx + dy * dy <= core * core && rnd() > 0.35) ink(R / 2 + dx, R / 2 + dy, 225);
      }
    }
  }

};

const OAK = hex(0x9c7a4a), BIRCH = hex(0xd8cfa8), SPRUCE = hex(0x6b4b2a), DARK = hex(0x4a3320);

// ---- base materials -------------------------------------------------------------------------
// These are NOT tile painters, and they are not in the table below. `painters.ts` owns the stone,
// stone-brick and cobblestone TILES; what is left here are the furniture tiles (altar, spark lever,
// hearth, Mending Stone) that are built by drawing a base surface and stamping detail on top.
//
// They are named `base*Painter` and declared separately so they cannot be mistaken for the live
// tile painters -- the duplicate `voidstone` table entry was exactly that confusion, and deleting
// it is what broke the altar. `tests/painters.test.ts` now enforces that no tile is claimed twice.
const baseVoidStonePainter: Painter = (c) => {
  stoneLike(hex(0x2a1e3e), 20, 0.3, 3)(c);
  c.each((x, y) => (c.hash(x, y + 9) > 0.94 ? hex(0x6a4aa0) : null));
};
const baseStoneBricksPainter: Painter = brickPattern(hex(0x8a8a8a), hex(0x565656), 8, 4);

// Fallback painters for tiles `painters.ts` and `mcTiles.ts` do not claim.
//
// 34 entries were deleted from this table because `painters.ts` already claims those tiles: they
// were shadowed copies that could never run. Having two implementations of stone (a `stoneLike`
// here and a `stony` there) with different maths is the worst version of that -- editing the one
// that does not run produces no effect and wastes a debugging cycle. `tests/painters.test.ts` now
// fails if a tile is claimed twice.
// Every tile except `white` is now claimed by painters.ts (native TILE_PX painters). This record
// survives only as the last-resort fallback for names no painter claims.
const PAINTERS: Record<string, Painter> = {
  white: (c) => c.fill([255, 255, 255, 255]),
};



export class TextureAtlas {
  readonly width = ATLAS_COLS * TILE_PX;
  readonly height = ATLAS_ROWS * TILE_PX;
  readonly data: Uint8Array;
  readonly tiles: Uint8ClampedArray[] = [];
  readonly avg: Float32Array;
  texture: THREE.DataTexture;
  /** texels per tile in the current GPU texture (TILE_PX divided by the mip/resolution downscale) */
  effTilePx = TILE_PX;
  private mipLevels = 4;
  private texDivisor = 1;
  private anisoReq = 4;

  constructor() {
    this.data = new Uint8Array(this.width * this.height * 4);
    this.avg = new Float32Array(TILE_NAMES.length * 3);
    TILE_NAMES.forEach((name, t) => {
      const tile = new Uint8ClampedArray(PX * PX * 4);
      // Order matters. The new procedural painters carry the whole art system now: hard structure
      // (plank seams, stone cells, brick courses) with continuous surface tone, at TILE_PX
      // resolution. The older hand-drawn 16px maps still cover the furniture and sprites the
      // painters do not, and mcPaint() is the fallback for those.
      if (!paintTile(name, tile, 1000 + t * 7919)) {
        // Fallback painters work in their authored 16x16 space; upscale the result 2x nearest
        // into the physical tile so features land where they were drawn (this was the quarter-
        // tile door/chest/furnace bug: 16-based rects in a 32px buffer).
        const small = new Uint8ClampedArray(N * N * 4);
        const ctx = makeCtx(small, 1000 + t * 7919);
        if (!mcPaint(name, ctx)) (PAINTERS[name] || PAINTERS.white)(ctx);
        const k = PX / N;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const si = (y * N + x) * 4;
          for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
            const di = ((y * k + dy) * PX + (x * k + dx)) * 4;
            tile[di] = small[si]; tile[di + 1] = small[si + 1]; tile[di + 2] = small[si + 2]; tile[di + 3] = small[si + 3];
          }
        }
      }
      this.tiles[t] = tile;
      const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
      let r = 0, g = 0, b = 0, n = 0;
      for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
        const si = (py * PX + px) * 4;
        const ax = col * PX + px, ay = row * PX + (PX - 1 - py);
        const di = (ay * this.width + ax) * 4;
        this.data[di] = tile[si]; this.data[di + 1] = tile[si + 1]; this.data[di + 2] = tile[si + 2]; this.data[di + 3] = tile[si + 3];
        if (tile[si + 3] > 0) { r += tile[si]; g += tile[si + 1]; b += tile[si + 2]; n++; }
      }
      if (n) { this.avg[t * 3] = r / n / 255; this.avg[t * 3 + 1] = g / n / 255; this.avg[t * 3 + 2] = b / n / 255; }
    });
    // ---- flatten to a reference-matched contrast ------------------------------------------------
    //
    // Every tile is now built from continuous gradients, which is right for surfaces but leaves the
    // set higher-contrast than the art it is trying to match. The reference set (the textures CSS
    // Minecraft ships, a modern Jappa-style take) is markedly flatter: stone 0.042 luminance std
    // against our 0.071, grass 0.046 against our 0.106. At 16 or 32 px that difference is the whole
    // read -- ours looks like gravel where theirs looks like stone.
    //
    // Rather than retune ~50 painters and re-verify each one, the contrast is normalised once over
    // the finished atlas. Each tile's luminance is pulled towards its own mean by a fixed ratio and
    // the colour is carried through unchanged: hue and saturation are untouched, so nothing shifts
    // colour, and every tile converges on the reference's spread.
    //
    // 0.92 is deliberately near-unity: this normalisation was first tuned against a flat
    // reference set (stone std 0.042) and produced washed-out tiles; vanilla stone measures
    // 0.103, so the painters now carry their own contrast and this only tames the outliers.
    // Tiles that are already flatter than the reference are lifted by the same factor, which keeps
    // the relationship between surfaces intact instead of over-flattening the quiet ones.
    const CONTRAST = 0.92;
    for (const tile of this.tiles) {
      let sum = 0, n = 0;
      for (let i = 0; i < tile.length; i += 4) {
        if (!tile[i + 3]) continue;
        sum += 0.299 * tile[i] + 0.587 * tile[i + 1] + 0.114 * tile[i + 2];
        n++;
      }
      if (!n) continue;
      const mean = sum / n;
      for (let i = 0; i < tile.length; i += 4) {
        if (!tile[i + 3]) continue;
        // luminance delta from the tile mean, scaled towards it
        const lum = 0.299 * tile[i] + 0.587 * tile[i + 1] + 0.114 * tile[i + 2];
        const scaled = mean + (lum - mean) * CONTRAST;
        const k = lum > 0.001 ? scaled / lum : 1;
        tile[i] = Math.min(255, Math.max(0, tile[i] * k));
        tile[i + 1] = Math.min(255, Math.max(0, tile[i + 1] * k));
        tile[i + 2] = Math.min(255, Math.max(0, tile[i + 2] * k));
      }
    }
    // Re-upload the adjusted pixels. `tiles` was already copied into `data` above, so this rewrites
    // the same region rather than rebuilding the atlas.
    TILE_NAMES.forEach((_name, t) => {
      const tile = this.tiles[t];
      const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
      for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
        const si = (py * PX + px) * 4;
        const di = ((row * PX + (PX - 1 - py)) * this.width + col * PX + px) * 4;
        this.data[di] = tile[si]; this.data[di + 1] = tile[si + 1]; this.data[di + 2] = tile[si + 2]; this.data[di + 3] = tile[si + 3];
      }
    });
    this.texture = this.buildTexture();
  }

  /**
   * Build the GPU texture from the master tile data. Like the reference engine, Mipmap Levels below 4
   * downscales the whole atlas image (level L starts from a 2^(4-L) smaller base, then a full mip
   * chain is generated from it); Texture Resolution downscales further (64/32/16 px tiles). Level 0
   * ships no mipmaps at all, which is the authentic distant shimmer players ask for.
   */
  private texturePixels(): { data: Uint8Array; width: number; height: number } {
    const div = this.texDivisor * (this.mipLevels > 0 ? Math.pow(2, 4 - this.mipLevels) : 1);
    const width = Math.max(1, Math.round(this.width / div)), height = Math.max(1, Math.round(this.height / div));
    this.effTilePx = TILE_PX / div;
    if (div === 1) return { data: this.data, width, height };
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      const x0 = x * div, y0 = y * div;
      for (let dy = 0; dy < div; dy++) for (let dx = 0; dx < div; dx++) {
        const si = ((y0 + dy) * this.width + x0 + dx) * 4;
        r += this.data[si]; g += this.data[si + 1]; b += this.data[si + 2]; a += this.data[si + 3];
      }
      const di = (y * width + x) * 4, n = div * div;
      data[di] = r / n; data[di + 1] = g / n; data[di + 2] = b / n; data[di + 3] = a / n;
    }
    return { data, width, height };
  }

  private buildTexture(): THREE.DataTexture {
    const pixels = this.texturePixels();
    const tex = new THREE.DataTexture(pixels.data, pixels.width, pixels.height, THREE.RGBAFormat);
    // Magnification stays NEAREST: blocks are pixel art and must stay crisp up close.
    tex.magFilter = THREE.NearestFilter;
    if (this.mipLevels > 0) {
      // Mipmaps fix distant aliasing (the "boiling hillside" tell); NEAREST_MIPMAP_LINEAR keeps the
      // crisp block look at close range and blends between levels further out.
      tex.minFilter = THREE.NearestMipmapLinearFilter;
      tex.generateMipmaps = true;
    } else {
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
    }
    // Anisotropic filtering fixes mip selection on grazing-angle surfaces (most ground planes).
    tex.anisotropy = this.anisoReq;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  }

  /** Refresh pixels in-place so existing material uniforms keep pointing at the live texture. */
  private syncTexturePixels(): void {
    const pixels = this.texturePixels();
    this.texture.image = { data: pixels.data, width: pixels.width, height: pixels.height };
    this.texture.needsUpdate = true;
  }

  private rebuildTexture(): void {
    const old = this.texture;
    this.texture = this.buildTexture();
    old?.dispose();
  }

  /** Mipmap Levels 0..4. Returns true when the texture was rebuilt (materials must rebind it). */
  setMipmapLevels(n: number): boolean {
    const v = Math.max(0, Math.min(4, n | 0));
    if (v === this.mipLevels) return false;
    this.mipLevels = v;
    this.rebuildTexture();
    return true;
  }

  /** Texture Resolution: tile texels 64 -> 32 -> 16. Returns true when rebuilt. */
  setTextureResolution(r: 'high' | 'medium' | 'low'): boolean {
    const d = r === 'low' ? 4 : r === 'medium' ? 2 : 1;
    if (d === this.texDivisor) return false;
    this.texDivisor = d;
    this.rebuildTexture();
    return true;
  }

  /** Anisotropic filtering request (Game clamps it to the device maximum before calling). */
  setAnisotropy(n: number): void {
    const v = Math.max(1, Math.min(16, n | 0));
    if (v === this.anisoReq && this.texture?.anisotropy === v) return;
    this.anisoReq = v;
    if (this.texture) { this.texture.anisotropy = v; this.texture.needsUpdate = true; }
  }

  /** Draw a tile onto a 2D canvas context with an optional tint for tinted pixels. */
  /**
   * Draw a tile into a 2D canvas (item icons, hand model, crack overlay). Block tiles use the alpha channel as a
   * "tint this pixel" flag, so they are drawn fully opaque; `keepAlpha` preserves real transparency instead
   * (used by the crack overlay textures, which must show the block underneath).
   */
  drawTile(ctx: CanvasRenderingContext2D, t: number, x: number, y: number, size: number, tint?: [number, number, number], shadeF = 1, keepAlpha = false): void {
    const tile = this.tiles[t];
    const img = ctx.createImageData(PX, PX);
    for (let i = 0; i < PX * PX; i++) {
      let r = tile[i * 4], g = tile[i * 4 + 1], b = tile[i * 4 + 2];
      const a = tile[i * 4 + 3];
      if (a === 0) continue;
      if (a < 200 && tint) { r *= tint[0]; g *= tint[1]; b *= tint[2]; }
      img.data[i * 4] = r * shadeF; img.data[i * 4 + 1] = g * shadeF; img.data[i * 4 + 2] = b * shadeF; img.data[i * 4 + 3] = keepAlpha ? a : 255;
    }
    const tmp = document.createElement('canvas');
    tmp.width = PX; tmp.height = PX;
    tmp.getContext('2d')!.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, x, y, size, size);
  }

  /**
   * Resource-pack support: replace the painted pixels of the given tiles with pack art (already
   * downsampled to 16x16 and tinted where the source is a grayscale Minecraft texture). Icons,
   * held blocks and the world mesh all read from these arrays, so one write updates everything.
   * Returns how many tiles were replaced (the original pixels are kept for resetTiles()).
   */
  private originals = new Map<number, Uint8ClampedArray>();
  applyTileOverrides(overrides: Map<number, HTMLCanvasElement>): number {
    let n = 0;
    for (const [t, cv] of overrides) {
      if (t < 0 || t >= this.tiles.length) continue;
      if (!this.originals.has(t)) this.originals.set(t, new Uint8ClampedArray(this.tiles[t]));
      const ctx2d = cv.getContext('2d')!;
      const src = ctx2d.getImageData(0, 0, PX, PX).data;
      const tile = this.tiles[t];
      tile.set(src);
      const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
      let r = 0, g = 0, b = 0, cnt = 0;
      for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
        const si = (py * PX + px) * 4;
        const ax = col * PX + px, ay = row * PX + (PX - 1 - py);
        const di = (ay * this.width + ax) * 4;
        this.data[di] = tile[si]; this.data[di + 1] = tile[si + 1]; this.data[di + 2] = tile[si + 2]; this.data[di + 3] = tile[si + 3];
        if (tile[si + 3] > 0) { r += tile[si]; g += tile[si + 1]; b += tile[si + 2]; cnt++; }
      }
      this.avg[t * 3] = cnt ? r / cnt / 255 : 0; this.avg[t * 3 + 1] = cnt ? g / cnt / 255 : 0; this.avg[t * 3 + 2] = cnt ? b / cnt / 255 : 0;
      n++;
    }
    this.syncTexturePixels();
    return n;
  }

  /** Restore every overridden tile to FABLE's built-in painted art. */
  resetTiles(): void {
    if (!this.originals.size) return;
    for (const [t, original] of this.originals) {
      this.tiles[t].set(original);
      const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
      let r = 0, g = 0, b = 0, cnt = 0;
      for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
        const si = (py * PX + px) * 4;
        const ax = col * PX + px, ay = row * PX + (PX - 1 - py);
        const di = (ay * this.width + ax) * 4;
        this.data[di] = original[si]; this.data[di + 1] = original[si + 1]; this.data[di + 2] = original[si + 2]; this.data[di + 3] = original[si + 3];
        if (original[si + 3] > 0) { r += original[si]; g += original[si + 1]; b += original[si + 2]; cnt++; }
      }
      this.avg[t * 3] = cnt ? r / cnt / 255 : 0; this.avg[t * 3 + 1] = cnt ? g / cnt / 255 : 0; this.avg[t * 3 + 2] = cnt ? b / cnt / 255 : 0;
    }
    this.originals.clear();
    this.syncTexturePixels();
  }

  tileColor(t: number): [number, number, number] {
    return [this.avg[t * 3], this.avg[t * 3 + 1], this.avg[t * 3 + 2]];
  }

  crackTile(stage: number): number {
    return T.crack_0 + Math.max(0, Math.min(9, stage));
  }
}

let atlasInstance: TextureAtlas | null = null;
export function getAtlas(): TextureAtlas {
  if (!atlasInstance) atlasInstance = new TextureAtlas();
  return atlasInstance;
}
