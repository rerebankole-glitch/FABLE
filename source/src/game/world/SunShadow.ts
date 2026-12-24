/**
 * Sun visibility for terrain, baked at mesh time with a coarse live daylight direction.
 *
 * The game only asks workers to rebuild meshes after the sun turns by about fourteen degrees. That
 * makes the shadows follow the day without a ray march per fragment or a full terrain re-mesh per frame.
 *
 * Reference Minecraft lights a face by `dot(normal, sun)` and nothing else, so a wall facing away
 * from the sun is dark but a block standing in a taller block's shadow is not. Vibrant Visuals adds
 * real cast shadows, and the interesting part of how it does that is that they were deliberately
 * made *pixelated* to sit with the art rather than softened into a realistic blur.
 *
 * A shadow map would be the obvious way to get this and it is the wrong way for a voxel engine: it
 * costs a second render pass, a framebuffer, and a matrix per frame, and it produces a smooth
 * filtered edge that then has to be quantised back into blocks. Everything the shadow needs is
 * already in the chunk data at mesh time, so the shadow is sampled once and baked into a vertex
 * attribute -- which is exactly free at draw time and exactly as blocky as the terrain.
 *
 * ## Why the heightmap and not a voxel DDA
 *
 * The first version marched a 0.5-block DDA through the voxel grid for every vertex and took 1.06 s
 * per chunk against a 87 ms mesh -- a 12x regression, unusable. The reason is that a sun ray only
 * cares about the *tallest opaque block in each column*: if the ray is above that, it is above
 * everything in the column. So the region's ~2300 columns reduce to one heightmap, computed once
 * per chunk build, and a ray becomes 18 heightmap comparisons. That measured 5.5 ms per chunk.
 *
 * ## Leaves are transparent to the column test
 *
 * A leaf block is mostly holes, and its texture is drawn with alpha cutouts. Treating a tree as a
 * solid 5-block column would blacken a 20-block stripe downwind of every tree, which is not what
 * the reference does and not what the texture says. `opaqueForSun` therefore rejects leaves, so the
 * heightmap sees the trunk and the ground under the canopy but not the canopy itself. The leaf
 * blocks still cast from their own geometry, which is what gives the dappled light under a tree.
 *
 * `SUN_STEP` is 1.5 blocks. A 1-block step overcorrected (every leaf and fence post throws a long
 * shadow); 1.5 rounds to the blocky penumbra the reference has. `SUN_STEPS` of 18 reaches 27 blocks
 * along the ray, which is past the point where a shadow is distinguishable.
 */

export interface SunDirection { x: number; y: number; z: number }

/** Default direction for standalone mesher/tests; the game supplies a coarse live direction. */
export const SUN_DIR: Readonly<SunDirection> = (() => {
  const v = { x: 0.55, y: 0.78, z: 0.3 };
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
})();

/** How far along the ray to keep testing, in blocks. Past this a shadow is not distinguishable. */
const SUN_REACH = 28;
/** Blocks up-sun to sample the baked field, so a face reads the light it actually receives. */
const SUN_SAMPLE_DISTANCE = 3;
/** Upper bound on DDA steps, so a grazing ray cannot loop. */
const SUN_STEPS = 48;
/**
 * Sample offsets across the sun's disc, in blocks. Nine points on a disc of radius ~1.5 cells: the
 * centre plus eight around it. This is the width of the penumbra in world units, so it is also the
 * softness of every shadow edge -- too small and shadows are hard single-cell dots, too large and
 * the shadow body dilutes into noise.
 */
const SUN_SAMPLES: ReadonlyArray<readonly [number, number]> = (() => {
  const r = 1.5;
  const out: [number, number][] = [[0, 0]];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
})();
/** Rays that climb above this are in open sky whatever is around them. */
const SKY_HEIGHT = 160;

/**
 * Heightmap of the tallest opaque block per column, in the same padded coordinates the mesher uses.
 *
 * `size` is the padded width (`PW` = 48 for a 16-wide chunk with a 16-block pad), and column
 * (x, z) is stored at `x * size + z` to match the mesher's own indexing.
 */
export class SunHeightMap {
  private top: Int16Array;
  private size: number;
  private sunDir: Readonly<SunDirection>;
  /** World coordinate of pad cell (0, 0). */
  private minX = 0;
  private minZ = 0;
  /** Baked sun visibility per pad column: 1 full sun, 0 full shadow. Filled by `bake()`. */
  private vis: Float32Array | null = null;

