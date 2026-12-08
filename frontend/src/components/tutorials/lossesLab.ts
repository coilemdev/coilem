/**
 * Lesson 21: losses and efficiency, kept apart from the page so it can be
 * tested without a browser.
 *
 * The lesson asks where the battery's power goes: out of the shaft as work,
 * into the copper as heat, or into the steel as heat. It reads all three from
 * a solved map of the motor, at a held load, a moving load, a light fast one,
 * and through two gearboxes.
 */

export const SOLVE_KEY = 'map';
export const ALL_KEYS: readonly string[] = [SOLVE_KEY];

/** The knee of Lesson 20: what it holds, how fast it moves, and its gearbox. */
export const KNEE = { torqueNm: 60, speedRpm: 90 } as const;
export const RATIOS = [10, 20] as const;
/** Motor speeds the held load is then moved at, through the 10:1 gearbox. */
export const MOVE_SPEEDS = [0, 100, 300, 900] as const;
/** A light load, and the speeds it is spun at. */
export const LIGHT_TORQUE_NM = 1;
export const IRON_SPEEDS = [500, 1000, 2000, 3000] as const;
/** Joints on the robot of the gearbox example. An illustrative count. */
export const ROBOT_JOINTS = 12;
/** Two datasheets for the last exercise: peak efficiency in percent and Km in N·m/√W. */
export const MOTOR_A = { name: 'A', peakEfficiencyPct: 95, km: 0.4 } as const;
export const MOTOR_B = { name: 'B', peakEfficiencyPct: 90, km: 0.6 } as const;
export const CHOICE_HOLD_NM = 3;

const RAD_PER_S_PER_RPM = (2 * Math.PI) / 60;

/** A grid of losses: one row of each matrix for each torque, one column for each speed. */
export interface LossMap {
  speed_rpm: readonly number[];
  torque_Nm: readonly number[];
  copper_loss_W: ReadonlyArray<ReadonlyArray<number | null>>;
  iron_loss_W: ReadonlyArray<ReadonlyArray<number | null>>;
}

export interface PowerSplit {
  torqueNm: number;
  speedRpm: number;
  /** Work out of the shaft, and the two heats, in watts. */
  outW: number;
  copperW: number;
  ironW: number;
  inW: number;
  efficiencyPct: number;
}

/** Where on an axis a value sits: the point below it and the share of the way to the next. */
function bracket(axis: readonly number[], value: number): { low: number; share: number } {
  const last = axis.length - 1;
  if (value <= axis[0]) return { low: 0, share: 0 };
  if (value >= axis[last]) return { low: last - 1, share: 1 };
  const upper = axis.findIndex((item) => item >= value);
  return { low: upper - 1, share: (value - axis[upper - 1]) / (axis[upper] - axis[upper - 1]) };
}

/** A matrix read between its four nearest grid points; null if any of them is out of the motor's reach. */
function between(
  matrix: ReadonlyArray<ReadonlyArray<number | null>>,
  row: { low: number; share: number }, column: { low: number; share: number },
): number | null {
  const corners = [
    matrix[row.low]?.[column.low], matrix[row.low]?.[column.low + 1],
    matrix[row.low + 1]?.[column.low], matrix[row.low + 1]?.[column.low + 1],
  ];
  // A corner with no weight is not needed, so it may be out of reach.
  const weights = [
    (1 - row.share) * (1 - column.share), (1 - row.share) * column.share,
    row.share * (1 - column.share), row.share * column.share,
  ];
  let total = 0;
  for (let index = 0; index < 4; index += 1) {
    if (weights[index] === 0) continue;
    const corner = corners[index];
    if (corner === null || corner === undefined) return null;
    total += corner * weights[index];
  }
  return total;
}

/**
 * Where the power goes at one torque and speed, read from the map.
 *
 * Below the map's first speed the copper heat is the first column's, because
 * copper heat follows current and not speed, and the iron heat is scaled down
 * to nothing at standstill. Below the map's first torque the copper heat is
 * scaled with the torque squared. Null where the motor cannot reach.
 */
