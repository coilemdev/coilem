export const BEMF_LAB_BASELINE = { dcBusV: 48, keVPerKrpm: 5.6, rpm: 4200, reservePct: 15 } as const;
export const BEMF_ANGLE_CHECKPOINTS = [0, 90, 180] as const;
export const BEMF_RECOVERY_RPM = 6000;

export interface BackEmfInputs {
  dcBusV: number;
  keVPerKrpm: number;
  rpm: number;
  reservePct: number;
}

export function calculateBackEmfState(inputs: BackEmfInputs) {
  // This analytic lesson assumes ideal linear SVPWM and sinusoidal BEMF.
  // Ke and both limits use line-line RMS volts; phase plots use phase peak.
  const inverterLineLineRmsV = inputs.dcBusV * Math.SQRT1_2;
  const reservedLineLineRmsV = inverterLineLineRmsV * (1 - inputs.reservePct / 100);
  const bemfV = inputs.keVPerKrpm * inputs.rpm / 1000;
  const headroomV = reservedLineLineRmsV - bemfV;
  const status = bemfV > inverterLineLineRmsV + 1e-9
    ? 'inverter-exceeded'
    : headroomV <= 1e-9
      ? 'reserve-exhausted'
      : headroomV / reservedLineLineRmsV < 0.15 ? 'low-headroom' : 'headroom-ok';
  return {
    inverterLineLineRmsV, reservedLineLineRmsV, bemfV, headroomV, status,
    phasePeakV: bemfV * Math.sqrt(2 / 3),
    reservedPhasePeakV: reservedLineLineRmsV * Math.sqrt(2 / 3),
    voltagePhasePeakV: inverterLineLineRmsV * Math.sqrt(2 / 3),
    baseSpeedRpm: reservedLineLineRmsV / inputs.keVPerKrpm * 1000,
    inverterLimitRpm: inverterLineLineRmsV / inputs.keVPerKrpm * 1000,
  };
}

export function backEmfPhaseVoltage(angleDeg: number, shiftDeg: number, phasePeakV: number) {
  return phasePeakV * Math.sin((angleDeg + shiftDeg) * Math.PI / 180);
}

export interface BackEmfLabProgress {
  inspectedAngles: number[];
  reserveCrossed: boolean;
  recovered: boolean;
}

export const createBackEmfLabProgress = (): BackEmfLabProgress => ({
  inspectedAngles: [], reserveCrossed: false, recovered: false,
});

export function backEmfAnglesInspected(progress: BackEmfLabProgress) {
  return BEMF_ANGLE_CHECKPOINTS.every((angle) => progress.inspectedAngles.includes(angle));
}

export function backEmfLabComplete(progress: BackEmfLabProgress) {
  return backEmfAnglesInspected(progress) && progress.reserveCrossed && progress.recovered;
}

type BackEmfLabAction =
  | { type: 'angle'; angleDeg: number; source: 'user' | 'playback' }
  | { type: 'speed'; inputs: BackEmfInputs }
  | { type: 'match'; inputs: BackEmfInputs }
  | { type: 'reset' };

export function backEmfLabReducer(progress: BackEmfLabProgress, action: BackEmfLabAction): BackEmfLabProgress {
  if (action.type === 'reset') return createBackEmfLabProgress();
  if (action.type === 'angle') {
    if (action.source !== 'user') return progress;
    const normalized = ((action.angleDeg % 360) + 360) % 360;
    const checkpoint = BEMF_ANGLE_CHECKPOINTS.find((angle) => (
      Math.min(Math.abs(normalized - angle), 360 - Math.abs(normalized - angle)) <= 2
    ));
    if (checkpoint === undefined || progress.inspectedAngles.includes(checkpoint)) return progress;
    return { ...progress, inspectedAngles: [...progress.inspectedAngles, checkpoint] };
  }
  if (!backEmfAnglesInspected(progress)) return progress;
  const { inputs } = action;
  if (!Object.values(inputs).every(Number.isFinite)) return progress;
  const model = calculateBackEmfState(inputs);
  if (action.type === 'speed' && inputs.dcBusV === BEMF_LAB_BASELINE.dcBusV
    && inputs.keVPerKrpm === BEMF_LAB_BASELINE.keVPerKrpm && inputs.reservePct === BEMF_LAB_BASELINE.reservePct
    && inputs.rpm > BEMF_LAB_BASELINE.rpm && model.headroomV <= 1e-9) {
    return progress.reserveCrossed ? progress : { ...progress, reserveCrossed: true };
  }
  if (action.type === 'match' && progress.reserveCrossed && inputs.rpm === BEMF_RECOVERY_RPM
    && inputs.reservePct === BEMF_LAB_BASELINE.reservePct && model.headroomV > 1e-9
    && (inputs.dcBusV !== BEMF_LAB_BASELINE.dcBusV || inputs.keVPerKrpm !== BEMF_LAB_BASELINE.keVPerKrpm)) {
    return progress.recovered ? progress : { ...progress, recovered: true };
  }
  return progress;
}

export interface FeaBackEmfWaveform {
  electrical_angle_deg: number[];
  phase_a_V: number[];
  phase_b_V: number[];
  phase_c_V: number[];
}

