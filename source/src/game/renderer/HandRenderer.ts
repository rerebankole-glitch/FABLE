import * as THREE from 'three';
import { buildSkinArmMesh } from '../core/SkinTexture';
import type { BlockDef } from '../blocks/Blocks';
import {
  REST_ARM, applyAffine, applyHandLight, armPose, blockPose, buildHeldBlock, buildHeldItem,
  HAND_FOV, blockFist, fistCentreOf, fistForAspect, fistOf, gripFor, heldArmFist, heldArmTo, heldArtOf, heldDisplayFor, heldItemInfo, heldLayoutFor, heldSpriteMatrix, holdClassOf, VANILLA_SWING_STYLE, isHandledItem, installBlockItemArt, itemPose, restingFist, swingTerms, HELD_SWING,
  setHandFov,
  type ArmPoseInput, type BlockDrawers, type BuiltHeld, type HeldDisplay, type HeldPoseInput, type HoldClass, type SwingStyle,
} from './FirstPerson';

/**
 * The game's first-person viewmodel: the player's two arms and whatever they hold.
 *
 * Everything about WHERE the hand and the held thing sit is in FirstPerson.ts (pure maths, tested
 * in node); this file owns the objects and feeds that maths the game's state every frame:
 *
 *   group (bob, sway, landing dip)
 *     item (posed by itemPose; its grip point is set on the fist)
 *     arm  (posed by armPose, in skin pixels)
 *
 * A held block is held the same way: the little arm is set under the cube (see blockPose).
 *
 * Both hands exist all the time; the off hand is drawn only when something is in its slot, which
 * is how Minecraft does it. The main hand is the right one unless Controls > Main Hand says left. The main hand is whichever side Controls > Main Hand says, the off hand
 * is the other one. The whole viewmodel is drawn in its own scene through a fixed 70 degree camera
 * (like vanilla's separate hand projection) after the world, so it never clips into terrain and
 * never changes size with the world FOV.
 */

/** Per-tool first-person swing shaping, in the same axes as Java's transformFirstPersonItem. */
export const TOOL_SWING: Record<string, SwingStyle> = {
  sword: { ry: -8, rz: -36, rx: -64, px: 0, py: 0, pz: -0.22 },
  pickaxe: { ry: -10, rz: -12, rx: -106, px: 0, py: -0.2, pz: 0 },
  axe: { ry: -12, rz: -30, rx: -98, px: 0, py: -0.12, pz: -0.1 },
  shovel: { ry: 12, rz: -8, rx: -96, px: 0, py: -0.14, pz: 0 },
  hoe: { ry: -18, rz: -40, rx: -54, px: 0, py: 0, pz: 0 },
};


/**
 * A held block's swing: the fist jabs with the cube, smaller than the bare fist does, and the cube
 * stays turned towards the player so all three of its faces can be read.
 */
const BLOCK_JAB: SwingStyle = { ry: -10, rz: -12, rx: 0, px: -0.1, py: 0.04, pz: -0.1 };

/** How far the off hand gives way while the main hand is busy. */
const OFFHAND_GIVE = 0.035;
/** How far the arm that holds a block leans in from straight up (degrees): it comes in under the cube from the corner. */
const BLOCK_ARM_LEAN = 42;

/**

/** 3x5 pixel digits for the enchantment level, drawn the way vanilla writes it bottom-left of the crosshair. */
const DIGITS: Record<string, string> = {
  I: '010.010.010.010.010', V: '101.101.101.101.010', X: '101.101.010.101.101',
  '0': '111.101.101.101.111', '1': '010.110.010.010.111', '2': '111.001.111.100.111', '3': '111.001.111.001.111', '4': '101.101.111.001.001',
  '5': '111.100.111.001.111', '6': '111.100.111.101.111', '7': '111.001.010.010.010', '8': '111.101.111.101.111', '9': '111.101.111.001.111',
};

/** I..X, then plain numbers (FABLE's own enchantments go higher than vanilla's V). */
export function romanNumeral(n: number): string {
  if (n <= 0) return '';
  if (n > 10) return String(n);
  return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1];
}

