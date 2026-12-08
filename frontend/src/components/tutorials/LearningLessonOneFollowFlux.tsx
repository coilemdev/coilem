import React from 'react';
import type { FollowFluxFieldData, FollowFluxMetrics, FollowFluxOptions } from './lessonSolveTypes';
import { useLessonInputGrid, useLessonSolveClient } from './lessonSolveClient';
import { useLearningProgress } from './useLearningProgress';
import { clearLessonSession, oneOf, readLessonSession, useLessonResume, useLessonSessionState } from './lessonSession';
import { MeshViewer } from './MeshViewer';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import {
  LessonAccordion,
  LessonChoices,
  LessonDock,
  LessonDockGroup,
  LessonDockToggle,
  LessonGoal,
  LessonLab,
  LessonLabCanvas,
  LessonLabPanel,
  LessonLabStage,
  LessonLabViewport,
  LessonLink,
  LessonNextStep,
  LessonQuestion,
  LessonSegmented,
  LessonTerms,
} from './lab/LessonLab';
import type { LessonAccordionItem } from './lab/LessonLab';
import { FollowFluxDepth3D } from './FollowFluxDepth3D';
import { FieldTools, type FieldProbeReading, type FieldTool, type TracedLine } from './FieldTools';
import {
  createFieldSpatialIndex,
  gateFlux,
  type FieldMesh,
  type FieldPoint,
} from './fieldProbe';
import {
  MAGNET_EQUIVALENT_AMPERE_TURNS,
  MagnetAsCoil3D,
  fieldLinesShown,
  type CoilCurrentFraction,
  type MagnetCoilView,
} from './MagnetAsCoil3D';
import { MU_0, fieldStrengthAPerM } from './unitsLab';
import { LESSON_ONE_OPEN_AIR_FIELD } from './lessonOneOpenAirField';
import './follow-the-flux.css';

interface LearningLessonOneFollowFluxProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

type SolveView = 'air' | 'steel' | 'pair';
type SteelShape = 'bar' | 'plate' | 'puck';
type LessonOnePhase = 'design' | 'solve' | 'pair';
type LessonOneStepId = 'source' | 'steel' | 'pair' | 'check';
type SourceAnswer = 'charges' | 'material' | 'loops';
type SteelPrediction = 'away' | 'unchanged' | 'into-steel';
type SteelInsightAnswer = 'stronger-magnet' | 'larger-area' | 'lower-reluctance';
type AttractPrediction = 'separate' | 'one-loop' | 'cancel';
type RepelPrediction = 'cross' | 'unchanged' | 'quiet-gap';
type DraggableFixtureObject = 'magnet' | 'magnet2' | 'steel';

interface SteelPlacement {
  shape: SteelShape;
  xMm: number;
  yMm: number;
  angleDeg: number;
}

interface MagnetPlacement {
  xMm: number;
  yMm: number;
  angleDeg: number;
}

interface OrientedFixtureRect {
  xMm: number;
  yMm: number;
  halfWidth: number;
  halfHeight: number;
  angleDeg: number;
}

const LESSON_ID = 'follow-the-flux';
const MAGNET_COIL_LENGTH_M = 0.036;
const AUTO_SOLVE_DEBOUNCE_MS = 260;
const COIL_CURRENT_STOPS: readonly CoilCurrentFraction[] = [0, 0.25, 0.5, 1];

const PAIR_LAYOUT: Record<'first' | 'second', MagnetPlacement> = {
  first: { xMm: -20, yMm: 0, angleDeg: 0 },
  second: { xMm: 20, yMm: 0, angleDeg: 0 },
};

const STEEL_SHAPES: Record<SteelShape, {
  label: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
  defaultX: number;
  defaultY: number;
}> = {
  bar: { label: 'Tall bar', shortLabel: 'Bar', widthMm: 8, heightMm: 28, defaultX: 28, defaultY: 0 },
  plate: { label: 'Flat plate', shortLabel: 'Plate', widthMm: 28, heightMm: 8, defaultX: 0, defaultY: 16 },
  puck: { label: 'Round puck', shortLabel: 'Puck', widthMm: 16, heightMm: 16, defaultX: 31, defaultY: 0 },
};

type MagnetGradeId = 'ferrite' | 'smco' | 'n42' | 'n52';

const BASELINE_MAGNET_BR_T = 1.315; // N42 remanence solved by Magneto2D (mu_r = 1.05)

const MAGNET_GRADES: Record<MagnetGradeId, {
  shortLabel: string;
  label: string;
  brT: number;
  brLabel: string;
  note: string;
}> = {
  ferrite: { shortLabel: 'Ferrite', label: 'Ferrite Y30', brT: 0.40, brLabel: '0.40 T', note: 'Ceramic magnet · 0.30× N42' },
  smco: { shortLabel: 'SmCo', label: 'SmCo 28', brT: 1.05, brLabel: '1.05 T', note: 'High-temp rare-earth · 0.80× N42' },
  n42: { shortLabel: 'N42', label: 'NdFeB N42', brT: 1.315, brLabel: '1.32 T', note: 'Standard motor magnet · 1.00×' },
  n52: { shortLabel: 'N52', label: 'NdFeB N52', brT: 1.45, brLabel: '1.45 T', note: 'High-energy rare-earth · 1.10× N42' },
};

const MAGNET_GRADE_ORDER: readonly MagnetGradeId[] = ['ferrite', 'smco', 'n42', 'n52'];

/**
 * Exact linear magnetostatic scaling for magnet remanence Br (all four grades
 * share recoil permeability mu_r = 1.05 in Magneto2D's linear follow_flux solve).
 */
function scaleFollowFluxData(data: FollowFluxFieldData | null, scale: number): FollowFluxFieldData | null {
  if (!data || Math.abs(scale - 1) < 1e-6) return data;
  const scaleOpt = (v: number | null | undefined) => (typeof v === 'number' ? v * scale : v);
  return {
    ...data,
    element_b_mag_t: data.element_b_mag_t?.map((v) => v * scale),
    element_bx_t: data.element_bx_t?.map((v) => v * scale),
    element_by_t: data.element_by_t?.map((v) => v * scale),
    az_nodal: data.az_nodal?.map((v) => v * scale),
    az_min: data.az_min * scale,
    az_max: data.az_max * scale,
    contour_levels: data.contour_levels.map((level) => ({
      ...level,
      level: level.level * scale,
      segment_b_mag_t: level.segment_b_mag_t?.map((v) => v * scale),
      segment_bx_t: level.segment_bx_t?.map((v) => v * scale),
      segment_by_t: level.segment_by_t?.map((v) => v * scale),
    })),
    metrics: data.metrics ? {
      ...data.metrics,
      working_gap_mean_b_t: data.metrics.working_gap_mean_b_t * scale,
      outside_field_mean_b_t: data.metrics.outside_field_mean_b_t * scale,
      return_path_mean_b_t: scaleOpt(data.metrics.return_path_mean_b_t),
      peak_b_t: data.metrics.peak_b_t * scale,
      north_face_mean_bn_t: scaleOpt(data.metrics.north_face_mean_bn_t) ?? undefined,
      north_face_flux_wb: scaleOpt(data.metrics.north_face_flux_wb) ?? undefined,
      south_face_flux_wb: scaleOpt(data.metrics.south_face_flux_wb) ?? undefined,
      airgap_mean_b_t: scaleOpt(data.metrics.airgap_mean_b_t),
      airgap_flux_per_depth_wb_per_m: scaleOpt(data.metrics.airgap_flux_per_depth_wb_per_m),
      center_bx_t: scaleOpt(data.metrics.center_bx_t),
      center_by_t: scaleOpt(data.metrics.center_by_t),
      center_b_t: scaleOpt(data.metrics.center_b_t),
    } : data.metrics,
  };
}

const STEP_META: Record<LessonOneStepId, { short: string; title: string; detail: string }> = {
  source: {
    short: 'Source',
    title: 'Where the field comes from',
    detail: 'Match a magnet’s field with a copper coil.',
  },
  steel: {
    short: 'Add steel',
    title: 'Shape the path with steel',
    detail: 'Put electrical steel beside N and compare.',
  },
  pair: {
    short: 'Two magnets',
    title: 'Opposite vs. like poles',
    detail: 'Compare N → S and N ↔ N at the same gap.',
  },
  check: {
    short: 'Check',
    title: 'Lock in the physics',
    detail: 'Verify each takeaway on the solved frames.',
  },
};

const SOURCE_OPTIONS: ReadonlyArray<{ id: SourceAnswer; label: string }> = [
  { id: 'charges', label: 'Magnetic charges at the N and S ends' },
  { id: 'material', label: 'The metal alone, with no current involved' },
  { id: 'loops', label: 'Aligned atomic current loops inside' },
];

const SOURCE_FEEDBACK: Record<SourceAnswer, string> = {
  charges: 'No magnetic charge exists. Cut a magnet in half and each half still has N and S.',
  material: 'Every magnetic field comes from moving charge. Look for current.',
  loops: 'Interior loops cancel, leaving a surface current, just like a coil of wire.',
};

const STEEL_PREDICTIONS: ReadonlyArray<{ id: SteelPrediction; label: string }> = [
  { id: 'away', label: 'Lines bend away from the steel' },
  { id: 'unchanged', label: 'Nothing changes (air ≈ steel)' },
  { id: 'into-steel', label: 'Lines pull into the steel and return through it' },
];

const STEEL_INSIGHT_OPTIONS: ReadonlyArray<{ id: SteelInsightAnswer; label: string }> = [
  { id: 'stronger-magnet', label: 'Steel strengthens the magnet everywhere' },
  { id: 'larger-area', label: 'Steel enlarges the pole-face area' },
  { id: 'lower-reluctance', label: 'Lower path reluctance lets more flux flow' },
];

const STEEL_INSIGHT_FEEDBACK: Record<Exclude<SteelInsightAnswer, 'lower-reluctance'>, string> = {
  'stronger-magnet': 'The magnet didn’t change and far leakage fell. Only the return path got easier.',
  'larger-area': 'Measured on the exact same pole face, yet both |B| and Φ increased.',
};

const ATTRACT_PREDICTIONS: ReadonlyArray<{ id: AttractPrediction; label: string }> = [
  { id: 'separate', label: 'Separate loops; nothing crosses the gap' },
  { id: 'one-loop', label: 'Lines bridge across in one shared loop' },
  { id: 'cancel', label: 'Fields cancel, leaving the gap empty' },
];

const REPEL_PREDICTIONS: ReadonlyArray<{ id: RepelPrediction; label: string }> = [
  { id: 'cross', label: 'Lines still cross straight across, weaker' },
  { id: 'unchanged', label: 'Same pattern as N facing S' },
  { id: 'quiet-gap', label: 'Lines push sideways; center goes quiet' },
];

interface CheckQuestion {
  id: string;
  shortLabel: string;
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
  evidence: 'air' | 'steel-split' | 'depth-3d' | 'pair-split';
  evidenceHint: string;
}

const CHECK_QUESTIONS: readonly CheckQuestion[] = [
  {
    id: 'flux-loop',
    shortLabel: 'Q1 · Loops',
    prompt: 'What do magnetic field lines always do?',
    options: ['End in open air', 'Form closed loops', 'Exist only inside steel'],
    correctIndex: 1,
    explanation: 'There are no magnetic charges. Every field line leaves N, returns to S, and closes through the magnet.',
    evidence: 'air',
    evidenceHint: 'Look at the open-air solved field: follow any line all the way around.',
  },
  {
    id: 'steel-path',
    shortLabel: 'Q2 · Steel',
    prompt: 'What did placing M350-50A steel beside the magnet demonstrate?',
    options: [
      'Steel permanently strengthens the magnet',
      'Steel has no effect unless it touches the magnet',
      'Nearby steel redirects and concentrates flux via a lower-reluctance path',
    ],
    correctIndex: 2,
    explanation: 'Electrical steel has far lower reluctance than air, pulling more flux through the same pole face.',
    evidence: 'steel-split',
    evidenceHint: 'Drag the amber divider to compare Open Air vs. + Steel directly.',
  },
  {
    id: 'density-vs-flux',
    shortLabel: 'Q3 · B vs Φ',
    prompt: 'Two flux windows have the same average |B|, but one has twice the area. What changes?',
    options: [
      'The larger window carries twice the total flux Φ',
      'Both windows carry the same total flux Φ',
      'The smaller window carries twice the total flux Φ',
    ],
    correctIndex: 0,
    explanation: 'Φ = B × A. Try sliding Stack Depth in 3D: doubling depth doubles area and total flux at constant |B|.',
    evidence: 'depth-3d',
    evidenceHint: 'Drag the Stack Depth slider below the 3D view and watch Area and Φ scale together.',
  },
  {
    id: 'gap-flux',
    shortLabel: 'Q4 · Motors',
    prompt: 'Why does strong N → S cross-gap flux matter in an electric motor?',
    options: [
      'It permanently increases magnet strength',
      'More rotor flux crosses the airgap to interact with stator current and make torque',
      'It removes the need for alternating poles',
    ],
    correctIndex: 1,
    explanation: 'Motor torque comes from rotor flux crossing the airgap to meet stator current. Flipping poles redirects flux without changing magnet strength.',
    evidence: 'pair-split',
    evidenceHint: 'Compare N → S (left) against N ↔ N (right) across the 4 mm gap.',
  },
];

const LESSON_TERMS = [
  { term: 'Flux density, |B|', definition: 'Field strength at a single point, in tesla (T) or millitesla (mT).' },
  { term: 'Total flux, Φ', definition: 'Field summed across a surface, in webers (Wb): Φ = B × area.' },
  { term: 'Reluctance', definition: 'Resistance of a path to magnetic flux. Air is high; electrical steel is very low.' },
  { term: 'Ampere-turns (MMF)', definition: 'Current × turns driving a magnetic field. A 36 mm N42 magnet acts like ~36,000 A·t.' },
  { term: 'Leakage', definition: 'Flux spreading into open air instead of following the useful working path.' },
] as const;

const normalizeAngleDeg = (angleDeg: number) => {
  const wrapped = ((angleDeg + 180) % 360 + 360) % 360 - 180;
  return Math.abs(wrapped) < 0.05 ? 0 : Math.round(wrapped);
};

const rotatedRectExtents = (halfWidth: number, halfHeight: number, angleDeg: number) => {
  const angleRad = (angleDeg * Math.PI) / 180;
  const cosine = Math.abs(Math.cos(angleRad));
  const sine = Math.abs(Math.sin(angleRad));
  return {
    x: cosine * halfWidth + sine * halfHeight,
    y: sine * halfWidth + cosine * halfHeight,
  };
};

const pointInLocalFrame = (xMm: number, yMm: number, centerX: number, centerY: number, angleDeg: number) => {
  const angleRad = (angleDeg * Math.PI) / 180;
  const dx = xMm - centerX;
  const dy = yMm - centerY;
  return {
    x: Math.cos(angleRad) * dx + Math.sin(angleRad) * dy,
    y: -Math.sin(angleRad) * dx + Math.cos(angleRad) * dy,
  };
};

const pointFromLocalFrame = (localXMm: number, localYMm: number, centerX: number, centerY: number, angleDeg: number) => {
  const angleRad = (angleDeg * Math.PI) / 180;
  return {
    x: centerX + Math.cos(angleRad) * localXMm - Math.sin(angleRad) * localYMm,
    y: centerY + Math.sin(angleRad) * localXMm + Math.cos(angleRad) * localYMm,
  };
};

