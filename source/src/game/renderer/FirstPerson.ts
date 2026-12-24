import * as THREE from 'three';
import { BLOCKS, type BlockDef } from '../blocks/Blocks';
import { BIOMES, leafTint } from '../world/Biomes';
import { ART, drawArt, isHandledArt, itemArtSize, itemPixels, paintArtPixels, setIconArtLookup } from '../items/Icons';
import { itemDef } from '../items/Items';
import { itemModelGeometry, itemModelMesh } from '../items/ItemModel';
import { GRIP_INSET, modelBoxGeometry, tipAt, tipOfPixels, UP, type ModelBox, type Tip } from './ItemModelExtras';

/**
 * The first-person viewmodel: where the player's arm and whatever it holds sit in camera space.
 *
 * The numbers follow Minecraft Java's ItemInHandRenderer / ItemRenderer (its first-person
 * chains, display transforms and arm orientation), with the held things sized and placed to match
 * the user's Minecraft screenshots. What makes it read as Minecraft rather than as "an item stuck
 * to the screen":
 *
 *  - It is drawn in its own projection, 70 degrees tall whatever the world FOV is (see HAND_FOV),
 *    so the hand keeps its size when sprinting widens the view or the FOV slider moves.
 *  - A held block is a whole cube in the lower-right corner with its top and two sides showing,
 *    resting on the fist. A tool or sword stands in the fist pointing up and to the right, a flat
 *    item is turned in towards the middle of the screen, a torch stands upright. Each is large and
 *    readable (see blockPose, itemPose, HELD_DISPLAY) and is swung on Minecraft's own swing chain.
 *  - The arm is drawn first and the item second, with no depth test between them -- the item is
 *    simply in front of the hand, as in Minecraft. In the user's Minecraft screenshots a tool or
 *    a sword fills the bottom-right corner from about a third of the way down the screen to the
 *    bottom edge, its blade pointing up and to the right, and no arm shows behind it: the fist is
 *    just off the bottom edge, holding the handle. So the fist of an arm that holds an item rests
 *    on the lower-right corner of the view, and whatever is held is drawn standing on that fist.
 *    An empty hand shows the bare arm, swinging as a punch.
 *  - The off hand (bottom-left) is the same poses mirrored as a whole, so whatever it holds is
 *    upright and turned the right way.
 *
 * Everything here is pure (no DOM, no game state) so the poses can be checked in node
 * (tests/firstperson.test.ts).
 */

// (the axis constants are frozen: Vector3.applyMatrix4 can be called on them by accident and
// would otherwise turn every later rotation in the game about a bent axis)
const D = Math.PI / 180;
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const m4 = (): THREE.Matrix4 => new THREE.Matrix4();

/**
 * The first-person projection is 70 degrees tall, whatever the world FOV is set to (Minecraft's own
 * hand projection). The viewmodel camera really does run at this FOV (see HandRenderer), so this is
 * the only place the number lives; handFovScale maps a hand FOV onto a world camera's for tests.
 * (It is drawn at another angle only while looking through a spyglass: see setHandFov.)
 */
export const HAND_FOV = 70;

/**
 * The hand projection's half height at a depth of one (the tangent of half its angle, HAND_FOV, or of
 * `fov` when the caller draws it at another): every pose and every projection here is in these camera
 * units, so a view drawn at another angle must give it here first (see HandRenderer.setAspect).
 */
let HAND_HALF_T = Math.tan(HAND_FOV * D / 2);
/** Draws the hand projection at `fov` degrees tall (default HAND_FOV); gives the old angle back. */
export function setHandFov(fov = HAND_FOV): number {
  const was = 2 * Math.atan(HAND_HALF_T) / D;
  HAND_HALF_T = Math.tan(Math.min(120, Math.max(20, fov)) * D / 2);
  return was;
}
/** The angle the hand projection is drawn at, degrees tall. */
export function handFov(): number { return 2 * Math.atan(HAND_HALF_T) / D; }

/** Factor that turns a position given in the hand's own projection into world-camera space. */
export function handFovScale(worldFovDeg: number, handFovDeg = HAND_FOV): number {
  return Math.tan(handFovDeg * D / 2) / Math.tan(worldFovDeg * D / 2);
}

/** Exponential approach written per second (Minecraft's tick lerp written with a time constant). */
export function approach(current: number, target: number, perSecond: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-perSecond * dt));
}

// ------------------------------------------------------------------------------------ inputs

/** How the item in a hand is held. */
export type HoldClass = 'block' | 'sword' | 'tool' | 'torch' | 'flat' | 'shield' | 'bow' | 'spear' | 'trident' | 'lantern' | 'ladder' | 'bucket';

/** Per-tool swing shaping in degrees: yaw / pitch / roll over the swing envelope plus a small push. */
export interface SwingStyle { ry: number; rx: number; rz: number; px: number; py: number; pz: number }

/** Minecraft's own swing amounts in the same units as SwingStyle (degrees / camera units). */
export const VANILLA_SWING_STYLE: SwingStyle = { ry: -20, rz: -20, rx: -80, px: 0, py: 0, pz: 0 };

/**
 * The swing amounts for a tool: Minecraft's, nudged a third of the way toward the tool's own
 * character. A slash or a stab is its own shape and keeps the plain amounts.
 */
export function swingAmountsFor(style: SwingStyle | null | undefined, attack: HeldPoseInput['attack'] | 'plain'): SwingStyle {
  const v = VANILLA_SWING_STYLE;
  if (!style || attack === 'stab' || attack === 'slash') return v;
  const k = 0.34;
  return { ry: v.ry + (style.ry - v.ry) * k, rx: v.rx + (style.rx - v.rx) * k, rz: v.rz + (style.rz - v.rz) * k, px: style.px * k, py: style.py * k, pz: style.pz * k };
}

export interface ArmPoseInput {
  /** -1 left, +1 right */
  side: number;
  /** 0 = swing just started, 1 = at rest */
  swing: number;
  /** 1 = at rest, 0..1 straight-line drop while the held item is changing */
  equip: number;
  /** 0..1 how far the hand is raised for eating / drawing a bow, 0 when idle */
  raise: number;
  /** 'eat' lifts to the mouth, 'bow' pulls back and in, 'spyglass' is held to the eye, '' not in use */
  useKind: '' | 'eat' | 'bow' | 'spyglass';
  /** 0..1 mining shortens the swing */
  mine: number;
  /** a held block: the rotation envelope the arm punches with (degrees), null for Minecraft's own arm amounts */
  blockSwing?: SwingStyle | null;
  /** walk bob, look lag, landing dip (negative dips the hands) and the empty hand's own equip drop, camera units */
  bobX: number; bobY: number; swayX: number; swayY: number; land: number; drop: number;
  /** 0..1 swimming */
  swim: number;
  /** melee hit accent 0..1, already decayed */
  kick: number;
  /** 0..1 the spyglass is being looked through: the hand brings it up to the eye */
  spy?: number;
  /** width / height of the view the hand is drawn in (the fist keeps its place on the screen for any shape); 16:9 when left out */
  aspect?: number;
  /**
   * Empty hand with "Show Arm" off: no arm is drawn, but where its fist would have been is still
   * wanted -- a punch from an empty hand still shows the bare arm come up (see spareArmPose).
   */
  bare?: boolean;
}

export interface HeldPoseInput extends ArmPoseInput {
  cls: HoldClass;
  /** what is held, by its item id: its layout (heldLayoutFor) and its art (heldArtOf) go by it. Left out: taken from the display's own `item`, else none is looked up. */
  id?: string | null;
  /** the variant of its art (a bow being drawn back), when it has one */
  variant?: string | null;
  /** the art the item's sprite is painted with (see heldArtOf), when it is not the item's own: a bow being drawn, a pack's own icon. Null or left out: the item's own. */
  artKey?: string | null;
  /** which swing this is: the plain attack, the short mining chop, the horizontal sweep, the lunging stab */
  attack: '' | 'chop' | 'slash' | 'stab';
  /** 0..1 shield raised */
  block: number;
  /** per-tool swing shaping; omitted or null keeps Minecraft's own amounts */
  style?: SwingStyle | null;
  /** 0..1 the crosshair is on something that can be attacked (swords then slash instead of stabbing) */
  target?: number;
  /** for the eating pose: the fist in camera space (the hand projection) and the chain's swing progress, so the food stays in the fist on its way up */
  mouthGrip?: THREE.Vector3 | null;
  mouthSwing?: number;
  /**
   * The fist the item is held in, in camera units of the hand camera, ON THE HAND'S OWN SIDE -- the
   * left hand's fist is where it is drawn, x to the left (see fistOf, heldFist). The item is laid
   * out in the picture about that point (see heldSpritePose); left out, a fist at rest in this hand's
   * corner is used (restingFist).
   */
  fist?: THREE.Vector3 | null;
  /** the fist where it is drawn, with its x turned to the right hand's side (see fistForAspect): what the arm this frame holds its item in (see heldArmFist). Left out: `fist`. */
  fistR?: THREE.Vector3 | null;
}

export const REST_ARM: Omit<ArmPoseInput, 'side'> = {
  swing: 1, equip: 1, raise: 0, useKind: '', mine: 0, spy: 0, blockSwing: null, bobX: 0, bobY: 0, swayX: 0, swayY: 0, land: 0, drop: 0, swim: 0, kick: 0, bare: false,
};
export const REST_HELD: Omit<HeldPoseInput, 'side' | 'cls'> = { ...REST_ARM, attack: '', block: 0, id: null, variant: null };

/** The lower-right corner of the hand projection (camera units): where the fist rests. */
export const CORNER = new THREE.Vector3(0.56, -0.52, -0.71999997);

// ----------------------------------------------------------------------------- shared terms

/**
 * The first-person swing envelope. `p` is the swing progress: 0 = the swing has just started, 1 =
 * at rest (Minecraft's attackAnimProgress). It gives four amounts that are all exactly zero at
 * rest and at the very start, so a swing begins and ends in the resting pose and nothing built on
 * them can ever leave the screen:
 *
 *   thrust  0 -> 1 -> 0, peaks a third of the way in (the strike)
 *   lift    positive in the first half (the hand is raised), negative in the second (the follow-through)
 *   push    0 -> 1 -> 0 over the whole swing (how far the hand is out)
 *   roll    0 -> 1 -> 0, late in the swing (the turn of the wrist)
 */
export function swingTerms(p: number): { thrust: number; lift: number; push: number; roll: number } {
  const c = Math.min(1, Math.max(0, Number.isFinite(p) ? p : 1));
  const arch = Math.sin(Math.PI * c);
  return {
    thrust: Math.sin(Math.PI * Math.pow(c, 0.7)),
    lift: arch * Math.cos(Math.PI * c),
    push: arch,
    roll: Math.sin(Math.PI * c * c),
  };
}

/** Bob, look lag, landing dip and the swimming roll that every first-person transform starts with. */
function motionTerms(mv: THREE.Matrix4, a: ArmPoseInput): void {
  mv.multiply(m4().makeTranslation(a.bobX + a.swayX, a.bobY + a.swayY + a.land - a.drop, 0));
  if (a.swim > 0) {
    const s = Math.min(1, a.swim);
    mv.multiply(m4().makeTranslation(0, -0.16 * s, 0));
    mv.multiply(m4().makeRotationAxis(AZ, 0.72 * s * a.side));
    mv.multiply(m4().makeRotationAxis(AX, -0.28 * s));
  }
}

/**
 * Left-hand mirror across the camera's x axis: the posed arm or item is reflected as a whole.
 * (Minecraft does the same with a negative x scale, but around a point inside its chain; this is
 * about the centre of the view, so the off hand comes out in the bottom-left corner, upright and
 * turned the right way, exactly as a player holding it there would see it.)
 */
function mirrorX(mv: THREE.Matrix4, side: number): void {
  if (side < 0) mv.premultiply(m4().makeScale(-1, 1, 1));
}

/**
 * The hand in the picture, in the order things are done to it, every step put on the left of the
 * pose: a thing is posed for the right hand in a 16:9 view -- laid flat in the picture plane, so
 * that all of it lies in the one depth HELD_FIST_DEPTH -- then swung about the point `pivot`, the
 * view's bob / look lag / landing dip / swimming roll put in front of that, the left hand mirrored
 * across the middle of the view, and last of all the whole 16:9 picture squeezed across into a
 * window of another shape. `pivot` is where the thing's fist rests, in the 16:9 picture. What is
 * drawn therefore keeps its place on the screen, and its size in view heights, in any window.
 */
