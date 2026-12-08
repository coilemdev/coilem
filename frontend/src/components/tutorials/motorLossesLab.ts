/**
 * Pure state machine for Chapter 6 · Lesson 20: Losses & 2D Efficiency Map.
 *
 * Focuses exclusively on the bare 12s/14p motor's loss anatomy (DC copper stack +
 * end turns, hysteresis ∝ f, lamination eddy ∝ f²), spatial loss hotspots, known
 * loss subtotal, and reading coilEM's 2D efficiency map (no gearbox, no robot knee).
 */

import { SOLVE_KEY as MAP_KEY } from './lossesLab';

export type MotorLossSolveKey = typeof MAP_KEY;

export type HoldWorkPrediction = 'most' | 'half' | 'none';
export type SpinCopperPrediction = 'same' | 'tenfold' | 'zero';
export type IronScalingPrediction = 'flat' | 'double' | 'more';
export type PeakIslandPrediction = 'stall-max' | 'light-fast' | 'mid-base';

export const CORRECT_HOLD_WORK_PREDICTION: HoldWorkPrediction = 'none';
export const CORRECT_SPIN_COPPER_PREDICTION: SpinCopperPrediction = 'same';
export const CORRECT_IRON_SCALING_PREDICTION: IronScalingPrediction = 'more';
export const CORRECT_PEAK_ISLAND_PREDICTION: PeakIslandPrediction = 'mid-base';

export type MotorLossesAfterSolve = 'map' | 'check';

export interface MotorLossesLabProgress {
  holdPrediction: HoldWorkPrediction | null;
  spinPrediction: SpinCopperPrediction | null;
  ironPrediction: IronScalingPrediction | null;
  islandPrediction: PeakIslandPrediction | null;
  solved: MotorLossSolveKey[];
}

export type MotorLossesLabAction =
  | { type: 'predict-hold'; prediction: HoldWorkPrediction }
  | { type: 'predict-spin'; prediction: SpinCopperPrediction }
  | { type: 'predict-iron'; prediction: IronScalingPrediction }
  | { type: 'predict-island'; prediction: PeakIslandPrediction }
  | { type: 'solved'; key: MotorLossSolveKey }
  | { type: 'reset' };

export const createMotorLossesLabProgress = (): MotorLossesLabProgress => ({
  holdPrediction: null,
  spinPrediction: null,
  ironPrediction: null,
  islandPrediction: null,
  solved: [],
});

export const completedMotorLossesLabProgress = (): MotorLossesLabProgress => ({
  holdPrediction: CORRECT_HOLD_WORK_PREDICTION,
  spinPrediction: CORRECT_SPIN_COPPER_PREDICTION,
  ironPrediction: CORRECT_IRON_SCALING_PREDICTION,
  islandPrediction: CORRECT_PEAK_ISLAND_PREDICTION,
  solved: [MAP_KEY],
});

export const hasSolvedMap = (progress: MotorLossesLabProgress): boolean => (
  progress.solved.includes(MAP_KEY)
);

export const canSolveMap = (progress: MotorLossesLabProgress): boolean => (
  progress.holdPrediction !== null
);

export const holdComplete = (progress: MotorLossesLabProgress): boolean => (
  progress.holdPrediction !== null && hasSolvedMap(progress)
);

export const loadComplete = (progress: MotorLossesLabProgress): boolean => (
  holdComplete(progress) && progress.spinPrediction !== null
);

export const ironComplete = (progress: MotorLossesLabProgress): boolean => (
  loadComplete(progress) && progress.ironPrediction !== null
);

export const mapComplete = (progress: MotorLossesLabProgress): boolean => (
  ironComplete(progress) && progress.islandPrediction !== null
);

export const motorLossesLabComplete = mapComplete;

const isHold = (v: unknown): v is HoldWorkPrediction => v === 'most' || v === 'half' || v === 'none';
const isSpin = (v: unknown): v is SpinCopperPrediction => v === 'same' || v === 'tenfold' || v === 'zero';
const isIron = (v: unknown): v is IronScalingPrediction => v === 'flat' || v === 'double' || v === 'more';
const isIsland = (v: unknown): v is PeakIslandPrediction => (
  v === 'stall-max' || v === 'light-fast' || v === 'mid-base'
);

export function motorLossesLabReducer(
  state: MotorLossesLabProgress,
  action: MotorLossesLabAction,
): MotorLossesLabProgress {
  switch (action.type) {
    case 'predict-hold':
      return !isHold(action.prediction)
        ? state
        : { ...state, holdPrediction: action.prediction };
    case 'predict-spin':
      return !holdComplete(state) || !isSpin(action.prediction)
        ? state
        : { ...state, spinPrediction: action.prediction };
    case 'predict-iron':
      return !loadComplete(state) || !isIron(action.prediction)
        ? state
        : { ...state, ironPrediction: action.prediction };
    case 'predict-island':
      return !ironComplete(state) || !isIsland(action.prediction)
        ? state
        : { ...state, islandPrediction: action.prediction };
    case 'solved':
      if (action.key !== MAP_KEY || !canSolveMap(state) || hasSolvedMap(state)) return state;
      return { ...state, solved: [MAP_KEY] };
    case 'reset':
      return createMotorLossesLabProgress();
    default:
      return state;
  }
}

export function readStoredMotorLossesProgress(raw: unknown): MotorLossesLabProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const solved: MotorLossSolveKey[] = Array.isArray(r.solved) && r.solved.includes(MAP_KEY)
    ? [MAP_KEY]
    : [];
  return {
    holdPrediction: isHold(r.holdPrediction) ? r.holdPrediction : null,
    spinPrediction: isSpin(r.spinPrediction) ? r.spinPrediction : null,
    ironPrediction: isIron(r.ironPrediction) ? r.ironPrediction : null,
    islandPrediction: isIsland(r.islandPrediction) ? r.islandPrediction : null,
    solved,
  };
}

export function readStoredMotorLossesAfter(raw: unknown): MotorLossesAfterSolve | null {
  return raw === 'map' || raw === 'check' ? raw : null;
}
