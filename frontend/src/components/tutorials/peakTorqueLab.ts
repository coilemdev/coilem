/**
 * Lesson 15: peak torque, kept apart from the page so it can be tested
 * without a browser.
 *
 * A burst asks a motor for many times its everyday torque. The torque
 * follows the current less and less as the steel fills, while the copper heat
 * climbs with the square of the current, so a burst runs on a budget of heat
 * the copper can soak up.
 */

import { copperLossW, motorConstantKm } from './motorConstantKmLab';

/** One solve: a back iron in mm and an rms phase current in amps. */
export interface PeakPoint {
  iron: number;
  amps: number;
}

export const BASE_IRON_MM = 12;
export const THICK_IRON_MM = 18;
export const RATED_A = 5;
export const BURST_A = 40;
export const EXTREME_A = 80;
export const FILL_IN_A = [20, 60] as const;
export const CURRENTS_A = [5, 20, 40, 60, 80] as const;

export const RATED: PeakPoint = { iron: BASE_IRON_MM, amps: RATED_A };
export const BURST: PeakPoint = { iron: BASE_IRON_MM, amps: BURST_A };
export const EXTREME: PeakPoint = { iron: BASE_IRON_MM, amps: EXTREME_A };
export const FILL_INS: readonly PeakPoint[] = FILL_IN_A.map((amps) => ({ iron: BASE_IRON_MM, amps }));
export const THICK_EXTREME: PeakPoint = { iron: THICK_IRON_MM, amps: EXTREME_A };
/** The thick motor at the everyday load: the start of its own straight line. */
export const THICK_RATED: PeakPoint = { iron: THICK_IRON_MM, amps: RATED_A };
/** The Steel step's solves: the thick motor at 80 A, then at 5 A for its own Kt. */
export const STEEL_POINTS: readonly PeakPoint[] = [THICK_EXTREME, THICK_RATED];
/** The knee joint of the last exercise. */
export const JOB = { torqueNm: 9, seconds: 3, controllerA: 60 } as const;
export const THIN_JOB: PeakPoint = { iron: BASE_IRON_MM, amps: JOB.controllerA };
export const THICK_JOB: PeakPoint = { iron: THICK_IRON_MM, amps: JOB.controllerA };
export const ALL_POINTS: readonly PeakPoint[] = [RATED, BURST, EXTREME, ...FILL_INS, THICK_EXTREME, THICK_RATED, THICK_JOB];

export const pointKey = (point: PeakPoint): string => `${point.iron}:${point.amps}`;

/** Copper warms about 385 J for each kilogram and each degree. */
export const COPPER_HEAT_CAPACITY_J_PER_KG_K = 385;
/**
 * Where a burst starts: the copper of a joint that has been holding its
 * everyday 5 A load in still air sits at about 40 °C.
 */
export const BURST_START_C = 40;
/** Where a burst must stop: the copper limit Lesson 16 explains (class F, 155 °C, less 15 °C in hand). */
export const COPPER_LIMIT_C = 140;
/** The burst's budget of temperature: from the everyday load's 40 °C to the 140 °C limit. */
export const TEMPERATURE_RISE_K = COPPER_LIMIT_C - BURST_START_C;
/** Copper resists about 0.393% more for each degree it warms. */
export const COPPER_RESISTANCE_RISE_PER_K = 0.00393;

/** How much more copper resists at a temperature than at 20 °C, in percent. */
export function hotResistanceRisePct(temperatureC: number): number {
  return COPPER_RESISTANCE_RISE_PER_K * (temperatureC - 20) * 100;
}

/** The heat the winding can soak up before it is too hot, in joules. */
export function heatBudgetJ(copperMassKg: number): number {
  return copperMassKg * COPPER_HEAT_CAPACITY_J_PER_KG_K * TEMPERATURE_RISE_K;
}

/** How long a burst lasts when all its copper heat stays in the copper, in seconds. */
export function burstSeconds(copperMassKg: number, heatW: number): number {
  return heatBudgetJ(copperMassKg) / heatW;
}

