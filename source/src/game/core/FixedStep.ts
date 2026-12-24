/** Fixed simulation cadence. Rendering stays display-rate; gameplay advances in deterministic ticks. */
export const FIXED_STEP_SECONDS = 1 / 60;
export const MAX_FIXED_STEPS_PER_FRAME = 8;

export interface FixedStepAdvance {
  steps: number;
  remainder: number;
  /** Whole simulation time discarded only after an extreme stall exceeds the catch-up cap. */
  droppedSeconds: number;
}

/**
 * Convert elapsed wall time plus a carried remainder into a bounded number of fixed simulation
 * steps. Normal frames never lose time; a long tab suspension cannot trigger an unbounded spiral
 * of death when the page becomes visible again.
 */
export function advanceFixedSteps(
  accumulator: number,
  elapsed: number,
  stepSeconds = FIXED_STEP_SECONDS,
  maxSteps = MAX_FIXED_STEPS_PER_FRAME,
): FixedStepAdvance {
  const step = Number.isFinite(stepSeconds) && stepSeconds > 0 ? stepSeconds : FIXED_STEP_SECONDS;
  const cap = Number.isFinite(maxSteps) ? Math.max(1, Math.floor(maxSteps)) : MAX_FIXED_STEPS_PER_FRAME;
  const carried = Number.isFinite(accumulator) ? Math.max(0, accumulator) : 0;
  const frame = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  const total = carried + frame;
  const available = Math.floor((total + step * 1e-9) / step);
  const steps = Math.min(available, cap);
  let remainder = total - steps * step;
  let droppedSeconds = 0;

  if (available > cap) {
    const backlogSteps = Math.floor((remainder + step * 1e-9) / step);
    droppedSeconds = backlogSteps * step;
    remainder -= droppedSeconds;
  }
  if (remainder < step * 1e-9) remainder = 0;
  return { steps, remainder, droppedSeconds };
}
