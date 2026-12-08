/**
 * Pure state machine for Chapter 6 · Lesson 19: Torque–Speed & Power Envelope.
 *
 * Focuses exclusively on the bare 12s/14p motor's torque–speed & power–speed
 * envelopes on 48 V and 24 V DC buses (no gearbox, no robot joint).
 */

export const BUS_48 = 'bus:48' as const;
export const BUS_24 = 'bus:24' as const;
export const ALL_KEYS = [BUS_48, BUS_24] as const;

export type TorqueSpeedSolveKey = typeof ALL_KEYS[number];

export type CornerPrediction = 'flat' | 'falls' | 'corner';
export type PowerPeakPrediction = 'stall' | 'past-base' | 'top-speed';
export type PeakCornerPrediction = 'higher' | 'same' | 'lower';
export type VoltsPrediction = 'same' | 'half' | 'quarter';

export const CORRECT_CORNER_PREDICTION: CornerPrediction = 'corner';
export const CORRECT_POWER_PEAK_PREDICTION: PowerPeakPrediction = 'past-base';
export const CORRECT_PEAK_CORNER_PREDICTION: PeakCornerPrediction = 'lower';
export const CORRECT_VOLTS_PREDICTION: VoltsPrediction = 'half';

export type TorqueSpeedAfterSolve = 'volts' | 'check';

export interface TorqueSpeedLabProgress {
  cornerPrediction: CornerPrediction | null;
  powerPeakPrediction: PowerPeakPrediction | null;
  peakCornerPrediction: PeakCornerPrediction | null;
  voltsPrediction: VoltsPrediction | null;
  solved: TorqueSpeedSolveKey[];
}

export type TorqueSpeedLabAction =
  | { type: 'predict-corner'; prediction: CornerPrediction }
  | { type: 'predict-power'; prediction: PowerPeakPrediction }
  | { type: 'predict-peak'; prediction: PeakCornerPrediction }
  | { type: 'predict-volts'; prediction: VoltsPrediction }
  | { type: 'solved'; key: TorqueSpeedSolveKey }
  | { type: 'reset' };

export const createTorqueSpeedLabProgress = (): TorqueSpeedLabProgress => ({
  cornerPrediction: null,
  powerPeakPrediction: null,
  peakCornerPrediction: null,
  voltsPrediction: null,
  solved: [],
});

export const completedTorqueSpeedLabProgress = (): TorqueSpeedLabProgress => ({
  cornerPrediction: CORRECT_CORNER_PREDICTION,
  powerPeakPrediction: CORRECT_POWER_PEAK_PREDICTION,
  peakCornerPrediction: CORRECT_PEAK_CORNER_PREDICTION,
  voltsPrediction: CORRECT_VOLTS_PREDICTION,
  solved: [...ALL_KEYS],
});

export const hasSolved = (progress: TorqueSpeedLabProgress, key: TorqueSpeedSolveKey): boolean => (
  progress.solved.includes(key)
);

export const speedComplete = (progress: TorqueSpeedLabProgress): boolean => (
  progress.cornerPrediction !== null && hasSolved(progress, BUS_48)
);

export const powerComplete = (progress: TorqueSpeedLabProgress): boolean => (
  speedComplete(progress) && progress.powerPeakPrediction !== null
);

export const peakComplete = (progress: TorqueSpeedLabProgress): boolean => (
  powerComplete(progress) && progress.peakCornerPrediction !== null
);

export const voltsComplete = (progress: TorqueSpeedLabProgress): boolean => (
  peakComplete(progress) && progress.voltsPrediction !== null && hasSolved(progress, BUS_24)
);

export const torqueSpeedLabComplete = voltsComplete;

export function canSolve(progress: TorqueSpeedLabProgress, key: TorqueSpeedSolveKey): boolean {
  if (key === BUS_48) return progress.cornerPrediction !== null;
  if (key === BUS_24) return peakComplete(progress) && progress.voltsPrediction !== null;
  return false;
}

const isCornerPrediction = (v: unknown): v is CornerPrediction => (
  v === 'flat' || v === 'falls' || v === 'corner'
);
const isPowerPeakPrediction = (v: unknown): v is PowerPeakPrediction => (
  v === 'stall' || v === 'past-base' || v === 'top-speed'
);
const isPeakCornerPrediction = (v: unknown): v is PeakCornerPrediction => (
  v === 'higher' || v === 'same' || v === 'lower'
);
const isVoltsPrediction = (v: unknown): v is VoltsPrediction => (
  v === 'same' || v === 'half' || v === 'quarter'
);
const isSolveKey = (v: unknown): v is TorqueSpeedSolveKey => v === BUS_48 || v === BUS_24;

export function torqueSpeedLabReducer(
  state: TorqueSpeedLabProgress,
  action: TorqueSpeedLabAction,
): TorqueSpeedLabProgress {
  switch (action.type) {
    case 'predict-corner':
      return !isCornerPrediction(action.prediction)
        ? state
        : { ...state, cornerPrediction: action.prediction };
    case 'predict-power':
      return !speedComplete(state) || !isPowerPeakPrediction(action.prediction)
        ? state
        : { ...state, powerPeakPrediction: action.prediction };
    case 'predict-peak':
      return !powerComplete(state) || !isPeakCornerPrediction(action.prediction)
        ? state
        : { ...state, peakCornerPrediction: action.prediction };
    case 'predict-volts':
      return !peakComplete(state) || !isVoltsPrediction(action.prediction)
        ? state
        : { ...state, voltsPrediction: action.prediction };
    case 'solved':
      if (!isSolveKey(action.key) || !canSolve(state, action.key) || hasSolved(state, action.key)) {
        return state;
      }
      return { ...state, solved: [...state.solved, action.key] };
    case 'reset':
      return createTorqueSpeedLabProgress();
    default:
      return state;
  }
}

export function readStoredTorqueSpeedProgress(raw: unknown): TorqueSpeedLabProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const solved = Array.isArray(r.solved)
    ? Array.from(new Set(r.solved.filter(isSolveKey)))
    : [];
  return {
    cornerPrediction: isCornerPrediction(r.cornerPrediction) ? r.cornerPrediction : null,
    powerPeakPrediction: isPowerPeakPrediction(r.powerPeakPrediction) ? r.powerPeakPrediction : null,
    peakCornerPrediction: isPeakCornerPrediction(r.peakCornerPrediction) ? r.peakCornerPrediction : null,
    voltsPrediction: isVoltsPrediction(r.voltsPrediction) ? r.voltsPrediction : null,
    solved,
  };
}

export function readStoredTorqueSpeedAfter(raw: unknown): TorqueSpeedAfterSolve | null {
  return raw === 'volts' || raw === 'check' ? raw : null;
}
