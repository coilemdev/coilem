/**
 * Lesson 22: a motor for a robot arm's shoulder, kept apart from the page so
 * it can be tested without a browser.
 *
 * The lesson turns a bench-top arm into a list of demands on its shoulder,
 * then sizes a motor, a gearbox and a winding by hand from the earlier
 * lessons' rules, and has the solver check the finished design.
 */
import { powerSplit } from './lossesLab';
import type { LossMap, PowerSplit } from './lossesLab';
import { torqueAt } from './speedGearLab';
import type { TorqueSpeedCurve } from './speedGearLab';

/** The arm: a payload at the end of its reach, and its own weight halfway along. Illustrative values. */
export const ARM = { payloadKg: 1, reachM: 0.5, armKg: 2 } as const;
const GRAVITY_M_S2 = 9.81;

/** Poses of the arm: its angle above level, in degrees. */
export const POSES = [
  { id: 'down', label: 'Hanging down', angleDeg: -90 },
  { id: 'low', label: 'Halfway up', angleDeg: -45 },
  { id: 'out', label: 'Straight out', angleDeg: 0 },
  { id: 'up', label: 'Straight up', angleDeg: 90 },
] as const;
export type PoseId = typeof POSES[number]['id'];

/** The torque gravity puts on the shoulder with the arm at an angle above level: weight times level distance. */
export function gravityTorqueNm(angleDeg: number): number {
  const leverKgM = ARM.payloadKg * ARM.reachM + ARM.armKg * (ARM.reachM / 2);
  return Math.abs(leverKgM * GRAVITY_M_S2 * Math.cos((angleDeg * Math.PI) / 180));
}

/** The arm's inertia about the shoulder: the payload as a point, the arm as a uniform rod. */
export const ARM_INERTIA_KG_M2 = ARM.payloadKg * ARM.reachM ** 2 + (ARM.armKg * ARM.reachM ** 2) / 3;

/** What the shoulder is asked to do. The hold is gravity's torque straight out, rounded up. */
export const SPEC = {
  holdNm: 10,
  /** Lifting the held load at this speed, all day. */
  liftRpm: 60,
  /** A brief push to speed the arm up, at up to the lifting speed. */
  burstNm: 20,
  busV: 24,
  controllerA: 15,
  /** The rotor may feel like no more than this share of the arm's own inertia. */
  feelShare: 0.25,
} as const;

export const STACKS_MM = [10, 20, 40] as const;
export const RATIOS = [5, 10, 20, 40] as const;
export const TURNS = [18, 36, 72] as const;
/** The winding the three candidate motors are first solved with. */
export const BASE_TURNS = 36;

export const MOTORS_KEY = 'motors';
export const solveKey = (stackMm: number, turns: number): string => `design:${stackMm}:${turns}`;
export const designKey = (stackMm: number, turns: number, ratio: number): string => `${stackMm}:${turns}:${ratio}`;

const RPM_PER_RAD_PER_S = 60 / (2 * Math.PI);
/**
 * No-load speed from Kt. A motor's own voltage reaches the supply's when its
 * speed in rad/s is 3 ÷ √6 times the supply volts over Kt (in N·m per amp
 * rms): Lesson 11's Kv, written with Kt.
 */
const NO_LOAD_FACTOR = 3 / Math.sqrt(6);

/** One candidate motor, solved at the current it can take all day in still air. */
export interface CandidateMotor {
  stack_mm: number;
  turns: number;
  all_day_current_rms_A: number;
  all_day_torque_Nm: number;
  Kt_Nm_per_A_rms: number;
  phase_resistance_ohm: number;
  Km_Nm_per_sqrt_W: number | null;
  rotor_inertia_kg_m2: number;
}

export interface HandEstimate {
  stackMm: number;
  turns: number;
  ratio: number;
  /** The motor rewound: torque per amp, and the current and torque it can hold all day. */
  ktNmPerA: number;
  allDayA: number;
  allDayNm: number;
  /** Hold: the joint's all-day torque against the load. */
  jointHoldNm: number;
  holdOk: boolean;
  /** Feel: the rotor's inertia at the joint, as a share of the arm's. */
  reflectedKgM2: number;
  feelShare: number;
  feelOk: boolean;
  /** Burst: the current the burst torque needs, against the controller's limit. */
  burstA: number;
  currentOk: boolean;
  /** Speed: what lifting asks of the motor, against its no-load speed on the supply. */
  neededRpm: number;
  noLoadRpm: number;
  speedOk: boolean;
  /** The copper heat of holding the load still, with the winding at 20 °C. */
  holdHeatW: number | null;
}

