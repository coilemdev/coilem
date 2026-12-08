/**
 * Lesson 11: the numbers and the checkpoints, kept apart from the page so they
 * can be tested without a browser.
 *
 * Units are the ones a datasheet and the Results view use: voltages are
 * line-to-line rms, currents are rms, Ke is in V/krpm, Kv in rpm per peak
 * line-to-line volt and Kt in N·m per rms ampere.
 */

export const LAB_SPEEDS_RPM = [500, 1000, 2000, 3000] as const;
export const LAB_REFERENCE_RPM = 1000;
export const LAB_PREDICTION_RPM = 2000;
export const LAB_LOW_CURRENT_A = 5;
export const LAB_HIGH_CURRENT_A = 10;
export const LAB_CURRENTS_A = [LAB_LOW_CURRENT_A, LAB_HIGH_CURRENT_A] as const;
/** The current the outrunner is driven at for its one torque reading. */
export const OUTRUNNER_CURRENT_A = 5;
export const JOB = { torqueNm: 1, rpm: 3000 } as const;
export const JOB_BATTERIES_V = [12, 24, 48] as const;

const RAD_PER_S_PER_RPM = (2 * Math.PI) / 60;

/**
 * Kt × Kv for an ideal three-phase motor, from power balance:
 * √3 · V · I = T · ω, with Kv counted on the peak of the line-to-line voltage.
 * It works out to 60·√3 / (2π·√2) ≈ 11.7.
 */
export const KT_KV_PRODUCT = (60 * Math.sqrt(3)) / (2 * Math.PI * Math.SQRT2);

/** How the outrunner's Kt should compare with the first motor's, given its Kv. */
export type KtPrediction = 'larger' | 'same' | 'smaller';
export const KT_PREDICTIONS: readonly KtPrediction[] = ['larger', 'same', 'smaller'];
export const CORRECT_KT_PREDICTION: KtPrediction = 'smaller';

/** What Kt × Kv comes to, asked before the Compare check. */
export type ProductPrediction = 'one' | 'constant' | 'kv';
export const PRODUCT_PREDICTIONS: readonly ProductPrediction[] = ['one', 'constant', 'kv'];
export const CORRECT_PRODUCT_PREDICTION: ProductPrediction = 'constant';

export type ScalePrediction = 'same' | 'double' | 'quadruple';
export const SCALE_PREDICTIONS: readonly ScalePrediction[] = ['same', 'double', 'quadruple'];
export const CORRECT_SCALE_PREDICTION: ScalePrediction = 'double';

/** Line-to-line rms volts the unloaded motor generates at a speed. */
export function backEmfAtSpeed(keVPerKrpm: number, rpm: number): number {
  return (keVPerKrpm * rpm) / 1000;
}

/** Kv is Ke turned upside down, counted on the peak of the voltage. */
export function kvFromKe(keVPerKrpm: number): number {
  return 1000 / (Math.SQRT2 * keVPerKrpm);
}

/** The torque constant the speed constant predicts, in N·m per rms ampere. */
export function ktFromKv(kvRpmPerV: number): number {
  return KT_KV_PRODUCT / kvRpmPerV;
}

export function percentDifference(value: number, reference: number): number {
  return ((value - reference) / reference) * 100;
}

export interface PowerBalance {
  electricalW: number;
  mechanicalW: number;
  differencePct: number;
}

/** Electrical power into the back-EMF against mechanical power at the shaft. */
export function powerBalance(input: {
  keVPerKrpm: number;
  torqueNm: number;
  currentA: number;
  rpm: number;
}): PowerBalance {
  const electricalW = Math.sqrt(3) * backEmfAtSpeed(input.keVPerKrpm, input.rpm) * input.currentA;
  const mechanicalW = input.torqueNm * input.rpm * RAD_PER_S_PER_RPM;
  return { electricalW, mechanicalW, differencePct: percentDifference(mechanicalW, electricalW) };
}

export interface JobCheck {
  /** Speed at which back-EMF uses the whole battery; no torque is left there. */
  noLoadRpm: number;
  reachable: boolean;
  currentA: number;
  powerW: number;
}

/**
 * Whether a battery can turn the motor at the job's speed, and what the job
 * costs in current. The inverter's largest line-to-line peak is the battery
 * voltage, so the speed ceiling is Kv × battery volts. Winding voltage drop is
 * left out; Lesson 10 keeps a reserve for it.
 */
export function jobCheck(input: {
  kvRpmPerV: number;
  ktNmPerA: number;
  batteryV: number;
  torqueNm: number;
  rpm: number;
}): JobCheck {
  const noLoadRpm = input.kvRpmPerV * input.batteryV;
  return {
    noLoadRpm,
    reachable: noLoadRpm >= input.rpm,
    currentA: input.torqueNm / input.ktNmPerA,
    powerW: input.torqueNm * input.rpm * RAD_PER_S_PER_RPM,
  };
}

/** The smallest battery whose top speed reaches the job, or null when none does. */
export function smallestBatteryForJob(kvRpmPerV: number, rpm: number = JOB.rpm): number | null {
  return JOB_BATTERIES_V.find((volts) => kvRpmPerV * volts >= rpm) ?? null;
}

