/**
 * Lesson 20: speed, voltage and gear ratio, kept apart from the page so it
 * can be tested without a browser.
 *
 * The lesson reads the motor's torque at every speed on a battery, halves the
 * battery, then puts a gearbox between the motor and a joint and finds which
 * ratios fit, and what the joint feels of the rotor through each.
 */

/** The batteries the motor is run on, in volts. */
export const BUSES = [48, 24] as const;
export type Bus = typeof BUSES[number];
export const busKey = (bus: Bus): string => `bus:${bus}`;
export const ALL_KEYS: readonly string[] = BUSES.map(busKey);

/** The gearboxes on offer: turns of the motor for one turn of the joint. */
export const RATIOS = [5, 10, 20, 40] as const;
export type Ratio = typeof RATIOS[number];

/** What the joint must do all day: hold this torque while moving at this speed. */
export const JOINT = { torqueNm: 60, speedRpm: 90 } as const;
/** A heavy lower leg the joint swings, for scale. An illustrative value. */
export const LINK_INERTIA_KG_M2 = 0.05;
/** The gearbox the Feel step asks about. */
export const FEEL_RATIO = 10;
/** The 14-pole motor's cogging swing, from Lesson 19: small, and only roughly known. */
export const COGGING_NM = 0.07;

const RAD_PER_S_PER_RPM = (2 * Math.PI) / 60;

/** Power in watts from a torque in N·m and a speed in rpm. */
export const powerW = (torqueNm: number, speedRpm: number): number => torqueNm * speedRpm * RAD_PER_S_PER_RPM;
export const JOINT_POWER_W = powerW(JOINT.torqueNm, JOINT.speedRpm);

/** A torque-speed curve: the torque the motor can give at each speed. */
export interface TorqueSpeedCurve {
  speed_rpm: readonly number[];
  torque_Nm: readonly number[];
}

/** The torque a curve gives at a speed, read between its points; nothing past its last point. */
export function torqueAt(curve: TorqueSpeedCurve, speedRpm: number): number {
  const { speed_rpm: speeds, torque_Nm: torques } = curve;
  if (speeds.length === 0 || speedRpm < 0 || speedRpm > speeds[speeds.length - 1]) return 0;
  if (speedRpm <= speeds[0]) return torques[0];
  const upper = speeds.findIndex((speed) => speed >= speedRpm);
  const lower = upper - 1;
  const share = (speedRpm - speeds[lower]) / (speeds[upper] - speeds[lower]);
  return Math.max(0, torques[lower] * (1 - share) + torques[upper] * share);
}

export type RatioVerdict = 'torque' | 'fits' | 'speed';

export interface RatioCheck {
  ratio: number;
  /** What the joint's demand asks of the motor. */
  motorSpeedRpm: number;
  motorTorqueNm: number;
  /** What the motor can give at that speed. */
  availableNm: number;
  /** The joint's torque at standstill, and at the joint's speed. */
  jointStallNm: number;
  jointAvailableNm: number;
  verdict: RatioVerdict;
}

/**
 * Whether a gearbox lets the motor meet a joint's demand. The gearbox turns
 * the motor `ratio` times faster than the joint and multiplies its torque by
 * `ratio`; its own friction is left out.
 */
export function checkRatio(
  curve: TorqueSpeedCurve, ratio: number, joint: { torqueNm: number; speedRpm: number } = JOINT,
): RatioCheck {
  const motorSpeedRpm = joint.speedRpm * ratio;
  const motorTorqueNm = joint.torqueNm / ratio;
  const availableNm = torqueAt(curve, motorSpeedRpm);
  const stallNm = curve.torque_Nm[0] ?? 0;
  // Too little torque even standing still, or enough standing still but not at the joint's speed.
  const verdict: RatioVerdict = motorTorqueNm > stallNm ? 'torque' : availableNm < motorTorqueNm ? 'speed' : 'fits';
  return {
    ratio, motorSpeedRpm, motorTorqueNm, availableNm,
    jointStallNm: stallNm * ratio, jointAvailableNm: availableNm * ratio, verdict,
  };
}

