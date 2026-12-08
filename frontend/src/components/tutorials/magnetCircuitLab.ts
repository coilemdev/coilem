/**
 * Lesson 14: what sets the field in the gap, kept apart from the page so it
 * can be tested without a browser.
 *
 * A magnet's flux travels a loop: through the magnet, across the gap, round
 * the stator's back iron and back. The lesson changes one part of that loop
 * at a time on the 2p/6s motor and reads the torque at the same 5 A.
 */

import { copperLossW, motorConstantKm } from './motorConstantKmLab';

export type MagnetGrade = 'N42' | 'N52';

/** One build of the motor: airgap, magnet thickness and back iron in mm, and the magnet grade. */
export interface MagnetCircuitVariant {
  gap: number;
  magnet: number;
  grade: MagnetGrade;
  iron: number;
}

export const DRIVE_CURRENT_A = 5;
export const BASE: MagnetCircuitVariant = { gap: 1, magnet: 4, grade: 'N42', iron: 12 };
export const WIDE_GAP: MagnetCircuitVariant = { ...BASE, gap: 2 };
export const TIGHT_GAP: MagnetCircuitVariant = { ...BASE, gap: 0.5 };
export const THICK_MAGNET: MagnetCircuitVariant = { ...BASE, magnet: 8 };
export const THIN_MAGNET: MagnetCircuitVariant = { ...BASE, magnet: 2 };
export const STRONG_GRADE: MagnetCircuitVariant = { ...BASE, grade: 'N52' };
export const THICK_IRON: MagnetCircuitVariant = { ...BASE, iron: 18 };
export const THIN_IRON: MagnetCircuitVariant = { ...BASE, iron: 9 };
export const MID_IRON: MagnetCircuitVariant = { ...BASE, iron: 15 };
/** The back irons of the last exercise, thinnest first. */
export const IRON_VARIANTS = [THIN_IRON, BASE, MID_IRON, THICK_IRON] as const;
export const ALL_VARIANTS = [
  BASE, WIDE_GAP, TIGHT_GAP, THICK_MAGNET, THIN_MAGNET, STRONG_GRADE, THICK_IRON, THIN_IRON, MID_IRON,
] as const;

/** The rated strength (remanence) of each grade, in tesla. */
export const GRADE_RATING_T: Record<MagnetGrade, number> = { N42: 1.315, N52: 1.45 };

export const variantKey = (variant: MagnetCircuitVariant): string => (
  `${variant.gap}:${variant.magnet}:${variant.grade}:${variant.iron}`
);

/** Change from one reading to another, in percent of the first. */
export function percentChange(from: number, to: number): number {
  return ((to - from) / from) * 100;
}

/**
 * The rough rule for the share of a magnet's rating that reaches the gap,
 * when the steel carries flux for free: magnet ÷ (magnet + gap). Magnet
 * material is about as hard for flux to cross as air.
 */
export function magnetShare(magnetMm: number, gapMm: number): number {
  return magnetMm / (magnetMm + gapMm);
}

/** Km of a build from its torque at the lesson's current and its phase resistance. */
export function variantKm(torqueNm: number, phaseResistanceOhm: number): number {
  return motorConstantKm(torqueNm, copperLossW(DRIVE_CURRENT_A, phaseResistanceOhm));
}

export type FieldPrediction = 'full' | 'half' | 'more';
export const FIELD_PREDICTIONS: readonly FieldPrediction[] = ['full', 'half', 'more'];
export const CORRECT_FIELD_PREDICTION: FieldPrediction = 'half';

export type GapPrediction = 'halves' | 'little' | 'same';
export const GAP_PREDICTIONS: readonly GapPrediction[] = ['halves', 'little', 'same'];
export const CORRECT_GAP_PREDICTION: GapPrediction = 'little';

export type MagnetPrediction = 'double' | 'tenth' | 'same';
export const MAGNET_PREDICTIONS: readonly MagnetPrediction[] = ['double', 'tenth', 'same'];
export const CORRECT_MAGNET_PREDICTION: MagnetPrediction = 'tenth';