/**
 * A design sized by hand from one solved motor, with the rules of the earlier
 * lessons. Rewinding scales torque per amp with the turns and the all-day
 * current against them, and leaves the heat for a torque alone (Lesson 12).
 * A gearbox multiplies torque by its ratio and the rotor's inertia by its
 * ratio squared (Lesson 20).
 */
export function handEstimate(motor: CandidateMotor, turns: number, ratio: number): HandEstimate {
  const rewind = turns / motor.turns;
  const ktNmPerA = motor.Kt_Nm_per_A_rms * rewind;
  const allDayA = Math.min(motor.all_day_current_rms_A / rewind, SPEC.controllerA);
  const allDayNm = ktNmPerA * allDayA;
  const jointHoldNm = allDayNm * ratio;
  const reflectedKgM2 = motor.rotor_inertia_kg_m2 * ratio * ratio;
  const feelShare = reflectedKgM2 / ARM_INERTIA_KG_M2;
  const burstA = SPEC.burstNm / ratio / ktNmPerA;
  const neededRpm = SPEC.liftRpm * ratio;
  const noLoadRpm = (NO_LOAD_FACTOR * SPEC.busV / ktNmPerA) * RPM_PER_RAD_PER_S;
  const km = motor.Km_Nm_per_sqrt_W;
  return {
    stackMm: motor.stack_mm, turns, ratio, ktNmPerA, allDayA, allDayNm,
    jointHoldNm, holdOk: jointHoldNm >= SPEC.holdNm,
    reflectedKgM2, feelShare, feelOk: feelShare <= SPEC.feelShare,
    burstA, currentOk: burstA <= SPEC.controllerA,
    neededRpm, noLoadRpm, speedOk: neededRpm <= noLoadRpm,
    holdHeatW: km ? (SPEC.holdNm / ratio / km) ** 2 : null,
  };
}

/** The Gear step's two checks: enough torque to hold all day, and a rotor the arm does not feel too much. */
export const gearFits = (estimate: HandEstimate): boolean => estimate.holdOk && estimate.feelOk;
/** The Wind step's checks, on top of the Gear step's: the burst inside the controller's current, the lift inside the supply's voltage. */
export const windingFits = (estimate: HandEstimate): boolean => (
  gearFits(estimate) && estimate.currentOk && estimate.speedOk
);

/** One solved design: its two torque-speed curves and its losses, on the supply and controller. */
export interface SolvedDesign extends LossMap {
  stack_mm: number;
  turns: number;
  continuous: TorqueSpeedCurve;
  peak: TorqueSpeedCurve;
  rotor_inertia_kg_m2: number;
}

export type ScoreId = 'hold' | 'lift' | 'burst' | 'feel';

export interface ScoreLine {
  id: ScoreId;
  /** What the design gives and what the spec asks, in the line's own unit. */
  value: number;
  target: number;
  passes: boolean;
}

export interface DesignCheck {
  ratio: number;
  /** The motor's own torque and speed at the three working points. */
  motorHoldNm: number;
  motorBurstNm: number;
  motorLiftRpm: number;
  lines: ScoreLine[];
  passes: boolean;
  /** Where the power goes while holding, lifting and bursting; null where the motor cannot reach. */
  holdSplit: PowerSplit | null;
  liftSplit: PowerSplit | null;
  burstSplit: PowerSplit | null;
}

/** The solver's verdict on a design through a gearbox: every line of the spec, from the solved curves. */
export function checkDesign(solved: SolvedDesign, ratio: number): DesignCheck {
  const motorHoldNm = SPEC.holdNm / ratio;
  const motorBurstNm = SPEC.burstNm / ratio;
  const motorLiftRpm = SPEC.liftRpm * ratio;
  const feelShare = (solved.rotor_inertia_kg_m2 * ratio * ratio) / ARM_INERTIA_KG_M2;
  const hold = (solved.continuous.torque_Nm[0] ?? 0) * ratio;
  const lift = torqueAt(solved.continuous, motorLiftRpm) * ratio;
  const burst = torqueAt(solved.peak, motorLiftRpm) * ratio;
  const lines: ScoreLine[] = [
    { id: 'hold', value: hold, target: SPEC.holdNm, passes: hold >= SPEC.holdNm },
    { id: 'lift', value: lift, target: SPEC.holdNm, passes: lift >= SPEC.holdNm },
    { id: 'burst', value: burst, target: SPEC.burstNm, passes: burst >= SPEC.burstNm },
    { id: 'feel', value: feelShare, target: SPEC.feelShare, passes: feelShare <= SPEC.feelShare },
  ];
  return {
    ratio, motorHoldNm, motorBurstNm, motorLiftRpm, lines,
    passes: lines.every((line) => line.passes),
    holdSplit: powerSplit(solved, motorHoldNm, 0),
    liftSplit: powerSplit(solved, motorHoldNm, motorLiftRpm),
    burstSplit: powerSplit(solved, motorBurstNm, motorLiftRpm),
  };
}

