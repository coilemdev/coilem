/**
 * The arithmetic behind the Maxwell's-equations lesson: one function per law,
 * each small enough to check by hand. SI units throughout.
 */

/** Permeability of free space, in henries per meter. The same value as unitsLab's; kept here so this file stands alone. */
const MU_0 = 4 * Math.PI * 1e-7;

/** Permittivity of free space, in farads per meter. */
export const EPSILON_0 = 8.8541878128e-12;

/** The speed the two constants set for a wave of E and B: 1 / sqrt(mu0 * epsilon0). */
export const lightSpeedMPerS = (): number => 1 / Math.sqrt(MU_0 * EPSILON_0);

// --- Gauss's law for E: charge makes electric field ---

/** E at a distance from a point charge, in volts per meter. */
export const pointChargeFieldVPerM = (chargeC: number, distanceM: number): number => (
  distanceM > 0 ? chargeC / (4 * Math.PI * EPSILON_0 * distanceM * distanceM) : 0
);

/** Electric flux out of any closed surface: the charge inside over epsilon0, in volt-meters. */
export const enclosedFluxVm = (chargeInsideC: number): number => chargeInsideC / EPSILON_0;

/**
 * Field lines from a charge at the origin, `lineCount` of them evenly spread,
 * against a circular box of radius `boxRadius` centered `boxOffset` away.
 * Returns how many lines leave the box and how many enter it.
 */
export function radialLineCrossings(lineCount: number, boxOffset: number, boxRadius: number): { out: number; in: number } {
  const offset = Math.abs(boxOffset);
  if (offset < boxRadius) return { out: lineCount, in: 0 };
  let through = 0;
  for (let index = 0; index < lineCount; index += 1) {
    // Half a step off the axis, so no line grazes the box exactly.
    const angle = ((index + 0.5) * 2 * Math.PI) / lineCount;
    if (Math.cos(angle) > 0 && Math.abs(Math.sin(angle)) * offset < boxRadius) through += 1;
  }
  return { out: through, in: through };
}

// --- Ampere's law: current makes circulating B ---

/** B at a distance from a long straight wire, in tesla. */
export const wireFluxDensityT = (currentA: number, distanceM: number): number => (
  distanceM > 0 ? (MU_0 * currentA) / (2 * Math.PI * distanceM) : 0
);

/** What B times the distance round a loop comes to, whatever the loop: mu0 times the current through it. */
export const ampereLoopTm = (currentThroughA: number): number => MU_0 * currentThroughA;

// --- Faraday's law: changing B makes circulating E ---

/** Voltage round a loop whose flux changes: area times dB/dt, in volts. The sign opposes the change. */
export const loopEmfV = (areaM2: number, fluxDensityRateTPerS: number): number => -areaM2 * fluxDensityRateTPerS;

// --- Maxwell's addition: changing E makes circulating B ---

/** How fast E grows between capacitor plates while a current charges them, in V/m per second. */
export const gapFieldRateVPerMS = (currentA: number, plateAreaM2: number): number => (
  plateAreaM2 > 0 ? currentA / (EPSILON_0 * plateAreaM2) : 0
);

/** The "current" a changing E stands in for: epsilon0 times area times dE/dt, in amperes. */
export const displacementCurrentA = (plateAreaM2: number, fieldRateVPerMS: number): number => EPSILON_0 * plateAreaM2 * fieldRateVPerMS;

// --- Together: a wave ---

export const wavelengthM = (frequencyHz: number): number => (frequencyHz > 0 ? lightSpeedMPerS() / frequencyHz : Infinity);

/** Duration of one oscillation cycle T = 1 / f, in seconds. */
export const periodS = (frequencyHz: number): number => (frequencyHz > 0 ? 1 / frequencyHz : Infinity);

