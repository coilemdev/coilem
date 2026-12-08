/**
 * Lesson 16: continuous torque, kept apart from the page so it can be tested
 * without a browser.
 *
 * A load held all day turns every watt into copper heat, and that heat has to
 * leave as fast as it is made: through the slot, the steel and the housing to
 * the air. The part that is hardest to cross has the biggest temperature
 * drop, and it is the one worth improving.
 */

import { copperLossW } from './motorConstantKmLab';

export type Cooling = 'still_air' | 'forced_air' | 'liquid_jacket';

/** One way of cooling the motor: the housing's surface, and whether the slot is potted. */
export interface HeatCase {
  cooling: Cooling;
  potted: boolean;
}

export const STILL: HeatCase = { cooling: 'still_air', potted: false };
export const FORCED: HeatCase = { cooling: 'forced_air', potted: false };
export const LIQUID: HeatCase = { cooling: 'liquid_jacket', potted: false };
export const POTTED_FORCED: HeatCase = { cooling: 'forced_air', potted: true };
export const POTTED_LIQUID: HeatCase = { cooling: 'liquid_jacket', potted: true };
export const ALL_CASES: readonly HeatCase[] = [STILL, FORCED, LIQUID, POTTED_FORCED, POTTED_LIQUID];
/** The current of the lesson's first reading. */
export const REFERENCE_A = 10;

export const caseKey = (item: HeatCase): string => `${item.cooling}:${item.potted ? 'potted' : 'bare'}`;

const COOLING_NAMES: Record<Cooling, string> = {
  still_air: 'Still air', forced_air: 'Fan', liquid_jacket: 'Liquid jacket',
};

/** A case in a few words, for tables and the row of cases under the picture. */
export function caseName(item: HeatCase): string {
  return item.potted ? `Potted · ${COOLING_NAMES[item.cooling].toLowerCase()}` : COOLING_NAMES[item.cooling];
}

export interface HeatStep {
  from: string;
  to: string;
  dropC: number;
}

/** The temperature drop across each part of the path, hottest part first. */
export function heatSteps(path: readonly string[], temperaturesC: Record<string, number>): HeatStep[] {
  return path.slice(0, -1).map((from, index) => ({
    from,
    to: path[index + 1],
    dropC: temperaturesC[from] - temperaturesC[path[index + 1]],
  }));
}

/** The step with the biggest drop: the hardest part of the path for the heat to cross. */
export function biggestStep(steps: readonly HeatStep[]): HeatStep {
  return steps.reduce((worst, step) => (step.dropC > worst.dropC ? step : worst));
}

/**
 * The current that would reach a limit if the temperature rise went exactly
 * as current squared. Hot copper resists more, so the real one is a little lower.
 */
export function squareRuleCurrentA(amps: number, riseC: number, limitRiseC: number): number {
  return amps * Math.sqrt(limitRiseC / riseC);
}

/** Torque for the heat at an operating point, with the copper at its working temperature, in N·m/√W. */
export function hotKm(torqueNm: number, heatW: number): number {
  return torqueNm / Math.sqrt(heatW);
}

/** Torque for the heat at the same point if the copper were at 20 °C, in N·m/√W: what a cold test measures. */
export function coldKm(torqueNm: number, amps: number, resistance20COhm: number): number {
  return hotKm(torqueNm, copperLossW(amps, resistance20COhm));
}

/** Which of two upgrades raised the continuous torque more, from the torque each reached. */
export function slotWinner(jacketTorqueNm: number, pottedTorqueNm: number): 'jacket' | 'potting' {
  return pottedTorqueNm > jacketTorqueNm ? 'potting' : 'jacket';
}

export type PathPrediction = 'slot' | 'steel' | 'air';
export const PATH_PREDICTIONS: readonly PathPrediction[] = ['slot', 'steel', 'air'];
export const CORRECT_PATH_PREDICTION: PathPrediction = 'air';

export type LimitPrediction = 'eleven' | 'thirteen' | 'twenty';
export const LIMIT_PREDICTIONS: readonly LimitPrediction[] = ['eleven', 'thirteen', 'twenty'];
export const CORRECT_LIMIT_PREDICTION: LimitPrediction = 'eleven';

export type AirPrediction = 'five' | 'forty' | 'none';
export const AIR_PREDICTIONS: readonly AirPrediction[] = ['five', 'forty', 'none'];
export const CORRECT_AIR_PREDICTION: AirPrediction = 'forty';

export type SlotPrediction = 'jacket' | 'potting' | 'same';
export const SLOT_PREDICTIONS: readonly SlotPrediction[] = ['jacket', 'potting', 'same'];
export const CORRECT_SLOT_PREDICTION: SlotPrediction = 'potting';

export type RulePrediction = 'four' | 'two' | 'root-two';
export const RULE_PREDICTIONS: readonly RulePrediction[] = ['four', 'two', 'root-two'];
export const CORRECT_RULE_PREDICTION: RulePrediction = 'two';

export interface HeatPathLabProgress {
  pathPrediction: PathPrediction | null;
  limitPrediction: LimitPrediction | null;
  /** The all-day current of the bare motor has been asked for. */
  limitFound: boolean;
  airPrediction: AirPrediction | null;
  slotPrediction: SlotPrediction | null;
  rulePrediction: RulePrediction | null;
  /** Keys of the cooling cases whose estimate has been earned, in the order earned. */
  solved: string[];
}