/** Plain name of an enchantment key ('sharpness' -> 'Sharpness', 'fire_aspect' -> 'Fire Aspect'). */
export function enchantLabel(key: string): string {
  return key.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

export interface HandStack { id: string; count: number; durability?: number; ench?: Record<string, number> }

export interface HandArmInput {
  /** the skin's arm net (already composited with the sleeve) */
  canvas: HTMLCanvasElement;
  slim: boolean;
  /** chestplate id worn, '' for none */
  chest: string;
  key: string;
}

export interface HandState {
  main: HandStack | null;
  off: HandStack | null;
  /** the chain's swing progress when eating began (so food stays in the fist while it is raised), 1 if unknown */
  eatSwing: number;
  skinKey: string;
  skinSlim: boolean;
  /** server-side key of a remote skin so a remote change also rebuilds the arms */
  armorKey: string;
  biomeId: number;
  /** a short extra of the held sprite (bow pull stages, cast fishing rod) */
  mainVariant: string | undefined;
  offVariant: string | undefined;
  showHand: boolean;
  /**
   * "Show Arm" (on by default), which is Minecraft's own "Hide Hand". On: the skinned arm is in
   * hand, with nothing held (fist, punch) and holding a block (under the cube). Off: the empty
   * hand shows no arm (a punch still brings it up for as long as it lasts) and a held block has no
   * arm under it; whatever is held as a sprite -- a sword, a pickaxe, a torch, food -- is drawn as
   * usual, in the arm that holds it, because Minecraft draws that arm even with "Hide Hand" on (the
   * user's own screenshots show it under a held sword).
   */
  heldArm: boolean;
  /** +1 right, -1 left */
  mainSide: number;
  /** main hand swinging: 0 just started .. 1 rest */
  mainSwing: number;
  /** the player clicked recently with the off-hand key */
  offSwing: number;
  spectator: boolean;
  // swing
  swing: number;
  /** which swing is playing */
  attack: '' | 'chop' | 'slash' | 'stab';
  mining: boolean;
  /** progress of the continuous mining chop (0..1) */
  mineSwing: number;
  /** hit accent */
  kick: number;
  target: boolean;
  // use
  eating: number;
  bowDraw: number;
  /** 0..1 a spyglass is being looked through */
  spyglass: number;
  blocking: number;
  blockRaise: number;
  // body
  bobX: number; bobY: number;
  swayX: number; swayY: number;
  land: number; vert: number;
  swim: number;
  /** the main hand is using its item, so the off hand gives way a little */
  mainBusy: boolean;
  fov: number;
  /** width / height of the view, when the caller knows it (else the one last given to setAspect) */
  aspect?: number;
  // light
  light: { r: number; g: number; b: number };
}

interface Hand {
  side: number;
  root: THREE.Group;
  item: THREE.Group;
  arm: THREE.Group;
  armModel: THREE.Group | null;

  /** the art variant the item was built with (heldArtVariant of the game) */
  variant?: string;
  /** the arm was built for what this hand holds now (see HandState.heldArm) */
  armShown: boolean;
  built: BuiltHeld | null;
  id: string | null;
  key: string;
  cls: HoldClass | 'hand' | 'none';
  handled: boolean;
  grip: THREE.Vector3;
  display: ReturnType<typeof heldDisplayFor>;
  mainHeight: number;
  offHeight: number;
  armMatrix: THREE.Matrix4;
  itemMatrix: THREE.Matrix4;
}

const CAM_NEAR = 0.02, CAM_FAR = 12;

function makeHand(side: number): Hand {
  const root = new THREE.Group(), item = new THREE.Group(), arm = new THREE.Group();
  root.add(item, arm);
  return {
    side, root, item, arm, armModel: null, armShown: false, built: null, id: null, key: '', cls: 'hand', handled: false,
    grip: new THREE.Vector3(0.5, 0.2, 0), display: heldDisplayFor('flat', null),
    mainHeight: 1, offHeight: 1, armMatrix: new THREE.Matrix4(), itemMatrix: new THREE.Matrix4(),
  };
}

export class HandRenderer {
  readonly scene = new THREE.Scene();
  /** Fixed 70 degree projection the hand is drawn through (Minecraft's own hand FOV). */
  readonly camera = new THREE.PerspectiveCamera(70, 16 / 9, CAM_NEAR, CAM_FAR);
  private readonly main = makeHand(1);
  private readonly off = makeHand(-1);
  private arms: HandArmInput | null = null;
  private armsKey = '';
  private slim = false;
  private mats: THREE.MeshBasicMaterial[] = [];
  private biomeId = 3;
  private light = { r: 1, g: 1, b: 1 };
  private enabled = true;
  private aspect = 16 / 9;
  private zoom = 1;
  /** 0..1: the off hand is giving way while the main hand is busy */
  private offGive = 0;
  /** the empty hand's own drop when the main hand changes between empty and full (as vanilla's mainHandHeight) */
  private fistDrop = 0;
  private fistWasEmpty = true;
  private tOffset = new THREE.Vector3();
  private tItem = new THREE.Matrix4();
  /** the display a held sprite is posed with this frame (see heldSpriteMatrix) */
  private tDisplay: HeldDisplay = heldDisplayFor('flat', null);
  private tA = new THREE.Matrix4();
  private tB = new THREE.Matrix4();
  private tC = new THREE.Matrix4();
  private tD = new THREE.Matrix4();
  private tCorner = new THREE.Matrix4();
  private tFist = new THREE.Vector3();
  private tFistR = new THREE.Vector3();
  private v0 = new THREE.Vector3();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();

  constructor() {
    this.scene.add(this.main.root, this.off.root);
    this.camera.rotation.order = 'YXZ';
  }

  /** The skin the arms are built from. Each hand gets a fresh arm whenever it is rebuilt. */
  setArmSource(arm: HandArmInput): void {
    const key = arm.key + '|' + arm.chest;
    if (key === this.armsKey && this.arms) return;
    this.armsKey = key; this.arms = arm; this.slim = arm.slim;
    // force both hands to rebuild with the new arm
    this.main.key = ''; this.off.key = '';
  }

  setAspect(aspect: number): void {
    this.aspect = aspect > 0.1 ? aspect : 16 / 9;
    // the poses (FirstPerson.ts) are in the hand projection's own camera units, which follow its angle
    setHandFov(HAND_FOV * this.zoom);
    this.camera.aspect = this.aspect;
    this.camera.fov = HAND_FOV * this.zoom;
    this.camera.updateProjectionMatrix();
  }

  /**
   * 0..1 scale on the hand's field of view (1 = the plain 70 degrees). Only the spyglass changes it:
   * looking through one magnifies the hands as it magnifies the world, so the spyglass fills the
   * screen the way Minecraft's does. Zooming out to the edge is kept short of zero so nothing
   * flips.
   */
  setZoom(zoom: number): void {
    const z = Number.isFinite(zoom) ? Math.min(1, Math.max(0.08, zoom)) : 1;
    if (z === this.zoom) return;
    this.zoom = z;
    setHandFov(HAND_FOV * this.zoom);
    this.camera.fov = HAND_FOV * this.zoom;
    this.camera.updateProjectionMatrix();
  }

  /** Drop both hands' objects so they are rebuilt from the current settings on the next update. */
  invalidate(): void { this.main.key = ''; this.off.key = ''; }

  /** The block atlas painters; the game hands these over once the atlas exists. */
  setDrawers(drawers: BlockDrawers): void { this.drawers = drawers; }
  private drawers: BlockDrawers = {
    tile: (ctx) => { ctx.fillStyle = '#f0f'; ctx.fillRect(0, 0, 16, 16); },
    itemFace: (ctx, _id, size) => { ctx.fillStyle = '#f0f'; ctx.fillRect(0, 0, size, size); },
    canvas: (size) => { const c = document.createElement('canvas'); c.width = size; c.height = size; return c; },
  };

  // ---- read-outs (for the game's throw origins, the debug view and the tests)
  materials(): THREE.MeshBasicMaterial[] { return this.mats; }
  mainArmMatrix(): THREE.Matrix4 { return this.main.armMatrix; }
  /** The fist of a hand as it is drawn (camera units of the hand camera): the point of the arm that is held on whatever it holds. */
  fistLocalOf(isMain: boolean, out = new THREE.Vector3()): THREE.Vector3 {
    const h = isMain ? this.main : this.off;
    const p = fistCentreOf(h.armMatrix, this.slim, out);
    p.x += h.arm.position.x; p.y += h.arm.position.y; p.z += h.arm.position.z;
    return p;
  }
  mainItemMatrix(): THREE.Matrix4 { return this.main.itemMatrix; }
  /**
   * One hand as it stands in the hand scene. The scene is never moved -- its camera stays at the
   * origin looking down -z and the poses are written straight into the hand's matrices -- so the
   * caller takes these as local-to-scene. (So the hand's parent, the scene, must never be
   * transformed: three updates an object's world matrix from its parent's every time it is drawn,
   * and a moved scene would carry the hands off with it.)
   */
  mainHand(): { root: THREE.Group; item: THREE.Group; arm: THREE.Group; cls: string; visible: boolean } {
    return { root: this.main.root, item: this.main.item, arm: this.main.arm, cls: this.main.cls, visible: this.main.root.visible };
  }
  offHand(): { root: THREE.Group; item: THREE.Group; arm: THREE.Group; cls: string; visible: boolean } {
    return { root: this.off.root, item: this.off.item, arm: this.off.arm, cls: this.off.cls, visible: this.off.root.visible };
  }
  /** The fist of the main hand as the player sees it, in the hand camera's space. */
  fistLocal(): THREE.Vector3 {
    return this.fistLocalOf(true);
  }

  // ------------------------------------------------------------------------------- building

  /** Rebuild a hand's item and arm objects when what it holds (or the skin) changed. */
  private rebuild(h: Hand, stack: HandStack | null, variant: string | undefined, s: HandState): void {
    const id = s.spectator ? null : stack?.id ?? null;
    const glint = !!stack?.ench && Object.keys(stack.ench).length > 0;
    const biomeKey = s.biomeId;
    const key = (id ?? '__hand') + (glint ? '+g' : '') + (variant ? '|' + variant : '') + '|' + this.armsKey + '|' + (this.isTinted(id) ? biomeKey : '');
    if (key === h.key) return;
    h.key = key;
    h.id = id;
    h.variant = variant;
    this.biomeId = s.biomeId;

    if (h.built) { h.item.remove(h.built.object); disposeViewmodel(h.built.object); h.built = null; }
    for (const m of (h.item.userData.mats as THREE.MeshBasicMaterial[] | undefined) ?? []) remove(this.mats, m);
    for (const child of [...h.arm.children]) { h.arm.remove(child); disposeViewmodel(child); }
    for (const m of (h.arm.userData.mats as THREE.MeshBasicMaterial[] | undefined) ?? []) remove(this.mats, m);
    h.arm.userData.mats = [];
    h.item.userData.mats = [];
    h.armModel = null;
    h.arm.visible = false;
    h.armShown = false;
    h.item.visible = false;
    if (s.spectator) { h.cls = 'none'; return; }
    // The arm of a hand that holds something is drawn whatever "Show Arm" says: Minecraft's "Hide
    // Hand" takes away the empty hand, not the little arm that is holding a sword (the user's
    // screenshots show the little arm under a held item). The setting is about the empty hand -- the
    // bare fist at rest and the arm of a held block.
    // (built before h.built is set for this item, so the kind is read from what the item is)
    const armWanted = !id ? s.heldArm : blockDefOf(heldItemInfo(id)?.blockId ?? -1) ? s.heldArm : true;

    if (!id) {
      h.cls = 'hand';
      h.handled = false;
      h.display = heldDisplayFor('flat', null);
      h.grip.set(0.5, 0.2, 0);
      if (armWanted) this.mountArm(h);
      return;
    }
    const info = heldItemInfo(id);
    const blockDef = info?.blockId !== null && info?.blockId !== undefined ? blockDefOf(info.blockId) : undefined;
    const built = blockDef ? buildHeldBlock(id, blockDef, s.biomeId, this.drawers, glint) : buildHeldItem(id, glint, variant, s.biomeId);
    h.built = built;
    h.item.add(built.object);
    (h.item.userData.mats as THREE.MeshBasicMaterial[]).push(...built.materials);
    this.mats.push(...built.materials);
    const isBlock = built.kind === 'block';
    h.cls = holdClassOf(info!, isBlock);
    h.handled = isBlock ? false : isHandledItem(id);
    h.display = heldDisplayFor(h.cls, info);
    // where in its own 0..1 cell a sprite is gripped; the pose sets that point on the fist
    if (!isBlock) h.grip = gripFor(id, h.cls, variant);
    h.display = { ...h.display, grip: h.grip };
    if (armWanted) this.mountArm(h);
  }

  private isTinted(id: string | null): boolean {
    const info = id ? heldItemInfo(id) : null;
    const b = info?.blockId !== null && info?.blockId !== undefined ? blockDefOf(info.blockId) : undefined;
    return !!b?.tint || id === 'fern' || id === 'tall_grass';
  }

  private mountArm(h: Hand): void {
    if (!this.arms) return;
    h.armShown = true;
    h.arm.visible = true;
    const g = new THREE.Group();
    addArmModel(g, this.arms.canvas, this.arms.slim, this.arms.chest);
    const list: THREE.MeshBasicMaterial[] = [];
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mm = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshBasicMaterial[];
      for (const m of mm) {
        m.depthTest = false; m.depthWrite = false;
        if (m.userData.shade === undefined) m.userData.shade = 1;
        list.push(m);
      }
      mesh.frustumCulled = false;
      // the arm is drawn first, so whatever is held sits in front of it
      mesh.renderOrder = 1;
    });
    this.mats.push(...list);
    (h.arm.userData.mats as THREE.MeshBasicMaterial[]).push(...list);
    h.arm.add(g);
    h.armModel = g;
  }

  // --------------------------------------------------------------------------------- update

  update(dt: number, s: HandState): void {
    this.enabled = s.showHand;
    if (!s.showHand || !this.arms) { this.main.root.visible = false; this.off.root.visible = false; return; }
    if (s.aspect !== undefined && Math.abs(s.aspect - this.aspect) > 1e-4) this.setAspect(s.aspect);
    // a quick drop of the fist when the main hand picks something up or puts it away
    const empty = s.spectator ? false : !s.main;
    if (empty !== this.fistWasEmpty) { this.fistWasEmpty = empty; this.fistDrop = 1; }
    this.fistDrop = Math.max(0, this.fistDrop - dt * 5);

    const main = this.main, off = this.off;
    main.side = s.mainSide;
    off.side = -s.mainSide;
    const offStack = s.spectator ? null : s.off;
    const hasOff = !!offStack;

    // each hand rises and drops on its own, as in vanilla: the main hand is always there, the off hand
    // only while its slot holds something
    main.mainHeight = s.spectator ? 0 : 1;
    off.offHeight = hasOff ? 1 : 0;
    this.rebuild(main, s.spectator ? null : s.main, s.mainVariant, s);
    this.rebuild(off, offStack, s.offVariant, s);

    // the off hand gives way a little while the main hand swings or uses its item
    this.offGive += ((s.mainBusy ? 1 : 0) - this.offGive) * (1 - Math.exp(-6 * dt));
    this.light = s.light;
    applyHandLight(this.mats, s.light);

    // The poses are written in the hand camera's own space, so the scene itself must stay where it
    // was built: the origin, unrotated, unscaled, visible and never culled. (A stray transform or
    // visibility flag on the scene would move or hide both hands, since three composes every
    // object's world matrix with its parent's each time it is drawn.)
    this.scene.position.set(0, 0, 0);
    this.scene.quaternion.set(0, 0, 0, 1);
    this.scene.scale.set(1, 1, 1);
    this.scene.visible = true;
    this.scene.frustumCulled = false;
    this.scene.updateMatrixWorld(true);
    this.pose(main, s, true);
    this.pose(off, s, false);
    main.root.visible = main.cls !== 'none';
    off.root.visible = hasOff && off.cls !== 'none';
    this.scene.updateMatrixWorld(true);
  }

  private pose(h: Hand, s: HandState, isMain: boolean): void {
    const side = h.side;
    const cls = h.cls;
    // what the last pose left on the hand (it is a reused object, and may have been touched from outside)
    h.root.position.set(0, 0, 0); h.root.quaternion.set(0, 0, 0, 1); h.root.scale.set(1, 1, 1); h.root.visible = true;
    h.item.position.set(0, 0, 0); h.item.quaternion.set(0, 0, 0, 1); h.item.scale.set(1, 1, 1);
    h.arm.position.set(0, 0, 0); h.arm.quaternion.set(0, 0, 0, 1); h.arm.scale.set(1, 1, 1);
    h.item.matrixAutoUpdate = false;
    h.arm.matrixAutoUpdate = false;
    const hasItem = !!h.built;
    // (armShown is what this hand's build decided; h.arm.visible is only whether it is drawn this frame)
    const armShown = h.armShown;

    // ---- what this hand is doing
    //   main hand: the player's own swing and use
    //   off hand:  follows the main hand's body motion (bob, sway, land) but has its own swing
    const swing = isMain ? s.mainSwing : s.offSwing;
    const eating = isMain && hasItem && s.eating > 0;
    const bow = isMain && hasItem && s.bowDraw > 0 && cls === 'bow';
    const spy = isMain && hasItem ? s.spyglass : 0;
    const blockRaise = !isMain && hasItem && cls === 'shield' ? s.blockRaise : 0;
    const isBlock = h.built?.kind === 'block';
    const bob = { bobX: s.bobX, bobY: s.bobY, swayX: s.swayX, swayY: s.swayY, land: s.land + s.vert, swim: s.swim };
    // the off hand gives way while the main hand is busy: it sinks and shifts towards its edge
    const give = isMain ? 0 : this.offGive;
    const giveX = give * OFFHAND_GIVE * 0.4 * side, giveY = -give * OFFHAND_GIVE;
    /** the part of the item's matrix that is not its pose (see commit) */
    let itemOffset: THREE.Vector3 | null = null;

    // ---- the arm. With nothing in the hand it swings as a punch (and is not drawn at rest when
    // the setting turns it off). With a block it holds the cube from below and jabs with it. With
    // anything else the fist stays low in the corner, and whatever is held is posed in that fist
    // (heldSpriteMatrix poses it in the fist the arm holds it in -- see heldSpritePose -- so the
    // handle of a tool is in the hand, and a swing carries the fist up and in with the item in it).
    // The arm of a hand that holds
    // a sprite item is drawn whatever the setting says (see rebuild): only the arm of a held block
    // follows it.
    h.arm.position.set(giveX, giveY, 0);
    if (h.armModel) { h.armModel.position.set(0, 0, 0); h.armModel.quaternion.set(0, 0, 0, 1); h.armModel.scale.set(1, 1, 1); }
    const cuff = hasItem && !isBlock && this.arms !== null;
    // The little arm that holds a block follows "Show Arm" like the empty hand does: with it off
    // the cube is held in a fist at rest in the corner, as an item is (see fistForAspect)
    const blockArm = isBlock && armShown;
    // an empty hand with "Show Arm" off draws its arm only while the punch is in the air
    const punchOnly = !hasItem && !armShown;
    const armHidden = !hasItem ? !armShown && !(punchOnly && swing < 1) : isBlock ? !blockArm : !cuff;
    const arm: ArmPoseInput = {
      side,
      swing,
      equip: 1,
      aspect: this.aspect,
      // an empty hand with "Show Arm" off: where the fist would be (armPose raises the bare arm for a punch)
      bare: punchOnly,
      raise: eating ? s.eating : bow ? s.bowDraw : 0,
      useKind: eating ? 'eat' : bow ? 'bow' : spy > 0 ? 'spyglass' : '',
      mine: isMain && s.mining ? 1 : 0,
      spy,
      blockSwing: isBlock ? BLOCK_JAB : null,
      ...bob,
      // the empty fist dips a little when the main hand changes between empty and full
      drop: isMain && !hasItem ? smooth(this.fistDrop) * 0.6 : 0,
      kick: isMain ? s.kick : 0,
    };
    h.arm.visible = false;
    // the fist the arm holds its thing in, in camera units as the arm is drawn this frame (without
    // the off hand's give-way, which goes on the whole hand below)
    let fist: THREE.Vector3 | null = null;
    if (!armHidden) {
      // (a pose is in camera units already -- armPose says so -- and its points are read back by
      // hand, see applyAffine: three's own Vector3.applyMatrix4 put the fist 1.5 times out of place)
      if (isBlock) h.armMatrix.identity();
      else armPose(arm, h.armMatrix, !hasItem && !punchOnly);
      h.arm.visible = hasItem ? (isBlock ? blockArm : cuff) : armShown || swing < 1;
      if (hasItem && !isBlock) fist = fistOf(h.armMatrix, this.slim, this.v1);
    }

    // ---- the held thing (the item's matrix IS its pose: it is applied by hand, not composed from
    // position / rotation / scale, so nothing left over from an earlier frame can add to it)
    h.item.visible = hasItem;
    if (hasItem) {
      const info = h.id ? heldItemInfo(h.id) : null;
      // (a sprite item is posed in the fist the arm is drawn with; a hand whose arm is not drawn --
      // "Show Arm" off, or the other hand -- holds it in a fist at rest in its corner: fistForAspect)
      const fistR = !isBlock ? (fist ?? fistForAspect(side, this.aspect, this.v1)) : null;
      if (!isBlock && !fist) fist = side < 0 ? this.v1.clone().set(-fistR!.x, fistR!.y, fistR!.z) : fistR;
      const held: HeldPoseInput = {
        ...REST_ARM,
        ...arm,
        // (a held block is jabbed on its own chain: BLOCK_JAB)
        blockSwing: BLOCK_JAB,
        swing,
        raise: eating ? s.eating : bow ? s.bowDraw : 0,
        cls: cls as HoldClass,
        id: h.id,
        variant: h.variant ?? null,
        attack: isMain ? s.attack : '',
        block: blockRaise,
        style: isBlock ? BLOCK_JAB : this.styleFor(cls, info, isMain, h.handled),
        target: isMain && s.target ? 1 : 0,
        mouthSwing: s.eatSwing,
        fist: !isBlock && fist ? fist : null,
        fistR,
      };
      let itemMatrix: THREE.Matrix4;
      if (isBlock) itemMatrix = blockPose(held, h.built!.size, this.tItem);
      else if (eating) itemMatrix = itemPose(held, h.display, this.tItem);
      else {
        const d = this.heldLayout(h, cls as HoldClass, info, held, side);
        itemMatrix = heldSpriteMatrix(held, d, fist, d.grip, this.aspect, d.artKey, this.tItem);
      }
      h.itemMatrix.copy(itemMatrix);
      h.item.position.set(giveX, giveY, 0);
      itemOffset = this.tOffset.set(giveX, giveY, 0);
      if (isBlock) {
        // The fist holds the cube from below, behind its lower outer corner, so the hand shows as
        // the cuff under the block -- as in Minecraft's own screenshots of a held block. The arm is
        // the little arm that holds everything else, set on the point the cube stands on, in the
        // picture as this window shows it (see blockFist, heldArmTo): the cube bobs, drops and jabs with it.
        fist = blockFist(held, h.built!.size, this.v0);
        if (h.arm.visible) {
          const right = this.v2.set(Math.abs(fist.x), fist.y, fist.z);
          h.armMatrix.copy(heldArmTo(right, this.aspect, 0, BLOCK_ARM_LEAN));
          if (side < 0) h.armMatrix.premultiply(this.tB.makeScale(-1, 1, 1));
          fist.x += giveX; fist.y += giveY;
        }
      }
    } else {
      h.itemMatrix.identity();
      h.item.position.set(0, 0, 0);
    }
    if (itemOffset) h.item.position.copy(itemOffset);
    this.commit(h);
  }

  /**
   * The display a held sprite item is posed with: its own (h.display, with the grip point gripFor
   * found on the sprite) and how it is laid out in the picture while it is held -- the layout for
   * its class and itself, and the tip of the sprite, which decides how steeply it is carried.
   */
  private heldLayout(h: Hand, cls: HoldClass, info: ReturnType<typeof heldItemInfo>, held: HeldPoseInput, side: number): HeldDisplay {
    const layout = heldLayoutFor(cls, info, h.id);
    const d = this.tDisplay;
    Object.assign(d, h.display);
    d.layout = layout;
    d.artKey = heldArtOf(h.id, h.variant);
    d.side = held.side;
    d.raise = held.raise;
    d.use = held.useKind === 'bow' ? 'bow' : '';
    d.block = held.block;
    d.spy = held.spy ?? 0;
    d.motion.set(held.bobX + held.swayX, held.bobY + held.swayY + held.land - held.drop, 0);
    if (held.swim > 0) d.motion.y -= 0.16 * Math.min(1, held.swim);
    d.swing = held.swing; d.mine = held.mine; d.kick = held.kick;
    // the turn the swing gives the fist this frame (see heldArmSwing), in degrees
    const st = swingTerms(held.swing);
    const k = held.style ?? VANILLA_SWING_STYLE;
    d.swingTurn = (st.roll * k.ry * 0.5 + st.thrust * HELD_SWING.turn) * side;
    d.swingRoll = -HELD_SWING.roll * st.thrust;
    return d;
  }

  /**
   * Write a hand's pose into the objects that are drawn. The posed matrices are in the hand
   * camera's space; the groups have matrixAutoUpdate off, so each one's matrix is exactly
   * T(position) * (the pose), where the position is the part of the hand that is not posed (the
   * off hand giving way, or the offset that sets a grip point on the fist).
   */
  private commit(h: Hand): void {
    this.tA.makeTranslation(h.item.position.x, h.item.position.y, h.item.position.z);
    h.item.matrix.copy(h.itemMatrix).premultiply(this.tA);
    this.tA.makeTranslation(h.arm.position.x, h.arm.position.y, h.arm.position.z);
    h.arm.matrix.copy(h.armMatrix).premultiply(this.tA);
    h.item.matrixWorldNeedsUpdate = true;
    h.arm.matrixWorldNeedsUpdate = true;
  }

  private styleFor(cls: HoldClass | 'hand' | 'none', info: ReturnType<typeof heldItemInfo>, isMain: boolean, handled: boolean): SwingStyle | null {
    if (!isMain) return null;
    const kind = info?.toolKind ?? '';
    // a block is jabbed on its own chain (BLOCK_JAB), not swung like a tool
    if (cls === 'block') return null;
    if ((cls as string) === 'hand') return null;
    if (cls === 'shield' || cls === 'bow') return null;
    if (cls === 'sword' || cls === 'spear' || cls === 'trident') return TOOL_SWING.sword;
    if (cls === 'tool' && kind && TOOL_SWING[kind]) return TOOL_SWING[kind];
    if (cls === 'tool' && handled) return TOOL_SWING.pickaxe;
    return null;
  }

  get visible(): boolean { return this.enabled; }
  get lightLevel(): { r: number; g: number; b: number } { return this.light; }
}

