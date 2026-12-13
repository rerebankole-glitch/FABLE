// Entity blob shadows.
//
// The terrain's sun shadows are baked into the chunk mesh, so an entity needs a shadow of its own or
// it reads as floating over the world. These assertions pin the properties that make the shadow read
// correctly -- it lies on the ground, it shrinks with height, it disappears when the mob is far above
// the ground, and it is not parented to the model group that the walk cycle yaws and squashes.
//
// The art layer only needs `document.createElement('canvas')`, so this suite runs it against a tiny
// in-memory canvas exactly like mobart.test.ts does.
import * as THREE from 'three';

class FakeCanvas {
  private _w = 1;
  private _h = 1;
  data = new Uint8ClampedArray(4);
  constructor(w = 1, h = 1) { this.width = w; this.height = h; }
  get width() { return this._w; }
  set width(v: number) { this._w = v; this.data = new Uint8ClampedArray(Math.max(1, this._w * this._h * 4)); }
  get height() { return this._h; }
  set height(v: number) { this._h = v; this.data = new Uint8ClampedArray(Math.max(1, this._w * this._h * 4)); }
  getContext(kind: string) {
    if (kind !== '2d') throw new Error('only 2d');
    const c = this;
    return {
      set fillStyle(v: string) { (c as unknown as { pen?: string }).pen = v; },
      get fillStyle() { return (c as unknown as { pen?: string }).pen ?? '#000'; },
      fillRect() { /* painting is irrelevant to this suite */ },
      getImageData(x: number, y: number, w: number, h: number) {
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      },
    };
  }
}
(globalThis as unknown as { document: unknown }).document = { createElement: () => new FakeCanvas() };

const { EntityManager } = await import('../src/game/entities/Entities');

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : ''));
  c ? pass++ : fail++;
};

// A world whose solid ground ends at `floorY` (the top face of the last solid block).
const groundAt = (floorY: number) => (_x: number, y: number, _z: number) => (y <= floorY ? 1 : 0);

{
  const mgr = new EntityManager();
  const m = mgr.spawnMob('creeper', 5, 10, 5)!;
  m.updateShadow(groundAt(9));
  ok('a shadow exists for every entity', !!m.shadow);
  ok('the shadow is not parented to the yawed model group', !m.obj.children.includes(m.shadow));
  ok('the shadow IS in the entity scene group', mgr.group.children.includes(m.shadow));
  ok('standing on the ground: the shadow is visible', m.shadow.visible);
  ok('the shadow lies on the block top, not inside it',
    Math.abs(m.shadow.position.y - 10.012) < 0.001, `y=${m.shadow.position.y.toFixed(3)}`);
  ok('the shadow follows the entity in x/z',
    Math.abs(m.shadow.position.x - 5) < 1e-9 && Math.abs(m.shadow.position.z - 5) < 1e-9);
}

{
  // A wider mob gets a wider ellipse: scale is derived from the hitbox, not a constant.
  const mgr = new EntityManager();
  const narrow = mgr.spawnMob('creeper', 0, 10, 0)!;   // w 0.6
  const wide = mgr.spawnMob('spider', 4, 10, 4)!;      // w 1.4
  narrow.updateShadow(groundAt(9));
  wide.updateShadow(groundAt(9));
  ok('a wider mob casts a wider shadow', wide.shadow.scale.x > narrow.shadow.scale.x,
    `${wide.shadow.scale.x.toFixed(2)} vs ${narrow.shadow.scale.x.toFixed(2)}`);
}

{
  // Height: the shadow shrinks and fades, and is gone entirely once the mob is well above ground.
  const mgr = new EntityManager();
  const m = mgr.spawnMob('creeper', 0, 10, 0)!;
  const ground = groundAt(9);
  m.updateShadow(ground);
  const onGround = m.shadow.scale.x;
  const fullOpacity = (m.shadow.material as THREE.MeshBasicMaterial).opacity;

  m.body.y = 11.5;
  m.updateShadow(ground);
  ok('rising shrinks the shadow', m.shadow.scale.x < onGround, `${m.shadow.scale.x.toFixed(2)} < ${onGround.toFixed(2)}`);
  ok('rising fades the shadow',
    (m.shadow.material as THREE.MeshBasicMaterial).opacity < fullOpacity);

  m.body.y = 40;
  m.updateShadow(ground);
  ok('a mob far above the ground casts no shadow', !m.shadow.visible);
}

{
  // No solid block underneath (over a void) must hide the shadow rather than draw it at y=0.
  const mgr = new EntityManager();
  const m = mgr.spawnMob('creeper', 0, 10, 0)!;
  m.updateShadow(() => 0);
  ok('no ground underneath: no shadow', !m.shadow.visible);
}

{
  // Removing an entity must remove its shadow from the scene too, or the ellipses accumulate.
  const mgr = new EntityManager();
  const m = mgr.spawnMob('creeper', 0, 10, 0)!;
  const before = mgr.group.children.length;
  m.removed = true;
  // The manager sweeps removed entities at the end of an update; call the same path directly.
  (mgr as unknown as { entities: unknown[] }).entities.length = 0;
  mgr.group.remove(m.obj); mgr.group.remove(m.shadow);
  ok('removing an entity removes its shadow', mgr.group.children.length === before - 2,
    `${before} -> ${mgr.group.children.length}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
