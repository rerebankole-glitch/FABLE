/**
 * Dynamic resolution: the controller that lets a weak GPU hold a high frame rate.
 *
 * The game already had an eight-notch "auto performance" ladder, but it was built for going
 * *down* in big visible steps and it stopped at half resolution. That is fine for turning a
 * 45 fps machine into a 60 fps one and useless for the case this file exists for: a slow
 * machine trying to hold 120 fps, where the answer is almost always "fewer pixels this frame"
 * rather than "a different set of graphics options ten seconds from now".
 *
 * So this is the classic frame-budget controller:
 *
 *   - keep an exponentially smoothed frame time (so one hitch does not move anything);
 *   - every `interval` seconds compare it with the budget for the target frame rate;
 *   - if the frame is over budget, cut the render scale by a step proportional to how far over
 *     it is (a frame 60% too slow needs a big cut, 5% too slow needs a small one);
 *   - if there is real headroom for several windows in a row, give pixels back slowly;
 *   - never go below `minScale`, never above the scale the player asked for.
 *
 * Shrinking is fast and growing is slow on purpose: losing a frame is immediately visible,
 * gaining sharpness back is not. Everything here is pure so it can be tested in node
 * (tests/dynamicresolution.test.ts) and driven by the game loop in core/Game.ts.
 */

export interface DynamicResolutionOptions {
  /** frame rate to hold */
  targetFps: number;
  /** never render below this fraction of the requested resolution */
  minScale: number;
  /** never render above this fraction (the player's own Render Scale, in practice) */
  maxScale: number;
  /** seconds between decisions */
  interval: number;
  /** how quickly the smoothed frame time follows the real one, per second */
  response: number;
  /** how much of the overshoot is corrected in one decision (0..1) */
  gain: number;
  /** a frame must come in under this fraction of the budget, for several windows running,
   *  before pixels are handed back. It cannot be too strict: a 144 Hz panel aiming at 120 fps
   *  can only ever produce a frame 0.83 of the budget long, and with a tighter threshold than
   *  that such a machine would never get its resolution back after one slow moment. */
  headroom: number;
  /** consecutive good windows required before the scale grows */
  growWindows: number;
  /** consecutive over-budget windows required before the scale is cut: one bad window is a hitch
   *  (a garbage collection, a chunk upload, a shader compiling), not a trend, and the picture
   *  must not flinch for it */
  cutWindows: number;
  /** the most the scale may fall in one decision */
  maxCut: number;
  /** the most the scale may grow in one decision */
  maxGrow: number;
}

export const DEFAULT_DYNAMIC_RESOLUTION: DynamicResolutionOptions = {
  targetFps: 120,
  minScale: 0.4,
  maxScale: 1,
  interval: 0.25,
  response: 6,
  gain: 0.55,
  headroom: 0.92,
  growWindows: 4,
  cutWindows: 2,
  maxCut: 0.25,
  maxGrow: 0.06,
};

export interface DynamicResolutionState {
  /** the scale currently in force */
  scale: number;
  /** smoothed frame time, ms */
  frameMs: number;
  /** seconds since the last decision */
  since: number;
  /** how many consecutive windows have had headroom */
  good: number;
  /** how many consecutive windows have been over budget */
  bad: number;
}

export function initialResolutionState(scale = 1): DynamicResolutionState {
  return { scale: Math.max(0.05, Math.min(4, scale)), frameMs: 0, since: 0, good: 0, bad: 0 };
}

/**
 * Advance the controller by one frame. `dt` is the real frame time in seconds. Returns the new
 * state and whether the scale changed (so the caller only resizes the drawing buffer when it
 * must -- resizing a WebGL canvas is expensive and must not happen every frame).
 */
export function stepDynamicResolution(
  state: DynamicResolutionState,
  dt: number,
  options: Partial<DynamicResolutionOptions> = {},
): { state: DynamicResolutionState; changed: boolean } {
  const o = { ...DEFAULT_DYNAMIC_RESOLUTION, ...options };
  const next: DynamicResolutionState = { ...state };
  if (!(dt > 0) || !Number.isFinite(dt)) return { state: next, changed: false };
  const budget = 1000 / Math.max(1, o.targetFps);
  // One frame can take a quarter of a second for reasons that have nothing to do with how hard
  // the GPU is working -- a garbage collection, a chunk arriving from the worker, a shader
  // compiling -- so a single sample is never allowed to count for more than three budgets. The
  // picture must not flinch for a hitch; it should move for a trend.
  const ms = Math.min(dt * 1000, budget * 3);
  // smooth the frame time; seed it on the first frame so startup does not read as a stall
  next.frameMs = state.frameMs <= 0 ? ms : state.frameMs + (ms - state.frameMs) * Math.min(1, dt * o.response);
  next.since += dt;
  if (next.since < o.interval) return { state: next, changed: false };
  next.since = 0;

  const lo = Math.max(0.05, o.minScale), hi = Math.max(lo, o.maxScale);
  const before = next.scale;

  if (next.frameMs > budget * 1.04 && ++next.bad >= Math.max(1, o.cutWindows)) {
    next.bad = 0;
    // over budget: cut in proportion to the overshoot, so a machine at half the target rate
    // drops quickly while one that is a hair over drops a hair
    const over = (next.frameMs - budget) / budget;
    const cut = Math.min(o.maxCut, Math.max(0.01, over * o.gain * (budget / Math.max(next.frameMs, 1e-3)) * 2));
    next.scale = Math.max(lo, next.scale * (1 - cut));
    next.good = 0;
  } else if (next.frameMs > budget * 1.04) {
    // over budget, but not for long enough yet: count it and wait
    next.good = 0;
  } else if (next.frameMs < budget * o.headroom) {
    // real headroom, several windows running: hand pixels back slowly
    next.bad = 0;
    if (++next.good >= o.growWindows) {
      next.good = 0;
      next.scale = Math.min(hi, next.scale + o.maxGrow);
    }
  } else {
    next.good = 0; next.bad = 0;
  }
  // a change smaller than half a percent is not worth a canvas resize
  const changed = Math.abs(next.scale - before) > 0.005;
  if (!changed) next.scale = before;
  return { state: next, changed };
}

/**
 * The scale a first frame should start at, from how long the first few frames actually took.
 * A weak device should not have to crawl down from full resolution one decision at a time while
 * the player watches a slideshow: three frames in, the answer is usually obvious.
 */
export function seedScale(frameMs: number, options: Partial<DynamicResolutionOptions> = {}): number {
  const o = { ...DEFAULT_DYNAMIC_RESOLUTION, ...options };
  const budget = 1000 / Math.max(1, o.targetFps);
  if (!(frameMs > budget)) return Math.max(0.05, Math.min(4, o.maxScale));
  // pixel cost is roughly proportional to the square of the scale, so the scale that fits the
  // budget is sqrt(budget / actual) of the current one
  const fit = Math.sqrt(budget / frameMs);
  return Math.max(o.minScale, Math.min(o.maxScale, o.maxScale * fit));
}
