import * as THREE from 'three';
import { itemPixels, itemArtSize } from '../items/Icons';

/**
 * The small pieces of the first-person viewmodel that have to look at an item's own sprite or draw
 * an item as a shape rather than as a slab. Kept beside FirstPerson.ts so that file stays about
 * posing.
 */

/** The sprite's direction in model space that points at the pointy end of a tool, or null when it is ambiguous. */
export interface Tip { dx: number; dy: number }
export const UP: Tip = { dx: 0, dy: 1 };
export const RIGHT: Tip = { dx: 1, dy: 0 };

const tipCache = new Map<string, Tip | null>();
export const GRIP_INSET = 0.13;

function alphaOf(pix: ImageData, u: number, v: number): number {
  const size = pix.width;
  const x = Math.min(size - 1, Math.max(0, Math.round(u * size))), y = Math.min(size - 1, Math.max(0, Math.round((1 - v) * size)));
  return pix.data[(y * size + x) * 4 + 3];
}

/**
 * Reads the end of a stick-like sprite. The fist grips it low down its length, so the sprite's
 * centre line is sampled at the grip and a little above it; whichever way the line of that sample
 * points -- straight up, or up and to the right (the diagonal hand-held sprites) -- is the way the
 * pointy end goes. Null when the sprite has no clear centre line (blobs, shields, bow frames) or is
 * painted corner to corner all the way (a sword, a mace: see tipOfPixels).
 */
export function tipAt(id: string, artKey?: string): Tip | null {
  return tipOfPixels(itemPixels(id, artKey), Math.max(4, Math.round(itemArtSize(id, artKey))));
}

/**
 * What tipAt reads off a sprite: `pix` is the sprite's pixels (square), `n` the art's own resolution.
 *
 * A sprite that is painted from its bottom-left corner to its top-right corner -- a pixel or two wide
 * where it begins, where a fist closes on the handle, and again where it ends, at the point of the
 * blade -- is a hand-held sprite painted on the diagonal, whatever its shape in between: swords,
 * maces and spears are like that, their hilt or butt in the bottom-left corner and their point in the
 * top-right one. (Its middle is too wide for the two samples above to read it.) Any other sprite is
 * read at the grip: up, diagonal, or nothing when it has no clear centre line there.
 */
export function tipOfPixels(pix: ImageData, n: number): Tip | null {
  let tip: Tip | null = null;
  try {
    const size = pix.width;
    const alpha = (u: number, v: number): number => {
      const x = Math.min(size - 1, Math.max(0, Math.round(u * size))), y = Math.min(size - 1, Math.max(0, Math.round((1 - v) * size)));
      return pix.data[(y * size + x) * 4 + 3];
    };
    const row = (v: number): [number, number] | null => {
      let lo = -1, hi = -1;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        if (alpha(u, v) > 128) { if (lo < 0) lo = i; hi = i; }
      }
      if (lo < 0) return null;
      // a thin slice of a handle, not the wide head of a tool
      return (hi - lo + 1) / n <= 0.38 ? [(lo + hi + 1) / 2 / n, (hi - lo + 1) / n] : null;
    };
    const low = row(GRIP_INSET + 0.02), high = row(GRIP_INSET + 0.3);
    if (low && high) {
      const du = high[0] - low[0];
      if (du > 0.12) tip = { dx: Math.SQRT1_2, dy: Math.SQRT1_2 };
      else if (Math.abs(du) < 0.06) tip = UP;
    }
    if (!tip && cornerToCorner(alpha, n)) tip = { dx: Math.SQRT1_2, dy: Math.SQRT1_2 };
  } catch { tip = null; }
  return tip;
}

/** A hand-held sprite painted on the diagonal from corner to corner (see tipOfPixels). */
function cornerToCorner(alpha: (u: number, v: number) => number, n: number): boolean {
  const unit = 1 / n;
  // along the diagonal, k cells in from a corner: the cells within one of it across (a band three wide at most)
  const band = (fromCorner: number, k: number): number => {
    // the diagonal cell k in from the corner, and the one beside it that the line runs through
    let count = 0;
    for (let j = -1; j <= 1; j++) {
      const a = fromCorner > 0 ? k : n - 1 - k, b = fromCorner > 0 ? k + j : n - 1 - (k + j);
      if (a >= 0 && a < n && b >= 0 && b < n && alpha((a + 0.5) * unit, 1 - (b + 0.5) * unit) > 128) count++;
    }
    return count;
  };
  // (one cell wide, or two: a handle, the point of a blade)
  const thin = (fromCorner: number): boolean => band(fromCorner, 0) >= 1 && band(fromCorner, 0) <= 2 && band(fromCorner, 1) >= 1 && band(fromCorner, 2) >= 1;
  return thin(1) && thin(-1);
}

/** A cuboid given in block units with its own tile per face: [x0,y0,z0,x1,y1,z1] and tiles [top, bottom, +z, -z, +x, -x]. */
export interface ModelBox { box: [number, number, number, number, number, number]; tiles: [number, number, number, number, number, number] }

/** Face order of BoxGeometry (+x,-x,+y,-y,+z,-z) -> index in a box's tile list [top, bottom, +z, -z, +x, -x]. */
const FACE_TILE = [4, 5, 0, 1, 2, 3];
/** Minecraft's face shading. */
const FACE_SHADE = [0.6, 0.6, 1, 0.5, 0.8, 0.8];

/**
 * A block drawn as the handful of boxes its own texture net describes (the lantern's body, cap and
 * loop), centred on the origin so the pose turns it about its middle. `drawTile` paints one 16x16
 * atlas tile; `mats` collects the materials for the hand's light.
 */
export function modelBoxGeometry(
  boxes: ModelBox[],
  drawTile: (ctx: CanvasRenderingContext2D, tile: number, shade: number) => void,
  mats: THREE.MeshBasicMaterial[],
): THREE.Group {
  const group = new THREE.Group();
  const tileMats = new Map<number, THREE.MeshBasicMaterial>();
  const material = (tile: number): THREE.MeshBasicMaterial => {
    let m = tileMats.get(tile);
    if (m) return m;
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    drawTile(c.getContext('2d')!, tile, 1);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, depthTest: false, depthWrite: false, vertexColors: true, side: THREE.DoubleSide });
    m.userData.baseColor = 0xffffff; m.userData.shade = 1;
    tileMats.set(tile, m); mats.push(m);
    return m;
  };
  for (const part of boxes) {
    const b = part.box;
    const g = new THREE.BoxGeometry(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
    g.translate((b[0] + b[3]) / 2 - 0.5, (b[1] + b[4]) / 2 - 0.5, (b[2] + b[5]) / 2 - 0.5);
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let face = 0; face < 6; face++) {
      const shade = FACE_SHADE[face];
      for (let v = 0; v < 4; v++) colors.fill(shade, (face * 4 + v) * 3, (face * 4 + v) * 3 + 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(g, FACE_TILE.map((t) => material(part.tiles[t])));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}