const orientedRectsOverlap = (first: OrientedFixtureRect, second: OrientedFixtureRect, clearanceMm = 0.5) => {
  const axesFor = (rect: OrientedFixtureRect) => {
    const angleRad = (rect.angleDeg * Math.PI) / 180;
    return [
      { x: Math.cos(angleRad), y: Math.sin(angleRad) },
      { x: -Math.sin(angleRad), y: Math.cos(angleRad) },
    ];
  };
  const firstAxes = axesFor(first);
  const secondAxes = axesFor(second);
  const delta = { x: second.xMm - first.xMm, y: second.yMm - first.yMm };
  return [...firstAxes, ...secondAxes].every((axis) => {
    const centerDistance = Math.abs(delta.x * axis.x + delta.y * axis.y);
    const projectedRadius = (rect: OrientedFixtureRect, axes: ReturnType<typeof axesFor>) => (
      rect.halfWidth * Math.abs(axes[0].x * axis.x + axes[0].y * axis.y)
      + rect.halfHeight * Math.abs(axes[1].x * axis.x + axes[1].y * axis.y)
    );
    return centerDistance < projectedRadius(first, firstAxes) + projectedRadius(second, secondAxes) + clearanceMm;
  });
};

const magnetPlacementIsValid = ({ xMm, yMm, angleDeg }: MagnetPlacement) => {
  const extents = rotatedRectExtents(18, 6, angleDeg);
  return Math.abs(xMm) + extents.x <= 48 && Math.abs(yMm) + extents.y <= 32;
};

const steelPlacementIsValid = ({ shape, xMm, yMm, angleDeg }: SteelPlacement, magnet: MagnetPlacement) => {
  const dimensions = STEEL_SHAPES[shape];
  const extents = shape === 'puck'
    ? { x: 8, y: 8 }
    : rotatedRectExtents(dimensions.widthMm / 2, dimensions.heightMm / 2, angleDeg);
  if (Math.abs(xMm) + extents.x > 48 || Math.abs(yMm) + extents.y > 32) return false;
  if (shape === 'puck') {
    const local = pointInLocalFrame(xMm, yMm, magnet.xMm, magnet.yMm, magnet.angleDeg);
    const dx = Math.max(Math.abs(local.x) - 18, 0);
    const dy = Math.max(Math.abs(local.y) - 6, 0);
    return Math.hypot(dx, dy) >= 8.5;
  }
  return !orientedRectsOverlap(
    { xMm: magnet.xMm, yMm: magnet.yMm, halfWidth: 18, halfHeight: 6, angleDeg: magnet.angleDeg },
    { xMm, yMm, halfWidth: dimensions.widthMm / 2, halfHeight: dimensions.heightMm / 2, angleDeg },
  );
};

const magnet2PlacementIsValid = (magnet2: MagnetPlacement, magnet: MagnetPlacement) => {
  const extents = rotatedRectExtents(18, 6, magnet2.angleDeg);
  if (Math.abs(magnet2.xMm) + extents.x > 48 || Math.abs(magnet2.yMm) + extents.y > 32) return false;
  return !orientedRectsOverlap(
    { xMm: magnet.xMm, yMm: magnet.yMm, halfWidth: 18, halfHeight: 6, angleDeg: magnet.angleDeg },
    { xMm: magnet2.xMm, yMm: magnet2.yMm, halfWidth: 18, halfHeight: 6, angleDeg: magnet2.angleDeg },
  );
};

const pairPoleFacing = (magnet: MagnetPlacement, magnet2: MagnetPlacement) => {
  const dx = magnet2.xMm - magnet.xMm;
  const dy = magnet2.yMm - magnet.yMm;
  const separation = Math.hypot(dx, dy);
  if (separation < 1) return null;
  const projection = (angleDeg: number) => {
    const angleRad = (angleDeg * Math.PI) / 180;
    return (Math.cos(angleRad) * dx + Math.sin(angleRad) * dy) / separation;
  };
  const first = projection(magnet.angleDeg);
  const second = projection(magnet2.angleDeg);
  if (Math.abs(first) < 0.34 || Math.abs(second) < 0.34) return null;
  return {
    arrangement: first * second > 0 ? ('attract' as const) : ('repel' as const),
    firstFacingPole: first > 0 ? ('N' as const) : ('S' as const),
    secondFacingPole: second > 0 ? ('S' as const) : ('N' as const),
    separationMm: separation,
  };
};

const samePlacement = (a: MagnetPlacement, b: MagnetPlacement) => (
  a.xMm === b.xMm && a.yMm === b.yMm && a.angleDeg === b.angleDeg
);

const solvedWithMagnetAt = (solved: FollowFluxFieldData | null, placement: MagnetPlacement) => Boolean(
  solved
  && solved.magnet_center_x_mm === placement.xMm
  && solved.magnet_center_y_mm === placement.yMm
  && solved.magnet_angle_deg === placement.angleDeg,
);

const poleLabelsFor = (centerXMm: number, centerYMm: number, angleDeg: number, dragKey: string) => {
  const angleRad = (angleDeg * Math.PI) / 180;
  const offsetXMm = 9 * Math.cos(angleRad);
  const offsetYMm = 9 * Math.sin(angleRad);
  return [
    { xMm: centerXMm - offsetXMm, yMm: centerYMm - offsetYMm, label: 'S', tone: 'south' as const, dragKey },
    { xMm: centerXMm + offsetXMm, yMm: centerYMm + offsetYMm, label: 'N', tone: 'north' as const, dragKey },
  ];
};

/** A steel coordinate on the web grid: nearest multiple of `step` keeping the steel inside ±limit. */
export function snapSteelCoordinate(value: number, limit: number, step: number): number {
  const reach = Math.floor(limit / step) * step;
  return Math.max(-reach, Math.min(reach, Math.round(value / step) * step));
}

/** A steel angle on the web grid: bar and plate repeat every 180 deg, so 0 <= angle < 180. */
export function snapSteelAngle(angleDeg: number, step: number): number {
  const snapped = Math.round(angleDeg / step) * step;
  return ((snapped % 180) + 180) % 180;
}