/** The rotor's inertia as the joint feels it through a gearbox: the ratio squared times its own. */
export const reflectedInertia = (rotorInertiaKgM2: number, ratio: number): number => rotorInertiaKgM2 * ratio * ratio;

export type CornerPrediction = 'flat' | 'steady' | 'corner';
export const CORNER_PREDICTIONS: readonly CornerPrediction[] = ['flat', 'steady', 'corner'];
export const CORRECT_CORNER_PREDICTION: CornerPrediction = 'corner';

export type VoltsPrediction = 'same' | 'half' | 'quarter';
export const VOLTS_PREDICTIONS: readonly VoltsPrediction[] = ['same', 'half', 'quarter'];
export const CORRECT_VOLTS_PREDICTION: VoltsPrediction = 'half';

export type PowerPrediction = 'ten' | 'same' | 'tenth';
export const POWER_PREDICTIONS: readonly PowerPrediction[] = ['ten', 'same', 'tenth'];
export const CORRECT_POWER_PREDICTION: PowerPrediction = 'same';

/** Through FEEL_RATIO, the rotor as the joint feels it, against the lower leg. */
export type InertiaPrediction = 'lighter' | 'same' | 'heavier';
export const INERTIA_PREDICTIONS: readonly InertiaPrediction[] = ['lighter', 'same', 'heavier'];
export const CORRECT_INERTIA_PREDICTION: InertiaPrediction = 'heavier';

/**
 * Which answer is right for a rotor: much lighter below half the leg, about
 * the same up to 1.25 times it, heavier above that.
 */
export function inertiaAnswer(rotorInertiaKgM2: number, ratio = FEEL_RATIO, link = LINK_INERTIA_KG_M2): InertiaPrediction {
  const times = reflectedInertia(rotorInertiaKgM2, ratio) / link;
  return times < 0.5 ? 'lighter' : times <= 1.25 ? 'same' : 'heavier';
}

/** Which steps the lesson goes through after the Gear step, in order. */
export const AFTER_GEAR = ['inertia', 'choose', 'check'] as const;
export type AfterGear = typeof AFTER_GEAR[number];
/** A stored after-Gear panel read back from the tab, or null when it is not one. */
export const readStoredAfterGear = (value: unknown): AfterGear | null => (
  (AFTER_GEAR as readonly unknown[]).includes(value) ? value as AfterGear : null
);

export type RatioChoice = 'ten' | 'twenty' | 'either';
export const RATIO_CHOICES: readonly RatioChoice[] = ['ten', 'twenty', 'either'];
export const CORRECT_RATIO_CHOICE: RatioChoice = 'ten';

export interface SpeedGearLabProgress {
  cornerPrediction: CornerPrediction | null;
  voltsPrediction: VoltsPrediction | null;
  powerPrediction: PowerPrediction | null;
  /** Gearboxes tried against the joint, in the order tried. */
  ratiosTried: number[];
  inertiaPrediction: InertiaPrediction | null;
  ratioChoice: RatioChoice | null;
  /** Keys of the solves that have been earned, in the order earned. */
  solved: string[];
}

export const createSpeedGearLabProgress = (): SpeedGearLabProgress => ({
  cornerPrediction: null,
  voltsPrediction: null,
  powerPrediction: null,
  ratiosTried: [],
  inertiaPrediction: null,
  ratioChoice: null,
  solved: [],
});

export const completedSpeedGearLabProgress = (): SpeedGearLabProgress => ({
  cornerPrediction: CORRECT_CORNER_PREDICTION,
  voltsPrediction: CORRECT_VOLTS_PREDICTION,
  powerPrediction: CORRECT_POWER_PREDICTION,
  ratiosTried: [...RATIOS],
  inertiaPrediction: CORRECT_INERTIA_PREDICTION,
  ratioChoice: CORRECT_RATIO_CHOICE,
  solved: [...ALL_KEYS],
});

export const hasSolved = (progress: SpeedGearLabProgress, key: string): boolean => progress.solved.includes(key);

/** Lab 1: the torque at speed predicted, then the motor mapped on 48 V. */
export function cornerComplete(progress: SpeedGearLabProgress): boolean {
  return progress.cornerPrediction !== null && hasSolved(progress, busKey(48));
}

