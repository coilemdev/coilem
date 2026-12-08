/**
 * Pure state machine for Chapter 7 · Lesson 21: Actuators — Gearboxes, Inertia & Holding Heat.
 *
 * Bridges bare-motor physics (Chapters 1–6) to mechanical joint actuation by uniting
 * Lesson 19's torque–speed envelope and Lesson 20's losses & efficiency map across
 * planetary gear ratios (5:1, 10:1, 20:1, 40:1).
 */

import {
  CORRECT_INERTIA_PREDICTION,
  RATIOS as GEAR_RATIOS,
} from './speedGearLab';
import type { InertiaPrediction } from './speedGearLab';
import { CORRECT_GEAR_PREDICTION } from './lossesLab';
import type { GearPrediction } from './lossesLab';

export const ACTUATOR_SOLVE_KEY = 'actuator:48' as const;
export type ActuatorSolveKey = typeof ACTUATOR_SOLVE_KEY;

export type PowerPrediction = 'less' | 'same' | 'more';
export const CORRECT_POWER_PREDICTION: PowerPrediction = 'same';
export type RatioChoice = 'ten' | 'twenty';

export {
  CORRECT_GEAR_PREDICTION as CORRECT_HOLD_HEAT_PREDICTION,
  CORRECT_INERTIA_PREDICTION,
  GEAR_RATIOS,
};
export type {
  GearPrediction as HoldHeatPrediction,
  InertiaPrediction,
};

export type ActuatorAfterSolve = 'heat' | 'efficiency' | 'choose' | 'check';

export interface ActuatorLabProgress {
  powerPrediction: PowerPrediction | null;
  solved: ActuatorSolveKey[];
  ratiosTried: number[];
  inertiaPrediction: InertiaPrediction | null;
  heatPrediction: GearPrediction | null;
  ratioChoice: RatioChoice | null;
}

export type ActuatorLabAction =
  | { type: 'predict-power'; prediction: PowerPrediction }
  | { type: 'solved'; key: ActuatorSolveKey }
  | { type: 'try-ratio'; ratio: number }
  | { type: 'predict-inertia'; prediction: InertiaPrediction }
  | { type: 'predict-heat'; prediction: GearPrediction }
  | { type: 'choose-ratio'; choice: RatioChoice }
  | { type: 'reset' };

export const createActuatorLabProgress = (): ActuatorLabProgress => ({
  powerPrediction: null,
  solved: [],
  ratiosTried: [],
  inertiaPrediction: null,
  heatPrediction: null,
  ratioChoice: null,
});

export const completedActuatorLabProgress = (): ActuatorLabProgress => ({
  powerPrediction: CORRECT_POWER_PREDICTION,
  solved: [ACTUATOR_SOLVE_KEY],
  ratiosTried: [...GEAR_RATIOS],
  inertiaPrediction: CORRECT_INERTIA_PREDICTION,
  heatPrediction: CORRECT_GEAR_PREDICTION,
  ratioChoice: 'ten',
});

export const hasSolvedActuator = (progress: ActuatorLabProgress): boolean => (
  progress.solved.includes(ACTUATOR_SOLVE_KEY)
);

export const canSolveActuator = (progress: ActuatorLabProgress): boolean => (
  progress.powerPrediction !== null
);

export const powerComplete = (progress: ActuatorLabProgress): boolean => (
  progress.powerPrediction !== null && hasSolvedActuator(progress)
);

export const gearComplete = (progress: ActuatorLabProgress): boolean => (
  powerComplete(progress) && GEAR_RATIOS.every((ratio) => progress.ratiosTried.includes(ratio))
);

export const feelComplete = (progress: ActuatorLabProgress): boolean => (
  gearComplete(progress) && progress.inertiaPrediction !== null
);

export const heatComplete = (progress: ActuatorLabProgress): boolean => (
  feelComplete(progress) && progress.heatPrediction !== null
);

export const actuatorLabComplete = (progress: ActuatorLabProgress): boolean => (
  heatComplete(progress) && progress.ratioChoice !== null
);

const isPowerPrediction = (v: unknown): v is PowerPrediction => (
  v === 'less' || v === 'same' || v === 'more'
);
const isInertiaPrediction = (v: unknown): v is InertiaPrediction => (
  v === 'lighter' || v === 'same' || v === 'heavier'
);
const isHoldHeatPrediction = (v: unknown): v is GearPrediction => (
  v === 'half' || v === 'quarter' || v === 'same'
);
const isRatioChoice = (v: unknown): v is RatioChoice => v === 'ten' || v === 'twenty';
const isGearRatio = (v: unknown): v is number => (
  typeof v === 'number' && (GEAR_RATIOS as readonly number[]).includes(v)
);

export function actuatorLabReducer(
  state: ActuatorLabProgress,
  action: ActuatorLabAction,
): ActuatorLabProgress {
  switch (action.type) {
    case 'predict-power':
      return !isPowerPrediction(action.prediction)
        ? state
        : { ...state, powerPrediction: action.prediction };
    case 'solved':
      if (action.key !== ACTUATOR_SOLVE_KEY || !canSolveActuator(state) || hasSolvedActuator(state)) {
        return state;
      }
      return { ...state, solved: [ACTUATOR_SOLVE_KEY] };
    case 'try-ratio':
      if (!powerComplete(state) || !isGearRatio(action.ratio) || state.ratiosTried.includes(action.ratio)) {
        return state;
      }
      return { ...state, ratiosTried: [...state.ratiosTried, action.ratio] };
    case 'predict-inertia':
      return !gearComplete(state) || !isInertiaPrediction(action.prediction)
        ? state
        : { ...state, inertiaPrediction: action.prediction };
    case 'predict-heat':
      return !feelComplete(state) || !isHoldHeatPrediction(action.prediction)
        ? state
        : { ...state, heatPrediction: action.prediction };
    case 'choose-ratio':
      return !heatComplete(state) || !isRatioChoice(action.choice)
        ? state
        : { ...state, ratioChoice: action.choice };
    case 'reset':
      return createActuatorLabProgress();
    default:
      return state;
  }
}

export function readStoredActuatorProgress(raw: unknown): ActuatorLabProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const solved: ActuatorSolveKey[] = Array.isArray(r.solved) && r.solved.includes(ACTUATOR_SOLVE_KEY)
    ? [ACTUATOR_SOLVE_KEY]
    : [];
  const ratiosTried = Array.isArray(r.ratiosTried)
    ? Array.from(new Set(r.ratiosTried.filter(isGearRatio)))
    : [];
  return {
    powerPrediction: isPowerPrediction(r.powerPrediction) ? r.powerPrediction : null,
    solved,
    ratiosTried,
    inertiaPrediction: isInertiaPrediction(r.inertiaPrediction) ? r.inertiaPrediction : null,
    heatPrediction: isHoldHeatPrediction(r.heatPrediction) ? r.heatPrediction : null,
    ratioChoice: isRatioChoice(r.ratioChoice) ? r.ratioChoice : null,
  };
}

export function readStoredActuatorAfter(raw: unknown): ActuatorAfterSolve | null {
  return raw === 'heat' || raw === 'efficiency' || raw === 'choose' || raw === 'check' ? raw : null;
}
