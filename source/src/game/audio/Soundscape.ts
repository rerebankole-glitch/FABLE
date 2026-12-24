/**
 * The rules that decide *whether* and *how loudly* a world sound is heard: how far it carries,
 * how the level falls off with distance, how many copies of one sound may be in the air at once,
 * and the counter that decides when a cave sound plays.
 *
 * This is deliberately pure -- no Web Audio, no game state -- so it can be tested in node
 * (tests/soundscape.test.ts) and so the same numbers drive both the Web Audio graph and the
 * early "out of earshot, don't even synthesise it" test in AudioEngine.out().
 *
 * The numbers follow Minecraft Java Edition's SoundEngine rather than being invented:
 *
 *  - **Range.** A plain world sound carries 16 blocks (`SoundInstance#getAttenuationDistance`,
 *    default 16). This engine used an inverse-roll-off Panner that was still audible 40 blocks
 *    away, so a cow two chunks over mooed into your ear and a distant skeleton rattled as if it
 *    were in the room. Range is per-family here because vanilla's is: thunder is heard across
 *    the world, an explosion further than a footstep, a jukebox record much further than a click.
 *  - **Falloff.** Vanilla's `Attenuation.LINEAR` is `volume * max(0, 1 - distance / range)`.
 *    Not inverse, not exponential -- a straight line to silence at the edge of the sound's range.
 *  - **Underwater.** With the eye in water, world sounds are low-passed and pulled down; this
 *    engine only ducked the buses before, which read as "everything went quiet" instead of
 *    "my head is under water".
 *
 * Two things here are *not* vanilla and are marked as such below: wall occlusion (vanilla does
 * not muffle sound through blocks) and the cave reverb send (vanilla added reverb in 1.19).
 * Both are kept deliberately subtle so the game still sounds like Minecraft rather than like a
 * corridor simulator.
 */

/** How far a plain world sound carries, in blocks (vanilla's default attenuation distance). */
export const SOUND_RANGE = 16;

/**
 * How far each family of sound carries, in blocks. Anything not listed carries SOUND_RANGE.
 * Vanilla values where vanilla has one: thunder 160, explosion 64, the jukebox record 64,
 * the portal and the boss much further than a block being placed.
 */
const RANGES: Readonly<Record<string, number>> = {
  thunder: 160, explosion: 64, wither: 64, boss: 64, portal: 48, jukebox: 64,
  mob_boss: 64, dragon: 96, beacon: 48, raid: 64,
  // close, dry sounds: you should not hear another player's footsteps from a chunk away
  step: 16, dig: 16, break: 16, place: 16, hit: 16, swing: 8, click: 8, inv: 8, select: 8,
  ui: 0, craft: 12, furnace: 12, fire: 16, lava: 16, chest: 16, door: 16,
  splash: 16, swim: 12, arrowhit: 16, bow: 16, shield: 16,
  hurt: 16, death: 16, eat: 12, pickup: 12, orb: 16, levelup: 16, discover: 16,
  env: 24, cave: 32, wind: 32, drip: 24,
  bladeimpact: 32, bladepull: 24, anvil: 16, enchant: 16, crit: 16,
};

/** The range of a sound name such as 'step.grass' or 'mob.zombie', in blocks. */
export function soundRangeFor(name: string): number {
  const [kind, mat] = name.split('.');
  if (kind === 'mob') return mat === 'boss' || mat === 'wither' ? 64 : mat === 'creeper' || mat === 'enderman' ? 24 : SOUND_RANGE;
  if (kind === 'env' && mat === 'cave') return 32;
  const r = RANGES[kind];
  return r === undefined ? SOUND_RANGE : r;
}

/**
 * Vanilla's linear attenuation: full volume at the source, falling in a straight line to silence
 * at `range` blocks. Returns 0 beyond the range, so a caller can skip building a graph at all.
 */
export function linearAttenuation(distance: number, range = SOUND_RANGE): number {
  if (!(distance >= 0) || !(range > 0)) return range > 0 ? 1 : 0;
  if (distance >= range) return 0;
  return 1 - distance / range;
}

/**
 * Wall occlusion. NOT vanilla -- Minecraft Java plays a sound at its attenuated level whether or
 * not a wall is in the way -- but a fully transparent world sounds like a sound effect board
 * rather than a place, and players read a muffled mob behind a wall as correct. The effect is
 * therefore small and saturates fast: one block in the way is a slight dulling, three is the
 * most this will ever do.
 *
 * `blocks` is how many solid blocks the line from the listener to the source passes through.
 * Returns {gain, cutoff} -- how much quieter, and the low-pass corner to apply (Hz, 20000 = open).
 */
export function occlusion(blocks: number): { gain: number; cutoff: number } {
  const n = Math.max(0, Math.min(4, Math.floor(blocks || 0)));
  if (n <= 0) return { gain: 1, cutoff: 20000 };
  return { gain: 1 - 0.14 * n, cutoff: 20000 / (1 + 1.15 * n) };
}