const formatTesla = (value?: number | null, digits = 3) => (
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(digits)} T` : '—'
);

const formatSmartB = (tesla: number) => (
  tesla >= 0.1 ? `${tesla.toFixed(3)} T` : `${(tesla * 1e3).toFixed(1)} mT`
);

const formatMicroWebers = (value?: number | null, digits = 1) => (
  typeof value === 'number' && Number.isFinite(value) ? `${(value * 1e6).toFixed(digits)} µWb` : '—'
);

const scaleFluxMetricsForDepth = (metrics: FollowFluxMetrics, assumedDepthMm: number): FollowFluxMetrics => {
  const solvedDepthMm = metrics.teaching_depth_mm;
  if (!solvedDepthMm || solvedDepthMm <= 0) return metrics;
  const depthScale = assumedDepthMm / solvedDepthMm;
  return {
    ...metrics,
    teaching_depth_mm: assumedDepthMm,
    north_face_area_mm2: metrics.north_face_area_mm2 === undefined ? undefined : metrics.north_face_area_mm2 * depthScale,
    north_face_flux_wb: metrics.north_face_flux_wb === undefined ? undefined : metrics.north_face_flux_wb * depthScale,
    south_face_flux_wb: metrics.south_face_flux_wb === undefined ? undefined : metrics.south_face_flux_wb * depthScale,
  };
};

const percentChange = (before?: number, after?: number) => {
  if (!before || after === undefined) return null;
  return ((after - before) / before) * 100;
};

const solveCacheKey = (opts: FollowFluxOptions): string => [
  Boolean(opts.steelReturn),
  opts.steelShape ?? 'bar',
  opts.steelCenterXMm ?? 28,
  opts.steelCenterYMm ?? 0,
  opts.steelAngleDeg ?? 0,
  opts.magnetCenterXMm ?? 0,
  opts.magnetCenterYMm ?? 0,
  opts.magnetAngleDeg ?? 0,
  Boolean(opts.magnet2Enabled),
  opts.magnet2CenterXMm ?? 44,
  opts.magnet2CenterYMm ?? 0,
  opts.magnet2AngleDeg ?? 0,
  opts.meshDensity ?? 'normal',
].join('|');

/** Visual A vs B readout bar used in the right-hand Inspect panel. */
const CompareMetricRow: React.FC<{
  label: string;
  sublabel?: string;
  firstLabel: string;
  secondLabel: string;
  firstValue?: number;
  secondValue?: number;
  formatter?: (value?: number | null) => string;
  lowerIsBetter?: boolean;
}> = ({
  label,
  sublabel,
  firstLabel,
  secondLabel,
  firstValue,
  secondValue,
  formatter = formatTesla,
  lowerIsBetter = false,
}) => {
  const delta = percentChange(firstValue, secondValue);
  const roundedDelta = delta !== null ? Math.round(delta) : null;
  const displayDelta = roundedDelta !== null && Object.is(roundedDelta, -0) ? 0 : roundedDelta;
  const maxVal = Math.max(firstValue ?? 0, secondValue ?? 0, 1e-9);
  const firstPct = firstValue !== undefined ? Math.max(4, (firstValue / maxVal) * 100) : 0;
  const secondPct = secondValue !== undefined ? Math.max(4, (secondValue / maxVal) * 100) : 0;
  const favorable = delta !== null && (lowerIsBetter ? delta < -2 : delta > 2);
  const unfavorable = delta !== null && (lowerIsBetter ? delta > 2 : delta < -2);

  return (
    <div className="ff-compare-row">
      <div className="ff-compare-head">
        <div>
          <strong>{label}</strong>
          {sublabel ? <small>{sublabel}</small> : null}
        </div>
        {displayDelta !== null ? (
          <span className={`ff-delta-pill${favorable ? ' is-good' : unfavorable ? ' is-shift' : ''}`}>
            {displayDelta > 0 ? '+' : ''}{displayDelta}%
          </span>
        ) : null}
      </div>
      <div className="ff-compare-bars">
        <div className="ff-bar-line">
          <span>{firstLabel}</span>
          <div className="ff-bar-track"><i className="is-base" style={{ width: `${firstPct}%` }} /></div>
          <b>{formatter(firstValue)}</b>
        </div>
        <div className="ff-bar-line">
          <span>{secondLabel}</span>
          <div className="ff-bar-track"><i className={`is-after${favorable ? ' is-good' : ''}`} style={{ width: `${secondPct}%` }} /></div>
          <b className="is-accent">{formatter(secondValue)}</b>
        </div>
      </div>
    </div>
  );
};

/** Interactive CAD placement domain shown before the first solve of a view, with ghosted open-air field lines. */
const PlacementStageCanvas: React.FC<{
  magnet: MagnetPlacement;
  magnet2?: MagnetPlacement;
  magnetLabel?: string;
  steel?: SteelPlacement;
  disabled?: boolean;
  fixedObjects?: readonly DraggableFixtureObject[];
  showGhostField?: boolean;
  onObjectDrop: (object: DraggableFixtureObject, nextCenter: { xMm: number; yMm: number }) => void;
  onObjectRotate: (object: DraggableFixtureObject, angleDeg: number) => void;
  onObjectSelect?: (object: DraggableFixtureObject) => void;
}> = ({
  magnet,
  magnet2,
  magnetLabel = 'N42',
  steel,
  disabled = false,
  fixedObjects,
  showGhostField = false,
  onObjectDrop,
  onObjectRotate,
  onObjectSelect,
}) => {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const [drag, setDrag] = React.useState<{
    object: DraggableFixtureObject;
    startPointerX: number;
    startPointerY: number;
    startCenterX: number;
    startCenterY: number;
    deltaX: number;
    deltaY: number;
  } | null>(null);
  const dragRef = React.useRef<typeof drag>(null);
  const [rotationDrag, setRotationDrag] = React.useState<{
    object: DraggableFixtureObject;
    startPointerAngleDeg: number;
    startObjectAngleDeg: number;
    angleDeg: number;
  } | null>(null);
  const rotationDragRef = React.useRef<typeof rotationDrag>(null);

  const clientToModel = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const transformed = point.matrixTransform(matrix.inverse());
    return { x: transformed.x, y: -transformed.y };
  };

  const placementFor = (object: DraggableFixtureObject) => (
    object === 'magnet' ? magnet : object === 'magnet2' ? magnet2 : steel
  );

  const beginDrag = (event: React.MouseEvent, object: DraggableFixtureObject) => {
    if (disabled || event.button !== 0 || fixedObjects?.includes(object)) return;
    const pointer = clientToModel(event.clientX, event.clientY);
    const center = placementFor(object);
    if (!pointer || !center) return;
    event.preventDefault();
    event.stopPropagation();
    onObjectSelect?.(object);
    const next = {
      object,
      startPointerX: pointer.x,
      startPointerY: pointer.y,
      startCenterX: center.xMm,
      startCenterY: center.yMm,
      deltaX: 0,
      deltaY: 0,
    };
    dragRef.current = next;
    setDrag(next);
  };

  const beginRotation = (event: React.MouseEvent, object: DraggableFixtureObject) => {
    if (disabled || event.button !== 0 || fixedObjects?.includes(object)) return;
    const pointer = clientToModel(event.clientX, event.clientY);
    const placement = placementFor(object);
    if (!pointer || !placement || (object === 'steel' && steel?.shape === 'puck')) return;
    event.preventDefault();
    event.stopPropagation();
    onObjectSelect?.(object);
    const next = {
      object,
      startPointerAngleDeg: (Math.atan2(pointer.y - placement.yMm, pointer.x - placement.xMm) * 180) / Math.PI,
      startObjectAngleDeg: placement.angleDeg,
      angleDeg: placement.angleDeg,
    };
    rotationDragRef.current = next;
    setRotationDrag(next);
  };

  const moveDrag = (event: React.MouseEvent) => {
    const rot = rotationDragRef.current;
    if (rot) {
      const pointer = clientToModel(event.clientX, event.clientY);
      const placement = placementFor(rot.object);
      if (!pointer || !placement) return;
      const pointerAngle = (Math.atan2(pointer.y - placement.yMm, pointer.x - placement.xMm) * 180) / Math.PI;
      const angleDeg = normalizeAngleDeg(rot.startObjectAngleDeg + pointerAngle - rot.startPointerAngleDeg);
      const next = { ...rot, angleDeg };
      rotationDragRef.current = next;
      setRotationDrag(next);
      return;
    }
    const cur = dragRef.current;
    if (!cur) return;
    const pointer = clientToModel(event.clientX, event.clientY);
    if (!pointer) return;
    const next = { ...cur, deltaX: pointer.x - cur.startPointerX, deltaY: pointer.y - cur.startPointerY };
    dragRef.current = next;
    setDrag(next);
  };

  const finishDrag = () => {
    const rot = rotationDragRef.current;
    if (rot) {
      rotationDragRef.current = null;
      setRotationDrag(null);
      onObjectRotate(rot.object, rot.angleDeg);
      return;
    }
    const cur = dragRef.current;
    if (!cur) return;
    dragRef.current = null;
    setDrag(null);
    onObjectDrop(cur.object, {
      xMm: Math.round(cur.startCenterX + cur.deltaX),
      yMm: Math.round(cur.startCenterY + cur.deltaY),
    });
  };

  const magX = magnet.xMm + (drag?.object === 'magnet' ? drag.deltaX : 0);
  const magY = magnet.yMm + (drag?.object === 'magnet' ? drag.deltaY : 0);
  const magAng = rotationDrag?.object === 'magnet' ? rotationDrag.angleDeg : magnet.angleDeg;
  const mag2X = magnet2 ? magnet2.xMm + (drag?.object === 'magnet2' ? drag.deltaX : 0) : 0;
  const mag2Y = magnet2 ? magnet2.yMm + (drag?.object === 'magnet2' ? drag.deltaY : 0) : 0;
  const mag2Ang = magnet2 ? (rotationDrag?.object === 'magnet2' ? rotationDrag.angleDeg : magnet2.angleDeg) : 0;
  const stX = steel ? steel.xMm + (drag?.object === 'steel' ? drag.deltaX : 0) : 0;
  const stY = steel ? steel.yMm + (drag?.object === 'steel' ? drag.deltaY : 0) : 0;
  const stAng = steel ? (rotationDrag?.object === 'steel' ? rotationDrag.angleDeg : steel.angleDeg) : 0;
  const steelDims = steel ? STEEL_SHAPES[steel.shape] : null;
  const pairInfo = magnet2 ? pairPoleFacing({ xMm: magX, yMm: magY, angleDeg: magAng }, { xMm: mag2X, yMm: mag2Y, angleDeg: mag2Ang }) : null;

  const renderMagnet = (
    x: number, y: number, ang: number, key: 'magnet' | 'magnet2', badge?: string, showDim = false,
  ) => {
    const fixed = Boolean(fixedObjects?.includes(key));
    return (
      <g
        className={`ff-cad-body${drag?.object === key ? ' is-dragging' : ''}${fixed ? ' is-fixed' : ''}`}
        transform={`translate(${x} ${-y}) rotate(${-ang})`}
        onMouseDown={fixed ? undefined : (e) => beginDrag(e, key)}
        role={fixed ? 'img' : 'button'}
        aria-label={badge ? `Magnet ${badge}` : 'Permanent magnet'}
      >
        <rect x="-18" y="-6" width="18" height="12" rx="0.9" fill="#3b82f6" />
        <rect x="0" y="-6" width="18" height="12" rx="0.9" fill="#ef4444" />
        <rect className="ff-cad-outline" x="-18" y="-6" width="36" height="12" rx="0.9" />
        <text x="-9" y="1.7" textAnchor="middle" className="ff-cad-pole" transform={`rotate(${ang} -9 1.7)`}>S</text>
        <text x="9" y="1.7" textAnchor="middle" className="ff-cad-pole" transform={`rotate(${ang} 9 1.7)`}>N</text>
        {badge ? (
          <text x="0" y="1.5" textAnchor="middle" className="ff-cad-badge" transform={`rotate(${ang} 0 1.5)`}>{badge}</text>
        ) : null}
        {!fixed ? (
          <>
            <line className="ff-rot-stem" x1="0" y1="-6" x2="0" y2="-10.5" />
            <circle
              className="ff-rot-handle"
              cx="0"
              cy="-11.5"
              r="1.7"
              onMouseDown={(e) => beginRotation(e, key)}
              role="button"
              aria-label={`Rotate ${key}`}
            />
          </>
        ) : null}
        {showDim ? (
          <g className="ff-cad-dim" pointerEvents="none">
            <line x1="-18" y1="10.5" x2="18" y2="10.5" />
            <line x1="-18" y1="8.8" x2="-18" y2="12.2" />
            <line x1="18" y1="8.8" x2="18" y2="12.2" />
            <text x="0" y="15" textAnchor="middle" transform={`rotate(${ang} 0 15)`}>36 mm · {magnetLabel}</text>
          </g>
        ) : null}
      </g>
    );
  };

  return (
    <div className="ff-cad-stage">
      <svg
        ref={svgRef}
        viewBox="-54 -38 108 76"
        preserveAspectRatio="xMidYMid meet"
        onMouseMove={moveDrag}
        onMouseUp={finishDrag}
        onMouseLeave={finishDrag}
        aria-label="Interactive magnet and steel setup"
      >
        <rect className="ff-cad-domain" x="-50" y="-34" width="100" height="68" rx="1.6" />
        <line className="ff-cad-axis" x1="-50" y1="0" x2="50" y2="0" />
        <line className="ff-cad-axis" x1="0" y1="-34" x2="0" y2="34" />

        {/* Ghosted open-air field lines so the learner sees the "before" field while placing steel */}
        {showGhostField ? (
          <g
            className="ff-ghost-field"
            transform={`translate(${magX} ${-magY}) rotate(${-magAng})`}
            pointerEvents="none"
          >
            {LESSON_ONE_OPEN_AIR_FIELD.map((level, idx) => (
              <g key={idx}>
                {level.paths.map((pts, pIdx) => {
                  const d: string[] = [];
                  for (let i = 0; i + 1 < pts.length; i += 2) {
                    d.push(`${i === 0 ? 'M' : 'L'} ${pts[i].toFixed(2)} ${(-pts[i + 1]).toFixed(2)}`);
                  }
                  return <path key={pIdx} d={d.join(' ')} />;
                })}
              </g>
            ))}
          </g>
        ) : null}

        {/* Pair gap highlight */}
        {magnet2 && pairInfo ? (
          <g className="ff-gap-marker" pointerEvents="none">
            <rect x="-2" y="-7.5" width="4" height="15" rx="0.6" />
            <text x="0" y="-10.5" textAnchor="middle">
              {pairInfo.firstFacingPole} {pairInfo.arrangement === 'attract' ? '→' : '↔'} {pairInfo.secondFacingPole} · 4 mm gap
            </text>
          </g>
        ) : null}

        {renderMagnet(magX, magY, magAng, 'magnet', magnet2 ? '1' : undefined, !magnet2)}
        {magnet2 ? renderMagnet(mag2X, mag2Y, mag2Ang, 'magnet2', '2', false) : null}

        {steel && steelDims ? (
          <g
            className={`ff-cad-body is-steel${drag?.object === 'steel' ? ' is-dragging' : ''}`}
            transform={`translate(${stX} ${-stY}) rotate(${-stAng})`}
            onMouseDown={(e) => beginDrag(e, 'steel')}
            role="button"
            aria-label={`Drag ${steelDims.label} steel`}
          >
            {steel.shape === 'puck' ? (
              <circle className="ff-cad-steel" cx="0" cy="0" r={steelDims.widthMm / 2} />
            ) : (
              <rect
                className="ff-cad-steel"
                x={-steelDims.widthMm / 2}
                y={-steelDims.heightMm / 2}
                width={steelDims.widthMm}
                height={steelDims.heightMm}
                rx="0.9"
              />
            )}
            <text x="0" y="0.9" textAnchor="middle" className="ff-cad-steel-label" transform={`rotate(${stAng} 0 0.9)`}>
              STEEL
            </text>
            {steel.shape !== 'puck' ? (
              <>
                <line className="ff-rot-stem" x1="0" y1={-steelDims.heightMm / 2} x2="0" y2={-steelDims.heightMm / 2 - 4.5} />
                <circle
                  className="ff-rot-handle"
                  cx="0"
                  cy={-steelDims.heightMm / 2 - 5.5}
                  r="1.7"
                  onMouseDown={(e) => beginRotation(e, 'steel')}
                  role="button"
                  aria-label="Rotate steel"
                />
              </>
            ) : null}
          </g>
        ) : null}
      </svg>
    </div>
  );
};

/** Interactive vertical Split A|B wipe comparator over two aligned FEA frames. */
const SplitFieldComparator: React.FC<{
  leftLabel: string;
  rightLabel: string;
  leftNode: React.ReactNode;
  rightNode: React.ReactNode;
}> = ({ leftLabel, rightLabel, leftNode, rightNode }) => {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const [splitPct, setSplitPct] = React.useState(50);
  const draggingRef = React.useRef(false);

  const updateFromClientX = React.useCallback((clientX: number) => {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(8, Math.min(92, pct)));
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    updateFromClientX(event.clientX);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) updateFromClientX(event.clientX);
  };
  const onPointerEnd = () => { draggingRef.current = false; };
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); setSplitPct((p) => Math.max(8, p - 4)); }
    if (event.key === 'ArrowRight') { event.preventDefault(); setSplitPct((p) => Math.min(92, p + 4)); }
  };

  return (
    <div ref={hostRef} className="ff-split-host" aria-label={`Split comparison: ${leftLabel} vs ${rightLabel}`}>
      <div className="ff-split-layer is-left">{leftNode}</div>
      <div className="ff-split-layer is-right" style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}>
        {rightNode}
      </div>
      <div className="ff-split-tag is-left">{leftLabel}</div>
      <div className="ff-split-tag is-right">{rightLabel}</div>
      <div
        className="ff-split-divider"
        style={{ left: `${splitPct}%` }}
        role="slider"
        tabIndex={0}
        aria-label="Drag to compare before and after fields"
        aria-valuemin={8}
        aria-valuemax={92}
        aria-valuenow={Math.round(splitPct)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
      >
        <span className="ff-split-knob" aria-hidden="true">↔</span>
      </div>
    </div>
  );
};

const LessonOneLab: React.FC<LearningLessonOneFollowFluxProps & { onRestart: () => void }> = ({
  onBackToCatalog,
  stage,
  onStageChange,
  onHeaderProgressChange,
  onRestart,
}) => {
  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = requestedStage === 'mesh' ? 'solve' : requestedStage;
  const [pairPhaseOpen, setPairPhaseOpen] = React.useState(false);
  const lessonPhase: LessonOnePhase = lessonStage === 'design' ? 'design' : pairPhaseOpen ? 'pair' : 'solve';

  // Persisted step progress
  const [sourceAnswer, setSourceAnswer] = useLessonSessionState<SourceAnswer | null>(
    LESSON_ID, 'sourceAnswer', null, oneOf<SourceAnswer>(['charges', 'material', 'loops']),
  );
  const [sourceDone, setSourceDone] = useLessonSessionState(LESSON_ID, 'sourceDone', false);
  const [steelPrediction, setSteelPrediction] = useLessonSessionState<SteelPrediction | null>(
    LESSON_ID, 'steelPrediction', null, oneOf<SteelPrediction>(['away', 'unchanged', 'into-steel']),
  );
  const [steelInsightAnswer, setSteelInsightAnswer] = useLessonSessionState<SteelInsightAnswer | null>(
    LESSON_ID, 'steelInsightAnswer', null, oneOf<SteelInsightAnswer>(['stronger-magnet', 'larger-area', 'lower-reluctance']),
  );
  const [attractPrediction, setAttractPrediction] = useLessonSessionState<AttractPrediction | null>(
    LESSON_ID, 'attractPrediction', null, oneOf<AttractPrediction>(['separate', 'one-loop', 'cancel']),
  );
  const [repelPrediction, setRepelPrediction] = useLessonSessionState<RepelPrediction | null>(
    LESSON_ID, 'repelPrediction', null, oneOf<RepelPrediction>(['cross', 'unchanged', 'quiet-gap']),
  );
  const [steelReached, setSteelReached] = useLessonSessionState(LESSON_ID, 'steelReached', false);
  const [pairReached, setPairReached] = useLessonSessionState(LESSON_ID, 'pairReached', false);
  const [reviewReached, setReviewReached] = useLessonSessionState(LESSON_ID, 'reviewReached', false);

  // Step 1 3D source state
  const [coilView, setCoilView] = React.useState<MagnetCoilView>('magnet');
  const [coilStop, setCoilStop] = React.useState(0);
  const [coil3DUnavailable, setCoil3DUnavailable] = React.useState(false);

  // Solved FEA frames + in-memory cache & in-flight deduplication for 0ms instant switching
  const solveCacheRef = React.useRef<Map<string, FollowFluxFieldData>>(new Map());
  const inFlightCacheRef = React.useRef<Map<string, Promise<FollowFluxFieldData>>>(new Map());
  const [airSolve, setAirSolve] = React.useState<FollowFluxFieldData | null>(null);
  const [steelSolve, setSteelSolve] = React.useState<FollowFluxFieldData | null>(null);
  const [pairAttractSolve, setPairAttractSolve] = React.useState<FollowFluxFieldData | null>(null);
  const [pairRepelSolve, setPairRepelSolve] = React.useState<FollowFluxFieldData | null>(null);
  const [solveView, setSolveView] = React.useState<SolveView>('air');
  const [splitCompare, setSplitCompare] = React.useState(false);

  // Layer & tool controls
  const [showFieldLines, setShowFieldLines] = React.useState(true);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [meshEdgesVisible, setMeshEdgesVisible] = React.useState(false);
  const [feaOnly, setFeaOnly] = React.useState(false);
  const [showPhysicalDepth, setShowPhysicalDepth] = React.useState(false);
  const [depth3DUnavailable, setDepth3DUnavailable] = React.useState(false);
  const [assumedDepthMm, setAssumedDepthMm] = React.useState(10);
  const [fieldTool, setFieldTool] = React.useState<FieldTool>('probe');
  const [probeReading, setProbeReading] = React.useState<FieldProbeReading | null>(null);
  const [tracedLines, setTracedLines] = React.useState<TracedLine[]>([]);
  const [fieldGate, setFieldGate] = React.useState<[FieldPoint, FieldPoint]>([[24, -10], [24, 10]]);
  const traceIdRef = React.useRef(0);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);

  // Fixture geometry & magnet grade state
  const [magnetGrade, setMagnetGrade] = useLessonSessionState<MagnetGradeId>(
    LESSON_ID, 'magnetGrade', 'n42', oneOf<MagnetGradeId>(MAGNET_GRADE_ORDER),
  );
  const activeMagnet = MAGNET_GRADES[magnetGrade];
  const magnetScale = activeMagnet.brT / BASELINE_MAGNET_BR_T;
  const [magnetPlacement, setMagnetPlacement] = React.useState<MagnetPlacement>({ xMm: 0, yMm: 0, angleDeg: 0 });
  const [magnet2Placement, setMagnet2Placement] = React.useState<MagnetPlacement>(PAIR_LAYOUT.second);
  const [steelPlacement, setSteelPlacement] = React.useState<SteelPlacement>({
    shape: 'bar', xMm: STEEL_SHAPES.bar.defaultX, yMm: STEEL_SHAPES.bar.defaultY, angleDeg: 0,
  });
  const [selectedFixtureObject, setSelectedFixtureObject] = React.useState<DraggableFixtureObject>('steel');
  const [staleView, setStaleView] = React.useState<Record<SolveView, boolean>>({ air: false, steel: false, pair: false });
  const [autoSolving, setAutoSolving] = React.useState(false);
  const autoSolveSeq = React.useRef(0);

  // Interactive 4-question check state (left panel Q1..Q4, center shows live evidence!)
  const [quizOpen, setQuizOpen] = React.useState(false);
  const [activeCheckIndex, setActiveCheckIndex] = React.useState(0);
  const [checkAnswers, setCheckAnswers] = React.useState<Record<string, number>>({});
  const quizPassed = CHECK_QUESTIONS.every((q) => checkAnswers[q.id] === q.correctIndex);

  const [busy, setBusy] = React.useState<'air-solve' | 'steel-solve' | 'pair-solve' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const storedPhaseRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const restoreLabRef = React.useRef<(openPair: boolean) => void>(() => undefined);

  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const solveClient = useLessonSolveClient();
  const webFlux = useLessonInputGrid().followFlux;
  const fixedObjects = React.useMemo<readonly DraggableFixtureObject[] | undefined>(
    () => (webFlux?.magnetsFixed ? ['magnet', 'magnet2'] : undefined),
    [webFlux],
  );
  const lessonComplete = isLessonComplete(LESSON_ID);

  // Cached & deduplicated solver call — makes view & shape switching 0ms instant!
  const fetchFollowFluxCached = React.useCallback(async (opts: FollowFluxOptions): Promise<FollowFluxFieldData> => {
    const key = solveCacheKey(opts);
    const cached = solveCacheRef.current.get(key);
    if (cached) return cached;
    const existing = inFlightCacheRef.current.get(key);
    if (existing) return existing;
    const promise = solveClient.fetchFollowFluxSolve(opts)
      .then((result) => {
        solveCacheRef.current.set(key, result);
        return result;
      })
      .finally(() => {
        inFlightCacheRef.current.delete(key);
      });
    inFlightCacheRef.current.set(key, promise);
    return promise;
  }, [solveClient]);

  // Quietly prefetch the open-air baseline on Step 1 on desktop so Step 2 opens
  // instantaneously; skip on web where precomputed R2 responses are already instant.
  React.useEffect(() => {
    if (airSolve || solveClient.inputGrid) return;
    let cancelled = false;
    void fetchFollowFluxCached({
      steelReturn: false,
      magnetCenterXMm: 0,
      magnetCenterYMm: 0,
      magnetAngleDeg: 0,
      meshDensity: 'normal',
    }).then((result) => {
      if (!cancelled) setAirSolve((cur) => cur ?? result);
    }).catch(() => {
      // Ignore silent warm-up failure; explicit solve will surface errors if backend is down.
    });
    return () => { cancelled = true; };
  }, [airSolve, fetchFollowFluxCached, solveClient]);

  const sourceCorrect = sourceAnswer === 'loops';
  const coilFraction = COIL_CURRENT_STOPS[coilStop];
  const steelInsightCorrect = steelInsightAnswer === 'lower-reluctance';
  const bothSolved = Boolean(airSolve && steelSolve);
  const pairExperimentComplete = Boolean(pairAttractSolve && pairRepelSolve);

  const labOpenable = lessonComplete || sourceDone;
  const pairOpenable = lessonComplete || pairReached || (bothSolved && steelInsightCorrect);
  const checkOpenable = lessonComplete || reviewReached || pairExperimentComplete;

  React.useEffect(() => {
    if (steelSolve) setSteelReached(true);
    if (bothSolved && steelInsightCorrect && pairPhaseOpen) setPairReached(true);
    if (pairExperimentComplete) setReviewReached(true);
  }, [bothSolved, pairExperimentComplete, pairPhaseOpen, setPairReached, setReviewReached, setSteelReached, steelInsightCorrect, steelSolve]);

  React.useEffect(() => {
    if ((reviewReached || pairExperimentComplete) && quizPassed) {
      setLessonComplete(LESSON_ID, true);
    }
  }, [pairExperimentComplete, quizPassed, reviewReached, setLessonComplete]);

  const steelPlacementValid = steelPlacementIsValid(steelPlacement, magnetPlacement);
  const magnetPlacementValid = magnetPlacementIsValid(magnetPlacement);
  const magnet2PlacementValid = magnet2PlacementIsValid(magnet2Placement, magnetPlacement);
  const pairFacing = pairPoleFacing(magnetPlacement, magnet2Placement);
  const pairArrangement = pairFacing?.arrangement ?? null;
  const shownAirSolve = React.useMemo(() => scaleFollowFluxData(airSolve, magnetScale), [airSolve, magnetScale]);
  const shownSteelSolve = React.useMemo(() => scaleFollowFluxData(steelSolve, magnetScale), [steelSolve, magnetScale]);
  const shownPairAttractSolve = React.useMemo(() => scaleFollowFluxData(pairAttractSolve, magnetScale), [pairAttractSolve, magnetScale]);
  const shownPairRepelSolve = React.useMemo(() => scaleFollowFluxData(pairRepelSolve, magnetScale), [pairRepelSolve, magnetScale]);

  const activePairSolve = pairArrangement === 'attract'
    ? shownPairAttractSolve
    : pairArrangement === 'repel' ? shownPairRepelSolve : null;
  const anyPairSolve = activePairSolve ?? shownPairRepelSolve ?? shownPairAttractSolve;

  const activeData = solveView === 'pair'
    ? activePairSolve
    : solveView === 'steel' ? shownSteelSolve : shownAirSolve;

  // Build spatial index once per solved mesh for 60fps hover probing
  const fieldMesh = React.useMemo<FieldMesh | null>(() => (
    activeData?.az_nodal ? { nodes: activeData.nodes_mm, triangles: activeData.triangles, az: activeData.az_nodal } : null
  ), [activeData]);
  const spatialIndex = React.useMemo(() => (fieldMesh ? createFieldSpatialIndex(fieldMesh) : null), [fieldMesh]);

  React.useEffect(() => {
    setTracedLines([]);
    setProbeReading(null);
  }, [activeData]);

  const gateReading = React.useMemo(() => (
    fieldTool === 'gate' && fieldMesh ? gateFlux(fieldMesh, fieldGate[0], fieldGate[1], assumedDepthMm) : null
  ), [assumedDepthMm, fieldGate, fieldMesh, fieldTool]);

  const addTracedLine = React.useCallback((line: Omit<TracedLine, 'id'>) => {
    traceIdRef.current += 1;
    setTracedLines((current) => [...current.slice(-7), { ...line, id: traceIdRef.current }]);
  }, []);

  const airMetrics = shownAirSolve?.metrics ? scaleFluxMetricsForDepth(shownAirSolve.metrics, assumedDepthMm) : null;
  const steelMetrics = shownSteelSolve?.metrics ? scaleFluxMetricsForDepth(shownSteelSolve.metrics, assumedDepthMm) : null;
  const pairAttractMetrics = shownPairAttractSolve?.metrics ? scaleFluxMetricsForDepth(shownPairAttractSolve.metrics, assumedDepthMm) : null;
  const pairRepelMetrics = shownPairRepelSolve?.metrics ? scaleFluxMetricsForDepth(shownPairRepelSolve.metrics, assumedDepthMm) : null;
  const activeMetrics = activeData?.metrics ? scaleFluxMetricsForDepth(activeData.metrics, assumedDepthMm) : null;

  const setLessonPhase = React.useCallback((next: LessonOnePhase) => {
    setPairPhaseOpen(next === 'pair');
    const sharedStage: LearningLessonStage = next === 'design' ? 'design' : 'solve';
    setInternalStage(sharedStage);
    onStageChange?.(sharedStage);
  }, [onStageChange]);

  const activeStepId: LessonOneStepId = quizOpen
    ? 'check'
    : lessonPhase === 'design'
      ? 'source'
      : lessonPhase === 'pair' ? 'pair' : 'steel';

  const runAction = async (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The local solver could not complete this step.');
    } finally {
      setBusy(null);
    }
  };

  const solveAir = React.useCallback(() => runAction('air-solve', async () => {
    const result = await fetchFollowFluxCached({
      steelReturn: false,
      magnetCenterXMm: magnetPlacement.xMm,
      magnetCenterYMm: magnetPlacement.yMm,
      magnetAngleDeg: magnetPlacement.angleDeg,
      meshDensity: 'normal',
    });
    setAirSolve(result);
    setStaleView((prev) => ({ ...prev, air: false }));
  }), [fetchFollowFluxCached, magnetPlacement]);

  const solveSteel = React.useCallback(() => runAction('steel-solve', async () => {
    const result = await fetchFollowFluxCached({
      steelReturn: true,
      steelShape: steelPlacement.shape,
      steelCenterXMm: steelPlacement.xMm,
      steelCenterYMm: steelPlacement.yMm,
      magnetCenterXMm: magnetPlacement.xMm,
      magnetCenterYMm: magnetPlacement.yMm,
      magnetAngleDeg: magnetPlacement.angleDeg,
      steelAngleDeg: steelPlacement.angleDeg,
      meshDensity: 'normal',
    });
    setSteelSolve(result);
    setSolveView('steel');
    setSplitCompare(false);
    setStaleView((prev) => ({ ...prev, steel: false }));
  }), [fetchFollowFluxCached, magnetPlacement, steelPlacement]);

  const solvePair = React.useCallback(() => runAction('pair-solve', async () => {
    if (!pairArrangement) throw new Error('Align both magnets facing each other before solving.');
    const result = await fetchFollowFluxCached({
      steelReturn: false,
      magnetCenterXMm: magnetPlacement.xMm,
      magnetCenterYMm: magnetPlacement.yMm,
      magnetAngleDeg: magnetPlacement.angleDeg,
      magnet2Enabled: true,
      magnet2CenterXMm: magnet2Placement.xMm,
      magnet2CenterYMm: magnet2Placement.yMm,
      magnet2AngleDeg: magnet2Placement.angleDeg,
      meshDensity: 'normal',
    });
    if (pairArrangement === 'attract') setPairAttractSolve(result);
    else setPairRepelSolve(result);
    setSolveView('pair');
    setSplitCompare(false);
    setStaleView((prev) => ({ ...prev, pair: false }));
  }), [fetchFollowFluxCached, magnet2Placement, magnetPlacement, pairArrangement]);

  restoreLabRef.current = (openPair: boolean) => {
    setLessonPhase('solve');
    setSplitCompare(false);
    void (async () => {
      if (!airSolve) await solveAir();
      if (!steelSolve && (openPair || steelReached)) await solveSteel();
      else if (!openPair) {
        setSolveView('steel');
        setSelectedFixtureObject('steel');
      }
      if (openPair) {
        setSolveView('pair');
        setLessonPhase('pair');
      }
    })();
  };

  useLessonResume(LESSON_ID, lessonPhase, labOpenable ? () => {
    restoreLabRef.current(storedPhaseRef.current === 'pair' && pairOpenable);
  } : null);

  // Stash & restore magnet 1 when moving between Steel and Pair phases
  const solvePhaseMagnetRef = React.useRef<MagnetPlacement | null>(null);
  const pairPhaseMagnetRef = React.useRef<MagnetPlacement | null>(null);
  const magnetPlacementRef = React.useRef(magnetPlacement);
  magnetPlacementRef.current = magnetPlacement;
  const airSolveRef = React.useRef(airSolve);
  airSolveRef.current = airSolve;
  const steelSolveRef = React.useRef(steelSolve);
  steelSolveRef.current = steelSolve;
  const pairSolveRef = React.useRef(anyPairSolve);
  pairSolveRef.current = anyPairSolve;

  React.useEffect(() => {
    setSplitCompare(false);
    if (lessonPhase === 'pair') {
      setSolveView('pair');
      solvePhaseMagnetRef.current = magnetPlacementRef.current;
      const restored = pairPhaseMagnetRef.current ?? PAIR_LAYOUT.first;
      pairPhaseMagnetRef.current = restored;
      if (samePlacement(magnetPlacementRef.current, restored)) return;
      setMagnetPlacement(restored);
      setStaleView((prev) => ({
        ...prev,
        air: !solvedWithMagnetAt(airSolveRef.current, restored),
        steel: !solvedWithMagnetAt(steelSolveRef.current, restored),
        pair: !solvedWithMagnetAt(pairSolveRef.current, restored),
      }));
      return;
    }
    setSolveView((current) => (current === 'pair' ? 'steel' : current));
    const prev = solvePhaseMagnetRef.current;
    if (!prev) return;
    solvePhaseMagnetRef.current = null;
    pairPhaseMagnetRef.current = magnetPlacementRef.current;
    if (samePlacement(magnetPlacementRef.current, prev)) return;
    setMagnetPlacement(prev);
    setStaleView((p) => ({
      ...p,
      air: !solvedWithMagnetAt(airSolveRef.current, prev),
      steel: !solvedWithMagnetAt(steelSolveRef.current, prev),
    }));
  }, [lessonPhase]);

  // Live debounced re-solve when user drags/shapes steel on a solved view
  const geometryKey = [
    magnetPlacement.xMm, magnetPlacement.yMm, magnetPlacement.angleDeg,
    steelPlacement.shape, steelPlacement.xMm, steelPlacement.yMm, steelPlacement.angleDeg,
    magnet2Placement.xMm, magnet2Placement.yMm, magnet2Placement.angleDeg,
  ].join('|');
  const solveViewRef = React.useRef(solveView);
  solveViewRef.current = solveView;

  React.useEffect(() => {
    if (lessonStage !== 'solve' || quizOpen) return undefined;
    const view = solveViewRef.current;
    if (view === 'air' && (!airSolve || !magnetPlacementValid)) return undefined;
    if (view === 'steel' && (!steelSolve || !steelPlacementValid || !magnetPlacementValid)) return undefined;
    if (view === 'pair' && (!pairExperimentComplete || !activePairSolve || !pairArrangement || !magnetPlacementValid || !magnet2PlacementValid)) return undefined;
    if (!staleView[view]) return undefined;

    const seq = ++autoSolveSeq.current;
    const timer = window.setTimeout(() => {
      setAutoSolving(true);
      setError(null);
      const magnetOptions = {
        magnetCenterXMm: magnetPlacement.xMm,
        magnetCenterYMm: magnetPlacement.yMm,
        magnetAngleDeg: magnetPlacement.angleDeg,
      };
      const request = view === 'steel'
        ? fetchFollowFluxCached({
          steelReturn: true,
          steelShape: steelPlacement.shape,
          steelCenterXMm: steelPlacement.xMm,
          steelCenterYMm: steelPlacement.yMm,
          ...magnetOptions,
          steelAngleDeg: steelPlacement.angleDeg,
          meshDensity: 'normal',
        })
        : view === 'pair'
          ? fetchFollowFluxCached({
            steelReturn: false,
            ...magnetOptions,
            magnet2Enabled: true,
            magnet2CenterXMm: magnet2Placement.xMm,
            magnet2CenterYMm: magnet2Placement.yMm,
            magnet2AngleDeg: magnet2Placement.angleDeg,
            meshDensity: 'normal',
          })
          : fetchFollowFluxCached({
            steelReturn: false,
            ...magnetOptions,
            meshDensity: 'normal',
          });
      void request
        .then((result) => {
          if (seq !== autoSolveSeq.current) return;
          if (view === 'steel') setSteelSolve(result);
          else if (view === 'pair') {
            if (pairArrangement === 'attract') setPairAttractSolve(result);
            else if (pairArrangement === 'repel') setPairRepelSolve(result);
          } else setAirSolve(result);
          setStaleView((prev) => ({ ...prev, [view]: false }));
        })
        .catch((caught: unknown) => {
          if (seq !== autoSolveSeq.current) return;
          setError(caught instanceof Error ? caught.message : 'Could not re-solve the moved geometry.');
        })
        .finally(() => {
          if (seq === autoSolveSeq.current) setAutoSolving(false);
        });
    }, AUTO_SOLVE_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [
    geometryKey, staleView, lessonStage, quizOpen, airSolve, steelSolve, activePairSolve,
    pairExperimentComplete, pairArrangement, magnetPlacementValid, steelPlacementValid,
    magnet2PlacementValid, magnetPlacement, steelPlacement, magnet2Placement, fetchFollowFluxCached,
  ]);

  // Step navigation & header stepper sync
  const selectStep = React.useCallback((stepId: string) => {
    const next = stepId as LessonOneStepId;
    if (next === 'source') {
      setQuizOpen(false);
      setSolveView('air');
      setLessonPhase('design');
    } else if (next === 'steel' && labOpenable) {
      setQuizOpen(false);
      setSplitCompare(false);
      if (airSolve) {
        setSolveView('steel');
        setLessonPhase('solve');
      } else restoreLabRef.current(false);
    } else if (next === 'pair' && pairOpenable) {
      setQuizOpen(false);
      setSplitCompare(false);
      if (bothSolved) {
        setSolveView('pair');
        setLessonPhase('pair');
      } else restoreLabRef.current(true);
    } else if (next === 'check' && checkOpenable) {
      setSplitCompare(false);
      setLessonPhase('pair');
      setQuizOpen(true);
      // Ensure evidence frames exist when jumping straight to Check on a completed lesson
      if (!airSolve) void solveAir();
      if (!steelSolve) void solveSteel();
      if (!pairAttractSolve) {
        void fetchFollowFluxCached({
          steelReturn: false, magnetCenterXMm: -20, magnetCenterYMm: 0, magnetAngleDeg: 0,
          magnet2Enabled: true, magnet2CenterXMm: 20, magnet2CenterYMm: 0, magnet2AngleDeg: 0, meshDensity: 'normal',
        }).then(setPairAttractSolve).catch(() => undefined);
      }
      if (!pairRepelSolve) {
        void fetchFollowFluxCached({
          steelReturn: false, magnetCenterXMm: -20, magnetCenterYMm: 0, magnetAngleDeg: 0,
          magnet2Enabled: true, magnet2CenterXMm: 20, magnet2CenterYMm: 0, magnet2AngleDeg: -180, meshDensity: 'normal',
        }).then(setPairRepelSolve).catch(() => undefined);
      }
    }
  }, [airSolve, bothSolved, checkOpenable, fetchFollowFluxCached, labOpenable, pairAttractSolve, pairOpenable, pairRepelSolve, setLessonPhase, solveAir, solveSteel, steelSolve]);

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => [
    { id: 'source', label: 'Source', complete: sourceDone || lessonComplete, available: true },
    { id: 'steel', label: 'Add steel', complete: (Boolean(steelSolve) && steelInsightCorrect) || lessonComplete, available: labOpenable },
    { id: 'pair', label: 'Two magnets', complete: pairExperimentComplete || reviewReached || lessonComplete, available: pairOpenable },
    { id: 'check', label: 'Check', complete: quizPassed || lessonComplete, available: checkOpenable },
  ], [checkOpenable, labOpenable, lessonComplete, pairExperimentComplete, pairOpenable, quizPassed, reviewReached, sourceDone, steelInsightCorrect, steelSolve]);

  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    lessonNumber: 1,
    lessonCount: 22,
    title: 'Follow the Flux',
    currentStepId: activeStepId,
    steps: progressSteps,
    onStepSelect: selectStep,
  }), [activeStepId, progressSteps, selectStep]);

  React.useEffect(() => {
    onHeaderProgressChange?.(headerProgress);
  }, [headerProgress, onHeaderProgressChange]);

  // Fixture manipulation handlers
  const updateSteelPlacement = (next: SteelPlacement) => {
    autoSolveSeq.current += 1;
    setAutoSolving(false);
    setSteelPlacement(next);
    setStaleView((prev) => ({ ...prev, steel: true }));
    setSolveView('steel');
    setSplitCompare(false);
  };

  const updateMagnetPlacement = (next: MagnetPlacement) => {
    autoSolveSeq.current += 1;
    setAutoSolving(false);
    setMagnetPlacement(next);
    setStaleView({ air: true, steel: true, pair: true });
  };

  const updateMagnet2Placement = (next: MagnetPlacement) => {
    autoSolveSeq.current += 1;
    setAutoSolving(false);
    setMagnet2Placement(next);
    setStaleView((prev) => ({ ...prev, pair: true }));
  };

  const dropFixtureObject = (object: DraggableFixtureObject, rawCenter: { xMm: number; yMm: number }) => {
    setSelectedFixtureObject(object);
    if (fixedObjects?.includes(object)) return;
    const nextCenter = { xMm: Math.round(rawCenter.xMm), yMm: Math.round(rawCenter.yMm) };
    if (object === 'magnet') {
      const ext = rotatedRectExtents(18, 6, magnetPlacement.angleDeg);
      updateMagnetPlacement({
        ...magnetPlacement,
        xMm: Math.max(-(48 - ext.x), Math.min(48 - ext.x, nextCenter.xMm)),
        yMm: Math.max(-(32 - ext.y), Math.min(32 - ext.y, nextCenter.yMm)),
      });
      return;
    }
    if (object === 'magnet2') {
      const ext = rotatedRectExtents(18, 6, magnet2Placement.angleDeg);
      updateMagnet2Placement({
        ...magnet2Placement,
        xMm: Math.max(-(48 - ext.x), Math.min(48 - ext.x, nextCenter.xMm)),
        yMm: Math.max(-(32 - ext.y), Math.min(32 - ext.y, nextCenter.yMm)),
      });
      return;
    }
    const dims = STEEL_SHAPES[steelPlacement.shape];
    const ext = steelPlacement.shape === 'puck'
      ? { x: 8, y: 8 }
      : rotatedRectExtents(dims.widthMm / 2, dims.heightMm / 2, steelPlacement.angleDeg);
    if (webFlux) {
      updateSteelPlacement({
        ...steelPlacement,
        xMm: snapSteelCoordinate(rawCenter.xMm, 48 - ext.x, webFlux.steelStepMm),
        yMm: snapSteelCoordinate(rawCenter.yMm, 32 - ext.y, webFlux.steelStepMm),
      });
      return;
    }
    updateSteelPlacement({
      ...steelPlacement,
      xMm: Math.max(-(48 - ext.x), Math.min(48 - ext.x, nextCenter.xMm)),
      yMm: Math.max(-(32 - ext.y), Math.min(32 - ext.y, nextCenter.yMm)),
    });
  };

  const rotateFixtureObject = (object: DraggableFixtureObject, angleDeg: number) => {
    setSelectedFixtureObject(object);
    if (fixedObjects?.includes(object)) return;
    const normalized = webFlux && object === 'steel'
      ? snapSteelAngle(angleDeg, webFlux.angleStepDeg)
      : normalizeAngleDeg(angleDeg);
    if (object === 'magnet') {
      const ext = rotatedRectExtents(18, 6, normalized);
      updateMagnetPlacement({
        ...magnetPlacement,
        xMm: Math.max(-(48 - ext.x), Math.min(48 - ext.x, magnetPlacement.xMm)),
        yMm: Math.max(-(32 - ext.y), Math.min(32 - ext.y, magnetPlacement.yMm)),
        angleDeg: normalized,
      });
    } else if (object === 'magnet2') {
      const ext = rotatedRectExtents(18, 6, normalized);
      updateMagnet2Placement({
        ...magnet2Placement,
        xMm: Math.max(-(48 - ext.x), Math.min(48 - ext.x, magnet2Placement.xMm)),
        yMm: Math.max(-(32 - ext.y), Math.min(32 - ext.y, magnet2Placement.yMm)),
        angleDeg: normalized,
      });
    } else {
      const dims = STEEL_SHAPES[steelPlacement.shape];
      const ext = steelPlacement.shape === 'puck'
        ? { x: 8, y: 8 }
        : rotatedRectExtents(dims.widthMm / 2, dims.heightMm / 2, normalized);
      const limitX = 48 - ext.x;
      const limitY = 32 - ext.y;
      updateSteelPlacement({
        ...steelPlacement,
        xMm: webFlux && Math.abs(steelPlacement.xMm) > limitX
          ? snapSteelCoordinate(steelPlacement.xMm, limitX, webFlux.steelStepMm)
          : Math.max(-limitX, Math.min(limitX, steelPlacement.xMm)),
        yMm: webFlux && Math.abs(steelPlacement.yMm) > limitY
          ? snapSteelCoordinate(steelPlacement.yMm, limitY, webFlux.steelStepMm)
          : Math.max(-limitY, Math.min(limitY, steelPlacement.yMm)),
        angleDeg: normalized,
      });
    }
  };

  const dropMeshedRegion = (dragKey: string, deltaXMm: number, deltaYMm: number) => {
    if (dragKey !== 'magnet' && dragKey !== 'magnet2' && dragKey !== 'steel') return;
    setSelectedFixtureObject(dragKey);
    if (Math.hypot(deltaXMm, deltaYMm) < 0.25) return;
    if (solveView === 'pair' && pairAttractSolve) return;
    if (dragKey === 'magnet') {
      dropFixtureObject('magnet', { xMm: magnetPlacement.xMm + deltaXMm, yMm: magnetPlacement.yMm + deltaYMm });
    } else if (dragKey === 'magnet2') {
      dropFixtureObject('magnet2', { xMm: magnet2Placement.xMm + deltaXMm, yMm: magnet2Placement.yMm + deltaYMm });
    } else {
      dropFixtureObject('steel', { xMm: steelPlacement.xMm + deltaXMm, yMm: steelPlacement.yMm + deltaYMm });
    }
  };

  const selectSteelShape = (shape: SteelShape) => {
    setSelectedFixtureObject('steel');
    const meta = STEEL_SHAPES[shape];
    updateSteelPlacement({
      shape,
      xMm: meta.defaultX,
      yMm: meta.defaultY,
      angleDeg: shape === 'puck' ? 0 : steelPlacement.angleDeg,
    });
  };

  const flipMagnet2 = () => {
    autoSolveSeq.current += 1;
    setAutoSolving(false);
    const angleDeg = normalizeAngleDeg(magnet2Placement.angleDeg + 180);
    setMagnet2Placement({ ...magnet2Placement, angleDeg });
    setStaleView((prev) => ({ ...prev, pair: true }));
  };

  // Switch between solved N→S and N↔N in pair step cleanly
  const showPairMode = (mode: 'attract' | 'repel' | 'split') => {
    if (mode === 'split') {
      setSplitCompare(true);
      setShowPhysicalDepth(false);
      return;
    }
    setSplitCompare(false);
    const wantAngle = mode === 'attract' ? 0 : -180;
    if (magnet2Placement.angleDeg !== wantAngle) {
      setMagnet2Placement({ ...magnet2Placement, angleDeg: wantAngle });
    }
    setSolveView('pair');
  };

  // Keyboard shortcuts (1/2/3 for active options)
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const idx = event.key === '1' ? 0 : event.key === '2' ? 1 : event.key === '3' ? 2 : -1;
      if (idx < 0) return;

      if (activeStepId === 'source' && !sourceDone) {
        const opt = SOURCE_OPTIONS[idx];
        if (opt) setSourceAnswer(opt.id);
      } else if (activeStepId === 'steel' && !steelSolve) {
        const opt = STEEL_PREDICTIONS[idx];
        if (opt) setSteelPrediction(opt.id);
      } else if (activeStepId === 'steel' && steelSolve && !steelInsightCorrect) {
        const opt = STEEL_INSIGHT_OPTIONS[idx];
        if (opt) setSteelInsightAnswer(opt.id);
      } else if (activeStepId === 'pair' && !pairAttractSolve) {
        const opt = ATTRACT_PREDICTIONS[idx];
        if (opt) setAttractPrediction(opt.id);
      } else if (activeStepId === 'pair' && pairAttractSolve && !pairRepelSolve && pairArrangement === 'repel') {
        const opt = REPEL_PREDICTIONS[idx];
        if (opt) setRepelPrediction(opt.id);
      } else if (activeStepId === 'check') {
        const q = CHECK_QUESTIONS[activeCheckIndex];
        if (q && idx < q.options.length) {
          setCheckAnswers((prev) => ({ ...prev, [q.id]: idx }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeCheckIndex, activeStepId, pairArrangement, pairAttractSolve, pairRepelSolve,
    setAttractPrediction, setRepelPrediction, setSourceAnswer, setSteelInsightAnswer,
    setSteelPrediction, sourceDone, steelInsightCorrect, steelSolve,
  ]);

  // Shared 2D MeshViewer factory so single & split views render identically
  const buildMeshViewer = (data: FollowFluxFieldData, interactive: boolean) => {
    const northGateStart = pointFromLocalFrame(18, -6, data.magnet_center_x_mm, data.magnet_center_y_mm, data.magnet_angle_deg);
    const northGateEnd = pointFromLocalFrame(18, 6, data.magnet_center_x_mm, data.magnet_center_y_mm, data.magnet_angle_deg);
    const northGateLabel = pointFromLocalFrame(
      data.magnet2_enabled ? 18 : 31,
      data.magnet2_enabled ? 15 : 0,
      data.magnet_center_x_mm,
      data.magnet_center_y_mm,
      data.magnet_angle_deg,
    );
    return (
      <MeshViewer
        overlaysHidden={feaOnly}
        meshData={data}
        embedded
        compactEmbedded
        toolbarMode="zoom-only"
        zoomControlsSlot={interactive ? zoomSlot : null}
        fixedView={!interactive}
        showMeshEdges={meshEdgesVisible}
        showFieldIntensity={showFluxDensity}
        smoothFieldIntensity
        fieldLinesVisible={showFieldLines}
        animateFieldArrows={showFieldLines}
        viewportPanEnabled={false}
        draggableRegionGroups={interactive ? {
          ...(fixedObjects?.includes('magnet') ? {} : { magnet_n: 'magnet', magnet_s: 'magnet' }),
          ...(data.steel_return ? { steel_return: 'steel' } : {}),
          ...(data.magnet2_enabled && !fixedObjects?.includes('magnet2') ? { magnet2_n: 'magnet2', magnet2_s: 'magnet2' } : {}),
        } : undefined}
        onDraggableRegionDrop={interactive ? dropMeshedRegion : undefined}
        pointLabels={[
          ...poleLabelsFor(data.magnet_center_x_mm, data.magnet_center_y_mm, data.magnet_angle_deg, 'magnet'),
          ...(data.magnet2_enabled
            ? poleLabelsFor(
              data.magnet2_center_x_mm ?? PAIR_LAYOUT.second.xMm,
              data.magnet2_center_y_mm ?? PAIR_LAYOUT.second.yMm,
              data.magnet2_angle_deg ?? PAIR_LAYOUT.second.angleDeg,
              'magnet2',
            )
            : []),
        ]}
        modelOverlay={interactive && fieldMesh && data === activeData && (fieldTool !== 'none' || tracedLines.length > 0) ? (
          <FieldTools
            tool={fieldTool}
            mesh={fieldMesh}
            spatialIndex={spatialIndex}
            bounds={{ xMin: -48, xMax: 48, yMin: -32, yMax: 32 }}
            lines={tracedLines}
            onTrace={addTracedLine}
            gate={fieldGate}
            onGateChange={setFieldGate}
            onProbeChange={setProbeReading}
          />
        ) : undefined}
        measurementGates={data.metrics?.north_face_flux_wb !== undefined ? [{
          x1Mm: northGateStart.x,
          y1Mm: northGateStart.y,
          x2Mm: northGateEnd.x,
          y2Mm: northGateEnd.y,
          labelXmm: northGateLabel.x,
          labelYmm: northGateLabel.y,
          label: 'Flux surface',
          detail: `${assumedDepthMm} mm`,
          dragKey: 'magnet',
        }] : []}
      />
    );
  };

  // Bottom dock (motor-app style: 2D / FEA only / 3D depth + Show layers + Interactive Field Tools + Zoom)
  const renderDock = (unsolved: boolean, isSplitOverride?: boolean) => {
    const isSplit = isSplitOverride ?? splitCompare;
    return (
      <LessonDock
        tabs={[
          { id: '2d', label: '2D' },
          { id: 'depth', label: '3D depth', disabled: unsolved, title: unsolved ? 'Solve the field first' : 'Extrude the 2D slice into stack depth' },
        ]}
        tab={!unsolved && showPhysicalDepth ? 'depth' : '2d'}
        onTab={(tab) => {
          setShowPhysicalDepth(tab === 'depth');
          if (tab === 'depth') setSplitCompare(false);
        }}
        feaOnly={{ on: feaOnly, onChange: setFeaOnly, twoDId: '2d', disabled: unsolved }}
        end={unsolved ? 'Solve to unlock' : isSplit ? 'Drag divider' : <span ref={setZoomSlot} />}
      >
        <LessonDockGroup label="Show">
          <LessonDockToggle pressed={showFieldLines} onChange={setShowFieldLines} disabled={unsolved || showPhysicalDepth}>
            Field lines
          </LessonDockToggle>
          <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={unsolved || showPhysicalDepth}>
            Flux density |B|
          </LessonDockToggle>
          <LessonDockToggle pressed={meshEdgesVisible} onChange={setMeshEdgesVisible} disabled={unsolved || showPhysicalDepth}>
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
        <LessonDockGroup label="Tool">
          <LessonSegmented
            label="Field inspection tool"
            value={unsolved || isSplit ? 'none' : fieldTool}
            onChange={(tool) => {
              setFieldTool(tool);
              if (tool === 'trace' || tool === 'probe') setShowPhysicalDepth(false);
            }}
            options={[
              { id: 'probe' as FieldTool, label: 'Probe', disabled: unsolved || isSplit || showPhysicalDepth },
              { id: 'trace' as FieldTool, label: 'Trace', disabled: unsolved || isSplit || showPhysicalDepth },
              { id: 'gate' as FieldTool, label: 'Gate', disabled: unsolved || isSplit },
            ]}
          />
          {tracedLines.length > 0 && !unsolved && !showPhysicalDepth ? (
            <button type="button" className="ff-dock-clear" onClick={() => setTracedLines([])}>
              Clear ({tracedLines.length})
            </button>
          ) : null}
        </LessonDockGroup>
      </LessonDock>
    );
  };

  // Live Probe / Gate / Trace readout card in the right panel
  const renderLiveToolReadout = () => {
    if (activeStepId === 'source') return null;
    if (fieldTool === 'gate' && gateReading) {
      return (
        <section className="ff-readout-card is-gate" aria-label="Flux gate measurement">
          <div className="ff-readout-card-head">
            <span className="ff-dot is-emerald" />
            <h3>Flux gate · Φ = B × A</h3>
            <button
              type="button"
              className="ff-mini-link"
              onClick={() => setShowPhysicalDepth((v) => !v)}
            >
              {showPhysicalDepth ? '2D view' : '3D window →'}
            </button>
          </div>
          <div className="ff-metric-trio">
            <div><span>Total Φ</span><strong className="is-emerald">{formatMicroWebers(Math.abs(gateReading.fluxWb))}</strong></div>
            <div><span>Area</span><strong>{gateReading.areaMm2.toFixed(0)} mm²</strong></div>
            <div><span>Mean |B|</span><strong>{formatSmartB(Math.abs(gateReading.meanNormalBT))}</strong></div>
          </div>
          <p className="ff-micro-note">
            Drag the emerald window on canvas ({gateReading.lengthMm.toFixed(0)} × {assumedDepthMm} mm).
          </p>
        </section>
      );
    }
    if (fieldTool === 'trace' && tracedLines.length > 0) {
      const last = tracedLines[tracedLines.length - 1];
      return (
        <section className="ff-readout-card" aria-label="Traced field line reading">
          <div className="ff-readout-card-head">
            <span className="ff-dot is-amber" />
            <h3>Traced loop #{tracedLines.length}</h3>
            <button type="button" className="ff-mini-link" onClick={() => setTracedLines([])}>Clear</button>
          </div>
          <div className="ff-metric-pair">
            <div><span>|B| at click</span><strong className="is-amber">{formatSmartB(last.bAtSeedT)}</strong></div>
            <div><span>Seed (x, y)</span><strong>{last.seed[0].toFixed(0)}, {last.seed[1].toFixed(0)} mm</strong></div>
          </div>
        </section>
      );
    }
    if (probeReading) {
      return (
        <section className="ff-readout-card" aria-label="Live field probe reading">
          <div className="ff-readout-card-head">
            <span className="ff-dot is-amber" />
            <h3>Live cursor probe</h3>
            <span className="ff-mono-dim">({probeReading.xMm.toFixed(0)}, {probeReading.yMm.toFixed(0)}) mm</span>
          </div>
          <div className="ff-metric-pair">
            <div><span>Flux density |B|</span><strong className="is-amber">{formatSmartB(probeReading.magnitudeT)}</strong></div>
            <div><span>Direction</span><strong>{Math.round(probeReading.angleDeg)}°</strong></div>
          </div>
        </section>
      );
    }
    return null;
  };

  // Collapsible Reference at the foot of the right panel
  const referenceDrawer = (
    <details className="ff-ref-drawer">
      <summary>Reference · M350-50A &amp; Terms</summary>
      <div className="ff-ref-body">
        <p className="ff-micro-note">
          Magnet: 36 × 12 mm N42 (B<sub>r</sub> = 1.315 T). Steel: M350-50A electrical lamination steel (nonlinear B–H curve).
        </p>
        <a className="ff-units-refresher" href="/tutorials/units">
          <span>New to tesla, weber, or A·turns?</span>
          <em>0.5 What is a Tesla? →</em>
        </a>
        <LessonTerms terms={LESSON_TERMS} heading="Key terms" />
      </div>
    </details>
  );

  // =========================================================================
  // STEP 1: SOURCE (Magnet ↔ Wire Coil)
  // =========================================================================
  if (lessonPhase === 'design') {
    const matched = coilView === 'coil' && coilFraction === 1;
    const ampereTurns = Math.round(MAGNET_EQUIVALENT_AMPERE_TURNS * coilFraction);
    const shownLines = coilView === 'magnet' ? fieldLinesShown(1) : fieldLinesShown(coilFraction);
    const maxLines = fieldLinesShown(1);
    const coilDriveAPerM = fieldStrengthAPerM(ampereTurns, MAGNET_COIL_LENGTH_M);
    const coilFluxDensityT = coilView === 'magnet' ? MU_0 * fieldStrengthAPerM(MAGNET_EQUIVALENT_AMPERE_TURNS, MAGNET_COIL_LENGTH_M) : MU_0 * coilDriveAPerM;

    const goalCard = (
      <LessonGoal step={1} total={4} title={STEP_META.source.title} detail={STEP_META.source.detail} />
    );

    const sourceSections: readonly LessonAccordionItem[] = [
      {
        id: 'predict',
        label: 'What creates a magnet’s field?',
        status: sourceCorrect ? 'done' : 'active',
        summary: sourceCorrect ? 'Aligned atomic current loops' : undefined,
        content: (
          <>
            <LessonQuestion kicker="Predict">Where does a magnet’s field come from?</LessonQuestion>
            <LessonChoices
              label="Source of a magnet's field"
              options={SOURCE_OPTIONS}
              value={sourceAnswer}
              onChange={setSourceAnswer}
              correctId="loops"
            />
            {sourceAnswer && !sourceCorrect ? (
              <p className="ff-nudge">{SOURCE_FEEDBACK[sourceAnswer]}</p>
            ) : null}
          </>
        ),
      },
      {
        id: 'coil',
        label: 'Match with a copper coil',
        status: matched || sourceDone ? 'done' : sourceCorrect ? 'active' : 'locked',
        summary: matched || sourceDone ? '36,000 A·t · exact match' : undefined,
        content: coilView === 'magnet' && !sourceDone ? (
          <>
            <p className="lesson-lab-note">{SOURCE_FEEDBACK.loops}</p>
            <button
              type="button"
              className="learning-primary-button"
              onClick={() => { setCoilView('coil'); setCoilStop(0); }}
            >
              Swap magnet for a coil →
            </button>
          </>
        ) : (
          <section className="ff-control-card" aria-label="Magnet versus coil comparison">
            <div className="ff-control-head">
              <span>Compare source</span>
              <strong>{coilView === 'magnet' ? 'N42 Bar Magnet' : 'Copper Solenoid'}</strong>
            </div>
            <LessonSegmented
              stretch
              label="Magnet or coil"
              value={coilView}
              onChange={setCoilView}
              options={[
                { id: 'magnet' as MagnetCoilView, label: 'Bar Magnet' },
                { id: 'coil' as MagnetCoilView, label: 'Wire Coil' },
              ]}
            />
            {coilView === 'coil' ? (
              <div className="ff-coil-drive">
                <div className="ff-coil-stops" role="group" aria-label="Coil current percentage">
                  {COIL_CURRENT_STOPS.map((frac, idx) => (
                    <button
                      key={frac}
                      type="button"
                      className={coilStop === idx ? 'is-active' : ''}
                      aria-pressed={coilStop === idx}
                      onClick={() => {
                        setCoilStop(idx);
                        if (frac === 1) setSourceDone(true);
                      }}
                    >
                      {Math.round(frac * 100)}%
                    </button>
                  ))}
                </div>
                <input
                  id="follow-flux-coil-current"
                  className="ff-range"
                  type="range"
                  min={0}
                  max={COIL_CURRENT_STOPS.length - 1}
                  step={1}
                  value={coilStop}
                  aria-label="Coil current level"
                  aria-valuetext={`${ampereTurns.toLocaleString()} ampere-turns`}
                  onChange={(event) => {
                    const stop = Number(event.currentTarget.value);
                    setCoilStop(stop);
                    if (COIL_CURRENT_STOPS[stop] === 1) setSourceDone(true);
                  }}
                />
                <div className="ff-coil-meta">
                  <span>{ampereTurns.toLocaleString()} A·turns</span>
                  <span>{shownLines}/{maxLines} loops</span>
                </div>
              </div>
            ) : null}
          </section>
        ),
      },
      {
        id: 'result',
        label: 'Magnet ≡ 36,000 A·t coil',
        status: matched || sourceDone ? 'done' : 'locked',
        summary: matched || sourceDone ? 'Same open-air field · 0 W heat' : undefined,
        content: (
          <div className="ff-verdict is-correct" role="status">
            <strong>Exact match · 36,000 A·t</strong>
            <span>Aligned atomic loops act like a permanent copper solenoid with zero power draw.</span>
          </div>
        ),
      },
    ];

    return (
      <LessonLab className="follow-flux-lab">
        {/* LEFT: Interact */}
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker="Lesson 1"
          title="Source experiment"
          label="Source experiment"
          footer={(
            <LessonNextStep restart={false}>
              <button
                type="button"
                className="learning-primary-button"
                disabled={!(matched || sourceDone)}
                onClick={() => { setSourceDone(true); restoreLabRef.current(false); }}
              >
                Next: Add steel →
              </button>
              <div className="lesson-lab-next-row">
                <LessonLink onClick={onBackToCatalog}>← All lessons</LessonLink>
                {!lessonComplete ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
              </div>
            </LessonNextStep>
          )}
        >
          <LessonAccordion
            label="Source steps"
            resetKey="design"
            recommendedId={!sourceCorrect ? 'predict' : !(matched || sourceDone) ? 'coil' : 'result'}
            items={sourceSections}
          />
        </LessonLabPanel>

        {/* CENTER: Live 3D Visual */}
        <LessonLabStage>
          <LessonLabViewport
            label={coilView === 'magnet' ? 'N42 Permanent Magnet · Open Air' : `Equivalent Copper Coil · ${ampereTurns.toLocaleString()} A·t`}
          >
            {coil3DUnavailable ? (
              <div className="ff-empty-note">
                WebGL is off. A 36 mm N42 magnet produces the same open-air field as a coil carrying {MAGNET_EQUIVALENT_AMPERE_TURNS.toLocaleString()} ampere-turns.
              </div>
            ) : (
              <MagnetAsCoil3D view={coilView} currentFraction={coilFraction} onUnavailable={() => setCoil3DUnavailable(true)} />
            )}
          </LessonLabViewport>
        </LessonLabStage>

        {/* RIGHT: Live Readout Inspector */}
        <LessonLabPanel
          side="inspect"
          kicker="Readout"
          title={sourceAnswer ? 'Magnet = Coil' : 'Magnet Field'}
          summary={sourceAnswer ? 'Current creates every magnetic field.' : 'Pick your prediction on the left to reveal the field source.'}
          label="Source readout"
        >
          <section className="ff-readout-card" aria-label="Equivalent field metrics">
            <div className="ff-readout-card-head">
              <span className="ff-dot is-amber" />
              <h3>Live field strength</h3>
              <span className="ff-mono-dim">{coilView === 'magnet' ? 'Permanent' : `${Math.round(coilFraction * 100)}%`}</span>
            </div>
            <div className="ff-metric-trio">
              <div>
                <span>Drive</span>
                <strong className="is-amber">
                  {(coilView === 'magnet' ? MAGNET_EQUIVALENT_AMPERE_TURNS : ampereTurns).toLocaleString()} A·t
                </strong>
              </div>
              <div>
                <span>Field |B|</span>
                <strong>{coilFluxDensityT.toFixed(2)} T</strong>
              </div>
              <div>
                <span>Loops</span>
                <strong>{shownLines}/{maxLines}</strong>
              </div>
            </div>
            <div className="ff-density-bar" aria-hidden="true">
              <div style={{ width: `${(shownLines / Math.max(1, maxLines)) * 100}%` }} />
            </div>
          </section>

          {sourceAnswer ? (
            <section className="ff-takeaway-card">
              <span>Core idea</span>
              <strong>No magnetic charges exist. Every field line is a closed loop driven by current, inside atoms or copper wire.</strong>
            </section>
          ) : null}

          {referenceDrawer}
        </LessonLabPanel>
      </LessonLab>
    );
  }

  // =========================================================================
  // STEP 4: CHECK (Questions in LEFT panel, Live Solved Evidence in CENTER!)
  // =========================================================================
  if (quizOpen) {
    const q = CHECK_QUESTIONS[activeCheckIndex];
    const picked = checkAnswers[q.id];
    const isAnswered = picked !== undefined;
    const isRight = picked === q.correctIndex;
    const correctCount = CHECK_QUESTIONS.filter((item) => checkAnswers[item.id] === item.correctIndex).length;
    const goalCard = <LessonGoal step={4} total={4} title={STEP_META.check.title} detail={STEP_META.check.detail} />;

    // Render live solved evidence matching the current question in the center canvas!
    const renderCheckEvidence = () => {
      if (q.evidence === 'air' && shownAirSolve) {
        return (
          <LessonLabCanvas className="follow-flux-viewer">
            <LessonLabViewport label="Evidence · Open-air closed loops" hint={q.evidenceHint}>
              {buildMeshViewer(shownAirSolve, true)}
            </LessonLabViewport>
            {renderDock(false, false)}
          </LessonLabCanvas>
        );
      }
      if (q.evidence === 'steel-split' && shownAirSolve && shownSteelSolve) {
        return (
          <LessonLabCanvas className="follow-flux-viewer">
            <LessonLabViewport label="Evidence · Open Air vs. + Steel" hint={q.evidenceHint}>
              <SplitFieldComparator
                leftLabel="Open air"
                rightLabel={`+ ${STEEL_SHAPES[shownSteelSolve.steel_shape].shortLabel}`}
                leftNode={buildMeshViewer(shownAirSolve, false)}
                rightNode={buildMeshViewer(shownSteelSolve, false)}
              />
            </LessonLabViewport>
            {renderDock(false, true)}
          </LessonLabCanvas>
        );
      }
      if (q.evidence === 'depth-3d' && (shownSteelSolve || shownAirSolve)) {
        const frame = shownSteelSolve ?? shownAirSolve!;
        const frameMetrics = frame.metrics ? scaleFluxMetricsForDepth(frame.metrics, assumedDepthMm) : null;
        return (
          <LessonLabCanvas className="follow-flux-viewer">
            <LessonLabViewport label="Evidence · Φ = B × Area (3D Stack Depth)" hint={q.evidenceHint}>
              {frameMetrics && !depth3DUnavailable ? (
                <FollowFluxDepth3D
                  data={frame}
                  depthMm={assumedDepthMm}
                  metrics={frameMetrics}
                  onDepthChange={setAssumedDepthMm}
                  onUnavailable={() => setDepth3DUnavailable(true)}
                />
              ) : buildMeshViewer(frame, true)}
            </LessonLabViewport>
          </LessonLabCanvas>
        );
      }
      if (q.evidence === 'pair-split' && shownPairAttractSolve && shownPairRepelSolve) {
        return (
          <LessonLabCanvas className="follow-flux-viewer">
            <LessonLabViewport label="Evidence · N → S vs. N ↔ N" hint={q.evidenceHint}>
              <SplitFieldComparator
                leftLabel="N → S (Attract)"
                rightLabel="N ↔ N (Repel)"
                leftNode={buildMeshViewer(shownPairAttractSolve, false)}
                rightNode={buildMeshViewer(shownPairRepelSolve, false)}
              />
            </LessonLabViewport>
            {renderDock(false, true)}
          </LessonLabCanvas>
        );
      }
      return (
        <LessonLabViewport label="Loading solved evidence…" className="is-centered">
          <div className="ff-empty-note">Loading FEA evidence frame…</div>
        </LessonLabViewport>
      );
    };

    return (
      <LessonLab className="follow-flux-lab">
        {/* LEFT: 1 question at a time */}
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker="Lesson 1"
          title="Quick Check"
          label="Knowledge check"
          footer={(
            <LessonNextStep
              restart={false}
              tone={quizPassed ? 'good' : isAnswered ? (isRight ? 'good' : 'bad') : undefined}
              hint={
                quizPassed
                  ? 'All 4 concepts locked in! Lesson 1 complete.'
                  : isRight
                    ? q.explanation
                    : isAnswered
                      ? 'Not quite. Inspect the solved frame in the center and try again.'
                      : `${correctCount} of ${CHECK_QUESTIONS.length} answered. Use the center view to check.`
              }
            >
              {quizPassed ? (
                <a className="learning-primary-button" href="/tutorials/airgap-tax">
                  Next: Close the Loop →
                </a>
              ) : isRight && activeCheckIndex < CHECK_QUESTIONS.length - 1 ? (
                <button
                  type="button"
                  className="learning-primary-button"
                  onClick={() => setActiveCheckIndex((i) => Math.min(CHECK_QUESTIONS.length - 1, i + 1))}
                >
                  Next question ({activeCheckIndex + 2}/{CHECK_QUESTIONS.length}) →
                </button>
              ) : (
                <button
                  type="button"
                  className="learning-primary-button"
                  disabled={!isRight}
                  onClick={() => {
                    const nextMissing = CHECK_QUESTIONS.findIndex((item) => checkAnswers[item.id] !== item.correctIndex);
                    if (nextMissing >= 0) setActiveCheckIndex(nextMissing);
                  }}
                >
                  {isRight ? 'Finish check' : 'Pick the right answer ↑'}
                </button>
              )}
                <div className="lesson-lab-next-row">
                  <LessonLink variant="back" onClick={() => selectStep('pair')}>← Two magnets</LessonLink>
                  <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                  {!lessonComplete ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
                </div>
            </LessonNextStep>
          )}
        >
          <LessonAccordion
            label="Quick check questions"
            resetKey="check"
            recommendedId={q.id}
            onOpenChange={(openId) => {
              if (!openId) return;
              const idx = CHECK_QUESTIONS.findIndex((item) => item.id === openId);
              if (idx >= 0) setActiveCheckIndex(idx);
            }}
            items={CHECK_QUESTIONS.map((item, idx) => {
              const itemPicked = checkAnswers[item.id];
              const solved = itemPicked === item.correctIndex;
              return {
                id: item.id,
                label: item.shortLabel,
                status: solved ? 'done' : idx === activeCheckIndex ? 'active' : 'pending',
                summary: solved ? `${item.options[item.correctIndex]} ✓` : undefined,
                content: (
                  <>
                    <LessonQuestion kicker={`Question ${idx + 1} of ${CHECK_QUESTIONS.length}`}>{item.prompt}</LessonQuestion>
                    <LessonChoices
                      label={item.prompt}
                      options={item.options.map((label, optIdx) => ({ id: String(optIdx), label }))}
                      value={itemPicked !== undefined ? String(itemPicked) : null}
                      onChange={(id) => {
                        const chosen = Number(id);
                        setCheckAnswers((prev) => ({ ...prev, [item.id]: chosen }));
                        if (chosen === item.correctIndex) {
                          const nextUnsolved = CHECK_QUESTIONS.findIndex(
                            (cand, cIdx) => cIdx > idx && checkAnswers[cand.id] !== cand.correctIndex,
                          );
                          if (nextUnsolved >= 0) setActiveCheckIndex(nextUnsolved);
                        }
                      }}
                      correctId={String(item.correctIndex)}
                    />
                    {itemPicked !== undefined && !solved ? (
                      <div className="ff-verdict is-shift" role="status">
                        <strong>Check the center FEA frame</strong>
                        <span>Compare the solved flux lines and try again.</span>
                      </div>
                    ) : null}
                  </>
                ),
              };
            })}
          />

          {quizPassed ? (
            <div className="ff-complete-banner">
              <strong>Lesson 1 complete</strong>
              <span>You know where flux comes from, how steel guides it, and why cross-gap flux drives motors.</span>
            </div>
          ) : null}
        </LessonLabPanel>

        {/* CENTER: Live Solved Evidence */}
        <LessonLabStage>{renderCheckEvidence()}</LessonLabStage>

        {/* RIGHT: Evidence Metrics + Mastery Recap */}
        <LessonLabPanel
          side="inspect"
          kicker="Evidence"
          title={quizPassed ? 'Lesson 1 Mastery' : q.shortLabel}
          summary={quizPassed ? 'Four principles every later lesson builds on.' : 'Measurements backing the frame on screen.'}
          label="Check evidence readout"
        >
          {q.evidence === 'steel-split' && airMetrics && steelMetrics ? (
            <section className="ff-readout-card">
              <div className="ff-readout-card-head">
                <span className="ff-dot is-amber" />
                <h3>Air vs. + Steel</h3>
              </div>
              <CompareMetricRow label="Pole-end |B|" firstLabel="Air" secondLabel="+ Steel" firstValue={airMetrics.working_gap_mean_b_t} secondValue={steelMetrics.working_gap_mean_b_t} />
              <CompareMetricRow label="North-face flux Φ" firstLabel="Air" secondLabel="+ Steel" firstValue={airMetrics.north_face_flux_wb} secondValue={steelMetrics.north_face_flux_wb} formatter={formatMicroWebers} />
            </section>
          ) : q.evidence === 'pair-split' && pairAttractMetrics && pairRepelMetrics ? (
            <section className="ff-readout-card">
              <div className="ff-readout-card-head">
                <span className="ff-dot is-amber" />
                <h3>N → S vs. N ↔ N</h3>
              </div>
              <CompareMetricRow label="Gap mean |B|" firstLabel="N → S" secondLabel="N ↔ N" firstValue={pairAttractMetrics.working_gap_mean_b_t} secondValue={pairRepelMetrics.working_gap_mean_b_t} />
              <CompareMetricRow label="Far-field leakage" firstLabel="N → S" secondLabel="N ↔ N" firstValue={pairAttractMetrics.outside_field_mean_b_t} secondValue={pairRepelMetrics.outside_field_mean_b_t} lowerIsBetter />
            </section>
          ) : (
            <section className="ff-readout-card">
              <div className="ff-readout-card-head">
                <span className="ff-dot is-amber" />
                <h3>Lesson 1 takeaways</h3>
              </div>
              <ul className="ff-recap-list">
                <li className={checkAnswers['flux-loop'] === 1 ? 'is-done' : ''}><span>1</span>Field lines always form closed loops.</li>
                <li className={checkAnswers['steel-path'] === 2 ? 'is-done' : ''}><span>2</span>Steel lowers reluctance and concentrates flux.</li>
                <li className={checkAnswers['density-vs-flux'] === 0 ? 'is-done' : ''}><span>3</span>Total flux Φ = |B| × area (stack depth matters).</li>
                <li className={checkAnswers['gap-flux'] === 1 ? 'is-done' : ''}><span>4</span>N → S bridges the airgap to make motor torque.</li>
              </ul>
            </section>
          )}

          {referenceDrawer}
        </LessonLabPanel>
      </LessonLab>
    );
  }

  // =========================================================================
  // STEPS 2 & 3: STEEL LAB & TWO-MAGNET LAB
  // =========================================================================
  const stepNum = lessonPhase === 'pair' ? 3 : 2;
  const goalCard = (
    <LessonGoal
      step={stepNum}
      total={4}
      title={STEP_META[activeStepId].title}
      detail={STEP_META[activeStepId].detail}
    />
  );

  const placementPreviewVisible = (solveView === 'pair' && !activePairSolve) || (solveView === 'steel' && !steelSolve) || (!airSolve && solveView === 'air');
  const canSplitSteel = lessonPhase === 'solve' && Boolean(airSolve && steelSolve);
  const canSplitPair = lessonPhase === 'pair' && Boolean(pairAttractSolve && pairRepelSolve);

  const positionStepMm = webFlux && selectedFixtureObject === 'steel' ? webFlux.steelStepMm : 1;
  const angleStepDeg = webFlux && selectedFixtureObject === 'steel' ? webFlux.angleStepDeg : 5;

  const renderCenterStage = () => {
    if (placementPreviewVisible) {
      return (
        <LessonLabCanvas>
          <LessonLabViewport
            label={lessonPhase === 'pair'
              ? pairArrangement === 'repel' ? 'Setup · N ↔ N (Magnet 2 flipped)' : 'Setup · N → S (4 mm gap)'
              : `Setup · Magnet + ${STEEL_SHAPES[steelPlacement.shape].label}`}
            hint={lessonPhase === 'pair' ? 'Positions locked for controlled comparison' : 'Drag steel to move · Drag amber handle to rotate'}
          >
            <PlacementStageCanvas
              magnet={magnetPlacement}
              magnet2={lessonPhase === 'pair' ? magnet2Placement : undefined}
              magnetLabel={activeMagnet.shortLabel}
              steel={lessonPhase === 'solve' ? steelPlacement : undefined}
              disabled={Boolean(busy) || (lessonPhase === 'pair' && Boolean(pairAttractSolve))}
              fixedObjects={fixedObjects}
              showGhostField={lessonPhase === 'solve'}
              onObjectDrop={dropFixtureObject}
              onObjectRotate={rotateFixtureObject}
              onObjectSelect={setSelectedFixtureObject}
            />
          </LessonLabViewport>
          {renderDock(true)}
        </LessonLabCanvas>
      );
    }

    // Interactive Split A|B view!
    if (splitCompare && canSplitSteel && shownAirSolve && shownSteelSolve) {
      return (
        <LessonLabCanvas className="follow-flux-viewer">
          <LessonLabViewport label={`Split Compare · ${activeMagnet.shortLabel} Open Air vs. + Steel`} hint="Drag the amber divider">
            <SplitFieldComparator
              leftLabel="Open air"
              rightLabel={`+ ${STEEL_SHAPES[shownSteelSolve.steel_shape].shortLabel}`}
              leftNode={buildMeshViewer(shownAirSolve, false)}
              rightNode={buildMeshViewer(shownSteelSolve, false)}
            />
          </LessonLabViewport>
          {renderDock(false)}
        </LessonLabCanvas>
      );
    }
    if (splitCompare && canSplitPair && shownPairAttractSolve && shownPairRepelSolve) {
      return (
        <LessonLabCanvas className="follow-flux-viewer">
          <LessonLabViewport label={`Split Compare · ${activeMagnet.shortLabel} N → S vs. N ↔ N`} hint="Drag the amber divider">
            <SplitFieldComparator
              leftLabel="N → S (Attract)"
              rightLabel="N ↔ N (Repel)"
              leftNode={buildMeshViewer(shownPairAttractSolve, false)}
              rightNode={buildMeshViewer(shownPairRepelSolve, false)}
            />
          </LessonLabViewport>
          {renderDock(false)}
        </LessonLabCanvas>
      );
    }

    if (!activeData) {
      return (
        <LessonLabViewport label="Preparing FEA solve…" className="is-centered">
          <div className="ff-empty-note">Solving baseline field…</div>
        </LessonLabViewport>
      );
    }

    const depthMetrics = activeData.metrics ? scaleFluxMetricsForDepth(activeData.metrics, assumedDepthMm) : null;
    const viewIsStale = staleView[solveView];
    const viewCanResolve = magnetPlacementValid
      && (solveView !== 'steel' || steelPlacementValid)
      && (solveView !== 'pair' || magnet2PlacementValid);
    const stageTitle = activeData.magnet2_enabled
      ? pairArrangement === 'repel'
        ? `Two ${activeMagnet.shortLabel} Magnets · N ↔ N (Repel)`
        : `Two ${activeMagnet.shortLabel} Magnets · N → S (Attract)`
      : activeData.steel_return
        ? `${activeMagnet.shortLabel} Magnet + ${STEEL_SHAPES[activeData.steel_shape].label}`
        : `${activeMagnet.shortLabel} Magnet in Open Air`;

    return (
      <LessonLabCanvas className={`follow-flux-viewer${viewIsStale ? ' is-stale' : ''}`}>
        <LessonLabViewport
          label={stageTitle}
          hint={!showPhysicalDepth && fieldTool === 'probe' ? 'Hover anywhere to probe |B|' : !showPhysicalDepth && fieldTool === 'trace' ? 'Click anywhere to trace a field line' : undefined}
        >
          {viewIsStale ? (
            <p className={`ff-resolving-pill${viewCanResolve ? '' : ' is-blocked'}`} role="status">
              {!viewCanResolve ? 'Overlapping: move clear to solve' : autoSolving ? 'Re-solving FEA…' : 'Updating field…'}
            </p>
          ) : null}

          {showPhysicalDepth && depthMetrics?.north_face_flux_wb !== undefined && !depth3DUnavailable ? (
            <FollowFluxDepth3D
              data={activeData}
              depthMm={assumedDepthMm}
              metrics={depthMetrics}
              onDepthChange={setAssumedDepthMm}
              onUnavailable={() => setDepth3DUnavailable(true)}
              gate={fieldTool === 'gate' ? fieldGate : undefined}
            />
          ) : (
            buildMeshViewer(activeData, true)
          )}

          {/* Sleek floating live probe HUD pill */}
          {!showPhysicalDepth && probeReading && (fieldTool === 'probe' || fieldTool === 'trace') ? (
            <div className="ff-probe-hud" aria-hidden="true">
              <span>|B|</span>
              <strong>{formatSmartB(probeReading.magnitudeT)}</strong>
              <em>({probeReading.xMm.toFixed(0)}, {probeReading.yMm.toFixed(0)}) mm</em>
            </div>
          ) : null}
        </LessonLabViewport>
        {renderDock(false)}
      </LessonLabCanvas>
    );
  };

  const renderMagnetStrengthCard = () => (
    <section className="ff-control-card" aria-label="Magnet strength">
      <div className="ff-control-head">
        <span>Magnet grade</span>
        <strong>{activeMagnet.label} · Br {activeMagnet.brLabel}</strong>
      </div>
      <div className="ff-shape-pills" role="group" aria-label="Magnet grade">
        {MAGNET_GRADE_ORDER.map((gradeId) => {
          const grade = MAGNET_GRADES[gradeId];
          return (
            <button
              key={gradeId}
              type="button"
              className={magnetGrade === gradeId ? 'is-active' : ''}
              aria-pressed={magnetGrade === gradeId}
              onClick={() => setMagnetGrade(gradeId)}
            >
              {grade.shortLabel}
            </button>
          );
        })}
      </div>
      <p className="ff-micro-note">
        {activeMagnet.note}. Watch |B| shift on the fixed 0–2.0 T color scale.
      </p>
    </section>
  );

  const steelPredictionLabel = STEEL_PREDICTIONS.find((o) => o.id === steelPrediction)?.label;
  const attractPredictionLabel = ATTRACT_PREDICTIONS.find((o) => o.id === attractPrediction)?.label;
  const repelPredictionLabel = REPEL_PREDICTIONS.find((o) => o.id === repelPrediction)?.label;

  const steelCompareControl = (
    <div className="ff-compare-switch">
      <LessonSegmented
        stretch
        label="Compare solved fields"
        value={splitCompare ? 'split' : solveView}
        onChange={(val) => {
          if (val === 'split') {
            setSplitCompare(true);
            setShowPhysicalDepth(false);
          } else {
            setSplitCompare(false);
            setSolveView(val as SolveView);
          }
        }}
        options={[
          { id: 'air', label: 'Open air' },
          { id: 'steel', label: '+ Steel' },
          { id: 'split', label: 'Split A|B', disabled: !canSplitSteel },
        ]}
      />
    </div>
  );

  const steelSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict: steel beside N pole',
      status: steelPrediction ? 'done' : 'active',
      summary: steelPredictionLabel,
      content: (
        <>
          <LessonQuestion kicker="Predict">
            Steel sits beside the N pole. What will the field do?
          </LessonQuestion>
          <LessonChoices
            label="Steel prediction"
            options={STEEL_PREDICTIONS}
            value={steelPrediction}
            correctId={steelSolve ? 'into-steel' : undefined}
            onChange={setSteelPrediction}
          />
        </>
      ),
    },
    {
      id: 'solve',
      label: 'Solve field with steel',
      status: steelSolve ? 'done' : steelPrediction ? 'active' : 'locked',
      summary: steelSolve ? `${STEEL_SHAPES[steelPlacement.shape].shortLabel} · solved` : undefined,
      content: !steelSolve ? (
        <>
          <p className="lesson-lab-note">Run Magneto2D with M350-50A steel beside the north pole.</p>
          <button
            type="button"
            className="learning-primary-button"
            disabled={Boolean(busy) || !magnetPlacementValid || !steelPlacementValid}
            onClick={() => void solveSteel()}
          >
            {busy === 'steel-solve' ? 'Solving with steel…' : 'Solve with steel →'}
          </button>
        </>
      ) : (
        <>
          {steelPrediction ? (
            <div className={`ff-verdict${steelPrediction === 'into-steel' ? ' is-correct' : ' is-shift'}`} role="status">
              <strong>{steelPrediction === 'into-steel' ? 'Predicted ✓' : 'Look at the loops'}</strong>
              <span>Lines pull into steel, a far easier return path than air.</span>
            </div>
          ) : null}
          {steelCompareControl}
        </>
      ),
    },
    {
      id: 'insight',
      label: 'Why did |B| rise at the pole?',
      status: steelInsightCorrect ? 'done' : steelSolve ? 'active' : 'locked',
      summary: steelInsightCorrect ? 'Lower reluctance → more flux' : undefined,
      content: (
        <>
          {steelSolve && !steelInsightCorrect ? steelCompareControl : null}
          <LessonQuestion kicker="Quick check">
            Why did |B| rise at the pole face?
          </LessonQuestion>
          <LessonChoices
            label="Why flux density rose"
            options={STEEL_INSIGHT_OPTIONS}
            value={steelInsightAnswer}
            onChange={setSteelInsightAnswer}
            correctId="lower-reluctance"
          />
          {steelInsightAnswer && !steelInsightCorrect ? (
            <p className="ff-nudge">{STEEL_INSIGHT_FEEDBACK[steelInsightAnswer]}</p>
          ) : null}
        </>
      ),
    },
    {
      id: 'explore',
      label: 'Explore steel & magnet grade',
      status: steelInsightCorrect ? 'active' : 'pending',
      summary: `${STEEL_SHAPES[steelPlacement.shape].shortLabel} · ${activeMagnet.shortLabel}`,
      content: (
        <>
          {steelSolve ? steelCompareControl : null}
          <section className="ff-control-card" aria-label="Steel shape and position">
            <div className="ff-control-head">
              <span>Steel piece</span>
              <strong>{STEEL_SHAPES[steelPlacement.shape].label} · M350-50A</strong>
            </div>
            <div className="ff-shape-pills" role="group" aria-label="Steel shape">
              {(Object.entries(STEEL_SHAPES) as Array<[SteelShape, typeof STEEL_SHAPES[SteelShape]]>).map(([shape, meta]) => (
                <button
                  key={shape}
                  type="button"
                  className={steelPlacement.shape === shape ? 'is-active' : ''}
                  aria-pressed={steelPlacement.shape === shape}
                  disabled={Boolean(busy)}
                  onClick={() => selectSteelShape(shape)}
                >
                  {meta.shortLabel}
                </button>
              ))}
            </div>
            {!steelPlacementValid ? (
              <p className="ff-error-inline">Steel overlaps the magnet. Drag it clear to solve.</p>
            ) : (
              <details className="ff-fine-pos">
                <summary>
                  <span>Position &amp; angle</span>
                  <code>{steelPlacement.xMm}, {steelPlacement.yMm} mm · {steelPlacement.angleDeg}°</code>
                </summary>
                <div className="ff-fine-grid">
                  <label>
                    <span>X</span>
                    <input
                      type="number"
                      step={positionStepMm}
                      value={steelPlacement.xMm}
                      disabled={Boolean(busy)}
                      onChange={(e) => dropFixtureObject('steel', { xMm: Number(e.target.value), yMm: steelPlacement.yMm })}
                    />
                  </label>
                  <label>
                    <span>Y</span>
                    <input
                      type="number"
                      step={positionStepMm}
                      value={steelPlacement.yMm}
                      disabled={Boolean(busy)}
                      onChange={(e) => dropFixtureObject('steel', { xMm: steelPlacement.xMm, yMm: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    <span>Angle</span>
                    <input
                      type="number"
                      step={angleStepDeg}
                      value={steelPlacement.angleDeg}
                      disabled={Boolean(busy) || steelPlacement.shape === 'puck'}
                      onChange={(e) => rotateFixtureObject('steel', Number(e.target.value))}
                    />
                  </label>
                </div>
              </details>
            )}
          </section>
          {renderMagnetStrengthCard()}
        </>
      ),
    },
  ];

  const pairFlipped = Boolean(pairAttractSolve && (pairArrangement === 'repel' || pairRepelSolve));
  const pairSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict-attract',
      label: 'Predict: N → S (Attract)',
      status: attractPrediction ? 'done' : 'active',
      summary: attractPredictionLabel,
      content: (
        <>
          <LessonQuestion kicker="Predict · N → S">
            N faces S across a 4 mm gap. What happens in the gap?
          </LessonQuestion>
          <LessonChoices
            label="N facing S prediction"
            options={ATTRACT_PREDICTIONS}
            value={attractPrediction}
            correctId={pairAttractSolve ? 'one-loop' : undefined}
            onChange={setAttractPrediction}
          />
        </>
      ),
    },
    {
      id: 'solve-attract',
      label: 'Solve N → S & flip magnet 2',
      status: pairFlipped ? 'done' : attractPrediction ? 'active' : 'locked',
      summary: pairFlipped ? 'Shared loop · flipped 180°' : undefined,
      content: !pairAttractSolve ? (
        <>
          <p className="lesson-lab-note">Solve two N42 magnets with opposite poles across 4 mm.</p>
          <button
            type="button"
            className="learning-primary-button"
            disabled={Boolean(busy) || !magnetPlacementValid || !magnet2PlacementValid}
            onClick={() => void solvePair()}
          >
            {busy === 'pair-solve' ? 'Solving N → S…' : 'Solve N → S →'}
          </button>
        </>
      ) : (
        <>
          {attractPrediction ? (
            <div className={`ff-verdict${attractPrediction === 'one-loop' ? ' is-correct' : ' is-shift'}`} role="status">
              <strong>{attractPrediction === 'one-loop' ? 'Predicted ✓' : 'One shared loop'}</strong>
              <span>Lines bridge straight across the 4 mm gap from N into S.</span>
            </div>
          ) : null}
          {!pairFlipped ? (
            <button type="button" className="learning-primary-button" onClick={flipMagnet2}>
              Flip magnet 2 (180°) →
            </button>
          ) : null}
        </>
      ),
    },
    {
      id: 'predict-repel',
      label: 'Predict: N ↔ N (Repel)',
      status: repelPrediction ? 'done' : pairFlipped ? 'active' : 'locked',
      summary: repelPredictionLabel,
      content: (
        <>
          <LessonQuestion kicker="Predict · N ↔ N">
            Magnet 2 is flipped: N now faces N. What happens in the gap?
          </LessonQuestion>
          <LessonChoices
            label="N facing N prediction"
            options={REPEL_PREDICTIONS}
            value={repelPrediction}
            correctId={pairRepelSolve ? 'quiet-gap' : undefined}
            onChange={setRepelPrediction}
          />
        </>
      ),
    },
    {
      id: 'solve-repel',
      label: 'Solve & compare both',
      status: pairRepelSolve ? 'done' : repelPrediction ? 'active' : 'locked',
      summary: pairRepelSolve ? 'N → S vs. N ↔ N ready' : undefined,
      content: !pairRepelSolve ? (
        <>
          <p className="lesson-lab-note">Solve with N facing N at the exact same 4 mm gap.</p>
          <button
            type="button"
            className="learning-primary-button"
            disabled={Boolean(busy) || !magnetPlacementValid || !magnet2PlacementValid}
            onClick={() => void solvePair()}
          >
            {busy === 'pair-solve' ? 'Solving N ↔ N…' : 'Solve N ↔ N →'}
          </button>
        </>
      ) : (
        <>
          {repelPrediction ? (
            <div className={`ff-verdict${repelPrediction === 'quiet-gap' ? ' is-correct' : ' is-shift'}`} role="status">
              <strong>{repelPrediction === 'quiet-gap' ? 'Predicted ✓' : 'The gap went quiet'}</strong>
              <span>Like poles push lines sideways, so gap center |B| drops near zero.</span>
            </div>
          ) : null}
          <div className="ff-compare-switch">
            <LessonSegmented
              stretch
              label="Compare two-magnet orientations"
              value={splitCompare ? 'split' : pairArrangement === 'repel' ? 'repel' : 'attract'}
              onChange={(val) => showPairMode(val as 'attract' | 'repel' | 'split')}
              options={[
                { id: 'attract', label: 'N → S' },
                { id: 'repel', label: 'N ↔ N' },
                { id: 'split', label: 'Split A|B', disabled: !canSplitPair },
              ]}
            />
          </div>
          {renderMagnetStrengthCard()}
        </>
      ),
    },
  ];

  const stepComplete = lessonPhase === 'pair' ? Boolean(pairRepelSolve) : steelInsightCorrect;
  const nextStepLabel = lessonPhase === 'pair' ? 'Next: Quick check →' : 'Next: Two magnets →';
  const handleNextStep = () => {
    if (lessonPhase === 'pair') {
      setSplitCompare(false);
      setQuizOpen(true);
    } else {
      setLessonPhase('pair');
    }
  };

  return (
    <LessonLab className={`follow-flux-lab is-${lessonPhase}-stage`}>
      {/* LEFT PANEL: Linear collapsible steps */}
      <LessonLabPanel
        goal={goalCard}
        side="do"
        kicker="Lesson 1"
        title={lessonPhase === 'pair' ? 'Two-magnet lab' : 'Steel return path'}
        label="Lesson controls"
        footer={(
          <LessonNextStep restart={false} hint={busy ? 'Solving FEA…' : undefined}>
            <button
              type="button"
              className="learning-primary-button"
              onClick={handleNextStep}
              disabled={!stepComplete || Boolean(busy)}
            >
              {nextStepLabel}
            </button>
            <div className="lesson-lab-next-row">
              <LessonLink
                variant="back"
                onClick={() => selectStep(lessonPhase === 'pair' ? 'steel' : 'source')}
              >
                ← {lessonPhase === 'pair' ? 'Add steel' : 'Source'}
              </LessonLink>
              <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
              {!lessonComplete ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
            </div>
          </LessonNextStep>
        )}
      >
        {lessonPhase === 'solve' ? (
          <LessonAccordion
            label="Steel return path steps"
            resetKey="solve"
            recommendedId={!steelPrediction ? 'predict' : !steelSolve ? 'solve' : !steelInsightCorrect ? 'insight' : 'explore'}
            items={steelSections}
          />
        ) : (
          <LessonAccordion
            label="Two-magnet steps"
            resetKey="pair"
            recommendedId={!attractPrediction ? 'predict-attract' : !pairFlipped ? 'solve-attract' : !repelPrediction ? 'predict-repel' : 'solve-repel'}
            items={pairSections}
          />
        )}

        {!magnet2PlacementValid && lessonPhase === 'pair' ? (
          <p className="ff-error-inline">Magnets overlap. Move them apart before solving.</p>
        ) : null}
        {error ? <p className="lesson-lab-error">{error}</p> : null}
      </LessonLabPanel>

      {/* CENTER PANEL: Live FEA Visuals / Placement / Split Compare / 3D Depth */}
      <LessonLabStage>{renderCenterStage()}</LessonLabStage>

      {/* RIGHT PANEL: Live Readout & Evidence Inspector */}
      <LessonLabPanel
        side="inspect"
        kicker="Readout"
        title={
          lessonPhase === 'pair' && pairAttractMetrics && pairRepelMetrics
            ? 'N → S vs. N ↔ N'
            : airMetrics && steelMetrics && lessonPhase === 'solve'
              ? 'Open Air vs. + Steel'
              : activeMetrics
                ? 'Live Measurements'
                : 'Awaiting Solve'
        }
        summary={
          lessonPhase === 'pair' && pairAttractMetrics && pairRepelMetrics
                ? `Same ${activeMagnet.label} magnets, fixed 4 mm gap, polarity flipped 180°.`
            : airMetrics && steelMetrics && lessonPhase === 'solve'
              ? `Same ${activeMagnet.label} magnet, lower-reluctance return path.`
              : 'Run the solve on the left to measure |B| and flux Φ.'
        }
        label="Live measurements and readout"
      >
        {/* Comparison Readout */}
        {lessonPhase === 'pair' && pairAttractMetrics && pairRepelMetrics ? (
          <section className="ff-readout-card" aria-label="Opposite vs like poles readout">
            <CompareMetricRow
              label="Gap mean |B|"
              sublabel="Beside the facing pole"
              firstLabel="N → S"
              secondLabel="N ↔ N"
              firstValue={pairAttractMetrics.working_gap_mean_b_t}
              secondValue={pairRepelMetrics.working_gap_mean_b_t}
            />
            {pairAttractMetrics.north_face_flux_wb !== undefined && pairRepelMetrics.north_face_flux_wb !== undefined ? (
              <CompareMetricRow
                label="N-face flux Φ"
                sublabel={`12 × ${assumedDepthMm} mm surface`}
                firstLabel="N → S"
                secondLabel="N ↔ N"
                firstValue={pairAttractMetrics.north_face_flux_wb}
                secondValue={pairRepelMetrics.north_face_flux_wb}
                formatter={formatMicroWebers}
              />
            ) : null}
            <CompareMetricRow
              label="Far-field leakage"
              sublabel="Outer boundary"
              firstLabel="N → S"
              secondLabel="N ↔ N"
              firstValue={pairAttractMetrics.outside_field_mean_b_t}
              secondValue={pairRepelMetrics.outside_field_mean_b_t}
              formatter={(v) => formatTesla(v, 4)}
              lowerIsBetter
            />
          </section>
        ) : airMetrics && steelMetrics && lessonPhase === 'solve' ? (
          <section className="ff-readout-card" aria-label="Air vs steel readout">
            <CompareMetricRow
              label="Pole-end |B|"
              firstLabel="Air"
              secondLabel="+ Steel"
              firstValue={airMetrics.working_gap_mean_b_t}
              secondValue={steelMetrics.working_gap_mean_b_t}
            />
            {airMetrics.north_face_flux_wb !== undefined && steelMetrics.north_face_flux_wb !== undefined ? (
              <CompareMetricRow
                label="N-face flux Φ"
                sublabel={`12 × ${assumedDepthMm} mm surface`}
                firstLabel="Air"
                secondLabel="+ Steel"
                firstValue={airMetrics.north_face_flux_wb}
                secondValue={steelMetrics.north_face_flux_wb}
                formatter={formatMicroWebers}
              />
            ) : null}
            <CompareMetricRow
              label="Far-field leakage"
              sublabel="Lower = tighter loop"
              firstLabel="Air"
              secondLabel="+ Steel"
              firstValue={airMetrics.outside_field_mean_b_t}
              secondValue={steelMetrics.outside_field_mean_b_t}
              formatter={(v) => formatTesla(v, 4)}
              lowerIsBetter
            />
          </section>
        ) : activeMetrics ? (
          <section className="ff-readout-card" aria-label="Active frame readout">
            <div className="ff-metric-trio">
              <div><span>Pole |B|</span><strong className="is-amber">{formatTesla(activeMetrics.working_gap_mean_b_t)}</strong></div>
              <div><span>Flux Φ</span><strong>{formatMicroWebers(activeMetrics.north_face_flux_wb)}</strong></div>
              <div><span>Peak |B|</span><strong>{formatTesla(activeMetrics.peak_b_t, 2)}</strong></div>
            </div>
          </section>
        ) : (
          <section className="ff-readout-card is-muted">
            <p className="ff-micro-note">
              {lessonPhase === 'pair'
                ? 'Solve N → S first, then flip magnet 2 to compare N ↔ N.'
                : 'Make your prediction on the left and click Solve with steel.'}
            </p>
          </section>
        )}

        {/* Dynamic Live Probe / Gate / Trace Card */}
        {renderLiveToolReadout()}

        {/* Concise Motor Connection Takeaway */}
        <section className="ff-takeaway-card">
          <span>Why motors care</span>
          <strong>
            {lessonPhase === 'pair'
                ? 'Motor torque depends on useful flux bridging the airgap; pole orientation decides whether flux crosses or leaks.'
              : 'Stator steel gives magnet flux a low-reluctance highway: more flux from the exact same magnet.'}
          </strong>
        </section>

        {referenceDrawer}
      </LessonLabPanel>
    </LessonLab>
  );
};

export const LearningLessonOneFollowFlux: React.FC<LearningLessonOneFollowFluxProps> = (props) => {
  const [run, setRun] = React.useState(0);
  const { onStageChange } = props;
  const { setLessonComplete } = useLearningProgress();
  const restart = React.useCallback(() => {
    if (!window.confirm('Restart Lesson 1 from the beginning? Your answers will be cleared.')) return;
    clearLessonSession(LESSON_ID);
    setLessonComplete(LESSON_ID, false);
    onStageChange?.('design');
    setRun((value) => value + 1);
  }, [onStageChange, setLessonComplete]);
  return <LessonOneLab key={run} {...props} onRestart={restart} />;
};