function placeInPicture(mv: THREE.Matrix4, a: { side: number; aspect?: number; bobX: number; bobY: number; swayX: number; swayY: number; land: number; drop: number; swim: number; swing: number; mine: number; kick: number }, swingTurn: number, swingRoll: number, pivot: THREE.Vector3): THREE.Matrix4 {
  // the swing turns the hand about the point its fist rests on (see HELD_SWING: the fist travels up and in)
  const s = swingTerms(a.swing ?? 1);
  const t = Math.min(1, Math.max(0, s.thrust));
  if (t > 0 && (swingTurn !== 0 || swingRoll !== 0)) {
    const swung = m4().makeTranslation(pivot.x, pivot.y, pivot.z);
    swung.multiply(m4().makeRotationAxis(AY, 0.5 * swingTurn * t));
    swung.multiply(m4().makeRotationAxis(AZ, swingRoll * t));
    swung.multiply(m4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    mv.premultiply(swung);
  }
  motionTerms(mv, { ...REST_ARM, ...a });
  mirrorX(mv, a.side);
  return squeezed(mv, squeezeFor(a.aspect ?? FIST_ASPECT));
}

/**
 * Vanilla's arm orientation as four vertical translations instead of one pushed through the
 * rotations (both put the ModelBiped arm -- fist at +y -- in the same place; this one is readable):
 * the fist points up and in from the bottom-right corner.
 */
function armOrientation(): THREE.Matrix4 {
  const m = m4();
  m.multiply(m4().makeTranslation(0, 3.6, 0));
  m.multiply(m4().makeRotationAxis(AZ, 120 * D));
  m.multiply(m4().makeRotationAxis(AX, 200 * D));
  m.multiply(m4().makeRotationAxis(AY, -135 * D));
  m.multiply(m4().makeTranslation(5.6, 0, 0));
  return m;
}

/** Skin pixels -> camera space for an arm posed by armPose(). */
export const ARM_MODEL_SCALE = 0.0625;

/**
 * The holding arm's fist at rest, on the right: low in the lower-right corner of the view, where
 * the user's Minecraft screenshots have it -- the fist close to the bottom edge and the forearm
 * running off the screen below it, so that only the fist and a little of the sleeve are in the
 * picture (87% across and 88.5% down a 16:9 screen; it is kept there for any window shape, see
 * fistForAspect). Whatever is held is drawn standing in that fist (see heldSpritePose).
 *
 * The point is the grip point of the held arm's sprite (fistOf, model y 11.2): the middle of the
 * end of the arm, where a handle lies across the hand. It is also HELD_LAYOUT's place for it.
 */
export const HELD_FIST_XY = { x: 87, y: 88.5 };
/** The picture the pose numbers were tuned in. */
export const FIST_ASPECT = 16 / 9;
/** The hand projection's half height at its own angle, HAND_FOV: what the resting places of a fist are written with. */
const REST_HALF_T = Math.tan(HAND_FOV * D / 2);
/**
 * The camera depth everything a hand holds is drawn at (the hand camera is at the origin looking
 * down -z): the picture plane of the hand. It is far enough from the eye that nothing held in the
 * hand can come between it and the eye -- every item, and the little arm that holds it, lies in
 * this plane or a little behind it.
 */
export const HELD_FIST_DEPTH = 2;
export const HELD_FIST = new THREE.Vector3(
  (2 * HELD_FIST_XY.x / 100 - 1) * HELD_FIST_DEPTH * REST_HALF_T,
  (1 - 2 * HELD_FIST_XY.y / 100) * HELD_FIST_DEPTH * REST_HALF_T, -HELD_FIST_DEPTH);
/** The screen position (percent, from the top-left) a view of this shape shows of camera point p. */
export function onScreen(p: THREE.Vector3, aspect = FIST_ASPECT): { x: number; y: number } {
  const q = projectHand(p, aspect);
  return { x: q.x, y: q.y };
}

/**
 * Where the holding arm's fist rests for a view of the given shape: the camera-unit point
 * heldFistOf() as the picture shows it. A hand is laid out in the picture for a 16:9 view and the
 * whole of it is then squeezed across into a window of another shape (see squeezeFor), so what is
 * held keeps its size and its place in the corner -- a little flattened in a tall window, a little
 * stretched in a wide one -- instead of growing with the window's width or sliding in from its edge.
 */
export function fistForAspect(side: number, aspect = FIST_ASPECT, out = new THREE.Vector3()): THREE.Vector3 {
  heldFistOf(1, FIST_ASPECT, out);
  out.x *= squeezeFor(aspect);
  if (side < 0) out.x = -out.x;
  return out;
}
export function restingFist(side: number, aspect = FIST_ASPECT, out = new THREE.Vector3()): THREE.Vector3 {
  return fistForAspect(side, aspect, out);
}

/** The view's bob, look lag, landing dip and equip drop, shared by everything a hand holds (camera units, straight translations). */
function motionPoint(a: ArmPoseInput, out: THREE.Vector3): THREE.Vector3 {
  out.set((a.bobX ?? 0) + (a.swayX ?? 0), (a.bobY ?? 0) + (a.swayY ?? 0) + (a.land ?? 0) - (a.drop ?? 0), 0);
  if ((a.swim ?? 0) > 0) out.y -= 0.16 * Math.min(1, a.swim!);
  return out;
}

/** How many of its own skin pixels long the arm that holds something is drawn: the little fist and cuff that shows under a held thing, as Minecraft's own (16 is a whole arm, running off the bottom of the view; the user's screenshots of held things show about five). */
export const HELD_ARM_LENGTH = 6.5;
/** The point of the arm model that is the middle of the forearm (x -6, y 6, z 0). */
const ARM_MID_X = -6;
/** The point of the arm model that a handle lies in, and the middle of the fist: (ARM_MID_X, 11.2, 0) and (ARM_MID_X, 10.5, 0). */
const ARM_FIST_Y = 11.2, ARM_KNUCKLE_Y = 10.5;
/** The arm model's depth (4 skin pixels) is drawn this many pixels deep, so the little arm lies flat in the picture. */
const ARM_FLAT = 0.25;
/** The most the arm is across, in skin pixels (it is 4 wide and 4 deep). */
const ARM_ACROSS_PX = 4;
/** Skin pixels -> the 0..1 model cell a held sprite is built in: the cell is one block, 16 pixels tall, and a pixel of the hand's own model is one sixteenth of it. */
const SPRITE_PX = 1 / 16;
/** The depth of the picture the hand is drawn in: everything held sits this far from the eye (camera units). */
const HELD_DEPTH = HELD_FIST_DEPTH;
/** The squeeze that lays a 16:9 picture out in a window of shape `aspect` (1 in a 16:9 view): everything a hand holds is posed for 16:9 and its x multiplied by this, so it keeps its size in a window of another shape (see fistForAspect). */
function squeezeFor(aspect: number): number {
  return aspect > 0.05 && Number.isFinite(aspect) ? aspect / FIST_ASPECT : 1;
}
/** `squeeze` across the picture, in front of a pose. */
function squeezed(m: THREE.Matrix4, squeeze: number): THREE.Matrix4 {
  return squeeze === 1 ? m : m.premultiply(m4().makeScale(squeeze, 1, 1));
}
/** `squeeze` across the picture, about the camera point `p` (which stays where it is on the screen). */
function squeezedAt(m: THREE.Matrix4, p: THREE.Vector3, squeeze: number): THREE.Matrix4 {
  if (squeeze === 1) return m;
  const at = m4().makeTranslation(p.x, p.y, p.z);
  return m.premultiply(at).premultiply(m4().makeScale(squeeze, 1, 1)).premultiply(at.clone().invert());
}
/** A fist as it is drawn on the screen for a view of shape `aspect`: the left hand's mirrored, and a 16:9 picture squeezed into the window (see fistForAspect). */
function fistAsDrawn(f: THREE.Vector3, side: number, aspect: number): THREE.Vector3 {
  return new THREE.Vector3(f.x * squeezeFor(aspect) * (side < 0 ? -1 : 1), f.y, f.z);
}
/** The holding arm's width as the picture shows it, in percent of the view's height, in a 16:9 view (see heldArmWidth): a small arm under whatever is held, as in Minecraft's own and the user's screenshots. */
export const HELD_ARM_WIDTH = 8;
/**
 * How far the forearm of the arm that holds something lies from straight up in the picture (degrees,
 * in the picture plane): its fist is the upper end and the arm goes down and out to the lower-right
 * corner behind it, as Minecraft's own little arm does.
 */
export const HELD_ARM_LEAN = 30;
/** The arm that holds something lies this far below its fist's centre (percent of the view's height, as in the user's screenshots: the arm begins under a held thing, it does not cover it). */
export const HELD_ARM_DROP = 2;

/**
 * The little arm that holds something, for the right hand, in camera units: vanilla's arm model
 * (vanillaRightArm) laid flat in the picture plane by placeArm, its fist's middle on the point `fist`
 * and HELD_ARM_DROP of the view's height lower, the arm HELD_ARM_LENGTH skin pixels long and
 * HELD_ARM_WIDTH of the view's height across, the forearm running from the fist down and out towards
 * the lower-right corner. It is also the arm a held block's jab swings.
 *
 * The picture is the 16:9 one: `fist` is a point of it in camera units as the hand camera's own
 * projection shows it (with the 16:9 squeeze, see fistForAspect), and the finished arm is squeezed
 * the same way for a window of another shape -- about the eye, so every point of it keeps its place
 * in the picture that the fist it was set on has.
 */
function heldArmAt(fist: THREE.Vector3, aspect: number): THREE.Matrix4 {
  return heldArmTo(fist, aspect, HELD_ARM_DROP);
}

/** How wide the arm that holds something is drawn (percent of the view's height): HELD_ARM_WIDTH, and less when the fist that holds the thing is set nearer the edge of the picture than usual (heldArmAt). */
export function heldArmWidth(fistX = HELD_FIST_XY.x): number {
  const room = 50 - fistX;
  return Math.max(1, Math.min(HELD_ARM_WIDTH, 2 * room));
}

/**
 * The fist of the arm that holds something for a view of the given shape, in camera units (the
 * right hand): where fistForAspect puts it, but drawn at the depth the sprite is (HELD_FIST_DEPTH),
 * so that it keeps its size and its place in the corner when looking through a spyglass draws the
 * hand larger -- and its place relative to the fist of the user's 16:9 screenshots, which is what
 * everything held in it is measured against (see heldSpritePose) -- except that in a narrow window
 * it stands nearer the edge, as far in as the arm's own width needs (heldArmWidth).
 */
export function heldFistOf(side: number, _aspect = FIST_ASPECT, out = new THREE.Vector3()): THREE.Vector3 {
  const k = HELD_FIST_DEPTH * REST_HALF_T;
  out.set((2 * HELD_FIST_XY.x / 100 - 1) * k, (1 - 2 * HELD_FIST_XY.y / 100) * k, -HELD_FIST_DEPTH);
  if (side < 0) out.x = -out.x;
  return out;
}

/**
 * The bare arm -- an empty hand -- as Minecraft Java draws it, in percent of the view (from the
 * top-left, right hand): a fist low in the corner, its forearm running down and out off the bottom
 * edge below it, as Minecraft's own is. The user's screenshots of Minecraft show a held thing in a
 * little arm there (reference images 20, 22, 23 and 24); the empty hand is the same little arm, a
 * little larger -- see HELD_ARM_LENGTH -- so that it reads as a hand and the view does not jump when
 * a thing is picked up or put away.
 */
export const BARE_FIST_XY = { x: 84, y: 80 };
/** How far the forearm leans in from straight up, towards the middle of the view (degrees). */
export const BARE_ARM_LEAN = 30;
/** The bare arm's length in the picture, in its own skin pixels (16 is a whole arm; see BARE_ARM_WIDTH). */
export const BARE_ARM_LENGTH = 9;
/** The most the bare arm is across, as the picture shows it, in percent of the view's height (it is BARE_ARM_LENGTH long, unless that makes it wider than this in a narrow window: see bareArmScale). */
export const BARE_ARM_WIDTH = 11;
/** How far from the eye the bare fist is (camera units). */
export const BARE_ARM_DEPTH = 1.5;
/** The bare arm turned about its own length (degrees): 0 shows the flat of the arm to the eye, as Minecraft's does. */
export const BARE_ARM_TWIST = 0;
/** How far below the bare fist's centre its arm begins, as the arm that holds something does (see HELD_ARM_DROP). */
export const BARE_ARM_DROP = 2.5;
/**
 * What a punch with the empty fist adds, in camera units at the height of the swing (and a share of
 * it, / a turn in degrees, of the way): the fist travels towards the middle of the view, upwards and
 * away from the eye (see bareArmSwing). Minecraft's own empty-fist punch moves the fist about a
 * quarter of the way across the screen and a little more than a tenth of its height.
 */
export const PUNCH_TRAVEL = { in: 0.5, up: 0.3, away: 0.18, turn: 24 };
/** How much of the view's height the hand drops on its straight-line equip change (Minecraft: 0.6). */
export const EQUIP_DROP = 0.6;

/** A point of the view (percent from the top-left, on the right-hand side of the middle) at `depth` from the eye, in camera units. */
function viewPoint(xPct: number, yPct: number, depth: number, aspect = FIST_ASPECT, side = 1): THREE.Vector3 {
  return new THREE.Vector3((2 * xPct / 100 - 1) * depth * HAND_HALF_T * aspect * side, (1 - 2 * yPct / 100) * depth * HAND_HALF_T, -depth);
}
/** The screen position (percent, from the top-left, on the hand's own side) of a camera-space point for a view of the given shape. */
function screenOf(p: THREE.Vector3, aspect = FIST_ASPECT): { x: number; y: number } {
  const q = projectHand(p, aspect);
  return { x: Math.abs(q.x), y: q.y };
}
/**
 * What a model's own three axes come to in camera space (camera units per model unit), for a pose `m`
 * that is affine (see applyAffine). The columns are x, y, z; each is the difference of two points,
 * so nothing here divides by the bottom row.
 */
function affineAxes(m: THREE.Matrix4): { x: THREE.Vector3; y: THREE.Vector3; z: THREE.Vector3; at: THREE.Vector3 } {
  const o = applyAffine(m, 0, 0, 0, new THREE.Vector3());
  const ax = applyAffine(m, 1, 0, 0, new THREE.Vector3()).sub(o);
  const ay = applyAffine(m, 0, 1, 0, new THREE.Vector3()).sub(o);
  const az = applyAffine(m, 0, 0, 1, new THREE.Vector3()).sub(o);
  return { x: ax, y: ay, z: az, at: o };
}
/** The point of the arm model that is the middle of the forearm (x -6, y 6, z 0). */

/** Where the empty fist rests for a view of the given shape (camera units, right hand): see BARE_FIST_XY. */
export function bareFistFor(aspect = FIST_ASPECT, out = new THREE.Vector3()): THREE.Vector3 {
  const a = aspect > 0.05 && Number.isFinite(aspect) ? aspect : FIST_ASPECT;
  // (a wide window takes the fist out towards its edge, as Minecraft's own hand keeps to the corner;
  // a narrow one takes it inwards only as far as the arm's own width needs)
  const across = a * 50;
  return out.set(
    (2 * Math.min(across - bareArmScale(across), Math.max(BARE_FIST_XY.x, across - BARE_EDGE_REACH)) / 100 - 1) * BARE_ARM_DEPTH * HAND_HALF_T * a,
    (1 - 2 * BARE_FIST_XY.y / 100) * BARE_ARM_DEPTH * HAND_HALF_T, -BARE_ARM_DEPTH);
}

/**
 * The bare arm in the lower-right corner: Minecraft's renderPlayerArm / func_178095_a. `mv` is the
 * transform of the arm model (ModelBiped's right arm in skin pixels: x -8..-4, y 0..12 from the
 * shoulder to the fist, z -2..2), already in camera units (the 1/16 model scale is in it).
 *
 * The chain, in order: the resting place T(0.64,-0.6,-0.72), the straight-line equip drop, RY45,
 * the swing's yaw and roll, then the orientation that points the forearm up and in from the
 * bottom-right corner. At rest this is Minecraft's own arm chain.
 *
 * `swing` is 1 at rest and falls to 0 and back while the arm swings. Vanilla's arm swing throws
 * the whole arm across the view about a point inside the chain, which put the fist off the screen
 * for half of every swing; here it is kept as a punch that stays in the corner: the fist is jabbed
 * up, in and forward and the forearm turns behind it (see the comment in the body).
 *
 * With `punch: false` the chain is the one Minecraft poses the arm with while something is held
 * (transformSideFirstPerson): the item's own chain does the swinging, so the arm only follows it
 * up and down on its equip drop and barely moves during a swing. A held block is the exception --
 * the fist itself punches with it, and `blockSwing` gives that punch its envelope.
 *
 * The arm is posed for the right hand and then mirrored for the left, so the off hand is the same
 * arm in the bottom-left corner.
 *
 * A pose is in camera units: its first three columns give camera units per skin pixel (the 1/16
 * model scale is already in) and it is affine (see applyAffine).
 */
export function armPose(a: ArmPoseInput, out = m4(), punch = true): THREE.Matrix4 {
  const s = swingTerms(a.swing);
  const depth = 1 - 0.3 * Math.min(1, Math.max(0, a.mine ?? 0));
  const k = punch && a.blockSwing ? a.blockSwing : VANILLA_SWING_STYLE;
  const dip = 0.45 + 0.55 * depth;
  const eq = (1 - a.equip) * -EQUIP_DROP;
  const aspect = a.aspect ?? FIST_ASPECT;
  if (a.bare && !a.blockSwing) {
    // ---- an empty hand with "Show Arm" off: nothing is drawn of it at rest, and a punch still
    // brings the bare arm up into the corner and sends it back down (see spareArmPose)
    return settleArm(out.copy(spareArmPose(aspect, a.swing, dip, eq)), a, swimRoll(a));
  }
  if ((punch || a.bare) && !a.blockSwing) {
    // ---- the empty fist: Minecraft's own arm (renderPlayerArm), brought out of vanilla's four
    // blocks away into the corner of the view, laid in the picture plane and drawn larger so it
    // reads the way the user's screenshot of an empty hand does (see bareArmRest). The punch
    // throws the fist up, in and forward (see bareArmSwing). With "Show Arm" off (`bare`) the
    // same arm waits below the bottom edge and comes up for the punch only (see spareArmPose).
    const m = a.bare ? spareArmPose(aspect, a.swing, dip, eq) : bareArmAt(aspect, s, dip, eq);
    return settleArm(out.copy(m), a, swimRoll(a));
  }
  if (punch) {
    // ---- a bare arm punching (armPose's `punch`): the arm that holds something is jabbed up and
    // in, exactly as it is and as big as it is (see heldArmJab)
    return settleArm(out.copy(heldArmJab(a, s, dip, eq, k)), a, swimRoll(a));
  }
  // ---- the arm that holds something (transformSideFirstPerson): the fist stays low in the corner
  // of the view and the forearm runs off the bottom edge behind it; it swings and drops with the
  // item it holds (see heldArmPose)
  return settleArm(out.copy(heldArmPose(a)), a, swimRoll(a));
}

/**
 * The arm that holds an item (or a block), in camera units on the right hand's side, before the
 * bob and the swimming roll (settleArm): vanilla's arm (vanillaRightArm) laid in the picture plane
 * by placeArm -- the middle of its fist where fistForAspect puts it, the forearm running from there
 * down and out and off the bottom edge of the view, the arm HELD_ARM_WIDTH of the view's height
 * across -- and then turned about the fist: while the item swings the arm takes vanilla's small yaw
 * and roll with it, and the straight-line equip drop carries the whole arm down in the picture,
 * whatever angle its forearm lies at, so the fist really leaves the bottom edge (EQUIP_DROP).
 *
 * The forearm lies parallel to the picture, and that is what keeps the arm on the screen: a point
 * near the eye is thrown anywhere by the smallest rotation, and swung out of the view.
 */
function heldArmPose(a: ArmPoseInput): THREE.Matrix4 {
  const aspect = a.aspect ?? FIST_ASPECT;
  const s = swingTerms(a.swing);
  const eq = (1 - a.equip) * -EQUIP_DROP;
  return heldArmSwing(a, s, 0, eq, VANILLA_SWING_STYLE);
}

/**
 * What a swing does to the arm that holds something, at the height of the swing: its fist travels
 * this share of the view's width in towards the middle, this share of its height up, and this far
 * away from the eye (camera units) -- and turns this many degrees about the forearm, and this many
 * in the picture (degrees). The user's screenshots of Minecraft: the fist comes up from the corner
 * by about a sixth of the view's height and in by about a tenth of its width while a sword is swung.
 */
export const HELD_SWING = { in: 0.1, up: 0.16, away: 0.1, turn: 20, roll: 14 };

/**
 * The arm that holds something, swung, in camera units on the right hand's side, before the bob and
 * the swimming roll (settleArm): at rest its fist is where fistForAspect puts it and its forearm
 * runs down and out towards the corner (heldArmAt): the little arm that shows under a held thing, as
 * in the user's Minecraft screenshots. While what it holds is swung -- a block jabbed at --
 * the fist is carried up and in towards the middle of the view and a little away from the eye
 * (HELD_SWING), the forearm turns behind it and turns about its own length, and it goes straight
 * back. That is Minecraft's swing in the picture: the fist goes up by a share of the view's height
 * and in by a share of its width, as large as it was, and nothing about it can carry it out of the
 * view. `dip` eases the travel (0 is the whole of it) and `style` gives vanilla's small turn over
 * the swing.
 */
function heldArmSwing(a: ArmPoseInput, s: ReturnType<typeof swingTerms>, dip: number, eq: number, style: SwingStyle): THREE.Matrix4 {
  const fist = heldFistOf(1, FIST_ASPECT, tmpFist2);
  const t = Math.min(1, Math.max(0, s.thrust * (1 - dip)));
  const half = fist.z * HAND_HALF_T;
  // (the 16:9 picture: the fist's travel up and in is in view heights, and a window of another shape is given the same afterwards)
  const to = new THREE.Vector3(fist.x - HELD_SWING.in * t * FIST_ASPECT * half, fist.y + HELD_SWING.up * t * half + eq, fist.z - HELD_SWING.away * t);
  const turn = m4().makeRotationAxis(AY, (s.roll * style.ry * 0.5 + s.thrust * HELD_SWING.turn) * D);
  turn.multiply(m4().makeRotationAxis(AZ, -HELD_SWING.roll * t * D));
  turn.multiply(m4().makeTranslation(-fist.x, -fist.y, -fist.z));
  turn.premultiply(m4().makeTranslation(to.x, to.y, to.z));
  return heldArmAt(fist, a.aspect ?? FIST_ASPECT).premultiply(turn);
}

/**
 * The arm that holds something for armPose's punch (the arm that holds a block, jabbed at): the same
 * arm, jabbed up and in (heldArmSwing), `dip` easing the jab from 0 (none) to 1 (all of it).
 */
function heldArmJab(a: ArmPoseInput, s: ReturnType<typeof swingTerms>, dip: number, eq: number, style: SwingStyle): THREE.Matrix4 {
  return heldArmSwing(a, s, 1 - dip, eq, style);
}

/**
 * The arm that holds an item (or a block) as `a` has it, for armPose(a, ..., false), but with the
 * hand's own numbers it gives left out -- equip, the bob, the look lag, the landing dip, the equip
 * drop, the swimming roll, the shape of the view -- filled in as nothing happening in a 16:9 view:
 * what both that arm and what it holds are posed from, so the two move together. See
 * heldSpriteMatrix.
 */
function heldArmInput(a: ArmPoseInput): ArmPoseInput {
  // (the arm and the item it holds are both laid out in the 16:9 picture and squeezed into the
  // window afterwards -- see fistForAspect -- so the arm's own pose is always the 16:9 one)
  return {
    ...a, equip: a.equip ?? 1, raise: a.raise ?? 0, useKind: a.useKind ?? '', mine: a.mine ?? 0, kick: a.kick ?? 0,
    bobX: a.bobX ?? 0, bobY: a.bobY ?? 0, swayX: a.swayX ?? 0, swayY: a.swayY ?? 0,
    land: a.land ?? 0, drop: a.drop ?? 0, swim: a.swim ?? 0, spy: a.spy ?? 0, aspect: FIST_ASPECT,
  };
}

/**
 * The fist of the arm that holds something for the arm's input `a`, in camera units, where it is
 * drawn (the left hand's has its x to the left): where armPose(a, ..., false) puts the grip point of
 * its sprite (fistOf) -- the point a handle lies in, and the point a held item is built around
 * (heldSpritePose). It swings, drops on the equip change, bobs and lands exactly as that arm does.
 */
export function heldArmFist(a: ArmPoseInput, out = new THREE.Vector3()): THREE.Vector3 {
  const b = heldArmInput(a);
  const arm = settleArm(heldArmPose(b), b, swimRoll(b));
  fistInto(arm, false, out);
  return fistAsDrawn(out, a.side, a.aspect ?? FIST_ASPECT);
}

/** The swimming roll, as a matrix that goes in front of an arm's pose (none when not swimming). */
function swimRoll(a: ArmPoseInput): THREE.Matrix4 {
  const swim = m4();
  if (a.swim > 0) {
    const w = Math.min(1, a.swim);
    swim.multiply(m4().makeTranslation(0, -0.16 * w, 0));
    swim.multiply(m4().makeRotationAxis(AZ, 0.72 * w * a.side));
    swim.multiply(m4().makeRotationAxis(AX, -0.28 * w));
  }
  return swim;
}

/**
 * Vanilla's right arm at rest, in camera units (the 1/16 model scale is in it): its resting place in
 * the corner, RY45, and the orientation that points the forearm up and in (see armOrientation).
 */
function vanillaRightArm(): THREE.Matrix4 {
  const rest = m4();
  rest.multiply(m4().makeTranslation(0.64000005, -0.6, -0.71999997));
  rest.multiply(m4().makeRotationAxis(AY, 45 * D));
  rest.multiply(armOrientation());
  modelScaled(rest);
  return rest;
}

/**
 * The empty fist's arm, posed for the right hand in camera units, for a view of shape `aspect`.
 *
 * Minecraft draws this arm with ModelPart's first-person pose stack -- translate(13.2, 17.25, 1.2),
 * rotate Z 180, rotate X 100 -- inside the hand's own chain, four blocks out in front of the eye and
 * turned 45 degrees. Turned towards the eye so its forearm lies in the picture plane, the flat of
 * the arm faces the player, the fist is the upper end, and it leans in from the lower-right corner
 * (armOrientation). Here it is set so that the fist is centred on BARE_FIST_XY and the arm is
 * BARE_ARM_LENGTH long, whatever the shape of the window (a narrow window takes the arm's width
 * with it, see bareArmScale).
 */
function bareArmAt(aspect: number, s: ReturnType<typeof swingTerms>, dip: number, eq: number): THREE.Matrix4 {
  const m = bareArmRest(aspect);
  // the fist's place (the same point bareArmRest put the fist on) drops on the equip change
  const e = m.elements;
  e[13] += eq;
  // the punch: the fist is thrown up, in and forward, and goes straight back
  if (s.thrust !== 0 || s.roll !== 0) m.premultiply(bareArmSwing(s, dip, aspect));
  return m;
}

/**
 * The empty fist's arm at rest, for the right hand in camera units, for a view of shape `aspect`.
 *
 * Minecraft draws this arm with ModelPart's first-person pose stack -- translate(13.2, 17.25, 1.2),
 * rotate Z 180, rotate X 100 -- inside the hand's own chain, four blocks out in front of the eye and
 * turned 45 degrees; its fist is the end nearer the middle of the screen and the arm lies flat to the
 * picture, leaning in from the lower-right corner. Here that arm is turned about the view axis to
 * lean BARE_ARM_LEAN degrees in from straight up and set into the picture plane with its fist's
 * middle on BARE_FIST_XY, the arm BARE_ARM_LENGTH long, whatever the shape of the window (a narrow
 * window takes the arm's width with it, see bareArmScale).
 */
function bareArmRest(aspect: number): THREE.Matrix4 {
  const a = aspect > 0.05 && Number.isFinite(aspect) ? aspect : FIST_ASPECT;
  const across = a * 50;
  // ---- the little arm as it is laid in a 16:9 view: its fist's middle on BARE_FIST_XY, HELD_DROP
  // lower, leaning in from the corner, BARE_ARM_LENGTH of its own pixels long (placeArm)
  const w169 = BARE_ARM_WIDTH / 100, k = BARE_ARM_DEPTH * HAND_HALF_T;
  const fist = new THREE.Vector3((2 * BARE_FIST_XY.x / 100 - 1) * k * FIST_ASPECT, (1 - 2 * (BARE_FIST_XY.y + BARE_ARM_DROP) / 100) * k, -BARE_ARM_DEPTH);
  let base = vanillaRightArm();
  if (BARE_ARM_TWIST !== 0) {
    base.multiply(m4().makeTranslation(ARM_MID_X, 6, 0));
    base.multiply(m4().makeRotationAxis(AY, BARE_ARM_TWIST * D));
    base.multiply(m4().makeTranslation(-ARM_MID_X, -6, 0));
  }
  const m = placeArm(base, fist, BARE_ARM_LEAN, w169, new THREE.Vector3(ARM_MID_X, ARM_FIST_Y, 0), FIST_ASPECT, BARE_ARM_LENGTH);
  // ---- ... and in this window: moved across so that its fist is where bareFistFor has it, the
  // whole arm drawn smaller when a narrow window has no room for its width
  const small = Math.min(1, bareArmScale(across - (BARE_FIST_XY.x - BARE_EDGE_REACH)) / BARE_ARM_WIDTH);
  const to = bareFistFor(aspect, tmpFist2);
  to.y -= BARE_ARM_DROP / 100 * 2 * Math.max(0.05, -to.z) * HAND_HALF_T;
  return m.premultiply(m4().makeTranslation(to.x, to.y, to.z)).premultiply(aboutPoint(fist.x, fist.y, fist.z, small));
}

/**
 * The arm of an empty hand with \"Show Arm\" off: at rest it is wholly below the bottom edge of the
 * view, and a punch raises it into the corner -- the bare arm appears for as long as the punch
 * lasts and is gone again when it is over, which is how Minecraft's \"Hide Hand\" treats an empty
 * hand (it shows the arm for a punch even when the arm itself is hidden).
 */
function spareArmPose(aspect: number, swing: number, dip: number, eq: number): THREE.Matrix4 {
  const s = swingTerms(swing);
  const m = bareArmRest(aspect);
  const e = m.elements;
  const drop = spareArmDrop(aspect, m) + eq;
  e[13] += drop;
  if (s.thrust !== 0 || s.roll !== 0) m.premultiply(bareArmSwing(s, dip, aspect));
  else {
    // (at rest nothing of it may be in the picture -- it is only posed when it cannot be drawn, but
    // a bob or a landing dip moves it up as well as down: see BARE_ARM_CLEAR)
    e[13] -= BARE_ARM_CLEAR * BARE_ARM_DEPTH * HAND_HALF_T;
  }
  return m;
}
/** How far below the bottom edge the hidden spare arm waits (in halves of the view's height): more than the largest bob, sway or landing dip can lift it. */
const BARE_ARM_CLEAR = 0.3;
/**
 * How far below its resting place the spare arm (see spareArmPose) is to lie wholly out of sight
 * for a view of this shape, in camera units: its fist is put a little under the bottom edge.
 */
function spareArmDrop(aspect: number, rest: THREE.Matrix4): number {
  let top = -Infinity;
  for (const x of [-8, -4]) for (const z of [-2, 2]) {
    const p = applyAffine(rest, x, 12, z, new THREE.Vector3());
    top = Math.max(top, p.y / (-p.z * HAND_HALF_T));
  }
  // (a fifth of the view's height clear of the edge, so a bob or a landing dip cannot lift it into sight)
  return -(top + 1) * BARE_ARM_DEPTH * HAND_HALF_T + 0.2 * BARE_ARM_DEPTH * HAND_HALF_T;
}

/** How far in from its own edge of the view (percent of the view's width) the empty fist keeps, at most: where it rests in a 16:9 view (100 - BARE_FIST_XY.x). */
const BARE_EDGE_REACH = 100 - BARE_FIST_XY.x;
/**
 * How wide the empty arm may be drawn with `across` percent of the view's height between the fist
 * and the edge of the view: BARE_ARM_WIDTH, and no more than twice that room -- so in a narrow
 * window the arm is never cut off by the edge, it is simply drawn smaller (see bareArmRest).
 */
function bareArmScale(across: number): number {
  return Math.max(1, Math.min(BARE_ARM_WIDTH, 2 * across));
}

/**
 * Put an arm posed by vanillaRightArm() into the picture plane.
 *
 * `base` is the arm's pose in camera units (the model scale is in it). The arm is turned about the
 * view axis until its forearm (the model's y axis, shoulder to fist) lies in the picture plane and
 * leans `lean` degrees in from straight up, towards the middle of the screen; it is scaled so that
 * it is `width` of the view's height across as the picture shows it (its width and its depth, seen
 * from the eye and added together) -- or, given `length`, so that it is `length` of the arm's own
 * skin pixels long in the picture; and it is moved so that the model point `fist` lands on `to`.
 * The forearm lies parallel to the picture, so the fist and the shoulder are at the same distance
 * from the eye and the arm's width is the same at both ends. (Everything is done about the model
 * point `fist` and read back through applyAffine: see there for why nothing here may divide by the
 * bottom row of a matrix.)
 */
function placeArm(base: THREE.Matrix4, to: THREE.Vector3, lean: number, width: number, fist: THREE.Vector3, aspect: number, length = 0): THREE.Matrix4 {
  // the forearm's direction, and how far its fist is from its shoulder
  const f0 = applyAffine(base, fist.x, fist.y, fist.z, new THREE.Vector3());
  const along = applyAffine(base, fist.x, fist.y + 1, fist.z, new THREE.Vector3()).sub(f0);
  const len = along.length();
  if (!(len > 1e-9)) return base.clone();
  // the turn about the view axis that lays the forearm in the picture plane, pointing up
  const flat = m4().makeRotationAxis(AX, Math.atan2(-along.z, along.y));
  // ... and the one that makes it lean in from straight up towards the middle of the view
  const a = along.clone().applyMatrix4(flat);
  const bend = Math.atan2(a.x, a.y) + lean * D;            // (the fist is up and to the right; the forearm leans to the left)
  const turn = m4().makeRotationAxis(AZ, bend).multiply(flat);
  // the arm's two cross axes as the picture will show them: across the forearm, in the picture plane
  const alongP = along.clone().applyMatrix4(turn);
  const across = new THREE.Vector3(-alongP.y, alongP.x, 0).normalize();
  const wAxis = applyAffine(base, fist.x + 1, fist.y, fist.z, new THREE.Vector3()).sub(f0).applyMatrix4(turn);
  const dAxis = applyAffine(base, fist.x, fist.y, fist.z + 1, new THREE.Vector3()).sub(f0).applyMatrix4(turn);
  // (model units -> camera units is in `base` already; the arm is 4 wide and 4 deep, in skin pixels)
  const seen = Math.abs(wAxis.dot(across)) * 4 + Math.abs(dAxis.dot(across)) * 4;
  const depth = Math.max(0.05, -to.z);
  // (`length`, when given, is how many of the arm's own pixels the whole arm is long in the picture,
  // instead of being made `width` of the view's height across: the little arm that holds something)
  //
  // `len` is how many camera units ONE model unit already is (`base` carries the 1/16 model scale),
  // so `length` pixels of arm are `len * length` camera units long before any scaling here. The
  // wanted length is `length` sixteenths of the height of the view at the fist's depth, which is
  // (length / 16) * 2 * depth * HAND_HALF_T. Dividing the second by the first cancels `length`
  // and leaves (2 * depth * HAND_HALF_T) / (len * 16). Writing the wanted length out in full --
  // `length * 2 * depth * HAND_HALF_T` -- and then dividing by `len * 16` instead of by `len *
  // length * 16` left a whole extra factor of `length` in the scale: the arm came out nine times
  // too long, which put its fist below the bottom edge of the window and the whole arm off screen.
  // The `width` branch beside it has always been right, which is why a held item looked correct
  // while an empty hand drew nothing at all.
  const s = length > 0 && len > 1e-9 ? (2 * depth * HAND_HALF_T) / (len * 16)
    : seen > 1e-9 ? (width * 2 * depth * HAND_HALF_T) / seen : 1;
  // the depth of the fist is the forearm's own: scaled about the fist, the forearm's z spread is kept small by the turn above
  const m = m4().makeTranslation(to.x, to.y, to.z);
  m.multiply(m4().makeScale(s, s, s));
  m.multiply(turn);
  m.multiply(m4().makeTranslation(-f0.x, -f0.y, -f0.z));
  return m.multiply(base);
}

/**
 * What a punch does to the empty fist, in camera space (camera units, right hand): the fist travels
 * up, in towards the middle of the view and away from the eye, and the forearm turns about its own
 * length as it goes, like a fist thrown in front of you, then comes straight back. Vanilla's own small
 * yaw runs over the whole swing. This is the shape of Minecraft's punch (renderPlayerArm's
 * posePlayerArm, with the fist coming up by about a tenth of the view and across by about a quarter
 * of it); the arm slides rather than turning about a shoulder somewhere off the screen, so nothing
 * about it depends on how long the arm is or where its shoulder ended up. Nothing here can carry
 * the fist out of the corner of the view.
 */
function bareArmSwing(s: ReturnType<typeof swingTerms>, dip: number, aspect: number): THREE.Matrix4 {
  const k = VANILLA_SWING_STYLE;
  const t = Math.min(1, Math.max(0, s.thrust * dip));
  const to = bareFistFor(aspect, tmpFist2);
  const slide = m4().makeTranslation(-PUNCH_TRAVEL.in * t, PUNCH_TRAVEL.up * t, -PUNCH_TRAVEL.away * t);
  const m = m4().makeTranslation(to.x, to.y, to.z);
  // the turn of the forearm about its own length (which runs up and in), and vanilla's yaw over the swing
  m.multiply(m4().makeRotationAxis(AY, -PUNCH_TRAVEL.turn * t * D));
  m.multiply(m4().makeRotationAxis(AZ, s.roll * k.ry * 0.3 * D));
  m.multiply(m4().makeTranslation(-to.x, -to.y, -to.z));
  return slide.multiply(m);
}

/** Scale `s` about the point (x, y, z): the caller's own translation to where the point goes is already in place. */
function aboutPoint(x: number, y: number, z: number, s: number): THREE.Matrix4 {
  return m4().makeScale(s, s, s).multiply(m4().makeTranslation(-x, -y, -z));
}

/** The last steps of an arm's pose: the swimming roll, the off hand's mirror, then bob, look lag and the landing dip. */
function settleArm(mv: THREE.Matrix4, a: ArmPoseInput, swim: THREE.Matrix4): THREE.Matrix4 {
  mv.premultiply(swim);
  mirrorX(mv, a.side);
  motionPoint(a, tmpV);
  if (a.side < 0) tmpV.x = -tmpV.x;
  mv.premultiply(m4().makeTranslation(tmpV.x, tmpV.y, tmpV.z));
  return mv;
}

/**
 * Vanilla's arm at rest on the given side in camera units (the model scale is in it), before bob,
 * written into `out`: Minecraft's transformSideFirstPerson -- the arm ends low in the corner -- and
 * the orientation that points the forearm up and in (armOrientation).
 */
export function vanillaArmRest(side: number, out = m4()): THREE.Matrix4 {
  out.makeTranslation(0.64000005, -0.6, -0.71999997).multiply(m4().makeRotationAxis(AY, 45 * D));
  out.multiply(armOrientation());
  mirrorX(out, side);
  return out;
}

/**
 * The punch, in camera space about the fist's resting place: the fist is jabbed up, in and
 * forward; the forearm turns behind it (rolling in at the top of the jab) and vanilla's own small
 * yaw runs over the whole swing. Nothing here can carry the fist out of the corner.
 */
function punchAboutFist(mv: THREE.Matrix4, s: ReturnType<typeof swingTerms>, dip: number, k: SwingStyle, f: THREE.Vector3): void {
  mv.multiply(m4().makeTranslation(f.x, f.y, f.z));
  mv.multiply(m4().makeTranslation((-0.07 - k.px) * s.thrust * dip, (0.1 + k.py) * s.thrust * dip, (-0.08 - k.pz) * s.thrust * dip));
  mv.multiply(m4().makeRotationAxis(AY, -20 * s.thrust * D));
  mv.multiply(m4().makeRotationAxis(AZ, (12 - k.rz * 0.9) * s.thrust * D));
  // the elbow gives a little as the fist lands, and straightens again
  mv.multiply(m4().makeRotationAxis(AX, -8 * s.thrust * D));
  mv.multiply(m4().makeRotationAxis(AY, s.roll * k.ry * 0.3 * D));
  mv.multiply(m4().makeTranslation(-f.x, -f.y, -f.z));
}

// working values for the poses (nothing here is async, so one set is enough for every caller).
// A pose is built in a fresh matrix but read back through applyAffine / fistOf / blockCentre, and
// three's own Vector3.applyMatrix4 and Matrix4.decompose -- which they used to be built on -- gave
// results 1.5 and 16 times off in the browser and under node while these gave the right ones, so
// the point mapping below is done by hand and nothing here is handed back to three to interpret.
const tmpFist2 = new THREE.Vector3();

/**
 * Scale an arm pose's rotation and model units by `s`, keeping where it puts the shoulder (its
 * translation) in camera units. (Three's own Vector3.applyMatrix4 divides by the bottom row, so
 * the scale is a real matrix product; writing it into the elements by hand instead put the model
 * points a factor 1 / s out of place -- 16 times too far -- and the fist nowhere near the hand.)
 */
export function scaleRotationKeepTranslation(m: THREE.Matrix4, s: number): THREE.Matrix4 {
  return m.multiply(m4().makeScale(s, s, s));
}

/**
 * A position in camera units (the hand camera's own space, which is where every pose in this file
 * is written) on the screen, in percent of the view's width and height from the top-left corner,
 * for the hand projection (HAND_FOV tall) at `aspect`. `behind` is true for a point behind the
 * camera (its x and y are then meaningless). Used by the tests and the debug view.
 */
export function projectHand(p: THREE.Vector3, aspect = 16 / 9): { x: number; y: number; behind: boolean } {
  const t = Math.tan(HAND_FOV * D / 2);
  if (!(p.z < -1e-6)) return { x: NaN, y: NaN, behind: true };
  return { x: 50 + 50 * p.x / (-p.z * t * aspect), y: 50 - 50 * p.y / (-p.z * t), behind: false };
}

/**
 * Where the fist of an arm posed by armPose() is in camera space (camera units): the point the
 * item's grip is set on, and where a thrown or dropped item leaves the hand. The fist is at
 * (x, 11.2, 0) in the arm model, just inside its end.
 */
export function fistOf(arm: THREE.Matrix4, slim = false, out = new THREE.Vector3()): THREE.Vector3 {
  // (called for both hands every frame, so the fist's point is read straight off the matrix; see
  // armPoint for what the numbers are)
  return applyAffine(arm, slim ? -5.5 : -6, 11.2, 0, out);
}

/**
 * The point the fist of an arm posed by armPose() is centred on: the same as fistOf for an arm
 * that holds something, and the middle of the fist's end for the bare arm, whose place on the
 * screen is set by its fist (see armPose). Where a thrown or dropped item leaves the hand.
 */
export function fistCentreOf(arm: THREE.Matrix4, slim = false, out = new THREE.Vector3()): THREE.Vector3 {
  return applyAffine(arm, slim ? -5.5 : -6, 10.5, 0, out);
}

/**
 * A point of the arm model in camera space (camera units): x -8..-4 (3 wide on a slim arm), y 0 at
 * the shoulder to 12 at the end of the fist, z -2..2. The matrix is the one armPose() returns.
 */
export function armPoint(arm: THREE.Matrix4, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  return applyAffine(arm, x, y, z, out);
}

/**
 * A point of the unscaled arm model (skin pixels: x -8..-4, y 0 shoulder .. 12 fist, z -2..2) taken
 * through an arm pose to camera units, given as (x, y, z) rather than a vector.
 *
 * An arm pose is affine: its bottom row is (0, 0, 0, 1) and its first three columns are already
 * in camera units per skin pixel, so the 1/16 model scale is simply the matrix product. That
 * matters: three's Vector3.applyMatrix4 divides by the bottom row, and a product of translations
 * about a point does not always end on exactly 1 there (the shoulder of the holding arm came out
 * at 1.0000001), which would put every point of the arm 16 times too far away. So this does the
 * sum itself and never divides.
 */
export function applyAffine(m: THREE.Matrix4, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  // (each sum is kept in a local and written out at the end, so `out` may be any vector, one of
  // the matrix's own axis constants included)
  const e = m.elements;
  const px = e[0] * x + e[4] * y + e[8] * z + e[12];
  const py = e[1] * x + e[5] * y + e[9] * z + e[13];
  const pz = e[2] * x + e[6] * y + e[10] * z + e[14];
  return out.set(px, py, pz);
}

/** The 1/16 model scale of an arm pose's rotation and model units, as a matrix product (see applyAffine for why). */
function modelScaled(m: THREE.Matrix4): THREE.Matrix4 {
  return m.multiply(m4().makeScale(ARM_MODEL_SCALE, ARM_MODEL_SCALE, ARM_MODEL_SCALE));
}

/** The fist of an arm pose, written into the given vector (no allocation, see applyAffine). */
function fistInto(arm: THREE.Matrix4, slim: boolean, fist: THREE.Vector3): void {
  applyAffine(arm, slim ? -5.5 : -6, 11.2, 0, fist);
}

// ----------------------------------------------------------------------------------- the item

/**
 * FIRST_PERSON display transforms, in the item model's own frame (x 0..1, y 0..1 up the sprite,
 * centred on (0.5, 0.5, 0)). Angles in degrees.
 *
 *   generic item   translation [0, 4, 2]     rotation [0, -45, 25]   -- most flat items
 *   hand-held item translation [0, 4, 2]     rotation [0, -28, -8]   -- tools, swords
 *   torch          translation [0, 4, 2]     rotation [0, -25, 6]    -- straight up out of the fist
 *   block          a cube in the corner, yaw 45                       -- see blockPose
 *
 * These are Minecraft's own first-person transforms, squared up to the screen so the painted face
 * of the sprite is turned towards the player (the user's screenshots show the front of the sword
 * and the pickaxe, not their edge or back).
 *
 * `grow` is how many times larger than vanilla the item is drawn about its grip point (see
 * itemPose): Minecraft's own items reach the edge of the screen; the ones in the user's
 * screenshots stand large in the corner. `grip` is where in the 0..1 cell the fist holds it, when
 * the sprite says (gripFor); without one a flat item is held low in the middle.
 */
export interface HeldDisplay {
  /** vanilla's own display transform (applyDisplay): what the things in use -- eaten, drawn, raised -- are posed with */
  t: { x: number; y: number; z: number }; r: { x: number; y: number; z: number }; s: number;
  grow?: number; grip?: THREE.Vector3;
  /** how the item is held in the fist (see heldSpritePose); the class's own when left out */
  layout?: HeldLayout;
  /** the art the held sprite is painted with, when that is not the item's own (a bow being drawn back) */
  artKey?: string;
  /** degrees the sprite is tipped back towards the eye (see HeldLayout.tilt) */
  tilt?: number;
  /** which hand it is in: -1 the left (see HeldPoseInput.side) */
  side: number;
  /** 0..1 how far it is raised for its use -- eaten, a bow drawn back -- 0 at rest (HeldPoseInput.raise) */
  raise: number;
  /** what it is being used for, when it is (HeldPoseInput.useKind) */
  use: '' | 'bow';
  /** 0..1 shield raised (HeldPoseInput.block) */
  block: number;
  /** 0..1 looking through a spyglass (HeldPoseInput.spy) */
  spy: number;
  /** the view's bob, look lag, landing dip and equip drop this frame (camera units, straight moves) */
  motion: THREE.Vector3;
  /** what the swing does to the arm this frame (HeldPoseInput.swing, .mine, .kick), and the turn it gives the fist then, in degrees (swingTurn about the upright, swingRoll in the picture) */
  swing: number; mine: number; kick: number; swingTurn: number; swingRoll: number;
  /** what kind of thing it is (see holdClassOf) */
  cls: HoldClass;
  /** what is held, by its item id, when the display knows it (heldDisplayFor with the info): see HeldPoseInput.id */
  item?: string | null;
}

/** The default `grow` (see HeldDisplay): 1 would be Minecraft's own size. */
export const HELD_GROW = 1.45;

export const HELD_DISPLAY: Record<HoldClass, Pick<HeldDisplay, 't' | 'r' | 's' | 'grow'>> = {
  // A flat item is turned in toward the middle of the screen and tilted up toward the eye, so it
  // reads as a held card and not as a sticker.
  flat:    { t: { x: 0, y: 0.25, z: 0.125 },  r: { x: 0, y: -45, z: 25 },  s: 1.15 },
  // Hand-held items stand in the fist pointing up and to the right -- the way the sprites are
  // drawn, handle bottom-left, head top-right -- turned only a little toward the centre.
  tool:    { t: { x: 0, y: 0.25, z: 0.125 },  r: { x: 0, y: -28, z: -8 },  s: 1.08 },
  sword:   { t: { x: 0, y: 0.25, z: 0.156 },  r: { x: 0, y: -28, z: -8 },  s: 1.3 },
  // Rod-like things sit straight up out of the fist. A torch is upright in the off hand and leans
  // outwards in the main hand, as in the screenshots.
  torch:   { t: { x: 0, y: 0.3, z: 0.125 },   r: { x: 0, y: -25, z: 6 },   s: 1.5, grow: 1.6 },
  bucket:  { t: { x: 0, y: 0.3, z: 0.125 },   r: { x: 0, y: -30, z: 0 },   s: 1.15 },
  lantern: { t: { x: 0, y: 0.25, z: 0.125 },  r: { x: 0, y: -35, z: 0 },   s: 1.0 },
  ladder:  { t: { x: 0, y: 0.25, z: 0.125 },  r: { x: 0, y: -30, z: 0 },   s: 1.0 },
  shield:  { t: { x: 0, y: 0.25, z: 0.0625 }, r: { x: 0, y: -30, z: 10 },  s: 1.2 },
  bow:     { t: { x: 0, y: 0.25, z: 0.0625 }, r: { x: 0, y: -65, z: 10 },  s: 1.3 },
  spear:   { t: { x: 0, y: 0.25, z: 0.125 },  r: { x: 0, y: -28, z: -8 },  s: 1.3 },
  trident: { t: { x: 0, y: 0.25, z: 0.125 },  r: { x: 0, y: -28, z: -8 },  s: 1.3 },
  // blocks are placed by blockPose; this entry is only the fallback if a block is posed like an item
  block:   { t: { x: 0, y: 0.25, z: 0 },      r: { x: 0, y: 45, z: 0 },    s: 0.8 },
};

/**
 * How a held block is held, by the user's Minecraft screenshots: a whole cube, large, in the lower-
 * right corner -- about x 68..100, y 55..100 of a 16:9 view -- with its top face and two sides
 * showing, resting on the little arm's fist, which is behind the cube and shows as the cuff under
 * it. The numbers are those of the 16:9 picture (percent of the view: its height as the unit), as
 * for everything else a hand holds (see HELD_PICTURE).
 */
export const HELD_BLOCK_XY = { x: 84, y: 78 };
/**
 * The edge of a held cube as a share of the view's height (how far across the view it is drawn: it
 * is that tall as well). Measured against the box Minecraft's own screenshots put a held block in
 * -- x 68..100, y 55..100 of a 16:9 view -- with the cube centred on HELD_BLOCK_XY, turned by
 * BLOCK_YAW and BLOCK_FLAT thick: see blockPose.
 */
export const HELD_BLOCK_SPAN = 0.256;
/** How far behind the picture a held cube's centre is (camera units): it is in front of the fist that holds it. */
export const HELD_BLOCK_NEAR = 0.05;
/**
 * How deep a held cube is drawn, as a share of its own edge. A flat held sprite is laid into the
 * picture 1/16 thick (see spritePlan), but a block is not a sprite: drawn that thin it came out as
 * a narrow vertical sliver about a tenth of the view across instead of the chunky cube in the
 * corner. A block is a cube, so this is 1 -- and with it the cube fills the box the screenshots
 * show (see HELD_BLOCK_SPAN).
 */
const BLOCK_FLAT = 1;
/** What the cube's jab does to its place in the picture at the top of the swing: in towards the crosshair (right hand: in = x falls), and up. */
export const BLOCK_JAB_IN = 0.07;
export const BLOCK_JAB_RISE = 0.1;
/** How far a held cube turns in yaw as it is jabbed (degrees): never enough to hide a face. */
const BLOCK_JAB_YAW = 12;
/** The cube's own turn (degrees): 30 shows two sides and the top; tipped back about the cross axis its top shows as well. */
const BLOCK_YAW = 30, BLOCK_TILT = 20;
/**
 * Where the fist that holds a block is against the cube's centre in the picture (percent of the
 * view's height, right hand): out towards the edge and down, so that the fist closes on the cube's
 * lower outer corner and the hand is behind the cube -- only its cuff shows, under the cube.
 */
export const BLOCK_FIST_AT = { x: 5, y: 12.5 };

/** The jab's thrust, 0..1 (see swingTerms). */
export function jabThrust(a: ArmPoseInput): number {
  return swingTerms(a.swing).thrust;
}

/**
 * Where a held block's centre is, in the 16:9 picture (camera units, right hand), for the arm input
 * `a`: where HELD_BLOCK_XY has it, as far behind the fist's own plane as HELD_BLOCK_NEAR says; it
 * lifts on its straight-line equip drop, and in a jab it moves up and in towards the crosshair.
 * Bob, look lag and the landing dip are not in here (they belong to the whole hand: see blockPose).
 */
export function blockCentre(a: ArmPoseInput, out = new THREE.Vector3()): THREE.Vector3 {
  const eq = 1 - a.equip;
  const k = a.blockSwing ?? VANILLA_SWING_STYLE;
  const s = swingTerms(a.swing ?? 1);
  const dip = 0.45 + 0.55 * (1 - 0.3 * Math.min(1, Math.max(0, a.mine ?? 0)));
  const z = -(HELD_DEPTH - HELD_BLOCK_NEAR), unit = 2 * -z * HAND_HALF_T;
  // (the 16:9 picture, the right hand's side: a left hand is mirrored afterwards, see blockPose)
  return out.set(
    (2 * HELD_BLOCK_XY.x / 100 - 1) * FIST_ASPECT * unit / 2 + (-BLOCK_JAB_IN - k.px) * s.thrust * dip,
    (1 - 2 * HELD_BLOCK_XY.y / 100) * unit / 2 + eq * -0.6 + (BLOCK_JAB_RISE + k.py) * s.thrust * dip,
    z);
}

/** The yaw (radians) a held cube is turned to: 45 degrees, more or less as it is jabbed. */
export function blockYaw(a: ArmPoseInput): number {
  const k = a.blockSwing ?? VANILLA_SWING_STYLE;
  return (BLOCK_YAW + swingTerms(a.swing).roll * k.ry * 0.3) * D;
}

/**
 * A held block: a whole cube held up in the lower-right corner, as large and as readable as in the
 * user's Minecraft screenshots (about x 68..100, y 55..100 of a 16:9 view).
 *
 * The cube's centre is where blockCentre has it (see HELD_BLOCK_XY), turned 45 degrees so two sides
 * and the top face all show, and tipped back towards the eye so the top face reads. `a` is the arm's
 * own input, so the cube bobs with the body and jabs with the fist (`blockSwing`, in degrees).
 * `size` is the model's extent in blocks (1 for a cube): a cube-shaped model is drawn
 * HELD_BLOCK_SPAN of the view's height across, a larger or smaller block-shaped model (a slab, a
 * fence) in the same proportion. The result is the cube's model matrix, centred on the cube's own
 * middle, laid flat in the picture on the hand's own side -- the left hand's mirrored -- and in the
 * picture as this window shows it (placeInPicture, as for everything a hand holds).
 */
export function blockPose(a: ArmPoseInput, size: THREE.Vector3, out = m4()): THREE.Matrix4 {
  const mv = out.identity();
  const k = a.blockSwing ?? VANILLA_SWING_STYLE;
  const s = swingTerms(a.swing ?? 1);
  const dip = 0.45 + 0.55 * (1 - 0.3 * Math.min(1, Math.max(0, a.mine ?? 0)));
  const c = blockCentre(a, tmpBlockCentre);
  const unit = 2 * Math.max(0.05, -c.z) * HAND_HALF_T;
  const span = HELD_BLOCK_SPAN * unit;
  mv.multiply(m4().makeTranslation(c.x, c.y, c.z));
  // the jab's small roll (about the view axis, so the cube tilts a little as it strikes), on the hand's own side
  mv.multiply(m4().makeRotationAxis(AZ, (BLOCK_JAB_YAW - k.rz * 0.9) * s.thrust * D * a.side));
  // turned so two sides and the top face show, and tipped back towards the eye
  mv.multiply(m4().makeRotationAxis(AX, BLOCK_TILT * D));
  mv.multiply(m4().makeRotationAxis(AY, blockYaw(a) * a.side));
  mv.multiply(m4().makeScale(span * size.x, span * size.y, span * BLOCK_FLAT * size.z));
  // The model is the 0..1 cell, so scaling it left the point blockCentre chose -- the middle of the
  // cube in the picture -- on the cube's lower BACK corner instead, and the whole cube was drawn
  // up and to the right of where it belongs. Centring the cell on that point is what puts the cube
  // in the corner the screenshots show, and it holds for a slab or a stair, whose size is not 1.
  mv.multiply(m4().makeTranslation(-0.5, -0.5, -0.5));
  placeInPicture(mv, a, 0, 0, c);
  return mv;
}
const tmpBlockCentre = new THREE.Vector3();

/**
 * Where the fist is that holds the block blockPose() poses, in the picture (camera units, on the
 * right hand's side as drawn): against the cube's lower outer corner, and a little behind it --
 * the hand is behind the cube and shows as the cuff under it, as in Minecraft's own screenshots of
 * a held block. It bobs, drops and jabs exactly as the cube does. The arm that is drawn is set on
 * this point (see heldArmTo), so the cube and the hand that holds it never part company.
 */
export function blockFist(a: ArmPoseInput, _size?: THREE.Vector3 | null, out = new THREE.Vector3()): THREE.Vector3 {
  const k = a.blockSwing ?? VANILLA_SWING_STYLE;
  const s = swingTerms(a.swing ?? 1);
  const c = blockCentre(a, tmpBlockCentre);
  const unit = 2 * Math.max(0.05, -c.z) * HAND_HALF_T;
  // the fist's place about the cube's centre, turned by the jab's roll about the view axis (the same rotation blockPose applies)
  const ang = (BLOCK_JAB_YAW - k.rz * 0.9) * s.thrust * D;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const dx = BLOCK_FIST_AT.x / 100 * unit, dy = -BLOCK_FIST_AT.y / 100 * unit;
  out.set(c.x + dx * cs - dy * sn, c.y + dx * sn + dy * cs, -HELD_DEPTH);
  // the cube's own bob, look lag and landing dip, and the picture squeezed into this window
  motionPoint(a, tmpV);
  out.x += tmpV.x * a.side; out.y += tmpV.y;
  out.x *= squeezeFor(a.aspect ?? FIST_ASPECT);
  return out;
}

/**
 * The little arm that holds something, its fist's middle set on the point `to` of the picture (camera
 * units, as drawn: on the hand's own side, the left hand's with its x to the left, and squeezed
 * into this window -- see fistForAspect), leaning in from the corner. `to` is moved down by
 * `drop` percent of the view's height first, when given. The result is the arm model's matrix for
 * the right hand, in the picture as drawn; the caller turns it into the left hand's by negating x
 * (mirrorX) -- so `to` is given for the right hand, its x out towards the right-hand edge.
 */
export function heldArmTo(to: THREE.Vector3, aspect = FIST_ASPECT, drop = 0, lean = HELD_ARM_LEAN): THREE.Matrix4 {
  const squeeze = squeezeFor(aspect);
  const k169 = 2 * Math.max(0.05, -to.z) * REST_HALF_T;
  const x169 = to.x / squeeze;
  const xPct = 50 + 100 * x169 / (k169 * FIST_ASPECT);
  const fist = new THREE.Vector3(x169, to.y - drop / 100 * k169, to.z);
  const m = placeArm(vanillaRightArm(), fist, lean, heldArmWidth(xPct) / 100, new THREE.Vector3(ARM_MID_X, ARM_FIST_Y, 0), FIST_ASPECT, HELD_ARM_LENGTH);
  // laid flat in the picture plane (its depth made small, so nothing of it comes nearer the eye than the fist) and squeezed into this window
  return squeezed(m.multiply(m4().makeScale(1, 1, ARM_MODEL_SCALE * ARM_FLAT)), squeeze);
}

// ------------------------------------------------------- how a held item sits in the fist (rest)

/**
 * How an item is laid out in the picture while it is simply held, as the user's 16:9 Minecraft
 * screenshots show it (reference images 20, 22, 23 and 24 -- a sword, a pickaxe, a stick and a
 * torch in the right hand, a torch in the left):
 *
 *   handled things (swords, axes, pickaxes, shovels, hoes, spears, a trident) and sticks and rods
 *     the fist is low in the corner and the thing is large. The hand-held sprites are painted on the
 *     diagonal (handle in the bottom-left corner of the sprite, head in the top-right) and that is
 *     how they are carried: the handle comes down into the fist from the upper left, the head or the
 *     point of the blade is high in the picture and a little in from the edge;
 *   a torch  upright out of the fist;
 *   anything else flat (food, most items)  a card held in the hand, turned in towards the middle of
 *     the screen and tipped back a little.
 *
 * The numbers are for a view 16:9; an item keeps its size next to the fist that holds it in any
 * window (see heldSpritePose).
 */
export interface HeldLayout {
  /** the size of the 0..1 sprite cell: its height as a share of the view's height, where the user's screenshots have the fist */
  size: number;
  /**
   * The grip point in the 0..1 sprite cell, for an item whose own sprite cannot be read for one
   * (see gripFor, which finds where the handle of a handled sprite really is and how its line runs).
   */
  grip: { x: number; y: number };
  /**
   * How far the sprite's top leans to the right of straight up in the picture (degrees). A diagonal
   * sprite (a sword, a pickaxe, a stick) is not turned by this: it is carried along its own painted
   * line, steeper by `steep` degrees (see heldSpritePose).
   */
  lean: number;
  /**
   * A diagonal sprite is carried this many degrees steeper than it is painted (its line is turned
   * towards upright; negative lays it back). The user's screenshots have a sword and a pickaxe at
   * about the angle they are painted at, and a stick steeper.
   */
  steep: number;
  /** turned about the sprite's own up axis in the picture (degrees): more turns its painted face away from the eye */
  yaw: number;
  /** tipped back about the sprite's own cross axis (degrees): the top leans away from the eye */
  tilt: number;
}

/** A grip point and the way a handled sprite's line runs through it (dx right, dy up, a unit vector in the 0..1 cell). */
export interface GripLine { x: number; y: number; dx: number; dy: number }

/**
 * Which end of its handle a thing is gripped by, and how its handle lies in the sprite's own cell
 * (0..1, y up): `x`, `y` is the point the fist closes on, `dx`, `dy` the way the handle runs from
 * that point towards the head of the thing. This is what the painted pixels of Minecraft's 16x16
 * sprites show (see the measured sprites in the notes), for the things whose sprite has a handle:
 *
 *   swords, axes, pickaxes, hoes, shovels, sticks, rods, an arrow, a bone, a spyglass, a brush:
 *     painted corner to corner, the handle's end in the bottom-left corner and the head in the
 *     top-right, so the fist closes low in the corner and the handle runs up and to the right;
 *   a trident and a spear: the shaft runs straight up the middle, the prongs or the point at the top;
 *   a mace: the handle straight up the middle, the head on top;
 *   a bow: the grip in the middle of the stave on its left-hand side, the string out to the right;
 *   a crossbow: the stock upright low in the middle of the sprite.
 *
 * `tool` (an item whose kind says it is a tool but whose sprite is not painted on the diagonal) is
 * null: it is held as a card.
 */
const CORNER_HANDLE = { x: 0.22, y: 0.2, dx: Math.SQRT1_2, dy: Math.SQRT1_2 };
const UPRIGHT_HANDLE = { x: 0.5, y: 0.1, dx: 0, dy: 1 };
const HANDLE_LINES: Record<string, GripLine> = {};
for (const art of ['sword_iron', 'sword_diamond', 'sword_stone', 'sword_copper', 'sword_netherite', 'sword_gold', 'sword_crystal', 'sword_ancient', 'ancient_blade',
  'pickaxe_iron', 'pickaxe_stone', 'pickaxe_wood', 'axe_stone', 'axe_iron', 'axe_wood', 'hoe_iron', 'hoe_wood',
  'stick', 'bamboo', 'sugar_cane', 'blaze_rod', 'breeze_rod', 'bone', 'arrow', 'fishing_rod', 'spyglass', 'brush']) HANDLE_LINES[art] = CORNER_HANDLE;
HANDLE_LINES.trident = UPRIGHT_HANDLE; HANDLE_LINES.iron_spear = { x: 0.5, y: 0.12, dx: 0, dy: 1 }; HANDLE_LINES.spear = HANDLE_LINES.iron_spear;
HANDLE_LINES.mace = { x: 0.5, y: 0.12, dx: 0, dy: 1 };
HANDLE_LINES.bow = { x: 0.2, y: 0.47, dx: 0.3, dy: 0.95 };
HANDLE_LINES.crossbow = { x: 0.45, y: 0.2, dx: 0, dy: 1 };
/** The share of the way along the handle from its end to its head where a handled sprite is gripped. */
const HANDLE_GRIP_AT = 0.16;

/**
 * The line a handled sprite is gripped along and carried by (see GripLine), for the sprite named
 * `art`; null when the sprite has no handle this knows (it is then held as a card: its bottom edge
 * in the fist). An art this game does not name (a resource pack's own sprite) is read off its own
 * painted pixels: if what is painted runs from the bottom-left corner to the top-right it is a
 * handle on the diagonal, else straight up the middle.
 */
const gripLineCache = new Map<string, GripLine | null>();
export function gripLineFor(art: string | undefined): GripLine | null {
  if (!art) return null;
  if (gripLineCache.has(art)) return gripLineCache.get(art) ?? null;
  let out: GripLine | null = null;
  const own = HANDLE_LINES[art];
  if (own) out = { ...own };
  else if (art === 'shovel_iron' || art.startsWith('shovel_')) out = CORNER_HANDLE;
  else if (/^(sword|pickaxe|axe|hoe|shovel)_/.test(art) || art === 'wooden_sword' || art === 'golden_sword') out = CORNER_HANDLE;
  else if (ART[art] !== undefined) {
    try {
      const pix = paintedSprite(art);
      if (pix) out = paintedHandleLine(pix);
    } catch { out = null; }
  }
  gripLineCache.set(art, out);
  return out;
}

/** Read a sprite's handle off its painted pixels: on the diagonal from the bottom-left corner, or straight up the middle; null when it is neither. */
function paintedHandleLine(pix: ImageData): GripLine | null {
  const n = Math.max(4, Math.round(pix.width / 4));
  // painted pixels in a 4x4 grid of the sprite (row 0 is the top)
  const cell = (col: number, row: number): boolean => spriteCell(pix, n, (col + 0.5) / n, 1 - (row + 0.5) / n).painted;
  const corners = [[0, n - 1], [n - 1, 0]], diag = [[0, n - 1], [1, n - 2], [2, n - 3]];
  const cornerEnd = cell(0, n - 1) && cell(n - 1, 0);
  const diagRun = diag.filter((c) => cell(c[0], c[1])).length;
  void corners;
  if (cornerEnd && diagRun >= 2) return { x: 0.22, y: 0.2, dx: Math.SQRT1_2, dy: Math.SQRT1_2 };
  let tall = 0;
  for (let row = 0; row < n; row++) if (cell((n - 1) >> 1, row) || cell(n >> 1, row)) tall++;
  if (tall >= n - 1 && cell((n - 1) >> 1, n - 1)) return { x: 0.5, y: 0.1, dx: 0, dy: 1 };
  return null;
}

export const HELD_LAYOUT: Record<HoldClass, HeldLayout> = {
  // A sword is painted corner to corner; in the user's screenshots the blade stands steep in the
  // corner -- steeper than it is painted, and leaning outwards from the hilt in the fist -- with the
  // point high in the picture (reference images 20 and 24: x 78..100, y 45..100). See HELD_PICTURE.
  sword:   { size: 0.62, grip: { x: 0.2, y: 0.2 },  lean: 0,  steep: 18, yaw: 0, tilt: 0 },
  // Tools stand in the fist the same way, a little less steeply and leaning in: the handle rises
  // from the fist and the head is in the picture (reference image 22: the head x 88..100, y 35..55).
  tool:    { size: 0.62, grip: { x: 0.25, y: 0.2 }, lean: 0,  steep: 8,  yaw: 0, tilt: 0 },
  spear:   { size: 0.95, grip: { x: 0.2, y: 0.2 },  lean: 0,  steep: 30, yaw: 0, tilt: 0 },
  trident: { size: 0.66, grip: { x: 0.3, y: 0.1 }, lean: 0,  steep: 30, yaw: 0, tilt: 0 },
  // a torch stands upright out of the fist, its flame well inside the picture (x 4..16, y 75..100 in the user's screenshots)
  torch:   { size: 1.1,  grip: { x: 0.5, y: 0.06 }, lean: 0,  steep: 0,  yaw: 0, tilt: 0 },
  ladder:  { size: 0.8,  grip: { x: 0.5, y: 0.08 }, lean: 0,  steep: 0,  yaw: 0, tilt: 0 },
  bucket:  { size: 0.46, grip: { x: 0.5, y: 0.1 },  lean: 4,  steep: 0,  yaw: 0, tilt: 0 },
  lantern: { size: 0.42, grip: { x: 0.5, y: 0.1 },  lean: 2,  steep: 0,  yaw: 0, tilt: 0 },
  bow:     { size: 0.66, grip: { x: 0.3, y: 0.1 },  lean: 0,  steep: 0,  yaw: 0, tilt: 0 },
  shield:  { size: 0.5,  grip: { x: 0.5, y: 0.2 },  lean: -4, steep: 0,  yaw: 0, tilt: 0 },
  // flat things: a card held in the fist, turned in towards the middle of the view and tipped back a little
  flat:    { size: 0.36, grip: { x: 0.5, y: 0.12 }, lean: -8, steep: 0,  yaw: 0, tilt: 8 },
  // blocks are placed by blockPose; this entry is only the fallback if a block is posed like an item
  block:   { size: 0.42, grip: { x: 0.5, y: 0.2 },  lean: 0,  steep: 0,  yaw: 45, tilt: 0 },
};

/** The layout of a handled thing, whose sprite is painted on the diagonal along its line (gripFor / gripLineFor read the line off the sprite): carried that many degrees steeper (see heldSpritePose). */
function diagonalLayout(size: number, grip: { x: number; y: number }, steep: number): HeldLayout {
  return { size, grip, lean: 0, steep, yaw: 0, tilt: 0 };
}

/** Per-item overrides on the layout, for the few things Minecraft holds differently. */
export function heldLayoutFor(cls: HoldClass, info: HeldItemInfo | null, id: string | null): HeldLayout {
  const base = HELD_LAYOUT[cls] ?? HELD_LAYOUT.flat;
  // Things that are not simply a card in the fist:
  //
  //   the stick (and bamboo, sugar cane, the blaze and breeze rods, a bone) is painted corner to
  //     corner too; in the user's screenshots it stands steeply out of the fist, leaning outwards a
  //     little (reference image 24) -- so is the fishing rod, which is a stick with a line;
  //   what is a handle upright in its sprite -- a torch's stick, a door on end, the bow of a bow --
  //     stands up out of the fist (steep 0: it is carried as it is painted, or as `lean` says);
  //   small things (seeds, a nugget, a mushroom) are painted small in their cell and are drawn
  //     larger, so that they are as readable in the hand as an apple is (see spritePaint).
  if (id === 'stick' || id === 'bamboo' || id === 'sugar_cane') return diagonalLayout(0.66, { x: 0.25, y: 0.2 }, 24);
  if (id === 'blaze_rod' || id === 'breeze_rod' || id === 'bone') return diagonalLayout(0.62, { x: 0.25, y: 0.2 }, 20);
  if (id === 'arrow') return diagonalLayout(0.6, { x: 0.3, y: 0.2 }, 6);
  if (id === 'feather' || id === 'wheat') return diagonalLayout(0.5, { x: 0.3, y: 0.2 }, 8);
  if (id === 'fishing_rod') return diagonalLayout(0.9, { x: 0.25, y: 0.2 }, 22);
  if (id === 'crossbow') return { size: 0.56, grip: { x: 0.4, y: 0.15 }, lean: 0, steep: 0, yaw: 0, tilt: 0 };
  if (id === 'mace') return diagonalLayout(0.7, { x: 0.2, y: 0.2 }, 14);
  if (id === 'shears' || id === 'fire_striker') return { size: 0.46, grip: { x: 0.4, y: 0.1 }, lean: 0, steep: 0, yaw: 0, tilt: 0 };
  if (id === 'brush') return { size: 0.6, grip: { x: 0.4, y: 0.08 }, lean: 0, steep: 0, yaw: 0, tilt: 0 };
  if (id === 'spyglass') return diagonalLayout(0.62, { x: 0.25, y: 0.2 }, 20);
  if (id === 'oak_door' || (info?.blockId !== null && info?.blockId !== undefined && blockHoldShape(BLOCKS[info.blockId]) === 'sprite_upright')) {
    return { size: 1.15, grip: { x: 0.5, y: 0.06 }, lean: 0, steep: 0, yaw: 0, tilt: 0 };
  }
  // a torch is upright in either hand -- the user's left-hand screenshots have it so (reference images 22 and 24)
  if (cls === 'torch' || cls === 'ladder') return base;
  // food is held up, ready to be eaten
  if (info?.isFood) return { size: 0.38, grip: { x: 0.5, y: 0.12 }, lean: -6, steep: 0, yaw: 0, tilt: 8 };
  if (id === 'totem_of_undying') return { size: 0.5, grip: { x: 0.5, y: 0.1 }, lean: 0, steep: 0, yaw: 0, tilt: 0 };
  if (id === 'throwing_disk') return { size: 0.42, grip: { x: 0.5, y: 0.1 }, lean: 0, steep: 0, yaw: 0, tilt: 8 };
  // small things, painted small in their cell: drawn so that what is painted is about as large as an apple is
  if (cls === 'flat') {
    const paint = spritePaint(info?.art || undefined);
    if (paint) {
      const tall = Math.min(1, paint.tall), size = Math.max(base.size, Math.min(base.size * SMALL_ART_MAX, SMALL_ART_SIZE / tall));
      if (size > base.size) return { ...base, size };
    }
  }
  return base;
}

/** The painted height (share of the view's height) that a small flat item is drawn to, however little of its cell is painted -- an apple's, in effect. */
export const SMALL_ART_SIZE = 0.32;
/** The most a small flat item's cell is enlarged for being little painted. */
export const SMALL_ART_MAX = 1.8;

/** How a sprite is painted in its 0..1 cell: the box its painted pixels fill, and its size across and up as shares of the cell. */
export interface SpritePaint { x0: number; x1: number; y0: number; y1: number; wide: number; tall: number }
const spritePaintCache = new Map<string, SpritePaint | null>();
/** What a sprite is painted like (see SpritePaint); null when it cannot be read. Kept until invalidateHeldArt(). */
export function spritePaint(art: string | undefined): SpritePaint | null {
  const key = art ?? '';
  if (spritePaintCache.has(key)) return spritePaintCache.get(key)!;
  let out: SpritePaint | null = null;
  try {
    const pix = art !== undefined ? paintedSprite(art) : null;
    if (pix) {
      const n = Math.max(4, Math.round(pix.width / 4));
      let x0 = 1, x1 = 0, y0 = 1, y1 = 0, any = false;
      for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
        if (!spriteCell(pix, n, (col + 0.5) / n, 1 - (row + 0.5) / n).painted) continue;
        any = true;
        x0 = Math.min(x0, col / n); x1 = Math.max(x1, (col + 1) / n); y0 = Math.min(y0, (n - 1 - row) / n); y1 = Math.max(y1, (n - row) / n);
      }
      if (any) out = { x0, x1, y0, y1, wide: Math.max(1 / n, x1 - x0), tall: Math.max(1 / n, y1 - y0) };
    }
  } catch { out = null; }
  spritePaintCache.set(key, out);
  return out;
}


