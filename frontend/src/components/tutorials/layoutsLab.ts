/**
 * Lesson 18: inrunner or outrunner, kept apart from the page so it can be
 * tested without a browser.
 *
 * The push between magnets and coils acts at the air gap, so a gap further
 * from the shaft is a longer lever. An outrunner has that lever, but its
 * slots point inward and pinch its copper, and the two effects cancel. What
 * separates the layouts is what has to spin and where the heat can go.
 */

export type LayoutName = 'inrunner' | 'outrunner' | 'ring_inrunner' | 'ring_outrunner';
export type LayoutDrive = 'amps' | 'heat' | 'continuous';

/** One solve: a layout and what sets its current. */
export interface LayoutPoint {
  layout: LayoutName;
  drive: LayoutDrive;
}

export const IN_AMPS: LayoutPoint = { layout: 'inrunner', drive: 'amps' };
export const OUT_AMPS: LayoutPoint = { layout: 'outrunner', drive: 'amps' };
export const IN_HEAT: LayoutPoint = { layout: 'inrunner', drive: 'heat' };
export const OUT_HEAT: LayoutPoint = { layout: 'outrunner', drive: 'heat' };
export const IN_ALL_DAY: LayoutPoint = { layout: 'inrunner', drive: 'continuous' };
export const OUT_ALL_DAY: LayoutPoint = { layout: 'outrunner', drive: 'continuous' };
export const RING_IN: LayoutPoint = { layout: 'ring_inrunner', drive: 'heat' };
export const RING_OUT: LayoutPoint = { layout: 'ring_outrunner', drive: 'heat' };
export const ALL_POINTS: readonly LayoutPoint[] = [
  IN_AMPS, OUT_AMPS, IN_HEAT, OUT_HEAT, IN_ALL_DAY, OUT_ALL_DAY, RING_IN, RING_OUT,
];
export const FIXED_A = 5;
export const HEAT_W = 10;
export const RING_HOLE_MM = 80;
/** A gear ratio for showing what a gearbox does to the rotor's inertia. */
export const EXAMPLE_GEAR_RATIO = 10;

export const pointKey = (point: LayoutPoint): string => `${point.layout}:${point.drive}`;

const LAYOUT_NAMES: Record<LayoutName, string> = {
  inrunner: 'Inrunner',
  outrunner: 'Outrunner',
  ring_inrunner: 'Ring inrunner',
  ring_outrunner: 'Ring outrunner',
};
export const layoutName = (layout: LayoutName): string => LAYOUT_NAMES[layout];

/**
 * The solves a panel's text and readings use. A reopened lesson asks for
 * these alone, not for every point it has earned.
 */
export const PANEL_READINGS: Record<'design' | 'mesh' | 'solve' | 'heat' | 'ring' | 'check', readonly LayoutPoint[]> = {
  design: [IN_AMPS, OUT_AMPS],
  mesh: [IN_AMPS, OUT_AMPS, IN_HEAT, OUT_HEAT],
  solve: [IN_HEAT, OUT_HEAT],
  heat: [IN_HEAT, OUT_HEAT, IN_ALL_DAY, OUT_ALL_DAY],
  ring: [IN_HEAT, OUT_HEAT, RING_IN, RING_OUT],
  check: [],
};

/**
 * Km with the copper hot, in N·m/√W: torque ÷ √(heat shed). The all-day
 * solve's heat is taken with the winding at its limit, so this is the Km
 * that sets continuous torque, lower than the 20 °C figure.
 */
export function hotKm(torqueNm: number, heatShedW: number): number {
  return torqueNm / Math.sqrt(heatShedW);
}

/**
 * The heat one motor needs for the same torque as another, as a share of the
 * other's: heat goes with torque squared at the same Km.
 */
export function heatForSameTorque(leaderTorqueNm: number, otherTorqueNm: number): number {
  return (otherTorqueNm / leaderTorqueNm) ** 2;
}

/** Change from one reading to another, in percent of the first. */
export function percentChange(from: number, to: number): number {
  return ((to - from) / from) * 100;
}

/** How fast a torque spins a rotor up, in rad/s²: torque ÷ inertia. */
export function accelerationRadPerS2(torqueNm: number, inertiaKgM2: number): number {
  return torqueNm / inertiaKgM2;
}

/** The rotor's inertia as the joint feels it through a gearbox: inertia × ratio². */
export function reflectedInertiaKgM2(inertiaKgM2: number, gearRatio: number): number {
  return inertiaKgM2 * gearRatio * gearRatio;
}

/** kg·m² to kg·cm², the size these rotors are easier to read in. */
export const toKgCm2 = (inertiaKgM2: number): number => inertiaKgM2 * 1e4;

export type LeverPrediction = 'same' | 'third' | 'double';
export const LEVER_PREDICTIONS: readonly LeverPrediction[] = ['same', 'third', 'double'];
export const CORRECT_LEVER_PREDICTION: LeverPrediction = 'third';

export type Winner = 'outrunner' | 'equal' | 'inrunner';
export const WINNERS: readonly Winner[] = ['outrunner', 'equal', 'inrunner'];
export const CORRECT_COPPER_PREDICTION: Winner = 'equal';
export const CORRECT_HEAT_PREDICTION: Winner = 'inrunner';
export const CORRECT_RING_PREDICTION: Winner = 'equal';

export type SpinPrediction = 'same' | 'half-more' | 'triple';
export const SPIN_PREDICTIONS: readonly SpinPrediction[] = ['same', 'half-more', 'triple'];
export const CORRECT_SPIN_PREDICTION: SpinPrediction = 'triple';

