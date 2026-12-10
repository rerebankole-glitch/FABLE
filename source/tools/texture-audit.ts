// Texture quality audit. Renders the real atlas and measures, per tile, the things that separate
// hand-made pixel art from procedural mush:
//
//   contrast  - std deviation of luminance. Flat, washed-out tiles score low.
//   palette   - how many distinct colours the tile uses. Pixel art uses few (4-8 shades);
//               procedural noise that samples a continuous ramp uses dozens or hundreds.
//   banding   - how evenly those colours are spread. A good tile spends nearly all its pixels
//               on a handful of shades; a mushy one smears across the whole ramp.
//   structure - edge density (Sobel). Mush has no clear feature boundaries.
//   mud       - fraction of pixels sitting within +-8% of the tile's mean tone. High mud means
//               the tile averages into a flat grey/brown wash with no readable features.
//
// The audit fails the build when the aggregate score regresses, so "make it look better" becomes
// something the test suite can defend.
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';

const atlas = new TextureAtlas();

interface Metric {
  name: string; contrast: number; palette: number; banding: number; structure: number; mud: number; score: number;
}

function measure(name: string, tile: Uint8ClampedArray): Metric {
  const N = TILE_PX;
  const lum: number[] = [];
  const colors = new Map<string, number>();
  let opaque = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    if (tile[i + 3] < 128) continue;
    opaque++;
    const r = tile[i], g = tile[i + 1], b = tile[i + 2];
    lum.push(0.299 * r + 0.587 * g + 0.114 * b);
    const k = `${r},${g},${b}`;
    colors.set(k, (colors.get(k) ?? 0) + 1);
  }
  if (opaque < 16) return { name, contrast: 0, palette: 255, banding: 1, structure: 0, mud: 1, score: 0 };

  const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
  const variance = lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length;
  const contrast = Math.sqrt(variance);

  // palette: distinct colours, ignoring near-duplicates (within 3 levels of an existing one)
  const uniq: number[][] = [];
  for (const k of colors.keys()) {
    const [r, g, b] = k.split(',').map(Number);
    if (!uniq.some((u) => Math.abs(u[0] - r) <= 3 && Math.abs(u[1] - g) <= 3 && Math.abs(u[2] - b) <= 3)) uniq.push([r, g, b]);
  }

  // banding: concentration. If 80% of pixels use the top 6 colours, the tile is disciplined.
  const sorted = [...colors.values()].sort((a, b) => b - a);
  const top6 = sorted.slice(0, 6).reduce((a, b) => a + b, 0);
  const banding = top6 / opaque;

  // structure: Sobel edge magnitude, normalised
  let edges = 0, counted = 0;
  const at = (x: number, y: number) => {
    const xx = (x + N) % N, yy = (y + N) % N;
    const i = (yy * N + xx) * 4;
    return tile[i + 3] < 128 ? mean : 0.299 * tile[i] + 0.587 * tile[i + 1] + 0.114 * tile[i + 2];
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = -at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1) + at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1);
    const gy = -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
    if (Math.hypot(gx, gy) > 40) edges++;
    counted++;
  }
  const structure = edges / counted;

  // mud: pixels hugging the mean tone
  const mud = lum.filter((l) => Math.abs(l - mean) < 8).length / lum.length;

  // Scoring follows the Blockbench Minecraft Style Guide rather than my first guess:
  //   * contrast (value separation) is the single strongest predictor of "reads as a material"
  //   * a disciplined palette (4-8 tones) is GOOD; a sprawling one is bad
  //   * mud (pixels hugging the mean) is the failure mode - it is what noise produces
  // The old formula rewarded low contrast and let mud slide, which is why it passed art that
  // clearly looked wrong. Contrast is now weighted hardest and mud is a hard penalty.
  const paletteScore = uniq.length >= 4 && uniq.length <= 8 ? 1 : uniq.length < 4 ? 0.5 : Math.max(0, 1 - (uniq.length - 8) / 12);
  const contrastScore = Math.min(1, contrast / 26); // 26 levels of spread = full marks
  const score = 0.50 * contrastScore + 0.20 * banding + 0.12 * Math.min(1, structure / 0.18) + 0.18 * paletteScore - 0.45 * mud;
  return { name, contrast, palette: uniq.length, banding, structure, mud, score };
}

