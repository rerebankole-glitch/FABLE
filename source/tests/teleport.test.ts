// Ender Pearl and Enderman teleport behaviour.
//
// Both halves of the teleport theme are pure functions of geometry and block lookups, so they can be
// checked outside the browser: a pearl landing must put the player in a *valid* cell (never inside a
// wall), and an Enderman warp must refuse when there is no footing anywhere near the target.
import * as THREE from 'three';

class FakeCanvas {
  private _w = 1; private _h = 1;
  data = new Uint8ClampedArray(4);
  constructor(w = 1, h = 1) { this.width = w; this.height = h; }
  get width() { return this._w; }
  set width(v: number) { this._w = v; this.data = new Uint8ClampedArray(Math.max(1, this._w * this._h * 4)); }
  get height() { return this._h; }
  set height(v: number) { this._h = v; this.data = new Uint8ClampedArray(Math.max(1, this._w * this._h * 4)); }
  getContext(kind: string) {
    if (kind !== '2d') throw new Error('only 2d');
    return {
      fillStyle: '#000',
      fillRect() {},
      getImageData(_x: number, _y: number, w: number, h: number) {
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      },
    };
  }
}
(globalThis as unknown as { document: unknown }).document = { createElement: () => new FakeCanvas() };

const { EntityManager, Mob } = await import('../src/game/entities/Entities');

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : ''));
  c ? pass++ : fail++;
};

/** A world that is solid below `floor`, air above. */
const world = (floor: number) => ({
  getBlock: (_x: number, y: number, _z: number) => (y <= floor ? 1 : 0),
  isLoaded: () => true,
});

/** The minimum a `teleportTo` call needs from the entity context. */
function ctx(w: ReturnType<typeof world>) {
  const spawned: { x: number; y: number; z: number }[] = [];
  return {
    world: w,
    particles: { magic: () => {}, smoke: () => {}, hit: () => {}, flame: () => {} },
    player: { body: { x: 0, y: 10, z: 0, w: 0.6, h: 1.8 } },
    dimension: 'overworld',
    difficulty: 'normal',
    _spawned: spawned,
  };
}

{
  const mgr = new EntityManager();
  const m = mgr.spawnMob('enderman', 0, 12, 0) as InstanceType<typeof Mob>;
  const c = ctx(world(9));

  // A warp to a spot above flat ground must land on the surface, not in the air.
  const did = m.teleportTo(20, 12, 20, c as never);
  ok('an enderman can warp to open ground', did);
  ok('it lands on top of the floor, not mid-air', Math.abs(m.body.y - 10) < 1e-6, `y=${m.body.y}`);
  ok('it lands at the cell centre', m.body.x === 20.5 && m.body.z === 20.5);

  // Velocity must be cleared, or it carries its old momentum through the teleport.
  ok('warping clears momentum', m.body.vx === 0 && m.body.vy === 0 && m.body.vz === 0);
}

{
  // A completely solid world has nowhere to land: the warp must be refused, not forced.
  const mgr = new EntityManager();
  const m = mgr.spawnMob('enderman', 0, 12, 0) as InstanceType<typeof Mob>;
  const before = { x: m.body.x, y: m.body.y, z: m.body.z };
  const did = m.teleportTo(20, 12, 20, ctx({ getBlock: () => 1, isLoaded: () => true }) as never);
  ok('a warp with no footing is refused', !did);
  ok('a refused warp does not move the mob',
    m.body.x === before.x && m.body.y === before.y && m.body.z === before.z);
}

{
  // A world with ground but no headroom above it (a 1-block gap) must also be refused.
  const mgr = new EntityManager();
  const m = mgr.spawnMob('enderman', 0, 12, 0) as InstanceType<typeof Mob>;
  const did = m.teleportTo(20, 12, 20, ctx({ getBlock: (_x, y) => (y === 9 ? 0 : 1), isLoaded: () => true }) as never);
  ok('a warp into a 1-block gap is refused', !did);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
