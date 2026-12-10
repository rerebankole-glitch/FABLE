/**
 * One painter per tile.
 *
 * There are three places that paint tiles: `painters.ts` (51, all terrain), `mcTiles.ts` (14) and
 * `TextureAtlas.ts` (the rest). Tiles are resolved in that order and the first claim wins, so a
 * duplicate in a later file is dead code. That is not a tidiness point: `TextureAtlas.ts` contained
 * a second, differently-written stone painter, and an edit made to it produced no visible change at
 * all because the other one won. 34 tiles were in that state.
 *
 * This test fails if any tile is claimed twice, or if a table references a painter that no longer
 * exists (which is how deleting the duplicate voidstone broke the altar until it was repointed).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { paintTile } from '../src/game/blocks/painters';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { TILE_NAMES } from '../src/game/blocks/Tiles';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };

const atlasSrc = readFileSync(new URL('../src/game/blocks/TextureAtlas.ts', import.meta.url), 'utf8');
const paintersSrc = readFileSync(new URL('../src/game/blocks/painters.ts', import.meta.url), 'utf8');

function tableKeys(src: string, marker: string): string[] {
  const i = src.indexOf(marker);
  if (i < 0) return [];
  const body = src.slice(i);
  const end = body.indexOf('\n};');
  return [...body.slice(0, end).matchAll(/^  ([a-z0-9_]+):/gm)].map((m) => m[1]);
}

const claimedByNew = new Set(tableKeys(paintersSrc, 'export const PAINTERS'));
const claimedByOld = tableKeys(atlasSrc, 'const PAINTERS: Record<string, Painter> = {');

console.log('=== no tile is claimed by two painters');
{
  const dupes = claimedByOld.filter((k) => claimedByNew.has(k));
  ok(dupes.length === 0, `tiles claimed by both painters.ts and TextureAtlas.ts: ${dupes.join(', ')}`);
  console.log(`  painters.ts claims ${claimedByNew.size}, TextureAtlas.ts claims ${claimedByOld.length}, overlap ${dupes.length}`);
}

console.log('=== every painter table reference resolves');
{
  // A reference like `PAINTERS.x(c)` or a bare `x,` entry must name a key that exists.
  const refs = [...atlasSrc.matchAll(/PAINTERS\.([a-z0-9_]+)/g)].map((m) => m[1]);
  const missing = refs.filter((r) => !claimedByOld.includes(r) && r !== 'white');
  ok(missing.length === 0, `TextureAtlas.ts calls PAINTERS.${missing.join(', PAINTERS.')} but no such entry exists`);
  console.log(`  ${refs.length} PAINTERS.* references, ${missing.length} unresolved`);
}

console.log('=== every tile actually paints something');
{
  const atlas = new TextureAtlas();
  let blank = 0;
  for (let t = 0; t < TILE_NAMES.length; t++) {
    const d = atlas.tiles[t];
    let opaque = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) opaque++;
    if (opaque === 0) { blank++; if (blank < 6) console.log(`    blank: ${TILE_NAMES[t]}`); }
  }
  ok(blank === 0, `${blank} tiles render fully transparent`);
}

console.log('=== item icons rasterise 1:1 with their art');
{
  // The icon renderer draws a 16x16 authored sprite through `ctx.scale(2,2)` into a 32x32 canvas.
  // That is a pure integer upscale, so it has an exact invariant: every 2x2 pixel block in the
  // output must be four copies of the same authored art cell. If the rasteriser lands a coordinate
  // off by one, blocks stop being uniform and the sprite looks stippled or doubled.
  //
  // This is the bug that made the icons look bad: a preview tool rounded each coordinate
  // independently, so a solid run came out as #.#.#.#. It was in the tool and not the game, but the
  // invariant is cheap and it is the property that failure mode violates, so it is worth pinning.
  //
  // Icons render through a 2D canvas, which Node does not have; the shim below is deliberately the
  // same shape as the preview tool, rounding coordinates the same way the browser does for
  // integer-scale fills.
  const buf = () => new Uint8Array(32 * 32 * 4);
  class Shim {
    fillStyle = '#000';
    private d = buf();
    private sc = 1;
    scale(x: number) { this.sc *= x; }
    save() {} restore() {} translate() {} setTransform() {} drawImage() {}
    fillRect(x: number, y: number, w: number, h: number) {
      const m = this.fillStyle.match(/^#([0-9a-f]{6})$/i);
      const c = m
        ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)]
        : [200, 200, 200];
      const s = this.sc;
      const x0 = Math.round(x * s), y0 = Math.round(y * s);
      const x1 = Math.round((x + w) * s), y1 = Math.round((y + h) * s);
      for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) {
        if (X < 0 || Y < 0 || X >= 32 || Y >= 32) continue;
        const i = (Y * 32 + X) * 4;
        this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = 255;
      }
    }
    getImageData() { return { data: new Uint8ClampedArray(this.d) }; }
    createImageData() { return { data: buf() }; }
    putImageData() {} clearRect() {}
  }
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => { const c = new Shim(); return { width: 32, height: 32, getContext: () => c, toDataURL: () => '' }; },
  };
  const { itemPixels } = await import('../src/game/items/Icons');
  const { ITEMS } = await import('../src/game/items/Items');

  // Only hand-drawn art is an integer upscale; block icons and procedural fallbacks are not.
  const ids: string[] = [];
  for (const def of ITEMS.values()) {
    if ('block' in def.icon) continue;
    ids.push(def.id);
    if (ids.length >= 40) break;
  }
  let checked = 0;
  for (const id of ids) {
    const px = itemPixels(id);
    const d = px.data, W = 32;
    const at = (x: number, y: number) => {
      const i = (y * W + x) * 4;
      return d[i + 3] === 0 ? '..' : `${d[i]},${d[i + 1]},${d[i + 2]}`;
    };
    let mismatch = 0;
    for (let y = 0; y < 32; y += 2) for (let x = 0; x < 32; x += 2) {
      const a = at(x, y);
      if (at(x + 1, y) !== a || at(x, y + 1) !== a || at(x + 1, y + 1) !== a) mismatch++;
    }
    checked++;
    ok(mismatch === 0, `${id}: ${mismatch} of 256 2x2 blocks are not uniform -- the 16x16 art is not upscaling cleanly`);
  }
  console.log(`  ${checked} icons checked for exact 2x2 upscale`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