export function powerSplit(map: LossMap, torqueNm: number, speedRpm: number): PowerSplit | null {
  const { speed_rpm: speeds, torque_Nm: torques } = map;
  if (speeds.length < 2 || torques.length < 2 || torqueNm < 0 || speedRpm < 0) return null;
  if (speedRpm > speeds[speeds.length - 1] || torqueNm > torques[torques.length - 1]) return null;
  const row = bracket(torques, torqueNm);
  const column = bracket(speeds, speedRpm);
  let copperW = between(map.copper_loss_W, row, column);
  let ironW = between(map.iron_loss_W, row, column);
  if (copperW === null || ironW === null) return null;
  if (speedRpm < speeds[0]) ironW *= speedRpm / speeds[0];
  if (torqueNm < torques[0]) copperW *= (torqueNm / torques[0]) ** 2;
  const outW = torqueNm * speedRpm * RAD_PER_S_PER_RPM;
  const inW = outW + copperW + ironW;
  return { torqueNm, speedRpm, outW, copperW, ironW, inW, efficiencyPct: inW > 0 ? (outW / inW) * 100 : 0 };
}

/** The copper heat of holding a torque still, from a motor's Km: (torque ÷ Km) squared. */
export const holdingHeatW = (torqueNm: number, km: number): number => (torqueNm / km) ** 2;

export type HoldPrediction = 'most' | 'half' | 'none';
export const HOLD_PREDICTIONS: readonly HoldPrediction[] = ['most', 'half', 'none'];
export const CORRECT_HOLD_PREDICTION: HoldPrediction = 'none';

export type MovePrediction = 'rises' | 'same' | 'falls';
export const MOVE_PREDICTIONS: readonly MovePrediction[] = ['rises', 'same', 'falls'];
export const CORRECT_MOVE_PREDICTION: MovePrediction = 'same';

export type IronPrediction = 'same' | 'double' | 'falls';
export const IRON_PREDICTIONS: readonly IronPrediction[] = ['same', 'double', 'falls'];
export const CORRECT_IRON_PREDICTION: IronPrediction = 'double';

export type GearPrediction = 'same' | 'half' | 'quarter';
export const GEAR_PREDICTIONS: readonly GearPrediction[] = ['same', 'half', 'quarter'];
export const CORRECT_GEAR_PREDICTION: GearPrediction = 'quarter';

export type MotorChoice = 'a' | 'b' | 'same';
export const MOTOR_CHOICES: readonly MotorChoice[] = ['a', 'b', 'same'];
export const CORRECT_MOTOR_CHOICE: MotorChoice = 'b';

export interface LossesLabProgress {
  holdPrediction: HoldPrediction | null;
  movePrediction: MovePrediction | null;
  ironPrediction: IronPrediction | null;
  gearPrediction: GearPrediction | null;
  motorChoice: MotorChoice | null;
  /** Keys of the solves that have been earned, in the order earned. */
  solved: string[];
}

export const createLossesLabProgress = (): LossesLabProgress => ({
  holdPrediction: null,
  movePrediction: null,
  ironPrediction: null,
  gearPrediction: null,
  motorChoice: null,
  solved: [],
});

export const completedLossesLabProgress = (): LossesLabProgress => ({
  holdPrediction: CORRECT_HOLD_PREDICTION,
  movePrediction: CORRECT_MOVE_PREDICTION,
  ironPrediction: CORRECT_IRON_PREDICTION,
  gearPrediction: CORRECT_GEAR_PREDICTION,
  motorChoice: CORRECT_MOTOR_CHOICE,
  solved: [...ALL_KEYS],
});

export const hasSolved = (progress: LossesLabProgress, key: string): boolean => progress.solved.includes(key);