/** A time duration in the SI unit a reader would use for it (s down to fs). */
export function formatDuration(seconds: number): string {
  const size = Math.abs(seconds);
  if (!Number.isFinite(size)) return '∞';
  if (size === 0) return '0 s';
  if (size >= 1) return `${seconds.toFixed(size >= 100 ? 0 : size >= 10 ? 1 : 2)} s`;
  if (size >= 1e-3) return `${(seconds * 1e3).toFixed(size >= 0.1 ? 0 : size >= 0.01 ? 1 : 2)} ms`;
  if (size >= 1e-6) return `${(seconds * 1e6).toFixed(size >= 1e-4 ? 0 : size >= 1e-5 ? 1 : 2)} µs`;
  if (size >= 1e-9) return `${(seconds * 1e9).toFixed(size >= 1e-7 ? 0 : size >= 1e-8 ? 1 : 2)} ns`;
  if (size >= 1e-12) return `${(seconds * 1e12).toFixed(size >= 1e-10 ? 0 : size >= 1e-11 ? 1 : 2)} ps`;
  return `${(seconds * 1e15).toFixed(size >= 1e-13 ? 0 : size >= 1e-14 ? 1 : 2)} fs`;
}

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻',
};

/** Compact scientific slow-motion factor (e.g. "490×" or "1.2×10⁵×"). */
export function formatSlowdown(factor: number): string {
  if (!Number.isFinite(factor) || factor <= 1) return '1×';
  if (factor < 10_000) return `${Math.round(factor).toLocaleString('en-US')}×`;
  const exp = Math.floor(Math.log10(factor));
  const mantissa = factor / 10 ** exp;
  const sup = String(exp).split('').map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch).join('');
  return `${mantissa.toFixed(1)}×10${sup}×`;
}

/** A length in the unit a reader would use for it. */
export function formatLength(meters: number): string {
  const size = Math.abs(meters);
  if (!Number.isFinite(size)) return '∞';
  if (size >= 1000) return `${(meters / 1000).toLocaleString('en-US', { maximumFractionDigits: size >= 100_000 ? 0 : 1 })} km`;
  if (size >= 1) return `${meters.toFixed(size >= 100 ? 0 : 1)} m`;
  if (size >= 1e-2) return `${(meters * 100).toFixed(1)} cm`;
  if (size >= 1e-3) return `${(meters * 1e3).toFixed(1)} mm`;
  if (size >= 1e-6) return `${(meters * 1e6).toFixed(1)} µm`;
  return `${(meters * 1e9).toFixed(0)} nm`;
}

export function formatFrequency(hertz: number): string {
  if (hertz >= 1e12) return `${(hertz / 1e12).toFixed(0)} THz`;
  if (hertz >= 1e9) return `${(hertz / 1e9).toFixed(1)} GHz`;
  if (hertz >= 1e6) return `${(hertz / 1e6).toFixed(0)} MHz`;
  if (hertz >= 1e3) return `${(hertz / 1e3).toFixed(0)} kHz`;
  return `${hertz.toFixed(0)} Hz`;
}

export type BoxPrediction = 'less' | 'same' | 'more';
export const CORRECT_BOX_PREDICTION: BoxPrediction = 'same';
export type PolePrediction = 'out' | 'zero' | 'in';
export const CORRECT_POLE_PREDICTION: PolePrediction = 'zero';
export type LoopPrediction = 'shrinks' | 'same' | 'grows';
export const CORRECT_LOOP_PREDICTION: LoopPrediction = 'same';
export type SteadyPrediction = 'big' | 'zero' | 'depends';
export const CORRECT_STEADY_PREDICTION: SteadyPrediction = 'zero';
export type GapPredictionB = 'none' | 'same' | 'weaker';
export const CORRECT_GAP_B_PREDICTION: GapPredictionB = 'same';
export type WavePrediction = 'fade' | 'travel' | 'stay';
export const CORRECT_WAVE_PREDICTION: WavePrediction = 'travel';
export type SolverPrediction = 'ampere-gauss-b' | 'faraday-gauss-e' | 'all';
export const CORRECT_SOLVER_PREDICTION: SolverPrediction = 'ampere-gauss-b';
