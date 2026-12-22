import * as THREE from 'three';
import { SKY_FRAG, SKY_VERT } from './Shaders';
import { getAtlas } from '../blocks/TextureAtlas';
import { ATLAS_COLS, ATLAS_ROWS, T } from '../blocks/Tiles';
import { mulberry32 } from '../world/Noise';

export type WeatherKind = 'clear' | 'rain' | 'storm';

const WHITE = new THREE.Color(1, 1, 1);
const VOID_FOG: [number, number, number] = [0.35, 0.08, 0.1];

/** Vertex-shader patch: draw at the far plane (behind everything, never frustum-clipped by camera.far). */
const pinToFarPlane = (shader: { vertexShader: string }) => {
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n\tgl_Position.z = gl_Position.w * 0.99998;');
};

/**
 * Sky dome, sun / moon / stars, clouds, precipitation and fog colour.
 * All objects live in `group`; the game adds it to the scene once.
 * Day time is in ticks 0..24000 (0 = sunrise, 6000 = noon, 12000 = sunset, 18000 = midnight).
 */
export class Environment {
  group = new THREE.Group();
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  sun: THREE.Mesh;
  moon: THREE.Mesh;
  stars: THREE.Points;
  clouds: THREE.Mesh;
  rain: THREE.LineSegments;
  private rainSeg: Float32Array;
  private celestial = new THREE.Group();
  private rainPositions: Float32Array;
  private rainVel: Float32Array;

  // ---- inputs set by the game every frame
  weather: WeatherKind = 'clear';
  cold = false;
  /** Local ice-cave atmosphere; independent of the surface biome climate. */
  coldCave = false;
  underwater = false;
  biomeFog: [number, number, number] | null = null;

  // ---- outputs
  daylight = 1;
  fogColor = new THREE.Color(0xc0d8ff);
  /** Sky-gradient endpoints, shared with the terrain fog shader when Improved Fog is enabled. */
  skyTopColor = new THREE.Color(0x4874c8);
  skyTint = new THREE.Color(0x96bee8);
  /** Colour of sunlight reaching sky-lit block faces: white at noon, orange at sunrise/sunset, blue-grey at night. */
  sunTint = new THREE.Color(1, 1, 1);
  private cNoonLight = new THREE.Color(1, 1, 1);
  private cSunsetLight = new THREE.Color(1.0, 0.78, 0.6);
  private cNightLight = new THREE.Color(0.6, 0.68, 0.95);
  private cRainLight = new THREE.Color(0.8, 0.82, 0.88);
  weatherIntensity = 0;
  private cWaterDeep = new THREE.Color(0x1d4f8a);
  private cIceFog = new THREE.Color(0x9ccce4);
  private cSnowFog = new THREE.Color(0xc9dceb);
  /** Video setting: draw rain / snow particles (the sky still darkens during storms). */
  renderPrecipitation = true;
  lightningFlash = 0;
  sunDir = new THREE.Vector3(0, 1, 0);
  /** shader-pack sun halo strength for the sky dome (0 = off) */
  skyGlow = 0;
  /**
   * True while PostFX composites: the sky then writes LINEAR colour and the composite pass does the
   * single sRGB encode. Set alongside the chunk materials so sky and terrain never disagree about
   * the colour space -- if only one of them encoded, the horizon would not match the ground.
   */
  private linearOut = false;
  /** Drive the sky's colour space from the same predicate that enables PostFX (see Settings.postFxActive). */
  setLinearOut(v: boolean): void { this.linearOut = v; }
  /** cloud layer height in blocks (settings) */
  cloudHeight = 150;
  /** clouds mode (settings): fancy = blocky cells + a second offset layer; fast = one smooth layer */
  cloudMode: 'off' | 'fast' | 'fancy' = 'fancy';
  private cloudsFancy: THREE.Mesh | null = null;
  private cloudTex: THREE.DataTexture | null = null;
  /** Apply the clouds mode: texture filtering plus the fancy second layer. No-op when unchanged. */
  setCloudMode(mode: 'off' | 'fast' | 'fancy'): void {
    if (mode === this.cloudMode && this.cloudTex) return;
    this.cloudMode = mode;
    const tex = this.cloudTex;
    if (tex) {
      if (mode === 'fancy') { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; }
      else { tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; }
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
    }
    if (this.cloudsFancy) this.cloudsFancy.visible = mode === 'fancy' && this.clouds.visible;
  }