/** Half the thickness of a held sprite's model in its own units (the model is -ITEM_HALF_DEPTH..ITEM_HALF_DEPTH thick). */
export const ITEM_HALF_DEPTH = 0.0625;

/** Where in the 0..1 model cell a flat item is held when nothing better is known: low in the middle. */
const DEFAULT_GRIP = new THREE.Vector3(0.5, 0.15, 0);

/** How far past the grip point a handled sprite is carried along its own line before the fist (in sprite cells): the fist closes near the end of the handle, and the rest stands out of it. */
export const ITEM_HOLD = 0.22;
/** The share of a flat item's painted height that stands above the fist's centre. */
export const HOLD_FULL = 0.16;
/** The most (share of the view's height) that a flat item whose bottom edge is in the fist is lifted by to bring most of it above the fist's centre. */
export const HOLD_CARD = 0.5;
/** How much of the view's width (as a share of its height) is kept clear between a held item and the side of the view. */
export const ITEM_SIDE_ROOM = 0.015;
/** The painted length of a sprite (share of its cell, along its painted line) that a handled thing is drawn to, where the user's screenshots have the fist. */
export const HANDLED_LENGTH = 0.46;
/** How far below the fist's centre the end of a handle is allowed to hang (share of the view's height): the fist holds the end. */
export const ITEM_BUTT = 0.075;
/** How much of the view's height is kept clear above a held item. */
export const ITEM_TOP_ROOM = 0.01;
/** The least a held item is drawn (share of itself) to keep it inside a narrow window. */
export const ITEM_SIDE_LEAST = 0.3;

