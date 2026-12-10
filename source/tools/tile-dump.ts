// Dump every tile from the atlas as a PNG grid + a JSON of per-tile mean colour, so our art can be
// compared numerically against the real vanilla tiles.
import { writeFileSync } from 'node:fs';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';

const atlas = new TextureAtlas();
const T = TILE_PX;
const cols = 16, rows = Math.ceil(TILE_NAMES.length / cols);
const W = cols * T, H = rows * T;
const out = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < TILE_NAMES.length; i++) {
  const tile = atlas.tiles[i];
  const cx = (i % cols) * T, cy = Math.floor(i / cols) * T;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const s = (y * T + x) * 4;
    const d = ((cy + y) * W + (cx + x)) * 4;
    out[d] = tile[s]; out[d + 1] = tile[s + 1]; out[d + 2] = tile[s + 2]; out[d + 3] = 255;
  }
}

// raw RGBA blob + manifest; a node script turns this into a PNG (no canvas dependency needed)
writeFileSync('/tmp/atlas.raw', Buffer.from(out.buffer));
writeFileSync('/tmp/atlas.json', JSON.stringify({ W, H, T, cols, names: TILE_NAMES }));

const stats = TILE_NAMES.map((name, i) => {
  const tile = atlas.tiles[i];
  let r = 0, g = 0, b = 0, n = 0;
  for (let p = 0; p < T * T; p++) {
    const s = p * 4;
    if (tile[s + 3] < 128) continue;
    r += tile[s]; g += tile[s + 1]; b += tile[s + 2]; n++;
  }
  return n ? { name, rgb: [Math.round(r / n), Math.round(g / n), Math.round(b / n)] } : { name, rgb: null };
});
writeFileSync('/tmp/tile-colours.json', JSON.stringify(stats, null, 1));
console.log('tiles:', TILE_NAMES.length, 'atlas', W + 'x' + H);