/** The share of the battery's voltage left over at the job speed, as a percentage. */
export function voltageLeftPct(kvRpmPerV: number, batteryV: number, rpm: number = JOB.rpm): number {
  return (1 - rpm / (kvRpmPerV * batteryV)) * 100;
}

const isJobBattery = (volts: unknown): volts is number => (
  typeof volts === 'number' && (JOB_BATTERIES_V as readonly number[]).includes(volts)
);

/** The currents among the power points read so far; the check needs both. */
export function pointCurrentsRead(progress: MotorConstantsLabProgress): number[] {
  const currents = progress.pointsInspected.map((key) => Number(key.split('-')[1]));
  return LAB_CURRENTS_A.filter((currentA) => currents.includes(currentA));
}

export interface MotorConstantsLabProgress {
  spun: boolean;
  speedPrediction: ScalePrediction | null;
  speedsInspected: number[];
  lowSolved: boolean;
  torquePrediction: ScalePrediction | null;
  highSolved: boolean;
  productPrediction: ProductPrediction | null;
  compared: boolean;
  pointsInspected: string[];
  outrunnerSpun: boolean;
  outrunnerPrediction: KtPrediction | null;
  outrunnerLoaded: boolean;
  batteryPrediction: number | null;
  jobFailSeen: boolean;
  jobOkSeen: boolean;
}

export const createMotorConstantsLabProgress = (): MotorConstantsLabProgress => ({
  spun: false,
  speedPrediction: null,
  speedsInspected: [],
  lowSolved: false,
  torquePrediction: null,
  highSolved: false,
  productPrediction: null,
  compared: false,
  pointsInspected: [],
  outrunnerSpun: false,
  outrunnerPrediction: null,
  outrunnerLoaded: false,
  batteryPrediction: null,
  jobFailSeen: false,
  jobOkSeen: false,
});

export const completedMotorConstantsLabProgress = (): MotorConstantsLabProgress => ({
  spun: true,
  speedPrediction: CORRECT_SCALE_PREDICTION,
  speedsInspected: [LAB_REFERENCE_RPM, LAB_PREDICTION_RPM],
  lowSolved: true,
  torquePrediction: CORRECT_SCALE_PREDICTION,
  highSolved: true,
  productPrediction: CORRECT_PRODUCT_PREDICTION,
  compared: true,
  pointsInspected: ['1000-5', '2000-10'],
  outrunnerSpun: true,
  outrunnerPrediction: CORRECT_KT_PREDICTION,
  outrunnerLoaded: true,
  batteryPrediction: JOB_BATTERIES_V[JOB_BATTERIES_V.length - 1],
  jobFailSeen: true,
  jobOkSeen: true,
});

/** Lab 1: spun, predicted, and the prediction checked at 2,000 rpm. */
export function spinComplete(progress: MotorConstantsLabProgress): boolean {
  return progress.spun && progress.speedPrediction !== null
    && progress.speedsInspected.includes(LAB_PREDICTION_RPM);
}

/** Lab 2: torque measured at both currents, with a prediction in between. */
export function loadComplete(progress: MotorConstantsLabProgress): boolean {
  return spinComplete(progress) && progress.lowSolved
    && progress.torquePrediction !== null && progress.highSolved;
}

/**
 * Lab 3: Kt compared with Kv, and power balance read at both currents. Two
 * speeds at one current test nothing new: both powers scale with speed.
 */
export function compareComplete(progress: MotorConstantsLabProgress): boolean {
  return loadComplete(progress) && progress.compared
    && pointCurrentsRead(progress).length >= LAB_CURRENTS_A.length;
}

/** Lab 4: the same two measurements on the outrunner, with Kt predicted from Kv. */
export function outrunnerComplete(progress: MotorConstantsLabProgress): boolean {
  return compareComplete(progress) && progress.outrunnerSpun
    && progress.outrunnerPrediction !== null && progress.outrunnerLoaded;
}

/** Lab 5: a battery predicted, then one that cannot reach the speed and one that can. */
export function jobComplete(progress: MotorConstantsLabProgress): boolean {
  return outrunnerComplete(progress) && progress.jobFailSeen && progress.jobOkSeen;
}

export const motorConstantsLabComplete = jobComplete;

export type MotorConstantsLabAction =
  | { type: 'spun' }
  | { type: 'predict-speed'; prediction: ScalePrediction }
  | { type: 'inspect-speed'; rpm: number }
  | { type: 'solved'; currentA: number }
  | { type: 'predict-torque'; prediction: ScalePrediction }
  | { type: 'predict-product'; prediction: ProductPrediction }
  | { type: 'compare' }
  | { type: 'inspect-point'; rpm: number; currentA: number }
  | { type: 'outrunner-spun' }
  | { type: 'predict-outrunner'; prediction: KtPrediction }
  | { type: 'outrunner-loaded' }
  | { type: 'predict-battery'; batteryV: number }
  | { type: 'try-battery'; reachable: boolean }
  | { type: 'reset' };