function smooth(t: number): number { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); }

function remove<T>(list: T[], item: T): void {
  const i = list.indexOf(item);
  if (i >= 0) list.splice(i, 1);
}

// ----------------------------------------------------------------------------------- arm model

/**
 * The arm as ModelBiped's right arm: a 4x12x4 box in skin pixels (3 wide on a slim arm), the fist
 * at y = 12, UV-mapped from the arm net of the skin sheet, with the chestplate's bracer over the
 * forearm when one is worn.
 */
export function addArmModel(g: THREE.Group, sheet: HTMLCanvasElement, slim: boolean, chest: string): void {
  const { mesh, canvas } = buildSkinArmMesh(sheet, slim);
  const tex = new THREE.CanvasTexture(canvas ?? sheet);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  // Cut-out (alphaTest), not alpha blending: arm pixels are fully there or cleanly gone. One side is
  // drawn (as in Minecraft): an arm whose corner is nearer the eye than its middle used to show its
  // inside faces over the whole screen.
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.FrontSide });
  // ... and the fist is shaded like the other faces, as Minecraft shades the held arm: lit from
  // above, the end of the fist towards the eye is a little darker than the side of the arm
  tintFistFace(mesh.geometry, 0.82);
  mesh.material = m;
  g.add(mesh);
  if (chest) {
    // equipped chestplate shows on the arm: a vanilla-style armour layer (0.5 px inflate) over the
    // forearm half, tinted by tier (leather / iron / gold / crystal)
    const col = chest.startsWith('leather') ? 0x9a6a3e : chest.startsWith('gold') ? 0xf2d243 : chest.startsWith('crystal') ? 0x74e6dc : 0xdadada;
    const dk = (f: number): number => new THREE.Color(col).multiplyScalar(f).getHex();
    const dx = slim ? 3 : 4, x0 = slim ? -7 : -8;
    // (a mesh of its own in the arm's group: hung on the arm's mesh, a box geometry would have no UVs to match the arm's index)
    const bracer = new THREE.Mesh(new THREE.BoxGeometry(dx + 1, 6.5, 5), armFaceMats(col, dk(0.78), dk(1.18), dk(0.55)));
    bracer.position.set(x0 + dx / 2, 8, 0);
    bracer.frustumCulled = false;
    bracer.renderOrder = 2;
    g.add(bracer);
  }
}