export type GradePrediction = 'ten' | 'three' | 'twenty';
export const GRADE_PREDICTIONS: readonly GradePrediction[] = ['ten', 'three', 'twenty'];
export const CORRECT_GRADE_PREDICTION: GradePrediction = 'three';

export type BalancePrediction = 'higher' | 'same' | 'lower';
export const BALANCE_PREDICTIONS: readonly BalancePrediction[] = ['higher', 'same', 'lower'];
export const CORRECT_BALANCE_PREDICTION: BalancePrediction = 'lower';

export interface MagnetCircuitLabProgress {
  fieldPrediction: FieldPrediction | null;
  gapPrediction: GapPrediction | null;
  magnetPrediction: MagnetPrediction | null;
  gradePrediction: GradePrediction | null;
  balancePrediction: BalancePrediction | null;
  /** Keys of the builds whose solve has been earned, in the order earned. */
  solved: string[];
}

export const createMagnetCircuitLabProgress = (): MagnetCircuitLabProgress => ({
  fieldPrediction: null,
  gapPrediction: null,
  magnetPrediction: null,
  gradePrediction: null,
  balancePrediction: null,
  solved: [],
});

export const completedMagnetCircuitLabProgress = (): MagnetCircuitLabProgress => ({
  fieldPrediction: CORRECT_FIELD_PREDICTION,
  gapPrediction: CORRECT_GAP_PREDICTION,
  magnetPrediction: CORRECT_MAGNET_PREDICTION,
  gradePrediction: CORRECT_GRADE_PREDICTION,
  balancePrediction: CORRECT_BALANCE_PREDICTION,
  solved: ALL_VARIANTS.map(variantKey),
});

export const hasSolved = (progress: MagnetCircuitLabProgress, variant: MagnetCircuitVariant): boolean => (
  progress.solved.includes(variantKey(variant))
);

/** Lab 1: the gap field predicted, then the motor solved as built. */
export function loopComplete(progress: MagnetCircuitLabProgress): boolean {
  return progress.fieldPrediction !== null && hasSolved(progress, BASE);
}

/** Lab 2: twice the gap predicted, then the wider and the tighter gap both solved. */
export function gapComplete(progress: MagnetCircuitLabProgress): boolean {
  return loopComplete(progress) && progress.gapPrediction !== null
    && hasSolved(progress, WIDE_GAP) && hasSolved(progress, TIGHT_GAP);
}

/** Lab 3: twice the magnet predicted, then the thicker and the thinner magnet both solved. */
export function magnetComplete(progress: MagnetCircuitLabProgress): boolean {
  return gapComplete(progress) && progress.magnetPrediction !== null
    && hasSolved(progress, THICK_MAGNET) && hasSolved(progress, THIN_MAGNET);
}

/** Lab 4: the stronger grade predicted and solved, then the back iron thickened. */
export function gradeComplete(progress: MagnetCircuitLabProgress): boolean {
  return magnetComplete(progress) && progress.gradePrediction !== null
    && hasSolved(progress, STRONG_GRADE) && hasSolved(progress, THICK_IRON);
}

/** Lab 5: Km of the thick back iron predicted, then the other two back irons solved. */
export function balanceComplete(progress: MagnetCircuitLabProgress): boolean {
  return gradeComplete(progress) && progress.balancePrediction !== null
    && hasSolved(progress, THIN_IRON) && hasSolved(progress, MID_IRON);
}

export const magnetCircuitLabComplete = balanceComplete;

