/**
 * Lesson 12: the numbers and the checkpoints of rewinding a motor, kept apart
 * from the page so they can be tested without a browser.
 *
 * The slot and its copper fill are fixed. A winding of N turns uses wire whose
 * area is the slot's copper divided by N, so resistance goes as N², while the
 * field, and with it the torque, follows the ampere-turns N × I.
 */

export const BASE_TURNS = 36;
export const REWOUND_TURNS = 18;
export const LAB_TURNS = [BASE_TURNS, REWOUND_TURNS] as const;
export const LOW_CURRENT_A = 5;
/** The current that gives the rewound winding the standard one's ampere-turns. */
export const MATCHED_CURRENT_A = (LOW_CURRENT_A * BASE_TURNS) / REWOUND_TURNS;

/**
 * The supply to match a winding to, and the job it has to do. The controller
 * limit is rms amps in each motor wire. At 12 A both failing windings fail by a
 * wide margin: 9 turns need about 15.7 A, and 18 turns fit at about 7.8 A.
 */
export const JOB = { torqueNm: 0.6, rpm: 2500, batteryV: 24, controllerLimitA: 12 } as const;
export const JOB_TURNS = [36, 18, 9] as const;

export type ResistancePrediction = 'half' | 'quarter' | 'same';
export const RESISTANCE_PREDICTIONS: readonly ResistancePrediction[] = ['half', 'quarter', 'same'];
export const CORRECT_RESISTANCE_PREDICTION: ResistancePrediction = 'quarter';

/** The rewound winding's back-EMF at the same speed, asked before the spin. */
export type BackEmfPrediction = 'half' | 'same' | 'double';
export const BACK_EMF_PREDICTIONS: readonly BackEmfPrediction[] = ['half', 'same', 'double'];
export const CORRECT_BACK_EMF_PREDICTION: BackEmfPrediction = 'half';

export type TorquePrediction = 'half' | 'same' | 'double';
export const TORQUE_PREDICTIONS: readonly TorquePrediction[] = ['half', 'same', 'double'];
export const CORRECT_TORQUE_PREDICTION: TorquePrediction = 'half';

export type HeatPrediction = 'more-heat' | 'same-both' | 'more-torque';
export const HEAT_PREDICTIONS: readonly HeatPrediction[] = ['more-heat', 'same-both', 'more-torque'];
export const CORRECT_HEAT_PREDICTION: HeatPrediction = 'same-both';

/** Copper heat of a balanced three-phase winding, in watts: 3 · I² · R with rms phase current. */
export function copperLossW(currentRmsA: number, phaseResistanceOhm: number): number {
  return 3 * currentRmsA * currentRmsA * phaseResistanceOhm;
}

/** Resistance of a rewind at the same copper fill: N times the length, 1/N of the area. */
export function rewoundResistanceOhm(baseResistanceOhm: number, baseTurns: number, turns: number): number {
  return baseResistanceOhm * (turns / baseTurns) ** 2;
}

/** Kv of a rewind: back-EMF is proportional to turns, so Kv goes as 1/N. */
export function rewoundKv(baseKv: number, baseTurns: number, turns: number): number {
  return (baseKv * baseTurns) / turns;
}

/** Kt of a rewind: torque per ampere is proportional to turns. */
export function rewoundKt(baseKt: number, baseTurns: number, turns: number): number {
  return (baseKt * turns) / baseTurns;
}

export interface WindingJob {
  turns: number;
  kvRpmPerV: number;
  ktNmPerA: number;
  phaseResistanceOhm: number;
  /** Kv × battery volts: the speed at which back-EMF uses the whole battery. */
  ceilingRpm: number;
  speedOk: boolean;
  currentA: number;
  currentOk: boolean;
  heatW: number;
  fits: boolean;
}

/** Whether a winding can do the job on the given supply, scaled from the standard winding's readings. */
export function windingJob(input: {
  turns: number;
  baseKv: number;
  baseKt: number;
  baseResistanceOhm: number;
  torqueNm: number;
  rpm: number;
  batteryV: number;
  controllerLimitA: number;
}): WindingJob {
  const kvRpmPerV = rewoundKv(input.baseKv, BASE_TURNS, input.turns);
  const ktNmPerA = rewoundKt(input.baseKt, BASE_TURNS, input.turns);
  const phaseResistanceOhm = rewoundResistanceOhm(input.baseResistanceOhm, BASE_TURNS, input.turns);
  const ceilingRpm = kvRpmPerV * input.batteryV;
  const currentA = input.torqueNm / ktNmPerA;
  const speedOk = ceilingRpm >= input.rpm;
  const currentOk = currentA <= input.controllerLimitA;
  return {
    turns: input.turns, kvRpmPerV, ktNmPerA, phaseResistanceOhm, ceilingRpm, speedOk, currentA, currentOk,
    heatW: copperLossW(currentA, phaseResistanceOhm),
    fits: speedOk && currentOk,
  };
}