/** Copper heat of one operating point, in watts. */
export function pointHeatW(amps: number, phaseResistanceOhm: number): number {
  return copperLossW(amps, phaseResistanceOhm);
}

/** Torque for the heat at one operating point: it falls as the steel fills. */
export function pointKm(torqueNm: number, amps: number, phaseResistanceOhm: number): number {
  return motorConstantKm(torqueNm, pointHeatW(amps, phaseResistanceOhm));
}

/** The torque a controller expects when it takes Kt for a constant. */
export function expectedTorqueNm(ratedKt: number, amps: number): number {
  return ratedKt * amps;
}

/** How far short of the straight line a torque falls, in percent. */
export function shortfallPct(ratedKt: number, amps: number, torqueNm: number): number {
  return (1 - torqueNm / expectedTorqueNm(ratedKt, amps)) * 100;
}

export type PushPrediction = 'eight' | 'less' | 'flat';
export const PUSH_PREDICTIONS: readonly PushPrediction[] = ['eight', 'less', 'flat'];
export const CORRECT_PUSH_PREDICTION: PushPrediction = 'less';

export type BendPrediction = 'sixteen' | 'same-loss' | 'bigger-loss';
export const BEND_PREDICTIONS: readonly BendPrediction[] = ['sixteen', 'same-loss', 'bigger-loss'];
export const CORRECT_BEND_PREDICTION: BendPrediction = 'bigger-loss';

export type TimePrediction = 'half' | 'quarter' | 'same';
export const TIME_PREDICTIONS: readonly TimePrediction[] = ['half', 'quarter', 'same'];
export const CORRECT_TIME_PREDICTION: TimePrediction = 'quarter';

export type SteelPrediction = 'more' | 'same' | 'less';
export const STEEL_PREDICTIONS: readonly SteelPrediction[] = ['more', 'same', 'less'];
export const CORRECT_STEEL_PREDICTION: SteelPrediction = 'more';

export type MotorChoice = 'thin' | 'thick';
export const MOTOR_CHOICES: readonly MotorChoice[] = ['thin', 'thick'];
export const CORRECT_MOTOR_CHOICE: MotorChoice = 'thick';

export interface PeakTorqueLabProgress {
  pushPrediction: PushPrediction | null;
  bendPrediction: BendPrediction | null;
  timePrediction: TimePrediction | null;
  /** The 80 A row of the heat table has been looked at. */
  timeSeen: boolean;
  steelPrediction: SteelPrediction | null;
  motorChoice: MotorChoice | null;
  /** Keys of the points whose solve has been earned, in the order earned. */
  solved: string[];
}

export const createPeakTorqueLabProgress = (): PeakTorqueLabProgress => ({
  pushPrediction: null,
  bendPrediction: null,
  timePrediction: null,
  timeSeen: false,
  steelPrediction: null,
  motorChoice: null,
  solved: [],
});

export const completedPeakTorqueLabProgress = (): PeakTorqueLabProgress => ({
  pushPrediction: CORRECT_PUSH_PREDICTION,
  bendPrediction: CORRECT_BEND_PREDICTION,
  timePrediction: CORRECT_TIME_PREDICTION,
  timeSeen: true,
  steelPrediction: CORRECT_STEEL_PREDICTION,
  motorChoice: CORRECT_MOTOR_CHOICE,
  solved: ALL_POINTS.map(pointKey),
});

export const hasSolved = (progress: PeakTorqueLabProgress, point: PeakPoint): boolean => (
  progress.solved.includes(pointKey(point))
);

/** Lab 1: the everyday load solved, the burst predicted, then solved. */
export function pushComplete(progress: PeakTorqueLabProgress): boolean {
  return hasSolved(progress, RATED) && progress.pushPrediction !== null && hasSolved(progress, BURST);
}

/** Lab 2: twice the burst predicted and solved, then the curve filled in. */
export function bendComplete(progress: PeakTorqueLabProgress): boolean {
  return pushComplete(progress) && progress.bendPrediction !== null && hasSolved(progress, EXTREME)
    && FILL_INS.every((point) => hasSolved(progress, point));
}