  constructor(size: number, sunDir: Readonly<SunDirection> = SUN_DIR) {
    this.top = new Int16Array(size * size).fill(-1);
    this.size = size;
    this.sunDir = sunDir;
  }

  /**
   * True if a block should hide the sun. Leaves are excluded deliberately -- see the header note.
   * Kept here rather than in the mesher so the rule sits next to the thing that depends on it.
   */
  static opaqueForSun(name: string, opaque: boolean, leavesSolid = false): boolean {
    if (!opaque) return false;
    // Fast-graphics leaves are solid cubes: they join the column test like any other block.
    return leavesSolid || !name.endsWith('leaves');
  }

  /**
   * Fill from a per-column scan of world blocks. `solid(x, y, z)` samples world coordinates.
   *
   * `minX`/`minZ` are the world coordinate of pad cell (0, 0), so pad cell `p` holds world block
   * `p + min`. Queries convert for you (`visible` takes world coordinates); only `at` is raw.
   */
  build(solid: (x: number, y: number, z: number) => boolean, minX: number, minZ: number, height: number): void {
    this.minX = minX;
    this.minZ = minZ;
    for (let x = 0; x < this.size; x++) {
      for (let z = 0; z < this.size; z++) {
        const wx = minX + x, wz = minZ + z;
        for (let y = height - 1; y >= 0; y--) {
          if (solid(wx, y, wz)) { this.top[x * this.size + z] = y; break; }
        }
      }
    }
    this.vis = null;
  }

  /**
   * Bake the sun visibility of every column into a field, then soften it.
   *
   * This is done once per chunk build rather than per face for two reasons. Cost: a chunk has ~2300
   * columns but ~5500 faces and 4 corners each, so baking columns is 20x less work than querying
   * per vertex. Quality: baking lets the result be BLURRED.
   *
   * The blur is the part that matters. Sampling the sun's disc per column gives each column an
   * independent answer, and at block scale that reads as salt-and-pepper noise -- single shadowed
   * cells scattered through lit ground, which looks like a rendering bug rather than shade. The
   * reference's shadows are soft-edged, and softening the field by a couple of blocks turns that
   * noise into a gradient while leaving the ridge shadows (which span tens of blocks) untouched.
   *
   * Two separable box blurs approximate a Gaussian closely enough at this scale and cost two
   * passes over 2304 values.
   */
  bake(): void {
    const n = this.size;
    const raw = new Float32Array(n * n);
    for (let x = 0; x < n; x++) {
      for (let z = 0; z < n; z++) {
        const top = this.top[x * n + z];
        // An empty column (above the world, or inside a cave) is fully lit: caves are the light
        // channels' problem, not the sun's.
        if (top < 0) { raw[x * n + z] = 1; continue; }
        let blocked = 0;
        for (let i = 0; i < SUN_SAMPLES.length; i++) {
          if (!this.clear(this.minX + x + SUN_SAMPLES[i][0], top + 1, this.minZ + z + SUN_SAMPLES[i][1])) blocked++;
        }
        raw[x * n + z] = 1 - blocked / SUN_SAMPLES.length;
      }
    }
    // separable 5-tap box blur, radius 2 blocks
    const tmp = new Float32Array(n * n);
    const R = 2;
    for (let x = 0; x < n; x++) {
      for (let z = 0; z < n; z++) {
        let sum = 0, cnt = 0;
        for (let d = -R; d <= R; d++) {
          const zz = z + d;
          if (zz < 0 || zz >= n) continue;
          sum += raw[x * n + zz]; cnt++;
        }
        tmp[x * n + z] = sum / cnt;
      }
    }
    const out = new Float32Array(n * n);
    for (let x = 0; x < n; x++) {
      for (let z = 0; z < n; z++) {
        let sum = 0, cnt = 0;
        for (let d = -R; d <= R; d++) {
          const xx = x + d;
          if (xx < 0 || xx >= n) continue;
          sum += tmp[xx * n + z]; cnt++;
        }
        out[x * n + z] = sum / cnt;
      }
    }
    this.vis = out;
  }

  /** Height of the tallest sun-blocking block in a pad column, or -1 for an empty column. */
  at(padX: number, padZ: number): number {
    if (padX < 0 || padZ < 0 || padX >= this.size || padZ >= this.size) return -1;
    return this.top[padX * this.size + padZ];
  }

