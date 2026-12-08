/**
 * Lesson 17: slots and poles, kept apart from the page so it can be tested
 * without a browser.
 *
 * The flux of each magnet has to return through the back iron to its
 * neighbors. Many small magnets each carry little flux a short way, so the
 * back iron can be thin, which leaves room for copper. The lesson cuts the
 * same magnet material, steel and copper into different slot and pole counts
 * and reads the torque each makes for the same copper heat.
 */

/** One build: slot count, pole count and back iron in mm. */
export interface SlotsPolesBuild {
  slots: number;
  poles: number;
  iron: number;
}

export const TWO_POLE: SlotsPolesBuild = { slots: 6, poles: 2, iron: 12 };
export const TWO_POLE_THIN: SlotsPolesBuild = { slots: 6, poles: 2, iron: 4 };
export const MANY_POLE_THICK: SlotsPolesBuild = { slots: 12, poles: 14, iron: 12 };
export const MANY_POLE: SlotsPolesBuild = { slots: 12, poles: 14, iron: 4 };
export const EIGHT_POLE: SlotsPolesBuild = { slots: 12, poles: 8, iron: 4 };
export const TEN_POLE: SlotsPolesBuild = { slots: 12, poles: 10, iron: 4 };
export const MOST_POLE: SlotsPolesBuild = { slots: 24, poles: 28, iron: 3 };
export const ALL_BUILDS: readonly SlotsPolesBuild[] = [
  TWO_POLE, TWO_POLE_THIN, MANY_POLE_THICK, MANY_POLE, EIGHT_POLE, TEN_POLE, MOST_POLE,
];
/** The copper heat every build is driven to, in watts. */
export const HEAT_W = 10;

export const buildKey = (build: SlotsPolesBuild): string => `${build.slots}:${build.poles}:${build.iron}`;

/** A build in a few words. */
export function buildName(build: SlotsPolesBuild): string {
  return `${build.slots} slots · ${build.poles} poles · ${build.iron} mm`;
}

/** How many magnets face one tooth pitch: a coil catches the most flux when this is near one. */
export function magnetsPerTooth(build: SlotsPolesBuild): number {
  return build.poles / build.slots;
}

/**
 * The share of a magnet's flux that one tooth's coil can catch, from how far
 * the tooth pitch is from one magnet pitch: sin(π/2 × poles ÷ slots).
 */
export function coilCatch(build: SlotsPolesBuild): number {
  return Math.abs(Math.sin((Math.PI / 2) * magnetsPerTooth(build)));
}

/** Electrical cycles each second at a shaft speed: rpm × pole pairs ÷ 60. */
export function electricalHz(poles: number, rpm: number): number {
  return (rpm * poles) / 120;
}

/**
 * The solves a panel's text and readings use. A reopened lesson asks for
 * these alone, not for every build it has earned.
 */
export const PANEL_READINGS: Record<'design' | 'mesh' | 'solve' | 'match' | 'limit' | 'check', readonly SlotsPolesBuild[]> = {
  design: [TWO_POLE, TWO_POLE_THIN],
  mesh: [TWO_POLE, MANY_POLE_THICK],
  solve: [TWO_POLE, MANY_POLE_THICK, MANY_POLE],
  match: [EIGHT_POLE, TEN_POLE, MANY_POLE],
  limit: [TWO_POLE, MANY_POLE, MOST_POLE],
  check: [],
};

/** Change from one reading to another, in percent of the first. */
export function percentChange(from: number, to: number): number {
  return ((to - from) / from) * 100;
}

/** How far the two-pole motor's torque falls when its back iron is thinned to 4 mm. */
export type ThinPrediction = 'little' | 'quarter' | 'half';
export const THIN_PREDICTIONS: readonly ThinPrediction[] = ['little', 'quarter', 'half'];
export const CORRECT_THIN_PREDICTION: ThinPrediction = 'half';

export type PolesPrediction = 'same' | 'higher' | 'lower';
export const POLES_PREDICTIONS: readonly PolesPrediction[] = ['same', 'higher', 'lower'];
export const CORRECT_POLES_PREDICTION: PolesPrediction = 'higher';

export type IronPrediction = 'fall' | 'same' | 'rise';
export const IRON_PREDICTIONS: readonly IronPrediction[] = ['fall', 'same', 'rise'];
export const CORRECT_IRON_PREDICTION: IronPrediction = 'rise';

export type MatchPrediction = 'eight' | 'same' | 'fourteen';
export const MATCH_PREDICTIONS: readonly MatchPrediction[] = ['eight', 'same', 'fourteen'];
export const CORRECT_MATCH_PREDICTION: MatchPrediction = 'fourteen';

export type LimitPrediction = 'double' | 'little' | 'fall';
export const LIMIT_PREDICTIONS: readonly LimitPrediction[] = ['double', 'little', 'fall'];
export const CORRECT_LIMIT_PREDICTION: LimitPrediction = 'little';

export interface SlotsPolesLabProgress {
  thinPrediction: ThinPrediction | null;
  polesPrediction: PolesPrediction | null;
  ironPrediction: IronPrediction | null;
  matchPrediction: MatchPrediction | null;
  limitPrediction: LimitPrediction | null;
  /** Keys of the builds whose solve has been earned, in the order earned. */
  solved: string[];
}

export const createSlotsPolesLabProgress = (): SlotsPolesLabProgress => ({
  thinPrediction: null,
  polesPrediction: null,
  ironPrediction: null,
  matchPrediction: null,
  limitPrediction: null,
  solved: [],
});