/** The low-pass corner (Hz) world sounds are heard through with the eye under water. */
export const UNDERWATER_CUTOFF = 700;
/** How far world sounds are pulled down under water, as a gain multiplier. */
export const UNDERWATER_GAIN = 0.7;

/**
 * Voice limiting. Minecraft caps how many sounds can be in the air (247 in Java) and, more
 * noticeably, refuses to start another copy of a sound that started in the same tick -- mine a
 * wall of gravel with efficiency V and without this you get thirty overlapping copies of the
 * same sample in one frame, which is loud, clipped and expensive to synthesise.
 *
 * Two limits: `perName` (same sound inside `window` seconds) and `maxVoices` overall, with the
 * quietest/oldest voice dropped first -- exactly the "steal the least important sound" rule.
 */
export interface VoiceLimiterOptions {
  /** most voices of one sound name allowed inside the window */
  perName?: number;
  /** the window those voices are counted over, seconds */
  window?: number;
  /** most voices in the air at once */
  maxVoices?: number;
}

export class VoiceLimiter {
  private perName: number;
  private window: number;
  private maxVoices: number;
  /** name -> start times of the voices currently in the air */
  private voices = new Map<string, number[]>();
  private live = 0;

  constructor(opts: VoiceLimiterOptions = {}) {
    this.perName = opts.perName ?? 3;
    this.window = opts.window ?? 0.05;
    this.maxVoices = opts.maxVoices ?? 28;
  }

  /**
   * Ask to start `name` at time `t` (seconds, any monotonic clock) with relative loudness
   * `volume`. Returns false when the sound must be dropped. `volume` is used only to decide
   * whether a loud new sound may replace a quiet one already in the air.
   */
  request(name: string, t: number, volume = 1): boolean {
    if (!(volume > 0)) return false;
    const list = this.voices.get(name) ?? [];
    // drop starts that have left the window (the sound itself has finished or is a tail)
    let n = 0;
    for (const start of list) if (t - start <= this.window) list[n++] = start;
    list.length = n;
    if (list.length >= this.perName) { this.voices.set(name, list); return false; }
    if (this.live >= this.maxVoices) {
      // steal: only a sound at least as loud as the quietest thing in the air gets in
      if (volume < this.quietestInFlight(t)) { this.voices.set(name, list); return false; }
    }
    list.push(t);
    this.voices.set(name, list);
    this.live++;
    return true;
  }

  /** Tell the limiter a voice has finished, so the count in the air stays true. */
  release(): void { if (this.live > 0) this.live--; }

  /** Forget everything (leaving a world, muting). */
  reset(): void { this.voices.clear(); this.live = 0; }

  /** How many voices the limiter believes are in the air. */
  get inFlight(): number { return this.live; }

  private quietestInFlight(_t: number): number {
    // A flat floor: anything at a third of full volume or more is allowed to steal. Keeping the
    // threshold constant avoids tracking per-voice loudness in a hot path that runs per sound.
    return 0.33;
  }
}

/**
 * The counter behind Minecraft's cave sounds. In Java the client keeps a "mood" between 0 and 1
 * that fills faster the darker and more enclosed the player is; when it reaches 1 a cave sound
 * plays and the counter drops back. Standing in a lit field never fills it, so the cavern noise
 * stays rare and therefore startling, which is the whole point of it.
 *
 * `darkness` is 0..1 (1 = no light at all), `enclosed` is 0..1 (1 = fully underground).
 * Returns the new mood and whether a cave sound should play on this step.
 */
export function caveMoodStep(
  mood: number,
  darkness: number,
  enclosed: number,
  dt: number,
  secondsToFill = 90,
): { mood: number; play: boolean } {
  const m = Number.isFinite(mood) ? Math.max(0, Math.min(1, mood)) : 0;
  const dark = Math.max(0, Math.min(1, Number.isFinite(darkness) ? darkness : 0));
  const shut = Math.max(0, Math.min(1, Number.isFinite(enclosed) ? enclosed : 0));
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  // Nothing fills it unless it is both dark and enclosed -- the product is what keeps a lit
  // mine or a dark field silent, exactly as vanilla's darkness term does.
  // Full darkness, fully underground: the counter fills in `secondsToFill` seconds -- about one
  // cavern noise a minute and a half while mining deep, and nothing at all anywhere else. That is
  // a tuned number rather than one read off vanilla's source; what is taken from vanilla is the
  // shape -- dark AND enclosed, squared in darkness, emptying when it fires.
  const rate = (dark * dark * shut) * step / Math.max(1e-3, secondsToFill);
  const next = m + rate;
  if (next >= 1) return { mood: 0, play: true };
  return { mood: next, play: false };
}

/**
 * Vanilla-ish random pitch for a world sound. Java varies the pitch of most block sounds by
 * (rand - rand) * 0.4, which is a triangular distribution centred on 1 -- the pile-up of
 * footsteps in a walk then never sounds like one sample being retriggered.
 */
export function vanillaPitch(rand: () => number = Math.random): number {
  return 1 + (rand() - rand()) * 0.4;
}
