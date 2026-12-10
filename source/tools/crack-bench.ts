import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { getAtlas } from '../src/game/blocks/TextureAtlas';
import { T, TILE_PX } from '../src/game/blocks/Tiles';
const a = getAtlas();
const K = 4, N = TILE_PX;
const c = createCanvas(10 * (N * K + 4) + 4, N * K + 8);
const ctx = c.getContext('2d');
ctx.fillStyle = '#3b3b3b'; ctx.fillRect(0, 0, c.width, c.height);
// draw each crack stage over a stone tile so we see it the way the player will
const stone = a.tiles[T.stone];
const tmp = createCanvas(N, N);
const tctx = tmp.getContext('2d');
for (let s = 0; s < 10; s++) {
  const img = tctx.createImageData(N, N);
  const cr = a.tiles[(T as any)['crack_' + s]];
  for (let i = 0; i < N * N; i++) {
    const sr = stone[i*4], sg = stone[i*4+1], sb = stone[i*4+2];
    const ca = cr[i*4+3] / 255;
    img.data[i*4]   = sr * (1-ca) + cr[i*4]   * ca;
    img.data[i*4+1] = sg * (1-ca) + cr[i*4+1] * ca;
    img.data[i*4+2] = sb * (1-ca) + cr[i*4+2] * ca;
    img.data[i*4+3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp as any, 4 + s * (N * K + 4), 4, N * K, N * K);
}
writeFileSync('/home/user/FABLE/crack-bench.png', c.toBuffer('image/png'));
console.log('wrote crack-bench.png');
