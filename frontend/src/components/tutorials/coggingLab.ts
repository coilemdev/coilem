/**
 * Lesson 19: cogging, kept apart from the page so it can be tested without a
 * browser.
 *
 * With no current at all, the magnets still pull on the stator's teeth, and
 * as the rotor turns that pull pushes it back, then forward, once for every
 * notch. The lesson reads that torque and shrinks it three ways: more poles,
 * a tuned magnet width, and a twist along the rotor.
 */

/** One rotor in the 12-slot stator: its pole count and magnet width in percent of the pole pitch. */
export interface CoggingRotor {
  poles: number;
  arc: number;
}

export const SLOTS = 12;
export const EIGHT: CoggingRotor = { poles: 8, arc: 74 };
export const TEN: CoggingRotor = { poles: 10, arc: 74 };
export const FOURTEEN: CoggingRotor = { poles: 14, arc: 74 };
export const WIDE: CoggingRotor = { poles: 8, arc: 85 };
export const TUNED: CoggingRotor = { poles: 8, arc: 70 };
export const ALL_ROTORS: readonly CoggingRotor[] = [EIGHT, TEN, FOURTEEN, WIDE, TUNED];
/** The loaded solves of the last exercise, by pole count. */
export const LOADED_POLES = [8, 14] as const;
export const HEAT_W = 10;
/**
 * The 8-pole motor's average torque at HEAT_W of copper heat, from Lesson 17's
 * solve. The Feel prediction is asked against it before this lesson has driven
 * the motor; once the motor is driven, the lesson reads its own solve instead.
 */
export const DRIVEN_NM = 2.72;
export const EXAMPLE_GEAR_RATIO = 10;

export const rotorKey = (rotor: CoggingRotor): string => `${rotor.poles}:${rotor.arc}`;
export const loadedKey = (poles: number): string => `load:${poles}`;
/** The solves every exercise needs. */
export const LAB_KEYS: readonly string[] = [...ALL_ROTORS.map(rotorKey), ...LOADED_POLES.map(loadedKey)];
/** The 8-pole motor driven with its magnets skewed: an extra after the last exercise, in the order solved. */
export const SKEW_LOADS = ['none', 'stepped', 'full', 'half'] as const;
export type SkewLoad = typeof SKEW_LOADS[number];
export const skewLoadKey = (skew: SkewLoad): string => `skewload:${skew}`;
export const SKEW_LOAD_KEYS: readonly string[] = SKEW_LOADS.map(skewLoadKey);
export const ALL_KEYS: readonly string[] = [...LAB_KEYS, ...SKEW_LOAD_KEYS];

export function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

/** Notches in one turn: the smallest number both the slot and pole counts divide. */
export function notchesPerTurn(slots: number, poles: number): number {
  return (slots * poles) / greatestCommonDivisor(slots, poles);
}

/** Which steps the lesson goes through after the Width step, in order. */
export const AFTER_WIDTH = ['skew', 'load', 'check'] as const;
export type AfterWidth = typeof AFTER_WIDTH[number];
/** A stored after-Width panel read back from the tab, or null when it is not one. */
export const readStoredAfterWidth = (value: unknown): AfterWidth | null => (
  (AFTER_WIDTH as readonly unknown[]).includes(value) ? value as AfterWidth : null
);

/** Largest value minus smallest. */
export function peakToPeak(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.max(...values) - Math.min(...values);
}

/**
 * The cogging curve of a rotor whose magnets are twisted along its length.
 *
 * `curve` is one notch of torque at equal steps, without the repeated end
 * point. Each point of the twisted rotor's curve is the average of the
 * straight rotor's curve over the part of a notch the twist spans. A twist of
 * one whole notch averages over the whole curve, leaving only its mean.
 */
export function skewedCurve(curve: readonly number[], notchFraction: number): number[] {
  const count = curve.length;
  if (count === 0 || notchFraction <= 0) return [...curve];
  const at = (position: number) => {
    const wrapped = ((position % count) + count) % count;
    const low = Math.floor(wrapped);
    const share = wrapped - low;
    return curve[low] * (1 - share) + curve[(low + 1) % count] * share;
  };
  const span = notchFraction * count;
  // Sample finely: the average of a periodic curve over a span.
  const samples = Math.max(8, Math.ceil(span * 8));
  return curve.map((_, index) => {
    let total = 0;
    for (let step = 0; step < samples; step += 1) total += at(index + (span * (step + 0.5)) / samples);
    return total / samples;
  });
}