/**
 * How each kind of held thing stands in the picture -- the rules read off the user's 16:9 Minecraft
 * screenshots (reference images 20, 22, 23 and 24), in shares of the view's height:
 *
 *   sword     (a sword, a spear, a trident, a mace, a stick or a rod: anything long that is gripped
 *             by its handle)  the fist closes on the end of the handle and the thing stands out of
 *             it -- the way it is painted turned STEEP degrees further towards upright, and its top
 *             LEAN degrees to the right of straight up -- so a sword's blade rises steeply to the
 *             right (the screenshots: from about (78, 100) up to (100, 45)); it is as long as
 *             LENGTH makes it, unless that would carry it off the picture;
 *   tool      the same, less steep and leaning in instead of out: the handle rises from the fist and
 *             the head is in the picture above it (a pickaxe's head about x 88..100, y 35..55);
 *   card      (food, most flat items, a shield, a bow) its bottom edge in the fist, standing up out
 *             of it -- as tall as LENGTH makes it, unless that would carry it off the picture --
 *             turned in towards the middle of the view by YAW and tipped back TILT, as Minecraft's
 *             own held items are, so it reads as held and not as a sticker on the screen;
 *   upright   (a torch, a ladder, a door: their handle is painted straight up) standing straight up
 *             out of the fist, LENGTH of its painted height tall -- a torch in the left hand is
 *             upright in the user's screenshots, about x 4..16, y 75..100.
 *
 * In every case the painted face is turned about the thing's own upright by YAW degrees, so that it
 * shows in perspective. Each is set about the fist's resting place (HELD_FIST_XY) in a 16:9 view; a
 * thing held in another window keeps its size and its place in the corner (see heldSpritePose).
 */