export type PosePrediction = 'down' | 'out' | 'up';
export const POSE_PREDICTIONS: readonly PosePrediction[] = ['down', 'out', 'up'];
export const CORRECT_POSE_PREDICTION: PosePrediction = 'out';

export type SizePrediction = 'same' | 'half' | 'quarter';
export const SIZE_PREDICTIONS: readonly SizePrediction[] = ['same', 'half', 'quarter'];
export const CORRECT_SIZE_PREDICTION: SizePrediction = 'quarter';

export type FeelPrediction = 'short' | 'long' | 'same';
export const FEEL_PREDICTIONS: readonly FeelPrediction[] = ['short', 'long', 'same'];
export const CORRECT_FEEL_PREDICTION: FeelPrediction = 'short';

export type HeatPrediction = 'half' | 'same' | 'double';
export const HEAT_PREDICTIONS: readonly HeatPrediction[] = ['half', 'same', 'double'];
export const CORRECT_HEAT_PREDICTION: HeatPrediction = 'same';

export interface ArmJointLabProgress {
  posePrediction: PosePrediction | null;
  sizePrediction: SizePrediction | null;
  feelPrediction: FeelPrediction | null;
  heatPrediction: HeatPrediction | null;
  /** The motor and gearbox chosen, and whether they passed the Gear step's hand checks. */
  stackMm: number | null;
  ratio: number | null;
  gearFits: boolean;
  /** The winding chosen, and whether it passed the Wind step's hand checks. */
  turns: number | null;
  turnsFits: boolean;
  /** Keys of the solves that have been earned, in the order earned. */
  solved: string[];
  /** The first design the solver passed on every line of the spec, as a design key. */
  verified: string | null;
}

export const createArmJointLabProgress = (): ArmJointLabProgress => ({
  posePrediction: null,
  sizePrediction: null,
  feelPrediction: null,
  heatPrediction: null,
  stackMm: null,
  ratio: null,
  gearFits: false,
  turns: null,
  turnsFits: false,
  solved: [],
  verified: null,
});

/** A finished lab, for a lesson reopened after it was completed: one design that passes. */
export const COMPLETED_DESIGN = { stackMm: 20, turns: 36, ratio: 10 } as const;
export const completedArmJointLabProgress = (): ArmJointLabProgress => ({
  posePrediction: CORRECT_POSE_PREDICTION,
  sizePrediction: CORRECT_SIZE_PREDICTION,
  feelPrediction: CORRECT_FEEL_PREDICTION,
  heatPrediction: CORRECT_HEAT_PREDICTION,
  stackMm: COMPLETED_DESIGN.stackMm,
  ratio: COMPLETED_DESIGN.ratio,
  gearFits: true,
  turns: COMPLETED_DESIGN.turns,
  turnsFits: true,
  solved: [MOTORS_KEY, solveKey(COMPLETED_DESIGN.stackMm, COMPLETED_DESIGN.turns)],
  verified: designKey(COMPLETED_DESIGN.stackMm, COMPLETED_DESIGN.turns, COMPLETED_DESIGN.ratio),
});

export const hasSolved = (progress: ArmJointLabProgress, key: string): boolean => progress.solved.includes(key);

/** Lab 1: the hardest pose predicted. */
export function specComplete(progress: ArmJointLabProgress): boolean {
  return progress.posePrediction !== null;
}

/** Lab 2: the short motor's torque predicted, then the three motors solved. */
export function sizeComplete(progress: ArmJointLabProgress): boolean {
  return specComplete(progress) && progress.sizePrediction !== null && hasSolved(progress, MOTORS_KEY);
}

/** Lab 3: the feel of two designs predicted, then a motor and gearbox chosen that pass the hand checks. */
export function gearComplete(progress: ArmJointLabProgress): boolean {
  return sizeComplete(progress) && progress.feelPrediction !== null
    && progress.stackMm !== null && progress.ratio !== null && progress.gearFits;
}

/** Lab 4: the heat after a rewind predicted, then a winding chosen that passes the hand checks. */
export function windComplete(progress: ArmJointLabProgress): boolean {
  return gearComplete(progress) && progress.heatPrediction !== null && progress.turns !== null && progress.turnsFits;
}

/** Lab 5: a design the solver has passed on every line. It stands while the learner tries others. */
export function verifyComplete(progress: ArmJointLabProgress): boolean {
  return progress.verified !== null;
}

export const armJointLabComplete = verifyComplete;

/** The solve key of the design in hand, once it is fully chosen. */
export function currentSolveKey(progress: ArmJointLabProgress): string | null {
  return progress.stackMm !== null && progress.turns !== null ? solveKey(progress.stackMm, progress.turns) : null;
}