/** Whether a build's solve may be asked for yet. */
export function canSolve(progress: MagnetCircuitLabProgress, variant: MagnetCircuitVariant): boolean {
  const key = variantKey(variant);
  if (key === variantKey(BASE)) return progress.fieldPrediction !== null;
  if (key === variantKey(WIDE_GAP) || key === variantKey(TIGHT_GAP)) {
    return loopComplete(progress) && progress.gapPrediction !== null;
  }
  if (key === variantKey(THICK_MAGNET) || key === variantKey(THIN_MAGNET)) {
    return gapComplete(progress) && progress.magnetPrediction !== null;
  }
  if (key === variantKey(STRONG_GRADE)) return magnetComplete(progress) && progress.gradePrediction !== null;
  if (key === variantKey(THICK_IRON)) return hasSolved(progress, STRONG_GRADE);
  if (key === variantKey(THIN_IRON) || key === variantKey(MID_IRON)) {
    return gradeComplete(progress) && progress.balancePrediction !== null;
  }
  return false;
}

export type MagnetCircuitLabAction =
  | { type: 'predict-field'; prediction: FieldPrediction }
  | { type: 'predict-gap'; prediction: GapPrediction }
  | { type: 'predict-magnet'; prediction: MagnetPrediction }
  | { type: 'predict-grade'; prediction: GradePrediction }
  | { type: 'predict-balance'; prediction: BalancePrediction }
  | { type: 'solved'; variant: MagnetCircuitVariant }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions may be revised. */
export function magnetCircuitLabReducer(
  progress: MagnetCircuitLabProgress,
  action: MagnetCircuitLabAction,
): MagnetCircuitLabProgress {
  switch (action.type) {
    case 'reset':
      return createMagnetCircuitLabProgress();
    case 'predict-field':
      if (!FIELD_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, fieldPrediction: action.prediction };
    case 'predict-gap':
      if (!loopComplete(progress)) return progress;
      if (!GAP_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, gapPrediction: action.prediction };
    case 'predict-magnet':
      if (!gapComplete(progress)) return progress;
      if (!MAGNET_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, magnetPrediction: action.prediction };
    case 'predict-grade':
      if (!magnetComplete(progress)) return progress;
      if (!GRADE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, gradePrediction: action.prediction };
    case 'predict-balance':
      if (!gradeComplete(progress)) return progress;
      if (!BALANCE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, balancePrediction: action.prediction };
    case 'solved': {
      if (!canSolve(progress, action.variant) || hasSolved(progress, action.variant)) return progress;
      return { ...progress, solved: [...progress.solved, variantKey(action.variant)] };
    }
    default:
      return progress;
  }
}

/**
 * The build with the highest Km among those given, or null until every one
 * has a Km: the best of a set is only known once the whole set is read.
 */
export function bestKmVariant(
  entries: ReadonlyArray<{ variant: MagnetCircuitVariant; km: number | null }>,
): MagnetCircuitVariant | null {
  if (entries.length === 0 || entries.some((entry) => entry.km === null)) return null;
  return entries.reduce((best, entry) => ((entry.km as number) > (best.km as number) ? entry : best)).variant;
}

/**
 * The earned builds among those a step shows. A reopened lesson asks the
 * solver again only for these, not for every build it has earned.
 */
export function earnedOnShow(
  progress: MagnetCircuitLabProgress,
  onShow: readonly MagnetCircuitVariant[],
): MagnetCircuitVariant[] {
  return onShow.filter((variant) => hasSolved(progress, variant));
}

/** The step after Magnet that a student was on, read back from the tab. */
export function readStoredAfterMagnet(value: unknown): 'grade' | 'balance' | 'check' | null {
  return value === 'grade' || value === 'balance' || value === 'check' ? value : null;
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredMagnetCircuitProgress(value: unknown): MagnetCircuitLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof MagnetCircuitLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  const known = ALL_VARIANTS.map(variantKey);
  return {
    fieldPrediction: oneOf(FIELD_PREDICTIONS, stored.fieldPrediction),
    gapPrediction: oneOf(GAP_PREDICTIONS, stored.gapPrediction),
    magnetPrediction: oneOf(MAGNET_PREDICTIONS, stored.magnetPrediction),
    gradePrediction: oneOf(GRADE_PREDICTIONS, stored.gradePrediction),
    balancePrediction: oneOf(BALANCE_PREDICTIONS, stored.balancePrediction),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && known.includes(key))
      : [],
  };
}