/**
 * The arm model has no colours of its own (one flat colour times the skin's pixels), so the fist's
 * end -- the four vertices at y = 12 -- is given a darker vertex colour, and the rest of the arm white.
 */
function tintFistFace(geo: THREE.BufferGeometry, k: number): void {
  const pos = geo.getAttribute('position');
  if (!pos || geo.getAttribute('color')) return;
  const col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const fist = pos.getY(i) > 11.5;
    col.push(fist ? k : 1, fist ? k : 1, fist ? k : 1);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
}

/** Six flat colours in BoxGeometry face order +x, -x, +y, -y, +z, -z (main tone faces the camera). */
export function armFaceMats(main: number, side: number, top: number, dark: number): THREE.MeshBasicMaterial[] {
  const face = (hex: number): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({ color: hex, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    m.userData.baseColor = hex;
    return m;
  };
  return [face(side), face(side), face(top), face(dark), face(main), face(main)];
}

/** Free a viewmodel object's own geometry, materials and textures (shared caches are left alone). */
export function disposeViewmodel(o: THREE.Object3D): void {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (mesh.geometry && mesh.userData.ownedGeometry) mesh.geometry.dispose();
    const mm = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(mm) ? mm : mm ? [mm] : [];
    for (const x of list) {
      if (x.userData?.ownedTexture) (x as THREE.MeshBasicMaterial).map?.dispose();
      x.dispose();
    }
  });
}

let blockDefOf: (id: number) => BlockDef | undefined = () => undefined;
/** Tells the viewmodel where block definitions live (the game's BLOCKS table). */
export function setBlockDefLookup(fn: (id: number) => BlockDef | undefined): void { blockDefOf = fn; }