/** Whether a solve may be asked for yet. */
export function canSolve(progress: ArmJointLabProgress, key: string): boolean {
  if (key === MOTORS_KEY) return specComplete(progress) && progress.sizePrediction !== null;
  return windComplete(progress) && key === currentSolveKey(progress);
}

export type ArmJointLabAction =
  | { type: 'predict-pose'; prediction: PosePrediction }
  | { type: 'predict-size'; prediction: SizePrediction }
  | { type: 'predict-feel'; prediction: FeelPrediction }
  | { type: 'predict-heat'; prediction: HeatPrediction }
  | { type: 'choose-gear'; stackMm: number; ratio: number; fits: boolean }
  | { type: 'choose-turns'; turns: number; fits: boolean }
  | { type: 'solved'; key: string }
  | { type: 'verified'; stackMm: number; turns: number; ratio: number }
  | { type: 'reset' };

const isOneOf = (options: readonly number[], value: unknown): value is number => options.includes(value as number);

/** Every checkpoint needs the one before it; predictions and designs may be revised. */
export function armJointLabReducer(progress: ArmJointLabProgress, action: ArmJointLabAction): ArmJointLabProgress {
  switch (action.type) {
    case 'reset':
      return createArmJointLabProgress();
    case 'predict-pose':
      if (!POSE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, posePrediction: action.prediction };
    case 'predict-size':
      if (!specComplete(progress)) return progress;
      if (!SIZE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, sizePrediction: action.prediction };
    case 'predict-feel':
      if (!sizeComplete(progress)) return progress;
      if (!FEEL_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, feelPrediction: action.prediction };
    case 'choose-gear': {
      if (!sizeComplete(progress) || progress.feelPrediction === null) return progress;
      if (!isOneOf(STACKS_MM, action.stackMm) || !isOneOf(RATIOS, action.ratio)) return progress;
      const changed = action.stackMm !== progress.stackMm || action.ratio !== progress.ratio;
      // A winding is chosen for one motor and gearbox: change those and it is chosen again.
      return {
        ...progress, stackMm: action.stackMm, ratio: action.ratio, gearFits: action.fits === true,
        turns: changed ? null : progress.turns, turnsFits: changed ? false : progress.turnsFits,
      };
    }
    case 'predict-heat':
      if (!gearComplete(progress)) return progress;
      if (!HEAT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, heatPrediction: action.prediction };
    case 'choose-turns':
      if (!gearComplete(progress) || progress.heatPrediction === null || !isOneOf(TURNS, action.turns)) return progress;
      return { ...progress, turns: action.turns, turnsFits: action.fits === true };
    case 'solved':
      if (!canSolve(progress, action.key) || hasSolved(progress, action.key)) return progress;
      return { ...progress, solved: [...progress.solved, action.key] };
    case 'verified':
      if (progress.verified !== null || !windComplete(progress)) return progress;
      if (action.stackMm !== progress.stackMm || action.turns !== progress.turns || action.ratio !== progress.ratio) return progress;
      if (!hasSolved(progress, solveKey(action.stackMm, action.turns))) return progress;
      return { ...progress, verified: designKey(action.stackMm, action.turns, action.ratio) };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredArmJointProgress(value: unknown): ArmJointLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof ArmJointLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  const number = (options: readonly number[], item: unknown): number | null => (isOneOf(options, item) ? item : null);
  const stackMm = number(STACKS_MM, stored.stackMm);
  const ratio = number(RATIOS, stored.ratio);
  const turns = stackMm !== null && ratio !== null ? number(TURNS, stored.turns) : null;
  const designs = STACKS_MM.flatMap((stack) => TURNS.map((count) => ({ stack, count })));
  const solveKeys = [MOTORS_KEY, ...designs.map((design) => solveKey(design.stack, design.count))];
  const designKeys = designs.flatMap((design) => RATIOS.map((gear) => designKey(design.stack, design.count, gear)));
  return {
    posePrediction: oneOf(POSE_PREDICTIONS, stored.posePrediction),
    sizePrediction: oneOf(SIZE_PREDICTIONS, stored.sizePrediction),
    feelPrediction: oneOf(FEEL_PREDICTIONS, stored.feelPrediction),
    heatPrediction: oneOf(HEAT_PREDICTIONS, stored.heatPrediction),
    stackMm,
    ratio,
    gearFits: stackMm !== null && ratio !== null && stored.gearFits === true,
    turns,
    turnsFits: turns !== null && stored.turnsFits === true,
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && solveKeys.includes(key))
      : [],
    verified: typeof stored.verified === 'string' && designKeys.includes(stored.verified) ? stored.verified : null,
  };
}
