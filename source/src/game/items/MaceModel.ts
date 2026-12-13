import * as THREE from 'three';

/**
 * The Mace, as a real voxel model rather than an extruded sprite.
 *
 * Every other held tool is a 16x16 bitmap pushed into three dimensions. That works because a sword,
 * axe or pickaxe is mostly a thin, readable silhouette. A mace is not: its whole identity is a
 * chunky head, and extruding the icon turns that head into a plate that disappears when the item is
 * held edge-on (the -135 degree first-person display yaw). So the head, gold band, studs and haft
 * are assembled from boxes in the same 1/16-block units the rest of the item/block art uses.
 *
 * Frame: x/y 0..1 with the haft's bottom at y=0, exactly like ItemModel's extruded plate, so the
 * existing first-person and dropped-item transforms apply without a special case at the call sites.
 * The model is centred on x = 0.5 and z = 0.
 */

const HEAD = 0x4c4c57;
const HEAD_LIGHT = 0x7e7e8c;
const HEAD_DARK = 0x26262d;
const GOLD = 0xc9963a;
const GOLD_LIGHT = 0xe0b860;
const GRIP = 0x6e5230;
const GRIP_DARK = 0x453320;

interface Part { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; color: number }

/** Parts in 1/16-block units. Decorations sit slightly proud of the box beneath them. */
function parts(): Part[] {
  const p: Part[] = [];
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number): void => {
    p.push({ x0, y0, z0, x1, y1, z1, color });
  };

  // haft and pommel
  box(7.25, 1.2, -1, 8.75, 8.2, 1, GRIP);
  box(6.5, 0, -1.5, 9.5, 1.4, 1.5, GRIP_DARK);
  box(6.9, 1.4, -1.4, 9.1, 2.2, 1.4, GOLD);       // collar under the head
  box(7.0, 3.0, -1.25, 9.0, 3.8, 1.25, GRIP_DARK); // grip wrap
  box(7.0, 5.4, -1.25, 9.0, 6.2, 1.25, GRIP_DARK);

  // head: a broad, slightly stepped block with a lighter top and darker underside
  box(3, 8.2, -3, 13, 14.4, 3, HEAD);
  box(4, 14.4, -2.4, 12, 15.2, 2.4, HEAD_LIGHT);
  box(4, 7.7, -2.2, 12, 8.2, 2.2, HEAD_DARK);

  // gold band around the middle, proud of the head on every side
  box(2.7, 9.7, -3.3, 13.3, 10.9, 3.3, GOLD);
  box(2.7, 10.9, -3.3, 13.3, 11.15, 3.3, GOLD_LIGHT);

  // four side studs. The left/right pair is what reads from the held edge-on angle.
  box(1.8, 11.2, -2.2, 3.2, 12.8, 2.2, GOLD);
  box(12.8, 11.2, -2.2, 14.2, 12.8, 2.2, GOLD);
  box(5.0, 12.2, 3.0, 7.0, 13.6, 4.0, GOLD);
  box(9.0, 12.2, 3.0, 11.0, 13.6, 4.0, GOLD);
  box(5.0, 12.2, -4.0, 7.0, 13.6, -3.0, GOLD);
  box(9.0, 12.2, -4.0, 11.0, 13.6, -3.0, GOLD);

  return p;
}

let cached: THREE.BufferGeometry | null = null;

/** Drop the cached geometry (resource-pack reload / hot module replacement). */
export function invalidateMaceModel(): void {
  cached?.dispose();
  cached = null;
}

/**
 * Merged, vertex-coloured geometry in the item-model frame. Faces get the same directional ramp as
 * BladeModel and ItemModel so the mace sits in the same visual family as everything else.
 */
export function maceGeometry(): THREE.BufferGeometry {
  if (cached) return cached;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  let v = 0;
  const U = 1 / 16;
  const quad = (a: number[], b: number[], c: number[], d: number[], r: number, g: number, bl: number): void => {
    pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) col.push(r, g, bl);
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    v += 4;
  };

  for (const p of parts()) {
    const r = ((p.color >> 16) & 255) / 255, g = ((p.color >> 8) & 255) / 255, b = (p.color & 255) / 255;
    const x0 = p.x0 * U, x1 = p.x1 * U, y0 = p.y0 * U, y1 = p.y1 * U, z0 = p.z0 * U, z1 = p.z1 * U;
    const f = (m: number): [number, number, number] => [Math.min(1, r * m), Math.min(1, g * m), Math.min(1, b * m)];
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], ...f(0.95)); // top
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], ...f(0.58)); // bottom
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ...f(1.00)); // front +z
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], ...f(0.86)); // back -z
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], ...f(0.72)); // left -x
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], ...f(0.80)); // right +x
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  cached = geo;
  return geo;
}