const metrics = TILE_NAMES.map((n, i) => measure(n, atlas.tiles[i]));

// Report the worst offenders first: those are the tiles the player stares at.
const worst = [...metrics].sort((a, b) => a.score - b.score).slice(0, 24);
console.log('=== WORST 24 TILES ===');
console.log('tile'.padEnd(20), 'contrast', 'palette', 'banding', 'structure', 'mud', 'score');
for (const m of worst) {
  console.log(
    m.name.padEnd(20),
    m.contrast.toFixed(1).padStart(8),
    String(m.palette).padStart(7),
    m.banding.toFixed(2).padStart(7),
    m.structure.toFixed(3).padStart(9),
    m.mud.toFixed(2).padStart(5),
    m.score.toFixed(3).padStart(6),
  );
}

const material = ['stone', 'deep_stone', 'dirt', 'grass_top', 'grass_side', 'sand', 'gravel', 'cobblestone', 'oak_planks', 'oak_log', 'oak_leaves', 'coal_ore', 'iron_ore', 'gold_ore'];
const matMetrics = metrics.filter((m) => material.includes(m.name));
const avg = (k: keyof Metric) => (matMetrics.reduce((a, m) => a + (m[k] as number), 0) / matMetrics.length);
const avgAll = (k: keyof Metric) => (metrics.reduce((a, m) => a + (m[k] as number), 0) / metrics.length);

console.log('\n=== THE TILES THAT COVER THE WORLD ===');
for (const m of matMetrics) console.log(m.name.padEnd(16), 'score', m.score.toFixed(3), ' palette', String(m.palette).padStart(3), ' mud', m.mud.toFixed(2));

console.log('\n=== AGGREGATE ===');
console.log('material mean score :', avg('score').toFixed(3));
console.log('all-tile mean score :', avgAll('score').toFixed(3));
console.log('material mean mud   :', avg('mud').toFixed(3));
console.log('material mean palette:', avg('palette').toFixed(1), '(pixel art wants 4-8)');

// Baseline thresholds: the audit fails if the art regresses below these.
const MIN_MATERIAL = Number(process.env.MIN_MATERIAL ?? 0.30);
const MIN_ALL = Number(process.env.MIN_ALL ?? 0.22);
const MAX_MUD = Number(process.env.MAX_MUD ?? 0.62);
let failed = false;
if (avg('score') < MIN_MATERIAL) { console.error(`FAIL: material mean score ${avg('score').toFixed(3)} < ${MIN_MATERIAL}`); failed = true; }
if (avgAll('score') < MIN_ALL) { console.error(`FAIL: all-tile mean score ${avgAll('score').toFixed(3)} < ${MIN_ALL}`); failed = true; }
const MIN_CONTRAST = Number(process.env.MIN_CONTRAST ?? 7.5);
const MIN_MAT_CONTRAST = Number(process.env.MIN_MAT_CONTRAST ?? 8.5);
if (avg('mud') > MAX_MUD) { console.error(`FAIL: material mud ${avg('mud').toFixed(3)} > ${MAX_MUD}`); failed = true; }
// Style-guide floor: a 16x16 tile needs real value spread or it collapses to mush in-game.
for (const m of matMetrics) {
  if (m.contrast < MIN_CONTRAST) { console.error(`FAIL: ${m.name} contrast ${m.contrast.toFixed(1)} < ${MIN_CONTRAST} (reads as mush)`); failed = true; }
}
if (avg('contrast') < MIN_MAT_CONTRAST) { console.error(`FAIL: material mean contrast ${avg('contrast').toFixed(1)} < ${MIN_MAT_CONTRAST}`); failed = true; }
if (!failed) console.log('\nPASS: texture quality above baseline');
process.exit(failed ? 1 : 0);