export const createHeatPathLabProgress = (): HeatPathLabProgress => ({
  pathPrediction: null,
  limitPrediction: null,
  limitFound: false,
  airPrediction: null,
  slotPrediction: null,
  rulePrediction: null,
  solved: [],
});

export const completedHeatPathLabProgress = (): HeatPathLabProgress => ({
  pathPrediction: CORRECT_PATH_PREDICTION,
  limitPrediction: CORRECT_LIMIT_PREDICTION,
  limitFound: true,
  airPrediction: CORRECT_AIR_PREDICTION,
  slotPrediction: CORRECT_SLOT_PREDICTION,
  rulePrediction: CORRECT_RULE_PREDICTION,
  solved: ALL_CASES.map(caseKey),
});

export const hasSolved = (progress: HeatPathLabProgress, item: HeatCase): boolean => (
  progress.solved.includes(caseKey(item))
);

/** Lab 1: the biggest drop predicted, then the bare motor held in still air. */
export function pathComplete(progress: HeatPathLabProgress): boolean {
  return progress.pathPrediction !== null && hasSolved(progress, STILL);
}

/** Lab 2: the all-day current predicted, then found. */
export function limitComplete(progress: HeatPathLabProgress): boolean {
  return pathComplete(progress) && progress.limitPrediction !== null && progress.limitFound;
}

/** Lab 3: the fan's gain predicted, then measured. */
export function airComplete(progress: HeatPathLabProgress): boolean {
  return limitComplete(progress) && progress.airPrediction !== null && hasSolved(progress, FORCED);
}

/** Lab 4: jacket against potting predicted, both tried, then both together. */
export function slotComplete(progress: HeatPathLabProgress): boolean {
  return airComplete(progress) && progress.slotPrediction !== null
    && hasSolved(progress, LIQUID) && hasSolved(progress, POTTED_FORCED) && hasSolved(progress, POTTED_LIQUID);
}

/** Lab 5: what four times the heat shed buys, predicted. */
export function ruleComplete(progress: HeatPathLabProgress): boolean {
  return slotComplete(progress) && progress.rulePrediction !== null;
}

export const heatPathLabComplete = ruleComplete;

/** Whether a cooling case's estimate may be asked for yet. */
export function canSolve(progress: HeatPathLabProgress, item: HeatCase): boolean {
  const key = caseKey(item);
  if (key === caseKey(STILL)) return progress.pathPrediction !== null;
  if (key === caseKey(FORCED)) return limitComplete(progress) && progress.airPrediction !== null;
  if (key === caseKey(LIQUID) || key === caseKey(POTTED_FORCED)) {
    return airComplete(progress) && progress.slotPrediction !== null;
  }
  if (key === caseKey(POTTED_LIQUID)) return hasSolved(progress, LIQUID) && hasSolved(progress, POTTED_FORCED);
  return false;
}

export type HeatPathLabAction =
  | { type: 'predict-path'; prediction: PathPrediction }
  | { type: 'predict-limit'; prediction: LimitPrediction }
  | { type: 'limit-found' }
  | { type: 'predict-air'; prediction: AirPrediction }
  | { type: 'predict-slot'; prediction: SlotPrediction }
  | { type: 'predict-rule'; prediction: RulePrediction }
  | { type: 'solved'; item: HeatCase }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions may be revised. */
export function heatPathLabReducer(progress: HeatPathLabProgress, action: HeatPathLabAction): HeatPathLabProgress {
  switch (action.type) {
    case 'reset':
      return createHeatPathLabProgress();
    case 'predict-path':
      if (!PATH_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, pathPrediction: action.prediction };
    case 'predict-limit':
      if (!pathComplete(progress)) return progress;
      if (!LIMIT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, limitPrediction: action.prediction };
    case 'limit-found':
      if (progress.limitPrediction === null || progress.limitFound) return progress;
      return { ...progress, limitFound: true };
    case 'predict-air':
      if (!limitComplete(progress)) return progress;
      if (!AIR_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, airPrediction: action.prediction };
    case 'predict-slot':
      if (!airComplete(progress)) return progress;
      if (!SLOT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, slotPrediction: action.prediction };
    case 'predict-rule':
      if (!slotComplete(progress)) return progress;
      if (!RULE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, rulePrediction: action.prediction };
    case 'solved':
      if (!canSolve(progress, action.item) || hasSolved(progress, action.item)) return progress;
      return { ...progress, solved: [...progress.solved, caseKey(action.item)] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredHeatPathProgress(value: unknown): HeatPathLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof HeatPathLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  const known = ALL_CASES.map(caseKey);
  return {
    pathPrediction: oneOf(PATH_PREDICTIONS, stored.pathPrediction),
    limitPrediction: oneOf(LIMIT_PREDICTIONS, stored.limitPrediction),
    limitFound: stored.limitFound === true,
    airPrediction: oneOf(AIR_PREDICTIONS, stored.airPrediction),
    slotPrediction: oneOf(SLOT_PREDICTIONS, stored.slotPrediction),
    rulePrediction: oneOf(RULE_PREDICTIONS, stored.rulePrediction),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && known.includes(key))
      : [],
  };
}