/** Lab 2: half the battery predicted, then read on 24 V. */
export function voltsComplete(progress: SpeedGearLabProgress): boolean {
  return cornerComplete(progress) && progress.voltsPrediction !== null && hasSolved(progress, busKey(24));
}

/** Lab 3: the power through a gearbox predicted, then every gearbox tried. */
export function gearComplete(progress: SpeedGearLabProgress): boolean {
  return voltsComplete(progress) && progress.powerPrediction !== null
    && RATIOS.every((ratio) => progress.ratiosTried.includes(ratio));
}

/** Lab 4: what the joint feels of the rotor predicted. */
export function inertiaComplete(progress: SpeedGearLabProgress): boolean {
  return gearComplete(progress) && progress.inertiaPrediction !== null;
}

/** Lab 5: a gearbox chosen for the knee. */
export function chooseComplete(progress: SpeedGearLabProgress): boolean {
  return inertiaComplete(progress) && progress.ratioChoice !== null;
}

export const speedGearLabComplete = chooseComplete;

/** Whether a solve may be asked for yet. */
export function canSolve(progress: SpeedGearLabProgress, key: string): boolean {
  if (key === busKey(48)) return progress.cornerPrediction !== null;
  if (key === busKey(24)) return cornerComplete(progress) && progress.voltsPrediction !== null;
  return false;
}

export type SpeedGearLabAction =
  | { type: 'predict-corner'; prediction: CornerPrediction }
  | { type: 'predict-volts'; prediction: VoltsPrediction }
  | { type: 'predict-power'; prediction: PowerPrediction }
  | { type: 'try-ratio'; ratio: number }
  | { type: 'predict-inertia'; prediction: InertiaPrediction }
  | { type: 'choose-ratio'; choice: RatioChoice }
  | { type: 'solved'; key: string }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions and choices may be revised. */
export function speedGearLabReducer(progress: SpeedGearLabProgress, action: SpeedGearLabAction): SpeedGearLabProgress {
  switch (action.type) {
    case 'reset':
      return createSpeedGearLabProgress();
    case 'predict-corner':
      if (!CORNER_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, cornerPrediction: action.prediction };
    case 'predict-volts':
      if (!cornerComplete(progress)) return progress;
      if (!VOLTS_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, voltsPrediction: action.prediction };
    case 'predict-power':
      if (!voltsComplete(progress)) return progress;
      if (!POWER_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, powerPrediction: action.prediction };
    case 'try-ratio':
      if (!voltsComplete(progress) || progress.powerPrediction === null) return progress;
      if (!(RATIOS as readonly number[]).includes(action.ratio) || progress.ratiosTried.includes(action.ratio)) return progress;
      return { ...progress, ratiosTried: [...progress.ratiosTried, action.ratio] };
    case 'predict-inertia':
      if (!gearComplete(progress)) return progress;
      if (!INERTIA_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, inertiaPrediction: action.prediction };
    case 'choose-ratio':
      if (!inertiaComplete(progress)) return progress;
      if (!RATIO_CHOICES.includes(action.choice)) return progress;
      return { ...progress, ratioChoice: action.choice };
    case 'solved':
      if (!canSolve(progress, action.key) || hasSolved(progress, action.key)) return progress;
      return { ...progress, solved: [...progress.solved, action.key] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredSpeedGearProgress(value: unknown): SpeedGearLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof SpeedGearLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  return {
    cornerPrediction: oneOf(CORNER_PREDICTIONS, stored.cornerPrediction),
    voltsPrediction: oneOf(VOLTS_PREDICTIONS, stored.voltsPrediction),
    powerPrediction: oneOf(POWER_PREDICTIONS, stored.powerPrediction),
    ratiosTried: Array.isArray(stored.ratiosTried)
      ? [...new Set((stored.ratiosTried as unknown[]).filter((ratio): ratio is number => (
        typeof ratio === 'number' && (RATIOS as readonly number[]).includes(ratio)
      )))]
      : [],
    inertiaPrediction: oneOf(INERTIA_PREDICTIONS, stored.inertiaPrediction),
    ratioChoice: oneOf(RATIO_CHOICES, stored.ratioChoice),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && ALL_KEYS.includes(key))
      : [],
  };
}