export interface HeldPicture {
  /** sword, tool: the painted length of the thing along its own line, as a share of the view's height; card, upright: how tall its painted height is drawn, in view heights */
  length: number;
  /** turned from the way it is painted towards upright (degrees) */
  steep: number;
  /** its top leans this many degrees to the right of straight up in the picture (negative: to the left) */
  lean: number;
  /** turned about its own upright (degrees): more turns its painted face away from the eye */
  yaw: number;
  /** tipped back about its own cross axis (degrees): the top leans away from the eye */
  tilt: number;
}

export const HELD_PICTURE: Record<'sword' | 'tool' | 'card' | 'upright', HeldPicture> = {
  sword:   { length: 0.66, steep: 16, lean: 8,   yaw: 22, tilt: 0 },
  tool:    { length: 0.6,  steep: 10, lean: -6,  yaw: 22, tilt: 0 },
  card:    { length: 0.42, steep: 0,  lean: -10, yaw: 30, tilt: 8 },
  upright: { length: 0.5,  steep: 0,  lean: 0,   yaw: 18, tilt: 0 },
};

/** How far past the fist's centre a long handled thing's handle is carried before the hand (percent of the view's height): the fist closes on its end. */
export const HELD_PICTURE_HOLD = 3;
/** How far below the fist's centre a card's bottom edge lies (percent of the view's height): in the fist, not hanging out of it. */
export const HELD_PICTURE_SINK = 2.5;
/** The most of the view's height a card is lifted by so that it stands above the fist instead of behind it. */
export const HELD_PICTURE_LIFT = 0.5;

/** Which of HELD_PICTURE's kinds of picture a held sprite is drawn as, and with which numbers. */
export function heldPictureFor(cls: HoldClass, display: HeldDisplay): HeldPicture {
  const layout = display.layout ?? heldLayoutFor(cls, null, null);
  if (cls === 'torch' || cls === 'ladder') return HELD_PICTURE.upright;
  const swordLike = cls === 'sword' || cls === 'spear' || cls === 'trident' || display.item === 'mace';
  if (swordLike) return HELD_PICTURE.sword;
  if (cls === 'tool') return HELD_PICTURE.tool;
  if (cls === 'flat' && layout.steep > 0) return HELD_PICTURE.sword;
  if (cls === 'bucket' || cls === 'lantern') return { ...HELD_PICTURE.upright, lean: layout.lean, length: HELD_PICTURE.card.length * 0.95 };
  // a card: its bottom edge in the fist, turned in towards the middle of the view; the layout gives its size and its lean (a small thing drawn larger, a shield leaning in)
  return { ...HELD_PICTURE.card, lean: layout.lean, length: Math.max(HELD_PICTURE.card.length, Math.min(HELD_PICTURE.card.length * 1.5, layout.size * 0.9)) };
}

/**
 * Where a held sprite is drawn in the 16:9 picture the numbers are written in, in view heights:
 * where its grip point is drawn (from the fist's centre: `u` out towards the hand's own edge, `v`
 * up), how large its cell is, and how far it is turned in the picture (clockwise, radians).
 */
export interface SpritePlan {
  /** view heights per unit of the sprite's own cell (the cell is 0..1 both ways) */
  s: number;
  /** clockwise turn in the picture, radians (0: the sprite's own up is the picture's up) */
  turn: number;
  /** where the grip point is drawn, in view heights from the fist's centre */
  at: { u: number; v: number };
  /** how tall the fist that holds it stands against where it rests (1: at rest; more when the hand has come up, e.g. in a swing) */
  ky: number;
}

/**
 * The plan for a held sprite (see SpritePlan), by the rules for its kind of thing (HELD_PICTURE).
 * `handled` says a handle's line runs through the grip point (lx, ly: its direction in the sprite's
 * own cell); gx, gy is the grip point in that cell; `paint` is the box its painted pixels fill;
 * `ky` is how the fist it is in stands against where it rests, and fistUN / fistVN are where that
 * fist is, in view heights across and up from the middle of the view (u out towards the hand's own
 * edge). Nothing is drawn larger than its kind's LENGTH, and nothing is drawn so large that it
 * would leave the picture above the fist or at the hand's own edge: it is made as large as fits.
 */
export function spritePlan(cls: HoldClass, picture: HeldPicture, handled: boolean, lx: number, ly: number, gx: number, gy: number, paint: SpritePaint | null, ky: number, fistUN: number, fistVN: number, aspect = FIST_ASPECT): SpritePlan {
  const fistU = fistUN / aspect;
  const room = Math.max(0.04, 1 - ITEM_SIDE_ROOM - fistU);
  // the corners of the painted box about the grip point, in the sprite's own cell
  const px0 = (paint ? paint.x0 : 0) - gx, px1 = (paint ? paint.x1 : 1) - gx, py0 = (paint ? paint.y0 : 0) - gy, py1 = (paint ? paint.y1 : 1) - gy;
  const cells = [[px0, py0], [px1, py0], [px0, py1], [px1, py1]];
  let s = 0, turn = 0, du = 0, dv = 0;
  // where the painted box lies about the grip point, drawn `s` tall and turned by `turn`
  const measure = (): { minX: number; maxX: number; minY: number; maxY: number } => {
    const cs = Math.cos(turn), sn = Math.sin(turn);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of cells) { const x = (c[0] * cs + c[1] * sn) * s, y = (-c[0] * sn + c[1] * cs) * s; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    return { minX, maxX, minY, maxY };
  };
  // the largest share of `want` at which the painted box, placed about the grip point as it is, stays inside the picture: its outer side no further out than the hand's own edge, its top not above the top of the view, its foot (when it hangs below the fist) not below the bottom edge
  const fit = (want: number, u0: number, v0: number): number => {
    let k = 1;
    for (let pass = 0; pass < 3 && k < 1; pass++) {
      const m = measure();
      if (m.maxX > 1e-6) k = Math.min(k, Math.max(0.1, (room - u0) / m.maxX));
      if (m.maxY > 1e-6) k = Math.min(k, Math.max(0.1, (1 - ITEM_TOP_ROOM - fistVN - v0) / m.maxY));
      if (m.minY < -1e-6) k = Math.min(k, Math.max(0.1, (-1.02 - fistVN - v0) / m.minY));
      s = want * k;
    }
    return s;
  };
  if (handled && cls !== 'torch' && cls !== 'ladder') {
    // ---- long and gripped by its handle: it stands out of the fist along its own line, turned
    // `steep` degrees towards upright and then its top `lean` degrees to the right, as long as its
    // kind of thing is (measured along its painted line), unless that would take it off the picture
    const painted = paint ? Math.max(0.1, paint.wide * Math.abs(lx) + paint.tall * Math.abs(ly)) : Math.max(0.2, Math.abs(lx) + Math.abs(ly));
    const phi0 = Math.atan2(ly, lx);
    turn = phi0 - (Math.PI / 2 - picture.lean * D);
    s = picture.length * ky / painted;
    // the handle is carried a little way past the fist's centre along the line it is held on
    du = Math.sin(turn) * HELD_PICTURE_HOLD / 100;
    dv = Math.cos(turn) * HELD_PICTURE_HOLD / 100;
    fit(s, du, dv);
  } else {
    // ---- a card, or a thing whose handle is painted straight up (a torch, a ladder): turned by its
    // lean, as tall as its kind of thing is, lifted so that it stands out of the fist -- a card's
    // bottom edge lies in the fist's centre and it is lifted only as much as brings HOLD_FULL of it
    // above that point (at most HELD_PICTURE_LIFT of the view's height); an upright thing is set
    // so that its foot is just under the fist's centre
    turn = -picture.lean * D;
    const tall = paint ? Math.max(0.1, paint.tall) : 1;
    s = picture.length * ky / tall;
    let m = measure();
    const height = Math.max(1e-6, m.maxY - m.minY);
    if (cls === 'torch' || cls === 'ladder') dv = Math.min(HELD_PICTURE_LIFT * ky, Math.max(0, -m.minY - (HELD_PICTURE_SINK / 100) * ky));
    else dv = Math.min(HELD_PICTURE_LIFT * ky, Math.max(-(HELD_PICTURE_SINK / 100) * ky, -m.minY + HOLD_FULL * height));
    // never so low that it hangs wholly under the hand, never so high that its top is out of the view
    dv = Math.max(dv, Math.min(0, -0.03 * ky - m.minY));
    const top = fistVN + m.maxY + dv;
    if (top > 1 - ITEM_TOP_ROOM) dv -= top - (1 - ITEM_TOP_ROOM);
    m = measure();
    fit(s, du, dv);
  }
  return { s, turn, at: { u: du, v: dv }, ky };
}

