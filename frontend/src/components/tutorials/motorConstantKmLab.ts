/**
 * Lesson 13: the motor constant Km, kept apart from the page so it can be
 * tested without a browser.
 *
 * A joint motor holding a load does no mechanical work: every watt it draws
 * becomes copper heat. Km = torque ÷ √(copper heat) says how much torque a
 * motor holds for a given heat, and it does not depend on how the copper is
 * wound or connected.
 */

export const BASE_TURNS = 36;
export const REWOUND_TURNS = 18;
export const HOLD_CURRENT_A = 5;
export const DOUBLE_CURRENT_A = 10;
export const STANDARD_FILL = 0.45;
export const LOW_FILL = 0.30;
export const HIGH_FILL = 0.60;
export const COPPER_FILLS = [LOW_FILL, STANDARD_FILL, HIGH_FILL] as const;
/** The joint the last exercise sizes a motor for. */
export const JOINT = { holdTorqueNm: 1, heatLimitW: 5 } as const;

/** Copper heat of a balanced three-phase winding, in watts: 3 · I² · R with rms phase current. */
export function copperLossW(currentRmsA: number, phaseResistanceOhm: number): number {
  return 3 * currentRmsA * currentRmsA * phaseResistanceOhm;
}

/** The motor constant, in N·m per root watt. */
export function motorConstantKm(torqueNm: number, copperLossWatts: number): number {
  return torqueNm / Math.sqrt(copperLossWatts);
}

/** Km from the two numbers a datasheet gives: Kt per rms line ampere and resistance between two leads. */
export function kmFromDatasheet(ktNmPerA: number, lineToLineOhm: number): number {
  // Wye or delta alike: the copper heat at line current I is 1.5 · I² · R(line-to-line).
  return ktNmPerA / Math.sqrt(1.5 * lineToLineOhm);
}

/** Copper heat of holding a torque: (torque ÷ Km)². */
export function heatToHoldW(torqueNm: number, km: number): number {
  return (torqueNm / km) ** 2;
}

/** The torque a motor can hold within a heat budget: Km × √watts. */
export function torqueForHeatNm(heatW: number, km: number): number {
  return km * Math.sqrt(heatW);
}

export interface TerminalConstants {
  kvRpmPerV: number;
  /** Per rms ampere in a motor lead. */
  ktNmPerA: number;
  /** Between two motor leads. */
  lineToLineOhm: number;
  km: number;
}

/** What a winding looks like from its three leads, connected in wye or in delta. */
export function terminalConstants(input: {
  /** Kv and Kt of the winding in wye, as Lessons 11 and 12 measured them. */
  kvRpmPerV: number;
  ktNmPerA: number;
  phaseResistanceOhm: number;
  connection: 'wye' | 'delta';
}): TerminalConstants {
  if (input.connection === 'wye') {
    const lineToLineOhm = 2 * input.phaseResistanceOhm;
    return {
      kvRpmPerV: input.kvRpmPerV, ktNmPerA: input.ktNmPerA, lineToLineOhm,
      km: kmFromDatasheet(input.ktNmPerA, lineToLineOhm),
    };
  }
  // In delta each winding sees the whole lead-to-lead voltage and 1/√3 of the lead current.
  const ktNmPerA = input.ktNmPerA / Math.sqrt(3);
  const lineToLineOhm = (2 * input.phaseResistanceOhm) / 3;
  return {
    kvRpmPerV: input.kvRpmPerV * Math.sqrt(3), ktNmPerA, lineToLineOhm,
    km: kmFromDatasheet(ktNmPerA, lineToLineOhm),
  };
}

export type HeatPrediction = 'double' | 'quadruple' | 'same';
export const HEAT_PREDICTIONS: readonly HeatPrediction[] = ['double', 'quadruple', 'same'];
export const CORRECT_HEAT_PREDICTION: HeatPrediction = 'quadruple';

export type KmPrediction = 'half' | 'same' | 'double';
export const KM_PREDICTIONS: readonly KmPrediction[] = ['half', 'same', 'double'];
export const CORRECT_KM_PREDICTION: KmPrediction = 'same';

export type FillPrediction = 'double' | 'root-two' | 'same';
export const FILL_PREDICTIONS: readonly FillPrediction[] = ['double', 'root-two', 'same'];
export const CORRECT_FILL_PREDICTION: FillPrediction = 'root-two';

export type MotorChoice = 'a' | 'b';
export const MOTOR_CHOICES: readonly MotorChoice[] = ['a', 'b'];
export const CORRECT_MOTOR_CHOICE: MotorChoice = 'b';

export interface KmLabProgress {
  held: boolean;
  heatPrediction: HeatPrediction | null;
  heldDouble: boolean;
  kmPrediction: KmPrediction | null;
  rewoundHeld: boolean;
  deltaSeen: boolean;
  fillPrediction: FillPrediction | null;
  fillsTried: number[];
  motorChoice: MotorChoice | null;
}

export const createKmLabProgress = (): KmLabProgress => ({
  held: false,
  heatPrediction: null,
  heldDouble: false,
  kmPrediction: null,
  rewoundHeld: false,
  deltaSeen: false,
  fillPrediction: null,
  fillsTried: [],
  motorChoice: null,
});

