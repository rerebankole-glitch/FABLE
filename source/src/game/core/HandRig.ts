import * as THREE from 'three';
import { BLOCKS } from '../blocks/Blocks';
import { settings } from './Settings';
import { store } from '../../ui/store';
import { getAtlas } from '../blocks/TextureAtlas';
import { BLOCK_FACE_SHADE, FACE_TILE_ORDER, HAND_FOV, handFovScale, handLightFor, installBlockItemArt, paintItemSprite } from '../renderer/FirstPerson';
import { HandRenderer, enchantLabel, romanNumeral, setBlockDefLookup, type HandArmInput, type HandState } from '../renderer/HandRenderer';

/** The slice of the game the viewmodel reads each frame. Structural, so there is no import cycle. */
export interface HandHost {
  world: { getBiome(x: number, z: number): number; getLight(x: number, y: number, z: number): [number, number] };
  player: {
    body: { x: number; y: number; z: number; inWater: boolean };
    eyeY: number;
    blocking: boolean;
    mode: string;
    inventory: { held: ItemStack | null; offhand: { get(i: number): ItemStack | null }; armor: { items: (ItemStack | null)[] } };
  };
  dimension: string;
  isNight(): boolean;
  fovCurrent: number;
  heldArtVariant(id: string | null): string | undefined;
  swingProgress(): number;
  attackStyle(): '' | 'chop' | 'slash' | 'stab';
  isMining(): boolean;
  mineSwingProgress(): number;
  hitKick(): number;
  hasAttackTarget(): boolean;
  eatProgress(): number;
  eatSwingProgress(): number;
  offSwingProgress(): number;
  bowDrawProgress(): number;
  spyglassProgress(): number;
  handBob(): { x: number; y: number };
  vmSwayOf(): { x: number; y: number };
  vmLandOf(): number;
  vmVertOf(): number;
}

export interface ItemStack { id: string; count: number; durability?: number; ench?: Record<string, number> }

/** What builds the arm of the current skin. */
export interface ArmSource {
  /** key that changes when the arm's look may have changed */
  key(): string;
  slim(): boolean;
  canvas(chest: string): HTMLCanvasElement | null;
  /** called when the uploaded skin is still decoding, so the arm is rebuilt when it arrives */
  request?(): void;
}

/** 3x5 pixel digits for the enchantment level, drawn the way vanilla writes it bottom-left of the crosshair. */
const DIGITS: Record<string, string> = {
  I: '010.010.010.010.010', V: '101.101.101.101.010', X: '101.101.010.101.101',
  '0': '111.101.101.101.111', '1': '010.110.010.010.111', '2': '111.001.111.100.111', '3': '111.001.111.001.111', '4': '101.101.111.001.001',
  '5': '111.100.111.001.111', '6': '111.100.111.101.111', '7': '111.001.010.010.010', '8': '111.101.111.101.111', '9': '111.101.111.001.111',
};

/**
 * The seam between the game and the first-person viewmodel (renderer/HandRenderer.ts). The game
 * keeps a small amount of state about the hand (swing, equip drop, bob, sway) and this gathers it
 * once a frame; it builds the skin's arm, lights the viewmodel, feeds it and draws it.
 *
 * It also owns the two small things Minecraft shows around the hand that belong with it: the name
 * of a newly selected off-hand item, and the level of a weapon's main enchantment beside the
 * crosshair.
 */
export class HandRig {
  readonly view = new HandRenderer();
  private host: HandHost | null = null;
  private arms: ArmSource | null = null;
  private skinCv: HTMLCanvasElement | null = null;
  private skinKey = '';
  private chest = '';
  private skinSlim = false;
  private biomeId = 3;
  private biomeTimer = 0;
  private lightTimer = 0;
  private light = { r: 1, g: 1, b: 1 };
  private swim = 0;
  private blockRaise = 0;
  private offName = { text: '', at: 0 };
  private lastOffId = '';
  private fistWorld = new THREE.Vector3();
  private drawersReady = false;
  private enchCanvas: HTMLCanvasElement | null = null;
  private enchTexture: THREE.CanvasTexture | null = null;
  private enchQuad: THREE.Mesh | null = null;
  private enchShown = '';
  private ench = { key: '', level: 0 };