/**
 * How a held sprite stands in the fist that holds it (see heldSpritePose): the sprite's model (its
 * cell: x and y 0..1, its painted face at depth 0 and ITEM_HALF_DEPTH of thickness either side) set
 * in the hand camera's own space, on the right hand's side (x out towards the right-hand edge).
 * `corner` is the swing, the equip drop and the bob, in front of it; `used` is a thing in use (a
 * drawn bow, a raised shield, a spyglass), which leaves the corner for the view itself; `mir` is -1
 * for the left hand, whose picture is the same reflected across the middle of the view.
 */
export interface HeldSpritePose {
  rest: THREE.Matrix4;
  corner: THREE.Matrix4;
  used: THREE.Matrix4 | null;
  mir: number;
}

/**
 * How a held sprite is held: laid flat in the picture, the way Minecraft's own held items are, with
 * its handle's end -- or its bottom edge -- in the fist that holds it. Read off the user's own
 * Minecraft screenshots (reference images 20, 22, 23 and 24), each kind of thing is held its own way:
 *
 *   swords and tools (everything whose sprite has a handle, see gripLineFor): the handle's end is in
 *     the fist and the item is carried along the line its handle is painted on -- a sword steeply,
 *     its blade up and a little out towards the edge; a tool a little less steeply, its head in the
 *     picture. The fist closes a little way up the handle and the rest of the handle stands out of it;
 *   a torch, a door, a ladder (their handles are painted straight up): upright out of the fist;
 *   everything else (food, a bucket, a bow): a card whose bottom edge is in the fist and which
 *     stands up out of it, turned in towards the middle of the view.
 *
 * The fist is where the hand is this frame, on the screen, and the item's own matrix puts its grip
 * point there -- so whatever the arm does (a swing that turns or pushes it, a jab, the walk's bob)
 * the arm carries the item with it, and the arm's cuff is drawn over the end of the handle. Whatever
 * the shape of the window, the item is as large next to the fist as in the user's 16:9 screenshots;
 * a thing that would run off the side of a narrow window is drawn smaller, by as much as keeps it
 * inside the picture (a torch still stands upright at the edge of a portrait window, in the hand).
 */