/**
 * The share of the motor's torque a twist keeps: sin(x) ÷ x, where x is half
 * the twist in electrical radians. The twist smears the working field too.
 */
export function skewTorqueFactor(notchFraction: number, notchElecDeg: number): number {
  const half = (notchFraction * notchElecDeg * Math.PI) / 180 / 2;
  return half === 0 ? 1 : Math.sin(half) / half;
}

/**
 * The cogging curve of a rotor whose magnets are cut into `steps` straight
 * pieces along its length, each turned a little further round than the last,
 * so the pieces together cover `notchFraction` of a notch. Each piece cogs
 * like the straight rotor, shifted by its own offset; the rotor feels their
 * average.
 */
export function steppedSkewCurve(curve: readonly number[], notchFraction: number, steps: number): number[] {
  const count = curve.length;
  if (count === 0 || notchFraction <= 0 || steps <= 1) return [...curve];
  const at = (position: number) => {
    const wrapped = ((position % count) + count) % count;
    const low = Math.floor(wrapped);
    const share = wrapped - low;
    return curve[low] * (1 - share) + curve[(low + 1) % count] * share;
  };
  const offset = (notchFraction * count) / steps;
  return curve.map((_, index) => {
    let total = 0;
    for (let piece = 0; piece < steps; piece += 1) total += at(index + piece * offset);
    return total / steps;
  });
}

/**
 * The share of the motor's torque a stepped twist keeps:
 * sin(N·d/2) ÷ (N·sin(d/2)), where d is the turn between neighboring pieces
 * in electrical radians and N is the number of pieces.
 */
export function steppedSkewTorqueFactor(notchFraction: number, notchElecDeg: number, steps: number): number {
  if (notchFraction <= 0 || steps <= 1) return 1;
  const between = (notchFraction * notchElecDeg * Math.PI) / 180 / steps;
  return Math.sin((steps * between) / 2) / (steps * Math.sin(between / 2));
}

/** The swing with no current, as a share of the torque the motor makes when driven. */
export type FeelPrediction = 'percent' | 'tenth' | 'half';
export const FEEL_PREDICTIONS: readonly FeelPrediction[] = ['percent', 'tenth', 'half'];
export const CORRECT_FEEL_PREDICTION: FeelPrediction = 'half';

export type PolesPrediction = 'same' | 'half' | 'tenth';
export const POLES_PREDICTIONS: readonly PolesPrediction[] = ['same', 'half', 'tenth'];
export const CORRECT_POLES_PREDICTION: PolesPrediction = 'tenth';

export type WidthPrediction = 'less' | 'same' | 'more';
export const WIDTH_PREDICTIONS: readonly WidthPrediction[] = ['less', 'same', 'more'];
export const CORRECT_WIDTH_PREDICTION: WidthPrediction = 'more';

export type SkewPrediction = 'same' | 'half' | 'gone';
export const SKEW_PREDICTIONS: readonly SkewPrediction[] = ['same', 'half', 'gone'];
export const CORRECT_SKEW_PREDICTION: SkewPrediction = 'gone';

export type LoadPrediction = 'hides' | 'same' | 'adds';
export const LOAD_PREDICTIONS: readonly LoadPrediction[] = ['hides', 'same', 'adds'];
export const CORRECT_LOAD_PREDICTION: LoadPrediction = 'same';

export interface CoggingLabProgress {
  feelPrediction: FeelPrediction | null;
  polesPrediction: PolesPrediction | null;
  widthPrediction: WidthPrediction | null;
  skewPrediction: SkewPrediction | null;
  /** The rotor has been twisted by one whole notch. */
  skewTried: boolean;
  loadPrediction: LoadPrediction | null;
  /** Keys of the solves that have been earned, in the order earned. */
  solved: string[];
}

export const createCoggingLabProgress = (): CoggingLabProgress => ({
  feelPrediction: null,
  polesPrediction: null,
  widthPrediction: null,
  skewPrediction: null,
  skewTried: false,
  loadPrediction: null,
  solved: [],
});

export const completedCoggingLabProgress = (): CoggingLabProgress => ({
  feelPrediction: CORRECT_FEEL_PREDICTION,
  polesPrediction: CORRECT_POLES_PREDICTION,
  widthPrediction: CORRECT_WIDTH_PREDICTION,
  skewPrediction: CORRECT_SKEW_PREDICTION,
  skewTried: true,
  loadPrediction: CORRECT_LOAD_PREDICTION,
  // The skew-under-load extra is left for the learner to ask for.
  solved: [...LAB_KEYS],
});

export const hasSolved = (progress: CoggingLabProgress, key: string): boolean => progress.solved.includes(key);