export interface FeaBackEmfReference {
  anglesDeg: number[];
  phaseA: number[];
  phaseB: number[];
  phaseC: number[];
  lineLineAB: number[];
  referenceRpm: number;
  referenceTurns: number;
  /** True RMS of the solved FEA line-to-line waveform (e_A - e_B) at 1,000 rpm and referenceTurns. */
  lineLineRmsVPerKrpm: number;
  /** Fundamental Ke_V_per_krpm reported by Magneto2D at referenceTurns. */
  fundamentalKeVPerKrpm: number;
  /** Actual FEA peak of |e_A - e_B| at 1,000 rpm and referenceTurns (includes slot/winding harmonics). */
  lineLinePeakVPerKrpm: number;
  /** Actual FEA peak of a single winding |e_A|, |e_B|, |e_C| at 1,000 rpm and referenceTurns. */
  phasePeakVPerKrpm: number;
}

/**
 * Periodic linear interpolation over a 0..360 deg solved FEA waveform array.
 * Handles arbitrary angle wrap-around smoothly across the 356.25 deg -> 360/0 deg seam.
 */
export function samplePeriodicWaveformLinear(
  anglesDeg: readonly number[],
  values: readonly number[],
  angleDeg: number,
): number {
  const n = Math.min(anglesDeg.length, values.length);
  if (n === 0) return 0;
  if (n === 1) return values[0] ?? 0;
  const wrapped = ((angleDeg % 360) + 360) % 360;
  // Find the bracketing interval [i0, i1] on the sorted periodic grid.
  let lo = 0;
  let hi = n - 1;
  if (wrapped < anglesDeg[0] || wrapped >= anglesDeg[n - 1]) {
    const a0 = anglesDeg[n - 1];
    const a1 = anglesDeg[0] + 360;
    const w = wrapped < anglesDeg[0] ? wrapped + 360 : wrapped;
    const span = a1 - a0;
    const t = span > 1e-9 ? (w - a0) / span : 0;
    return values[n - 1] + (values[0] - values[n - 1]) * t;
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (anglesDeg[mid] <= wrapped) lo = mid;
    else hi = mid;
  }
  const a0 = anglesDeg[lo];
  const a1 = anglesDeg[hi];
  const span = a1 - a0;
  const t = span > 1e-9 ? (wrapped - a0) / span : 0;
  return values[lo] + (values[hi] - values[lo]) * t;
}

/**
 * Derive exact FEA reference back-EMF metrics from a no-load Magneto2D solve.
 * Because open-circuit (I = 0) flux linkage is set purely by the permanent magnets,
 * Faraday's law scales the solved waveform strictly linearly with speed (RPM) and turns (N).
 */
export function extractFeaBackEmfReference(solve: {
  reference_speed_rpm: number;
  turns_per_coil: number | null;
  Ke_V_per_krpm: number | null;
  back_emf: FeaBackEmfWaveform | null;
}): FeaBackEmfReference | null {
  const emf = solve.back_emf;
  if (!emf || emf.electrical_angle_deg.length < 3) return null;
  const n = Math.min(
    emf.electrical_angle_deg.length,
    emf.phase_a_V.length,
    emf.phase_b_V.length,
    emf.phase_c_V.length,
  );
  if (n < 3) return null;
  const referenceRpm = solve.reference_speed_rpm > 0 ? solve.reference_speed_rpm : 1000;
  const referenceTurns = solve.turns_per_coil && solve.turns_per_coil > 0 ? solve.turns_per_coil : 36;
  const toPerKrpm = 1000 / referenceRpm;

  const anglesDeg = emf.electrical_angle_deg.slice(0, n);
  const phaseA = emf.phase_a_V.slice(0, n);
  const phaseB = emf.phase_b_V.slice(0, n);
  const phaseC = emf.phase_c_V.slice(0, n);
  const lineLineAB = new Array<number>(n);

  let sumSqAB = 0;
  let maxAB = 0;
  let maxPhase = 0;
  for (let i = 0; i < n; i += 1) {
    const a = phaseA[i];
    const b = phaseB[i];
    const c = phaseC[i];
    const vab = a - b;
    lineLineAB[i] = vab;
    sumSqAB += vab * vab;
    if (Math.abs(vab) > maxAB) maxAB = Math.abs(vab);
    const pm = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
    if (pm > maxPhase) maxPhase = pm;
  }

  const lineLineRmsVPerKrpm = Math.sqrt(sumSqAB / n) * toPerKrpm;
  const fundamentalKeVPerKrpm = solve.Ke_V_per_krpm && solve.Ke_V_per_krpm > 0
    ? solve.Ke_V_per_krpm
    : lineLineRmsVPerKrpm;

  return {
    anglesDeg,
    phaseA,
    phaseB,
    phaseC,
    lineLineAB,
    referenceRpm,
    referenceTurns,
    lineLineRmsVPerKrpm,
    fundamentalKeVPerKrpm,
    lineLinePeakVPerKrpm: maxAB * toPerKrpm,
    phasePeakVPerKrpm: maxPhase * toPerKrpm,
  };
}