  constructor() {
    setBlockDefLookup((id) => BLOCKS[id]);
    installBlockItemArt();
  }

  attach(host: HandHost, arms: ArmSource): void {
    this.host = host; this.arms = arms;
  }

  /**
   * Rebuild the arm if the skin or the chestplate changed, sample the biome and the light where
   * the player's head is, and bring the swimming / shield-raise amounts up to date.
   */
  begin(dt: number, aspect: number, zoom = 1): void {
    const g = this.host, arms = this.arms;
    // the shape of the view is remembered even before there is a game to read from (the hand is
    // then posed for the screen it will be drawn on, not for a 16:9 one)
    this.view.setAspect(aspect);
    this.view.setZoom(zoom);
    if (!g) return;
    if (!this.drawersReady) this.initDrawers();
    const s = settings.value;
    const p = g.player;
    const chest = p.inventory.armor.items[1]?.id ?? '';
    const key = arms ? arms.key() : 'none';
    if (arms && (key !== this.skinKey || chest !== this.chest || !this.skinCv)) {
      const slim = arms.slim();
      const canvas = arms.canvas(chest);
      if (canvas) {
        this.skinCv = canvas; this.skinKey = key; this.chest = chest; this.skinSlim = slim;
        const arm: HandArmInput = { canvas, slim, chest, key: key + '|' + chest };
        this.view.setArmSource(arm);
      } else arms.request?.();
    }
    this.view.setAspect(aspect);
    this.view.setZoom(zoom);
    const body = p.body;
    // biome (for tinted grass / leaves in the hand): twice a second is plenty
    this.biomeTimer -= dt;
    if (this.biomeTimer <= 0) {
      this.biomeTimer = 0.5;
      try { this.biomeId = g.world.getBiome(Math.floor(body.x), Math.floor(body.z)); } catch { /* world not ready */ }
    }
    // light where the player's head is
    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.2;
      let sky = 15, block = 0;
      try { [sky, block] = g.world.getLight(Math.floor(body.x), Math.floor(p.eyeY), Math.floor(body.z)); } catch { /* world not ready */ }
      const day = g.dimension === 'void' ? 0 : g.isNight() ? 0.22 : 1;
      this.light = handLightFor(sky, block, day, (s.brightness ?? 0) / 100);
    }
    this.swim += ((body.inWater ? 1 : 0) - this.swim) * (1 - Math.exp(-8 * dt));
    this.blockRaise += ((p.blocking ? 1 : 0) - this.blockRaise) * (1 - Math.exp(-12 * dt));
  }

  /** Light multiplier of the viewmodel right now. */
  handLight(): { r: number; g: number; b: number } { return this.light; }

  /** Blocks in the hand are painted from the world's own texture atlas. */
  private initDrawers(): void {
    let atlas: ReturnType<typeof getAtlas>;
    try { atlas = getAtlas(); } catch { return; }
    this.drawersReady = true;
    this.view.setDrawers({
      tile: (ctx, tile, size, tint, keepAlpha) => atlas.drawTile(ctx, tile, 0, 0, size, tint, 1, keepAlpha),
      // the tile the hotbar icon of this block shows, flat, with alpha kept for cut-out textures
      itemFace: (ctx, id, size) => paintItemSprite(ctx, id, size, (c, tile, s) => atlas.drawTile(c, tile, 0, 0, s, undefined, 1, true)),
      // +x faces darkest, top full, bottom darkest, front faces a little down (Minecraft's face shading)
      faceShade: (tileIndex) => BLOCK_FACE_SHADE[FACE_TILE_ORDER.indexOf(tileIndex)],
      canvas: (size) => { const c = document.createElement('canvas'); c.width = size; c.height = size; return c; },
    });
  }

  /** Feed this frame's state to the viewmodel. */
  update(dt: number): void {
    const g = this.host;
    if (!g) return;
    const s = settings.value;
    const p = g.player;
    const inv = p.inventory;
    const main = inv.held;
    const off = inv.offhand.get(0);
    const offId = off?.id ?? '';
    if (offId !== this.lastOffId) {
      // an item put in the off hand is named for a moment, as a newly selected hotbar item is
      if (offId && s.heldItemTooltips) this.offName = { text: itemName(offId), at: performance.now() };
      this.lastOffId = offId;
    }
    const eating = g.eatProgress(), bow = g.bowDrawProgress(), spyglass = g.spyglassProgress();
    const mining = g.isMining();
    const mineSwing = g.mineSwingProgress();
    const bob = g.handBob(), sway = g.vmSwayOf();
    const state: HandState = {
      main: main ?? null,
      off: off ?? null,
      skinKey: this.skinKey,
      skinSlim: this.skinSlim,
      armorKey: this.chest,
      biomeId: this.biomeId,
      mainVariant: g.heldArtVariant(main?.id ?? null),
      offVariant: g.heldArtVariant(offId || null),
      showHand: s.showHand,
      heldArm: s.heldArm,
      mainSide: s.mainHand === 'left' ? -1 : 1,
      spectator: p.mode === 'spectator',
      swing: g.swingProgress(),
      mainSwing: g.swingProgress(),
      offSwing: g.offSwingProgress(),
      eatSwing: g.eatSwingProgress(),
      attack: g.attackStyle(),
      mining,
      mineSwing,
      kick: g.hitKick(),
      target: g.hasAttackTarget(),
      eating,
      bowDraw: bow,
      spyglass,
      blocking: p.blocking ? 1 : 0,
      blockRaise: this.blockRaise,
      bobX: bob.x, bobY: bob.y,
      swayX: sway.x, swayY: sway.y,
      land: -g.vmLandOf() * 0.5, vert: g.vmVertOf(),
      swim: this.swim,
      mainBusy: eating > 0 || bow > 0 || (mining && mineSwing > 0) || g.swingProgress() < 0.85,
      fov: g.fovCurrent,
      aspect: this.view.camera.aspect,
      light: this.light,
    };
    this.view.update(dt, state);
    this.updateEnchant(main);
  }

  /** Draw the viewmodel into the current target (the caller has cleared depth and disabled autoClear). */
  render(renderer: THREE.WebGLRenderer): void {
    this.layoutEnchant();
    renderer.render(this.view.scene, this.view.camera);
  }

  /** Where the main hand's fist is in the world, for things thrown or dropped from the hand. */
  fistInWorld(camera: THREE.Camera & { fov?: number }): THREE.Vector3 {
    // The hand's camera is at the origin looking down -z with the first-person projection. The
    // fist's point on the screen is put in front of the eye (in the world camera's frame) at the
    // depth it has in the hand, and taken to world space. (The screen position is the point divided
    // by the half-height of the view at its depth and across by the shape of the view: the hand
    // camera keeps the height of its view whatever the window is.)
    const h = this.view.camera;
    const p = this.view.fistLocal();
    const halfT = Math.tan(HAND_FOV * Math.PI / 360);
    const seenDepth = Math.max(0.25, -p.z);
    const across = h.aspect > 0.05 ? Math.min(4, Math.max(0.25, h.aspect)) : 16 / 9;
    const depth = seenDepth * handFovScale(camera.fov ?? 70);
    const x = (p.x / seenDepth) * depth;
    const y = (p.y / (seenDepth * across)) * halfT * depth;
    return this.fistWorld.set(x, y, -depth).applyMatrix4(camera.matrixWorld);
  }

  /**
   * Minecraft writes the level of a weapon's main enchantment to the bottom-left of the crosshair
   * whenever an enchanted tool or weapon is in hand. FABLE draws it in the viewmodel pass, as pixel
   * text.
   */
  private updateEnchant(held: ItemStack | null): void {
    const e = this.ench;
    e.key = ''; e.level = 0;
    if (held?.ench) {
      let best = 0;
      for (const k of Object.keys(held.ench)) {
        const lv = held.ench[k] ?? 0;
        if (lv > best) { best = lv; e.key = k; e.level = lv; }
      }
    }
    const text = e.key ? romanNumeral(e.level) : '';
    if (text === this.enchShown) return;
    this.enchShown = text;
    if (!text) { if (this.enchQuad) this.enchQuad.visible = false; return; }
    const c = this.enchCanvas ?? (this.enchCanvas = document.createElement('canvas'));
    const ctx = c.getContext('2d')!;
    const glyphs = [...text].map((ch) => DIGITS[ch] ?? DIGITS['1']);
    const px = 2, gw = 3 * px, gh = 5 * px, pad = 1;
    c.width = glyphs.length * (gw + px) + pad * 2; c.height = gh + pad * 2;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#ffffff';
    glyphs.forEach((gl, gi) => {
      const rows = gl.split('.');
      rows.forEach((row, ry) => { for (let cx = 0; cx < 3; cx++) if (row[cx] === '1') ctx.fillRect(pad + gi * (gw + px) + cx * px, pad + ry * px, px, px); });
    });
    if (!this.enchTexture) {
      this.enchTexture = new THREE.CanvasTexture(c);
      this.enchTexture.magFilter = THREE.NearestFilter; this.enchTexture.minFilter = THREE.NearestFilter;
      this.enchTexture.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshBasicMaterial({ map: this.enchTexture, transparent: true, depthTest: false, depthWrite: false });
      m.userData.baseColor = 0xc8f0a0; m.userData.shade = 1;
      this.enchQuad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      this.enchQuad.frustumCulled = false;
      this.enchQuad.renderOrder = 5;
      this.view.scene.add(this.enchQuad);
    }
    this.enchTexture.needsUpdate = true;
    this.enchQuad!.visible = true;
  }

  /** Lay the enchantment level just below and left of the crosshair, as vanilla does. */
  private layoutEnchant(): void {
    const q = this.enchQuad;
    if (!q || !q.visible || !this.enchCanvas) return;
    const cam = this.view.camera;
    const vw = window.innerWidth, vh = window.innerHeight;
    const depth = 0.5;
    const halfH = Math.tan(cam.fov * Math.PI / 360) * depth;
    const halfW = halfH * cam.aspect;
    // the world crosshair is 18 css px in the middle of the screen
    const cross = 18;
    const wPx = this.enchCanvas.width * 1.5, hPx = this.enchCanvas.height * 1.5;
    const pxX = (halfW * 2) / vw, pxY = (halfH * 2) / vh;
    q.scale.set(wPx * pxX, hPx * pxY, 1);
    const left = vw / 2 - cross / 2 - 4 - wPx, top = vh / 2 + cross / 2 - hPx + 1;
    q.position.set(-halfW + (left + wPx / 2) * pxX, halfH - (top + hPx / 2) * pxY, -depth);
  }

  /** The name of the main enchantment shown beside the crosshair, '' when there is none. */
  enchantmentName(): string { return this.ench.key ? enchantLabel(this.ench.key) : ''; }
  /** The level shown beside the crosshair (Roman up to X), '' when there is none. */
  enchantmentLevel(): string { return this.ench.key ? romanNumeral(this.ench.level) : ''; }
  /** An off-hand item just put there, for naming it briefly over the hotbar like a selected item. */
  offhandName(): { text: string; at: number } { return this.offName; }
  get aspect(): number { return this.view.camera.aspect; }
  get armReady(): boolean { return this.skinCv !== null; }
  get skinIdText(): string { return this.skinKey; }
}

let itemNameLookup: ((id: string) => string | undefined) | null = null;
/** Tells the rig where item names live (the game's ITEMS table). */
export function setItemNameLookup(fn: (id: string) => string | undefined): void { itemNameLookup = fn; }
function itemName(id: string): string { return itemNameLookup?.(id) ?? id; }