export const completedKmLabProgress = (): KmLabProgress => ({
  held: true,
  heatPrediction: CORRECT_HEAT_PREDICTION,
  heldDouble: true,
  kmPrediction: CORRECT_KM_PREDICTION,
  rewoundHeld: true,
  deltaSeen: true,
  fillPrediction: CORRECT_FILL_PREDICTION,
  fillsTried: [...COPPER_FILLS],
  motorChoice: CORRECT_MOTOR_CHOICE,
});

/** Lab 1: a load held, the heat of twice the load predicted, then measured. */
export function holdComplete(progress: KmLabProgress): boolean {
  return progress.held && progress.heatPrediction !== null && progress.heldDouble;
}

/** Lab 2: Km predicted for the rewind, measured, and the delta connection looked at. */
export function windingComplete(progress: KmLabProgress): boolean {
  return holdComplete(progress) && progress.kmPrediction !== null && progress.rewoundHeld && progress.deltaSeen;
}

/** Lab 3: the gain from more copper predicted, then the emptier and fuller slots both read. */
export function copperComplete(progress: KmLabProgress): boolean {
  return windingComplete(progress) && progress.fillPrediction !== null
    && progress.fillsTried.includes(LOW_FILL) && progress.fillsTried.includes(HIGH_FILL);
}

/** Lab 4: one of the two datasheet motors chosen for the joint. */
export function chooseComplete(progress: KmLabProgress): boolean {
  return copperComplete(progress) && progress.motorChoice !== null;
}

export const kmLabComplete = chooseComplete;

export type KmLabAction =
  | { type: 'held' }
  | { type: 'predict-heat'; prediction: HeatPrediction }
  | { type: 'held-double' }
  | { type: 'predict-km'; prediction: KmPrediction }
  | { type: 'rewound-held' }
  | { type: 'delta-seen' }
  | { type: 'predict-fill'; prediction: FillPrediction }
  | { type: 'try-fill'; fill: number }
  | { type: 'choose-motor'; choice: MotorChoice }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions and choices may be revised. */
export function kmLabReducer(progress: KmLabProgress, action: KmLabAction): KmLabProgress {
  switch (action.type) {
    case 'reset':
      return createKmLabProgress();
    case 'held':
      return progress.held ? progress : { ...progress, held: true };
    case 'predict-heat':
      if (!progress.held) return progress;
      if (!HEAT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, heatPrediction: action.prediction };
    case 'held-double':
      if (progress.heatPrediction === null || progress.heldDouble) return progress;
      return { ...progress, heldDouble: true };
    case 'predict-km':
      if (!holdComplete(progress)) return progress;
      if (!KM_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, kmPrediction: action.prediction };
    case 'rewound-held':
      if (progress.kmPrediction === null || progress.rewoundHeld) return progress;
      return { ...progress, rewoundHeld: true };
    case 'delta-seen':
      if (!progress.rewoundHeld || progress.deltaSeen) return progress;
      return { ...progress, deltaSeen: true };
    case 'predict-fill':
      if (!windingComplete(progress)) return progress;
      if (!FILL_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, fillPrediction: action.prediction };
    case 'try-fill':
      if (progress.fillPrediction === null) return progress;
      if (!(COPPER_FILLS as readonly number[]).includes(action.fill) || progress.fillsTried.includes(action.fill)) return progress;
      return { ...progress, fillsTried: [...progress.fillsTried, action.fill] };
    case 'choose-motor':
      if (!copperComplete(progress)) return progress;
      if (!MOTOR_CHOICES.includes(action.choice)) return progress;
      return { ...progress, motorChoice: action.choice };
    default:
      return progress;
  }
}

/** The lesson's steps, as the page names them. */
export type KmLabPanel = 'design' | 'mesh' | 'solve' | 'job' | 'check';

/**
 * The earned solves whose readings the step on show uses, as [turns, amps].
 * A reopened lesson fetches only these, not every solve it has earned.
 */
export function solvesOnShow(panel: KmLabPanel, progress: KmLabProgress): Array<[number, number]> {
  const hold: Array<[number, number]> = progress.held ? [[BASE_TURNS, HOLD_CURRENT_A]] : [];
  const double: Array<[number, number]> = progress.heldDouble ? [[BASE_TURNS, DOUBLE_CURRENT_A]] : [];
  const rewound: Array<[number, number]> = progress.rewoundHeld ? [[REWOUND_TURNS, DOUBLE_CURRENT_A]] : [];
  switch (panel) {
    case 'design': return [...hold, ...double];
    case 'mesh': return [...hold, ...rewound];
    case 'solve': return hold;
    case 'job': return [...hold, ...rewound];
    default: return [];
  }
}

/** The step after Copper that a student was on, read back from the tab. */
export function readStoredAfterCopper(value: unknown): 'job' | 'check' | null {
  return value === 'job' || value === 'check' ? value : null;
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredKmProgress(value: unknown): KmLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof KmLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  return {
    held: stored.held === true,
    heatPrediction: oneOf(HEAT_PREDICTIONS, stored.heatPrediction),
    heldDouble: stored.heldDouble === true,
    kmPrediction: oneOf(KM_PREDICTIONS, stored.kmPrediction),
    rewoundHeld: stored.rewoundHeld === true,
    deltaSeen: stored.deltaSeen === true,
    fillPrediction: oneOf(FILL_PREDICTIONS, stored.fillPrediction),
    fillsTried: Array.isArray(stored.fillsTried)
      ? COPPER_FILLS.filter((fill) => (stored.fillsTried as unknown[]).includes(fill))
      : [],
    motorChoice: oneOf(MOTOR_CHOICES, stored.motorChoice),
  };
}
