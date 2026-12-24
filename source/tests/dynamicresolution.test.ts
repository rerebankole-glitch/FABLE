import { DEFAULT_DYNAMIC_RESOLUTION, initialResolutionState, seedScale, stepDynamicResolution } from '../src/game/core/DynamicResolution';

let passed = 0;
const ok = (condition: boolean, message: string): void => {
  if (!condition) throw new Error('FAIL: ' + message);
  passed++;
  console.log('PASS ' + message);
};

const OPTS = { targetFps: 120, minScale: 0.4, maxScale: 1 };
const run = (fps: number, seconds: number, scale = 1, opts = OPTS) => {
  let state = initialResolutionState(scale);
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) state = stepDynamicResolution(state, dt, opts).state;
  return state;
};

// ---- a machine that cannot hold the target loses pixels, quickly -----------------------------
{
  const after = run(45, 3);
  ok(after.scale < 1, 'a machine running at 45 fps starts giving up resolution');
  ok(after.scale <= 0.45, 'within three seconds it has come most of the way down');
  ok(after.scale >= OPTS.minScale - 1e-9, 'it never goes below the floor it was given');
}

// ---- a machine that can hold it keeps every pixel ----------------------------------------------
{
  const after = run(144, 5);
  ok(after.scale === 1, 'a machine comfortably over the target keeps full resolution');
}

// ---- it reacts to a slow frame and recovers afterwards ------------------------------------------
{
  let state = run(30, 2);
  const low = state.scale;
  ok(low < 0.6, 'a very slow machine drops a long way');
  // the player walks out of the complex scene and the frame is cheap again
  for (let t = 0; t < 20; t += 1 / 144) state = stepDynamicResolution(state, 1 / 144, OPTS).state;
  ok(state.scale > low, 'with the frames cheap again it gives pixels back');
  ok(state.scale <= 1, 'but never more than the resolution the player asked for');
  ok(state.scale === 1, 'and twenty seconds of easy frames is enough to be back at full resolution');
  // slowly, though: two seconds of easy frames buys back only a little, where two seconds of
  // hard frames (above) took a lot away. Losing a frame is visible; regaining sharpness is not.
  let quick = run(30, 2);
  const dropped = quick.scale;
  for (let t = 0; t < 2; t += 1 / 144) quick = stepDynamicResolution(quick, 1 / 144, OPTS).state;
  ok(quick.scale - dropped < 0.15, 'two easy seconds buy back much less than two hard seconds took away');
}

// ---- no thrashing: one hitch does not move anything ---------------------------------------------
{
  let state = initialResolutionState(1);
  for (let t = 0; t < 3; t += 1 / 144) state = stepDynamicResolution(state, 1 / 144, OPTS).state;
  const steady = state.scale;
  state = stepDynamicResolution(state, 0.25, OPTS).state; // one 250 ms hitch
  state = stepDynamicResolution(state, 1 / 144, OPTS).state;
  ok(state.scale === steady, 'a single hitch does not change the resolution');
}

// ---- it settles instead of hunting ---------------------------------------------------------------
{
  // a machine pinned at the target rate: neither cutting nor growing, frame after frame
  let state = run(120, 10, 0.8);
  const settled = state.scale;
  let moves = 0;
  for (let i = 0; i < 600; i++) {
    const step = stepDynamicResolution(state, 1 / 120, OPTS);
    if (step.changed) moves++;
    state = step.state;
  }
  ok(moves === 0, 'a machine holding the target stops resizing the canvas entirely');
  ok(Math.abs(state.scale - settled) < 1e-9, 'and its resolution stays exactly where it settled');
}

// ---- the change flag is honest ---------------------------------------------------------------------
{
  let state = initialResolutionState(1);
  let changes = 0, steps = 0;
  for (let t = 0; t < 4; t += 1 / 40) { const s = stepDynamicResolution(state, 1 / 40, OPTS); if (s.changed) changes++; state = s.state; steps++; }
  ok(changes > 0, 'the controller reports when the resolution really changed');
  ok(changes < steps, 'and stays quiet on the frames where it did not');
}

// ---- nonsense in, sanity out ------------------------------------------------------------------------
{
  const s = stepDynamicResolution(initialResolutionState(1), NaN, OPTS);
  ok(s.state.scale === 1 && !s.changed, 'a broken frame time leaves the resolution alone');
  const z = stepDynamicResolution(initialResolutionState(1), 0, OPTS);
  ok(z.state.scale === 1 && !z.changed, 'a zero frame time is ignored rather than dividing by zero');
}

// ---- seeding ----------------------------------------------------------------------------------------
{
  ok(seedScale(1000 / 144, OPTS) === 1, 'a fast machine starts at full resolution');
  const slow = seedScale(1000 / 30, OPTS);
  ok(slow < 1 && slow >= OPTS.minScale, 'a machine whose first frames are slow starts scaled down');
  ok(seedScale(1000 / 4, OPTS) === OPTS.minScale, 'a hopeless machine starts at the floor instead of at full resolution');
}

// ---- the defaults are the ones the game ships with ------------------------------------------------------
{
  ok(DEFAULT_DYNAMIC_RESOLUTION.targetFps === 120, 'the shipped target is 120 fps');
  ok(DEFAULT_DYNAMIC_RESOLUTION.minScale <= 0.4, 'the shipped floor goes low enough for a genuinely weak device');
  ok(DEFAULT_DYNAMIC_RESOLUTION.maxScale === 1, 'the shipped ceiling is the resolution the player asked for');
  ok(DEFAULT_DYNAMIC_RESOLUTION.maxCut > DEFAULT_DYNAMIC_RESOLUTION.maxGrow, 'pixels are taken away faster than they are given back');
}

console.log(`\n${passed} passed, 0 failed`);