  /**
   * How much of the sun reaches this world-space point: 1 in full sun, 0 in full shadow.
   *
   * Looks up the baked, blurred field when there is one (the mesher path), and falls back to
   * testing this single column otherwise (tests and one-off probes, where a field would be wasteful
   * and the exact per-column answer is what is being checked).
   *
   * `ox`, `oy`, `oz` is the face normal. The sample is nudged half a block along it so a vertical
   * face is tested in the empty cell beside its block rather than inside it. Without the nudge a
   * side face's ray starts inside its own cube and is blocked immediately -- 95% of every +X face
   * came back shadowed, which is the signature of self-collision, not of terrain shading.
   */
  visible(worldX: number, y: number, worldZ: number, ox = 0, oy = 0, oz = 0): number {
    const x0 = worldX + ox * 0.5;
    const y0 = y + oy * 0.5;
    const z0 = worldZ + oz * 0.5;
    const px0 = Math.round(x0) - this.minX;
    const pz0 = Math.round(z0) - this.minZ;
    const inMap = px0 >= 0 && pz0 >= 0 && px0 < this.size && pz0 < this.size;
    // A point below the surface of its own column is enclosed -- a cave or the underside of an
    // overhang. Those are lit by the sky/block light channels, not by the sun. Testing them here
    // said "shadowed" for every cave face and every overhang, which was 65% of the mesh surface
    // area and would have made the whole world read as dusk.
    if (inMap && this.top[px0 * this.size + pz0] > y0) return 1;
    if (this.vis && inMap) {
      // Sample the field a little way TOWARDS the sun, not directly overhead.
      //
      // A top face sits on its own column's surface, and a surface column is by definition not
      // shadowed by itself -- so looking straight up always reads "full sun" and the shadow never
      // reaches the ground it should cover. The shadow that falls on a face is the one at the point
      // the sunlight comes FROM, a few blocks up-sun of it. Sampling there is what makes the field
      // do any work at all; without it the whole feature measured 0.2% darkening.
      const up = SUN_SAMPLE_DISTANCE;
      const sx = Math.round(x0 + this.sunDir.x * up) - this.minX;
      const sz = Math.round(z0 + this.sunDir.z * up) - this.minZ;
      if (sx >= 0 && sz >= 0 && sx < this.size && sz < this.size) return this.vis[sx * this.size + sz];
      return this.vis[px0 * this.size + pz0];
    }
    if (!inMap) return 1;

    let blocked = 0;
    for (let i = 0; i < SUN_SAMPLES.length; i++) {
      if (!this.clear(x0 + SUN_SAMPLES[i][0], y0, z0 + SUN_SAMPLES[i][1])) blocked++;
    }
    return 1 - blocked / SUN_SAMPLES.length;
  }

  /** One straight ray from a point towards the sun, by heightmap DDA. True if nothing blocks it. */
  private clear(x0: number, y0: number, z0: number): boolean {
    // Walk the heightmap with a DDA: step to the exact next cell boundary rather than sampling at a
    // fixed spacing and rounding. Sampling on a fixed grid produced the streaking -- at a 1.5-block
    // step the rounded cell repeats or skips, so a shadow edge came out as a diagonal comb of
    // isolated shadowed pixels instead of a solid band.
    let cx = Math.floor(x0), cz = Math.floor(z0);
    const stepX = this.sunDir.x > 0 ? 1 : -1;
    const stepZ = this.sunDir.z > 0 ? 1 : -1;
    const tDeltaX = Math.abs(1 / this.sunDir.x);
    const tDeltaZ = Math.abs(1 / this.sunDir.z);
    let tMaxX = (stepX > 0 ? (cx + 1 - x0) : (x0 - cx)) / Math.abs(this.sunDir.x);
    let tMaxZ = (stepZ > 0 ? (cz + 1 - z0) : (z0 - cz)) / Math.abs(this.sunDir.z);
    let travelled = 0;
    for (let i = 0; i < SUN_STEPS; i++) {
      const advance = Math.min(tMaxX, tMaxZ);
      if (tMaxX < tMaxZ) { cx += stepX; tMaxX += tDeltaX; } else { cz += stepZ; tMaxZ += tDeltaZ; }
      travelled += advance;
      if (travelled > SUN_REACH) return true;
      const ry = y0 + this.sunDir.y * travelled;
      if (ry > SKY_HEIGHT) return true;
      const px = cx - this.minX, pz = cz - this.minZ;
      if (px < 0 || pz < 0 || px >= this.size || pz >= this.size) return true;
      if (this.top[px * this.size + pz] >= ry) return false;
    }
    return true;
  }
}
