/**
 * Renders a face audit sheet: for each block that has a distinct top / side / bottom, the three
 * tiles are shown side by side. This is the human-readable evidence that the atlas really ships
 * multi-sided art rather than one square reused on every face -- the same thing images 4 and 5 show
 * for a grass block.
 *
 * The atlas is the baked `public/assets/atlas.png`, split through the runtime TextureAtlas so this
 * sheet and the game can never disagree about which tile belongs to which face.
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextureAtlas } from '../src/game/blocks/TextureAtlas';
import { ATLAS_COLS, TILE_NAMES, TILE_PX } from '../src/game/blocks/Tiles';
import { BLOCKS } from '../src/game/blocks/Blocks';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const atlasFile = join(root, 'public', 'assets', 'atlas.png');
const outFile = join(root, '..', 'docs', 'art', 'block-faces.png');

const CELL = 72;
const GAP = 10;
const LABEL = 18;
const COLS = 4;

const atlas = new TextureAtlas();
{
  const img = await loadImage(atlasFile);
  const c = createCanvas(img.width, img.height);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  atlas.applyAtlasImageData(g.getImageData(0, 0, img.width, img.height).data);
}

const GRASS_TINT: [number, number, number] = [0.57, 0.74, 0.35];

/** Tile -> canvas, undoing the baker's bottom-up row order. */
function tileCanvas(t: number, tint?: [number, number, number]) {
  const tile = atlas.tiles[t];
  const c = createCanvas(TILE_PX, TILE_PX);
  const g = c.getContext('2d');
  const img = g.createImageData(TILE_PX, TILE_PX);
  for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) {
    const si = ((TILE_PX - 1 - y) * TILE_PX + x) * 4;
    const di = (y * TILE_PX + x) * 4;
    let r = tile[si], gg = tile[si + 1], b = tile[si + 2];
    const a = tile[si + 3];
    if (a < 200 && tint) { r *= tint[0]; gg *= tint[1]; b *= tint[2]; }
    img.data[di] = r; img.data[di + 1] = gg; img.data[di + 2] = b; img.data[di + 3] = a ? 255 : 0;
  }
  g.putImageData(img, 0, 0);
  return c;
}

const wanted = [
  'grass_block', 'snowy_grass', 'oak_log', 'birch_log',
  'sandstone', 'farmland', 'pumpkin', 'melon',
  'cactus', 'crafting_table', 'furnace', 'chest',
  'barrel', 'bed', 'door_lower_z', 'stone',
];
const rows = Math.ceil(wanted.length / COLS);
const FACES: [number, string][] = [[0, 'top'], [4, 'side'], [1, 'bottom'], [2, 'front']];
const cellW = CELL * FACES.length + GAP * (FACES.length - 1);
const W = COLS * (cellW + 24) + 24;
const H = rows * (CELL + LABEL + 30) + 24;
const sheet = createCanvas(W, H);
const sg = sheet.getContext('2d');
sg.imageSmoothingEnabled = false;
sg.fillStyle = '#1b1e23';
sg.fillRect(0, 0, W, H);
sg.fillStyle = '#e8eef6';
sg.font = 'bold 15px monospace';
sg.fillText('FABLE block faces — top / side / bottom / front from the baked atlas', 24, 26);

wanted.forEach((name, i) => {
  const b = BLOCKS.find((d) => d.name === name);
  if (!b) return;
  const col = i % COLS, row = Math.floor(i / COLS);
  const x = 24 + col * (cellW + 24);
  const y = 50 + row * (CELL + LABEL + 30);
  const tint = b.tint ? GRASS_TINT : undefined;
  FACES.forEach(([fi, label], f) => {
    const tile = b.tiles[fi];
    const tx = x + f * (CELL + GAP);
    sg.fillStyle = '#101216';
    sg.fillRect(tx - 2, y - 2, CELL + 4, CELL + 4);
    sg.drawImage(tileCanvas(tile, tint), tx, y, CELL, CELL);
    sg.fillStyle = '#8f9aa8';
    sg.font = '11px monospace';
    sg.fillText(label, tx + 2, y + CELL + 13);
  });
  sg.fillStyle = '#e8eef6';
  sg.font = 'bold 13px monospace';
  sg.fillText(name, x, y + CELL + 29);
});

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, sheet.toBuffer('image/png'));
console.log(`wrote ${outFile} ${W}x${H}, ${wanted.length} blocks, ${TILE_NAMES.length} atlas tiles`);