const isLabSpeed = (rpm: number) => (LAB_SPEEDS_RPM as readonly number[]).includes(rpm);
const isLabCurrent = (currentA: number) => (LAB_CURRENTS_A as readonly number[]).includes(currentA);

/**
 * Every checkpoint needs the one before it, so a step cannot be earned out of
 * order: no speed reading before the prediction, no second torque solve before
 * the torque prediction, no battery choice before the outrunner, and so on.
 */
export function motorConstantsLabReducer(
  progress: MotorConstantsLabProgress,
  action: MotorConstantsLabAction,
): MotorConstantsLabProgress {
  switch (action.type) {
    case 'reset':
      return createMotorConstantsLabProgress();
    case 'spun':
      return progress.spun
        ? progress
        : { ...progress, spun: true, speedsInspected: [LAB_REFERENCE_RPM] };
    case 'predict-speed':
      if (!progress.spun) return progress;
      if (!SCALE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, speedPrediction: action.prediction };
    case 'inspect-speed':
      if (progress.speedPrediction === null || !isLabSpeed(action.rpm)) return progress;
      if (progress.speedsInspected.includes(action.rpm)) return progress;
      return { ...progress, speedsInspected: [...progress.speedsInspected, action.rpm] };
    case 'solved':
      if (!spinComplete(progress)) return progress;
      if (action.currentA === LAB_LOW_CURRENT_A) {
        return progress.lowSolved ? progress : { ...progress, lowSolved: true };
      }
      if (action.currentA === LAB_HIGH_CURRENT_A) {
        if (!progress.lowSolved || progress.torquePrediction === null || progress.highSolved) return progress;
        return { ...progress, highSolved: true };
      }
      return progress;
    case 'predict-torque':
      if (!progress.lowSolved) return progress;
      if (!SCALE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, torquePrediction: action.prediction };
    case 'predict-product':
      if (!loadComplete(progress)) return progress;
      if (!PRODUCT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, productPrediction: action.prediction };
    case 'compare':
      if (!loadComplete(progress) || progress.productPrediction === null || progress.compared) return progress;
      return { ...progress, compared: true };
    case 'inspect-point': {
      if (!progress.compared || !isLabSpeed(action.rpm) || !isLabCurrent(action.currentA)) return progress;
      const key = `${action.rpm}-${action.currentA}`;
      if (progress.pointsInspected.includes(key)) return progress;
      return { ...progress, pointsInspected: [...progress.pointsInspected, key] };
    }
    case 'outrunner-spun':
      if (!compareComplete(progress) || progress.outrunnerSpun) return progress;
      return { ...progress, outrunnerSpun: true };
    case 'predict-outrunner':
      if (!progress.outrunnerSpun) return progress;
      if (!KT_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, outrunnerPrediction: action.prediction };
    case 'outrunner-loaded':
      if (progress.outrunnerPrediction === null || progress.outrunnerLoaded) return progress;
      return { ...progress, outrunnerLoaded: true };
    case 'predict-battery':
      if (!outrunnerComplete(progress)) return progress;
      if (!isJobBattery(action.batteryV)) return progress;
      return { ...progress, batteryPrediction: action.batteryV };
    case 'try-battery':
      if (!outrunnerComplete(progress) || progress.batteryPrediction === null) return progress;
      if (action.reachable) return progress.jobOkSeen ? progress : { ...progress, jobOkSeen: true };
      return progress.jobFailSeen ? progress : { ...progress, jobFailSeen: true };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredMotorConstantsProgress(value: unknown): MotorConstantsLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof MotorConstantsLabProgress, unknown>>;
  const prediction = (item: unknown): ScalePrediction | null => (
    SCALE_PREDICTIONS.includes(item as ScalePrediction) ? item as ScalePrediction : null
  );
  const numbers = (item: unknown) => (
    Array.isArray(item) ? item.filter((entry): entry is number => typeof entry === 'number' && isLabSpeed(entry)) : []
  );
  const points = (item: unknown) => (
    Array.isArray(item)
      ? item.filter((entry): entry is string => typeof entry === 'string' && /^\d+-\d+$/.test(entry)).slice(0, 8)
      : []
  );
  return {
    spun: stored.spun === true,
    speedPrediction: prediction(stored.speedPrediction),
    speedsInspected: numbers(stored.speedsInspected),
    lowSolved: stored.lowSolved === true,
    torquePrediction: prediction(stored.torquePrediction),
    highSolved: stored.highSolved === true,
    productPrediction: PRODUCT_PREDICTIONS.includes(stored.productPrediction as ProductPrediction)
      ? stored.productPrediction as ProductPrediction : null,
    compared: stored.compared === true,
    pointsInspected: points(stored.pointsInspected),
    outrunnerSpun: stored.outrunnerSpun === true,
    outrunnerPrediction: KT_PREDICTIONS.includes(stored.outrunnerPrediction as KtPrediction)
      ? stored.outrunnerPrediction as KtPrediction : null,
    outrunnerLoaded: stored.outrunnerLoaded === true,
    batteryPrediction: isJobBattery(stored.batteryPrediction) ? stored.batteryPrediction : null,
    jobFailSeen: stored.jobFailSeen === true,
    jobOkSeen: stored.jobOkSeen === true,
  };
}
