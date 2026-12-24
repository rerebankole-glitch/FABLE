import { advanceFixedSteps, FIXED_STEP_SECONDS, MAX_FIXED_STEPS_PER_FRAME } from '../src/game/core/FixedStep';

let passed = 0;
const ok = (condition: boolean, message: string): void => {
  if (!condition) throw new Error(message);
  passed++;
};

// A 120 Hz display must still run the simulation at 60 Hz with no time drift.
{
  let accumulator = 0, steps = 0;
  for (let i = 0; i < 120; i++) {
    const next = advanceFixedSteps(accumulator, 1 / 120);
    accumulator = next.remainder;
    steps += next.steps;
  }
  ok(steps === 60, `120 half-frames should make 60 ticks; got ${steps}`);
  ok(accumulator < 1e-8, `one second should leave no meaningful remainder; got ${accumulator}`);
}

// Irregular frame durations keep the same number of whole ticks and carry the fractional tail.
{
  const frames = [0.006, 0.041, 0.009, 0.017, 0.028, 0.015];
  const total = frames.reduce((a, b) => a + b, 0);
  let accumulator = 0, steps = 0;
  for (const frame of frames) {
    const next = advanceFixedSteps(accumulator, frame);
    accumulator = next.remainder;
    steps += next.steps;
  }
  ok(steps === Math.floor((total + 1e-9) / FIXED_STEP_SECONDS), 'irregular frames preserve elapsed simulation time');
  ok(Math.abs(steps * FIXED_STEP_SECONDS + accumulator - total) < 1e-8, 'ticks plus remainder equal the input time');
}

// A suspended tab cannot force an unbounded catch-up loop; only whole overdue ticks are dropped.
{
  const next = advanceFixedSteps(0.01, 4);
  ok(next.steps === MAX_FIXED_STEPS_PER_FRAME, `catch-up is capped at ${MAX_FIXED_STEPS_PER_FRAME} ticks`);
  ok(next.droppedSeconds > 3.8, 'extreme stalls report discarded whole-tick backlog');
  ok(next.remainder >= 0 && next.remainder < FIXED_STEP_SECONDS, 'only the fractional remainder survives the cap');
}

// Invalid timing values fail closed rather than poisoning the accumulator with NaN.
{
  const next = advanceFixedSteps(Number.NaN, Number.POSITIVE_INFINITY);
  ok(next.steps === 0 && next.remainder === 0 && next.droppedSeconds === 0, 'non-finite frame timing is ignored');
}

console.log(`${passed} fixed-step checks passed`);