/** Lab 3: the burst time at twice the current predicted, then read. */
export function timeComplete(progress: PeakTorqueLabProgress): boolean {
  return bendComplete(progress) && progress.timePrediction !== null && progress.timeSeen;
}

/** Lab 4: the thicker back iron predicted at 80 A, then solved there and at 5 A. */
export function steelComplete(progress: PeakTorqueLabProgress): boolean {
  return timeComplete(progress) && progress.steelPrediction !== null
    && STEEL_POINTS.every((point) => hasSolved(progress, point));
}

/** Lab 5: a motor chosen for the jump, then both tested at the controller's limit. */
export function jobComplete(progress: PeakTorqueLabProgress): boolean {
  return steelComplete(progress) && progress.motorChoice !== null && hasSolved(progress, THICK_JOB);
}

export const peakTorqueLabComplete = jobComplete;

/** Whether a point's solve may be asked for yet. */
export function canSolve(progress: PeakTorqueLabProgress, point: PeakPoint): boolean {
  const key = pointKey(point);
  if (key === pointKey(RATED)) return true;
  if (key === pointKey(BURST)) return hasSolved(progress, RATED) && progress.pushPrediction !== null;
  if (key === pointKey(EXTREME)) return pushComplete(progress) && progress.bendPrediction !== null;
  if (FILL_INS.some((item) => pointKey(item) === key)) return hasSolved(progress, EXTREME);
  if (STEEL_POINTS.some((item) => pointKey(item) === key)) return timeComplete(progress) && progress.steelPrediction !== null;
  if (key === pointKey(THICK_JOB)) return steelComplete(progress) && progress.motorChoice !== null;
  return false;
}

export type PeakTorqueLabAction =
  | { type: 'predict-push'; prediction: PushPrediction }
  | { type: 'predict-bend'; prediction: BendPrediction }
  | { type: 'predict-time'; prediction: TimePrediction }
  | { type: 'time-seen' }
  | { type: 'predict-steel'; prediction: SteelPrediction }
  | { type: 'choose-motor'; choice: MotorChoice }
  | { type: 'solved'; point: PeakPoint }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions and choices may be revised. */
export function peakTorqueLabReducer(
  progress: PeakTorqueLabProgress,
  action: PeakTorqueLabAction,
): PeakTorqueLabProgress {
  switch (action.type) {
    case 'reset':
      return createPeakTorqueLabProgress();
    case 'predict-push':
      if (!hasSolved(progress, RATED)) return progress;
      if (!PUSH_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, pushPrediction: action.prediction };
    case 'predict-bend':
      if (!pushComplete(progress)) return progress;
      if (!BEND_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, bendPrediction: action.prediction };
    case 'predict-time':
      if (!bendComplete(progress)) return progress;
      if (!TIME_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, timePrediction: action.prediction };
    case 'time-seen':
      if (progress.timePrediction === null || progress.timeSeen) return progress;
      return { ...progress, timeSeen: true };
    case 'predict-steel':
      if (!timeComplete(progress)) return progress;
      if (!STEEL_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, steelPrediction: action.prediction };
    case 'choose-motor':
      if (!steelComplete(progress)) return progress;
      if (!MOTOR_CHOICES.includes(action.choice)) return progress;
      return { ...progress, motorChoice: action.choice };
    case 'solved':
      if (!canSolve(progress, action.point) || hasSolved(progress, action.point)) return progress;
      return { ...progress, solved: [...progress.solved, pointKey(action.point)] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredPeakTorqueProgress(value: unknown): PeakTorqueLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof PeakTorqueLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  const known = ALL_POINTS.map(pointKey);
  return {
    pushPrediction: oneOf(PUSH_PREDICTIONS, stored.pushPrediction),
    bendPrediction: oneOf(BEND_PREDICTIONS, stored.bendPrediction),
    timePrediction: oneOf(TIME_PREDICTIONS, stored.timePrediction),
    timeSeen: stored.timeSeen === true,
    steelPrediction: oneOf(STEEL_PREDICTIONS, stored.steelPrediction),
    motorChoice: oneOf(MOTOR_CHOICES, stored.motorChoice),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && known.includes(key))
      : [],
  };
}
