/**
 * The units primer: what a tesla and a weber are, kept apart from the page so
 * it can be tested without a browser.
 *
 * - Tesla is defined by force: a wire carrying I across a field B feels
 *   F = B I L. One tesla pushes one meter of wire carrying one ampere with
 *   one newton.
 * - H is the drive a current sets up: ampere-turns per meter of the path the
 *   field takes. The material turns it into flux density: B = mu0 mu_r H.
 *   Air gives little; steel gives thousands of times more, until it saturates.
 * - Weber is flux: B through an area, Phi = B A cos(tilt). One tesla through
 *   one square meter is one weber.
 * - Weber is also defined by volts: flux leaving an N-turn loop evenly over a
 *   time t induces V = N Phi / t. One weber leaving one turn in one second is
 *   one volt.
 */

/** A small apple, 102 g, weighs one newton. */
export const APPLE_WEIGHT_N = 1;
export const APPLE_MASS_G = 102;

/** Force on a straight wire lying across the field, in newtons. */
export const wireForceN = (fieldT: number, currentA: number, lengthM: number): number => fieldT * currentA * lengthM;

/** The magnetic constant, in tesla-meters per ampere: what 1 A/m of drive gives in air. */
export const MU_0 = 4e-7 * Math.PI;

export type CoreMaterial = 'air' | 'steel';
/** The primer's steel: a round, typical electrical steel. */
export const STEEL_INITIAL_MU_R = 4000;
export const STEEL_SATURATION_T = 1.6;

/** The drive along a path, H, in amperes per meter: ampere-turns shared over the path's length. */
/** Magnetomotive force: the current threading the field's path, counted once per turn. In ampere-turns. */
export const magnetomotiveForceAt = (turns: number, currentA: number): number => turns * currentA;
/**
 * Reluctance of a stretch of magnetic path: length / (mu0 * mu_r * area), in
 * ampere-turns per weber. The magnetic twin of resistance.
 */
export const reluctanceAPerWb = (lengthM: number, areaM2: number, relativePermeability: number): number => (
  areaM2 > 0 && relativePermeability > 0 ? lengthM / (MU_0 * relativePermeability * areaM2) : Infinity
);

/** Flux round a steel ring with an airgap cut in it: MMF over the two reluctances in series. Steel taken as linear. */
export function magneticCircuit(mmf: number, pathM: number, gapM: number, areaM2: number): { steel: number; gap: number; fluxWb: number } {
  const steel = reluctanceAPerWb(Math.max(0, pathM - gapM), areaM2, STEEL_INITIAL_MU_R);
  const gap = reluctanceAPerWb(gapM, areaM2, 1);
  return { steel, gap, fluxWb: mmf / (steel + gap) };
}
export const fieldStrengthAPerM = (ampereTurns: number, pathM: number): number => (pathM > 0 ? ampereTurns / pathM : 0);

/**
 * Flux density a drive H gives in a core, in tesla. Air: B = mu0 H. Steel
 * follows mu0 mu_r H while it is far from saturation and bends over toward
 * its saturation level, as a real B-H curve does.
 */
export function coreFluxDensityT(hAPerM: number, core: CoreMaterial): number {
  const air = MU_0 * hAPerM;
  if (core === 'air') return air;
  return STEEL_SATURATION_T * Math.tanh((MU_0 * STEEL_INITIAL_MU_R * hAPerM) / STEEL_SATURATION_T) + air;
}

/** Flux through a flat window, in webers. Tilt is the angle the window is turned away from facing the field. */
export const windowFluxWb = (fieldT: number, areaM2: number, tiltDeg: number): number =>
  fieldT * areaM2 * Math.cos((tiltDeg * Math.PI) / 180);

/** Voltage while flux leaves a loop evenly over `seconds`, in volts. */
export const inducedVolts = (fluxWb: number, seconds: number, turns = 1): number => (seconds > 0 ? (turns * fluxWb) / seconds : 0);

export interface FieldScaleItem {
  id: string;
  label: string;
  fieldT: number;
  note: string;
}

/** Everyday and motor fields, weakest first. Round, typical values. */
export const FIELD_SCALE: readonly FieldScaleItem[] = [
  { id: 'earth', label: "The Earth's field", fieldT: 50e-6, note: 'Enough to turn a compass needle.' },
  { id: 'fridge', label: 'A fridge magnet', fieldT: 5e-3, note: 'At its surface.' },
  { id: 'lesson-magnet', label: 'N42 block magnet', fieldT: 0.45, note: 'Mean surface field of a strong neodymium magnet (used in Lesson 1).' },
  { id: 'airgap', label: 'A motor airgap', fieldT: 0.9, note: 'Where the torque is made.' },
  { id: 'steel', label: 'Steel saturating', fieldT: 1.7, note: 'Electrical steel stops helping around here.' },
  { id: 'mri', label: 'An MRI scanner', fieldT: 3, note: 'A superconducting coil, held all day.' },
];

/** A field for a readout: microtesla, millitesla or tesla. */
export function formatField(fieldT: number): string {
  const size = Math.abs(fieldT);
  if (size < 1e-3) return `${(fieldT * 1e6).toFixed(0)} µT`;
  if (size < 1) return `${(fieldT * 1e3).toFixed(size < 0.01 ? 1 : 0)} mT`;
  return `${fieldT.toFixed(size < 10 ? 2 : 0)} T`;
}

/** A flux for a readout: microweber, milliweber or weber. */
export function formatFlux(fluxWb: number): string {
  const size = Math.abs(fluxWb);
  if (size === 0) return '0 Wb';
  if (size < 1e-3) return `${(fluxWb * 1e6).toFixed(0)} µWb`;
  if (size < 1) return `${(fluxWb * 1e3).toFixed(0)} mWb`;
  return `${fluxWb.toFixed(2)} Wb`;
}

/** Where a field sits on the lesson's log scale, 0 at 10 µT and 1 at 10 T. */
export const fieldScalePosition = (fieldT: number): number => (Math.log10(fieldT) + 5) / 6;

export type ForcePrediction = 'feather' | 'apple' | 'sugar';
export const CORRECT_FORCE_PREDICTION: ForcePrediction = 'apple';
export type EarthPrediction = 'same' | 'hundred' | 'ten-thousand';
export const CORRECT_EARTH_PREDICTION: EarthPrediction = 'ten-thousand';
export type MmfPrediction = 'more-current' | 'more-turns' | 'same';
export const CORRECT_MMF_PREDICTION: MmfPrediction = 'same';
export type GapPrediction = 'barely' | 'twentyfold' | 'stops';
export const CORRECT_GAP_PREDICTION: GapPrediction = 'twentyfold';
export type CorePrediction = 'b-rises' | 'h-rises' | 'nothing';
export const CORRECT_CORE_PREDICTION: CorePrediction = 'b-rises';
export type AreaPrediction = 'flux-doubles' | 'field-doubles' | 'both';
export const CORRECT_AREA_PREDICTION: AreaPrediction = 'flux-doubles';
export type VoltPrediction = 'one-volt' | 'millivolt' | 'depends';
export const CORRECT_VOLT_PREDICTION: VoltPrediction = 'one-volt';
export type ToothPrediction = 'point-four-mwb' | 'four-hundred-mwb' | 'kiloweber';
export const CORRECT_TOOTH_PREDICTION: ToothPrediction = 'point-four-mwb';