export function heldSpritePose(cls: HoldClass, display: HeldDisplay, fist: THREE.Vector3 | null, g: THREE.Vector3 | null, aspect: number, artKey: string | undefined): HeldSpritePose {
  const side = display.side < 0 ? -1 : 1;
  const corner = m4(), used = m4();
  const depth0 = fist && fist.z < -0.05 ? Math.max(0.05, -fist.z) : HELD_FIST_DEPTH;
  const a2 = Number.isFinite(aspect) && Math.abs(aspect) > 0.05 ? Math.abs(aspect) : FIST_ASPECT;
  const f = fist && fist.z < -0.05 ? fist : fistForAspect(1, aspect);
  const squeeze = squeezeFor(aspect);
  // ---- a thing in use leaves the corner for the view itself (vanilla's transformFirstPersonItem and
  // the item's own display transform): a drawn bow, a raised shield, a spyglass at the eye
  const raise = Math.min(1, Math.max(0, display.raise));
  const spy = Math.min(1, Math.max(0, display.spy));
  if (spy > 0 || display.use === 'bow' && raise > 0 || display.block > 0) {
    if (spy > 0) {
      // looking through a spyglass: the hand comes up to the eye (the view itself zooms around it)
      used.multiply(m4().makeTranslation(0.56 - 0.4 * spy, -0.52 + 0.4 * spy, -0.71999997 + 0.4 * spy));
      used.multiply(m4().makeRotationAxis(AX, -30 * spy * D));
      used.multiply(m4().makeRotationAxis(AY, 30 * spy * D));
    } else if (display.use === 'bow' && raise > 0) {
      // drawn bow: steadied in front of the view, string side towards the centre
      const p = raise;
      used.multiply(m4().makeTranslation(0.56 - 0.36 * p, -0.52 + 0.18344387 * p, -0.71999997 + 0.15731531 * p));
      used.multiply(m4().makeRotationAxis(AX, -13.935 * p * D));
      used.multiply(m4().makeRotationAxis(AY, (45 + 35.3 * p) * D));
      used.multiply(m4().makeRotationAxis(AZ, -9.785 * p * D));
    } else {
      // shield raised: upright in front of the view
      const b = Math.min(1, display.block);
      used.multiply(m4().makeTranslation(0.56 * (1 - b) + 0.42 * b, -0.52 * (1 - b) + -0.3 * b, -0.71999997 * (1 - b) + -0.72 * b));
      used.multiply(m4().makeRotationAxis(AY, (45 - 12 * b) * D));
      used.multiply(m4().makeRotationAxis(AX, -4 * b * D));
    }
    used.multiply(m4().makeScale(0.4, 0.4, 0.4));
    applyDisplay(used, display);
    // (where in its own cell the fist holds it, onto the corner point -- the same for a bow drawn as for a bow held)
    const g0 = g ?? display.grip ?? DEFAULT_GRIP;
    used.multiply(m4().makeTranslation(-(g0.x - 0.5) * display.s, -(g0.y - 0.5) * display.s, 0));
    // the equip drop and the bob: as far from where the fist is at rest as the fist drawn this frame is
    const fist0 = fistForAspect(1, aspect);
    used.premultiply(m4().makeTranslation(f.x - fist0.x, f.y - fist0.y, f.z - fist0.z));
    return { rest: new THREE.Matrix4(), corner, used, mir: side };
  }

  // ---- the fist on the screen as it is drawn this frame (-1..1, y up; x towards the hand's own edge),
  // against where it is at rest in the user's 16:9 screenshots: the item is as large next to the fist
  // here as it is there
  // All three of these are "where the fist is on the screen", written in the screen's own units
  // (-1..1 with y UP, so a fist low in the corner is NEGATIVE), and all three have to agree.
  //
  // They did not. `fistSy` negated a y that was already negative, `overY` carried an extra
  // HAND_HALF_T, and FIST_Y was written with the x formula (2*p/100 - 1) instead of the y one
  // (1 - 2*p/100) -- the same mix-up that heldFistOf above gets right. So the code believed the
  // fist rested near the TOP of the view instead of near the bottom, and spritePlan's rule "never
  // let the item's top above the top of the picture" then shoved every held item downwards, by
  // most of a screen height, clean off the bottom edge. A held block is posed by blockPose and
  // was never affected; every held sprite -- a sword, a pickaxe, a torch, an apple -- was.
  const fistSy = f.y / (depth0 * HAND_HALF_T);
  const overY = 1 - 2 * HELD_FIST_XY.y / 100;
  const ky = Math.abs(overY) > 1e-6 ? Math.max(0.6, Math.min(1.6, fistSy / overY)) : 1;
  // the picture is the 16:9 one: where the fist rests in it, and where it is in it this frame
  const fist0 = heldFistOf(1, FIST_ASPECT, new THREE.Vector3());
  const cx = fist0.x, cy = fist0.y, cz = fist0.z;
  const unit = 2 * Math.max(0.05, -cz) * HAND_HALF_T; // one view height across, where the fist rests
  const FIST_Y = 1 - 2 * HELD_FIST_XY.y / 100, cyN = FIST_Y * ky;
  const fist0Sx = Math.abs(cx) / (Math.max(0.05, -cz) * HAND_HALF_T);
  const fU = f.x / squeeze, fV = f.y;

  const layout = display.layout ?? heldLayoutFor(cls, null, null);
  const art = display.artKey ?? undefined;
  // (the grip point handed in is in the sprite's own cell, its x across and its y up: a point made
  // as (x, y, 0) has no z that is the sprite's)
  const grip = g && Number.isFinite(g.x) && Number.isFinite(g.y) ? g : display.grip && Number.isFinite(display.grip.x) && Number.isFinite(display.grip.y) ? display.grip : layout.grip;
  const paint = spritePaint(art);
  const line = art !== undefined ? gripLineFor(art) : null;
  const handled = !!line && (line.dx > 0.3 && line.dy > 0.3 || line.dy > 0.95);
  // the sprite's line in its own cell (from the grip towards its tip): as it is painted for a
  // handled sprite, straight up for a card
  const lx = handled ? line!.dx : 0, ly = handled ? line!.dy : 1;
  const gx = grip.x, gy = grip.y;
  // The box the painted pixels fill, measured in the line's own frame: `a` along the line from the
  // grip (towards the tip), `b` across it. (The corner points of the painted box are enough for the
  // things this is used for: a handled sprite's handle begins near the low-left corner of what is
  // painted, whichever way its line runs.)

  // ---- how the sprite is carried, in the 16:9 picture (u out towards the hand's own edge, v up, in
  // view heights from the fist's centre): by the rules for its kind of thing (HELD_PICTURE, see spritePlan)
  const picture = heldPictureFor(cls, display);
  const plan = spritePlan(cls, picture, handled, lx, ly, gx, gy, paint, ky, fist0Sx, cyN, FIST_ASPECT);
  const s = plan.s, cs = Math.cos(plan.turn), sn = Math.sin(plan.turn);
  const px = plan.at.u, py = plan.at.v;
  // ---- the model's own matrix: (model x, model y, model z) -> camera units, the grip point in the
  // fist where it rests
  const axX = cs * s * unit, axY = sn * s * unit, ayX = -sn * s * unit, ayY = cs * s * unit;
  const rest = m4().set(axX, ayX, 0, 0, axY, ayY, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  // turned about its own upright (the y axis of the picture), so the flat of it shows in perspective,
  // and tipped back about its own cross axis, when its kind of thing is (HeldLayout.yaw / .tilt, degrees)
  rest.premultiply(m4().makeRotationY(-layout.yaw * D));
  if (layout.tilt) rest.premultiply(m4().makeRotationX(layout.tilt * D));
  // the grip point carried along (handled) or lifted (card), from the fist's centre, and the grip itself on the origin
  rest.premultiply(m4().makeTranslation(px * unit, py * unit, 0));
  rest.multiply(m4().makeTranslation(-gx, -gy, 0));
  rest.premultiply(m4().makeTranslation(cx, cy, cz));
  // ---- the swing. The arm that holds the item swings as a punch's arm does (armPose with its
  // punch: the fist is thrown forward and in, the wrist turned), and the item goes with that fist:
  // its grip point is kept on the point of the fist the arm was moved by (fistOf), and the whole
  // item is turned about that point by as much as the arm's own fist is turned
  const arm = tmpArmPose, armRest = tmpArmRest;
  armPose({ ...REST_ARM, swing: display.swing, mine: display.mine, kick: display.kick, side: 1, aspect }, arm, true);
  // The same arm with nothing swinging, so that the item can be turned by how much the fist has
  // TURNED rather than by the attitude the arm happens to be drawn in. An arm pose is absolute --
  // its own resting attitude already carries a 120/200/-135 degree turn (see armOrientation) --
  // so taking its rotation whole, as this did, rotated every held item by the arm's resting pose
  // and threw it clean off the screen: a sword or a pickaxe was drawn at twice the width of the
  // window away, while a held block, which blockPose places instead, looked right. The two poses
  // are differenced instead, so at rest the turn is exactly nothing and the item stays put.
  armPose({ ...REST_ARM, swing: 1, mine: 0, kick: 0, side: 1, aspect }, armRest, true);
  const fistNow = fistOf(arm, false, tmpFistNow);
  const gripAt = m4().makeTranslation(fistNow.x, fistNow.y, fistNow.z);
  // (only the turn of the wrist is taken, and its scale is normalised away, so the sprite keeps its own size)
  const armTurn = tmpTurnA.extractRotation(arm).multiply(tmpTurnB.extractRotation(armRest).invert());
  corner.multiply(gripAt).multiply(armTurn).multiply(gripAt.clone().invert());
  // the fist this frame, and the view's bob, look lag and landing dip (in the 16:9 picture)
  corner.premultiply(m4().makeTranslation(fU - cx, fV - cy, f.z - cz));
  if (display.motion) corner.premultiply(m4().makeTranslation(display.motion.x, display.motion.y, display.motion.z));
  // ... and the picture squeezed across into this window, about the eye
  corner.premultiply(squeezedAt(m4(), fist0, squeeze));
  return { rest, corner, used: null, mir: side };
}
const tmpArmPose = new THREE.Matrix4(), tmpArmRest = new THREE.Matrix4();
const tmpTurnA = new THREE.Matrix4(), tmpTurnB = new THREE.Matrix4();
const tmpFistNow = new THREE.Vector3(), tmpOne = new THREE.Vector3();

/** The matrix a held sprite's model is drawn with this frame, in the hand camera's own space (see heldSpritePose): `a` is what the hand is doing. */
/** A grip point's depth: 0 unless it has one. (A point of a sprite's cell is made as (x, y) and has none.) */
function gripDepth(g: { x: number; y: number }): number {
  const z: unknown = (g as { z?: unknown }).z;
  return typeof z === 'number' && Number.isFinite(z) ? z : 0;
}

export function heldSpriteMatrix(a: HeldPoseInput, display: HeldDisplay, fist: THREE.Vector3 | null | undefined, g: THREE.Vector3 | null | undefined, aspect: number | undefined, artKey: string | null | undefined, out = m4()): THREE.Matrix4 {
  const asp = aspect && Number.isFinite(aspect) && Math.abs(aspect) > 0.05 ? Math.abs(aspect) : a.aspect && Math.abs(a.aspect) > 0.05 ? Math.abs(a.aspect) : FIST_ASPECT;
  const side = a.side < 0 ? -1 : 1;
  const cls = a.cls ?? display.cls;
  // (the hand's own side: the left hand's swing turns the other way, see mirroredInput)
  const own = display.side < 0 ? -1 : 1;
  const raise = Math.min(1, Math.max(0, a.raise ?? display.raise ?? 0));
  const spy = Math.min(1, Math.max(0, a.spy ?? display.spy ?? 0));
  const block = Math.min(1, Math.max(0, a.block ?? display.block ?? 0));
  const bow = (a.useKind ?? display.use ?? '') === 'bow' && raise > 0;
  const used = spy > 0 || bow || block > 0;
  const id = a.id !== undefined ? a.id : display.item ?? null;
  const art = artKey ?? a.artKey ?? display.artKey ?? (id !== null && !a.variant ? heldArtOf(id) : undefined);
  const arm = heldArmInput({ ...a, side: 1, aspect: asp });
  // where the fist rests in the 16:9 picture, and the fist the arm holds it in this frame (heldArmFist), on the right hand's side as drawn
  const fist0 = heldFistOf(1, FIST_ASPECT, new THREE.Vector3());
  const fistR = a.fistR ?? a.fist ?? fistForAspect(side, asp, new THREE.Vector3());
  const fist1 = side < 0 ? new THREE.Vector3(-fistR.x, fistR.y, fistR.z) : fistR;
  const layout = display.layout ?? heldLayoutFor(cls, null, null);
  // (the grip point handed in is in the sprite's own cell, its x across and its y up: a point made
  // as (x, y, 0) has no z that is the sprite's)
  const grip = g && Number.isFinite(g.x) && Number.isFinite(g.y) ? g : display.grip && Number.isFinite(display.grip.x) && Number.isFinite(display.grip.y) ? display.grip : layout.grip;
  const lay: HeldDisplay = {
    ...display, layout, artKey: art, side, raise, spy, block, use: bow ? 'bow' : '', cls,
    grip: new THREE.Vector3(grip.x, grip.y, gripDepth(grip)),
    motion: display.motion ?? new THREE.Vector3(0, 0, 0),
    swing: a.swing ?? display.swing ?? 1, mine: a.mine ?? display.mine ?? 0, kick: a.kick ?? display.kick ?? 0,
  };
  const pose = heldSpritePose(cls, lay, fist1, lay.grip!, asp, art);
  const mv = out.identity();
  if (pose.used) {
    // ---- in use: vanilla's own chains, the item drawn about its grip point, with the hand's own
    // bob, look lag, landing dip and equip drop in front of them
    mv.copy(pose.used);
    const motion = motionPoint(arm, new THREE.Vector3()).add(lay.motion);
    mv.premultiply(m4().makeTranslation(motion.x, motion.y, motion.z));
    if (side < 0) mirrorX(mv, -1);
    return mv;
  }
  // ---- at rest, and swung: laid out in the picture in its fist (pose.rest, pose.corner), then put
  // into the picture the way the little arm that holds it is (placeInPicture): the two move as one
  mv.copy(pose.rest);
  mv.premultiply(pose.corner);
  placeInPicture(mv, { ...arm, side, aspect: asp, swing: lay.swing, mine: lay.mine, kick: lay.kick }, lay.swingTurn, lay.swingRoll, fist0);
  return mv;
}

/**
 * The fist a held sprite item sits in, for the arm's input `a`, in camera units (on the hand's own
 * side): the fist of the arm that holds something -- see heldArmPose and heldArmFist -- so the item
 * is in the same place whether or not the arm is drawn ("Show Arm" off) and swings, bobs and drops
 * with the hand. This is what itemPose() builds a held item around when the caller does not hand it
 * the fist it drew the arm with.
 */
export function heldFist(a: ArmPoseInput, out = new THREE.Vector3()): THREE.Vector3 {
  return heldArmFist(a, out);
}
const tmpV = new THREE.Vector3();

/** The model's FIRST_PERSON display transform, applied about the model's centre. */
export function applyDisplay(mv: THREE.Matrix4, d: HeldDisplay): void {
  mv.multiply(m4().makeTranslation(d.t.x, d.t.y, d.t.z));
  mv.multiply(m4().makeRotationAxis(AY, d.r.y * D));
  mv.multiply(m4().makeRotationAxis(AX, d.r.x * D));
  mv.multiply(m4().makeRotationAxis(AZ, d.r.z * D));
  mv.multiply(m4().makeScale(d.s, d.s, d.s));
  mv.multiply(m4().makeTranslation(-0.5, -0.5, -0.5));
}

/**
 * Minecraft's transformFirstPersonItem for whatever is held, plus the model's display transform.
 * `mv` poses a model that spans x 0..1, y 0..1 with its middle at (0.5, 0.5, 0) (the extruded
 * sprite of a flat item, centred in z).
 *
 * Unlike vanilla the pose is first built for the right hand and only then mirrored for the left,
 * so the off hand holds things in the same posture, upright, in the bottom-left corner.
 */
export function itemPose(a: HeldPoseInput, display: HeldDisplay, out = m4()): THREE.Matrix4 {
  // a held sprite -- everything but a block, and food on its way to the mouth -- is posed as the
  // game poses it (heldSpriteMatrix): in the fist, laid out in the picture. The fist is the one the
  // caller's arm holds it in this frame (HeldPoseInput.fist), or where a fist rests when there is none.
  if (a.useKind === 'eat' && (a.raise ?? 0) > 0) return itemUsePose(a, display, out);
  const side = a.side < 0 ? -1 : 1;
  const asp = a.aspect ?? FIST_ASPECT;
  // (the fist handed in is in the picture as drawn, on the hand's own side; where a fist rests in the 16:9 picture otherwise)
  const rest169 = heldFistOf(1, FIST_ASPECT, new THREE.Vector3());
  const fist = a.fist ?? (side < 0 ? new THREE.Vector3(-rest169.x * squeezeFor(asp), rest169.y, rest169.z) : new THREE.Vector3(rest169.x * squeezeFor(asp), rest169.y, rest169.z));
  const fistR = a.fistR ?? (a.fist && side < 0 ? new THREE.Vector3(-a.fist.x, a.fist.y, a.fist.z) : a.fist) ?? fist;
  return heldSpriteMatrix({ ...a, fist, fistR }, display, fist, display.grip, asp, a.artKey ?? display.artKey, out);
}

/**
 * Vanilla's own chains for an item in use that leaves the corner of the view for the view itself:
 * food eaten, a bow drawn, a shield raised, a spyglass at the eye -- transformFirstPersonItem, the
 * item's own display transform, and the item grown about its grip point so the fist closes on the
 * same spot whatever its size and the far end comes up and in. Camera space; the left hand is the
 * same pose reflected across the middle of the view.
 */
export function itemUsePose(a: HeldPoseInput, display: HeldDisplay, out = m4()): THREE.Matrix4 {
  if (a.side < 0 && (a.style || a.blockSwing || a.mouthGrip || a.fist)) return itemUsePose(mirroredInput(a), display, out);
  const mv = out.identity();
  // bob, look lag, landing dip and the swimming roll go in last, as straight moves of the whole pose:
  // the corner of the view the item stands in is fixed in camera units, as the arm's fist is
  const sw = m4();
  if ((a.swim ?? 0) > 0) {
    const s = Math.min(1, a.swim!);
    sw.multiply(m4().makeTranslation(0, -0.16 * s, 0));
    sw.multiply(m4().makeRotationAxis(AZ, 0.72 * s * a.side));
    sw.multiply(m4().makeRotationAxis(AX, -0.28 * s));
  }
  const raise = Math.min(1, Math.max(0, a.raise ?? 0));
  const side = a.side < 0 ? -1 : 1;
  const st = side < 0 ? mirroredInput(a) : a;

  if (st.useKind === 'eat' && raise > 0) {
    eatPose(mv, st, display, raise);
    mirrorX(mv, side);
    return mv;
  }

  // ---- transformFirstPersonItem: where in the corner the hand is
  const corner = m4();
  // how much larger than vanilla the item is drawn (see HELD_GROW): out from the eye about the corner
  const big = display.grow ?? HELD_GROW;
  const spy = Math.min(1, Math.max(0, st.spy ?? 0));
  if (spy > 0) {
    // looking through a spyglass: the hand comes up to the eye (the view itself zooms around it)
    corner.multiply(m4().makeTranslation(0.56 - 0.4 * spy, -0.52 + 0.4 * spy, -0.71999997 + 0.4 * spy));
    corner.multiply(m4().makeRotationAxis(AX, -30 * spy * D));
    corner.multiply(m4().makeRotationAxis(AY, 30 * spy * D));
  } else if (st.useKind === 'bow' && raise > 0) {
    // drawn bow: steadied in front of the view, string side towards the centre
    const p = raise;
    corner.multiply(m4().makeTranslation(0.56 - 0.36 * p, -0.52 + 0.18344387 * p, -0.71999997 + 0.15731531 * p));
    corner.multiply(m4().makeRotationAxis(AX, -13.935 * p * D));
    corner.multiply(m4().makeRotationAxis(AY, (45 + 35.3 * p) * D));
    corner.multiply(m4().makeRotationAxis(AZ, -9.785 * p * D));
  } else if ((st.block ?? 0) > 0) {
    // shield raised: upright in front of the view
    const b = Math.min(1, st.block!);
    corner.multiply(m4().makeTranslation(0.56 * (1 - b) + 0.42 * b, -0.52 * (1 - b) + -0.3 * b, -0.71999997 * (1 - b) + -0.72 * b));
    corner.multiply(m4().makeRotationAxis(AY, (45 - 12 * b) * D));
    corner.multiply(m4().makeRotationAxis(AX, -4 * b * D));
  } else corner.multiply(m4().makeTranslation(CORNER.x, CORNER.y, CORNER.z));
  mv.multiply(corner);
  mv.multiply(m4().makeScale(0.4, 0.4, 0.4));
  if (st.useKind === 'bow' && raise > 0) {
    // the stave bends back as the string is drawn
    mv.multiply(m4().makeTranslation(0, 0.1 * raise, -0.08 * raise));
    mv.multiply(m4().makeScale(1, 1 + 0.06 * raise, 1 + 0.2 * raise));
  }
  applyDisplay(mv, display);
  const g = display.grip ?? DEFAULT_GRIP;
  const p = new THREE.Vector3(g.x, g.y, typeof (g as { z?: number }).z === 'number' && Number.isFinite((g as { z: number }).z) ? (g as { z: number }).z : 0).applyMatrix4(mv);
  mv.premultiply(m4().makeTranslation(p.x, p.y, p.z)).premultiply(m4().makeScale(big, big, big)).premultiply(m4().makeTranslation(-p.x, -p.y, -p.z));
  settleItem(mv, a, sw, side);
  return mv;
}

/**
 * The last steps of an item's pose: the swimming roll, the off hand's mirror (the same pose,
 * reflected across the middle of the view) and the bob, look lag and landing dip as straight moves
 * (the swimming roll is the caller's, built in camera units).
 */
function settleItem(mv: THREE.Matrix4, a: HeldPoseInput, sw: THREE.Matrix4, side: number): void {
  mv.premultiply(sw);
  mirrorX(mv, side);
  motionPoint(a, tmpV);
  if (side < 0) tmpV.x = -tmpV.x;
  mv.premultiply(m4().makeTranslation(tmpV.x, tmpV.y, tmpV.z));
}

/** The input as the right hand would give it (swing styles are signed for the right hand). */
function mirroredInput(a: HeldPoseInput): HeldPoseInput {
  const f = a.style;
  const b = a.blockSwing;
  return {
    ...a, side: 1,
    style: f ? { ...f, ry: -f.ry, rz: -f.rz, rx: f.rx, px: -f.px, py: f.py, pz: f.pz } : f,
    blockSwing: b ? { ...b, ry: -b.ry, rz: -b.rz, rx: b.rx, px: -b.px, py: b.py, pz: b.pz } : b,
    mouthGrip: a.mouthGrip ? new THREE.Vector3(-a.mouthGrip.x, a.mouthGrip.y, a.mouthGrip.z) : a.mouthGrip,
    // (the fist comes on the hand's own side, see HeldPoseInput.fist: only its x turns, which the mirror afterwards turns back)
    fist: a.fist ? new THREE.Vector3(-a.fist.x, a.fist.y, a.fist.z) : a.fist,
    fistR: a.fistR,
  };
}


/**
 * Eating and drinking. In Minecraft's own chain the item leaves the swing chain, jumps to the
 * corner and is carried from there to the mouth; here the corner travels to the mouth, the food is
 * turned upright and tipped towards the eye, with two chews, and keeps its display transform, so
 * it travels with the fist that holds it. `a` is already in the right hand's frame; the caller
 * mirrors for the left.
 */
function eatPose(mv: THREE.Matrix4, a: HeldPoseInput, display: HeldDisplay, raise: number): void {
  const p = raise;
  const ticks = (1 - p) * 32 + 1;
  const chew = Math.abs(Math.cos(ticks / 4 * Math.PI)) * 0.1;
  const lift = 1 - Math.pow(p, 27);
  // the swing chain as it was when eating began (finished, if the caller did not say)
  const sw = swingTerms(a.mouthSwing ?? 1);
  const rest = new THREE.Vector3(-0.4 * sw.thrust, 0.2 * sw.lift, -0.2 * sw.push).add(CORNER);
  const mouth = new THREE.Vector3(0.3, -0.3 + chew, -0.74);
  const t = Math.min(1, Math.max(0, lift));
  const travel = new THREE.Vector3(rest.x + (mouth.x - rest.x) * t, rest.y + (mouth.y - rest.y) * t, rest.z + (mouth.z - rest.z) * t);
  mv.multiply(m4().makeTranslation(travel.x, travel.y, travel.z));
  // turned towards the face and stood up as it rises, then chewed
  mv.multiply(m4().makeRotationAxis(AY, (45 + 50 * t) * D));
  mv.multiply(m4().makeRotationAxis(AZ, -22 * t * D));
  mv.multiply(m4().makeRotationAxis(AX, 14 * t * D));
  // the grip point of the item sits at the travelled point
  const g = display.grip ?? DEFAULT_GRIP;
  mv.multiply(m4().makeScale(0.4, 0.4, 0.4));
  mv.multiply(m4().makeTranslation(-(g.x - 0.5) * display.s, -(g.y - 0.5) * display.s, 0));
  applyDisplay(mv, display);
}

// ------------------------------------------------------------------------------ classification

export interface HeldItemInfo {
  id: string;
  /** the block this item places, when it places one */
  blockId: number | null;
  /** icon art name for flat items ('' for blocks) */
  art: string;
  toolKind: string | null;
  type: string;
  isFood: boolean;
}

/** Narrow, standing light sources (torches): gripped like a stick rather than cradled like a cube. */
export function isTorchBlock(blockId: number): boolean {
  const b = BLOCKS[blockId];
  if (!b || !b.box) return false;
  const w = b.box[3] - b.box[0], d = b.box[5] - b.box[2], h = b.box[4] - b.box[1];
  return w < 0.25 && d < 0.25 && h > 0.4;
}

/** True for blocks that are drawn as a flat sprite in the hand: plants, torches, ladders, doors, rails. */
export function isFlatBlock(b: BlockDef): boolean {
  if (b.shape === 'cross' || b.shape === 'liquid' || b.shape === 'none') return true;
  if (isTorchBlock(b.id) || b.name === 'ladder') return true;
  if (b.shape !== 'box' || !b.box) return false;
  const sx = b.box[3] - b.box[0], sz = b.box[5] - b.box[2];
  // thinner than half a block across x or z: torches, ladders, doors, rails, pressure plates
  return sx < 0.5 || sz < 0.5;
}

/** What kind of thing a held stack is, for posing. `isBlock` says the viewmodel drew it as a block. */
export function holdClassOf(info: HeldItemInfo, isBlock: boolean): HoldClass {
  if (isBlock && info.blockId !== null) {
    const b = BLOCKS[info.blockId];
    if (isTorchBlock(info.blockId)) return 'torch';
    if (b?.name === 'lantern') return 'lantern';
    if (b?.name === 'ladder') return 'ladder';
    return 'block';
  }
  if (info.type === 'shield' || info.art === 'shield' || info.id === 'shield') return 'shield';
  if (info.type === 'bow') return 'bow';
  if (info.art === 'torch') return 'torch';
  if (info.art === 'pail' || info.art.startsWith('pail_')) return 'bucket';
  if (info.id === 'trident' || info.toolKind === 'trident') return 'trident';
  if (info.toolKind === 'sword') return 'sword';
  if (info.toolKind && info.toolKind !== 'none') return 'tool';
  return 'flat';
}

/** Pose information for a held item id (null = empty hand). */
export function heldItemInfo(id: string | null): HeldItemInfo | null {
  if (!id) return null;
  const def = itemDef(id);
  if (!def) return null;
  const art = def.icon && 'art' in def.icon ? def.icon.art : '';
  return { id, blockId: def.block !== undefined ? def.block : null, art, toolKind: def.tool?.kind ?? null, type: def.type, isFood: !!def.food };
}

/** Per-item overrides on the display transform, for the few things Minecraft holds differently. */
/** What a held sprite is doing when the caller says nothing about it (see HeldDisplay): at rest, in the right hand. */
export const REST_DISPLAY = { side: 1, raise: 0, use: '' as const, block: 0, spy: 0, motion: new THREE.Vector3(0, 0, 0), swing: 1, mine: 0, kick: 0, swingTurn: 0, swingRoll: 0, cls: 'flat' as HoldClass };

export function heldDisplayFor(cls: HoldClass, info: HeldItemInfo | null): HeldDisplay {
  const own = info ? HELD_DISPLAY_OF(info.id, cls) : null;
  return { ...REST_DISPLAY, cls, item: info ? info.id : null, ...(own ?? HELD_DISPLAY[cls] ?? HELD_DISPLAY.flat) };
}

/** The display of the few things Minecraft (or this game) holds differently from their class (see heldDisplayFor). */
function HELD_DISPLAY_OF(id: string, cls: HoldClass): Pick<HeldDisplay, 't' | 'r' | 's' | 'grow'> | null {
  if (cls === 'sword' && id === 'ancient_blade') return { ...HELD_DISPLAY.sword, s: HELD_DISPLAY.sword.s * 1.04 };
  if (id === 'mace') return { ...HELD_DISPLAY.tool, s: HELD_DISPLAY.tool.s * 1.06 };
  if (id === 'throwing_disk') return { ...HELD_DISPLAY.flat, r: { x: 0, y: -90, z: 0 } };
  if (id.startsWith('pail')) return HELD_DISPLAY.bucket;
  // held up as small upright sprites in vanilla's screenshots, not as a flat item in the corner
  if (id === 'totem_of_undying') return { t: { x: 0, y: 0.3, z: 0.125 }, r: { x: 0, y: -45, z: 0 }, s: 1.3 };
  if (id === 'shield') return HELD_DISPLAY.shield;
  return null;
}


/**
 * A block-shaped item that is not a cube in the world (chest, slab, stairs, fence...): what is drawn
 * for it in the hand. Torches and ladders are held as their own sprite, upright, the way Minecraft
 * holds a torch; the lantern is a small model; doors and gates are a single board; plants are the
 * sprite; everything else is the block's own box.
 */
export type BlockHoldShape = 'box' | 'sprite' | 'sprite_upright' | 'model';
export function blockHoldShape(b: BlockDef): BlockHoldShape {
  if (b.shape === 'cross') return 'sprite';
  if (isTorchBlock(b.id) || b.name === 'ladder') return 'sprite_upright';
  if (b.name === 'lantern') return 'model';
  // a door, a fence, a ladder of stairs, a pressure plate: every block-shaped item rides on the
  // forearm as a cube of its own faces (the icon in the hotbar is the same face, flat)
  return 'box';
}

/** True when the item's art is a handled sprite (tools and weapons, see Icons.isHandledArt). */
export function isHandledItem(id: string): boolean {
  const info = heldItemInfo(id);
  return !!info && !!info.art && isHandledArt(info.art);
}

/** What a block is in the eyes of the viewmodel: drawn flat, as a box, or not at all. */
export function heldKindOfBlock(b: BlockDef | undefined): 'flat' | 'block' | 'none' {
  if (!b) return 'none';
  return isFlatBlock(b) ? 'flat' : 'block';
}

// --------------------------------------------------------------------------- building things

/**
 * The geometry of a flat held item: the sprite as Minecraft's "generated" model, one voxel per
 * painted pixel, one pixel thick and centred on z = 0, in the 0..1 cell with the icon's up at +y.
 * Blocks have no art of their own here -- their icon is a flat face tile -- so for a block item the
 * caller supplies `pixels`: `slice` is the tile to take, as the icon draws it.
 */
export function flatItemGeometry(id: string, artKey?: string, blockSlice?: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.BufferGeometry {
  if (!blockSlice) return itemModelGeometry(id, false, artKey);
  // one 16x16 tile extruded the same way a sprite is
  const N = 16;
  const c = makeCanvas(N);
  const ctx = c.getContext('2d')!;
  blockSlice(ctx, N);
  const data = ctx.getImageData(0, 0, N, N).data;
  const px = 1 / N, depth = 1 / 16, h = depth / 2;
  const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  let v = 0;
  const quad = (a: number[], b: number[], cc: number[], e: number[], r: number, g: number, bl: number): void => {
    pos.push(...a, ...b, ...cc, ...e);
    for (let i = 0; i < 4; i++) { col.push(r, g, bl); uv.push(i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0); }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
  };
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < N && y < N && data[(y * N + x) * 4 + 3] > 128;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!solid(x, y)) continue;
    const i = (y * N + x) * 4;
    const r = data[i] / 255, g = data[i + 1] / 255, bl = data[i + 2] / 255;
    // icon rows run downwards, model y upwards
    const x0 = x * px, x1 = x0 + px, y1 = 1 - y * px, y0 = y1 - px;
    quad([x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h], r, g, bl);
    quad([x1, y0, -h], [x0, y0, -h], [x0, y1, -h], [x1, y1, -h], r, g, bl);
    if (!solid(x - 1, y)) quad([x0, y0, -h], [x0, y0, h], [x0, y1, h], [x0, y1, -h], r * 0.6, g * 0.6, bl * 0.6);
    if (!solid(x + 1, y)) quad([x1, y0, h], [x1, y0, -h], [x1, y1, -h], [x1, y1, h], r * 0.6, g * 0.6, bl * 0.6);
    if (!solid(x, y - 1)) quad([x0, y1, h], [x1, y1, h], [x1, y1, -h], [x0, y1, -h], r, g, bl);
    if (!solid(x, y + 1)) quad([x0, y0, -h], [x1, y0, -h], [x1, y0, h], [x0, y0, h], r * 0.5, g * 0.5, bl * 0.5);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** Unlit, no-depth material for a viewmodel part whose colours come from its vertices. */
function spriteMaterial(glint = false): THREE.MeshBasicMaterial {
  // (lit by the light where the player's head is, like a held block: see HandRig's handLight)
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false });
  m.userData.baseColor = 0xffffff; m.userData.shade = 1; m.userData.glint = glint; m.userData.lit = true;
  return m;
}

/**
 * A flat held item: its sprite, one voxel per painted pixel and one pixel thick (see
 * flatItemGeometry), unlit and drawn without depth so the arm can never cut through it. `tint`
 * multiplies the vertex colours (plants that are tinted in the world). With `glint` the sheen is a
 * translucent band drifting across the sprite's own silhouette, as the enchanted items in
 * Minecraft's screenshots show.
 */
export function heldFlatMesh(id: string, glint: boolean, artKey: string | undefined, mats: THREE.MeshBasicMaterial[], opts: { tint?: [number, number, number] | null; blockSlice?: (ctx: CanvasRenderingContext2D, size: number) => void } = {}): THREE.Group {
  const g = new THREE.Group();
  const geo = flatItemGeometry(id, artKey, opts.blockSlice);
  const tint = opts.tint ?? [1, 1, 1];
  tintGeometry(geo, tint);
  const material = spriteMaterial();
  mats.push(material);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.userData.ownedGeometry = true;
  g.add(mesh);
  if (glint) {
    const sheen = new THREE.Mesh(geo, glintMaterial());
    sheen.frustumCulled = false;
    sheen.renderOrder = 3;
    sheen.userData.ownedMaterial = true;
    g.add(sheen);
  }
  return g;
}

/** Multiply a sprite's baked vertex colours (the extruded model is shared between hands, so each hand has its own copy). */
function tintGeometry(geo: THREE.BufferGeometry, tint: [number, number, number]): void {
  if (tint[0] === 1 && tint[1] === 1 && tint[2] === 1) return;
  const c = geo.getAttribute('color');
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * tint[0], c.getY(i) * tint[1], c.getZ(i) * tint[2]);
  c.needsUpdate = true;
}

const GLINT_SHADER = {
  vertexShader: /* glsl */`
    varying vec2 vUv;
    varying vec3 vN;
    void main() {
      vUv = uv; vN = normal;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vN;
    void main() {
      // two bands sweeping diagonally across the sprite in its own pixel space
      float d = vUv.x * 0.7 + vUv.y * 0.9 + uTime * 0.22;
      float band = abs(fract(d * 1.6) - 0.5);
      float shine = smoothstep(0.26, 0.0, band);
      float edge = 0.55 + 0.45 * step(0.5, abs(vN.z));
      vec3 col = mix(vec3(0.62, 0.42, 1.0), vec3(1.0, 0.86, 1.0), shine);
      gl_FragColor = vec4(col, (0.22 + 0.5 * shine) * edge);
    }`,
};
/** Shared by every enchanted held item; the game advances `GLINT_TIME.value` once a frame. */
export const GLINT_TIME = { value: 0 };
function glintMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: GLINT_TIME },
    vertexShader: GLINT_SHADER.vertexShader,
    fragmentShader: GLINT_SHADER.fragmentShader,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
}