/** Lab 1: turning the dead motor predicted, then the 8-pole rotor solved. */
export function feelComplete(progress: CoggingLabProgress): boolean {
  return progress.feelPrediction !== null && hasSolved(progress, rotorKey(EIGHT));
}

/** Lab 2: more poles predicted, then the 10- and 14-pole rotors solved. */
export function polesComplete(progress: CoggingLabProgress): boolean {
  return feelComplete(progress) && progress.polesPrediction !== null
    && hasSolved(progress, rotorKey(TEN)) && hasSolved(progress, rotorKey(FOURTEEN));
}

/** Lab 3: wider magnets predicted, then the wide and the tuned rotors solved. */
export function widthComplete(progress: CoggingLabProgress): boolean {
  return polesComplete(progress) && progress.widthPrediction !== null
    && hasSolved(progress, rotorKey(WIDE)) && hasSolved(progress, rotorKey(TUNED));
}

/** Lab 4: a twist of one notch predicted, then tried. */
export function skewComplete(progress: CoggingLabProgress): boolean {
  return widthComplete(progress) && progress.skewPrediction !== null && progress.skewTried;
}

/** Lab 5: the swing under load predicted, then both motors driven. */
export function loadComplete(progress: CoggingLabProgress): boolean {
  return skewComplete(progress) && progress.loadPrediction !== null
    && LOADED_POLES.every((poles) => hasSolved(progress, loadedKey(poles)));
}

export const coggingLabComplete = loadComplete;

/** Whether a solve may be asked for yet. */
export function canSolve(progress: CoggingLabProgress, key: string): boolean {
  if (key === rotorKey(EIGHT)) return progress.feelPrediction !== null;
  if (key === rotorKey(TEN) || key === rotorKey(FOURTEEN)) {
    return feelComplete(progress) && progress.polesPrediction !== null;
  }
  if (key === rotorKey(WIDE) || key === rotorKey(TUNED)) {
    return polesComplete(progress) && progress.widthPrediction !== null;
  }
  if (LOADED_POLES.some((poles) => loadedKey(poles) === key)) {
    return skewComplete(progress) && progress.loadPrediction !== null;
  }
  if (SKEW_LOAD_KEYS.includes(key)) return loadComplete(progress);
  return false;
}

export type CoggingLabAction =
  | { type: 'predict-feel'; prediction: FeelPrediction }
  | { type: 'predict-poles'; prediction: PolesPrediction }
  | { type: 'predict-width'; prediction: WidthPrediction }
  | { type: 'predict-skew'; prediction: SkewPrediction }
  | { type: 'skew-tried' }
  | { type: 'predict-load'; prediction: LoadPrediction }
  | { type: 'solved'; key: string }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions may be revised. */
export function coggingLabReducer(progress: CoggingLabProgress, action: CoggingLabAction): CoggingLabProgress {
  switch (action.type) {
    case 'reset':
      return createCoggingLabProgress();
    case 'predict-feel':
      if (!FEEL_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, feelPrediction: action.prediction };
    case 'predict-poles':
      if (!feelComplete(progress)) return progress;
      if (!POLES_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, polesPrediction: action.prediction };
    case 'predict-width':
      if (!polesComplete(progress)) return progress;
      if (!WIDTH_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, widthPrediction: action.prediction };
    case 'predict-skew':
      if (!widthComplete(progress)) return progress;
      if (!SKEW_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, skewPrediction: action.prediction };
    case 'skew-tried':
      if (progress.skewPrediction === null || progress.skewTried) return progress;
      return { ...progress, skewTried: true };
    case 'predict-load':
      if (!skewComplete(progress)) return progress;
      if (!LOAD_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, loadPrediction: action.prediction };
    case 'solved':
      if (!canSolve(progress, action.key) || hasSolved(progress, action.key)) return progress;
      return { ...progress, solved: [...progress.solved, action.key] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredCoggingProgress(value: unknown): CoggingLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof CoggingLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  return {
    feelPrediction: oneOf(FEEL_PREDICTIONS, stored.feelPrediction),
    polesPrediction: oneOf(POLES_PREDICTIONS, stored.polesPrediction),
    widthPrediction: oneOf(WIDTH_PREDICTIONS, stored.widthPrediction),
    skewPrediction: oneOf(SKEW_PREDICTIONS, stored.skewPrediction),
    skewTried: stored.skewTried === true,
    loadPrediction: oneOf(LOAD_PREDICTIONS, stored.loadPrediction),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && ALL_KEYS.includes(key))
      : [],
  };
}