  // Day sky measured off Minecraft screenshots (the player sent a stack of them):
  //   zenith  rgb( 72, 116, 200)   #4874c8
  //   horizon rgb(150, 190, 232)   #96bee8
  // The previous values (#78a7ff over #c0d8ff) were too saturated and too pale - the pair sat at
  // roughly the same value as the old horizon across the whole dome, so the sky read as one flat
  // sheet of blue. Minecraft's dome has a real vertical gradient: a deeper blue overhead easing
  // into a pale, almost white-blue at the horizon.
  private cDaySky = new THREE.Color(0x4874c8);
  private cDayHorizon = new THREE.Color(0x96bee8);
  private cNightSky = new THREE.Color(0x02030a);
  private cNightHorizon = new THREE.Color(0x0a1020);
  private cSunset = new THREE.Color(0xff8c4a);
  private cRainSky = new THREE.Color(0x4a5566);
  private cRainHorizon = new THREE.Color(0x6a7482);
  private cVoidSky = new THREE.Color(0x0b0512);
  private cVoidHorizon = new THREE.Color(0x2a1245);
  private cWater = new THREE.Color(0x0c2f5c);
  private tmpA = new THREE.Color();
  private tmpB = new THREE.Color();
  private tmpC = new THREE.Color();
  private cloudDrift = 0;
  private isVoid = false;
  private farPlane = 296;
  /** Constant scene lights: entities scale their own material colour by block/sky light, so these stay fixed. */
  ambient = new THREE.AmbientLight(0xffffff, 2.6);
  sunLight = new THREE.DirectionalLight(0xffffff, 1.0);
  private cloudFade = { value: 200 };