/** Lab 1: the work from a held load predicted, then the motor's losses read. */
export function holdComplete(progress: LossesLabProgress): boolean {
  return progress.holdPrediction !== null && hasSolved(progress, SOLVE_KEY);
}

/** Lab 2: the copper heat of a moving load predicted. */
export function moveComplete(progress: LossesLabProgress): boolean {
  return holdComplete(progress) && progress.movePrediction !== null;
}

/** Lab 3: the iron heat at twice the speed predicted. */
export function ironComplete(progress: LossesLabProgress): boolean {
  return moveComplete(progress) && progress.ironPrediction !== null;
}

/** Lab 4: the holding heat through twice the gear ratio predicted. */
export function gearComplete(progress: LossesLabProgress): boolean {
  return ironComplete(progress) && progress.gearPrediction !== null;
}

/** Lab 5: a motor chosen for a robot that mostly stands. */
export function chooseComplete(progress: LossesLabProgress): boolean {
  return gearComplete(progress) && progress.motorChoice !== null;
}

export const lossesLabComplete = chooseComplete;

/** Whether a solve may be asked for yet. */
export function canSolve(progress: LossesLabProgress, key: string): boolean {
  return key === SOLVE_KEY && progress.holdPrediction !== null;
}

export type LossesLabAction =
  | { type: 'predict-hold'; prediction: HoldPrediction }
  | { type: 'predict-move'; prediction: MovePrediction }
  | { type: 'predict-iron'; prediction: IronPrediction }
  | { type: 'predict-gear'; prediction: GearPrediction }
  | { type: 'choose-motor'; choice: MotorChoice }
  | { type: 'solved'; key: string }
  | { type: 'reset' };

/** Every checkpoint needs the one before it; predictions and choices may be revised. */
export function lossesLabReducer(progress: LossesLabProgress, action: LossesLabAction): LossesLabProgress {
  switch (action.type) {
    case 'reset':
      return createLossesLabProgress();
    case 'predict-hold':
      if (!HOLD_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, holdPrediction: action.prediction };
    case 'predict-move':
      if (!holdComplete(progress)) return progress;
      if (!MOVE_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, movePrediction: action.prediction };
    case 'predict-iron':
      if (!moveComplete(progress)) return progress;
      if (!IRON_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, ironPrediction: action.prediction };
    case 'predict-gear':
      if (!ironComplete(progress)) return progress;
      if (!GEAR_PREDICTIONS.includes(action.prediction)) return progress;
      return { ...progress, gearPrediction: action.prediction };
    case 'choose-motor':
      if (!gearComplete(progress)) return progress;
      if (!MOTOR_CHOICES.includes(action.choice)) return progress;
      return { ...progress, motorChoice: action.choice };
    case 'solved':
      if (!canSolve(progress, action.key) || hasSolved(progress, action.key)) return progress;
      return { ...progress, solved: [...progress.solved, action.key] };
    default:
      return progress;
  }
}

/** Stored progress read back from the tab, or null when it is not usable. */
export function readStoredLossesProgress(value: unknown): LossesLabProgress | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Record<keyof LossesLabProgress, unknown>>;
  const oneOf = <T extends string>(options: readonly T[], item: unknown): T | null => (
    options.includes(item as T) ? item as T : null
  );
  return {
    holdPrediction: oneOf(HOLD_PREDICTIONS, stored.holdPrediction),
    movePrediction: oneOf(MOVE_PREDICTIONS, stored.movePrediction),
    ironPrediction: oneOf(IRON_PREDICTIONS, stored.ironPrediction),
    gearPrediction: oneOf(GEAR_PREDICTIONS, stored.gearPrediction),
    motorChoice: oneOf(MOTOR_CHOICES, stored.motorChoice),
    solved: Array.isArray(stored.solved)
      ? (stored.solved as unknown[]).filter((key): key is string => typeof key === 'string' && ALL_KEYS.includes(key))
      : [],
  };
}
