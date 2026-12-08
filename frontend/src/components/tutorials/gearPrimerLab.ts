/**
 * Pure physics and constants for the Mechanical Transmission & Gear Ratio Primer
 * (Chapter 7 primer, placed right before Lesson 21: Actuators).
 *
 * Kept free of React/DOM imports so every formula can be unit-tested directly
 * under Node via `scripts/test-gear-primer-lab.mjs`.
 */

export const RAD_PER_S_PER_RPM = (2 * Math.PI) / 60;

/** Input pinion teeth in Step 1 (Meshing Spur Gears). */
export const SPUR_INPUT_TEETH = 12;
export const SPUR_OUTPUT_OPTIONS = [12, 24, 36, 48] as const;

/** Fixed motor input benchmark for Step 2 (Conservation of Power). */
export const POWER_INPUT_TORQUE_NM = 1.0;
export const POWER_INPUT_POWER_W = 100;
export const POWER_INPUT_RPM = POWER_INPUT_POWER_W / (POWER_INPUT_TORQUE_NM * RAD_PER_S_PER_RPM); // ≈ 954.93 rpm
export const REAL_GEARBOX_EFFICIENCY = 0.92;

/** Planetary gear presets for Step 3 (Planetary Stages). */
export interface PlanetaryPreset {
  id: string;
  label: string;
  ratio: number;
  stages: readonly number[];
  sunTeeth: number;
  planetTeeth: number;
  ringTeeth: number;
  note: string;
}

export const PLANETARY_PRESETS: readonly PlanetaryPreset[] = [
  {
    id: '4',
    label: '4:1',
    ratio: 4,
    stages: [4],
    sunTeeth: 15,
    planetTeeth: 15,
    ringTeeth: 45,
    note: 'One compact stage: 1 + 45 ÷ 15 = 4:1.',
  },
  {
    id: '5',
    label: '5:1',
    ratio: 5,
    stages: [5],
    sunTeeth: 12,
    planetTeeth: 18,
    ringTeeth: 48,
    note: 'One compact stage: 1 + 48 ÷ 12 = 5:1.',
  },
  {
    id: '10',
    label: '10:1',
    ratio: 10,
    stages: [10],
    sunTeeth: 9,
    planetTeeth: 36,
    ringTeeth: 81,
    note: 'Tallest practical single stage: tiny 9-tooth sun, 1 + 81 ÷ 9 = 10:1.',
  },
  {
    id: '20',
    label: '20:1 (2-stage)',
    ratio: 20,
    stages: [4, 5],
    sunTeeth: 12,
    planetTeeth: 18,
    ringTeeth: 48,
    note: 'Stacks a 4:1 stage into a 5:1 stage: 4 × 5 = 20:1 inside the motor diameter.',
  },
];

/** Step 4 (Reflected Inertia) rotor and arm benchmarks. */
export const BENCH_ROTOR_INERTIA_KG_M2 = 0.0005;
export const BENCH_ARM_INERTIA_KG_M2 = 0.05;
export const INERTIA_RATIOS = [1, 5, 10, 20, 40] as const;

/** Step 5 (Transmission Workbench) motor input benchmark. */
export const CHECK_MOTOR_TORQUE_NM = 2.0;
export const CHECK_MOTOR_RPM = 1800;
export const CHECK_ROTOR_INERTIA_KG_M2 = 0.0006;

/** Step prediction types and canonical answers. */
export type MeshPrediction = 'third' | 'same' | 'triple';
export const CORRECT_MESH_PREDICTION: MeshPrediction = 'third';

export type PowerPrediction = 'fifth' | 'same' | 'five-x';
export const CORRECT_POWER_PREDICTION: PowerPrediction = 'same';

export type PlanetaryPrediction = 'multiply' | 'add' | 'cap';
export const CORRECT_PLANETARY_PREDICTION: PlanetaryPrediction = 'multiply';

export type InertiaPrediction = 'double' | 'quadruple' | 'same';
export const CORRECT_INERTIA_PREDICTION: InertiaPrediction = 'quadruple';

export type CheckPrediction = 'half-torque' | 'six-x' | 'more-power';
export const CORRECT_CHECK_PREDICTION: CheckPrediction = 'six-x';

/** Gear ratio N = Z_out / Z_in for a single meshing pair. */
export function gearRatio(outputTeeth: number, inputTeeth: number): number {
  if (inputTeeth <= 0) return 0;
  return outputTeeth / inputTeeth;
}

/** Output shaft speed ω_out = ω_in / N. */
export function outputSpeedRpm(inputRpm: number, ratio: number): number {
  if (ratio <= 0) return 0;
  return inputRpm / ratio;
}

/** Output shaft torque τ_out = τ_in · N · η. */
export function outputTorqueNm(inputTorqueNm: number, ratio: number, efficiency = 1): number {
  return inputTorqueNm * ratio * efficiency;
}

/** Mechanical power P = τ · ω (in Watts). */
export function mechanicalPowerW(torqueNm: number, speedRpm: number): number {
  return torqueNm * speedRpm * RAD_PER_S_PER_RPM;
}

/** Heat lost in a real gearbox: P_loss = P_in · (1 - η). */
export function gearboxLossW(inputPowerW: number, efficiency: number): number {
  return Math.max(0, inputPowerW * (1 - efficiency));
}

/** Single planetary stage ratio with fixed ring, sun input, carrier output: N = 1 + Z_ring / Z_sun. */
export function planetaryStageRatio(sunTeeth: number, ringTeeth: number): number {
  if (sunTeeth <= 0) return 1;
  return 1 + ringTeeth / sunTeeth;
}

/** Stacked planetary gearbox ratio: product of stage ratios. */
export function multiStageRatio(stages: readonly number[]): number {
  return stages.reduce((acc, s) => acc * s, 1);
}

/** Reflected rotor inertia seen at the output shaft: J_ref = J_rotor · N². */
export function reflectedInertiaKgM2(rotorInertiaKgM2: number, ratio: number): number {
  return rotorInertiaKgM2 * ratio * ratio;
}

export type BackdrivabilityBand = 'transparent' | 'moderate' | 'stiff' | 'locked';

export function backdrivabilityBand(ratio: number): {
  band: BackdrivabilityBand;
  label: string;
  note: string;
  tone: 'emerald' | 'amber' | 'red';
} {
  if (ratio <= 6) {
    return {
      band: 'transparent',
      label: 'Easy to backdrive',
      note: 'Output pushes the rotor effortlessly, giving crisp impact transparency.',
      tone: 'emerald',
    };
  }
  if (ratio <= 12) {
    return {
      band: 'moderate',
      label: 'Backdrivable (QDD)',
      note: 'Quasi-direct-drive zone: good torque boost while still absorbing shocks.',
      tone: 'emerald',
    };
  }
  if (ratio <= 24) {
    return {
      band: 'stiff',
      label: 'Stiff / heavy feel',
      note: 'High N² inertia resists rapid external impacts; better for slow, steady loads.',
      tone: 'amber',
    };
  }
  return {
    band: 'locked',
    label: 'Near-locked / non-backdrivable',
    note: 'Feels like a brick wall to impacts: great for static holding, risky for collisions.',
    tone: 'red',
  };
}