export interface LayoutsLabProgress {
  leverPrediction: LeverPrediction | null;
  copperPrediction: Winner | null;
  spinPrediction: SpinPrediction | null;
  heatPrediction: Winner | null;
  ringPrediction: Winner | null;
  /** Keys of the points whose solve has been earned, in the order earned. */
  solved: string[];
}

export const createLayoutsLabProgress = (): LayoutsLabProgress => ({
  leverPrediction: null,
  copperPrediction: null,
  spinPrediction: null,
  heatPrediction: null,
  ringPrediction: null,
  solved: [],
});

export const completedLayoutsLabProgress = (): LayoutsLabProgress => ({
  leverPrediction: CORRECT_LEVER_PREDICTION,
  copperPrediction: CORRECT_COPPER_PREDICTION,
  spinPrediction: CORRECT_SPIN_PREDICTION,
  heatPrediction: CORRECT_HEAT_PREDICTION,
  ringPrediction: CORRECT_RING_PREDICTION,
  solved: ALL_POINTS.map(pointKey),
});

export const hasSolved = (progress: LayoutsLabProgress, point: LayoutPoint): boolean => (
  progress.solved.includes(pointKey(point))
);
const bothSolved = (progress: LayoutsLabProgress, a: LayoutPoint, b: LayoutPoint): boolean => (
  hasSolved(progress, a) && hasSolved(progress, b)
);

/** Lab 1: torque at the same current predicted, then both layouts solved at 5 A. */
export function leverComplete(progress: LayoutsLabProgress): boolean {
  return progress.leverPrediction !== null && bothSolved(progress, IN_AMPS, OUT_AMPS);
}

/** Lab 2: torque at the same heat predicted, then both solved at 10 W. */
export function copperComplete(progress: LayoutsLabProgress): boolean {
  return leverComplete(progress) && progress.copperPrediction !== null && bothSolved(progress, IN_HEAT, OUT_HEAT);
}

/** Lab 3: the two rotors' inertia compared. */
export function spinComplete(progress: LayoutsLabProgress): boolean {
  return copperComplete(progress) && progress.spinPrediction !== null;
}

/** Lab 4: the all-day torque with a fan predicted, then found for both. */
export function heatComplete(progress: LayoutsLabProgress): boolean {
  return spinComplete(progress) && progress.heatPrediction !== null && bothSolved(progress, IN_ALL_DAY, OUT_ALL_DAY);
}

/** Lab 5: the two thin rings predicted, then solved. */
export function ringComplete(progress: LayoutsLabProgress): boolean {
  return heatComplete(progress) && progress.ringPrediction !== null && bothSolved(progress, RING_IN, RING_OUT);
}

export const layoutsLabComplete = ringComplete;

/** Whether a point's solve may be asked for yet. */
export function canSolve(progress: LayoutsLabProgress, point: LayoutPoint): boolean {
  const key = pointKey(point);
  if (key === pointKey(IN_AMPS) || key === pointKey(OUT_AMPS)) return progress.leverPrediction !== null;
  if (key === pointKey(IN_HEAT) || key === pointKey(OUT_HEAT)) {
    return leverComplete(progress) && progress.copperPrediction !== null;
  }
  if (key === pointKey(IN_ALL_DAY) || key === pointKey(OUT_ALL_DAY)) {
    return spinComplete(progress) && progress.heatPrediction !== null;
  }
  if (key === pointKey(RING_IN) || key === pointKey(RING_OUT)) {
    return heatComplete(progress) && progress.ringPrediction !== null;
  }
  return false;
}

export type LayoutsLabAction =
  | { type: 'predict-lever'; prediction: LeverPrediction }
  | { type: 'predict-copper'; prediction: Winner }
  | { type: 'predict-spin'; prediction: SpinPrediction }
  | { type: 'predict-heat'; prediction: Winner }
  | { type: 'predict-ring'; prediction: Winner }
  | { type: 'solved'; point: LayoutPoint }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions may be revised. */
export function layoutsLabReducer(progress: LayoutsLabProgress, action: LayoutsLabAction): LayoutsLabProgress {
  switch (action.type) {
    case 'reset':
      return createLayoutsLabProgress();
    case 'predict-lever':
      if (!LEVER_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, leverPrediction: action.prediction };
    case 'predict-copper':
      if (!leverComplete(progress)) return progress;
      if (!WINNERS.includes(action.prediction)) return progress;
      return { ...progress, copperPrediction: action.prediction };
    case 'predict-spin':
      if (!copperComplete(progress)) return progress;
      if (!SPIN_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, spinPrediction: action.prediction };
    case 'predict-heat':
      if (!spinComplete(progress)) return progress;
      if (!WINNERS.includes(action.prediction)) return progress;
      return { ...progress, heatPrediction: action.prediction };
    case 'predict-ring':
      if (!heatComplete(progress)) return progress;
      if (!WINNERS.includes(action.prediction)) return progress;
      return { ...progress, ringPrediction: action.prediction };
    case 'solved':
      if (!canSolve(progress, action.point) || hasSolved(progress, action.point)) return progress;
      return { ...progress, solved: [...progress.solved, pointKey(action.point)] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredLayoutsProgress(value: unknown): LayoutsLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof LayoutsLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  const known = ALL_POINTS.map(pointKey);
  return {
    leverPrediction: oneOf(LEVER_PREDICTIONS, stored.leverPrediction),
    copperPrediction: oneOf(WINNERS, stored.copperPrediction),
    spinPrediction: oneOf(SPIN_PREDICTIONS, stored.spinPrediction),
    heatPrediction: oneOf(WINNERS, stored.heatPrediction),
    ringPrediction: oneOf(WINNERS, stored.ringPrediction),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && known.includes(key))
      : [],
  };
}