/**
 * The tint a plant's held sprite takes. In the world a fern and a tuft of grass are drawn grey and
 * coloured by the biome; saplings and flowers are drawn as painted. `grass` is the biome's own
 * grass colour, so a fern in a dry biome is as dry as the grass around it.
 */
export function heldSpriteTint(id: string, grass?: [number, number, number]): [number, number, number] | null {
  if (id === 'fern' || id === 'tall_grass') {
    const g = grass ?? [0.57, 0.86, 0.34];
    return [g[0] * 0.9, g[1] * 0.9, g[2] * 0.9];
  }
  return null;
}

/** Makes the art for a block-shaped item (torch, lantern, ladder, flowers...) from the block's own face tile. */
export function installBlockItemArt(): void {
  setIconArtLookup((art) => {
    if (ART[art]) return true;
    const def = itemDef(art);
    const b = def?.block !== undefined ? BLOCKS[def.block] : undefined;
    return !!b && (b.shape === 'cross' || b.shape === 'box');
  });
}

/** Paints an item's sprite the way the hotbar icon draws it, for items whose art comes from a block. */
export function paintItemSprite(ctx: CanvasRenderingContext2D, id: string, size: number, blockTile: (ctx: CanvasRenderingContext2D, tile: number, size: number) => void): void {
  const def = itemDef(id);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);
  if (def?.icon && 'art' in def.icon && ART[def.icon.art]) {
    ctx.scale(size / 16, size / 16);
    drawArt(ctx, ART[def.icon.art], def.icon.colors || {});
  } else if (def?.block !== undefined) {
    const b = BLOCKS[def.block];
    if (b) blockTile(ctx, b.tiles[2], size);
  } else {
    ctx.fillStyle = '#f0f'; ctx.fillRect(0, 0, size, size);
  }
  ctx.restore();
}

/** Bounding box of an object in its own model frame, for posing and for tests. */
export function meshBounds(mesh: THREE.Object3D): THREE.Box3 {
  mesh.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(mesh);
}

// ------------------------------------------------------------------------------ block meshes

/**
 * Minecraft's directional face shading for a block in the hand: x faces 0.6, top 1, bottom 0.5,
 * z faces 0.8 (BoxGeometry face order +x, -x, +y, -y, +z, -z).
 */
export const BLOCK_FACE_SHADE = [0.6, 0.6, 1, 0.5, 0.8, 0.8];

/** BoxGeometry face order (+x,-x,+y,-y,+z,-z) -> index in BlockDef.tiles ([top, bottom, +z, -z, +x, -x]). */
export const FACE_TILE_ORDER = [4, 5, 0, 1, 2, 3];

/** The box a held block is drawn with, in block units. Block-shaped items are held as a whole cube, as in Minecraft. */
export function heldBlockBox(): [number, number, number, number, number, number] {
  return [0, 0, 0, 1, 1, 1];
}

/** A box of the given bounds, centred on the origin (so the pose rotates it about its own middle). */
export function blockBoxGeometry(box: [number, number, number, number, number, number]): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(box[3] - box[0], box[4] - box[1], box[5] - box[2]);
  g.translate((box[0] + box[3]) / 2 - 0.5, (box[1] + box[4]) / 2 - 0.5, (box[2] + box[5]) / 2 - 0.5);
  return g;
}

/** The tint a block's item faces take in a biome, or undefined when it is drawn as painted. */
export function blockTintFor(b: BlockDef, biomeId: number): [number, number, number] | undefined {
  if (!b.tint) return undefined;
  const biome = BIOMES[biomeId] ?? BIOMES[PLAINS];
  return b.name.endsWith('leaves') ? leafTint(b.name, biome.foliage) : biome.grass;
}

const PLAINS = 3;

export interface BlockDrawers {
  /** paints one atlas tile into a `size` x `size` square (optionally biome-tinted, alpha kept) */
  tile: (ctx: CanvasRenderingContext2D, tile: number, size: number, tint: [number, number, number] | undefined, keepAlpha: boolean) => void;
  /** paints the item face of a block-shaped item (the tile its icon shows) into a `size` square */
  itemFace: (ctx: CanvasRenderingContext2D, id: string, size: number) => void;
  /** the directional shade of a face given as the index of the block's tile on that face (see FACE_TILE_ORDER) */
  faceShade?: (tileIndex: number) => number;
  /** makes the canvases the faces are painted on (the DOM's document.createElement in the game) */
  canvas?: (size: number) => HTMLCanvasElement;
}

let canvasMaker: (size: number) => HTMLCanvasElement = (size) => {
  const c = document.createElement('canvas'); c.width = size; c.height = size; return c;
};
/** Sets where canvases come from; node tests supply a stub, the game uses document.createElement. */
export function setViewmodelCanvas(make: ((size: number) => HTMLCanvasElement) | null): void {
  canvasMaker = make ?? ((size) => { const c = document.createElement('canvas'); c.width = size; c.height = size; return c; });
}
const makeCanvas = (size: number): HTMLCanvasElement => canvasMaker(size);

export interface BuiltHeld {
  object: THREE.Object3D;
  /** 'block' poses on the forearm (centred cube), everything else is a 0..1 sprite cell */
  kind: 'block' | 'sprite';
  /** the block's extent in blocks, for blockPose */
  size: THREE.Vector3;
  materials: THREE.MeshBasicMaterial[];
}

/**
 * Whatever is drawn for a held block. Cubes and box-shaped blocks are the block's own six faces,
 * nearest-filtered, cut out where the texture is transparent and translucent where the block is
 * (glass, ice). `blockPose` places the result.
 */
export function heldBlockMesh(b: BlockDef, biomeId: number, drawers: BlockDrawers): BuiltHeld {
  if (drawers.canvas) setViewmodelCanvas(drawers.canvas);
  const mats: THREE.MeshBasicMaterial[] = [];
  const tint = blockTintFor(b, biomeId);
  const translucent = b.renderType === 'translucent';
  const box = heldBlockBox();
  const materials = FACE_TILE_ORDER.map((tileIndex) => {
    const c = makeCanvas(16);
    drawers.tile(c.getContext('2d')!, b.tiles[tileIndex], 16, tint, true);
    // Minecraft shades the faces of a held block (top full, sides darker, underside darkest) by tinting the tile
    const shade = drawers.faceShade ? drawers.faceShade(tileIndex) : 1;
    if (shade !== 1) {
      const ctx = c.getContext('2d')!;
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(0,0,0,${(1 - shade).toFixed(3)})`;
      ctx.fillRect(0, 0, 16, 16);
      ctx.globalCompositeOperation = 'source-over';
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: translucent,
      // cut-out faces (leaves, grates) keep crisp edges; translucent blocks blend their own alpha
      alphaTest: translucent ? 0.01 : 0.5,
      depthWrite: false,
      depthTest: false,
      // leaves are culled against each other in the world but a held block is solid from every side
      side: THREE.DoubleSide,
    });
    m.userData.baseColor = 0xffffff;
    m.userData.shade = 1;
    m.userData.lit = true;
    m.userData.ownedTexture = true;
    mats.push(m);
    return m;
  });
  const geometry = blockBoxGeometry(box);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.frustumCulled = false;
  mesh.userData.ownedGeometry = true;
  const size = new THREE.Vector3(box[3] - box[0], box[4] - box[1], box[5] - box[2]);
  return { object: mesh, kind: 'block', size, materials: mats };
}

/**
 * The viewmodel object for a block item, following blockHoldShape: the block's own box, a
 * hand-thick board, a flat plate, a little model (the lantern), or the sprite plants, torches and
 * ladders are held as. Sprites are the extruded item face in the 0..1 cell (see itemPose).
 */
export function buildHeldBlock(id: string, b: BlockDef, biomeId: number, drawers: BlockDrawers, glint = false): BuiltHeld {
  if (drawers.canvas) setViewmodelCanvas(drawers.canvas);
  const shape = blockHoldShape(b);
  if ((shape as string) === 'box') return heldBlockMesh(b, biomeId, drawers);
  const mats: THREE.MeshBasicMaterial[] = [];
  if (shape === 'model') {
    // the lantern: a base, a body, a cap and a loop, each painted with the lantern tile
    const t = b.tiles[0];
    const parts: ModelBox[] = [
      { box: [0.25, 0, 0.25, 0.75, 0.0625, 0.75], tiles: [t, t, t, t, t, t] },
      { box: [0.3125, 0.0625, 0.3125, 0.6875, 0.4375, 0.6875], tiles: [t, t, t, t, t, t] },
      { box: [0.375, 0.4375, 0.375, 0.625, 0.5, 0.625], tiles: [t, t, t, t, t, t] },
      { box: [0.4375, 0.5, 0.4375, 0.5625, 0.625, 0.5625], tiles: [t, t, t, t, t, t] },
    ];
    const object = modelBoxGeometry(parts, (ctx, tile) => drawers.tile(ctx, tile, 16, undefined, true), mats);
    // the model is centred on the block; bring its base to y = 0.03 inside the 0..1 sprite cell the sprite poses expect
    object.position.set(0.5, 0.34375, 0);
    const g = new THREE.Group();
    g.add(object);
    return { object: g, kind: 'sprite', size: new THREE.Vector3(1, 1, 1), materials: mats };
  }
  // sprite: the item face of the block, as the hotbar shows it
  const biome = BIOMES[biomeId] ?? BIOMES[PLAINS];
  const object = heldFlatMesh(id, glint, undefined, mats, { blockSlice: (ctx, size) => drawers.itemFace(ctx, id, size), tint: heldSpriteTint(id, biome.grass) });
  return { object, kind: 'sprite', size: new THREE.Vector3(1, 1, 1), materials: mats };
}

/** The viewmodel object for a non-block item: its sprite. */
export function buildHeldItem(id: string, glint: boolean, artKey?: string, biomeId = PLAINS): BuiltHeld {
  const mats: THREE.MeshBasicMaterial[] = [];
  const biome = BIOMES[biomeId] ?? BIOMES[PLAINS];
  const object = heldFlatMesh(id, glint, artKey, mats, { tint: heldSpriteTint(id, biome.grass) });
  return { object, kind: 'sprite', size: new THREE.Vector3(1, 1, 1), materials: mats };
}

/** Pixels of a sprite on its way from one point to another (in the 0..1 cell), where alpha is more than half. */
function paintedAlong(pix: ImageData, u0: number, v0: number, u1: number, v1: number): number {
  const n = pix.width;
  let painted = 0;
  for (let i = 0; i < 12; i++) {
    const t = i / 11, x = Math.min(n - 1, Math.max(0, Math.round((u0 + (u1 - u0) * t) * n))), y = Math.min(n - 1, Math.max(0, Math.round((1 - (v0 + (v1 - v0) * t)) * n)));
    if (pix.data[(y * n + x) * 4 + 3] > 128) painted++;
  }
  return painted;
}

/** How far in from the handle's end the fist closes on a handled sprite: see GRIP_INSET (in ItemModelExtras) and gripLineFor. */
export const GRIP_DEPTH = 0.27;

/** One pixel of a sprite: the cell in `n` columns and rows that the point (u, v) of the 0..1 cell (y up) lies in. */
function spriteCell(pix: ImageData, n: number, u: number, v: number): { col: number; row: number; painted: boolean } {
  const col = Math.min(n - 1, Math.max(0, Math.floor(u * n))), row = Math.min(n - 1, Math.max(0, Math.floor((1 - v) * n)));
  const size = pix.width, step = Math.max(1, Math.round(size / n));
  return { col, row, painted: pix.data[(row * step * size + col * step) * 4 + 3] > 128 };
}

/** The painted pixels of a sprite, by its art name (null when there is no such art). Kept until invalidateHeldArt(). */
const artPixelCache = new Map<string, ImageData | null>();
function paintedSprite(art: string): ImageData | null {
  if (artPixelCache.has(art)) return artPixelCache.get(art)!;
  let pix: ImageData | null = null;
  try { pix = ART[art] ? paintArtPixels(art) : null; } catch { pix = null; }
  artPixelCache.set(art, pix);
  return pix;
}
/** Forget what was read off the sprites (the icons were redrawn: a resource pack changed them). */
export function invalidateHeldArt(): void { artPixelCache.clear(); gripLineCache.clear(); tipArtCache.clear(); spritePaintCache.clear(); }

const tipArtCache = new Map<string, Tip | null>();
/** What tipAt reads for an art name alone (tipAt itself is asked by item id): the way the sprite's pointy end goes. */
function tipAtArt(art: string): Tip | null {
  if (tipArtCache.has(art)) return tipArtCache.get(art)!;
  let tip: Tip | null = null;
  try { const pix = paintedSprite(art); if (pix) tip = tipOfPixels(pix, 16); } catch { tip = null; }
  tipArtCache.set(art, tip);
  return tip;
}

/**
 * The grip point of a flat item, read off its own sprite: where the fist closes on it. For a tool
 * the fist closes on the haft a little way in from the handle's end, on the sprite's own centre
 * line, where the handle is painted on the diagonal (gripLineFor reads that off the sprite) -- and
 * that point is also where tipAt() looks for the way the sprite's pointy end goes, so the two agree
 * for every tool. A handled sprite whose handle is straight (a bow, a mace) is gripped low in the
 * middle of its painted width. For anything else it is low down the sprite's middle. Returns the
 * point in the 0..1 model cell.
 */
export function gripFor(id: string, cls: HoldClass, artKey?: string): THREE.Vector3 {
  try {
    if (cls === 'torch' || cls === 'ladder' || cls === 'bucket' || cls === 'lantern') {
      // straight out of the fist: grip the bottom end, in the middle of the width
      return new THREE.Vector3(0.5, GRIP_INSET * 0.6, 0);
    }
    const art = spriteArtOf(id, artKey);
    const line = cls === 'flat' || cls === 'shield' || cls === 'block' ? null : art !== null ? gripLineFor(art) : null;
    if (line) {
      // a sprite with a handle: on its line, a little way in from its end (see gripLineFor)
      return new THREE.Vector3(line.x, line.y, 0);
    }
    {
      // low down the middle of the painted area (the fist closes on the bottom edge of a card, so
      // that most of it stands above the hand)
      const paint = spritePaint(art ?? undefined);
      if (paint) return new THREE.Vector3((paint.x0 + paint.x1) / 2, paint.y0 + (paint.y1 - paint.y0) * 0.12, 0);
      const geo = itemModelGeometry(id, false, artKey);
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      return new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y + (bb.max.y - bb.min.y) * 0.12, 0);
    }
  } catch {
    return DEFAULT_GRIP.clone();
  }
}

/** The name of the painted sprite an item is drawn with (its art, or the art variant asked for); null for blocks. */
export function spriteArtOf(id: string, artKey?: string): string | null {
  if (artKey) return artKey;
  const def = itemDef(id);
  if (!def || !def.icon || !('art' in def.icon)) return null;
  return def.icon.art;
}

/** The art name of the sprite a held item is drawn with, for holding it (see heldSpritePose); undefined for blocks and unknown ids. */
export function heldArtOf(id: string | null, artKey?: string): string | undefined {
  if (!id) return undefined;
  try { return spriteArtOf(id, artKey) ?? undefined; } catch { return undefined; }
}

/**
 * Turns a hand-held sprite so its pointy end goes the way a player holds it in the first person:
 * up, leaning outwards (to the screen edge of the hand it is in). Tools drawn corner to corner
 * are already pointing up-and-right in the sprite; straight ones are stood up. Returns the yaw
 * (about the view axis, degrees) to add after the display transform.
 */
export function uprightYawFor(id: string, cls: HoldClass, artKey?: string): number {
  const art = spriteArtOf(id, artKey);
  const line = cls === 'tool' || cls === 'sword' || cls === 'spear' || cls === 'trident' ? (art !== null ? gripLineFor(art) : null) : null;
  if (!line) return 0;
  // sprite direction -> wanted direction (up and out, 18 degrees off vertical toward the edge)
  const from = Math.atan2(line.dy, line.dx);
  const to = Math.PI / 2 - 18 * D;
  return (from - to) / D;
}

/**
 * Degrees to tip a sprite back about its own cross axis, so that the line from its grip point to
 * its tip -- which in the sprite points where tipAt() found it -- stands in the picture as steeply
 * as `layout.lean` says (to the right of straight up), however the sprite is painted. Minecraft's
 * swords and tools are painted corner to corner, upright ones straight up, and a thrown spear or a
 * bow's arrow any way at all: the user's screenshots show a sword's blade steep, a little to the
 * right of upright, and a pickaxe's handle rising nearly straight, so the painted diagonal is taken
 * out and the layout's own lean put in its place. 0 for sprites with no clear line (tipAt() is
 * null) and anything that is not a stick-like thing, and 0 when no layout is given.
 */
export function tipTilt(id: string, cls: HoldClass, artKey: string | undefined, layout: HeldLayout | null | undefined): number {
  if (!layout || !(cls === 'tool' || cls === 'sword' || cls === 'spear' || cls === 'trident')) return 0;
  const art0 = spriteArtOf(id, artKey);
  const line = (cls === 'tool' || cls === 'sword' || cls === 'spear' || cls === 'trident') && art0 !== null ? gripLineFor(art0) : null;
  const tip: Tip | null = line ? { dx: line.dx, dy: line.dy } : null;
  if (!tip) return 0;
  // heldSpritePose applies Rz(lean), then a turn of the sprite about its own up axis as it stands in
  // the picture (after the lean), then a tip of the sprite about its own cross axis, Rx(t) in the
  // sprite's own frame. The line from the grip point to the tip (tip.dx, tip.dy, 0) becomes:
  //   after the lean: (dx cos L - dy sin L, dx sin L + dy cos L, 0)
  //   after the turn about its own up: z = -dx cos L sin(yaw) - dy sin L sin(yaw)
  //   after the tip Rx(t): z' = y sin t + z cos t,  y = -dx sin L + dy cos L
  // The tip lies in the picture when z' = 0: tan t = -z / y.
  const yaw = layout.yaw * D, lean = -layout.lean * D;
  const z = -(tip.dx * Math.cos(lean) + tip.dy * Math.sin(lean)) * Math.sin(yaw);
  const y = -tip.dx * Math.sin(lean) + tip.dy * Math.cos(lean);
  return Math.atan2(-z, y);
}

/** Lighting of the viewmodel, Minecraft-style: colour multiplier with a warm tint for block light. */
export interface HandLight { r: number; g: number; b: number }

/**
 * Brightness of the hand for a light level pair (0..15 each), day factor 0..1 and the brightness
 * setting 0..1. Minecraft lights the first-person item with the light where the player's head is:
 * dark in unlit caves, warm next to torches, full in daylight.
 */
export function handLightFor(sky: number, block: number, day: number, brightness = 0): HandLight {
  // sky light only counts by as much of it as the sky gives right now (full at noon, ~1/5 at night)
  const skyL = Math.pow(Math.min(15, Math.max(0, sky)) / 15, 1.3) * (0.2 + 0.8 * Math.min(1, Math.max(0, day)));
  const blkL = Math.pow(Math.min(15, Math.max(0, block)) / 15, 1.2);
  const lum = 0.2 + 0.8 * Math.max(skyL, blkL);
  const lift = Math.min(1, Math.max(0, brightness)) * 0.3 * (1 - lum);
  const l = Math.min(1, lum + lift);
  const warm = Math.max(0, blkL - skyL);
  return { r: l, g: l * (1 - warm * 0.1), b: l * (1 - warm * 0.26) };
}

/** Multiply a viewmodel material's colour by the hand light (flat colours keep their own hue). */
export function applyHandLight(mats: THREE.MeshBasicMaterial[], light: HandLight): void {
  for (const m of mats) {
    const bc = m.userData?.baseColor as number | undefined;
    const shade = (m.userData?.shade as number | undefined) ?? 1;
    const r = bc === undefined ? 1 : ((bc >> 16) & 255) / 255;
    const g = bc === undefined ? 1 : ((bc >> 8) & 255) / 255;
    const b = bc === undefined ? 1 : (bc & 255) / 255;
    m.color.setRGB(r * light.r * shade, g * light.g * shade, b * light.b * shade);
  }
}