export const completedSlotsPolesLabProgress = (): SlotsPolesLabProgress => ({
  thinPrediction: CORRECT_THIN_PREDICTION,
  polesPrediction: CORRECT_POLES_PREDICTION,
  ironPrediction: CORRECT_IRON_PREDICTION,
  matchPrediction: CORRECT_MATCH_PREDICTION,
  limitPrediction: CORRECT_LIMIT_PREDICTION,
  solved: ALL_BUILDS.map(buildKey),
});

export const hasSolved = (progress: SlotsPolesLabProgress, build: SlotsPolesBuild): boolean => (
  progress.solved.includes(buildKey(build))
);

/** Lab 1: the two-pole motor solved, its thinned back iron predicted, then solved. */
export function thinComplete(progress: SlotsPolesLabProgress): boolean {
  return hasSolved(progress, TWO_POLE) && progress.thinPrediction !== null && hasSolved(progress, TWO_POLE_THIN);
}

/** Lab 2: fourteen poles on the thick back iron predicted, then solved. */
export function polesComplete(progress: SlotsPolesLabProgress): boolean {
  return thinComplete(progress) && progress.polesPrediction !== null && hasSolved(progress, MANY_POLE_THICK);
}

/** Lab 3: thinning the fourteen-pole motor's back iron predicted, then solved. */
export function ironComplete(progress: SlotsPolesLabProgress): boolean {
  return polesComplete(progress) && progress.ironPrediction !== null && hasSolved(progress, MANY_POLE);
}

/** Lab 4: eight against fourteen poles on twelve slots predicted, then eight and ten solved. */
export function matchComplete(progress: SlotsPolesLabProgress): boolean {
  return ironComplete(progress) && progress.matchPrediction !== null
    && hasSolved(progress, EIGHT_POLE) && hasSolved(progress, TEN_POLE);
}

/** Lab 5: twice the poles again predicted, then solved. */
export function limitComplete(progress: SlotsPolesLabProgress): boolean {
  return matchComplete(progress) && progress.limitPrediction !== null && hasSolved(progress, MOST_POLE);
}

export const slotsPolesLabComplete = limitComplete;

/** Whether a build's solve may be asked for yet. */
export function canSolve(progress: SlotsPolesLabProgress, build: SlotsPolesBuild): boolean {
  const key = buildKey(build);
  if (key === buildKey(TWO_POLE)) return true;
  if (key === buildKey(TWO_POLE_THIN)) return hasSolved(progress, TWO_POLE) && progress.thinPrediction !== null;
  if (key === buildKey(MANY_POLE_THICK)) return thinComplete(progress) && progress.polesPrediction !== null;
  if (key === buildKey(MANY_POLE)) return polesComplete(progress) && progress.ironPrediction !== null;
  if (key === buildKey(EIGHT_POLE) || key === buildKey(TEN_POLE)) {
    return ironComplete(progress) && progress.matchPrediction !== null;
  }
  if (key === buildKey(MOST_POLE)) return matchComplete(progress) && progress.limitPrediction !== null;
  return false;
}

export type SlotsPolesLabAction =
  | { type: 'predict-thin'; prediction: ThinPrediction }
  | { type: 'predict-poles'; prediction: PolesPrediction }
  | { type: 'predict-iron'; prediction: IronPrediction }
  | { type: 'predict-match'; prediction: MatchPrediction }
  | { type: 'predict-limit'; prediction: LimitPrediction }
  | { type: 'solved'; build: SlotsPolesBuild }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions may be revised. */
export function slotsPolesLabReducer(
  progress: SlotsPolesLabProgress,
  action: SlotsPolesLabAction,
): SlotsPolesLabProgress {
  switch (action.type) {
    case 'reset':
      return createSlotsPolesLabProgress();
    case 'predict-thin':
      if (!hasSolved(progress, TWO_POLE)) return progress;
      if (!THIN_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, thinPrediction: action.prediction };
    case 'predict-poles':
      if (!thinComplete(progress)) return progress;
      if (!POLES_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, polesPrediction: action.prediction };
    case 'predict-iron':
      if (!polesComplete(progress)) return progress;
      if (!IRON_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, ironPrediction: action.prediction };
    case 'predict-match':
      if (!ironComplete(progress)) return progress;
      if (!MATCH_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, matchPrediction: action.prediction };
    case 'predict-limit':
      if (!matchComplete(progress)) return progress;
      if (!LIMIT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, limitPrediction: action.prediction };
    case 'solved':
      if (!canSolve(progress, action.build) || hasSolved(progress, action.build)) return progress;
      return { ...progress, solved: [...progress.solved, buildKey(action.build)] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredSlotsPolesProgress(value: unknown): SlotsPolesLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof SlotsPolesLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  const known = ALL_BUILDS.map(buildKey);
  return {
    thinPrediction: oneOf(THIN_PREDICTIONS, stored.thinPrediction),
    polesPrediction: oneOf(POLES_PREDICTIONS, stored.polesPrediction),
    ironPrediction: oneOf(IRON_PREDICTIONS, stored.ironPrediction),
    matchPrediction: oneOf(MATCH_PREDICTIONS, stored.matchPrediction),
    limitPrediction: oneOf(LIMIT_PREDICTIONS, stored.limitPrediction),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && known.includes(key))
      : [],
  };
}