export interface RewindingLabProgress {
  rewound: boolean;
  resistancePrediction: ResistancePrediction | null;
  backEmfPrediction: BackEmfPrediction | null;
  spunBoth: boolean;
  torquePrediction: TorquePrediction | null;
  drivenBoth: boolean;
  heatPrediction: HeatPrediction | null;
  matched: boolean;
  turnsTried: number[];
}

export const createRewindingLabProgress = (): RewindingLabProgress => ({
  rewound: false,
  resistancePrediction: null,
  backEmfPrediction: null,
  spunBoth: false,
  torquePrediction: null,
  drivenBoth: false,
  heatPrediction: null,
  matched: false,
  turnsTried: [],
});

export const completedRewindingLabProgress = (): RewindingLabProgress => ({
  rewound: true,
  resistancePrediction: CORRECT_RESISTANCE_PREDICTION,
  backEmfPrediction: CORRECT_BACK_EMF_PREDICTION,
  spunBoth: true,
  torquePrediction: CORRECT_TORQUE_PREDICTION,
  drivenBoth: true,
  heatPrediction: CORRECT_HEAT_PREDICTION,
  matched: true,
  turnsTried: [...JOB_TURNS],
});

/** Lab 1: the rewound winding looked at, and its resistance predicted. */
export function rewindComplete(progress: RewindingLabProgress): boolean {
  return progress.rewound && progress.resistancePrediction !== null;
}

/** Lab 2: both windings spun and driven at the same current, each after a prediction. */
export function sameAmpsComplete(progress: RewindingLabProgress): boolean {
  return rewindComplete(progress) && progress.spunBoth
    && progress.torquePrediction !== null && progress.drivenBoth;
}

/** Lab 3: the rewound winding driven at the same ampere-turns, after a prediction. */
export function sameHeatComplete(progress: RewindingLabProgress): boolean {
  return sameAmpsComplete(progress) && progress.heatPrediction !== null && progress.matched;
}

/** Lab 4: every winding tried against the supply, so both ways of failing are seen. */
export function jobComplete(progress: RewindingLabProgress): boolean {
  return sameHeatComplete(progress) && JOB_TURNS.every((turns) => progress.turnsTried.includes(turns));
}

export const rewindingLabComplete = jobComplete;

export type RewindingLabAction =
  | { type: 'rewound' }
  | { type: 'predict-resistance'; prediction: ResistancePrediction }
  | { type: 'predict-back-emf'; prediction: BackEmfPrediction }
  | { type: 'spun-both' }
  | { type: 'predict-torque'; prediction: TorquePrediction }
  | { type: 'driven-both' }
  | { type: 'predict-heat'; prediction: HeatPrediction }
  | { type: 'matched' }
  | { type: 'try-turns'; turns: number }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions may be revised. */
export function rewindingLabReducer(progress: RewindingLabProgress, action: RewindingLabAction): RewindingLabProgress {
  switch (action.type) {
    case 'reset':
      return createRewindingLabProgress();
    case 'rewound':
      return progress.rewound ? progress : { ...progress, rewound: true };
    case 'predict-resistance':
      if (!progress.rewound) return progress;
      if (!RESISTANCE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, resistancePrediction: action.prediction };
    case 'predict-back-emf':
      if (!rewindComplete(progress)) return progress;
      if (!BACK_EMF_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, backEmfPrediction: action.prediction };
    case 'spun-both':
      if (!rewindComplete(progress) || progress.backEmfPrediction === null || progress.spunBoth) return progress;
      return { ...progress, spunBoth: true };
    case 'predict-torque':
      if (!progress.spunBoth) return progress;
      if (!TORQUE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, torquePrediction: action.prediction };
    case 'driven-both':
      if (progress.torquePrediction === null || progress.drivenBoth) return progress;
      return { ...progress, drivenBoth: true };
    case 'predict-heat':
      if (!sameAmpsComplete(progress)) return progress;
      if (!HEAT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, heatPrediction: action.prediction };
    case 'matched':
      if (progress.heatPrediction === null || progress.matched) return progress;
      return { ...progress, matched: true };
    case 'try-turns':
      if (!sameHeatComplete(progress)) return progress;
      if (!(JOB_TURNS as readonly number[]).includes(action.turns) || progress.turnsTried.includes(action.turns)) return progress;
      return { ...progress, turnsTried: [...progress.turnsTried, action.turns] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredRewindingProgress(value: unknown): RewindingLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof RewindingLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  return {
    rewound: stored.rewound === true,
    resistancePrediction: oneOf(RESISTANCE_PREDICTIONS, stored.resistancePrediction),
    backEmfPrediction: oneOf(BACK_EMF_PREDICTIONS, stored.backEmfPrediction),
    spunBoth: stored.spunBoth === true,
    torquePrediction: oneOf(TORQUE_PREDICTIONS, stored.torquePrediction),
    drivenBoth: stored.drivenBoth === true,
    heatPrediction: oneOf(HEAT_PREDICTIONS, stored.heatPrediction),
    matched: stored.matched === true,
    turnsTried: Array.isArray(stored.turnsTried)
      ? JOB_TURNS.filter((turns) => (stored.turnsTried as unknown[]).includes(turns))
      : [],
  };
}