  constructor() {
    this.sunLight.position.set(0.4, 1, 0.25);
    this.group.add(this.ambient, this.sunLight, this.sunLight.target);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunset: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) }, uSunsetAmount: { value: 0 }, uVoid: { value: 0 }, uGlow: { value: 0 }, uNight: { value: 0 },
      },
    });
    this.skyMat.defines = {};
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), this.skyMat);
    this.skyMesh.renderOrder = -10;
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    const atlas = getAtlas();
    const mkCel = (tile: number, size: number, additive: boolean) => {
      const col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS);
      const g = new THREE.PlaneGeometry(size, size);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / ATLAS_COLS, (row + (1 - uv.getY(i))) / ATLAS_ROWS);
      const m = new THREE.MeshBasicMaterial({ map: atlas.texture, transparent: true, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      m.onBeforeCompile = pinToFarPlane;
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = -9;
      mesh.frustumCulled = false;
      return mesh;
    };
    this.sun = mkCel(T.sun, 60, true);
    this.moon = mkCel(T.moon, 38, false);
    this.celestial.add(this.sun, this.moon);

    const rnd = mulberry32(1234);
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(420);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    starMat.onBeforeCompile = pinToFarPlane;
    this.stars = new THREE.Points(sg, starMat);
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
    this.celestial.add(this.stars);
    this.celestial.frustumCulled = false;
    this.group.add(this.celestial);

    // Clouds.
    //
    // Minecraft clouds are unions of flat rectangles on a fixed 12-block grid: a smooth noise
    // field is sampled once per grid cell and each cell is wholly on or off, so every edge is a
    // straight axis-aligned segment and the layer reads as stacked white slabs. The old layer
    // thresholded a per-pixel fractal, which gave organic blob silhouettes and, seen at grazing
    // angles, huge stretched triangles.
    //
    // So: evaluate a tileable fractal field at CELL centres only, then fill whole cells. With a
    // 512-block texture tile (see update(): repeat cancels the plane scale) and 32 cells across,
    // one cell is 16 blocks on the ground -- the same chunky rectangle scale as vanilla.
    const cw = 256;
    const cellPx = 8;
    const cells = cw / cellPx;
    const cdata = new Uint8Array(cw * cw * 4);
    const mkLat = (seed: number) => {
      const r = mulberry32(seed);
      const a = new Float32Array(64 * 64);
      for (let i = 0; i < a.length; i++) a[i] = r();
      return a;
    };
    const latA = mkLat(99), latB = mkLat(7), latC = mkLat(31);
    const latVal = (lat: Float32Array, period: number, cx: number, cy: number): number => {
      const fx = (cx / cells) * period, fy = (cy / cells) * period;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const w = (a: number, b: number) => lat[(((b % period) + period) % period) * period + (((a % period) + period) % period)];
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = w(x0, y0) + (w(x0 + 1, y0) - w(x0, y0)) * sx;
      const b = w(x0, y0 + 1) + (w(x0 + 1, y0 + 1) - w(x0, y0 + 1)) * sx;
      return a + (b - a) * sy;
    };
    for (let cy = 0; cy < cells; cy++) {
      for (let cx = 0; cx < cells; cx++) {
        const f = latVal(latA, 6, cx, cy) * 0.55 + latVal(latB, 13, cx, cy) * 0.30 + latVal(latC, 27, cx, cy) * 0.15;
        if (f <= 0.53) continue;
        for (let y = cy * cellPx; y < (cy + 1) * cellPx; y++) {
          for (let x = cx * cellPx; x < (cx + 1) * cellPx; x++) {
            const i = (y * cw + x) * 4;
            cdata[i] = 255; cdata[i + 1] = 255; cdata[i + 2] = 255; cdata[i + 3] = 255;
          }
        }
      }
    }
    const ctex = new THREE.DataTexture(cdata, cw, cw, THREE.RGBAFormat);
    ctex.magFilter = THREE.NearestFilter; ctex.minFilter = THREE.NearestFilter;
    ctex.wrapS = ctex.wrapT = THREE.RepeatWrapping;
    ctex.repeat.set(2, 2);
    ctex.needsUpdate = true;
    this.cloudTex = ctex;
    const cg = new THREE.PlaneGeometry(2048, 2048);
    cg.rotateX(-Math.PI / 2);
    const mkCloudMat = (opacity: number) => {
      const m = new THREE.MeshBasicMaterial({ map: ctex, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false });
      // fade the clouds out towards the far plane instead of clipping them hard
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uCloudFade = this.cloudFade;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCloudDist;').replace('#include <project_vertex>', '#include <project_vertex>\n\tvCloudDist = length(mvPosition.xyz);');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCloudFade;\nvarying float vCloudDist;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a *= 1.0 - smoothstep(uCloudFade * 0.55, uCloudFade, vCloudDist);');
      };
      return m;
    };
    this.clouds = new THREE.Mesh(cg, mkCloudMat(0.92));
    this.clouds.position.y = 150;
    this.clouds.renderOrder = -8;
    this.clouds.frustumCulled = false;
    this.group.add(this.clouds);
    // Fancy graphics: a second slab offset below/ahead of the main layer, so the cloud deck gets
    // parallax depth instead of reading as one flat sheet (the reference's 3D-ish fancy clouds).
    this.cloudsFancy = new THREE.Mesh(cg, mkCloudMat(0.5));
    this.cloudsFancy.position.y = 142;
    this.cloudsFancy.renderOrder = -8;
    this.cloudsFancy.frustumCulled = false;
    this.cloudsFancy.visible = false;
    this.group.add(this.cloudsFancy);

    // rain: drawn as short vertical streaks (line segments); snow reuses the same buffer with short segments
    const rn = 1400;
    this.rainPositions = new Float32Array(rn * 3);
    this.rainVel = new Float32Array(rn);
    this.rainSeg = new Float32Array(rn * 6);
    for (let i = 0; i < rn; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 40;
      this.rainPositions[i * 3 + 1] = Math.random() * 30;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 40;
      this.rainVel[i] = 14 + Math.random() * 6;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainSeg, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9fb8ff, transparent: true, opacity: 0, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.group.add(this.rain);
  }

  flashLightning(): void { this.lightningFlash = 1; }

  /** [near, far] fog distances for a render distance in chunks. */
  fogRange(renderDistance: number): [number, number] {
    this.farPlane = renderDistance * 16 + 200; // mirrors Game.applySettings camera.far
    const far = renderDistance * 16;
    // Fog used to start at 62% of the draw distance, which washed out the far half of every vista -
    // the player's screenshots keep distant terrain crisp and readable, and that depth is a large
    // part of why they look open. Start at 84% and finish right at the edge, so terrain stays
    // legible for almost the whole draw distance and only the last few blocks blend out.
    let near = far * 0.84, f = far * 1.0;
    if (this.weatherIntensity > 0) { near *= 1 - this.weatherIntensity * 0.40; f *= 1 - this.weatherIntensity * 0.22; }
    if (this.cold && this.weatherIntensity > 0) { near *= 1 - this.weatherIntensity * 0.06; f *= 1 - this.weatherIntensity * 0.08; }
    if (this.isVoid) { near = far * 0.55; f = far * 0.94; }
    if (this.coldCave) { near = Math.min(near, far * 0.34); f = Math.min(f, far * 0.62); }
    if (this.underwater) { near = 3; f = 22 + this.daylight * 10; }
    return [Math.max(2, near), Math.max(6, f)];
  }

  /**
   * @param dt seconds
   * @param dayTime ticks 0..24000
   * @param camPos camera position (sky follows it)
   * @param getTop terrain height lookup (used to keep rain above ground)
   * @param clouds whether to draw clouds (also implies "overworld" visuals)
   */
  update(dt: number, dayTime: number, camPos: THREE.Vector3, getTop: (x: number, z: number) => number, clouds: boolean): void {
    // Game signals the Void by freezing time at 18000, disabling clouds and forcing the void fog colour.
    this.isVoid = !clouds && dayTime === 18000 && !!this.biomeFog && this.biomeFog[0] === VOID_FOG[0] && this.biomeFog[1] === VOID_FOG[1] && this.biomeFog[2] === VOID_FOG[2];
    const angle = ((dayTime / 24000) * Math.PI * 2) - Math.PI / 2; // sunrise at 0, noon 6000
    const sunY = Math.sin(angle + Math.PI / 2);
    // sun rises in +x and sets in -x, arcing over +z
    this.sunDir.set(Math.cos(angle + Math.PI / 2), sunY, 0.25).normalize();
    this.celestial.position.copy(camPos);
    this.skyMesh.position.copy(camPos);
    // Orient the square discs along the arc (their "up" is the arc tangent) so they stay upright at noon
    // instead of rolling arbitrarily when lookAt's world-up becomes parallel to the view direction.
    const a = angle + Math.PI / 2;
    this.sun.up.set(-Math.sin(a), Math.cos(a), 0);
    this.moon.up.set(Math.sin(a), -Math.cos(a), 0);
    this.sun.position.copy(this.sunDir).multiplyScalar(400);
    this.sun.lookAt(camPos);
    this.moon.position.copy(this.sunDir).multiplyScalar(-400);
    this.moon.lookAt(camPos);
    this.stars.rotation.set(0, 0, (dayTime / 24000) * Math.PI * 2);
    this.clouds.visible = clouds;
    if (this.cloudsFancy) this.cloudsFancy.visible = clouds && this.cloudMode === 'fancy';
    // keep the cloud plane inside the camera frustum (camera.far = renderDistance*16+200) without changing cloud size
    const k = Math.min(1, (this.farPlane * 0.92) / 1024);
    this.cloudFade.value = this.farPlane * 0.9;
    this.clouds.scale.setScalar(k);
    this.clouds.position.x = camPos.x; this.clouds.position.z = camPos.z;
    this.clouds.position.y = Math.max(this.cloudHeight, camPos.y + 40);
    if (this.cloudsFancy) {
      this.cloudsFancy.scale.setScalar(k);
      this.cloudsFancy.position.x = camPos.x + 26; this.cloudsFancy.position.z = camPos.z + 34;
      this.cloudsFancy.position.y = Math.max(this.cloudHeight - 7, camPos.y + 33);
    }
    this.cloudDrift += dt * 0.6;
    const ctex = (this.clouds.material as THREE.MeshBasicMaterial).map!;
    ctex.repeat.set(4 * k, 4 * k);
    ctex.offset.x = ((camPos.x + this.cloudDrift) / 512) % 1;
    ctex.offset.y = (camPos.z / 512) % 1;

    // weather blend
    const target = this.weather === 'clear' ? 0 : this.weather === 'storm' ? 1 : 0.7;
    this.weatherIntensity += (target - this.weatherIntensity) * Math.min(1, dt * 0.35);
    if (this.weatherIntensity < 0.01) this.weatherIntensity = 0;
    const rainT = this.weatherIntensity;

    // daylight curve
    let day = THREE.MathUtils.clamp((sunY + 0.1) / 0.32, 0, 1);
    day = day * day * (3 - 2 * day);
    const sunset = THREE.MathUtils.clamp(1 - Math.abs(sunY) / 0.2, 0, 1);

    this.tmpA.copy(this.cNightSky).lerp(this.cDaySky, day);
    this.tmpB.copy(this.cNightHorizon).lerp(this.cDayHorizon, day);
    if (this.cold) { this.tmpA.lerp(WHITE, 0.08 * day); this.tmpB.lerp(WHITE, 0.15 * day); }
    this.tmpA.lerp(this.cRainSky, rainT * (0.3 + day * 0.6));
    this.tmpB.lerp(this.cRainHorizon, rainT * (0.3 + day * 0.6));
    if (this.isVoid) { this.tmpA.copy(this.cVoidSky); this.tmpB.copy(this.cVoidHorizon); day = 0.35; }
    if (this.biomeFog) { this.tmpC.setRGB(this.biomeFog[0], this.biomeFog[1], this.biomeFog[2]); this.tmpB.lerp(this.tmpC, this.isVoid ? 0.6 : 0.5 * day); }
    if (this.coldCave) {
      // Ice-cave haze is a subtle cool-blue distance veil, separate from the overworld's surface fog.
      this.tmpA.lerp(this.cIceFog, 0.08);
      this.tmpB.lerp(this.cIceFog, 0.38);
    } else if (this.cold && rainT > 0.05) this.tmpB.lerp(this.cSnowFog, rainT * 0.2);

    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4);
    if (this.lightningFlash > 0) { this.tmpA.lerp(WHITE, this.lightningFlash * 0.7); this.tmpB.lerp(WHITE, this.lightningFlash * 0.6); }

    (this.skyMat.uniforms.uTop.value as THREE.Color).copy(this.tmpA);
    (this.skyMat.uniforms.uHorizon.value as THREE.Color).copy(this.tmpB);
    (this.skyMat.uniforms.uSunset.value as THREE.Color).copy(this.cSunset);
    (this.skyMat.uniforms.uSunDir.value as THREE.Vector3).copy(this.sunDir);
    this.skyMat.uniforms.uSunsetAmount.value = sunset * (1 - rainT) * (this.isVoid ? 0 : 1);
    this.skyMat.uniforms.uGlow.value = this.skyGlow * (1 - rainT) * (this.isVoid ? 0 : 1);
    // keep the sky's colour-space define in step with the world materials
    const wantLinear = this.linearOut;
    const hasLinear = this.skyMat.defines?.LINEAR_OUT !== undefined;
    if (wantLinear !== hasLinear) {
      this.skyMat.defines = wantLinear ? { LINEAR_OUT: '1' } : {};
      this.skyMat.needsUpdate = true;
    }
    this.skyMat.uniforms.uVoid.value = this.isVoid ? 1 : 0;
    (this.skyMat.uniforms.uMoonDir.value as THREE.Vector3).copy(this.sunDir).multiplyScalar(-1);
    this.skyMat.uniforms.uNight.value = this.isVoid ? 0 : Math.max(0, Math.min(1, (0.25 - this.daylight) / 0.25));
    this.sun.visible = this.moon.visible = !this.isVoid;
    (this.stars.material as THREE.PointsMaterial).opacity = this.isVoid ? 0.9 : (1 - day) * (1 - rainT) * 0.9;
    (this.sun.material as THREE.MeshBasicMaterial).opacity = 1 - rainT * 0.85;
    (this.moon.material as THREE.MeshBasicMaterial).opacity = 1 - rainT * 0.85;
    (this.clouds.material as THREE.MeshBasicMaterial).color.setScalar(0.14 + 0.86 * day - rainT * 0.35 * day);
    (this.clouds.material as THREE.MeshBasicMaterial).opacity = 0.75 + rainT * 0.25;
    if (this.cloudsFancy) (this.cloudsFancy.material as THREE.MeshBasicMaterial).opacity = 0.34 + rainT * 0.2;

    // fog colour & daylight
    this.fogColor.copy(this.tmpB);
    if (this.underwater) this.fogColor.copy(this.cWater).lerp(this.cWaterDeep, day);
    // night floor 0.3: a moonlit surface stays readable (caves still go near-black because their sky light is 0)
    this.daylight = this.isVoid ? 0.35 : Math.max(0.3, day * (1 - rainT * 0.4));
    if (this.lightningFlash > 0) this.daylight = Math.min(1, this.daylight + this.lightningFlash);
    this.skyTopColor.copy(this.tmpA);
    this.skyTint.copy(this.tmpB);
    // sunlight colour on block faces
    this.sunTint.copy(this.cNightLight).lerp(this.cNoonLight, day);
    this.sunTint.lerp(this.cSunsetLight, sunset * day * 0.85);
    this.sunTint.lerp(this.cRainLight, rainT * 0.6);
    if (this.isVoid) this.sunTint.setRGB(0.85, 0.55, 0.6);
    if (this.lightningFlash > 0) this.sunTint.lerp(WHITE, this.lightningFlash);

    // rain / snow particles
    if (rainT > 0.02 && !this.isVoid && this.renderPrecipitation) {
      this.rain.visible = true;
      const mat = this.rain.material as THREE.LineBasicMaterial;
      mat.opacity = rainT * (this.cold ? 0.85 : 0.55);
      mat.color.set(this.cold ? 0xf4f8ff : 0x9fb8ff);
      const p = this.rainPositions, seg = this.rainSeg;
      const fall = this.cold ? 0.25 : 1;
      const len = this.cold ? 0.08 : 0.6;   // streak length: long for rain, a dot for snow
      const groundY = getTop(Math.floor(camPos.x), Math.floor(camPos.z));
      for (let i = 0; i < this.rainVel.length; i++) {
        p[i * 3 + 1] -= this.rainVel[i] * dt * fall;
        if (this.cold) p[i * 3] += Math.sin((i + this.cloudDrift * 3) * 0.5) * dt * 0.4;
        if (camPos.y + p[i * 3 + 1] < groundY - 2 || p[i * 3 + 1] < -12) {
          p[i * 3] = (Math.random() - 0.5) * 40; p[i * 3 + 1] = 16 + Math.random() * 12; p[i * 3 + 2] = (Math.random() - 0.5) * 40;
        }
        const o = i * 6;
        seg[o] = p[i * 3]; seg[o + 1] = p[i * 3 + 1]; seg[o + 2] = p[i * 3 + 2];
        seg[o + 3] = p[i * 3]; seg[o + 4] = p[i * 3 + 1] + len; seg[o + 5] = p[i * 3 + 2];
      }
      this.rain.position.copy(camPos);
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else this.rain.visible = false;
  }

  dispose(): void {
    this.skyMesh.geometry.dispose(); this.skyMat.dispose();
    (this.sun.material as THREE.Material).dispose(); (this.moon.material as THREE.Material).dispose();
    this.stars.geometry.dispose(); (this.stars.material as THREE.Material).dispose();
    this.clouds.geometry.dispose(); (this.clouds.material as THREE.Material).dispose();
    this.rain.geometry.dispose(); (this.rain.material as THREE.Material).dispose();
  }
}
