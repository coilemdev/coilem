import React from 'react';
import type {
  ThreePhaseMotorFieldComponent,
  ThreePhaseMotorFrameData,
  ThreePhaseMotorSweepData,
} from './lessonSolveTypes';
import { useLessonSolveClient } from './lessonSolveClient';
import { useLearningProgress } from './useLearningProgress';
import { useLessonResume, useLessonSessionState } from './lessonSession';
import {
  MeshViewer,
  type MeshViewerDirectionVector,
  type MeshViewerPointLabel,
} from './MeshViewer';
import { BACK_EMF_PHASE_COLORS } from './phaseColors';
import { FLUX_SCALE_MAX_T } from '../../public/fluxColorScale';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { KnowledgeCheck } from './KnowledgeCheck';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { ThreePhaseMotor3D } from './ThreePhaseMotor3D';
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
  LessonRestartContext,
  LessonSegmented,
  LessonTerms,
  type LessonTerm,
} from './lab/LessonLab';
import './learning.css';
import './rotating-field.css';
import './three-phase-motor.css';

interface LearningLessonEightThreePhaseMotorProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

const LESSON_ID = 'three-phase-motor';
type RotationDirection = 1 | -1;
type CanvasView = '2d' | '3d';
type ThreePhaseStepId = 'connect' | 'spin' | 'stress' | 'check';
type FieldSource = 'stator' | 'rotor' | 'combined';
type DesignPreviewMode = 'two-phase' | 'three-phase';

const PEAK_CURRENT_A = 8;
const MIN_PEAK_CURRENT_A = 2;
const MAX_PEAK_CURRENT_A = 16;
const FRAME_STEP_DEG = 2.5;
const FRAME_COUNT = Math.round(360 / FRAME_STEP_DEG);
const PLAY_INTERVAL_MS = 50;
const REFERENCE_STATOR_B_AT_8A_T = 0.169;
const REFERENCE_VECTOR_LENGTH_MM = 7.6;
const RESULTANT_FIELD_COLOR = '#67e8f9';
const FAULT_FIELD_COLOR = '#f59e0b';
const MOTOR_FLUX_DENSITY_RANGE = { low: 0, high: FLUX_SCALE_MAX_T } as const;
const DEFAULT_COIL_RADII_MM = [16.2, 19.2, 22.2, 25.2] as const;

const PHASE_COLORS = BACK_EMF_PHASE_COLORS;

const sweepKeyOf = (
  mode: ThreePhaseMotorFieldComponent,
  direction: RotationDirection,
  peakCurrentA: number,
) => {
  const effectiveDirection: RotationDirection = mode === 'open_c' ? 1 : direction;
  return `${mode}:${effectiveDirection === 1 ? 'forward' : 'reverse'}:${peakCurrentA}`;
};

const FIELD_MODES: Array<{ mode: ThreePhaseMotorFieldComponent; label: string }> = [
  { mode: 'phase_a', label: 'Phase A' },
  { mode: 'phase_b', label: 'Phase B' },
  { mode: 'phase_c', label: 'Phase C' },
  { mode: 'stator', label: 'Stator' },
  { mode: 'rotor', label: 'Rotor' },
  { mode: 'combined', label: 'Combined' },
];

const FIELD_SOURCES: Array<{ id: FieldSource; label: string }> = [
  { id: 'stator', label: 'Stator' },
  { id: 'rotor', label: 'Rotor' },
  { id: 'combined', label: 'Combined' },
];

const SINGLE_PHASE_MODES: Array<{ id: 'phase_a' | 'phase_b' | 'phase_c'; label: string; phase: 'A' | 'B' | 'C' }> = [
  { id: 'phase_a', label: 'Phase A', phase: 'A' },
  { id: 'phase_b', label: 'Phase B', phase: 'B' },
  { id: 'phase_c', label: 'Phase C', phase: 'C' },
];

const ANGLE_PRESETS = [0, 120, 240] as const;

const CONNECT_PREDICTIONS = [
  {
    id: 'three-wires',
    label: '3 external wires (U, V, W): balanced currents return through the other two phases',
    correct: true,
    feedback: 'Exact. Because Iₐ + Iᵦ + I꜀ = 0 at every instant, the internal star point N* needs no fourth wire.',
  },
  {
    id: 'four-wires',
    label: '4 external wires: one neutral wire must carry the return current back to the drive',
    correct: false,
    feedback: 'Not needed for a balanced three-phase load: at every instant Iₐ + Iᵦ + I꜀ = 0, so zero current would flow in a neutral lead.',
  },
  {
    id: 'six-wires',
    label: '6 external wires: every phase needs its own isolated return lead',
    correct: false,
    feedback: 'Joining one end of each winding internally at N* eliminates the three separate return leads, leaving just U, V, and W.',
  },
] as const;

const QUIZ: KnowledgeCheckQuestion[] = [
  {
    id: 'three-phase-neutral',
    prompt: 'An ideal two-phase winding can also make a smooth rotating field. Why use three-phase Wye here?',
    options: [
      'Two phases cannot create continuous rotation',
      'It produces smooth rotation with three motor leads and a six-switch inverter because current returns through the other phases',
      'The permanent-magnet rotor becomes the neutral conductor',
    ],
    correctIndex: 1,
    explanation: 'Ideal two-phase and three-phase drives can both create a constant rotating field. Three-phase Wye does it with three motor leads and six inverter switches because the balanced phase currents sum to zero.',
  },
  {
    id: 'three-phase-poles',
    prompt: 'What magnetic field do six wound teeth create in this lesson?',
    options: [
      'A six-pole stationary field',
      'Three unrelated one-phase fields',
      'One rotating two-pole field',
    ],
    correctIndex: 2,
    explanation: 'The six teeth are grouped into three opposing phase pairs around one circular back-iron ring. Their 120°-shifted currents combine into one rotating two-pole field.',
  },
  {
    id: 'three-phase-reverse',
    prompt: 'What reverses the rotating field and PM rotor?',
    options: [
      'Swapping any two phase connections',
      'Adding an external neutral wire',
      'Increasing all three currents equally',
    ],
    correctIndex: 0,
    explanation: 'Swapping any two phases (A–B–C → A–C–B) reverses the phase sequence, so the rotating field and PM rotor turn in the opposite direction.',
  },
  {
    id: 'three-phase-open',
    prompt: 'What changes when Phase C is opened?',
    options: [
      'The remaining phases automatically become an ideal balanced set',
      'The balanced rotating field collapses into a pulsating single-axis field',
      'The rotor becomes a six-pole permanent magnet',
    ],
    correctIndex: 1,
    explanation: 'With one line open, the floating star forces Iᵦ = −Iₐ and I꜀ = 0. The smooth rotating field collapses into a pulsating field along one fixed axis.',
  },
];

const STEP_GOALS: Record<ThreePhaseStepId, { title: string; detail: string }> = {
  connect: {
    title: 'Connect the three windings',
    detail: 'Compare 2-phase (4 wires) against 3-phase Wye (3 wires around one internal star point N*).',
  },
  spin: {
    title: 'Spin the balanced field',
    detail: 'Play one balanced A–B–C cycle from 0° to 360° and watch Iₐ + Iᵦ + I꜀ stay at 0 A.',
  },
  stress: {
    title: 'Fault and reverse the drive',
    detail: 'Open Phase C to observe single-phasing, then swap B/C (A–C–B) to reverse rotation.',
  },
  check: {
    title: 'Explain the practical three-phase motor',
    detail: 'Connect Wye wiring, balanced currents, open-phase faults, and sequence reversal.',
  },
};

const LESSON_TERMS: LessonTerm[] = [
  { term: 'Phase', definition: 'One of the three windings (A, B, or C). Each phase owns two opposite teeth wound with distributed copper turns.' },
  { term: 'Back-iron ring', definition: 'The circular M350-50A steel outer ring linking all six teeth so magnetic flux closes smoothly inside the stator.' },
  { term: <>Electrical angle, θ<sub>e</sub></>, definition: 'Position through one AC current cycle, from 0° to 360°. In this 2-pole motor, one electrical cycle turns the field one full revolution.' },
  { term: 'Wye connection', definition: 'One end of each winding meets at an internal star point N*. The other three ends are the motor leads U, V, and W.' },
  { term: 'Balanced currents', definition: 'Three equal-amplitude sine waves spaced 120° apart. At every instant they sum to 0 A, so no fourth neutral wire is needed.' },
  { term: 'Phase sequence', definition: 'The firing order of phase peaks (A–B–C for CCW, A–C–B for CW). Swapping any two leads reverses direction.' },
  { term: 'Open phase', definition: 'A fault where one supply lead breaks (I꜀ = 0). The remaining two phases carry equal and opposite current (Iᵦ = −Iₐ), collapsing rotation into a single-axis pulse.' },
];

const normalizeAngle = (angleDeg: number) => ((angleDeg % 360) + 360) % 360;
const displayAngle = (angleDeg: number) => Number(normalizeAngle(angleDeg).toFixed(2)).toString();
const displayCycleAngle = (angleDeg: number) => (
  Math.abs(angleDeg - 360) < 0.1 ? '360' : displayAngle(angleDeg)
);
const signedCurrent = (currentA: number) => (
  `${currentA > 0.04 ? '+' : ''}${Math.abs(currentA) < 0.04 ? '0.0' : currentA.toFixed(1)} A`
);
const fieldMilliTesla = (tesla: number) => `${(tesla * 1000).toFixed(1)} mT`;
const currentGlyph = (currentA: number) => (
  currentA > 0.08 ? '⊙' : currentA < -0.08 ? '⊗' : '○'
);
const currentSymbol = (currentA: number): 'current-out' | 'current-in' | 'current-zero' => (
  currentA > 0.08 ? 'current-out' : currentA < -0.08 ? 'current-in' : 'current-zero'
);

/** Clean Step 1 schematic comparing Lesson 6's 4-pole 2-phase stator with Lesson 7's 6-tooth 3-phase Wye stator. */
const ThreePhaseSetupDiagram: React.FC<{ mode: DesignPreviewMode }> = ({ mode }) => {
  const isThreePhase = mode === 'three-phase';
  const cx = 430;
  const cy = 250;
  const phaseSpecs = isThreePhase
    ? [
      { phase: 'A' as const, deg: 0, color: PHASE_COLORS.A },
      { phase: 'B' as const, deg: 120, color: PHASE_COLORS.B },
      { phase: 'C' as const, deg: 240, color: PHASE_COLORS.C },
    ]
    : [
      { phase: 'A' as const, deg: 0, color: PHASE_COLORS.A },
      { phase: 'B' as const, deg: 90, color: PHASE_COLORS.B },
    ];
  const coilRadii = isThreePhase ? [88, 105, 122, 139] : [92, 110, 128, 146];
  const toothInner = 74;
  const toothOuter = 160;
  const toothHalfW = isThreePhase ? 21 : 27;
  const coilSide = toothHalfW + 10;

  return (
    <svg
      className="three-phase-setup-diagram"
      viewBox="0 0 860 500"
      role="img"
      aria-label={isThreePhase
        ? 'Six wound M350-50A teeth fused to a circular steel back-iron ring with three-phase Wye windings A, B, and C around a permanent-magnet rotor'
        : 'Lesson 6 recap: four wound steel teeth in a circular back-iron ring driven by two isolated phases A and B'}
    >
      <defs>
        <marker id="threePhaseSetupArrowCyan" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,0 L9,4.5 L0,9 Z" fill="#67e8f9" />
        </marker>
      </defs>

      {/* Circular M350-50A steel back-iron ring (proportional 10.5 mm wall) */}
      <circle cx={cx} cy={cy} r="186" className="three-phase-setup-yoke" />
      <circle cx={cx} cy={cy} r="212" className="three-phase-setup-yoke-edge" />
      <circle cx={cx} cy={cy} r="160" className="three-phase-setup-yoke-edge" />

      {/* Wound steel teeth */}
      {phaseSpecs.map(({ phase, deg, color }) => {
        const rad = deg * Math.PI / 180;
        const ux = Math.cos(rad);
        const uy = -Math.sin(rad); // SVG +Y is downward, physics +Y is upward
        const nx = -uy;
        const ny = ux;
        return (
          <React.Fragment key={phase}>
            {[1, -1].map((poleSign) => {
              const rotDeg = poleSign > 0 ? -deg : -(deg + 180);
              return (
                <g key={`${phase}-${poleSign}`}>
                  <rect
                    x={cx + toothInner}
                    y={cy - toothHalfW}
                    width={toothOuter - toothInner + 4}
                    height={toothHalfW * 2}
                    rx="2"
                    transform={`rotate(${rotDeg} ${cx} ${cy})`}
                    className="three-phase-setup-tooth"
                  />
                  {coilRadii.map((rPx) => {
                    const px = cx + poleSign * rPx * ux;
                    const py = cy + poleSign * rPx * uy;
                    const plusX = px + coilSide * nx;
                    const plusY = py + coilSide * ny;
                    const minusX = px - coilSide * nx;
                    const minusY = py - coilSide * ny;
                    return (
                      <React.Fragment key={`${phase}-${poleSign}-${rPx}`}>
                        <circle cx={plusX} cy={plusY} r="6.4" fill="rgba(15, 23, 42, 0.85)" stroke={color} strokeWidth="2.4" />
                        <circle cx={plusX} cy={plusY} r="2.1" fill="#f8fafc" />
                        <circle cx={minusX} cy={minusY} r="6.4" fill="rgba(15, 23, 42, 0.85)" stroke={color} strokeWidth="2.4" />
                        <path
                          d={`M${minusX - 2.6} ${minusY - 2.6} L${minusX + 2.6} ${minusY + 2.6} M${minusX + 2.6} ${minusY - 2.6} L${minusX - 2.6} ${minusY + 2.6}`}
                          stroke="#f8fafc"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      </React.Fragment>
                    );
                  })}
                  <text
                    x={cx + poleSign * 186 * ux}
                    y={cy + poleSign * 186 * uy + 5}
                    fill={color}
                    fontSize="13"
                    fontWeight="900"
                    fontFamily="var(--font-mono)"
                    textAnchor="middle"
                  >
                    {phase}{poleSign > 0 ? '+' : '−'}
                  </text>
                </g>
              );
            })}
          </React.Fragment>
        );
      })}

      {/* Solid circular diametral N42 PM rotor */}
      <g className="rotating-field-motor-rotor" transform={`rotate(-18 ${cx} ${cy})`}>
        <circle cx={cx} cy={cy} r="56" />
        <path d={`M${cx - 56} ${cy} A56 56 0 0 1 ${cx} ${cy - 56} L${cx} ${cy + 56} A56 56 0 0 1 ${cx - 56} ${cy}Z`} className="is-south" />
        <path d={`M${cx} ${cy - 56} A56 56 0 0 1 ${cx + 56} ${cy} A56 56 0 0 1 ${cx} ${cy + 56}Z`} className="is-north" />
        <circle cx={cx} cy={cy} r="11" fill="#1e293b" stroke="#cbd5e1" strokeWidth="2" />
        <text x={cx - 30} y={cy + 5}>S</text>
        <text x={cx + 30} y={cy + 5}>N</text>
      </g>

      {/* Smooth rotating B cue — sized cleanly inside the bore airgap */}
      <line x1={cx} y1={cy} x2={cx + 46} y2={cy - 23} stroke="#67e8f9" strokeWidth="4" markerEnd="url(#threePhaseSetupArrowCyan)" />
      <path d={`M ${cx + 66} ${cy - 4} A 66 66 0 0 0 ${cx + 50} ${cy - 44}`} fill="none" stroke="#67e8f9" strokeWidth="2.4" strokeDasharray="4 4" markerEnd="url(#threePhaseSetupArrowCyan)" />

      {/* Compact lead count callout badge on the left */}
      <g transform="translate(24, 152)">
        <rect width="154" height="196" rx="10" fill="rgba(10, 15, 28, 0.86)" stroke="rgba(148, 163, 184, 0.28)" />
        <text x="14" y="24" fill="#94a3b8" fontSize="10" fontWeight="800" fontFamily="var(--font-mono)">
          {isThreePhase ? '3-PHASE WYE' : '2-PHASE (LESSON 6)'}
        </text>
        {isThreePhase ? (
          <>
            <line x1="16" y1="56" x2="108" y2="96" stroke={PHASE_COLORS.A} strokeWidth="3" strokeLinecap="round" />
            <line x1="16" y1="96" x2="108" y2="96" stroke={PHASE_COLORS.B} strokeWidth="3" strokeLinecap="round" />
            <line x1="16" y1="136" x2="108" y2="96" stroke={PHASE_COLORS.C} strokeWidth="3" strokeLinecap="round" />
            <circle cx="116" cy="96" r="15" fill="#111827" stroke="#e2e8f0" strokeWidth="2" />
            <text x="116" y="100" fill="#f8fafc" fontSize="11" fontWeight="900" fontFamily="var(--font-mono)" textAnchor="middle">N*</text>
            <text x="16" y="48" fill={PHASE_COLORS.A} fontSize="11" fontWeight="800" fontFamily="var(--font-mono)">U (A)</text>
            <text x="16" y="88" fill={PHASE_COLORS.B} fontSize="11" fontWeight="800" fontFamily="var(--font-mono)">V (B)</text>
            <text x="16" y="150" fill={PHASE_COLORS.C} fontSize="11" fontWeight="800" fontFamily="var(--font-mono)">W (C)</text>
            <text x="14" y="170" fill="#86efac" fontSize="11" fontWeight="800" fontFamily="var(--font-mono)">3 leads · 6 switches</text>
            <text x="14" y="185" fill="#94a3b8" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">Iₐ + Iᵦ + I꜀ = 0</text>
          </>
        ) : (
          <>
            <line x1="16" y1="62" x2="136" y2="62" stroke={PHASE_COLORS.A} strokeWidth="3" strokeLinecap="round" />
            <line x1="16" y1="118" x2="136" y2="118" stroke={PHASE_COLORS.B} strokeWidth="3" strokeLinecap="round" />
            <text x="16" y="52" fill={PHASE_COLORS.A} fontSize="11" fontWeight="800" fontFamily="var(--font-mono)">A+ ──── A−</text>
            <text x="16" y="108" fill={PHASE_COLORS.B} fontSize="11" fontWeight="800" fontFamily="var(--font-mono)">B+ ──── B−</text>
            <text x="14" y="166" fill="#fbbf24" fontSize="11" fontWeight="800" fontFamily="var(--font-mono)">4 leads · 8 switches</text>
            <text x="14" y="182" fill="#94a3b8" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">2 isolated returns</text>
          </>
        )}
      </g>

      <text x={cx} y="24" className="rotating-field-motor-geometry-title">
        {isThreePhase
          ? 'LESSON 7 · SIX WOUND TEETH + CIRCULAR BACK-IRON RING (3-PHASE WYE)'
          : 'LESSON 6 RECAP · FOUR WOUND TEETH + CIRCULAR BACK-IRON RING (2-PHASE)'}
      </text>
      <text x={cx} y="486" className="rotating-field-motor-geometry-caption">
        {isThreePhase
          ? 'PHASE A (AMBER) · 0°  PHASE B (GREEN) · 120°  PHASE C (VIOLET) · 240°'
          : 'TWO PHASES AT 90° ALREADY ROTATE SMOOTHLY · THREE-PHASE WYE REMOVES 1 LEAD & 2 SWITCHES'}
      </text>
    </svg>
  );
};

interface ThreePhaseWaveformProps {
  angleDeg: number;
  peakCurrentA: number;
  phaseACurrentA: number;
  phaseBCurrentA: number;
  phaseCCurrentA: number;
  phaseCOpen: boolean;
  direction: RotationDirection;
  onSelectAngle: (angleDeg: number) => void;
}

const ThreePhaseWaveform: React.FC<ThreePhaseWaveformProps> = ({
  angleDeg,
  peakCurrentA,
  phaseACurrentA,
  phaseBCurrentA,
  phaseCCurrentA,
  phaseCOpen,
  direction,
  onSelectAngle,
}) => {
  const width = 264;
  const height = 166;
  const margin = { top: 10, right: 16, bottom: 24, left: 32 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const xFor = (angle: number) => margin.left + (angle / 360) * plotWidth;
  const yFor = (current: number) => (
    margin.top + plotHeight / 2 - (current / MAX_PEAK_CURRENT_A) * (plotHeight * 0.44)
  );
  const angles = Array.from({ length: 145 }, (_, index) => index * 2.5);
  const phasePath = (offsetDeg: number) => angles.map((angle) => (
    `${xFor(angle)},${yFor(peakCurrentA * Math.cos((angle + offsetDeg) * Math.PI / 180))}`
  )).join(' ');
  const selectedX = xFor(Math.abs(angleDeg - 360) < 0.1 ? 360 : normalizeAngle(angleDeg));

  return (
    <div className="three-phase-waveform-wrap">
      <div className="three-phase-waveform-legend">
        <span style={{ color: PHASE_COLORS.A }}>A · {peakCurrentA} A cos θ</span>
        <span style={{ color: PHASE_COLORS.B }}>
          B · {phaseCOpen ? '−Iₐ' : direction === 1 ? 'cos(θ − 120°)' : 'cos(θ + 120°)'}
        </span>
        <span className={phaseCOpen ? 'is-open' : ''} style={{ color: PHASE_COLORS.C }}>
          C · {phaseCOpen ? 'OPEN' : direction === 1 ? 'cos(θ + 120°)' : 'cos(θ − 120°)'}
        </span>
      </div>
      <svg className="three-phase-waveform" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Three phase currents separated by 120 electrical degrees">
        <g className="three-phase-waveform-grid">
          {[-MAX_PEAK_CURRENT_A, -PEAK_CURRENT_A, 0, PEAK_CURRENT_A, MAX_PEAK_CURRENT_A].map((current) => (
            <line
              key={current}
              x1={margin.left}
              y1={yFor(current)}
              x2={width - margin.right}
              y2={yFor(current)}
              opacity={Math.abs(current) === PEAK_CURRENT_A ? 0.42 : undefined}
            />
          ))}
          {[0, 120, 240, 360].map((angle) => (
            <line key={angle} x1={xFor(angle)} y1={margin.top} x2={xFor(angle)} y2={height - margin.bottom} />
          ))}
        </g>
        <polyline className="is-a" points={phasePath(0)} />
        <polyline className="is-b" points={phaseCOpen ? phasePath(180) : phasePath(-120 * direction)} />
        {!phaseCOpen ? <polyline className="is-c" points={phasePath(120 * direction)} /> : null}
        <line className="three-phase-waveform-cursor" x1={selectedX} y1={margin.top} x2={selectedX} y2={height - margin.bottom} />
        <circle className="is-a" cx={selectedX} cy={yFor(phaseACurrentA)} r="4" />
        <circle className="is-b" cx={selectedX} cy={yFor(phaseBCurrentA)} r="4" />
        {!phaseCOpen ? <circle className="is-c" cx={selectedX} cy={yFor(phaseCCurrentA)} r="4" /> : null}
        <g className="three-phase-waveform-ticks">
          {[0, 120, 240, 360].map((angle) => (
            <text key={angle} x={xFor(angle)} y={height - 6} textAnchor={angle === 360 ? 'end' : 'middle'}>{angle}°</text>
          ))}
          <text x={margin.left - 6} y={yFor(MAX_PEAK_CURRENT_A) + 4} textAnchor="end">+16</text>
          <text x={margin.left - 6} y={yFor(PEAK_CURRENT_A) + 4} textAnchor="end">+8</text>
          <text x={margin.left - 6} y={yFor(0) + 4} textAnchor="end">0</text>
          <text x={margin.left - 6} y={yFor(-PEAK_CURRENT_A) + 4} textAnchor="end">−8</text>
          <text x={margin.left - 6} y={yFor(-MAX_PEAK_CURRENT_A) + 4} textAnchor="end">−16</text>
        </g>
        {Array.from({ length: FRAME_COUNT + 1 }, (_, index) => index * FRAME_STEP_DEG).map((angle) => (
          <rect
            key={angle}
            className="three-phase-waveform-hit"
            x={xFor(angle) - plotWidth / FRAME_COUNT / 2}
            y={margin.top}
            width={plotWidth / FRAME_COUNT}
            height={plotHeight}
            role="button"
            tabIndex={0}
            aria-label={`Show solved ${displayCycleAngle(angle)} degree frame`}
            onClick={() => onSelectAngle(angle)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') onSelectAngle(angle);
            }}
          />
        ))}
      </svg>
    </div>
  );
};

interface DriveComparisonProps {
  angleDeg: number;
  peakCurrentA: number;
  phaseACurrentA: number;
  phaseBCurrentA: number;
  phaseCCurrentA: number;
}

const DriveComparison: React.FC<DriveComparisonProps> = ({
  angleDeg,
  peakCurrentA,
  phaseACurrentA,
  phaseBCurrentA,
  phaseCCurrentA,
}) => {
  const [mode, setMode] = React.useState<DesignPreviewMode>('three-phase');
  const angleRad = normalizeAngle(angleDeg) * Math.PI / 180;
  const twoPhaseCurrentA = peakCurrentA * Math.cos(angleRad);
  const twoPhaseCurrentB = peakCurrentA * Math.sin(angleRad);
  const isTwoPhase = mode === 'two-phase';
  const leadCount = isTwoPhase ? 4 : 3;
  const switchCount = isTwoPhase ? 8 : 6;
  const pathOpacity = (currentA: number) => 0.34 + (Math.abs(currentA) / Math.max(peakCurrentA, 0.1)) * 0.66;

  return (
    <section className="three-phase-drive-comparison">
      <header>
        <div>
          <span>WHY ADD PHASE C?</span>
          <h3>Same smooth rotation, less drive hardware.</h3>
        </div>
      </header>
      <p>Lesson 6 proved two phases at 90° rotate smoothly. Three-phase Wye achieves the same constant field with one fewer lead and two fewer switches.</p>

      <div className="three-phase-comparison-tabs" role="tablist" aria-label="Compare two-phase and three-phase drives">
        <button
          type="button"
          role="tab"
          aria-selected={isTwoPhase}
          className={isTwoPhase ? 'is-active' : ''}
          onClick={() => setMode('two-phase')}
        >
          <span>2-phase</span>
          <strong>4 leads · 8 switches</strong>
          <small>Lesson 6</small>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isTwoPhase}
          className={!isTwoPhase ? 'is-active' : ''}
          onClick={() => setMode('three-phase')}
        >
          <span>3-phase Wye</span>
          <strong>3 leads · 6 switches</strong>
          <small>This lesson</small>
        </button>
      </div>

      <div className={`three-phase-comparison-topology is-${mode}`} role="tabpanel">
        <svg viewBox="0 0 320 156" role="img" aria-label={isTwoPhase
          ? 'Two isolated phase windings with four external motor leads'
          : 'Three phase windings joined at an internal Wye point with three external motor leads'}>
          {isTwoPhase ? (
            <>
              <g className="three-phase-comparison-path is-a" style={{ opacity: pathOpacity(twoPhaseCurrentA) }}>
                <path d="M 34 46 H 88 C 96 26 108 66 116 46 C 124 26 136 66 144 46 C 152 26 164 66 172 46 H 286" />
                <circle cx="30" cy="46" r="5" /><circle cx="290" cy="46" r="5" />
                <text x="17" y="28">A+</text><text x="278" y="28">A−</text>
                <text x="122" y="24">Iₐ {signedCurrent(twoPhaseCurrentA)}</text>
              </g>
              <g className="three-phase-comparison-path is-b" style={{ opacity: pathOpacity(twoPhaseCurrentB) }}>
                <path d="M 34 110 H 88 C 96 90 108 130 116 110 C 124 90 136 130 144 110 C 152 90 164 130 172 110 H 286" />
                <circle cx="30" cy="110" r="5" /><circle cx="290" cy="110" r="5" />
                <text x="17" y="138">B+</text><text x="278" y="138">B−</text>
                <text x="122" y="88">Iᵦ {signedCurrent(twoPhaseCurrentB)}</text>
              </g>
              <text className="three-phase-comparison-note" x="160" y="149" textAnchor="middle">two isolated return paths</text>
            </>
          ) : (
            <>
              <g className="three-phase-comparison-path is-a" style={{ opacity: pathOpacity(phaseACurrentA) }}>
                <path d="M 34 32 H 82 C 90 14 100 50 108 32 C 116 14 126 50 134 32 H 164 L 236 78" />
                <circle cx="30" cy="32" r="5" /><text x="17" y="16">U</text>
                <text x="80" y="20">Iₐ {signedCurrent(phaseACurrentA)}</text>
              </g>
              <g className="three-phase-comparison-path is-b" style={{ opacity: pathOpacity(phaseBCurrentA) }}>
                <path d="M 34 78 H 82 C 90 60 100 96 108 78 C 116 60 126 96 134 78 H 236" />
                <circle cx="30" cy="78" r="5" /><text x="17" y="66">V</text>
                <text x="80" y="66">Iᵦ {signedCurrent(phaseBCurrentA)}</text>
              </g>
              <g className="three-phase-comparison-path is-c" style={{ opacity: pathOpacity(phaseCCurrentA) }}>
                <path d="M 34 124 H 82 C 90 106 100 142 108 124 C 116 106 126 142 134 124 H 164 L 236 78" />
                <circle cx="30" cy="124" r="5" /><text x="17" y="146">W</text>
                <text x="80" y="112">I꜀ {signedCurrent(phaseCCurrentA)}</text>
              </g>
              <circle className="three-phase-comparison-star" cx="238" cy="78" r="16" />
              <text className="three-phase-comparison-star-label" x="238" y="82" textAnchor="middle">N*</text>
              <text className="three-phase-comparison-note" x="268" y="112" textAnchor="middle">internal</text>
              <text className="three-phase-comparison-note is-sum" x="238" y="142" textAnchor="middle">Iₐ + Iᵦ + I꜀ = 0</text>
            </>
          )}
        </svg>

        <div className="three-phase-comparison-facts">
          <article>
            <span>Motor leads</span>
            <strong>{leadCount}</strong>
            <small>{isTwoPhase ? 'A+ · A− · B+ · B−' : 'U · V · W · no neutral'}</small>
          </article>
          <article>
            <span>Power switches</span>
            <strong>{switchCount}</strong>
            <div className="three-phase-switch-count" aria-hidden="true">
              {Array.from({ length: switchCount }, (_, index) => <i key={index} />)}
            </div>
            <small>{isTwoPhase ? 'two full H-bridges' : 'one three-leg inverter'}</small>
          </article>
        </div>
      </div>
    </section>
  );
};

const WyeConnectionCard: React.FC = () => (
  <section className="three-phase-wye-card">
    <header><span>THREE EXTERNAL WIRES</span><strong>Internal Wye star point</strong></header>
    <svg
      className="three-phase-wye-diagram"
      viewBox="0 0 320 136"
      role="img"
      aria-label="Three motor phase windings connected to one internal star point with no external neutral"
    >
      <g className="three-phase-wye-labels">
        <text className="is-a" x="16" y="30">L1 → U</text>
        <text className="is-b" x="16" y="72">L2 → V</text>
        <text className="is-c" x="16" y="114">L3 → W</text>
      </g>
      <g className="three-phase-wye-paths">
        <path className="is-a" d="M 90 26 L 226 68" />
        <path className="is-b" d="M 90 68 L 226 68" />
        <path className="is-c" d="M 90 110 L 226 68" />
      </g>
      <circle className="three-phase-wye-node" cx="238" cy="68" r="20" />
      <text className="three-phase-wye-node-label" x="238" y="73" textAnchor="middle">N*</text>
    </svg>
    <p><strong>N*</strong> stays sealed inside the stator. Balanced current leaving one lead returns through the other two:</p>
    <code>I<sub>A</sub> + I<sub>B</sub> + I<sub>C</sub> = 0</code>
  </section>
);

export const LearningLessonEightThreePhaseMotor: React.FC<LearningLessonEightThreePhaseMotorProps> = ({
  onBackToCatalog,
  onBackHome,
  stage = 'design',
  onStageChange,
  onHeaderProgressChange,
}) => {
  const lessonStage: 'design' | 'solve' = stage === 'design' ? 'design' : 'solve';
  const [geometry, setGeometry] = React.useState<ThreePhaseMotorFrameData | null>(null);
  const [sweeps, setSweeps] = React.useState<Record<string, ThreePhaseMotorSweepData>>({});
  const lastSolvedByModeRef = React.useRef<Partial<Record<ThreePhaseMotorFieldComponent, ThreePhaseMotorSweepData>>>({});
  const [fieldMode, setFieldMode] = React.useState<ThreePhaseMotorFieldComponent>('combined');
  const [peakCurrentA, setPeakCurrentA] = React.useState<number>(PEAK_CURRENT_A);
  const [frameIndex, setFrameIndex] = React.useState(0);
  const [direction, setDirection] = useLessonSessionState<RotationDirection>(
    LESSON_ID, 'direction', 1, (value) => value === 1 || value === -1,
  );
  const [designPreviewMode, setDesignPreviewMode] = React.useState<DesignPreviewMode>('three-phase');
  const [designCanvasView, setDesignCanvasView] = React.useState<CanvasView>('2d');
  const [predictionId, setPredictionId] = useLessonSessionState<string | null>(
    LESSON_ID, 'prediction', null, (value) => value === null || typeof value === 'string',
  );
  const [playing, setPlaying] = React.useState(false);
  const [, setPlaySteps] = React.useState(0);
  const [cycleCompleteNow, setCycleComplete] = useLessonSessionState(LESSON_ID, 'cycleComplete', false);
  const [inspectedOpenPhaseNow, setInspectedOpenPhase] = useLessonSessionState(LESSON_ID, 'inspectedOpenPhase', false);
  const [reversedSequenceNow, setReversedSequence] = useLessonSessionState(LESSON_ID, 'reversedSequence', false);
  const [busyMode, setBusyMode] = React.useState<ThreePhaseMotorFieldComponent | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [showFieldLines, setShowFieldLines] = React.useState(true);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showStator, setShowStator] = React.useState(true);
  const [showPmRotor, setShowPmRotor] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [feaOnly, setFeaOnly] = React.useState(false);
  const [canvasView, setCanvasView] = React.useState<CanvasView>('2d');
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const lessonComplete = isLessonComplete(LESSON_ID);
  const [quizOpen, setQuizOpen] = React.useState(false);
  const [solvePart, setSolvePart] = React.useState<'spin' | 'stress'>(() => (lessonComplete ? 'stress' : 'spin'));
  const prevCycleCompleteRef = React.useRef(lessonComplete);
  const [quizPassed, setQuizPassed] = React.useState(() => lessonComplete);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const geometryRequest = React.useRef<Promise<void> | null>(null);
  const amplitudeSolveGenRef = React.useRef(0);
  const solveClient = useLessonSolveClient();
  const cycleComplete = lessonComplete || cycleCompleteNow;
  const inspectedOpenPhase = lessonComplete || inspectedOpenPhaseNow;
  const reversedSequence = lessonComplete || reversedSequenceNow;

  const exactSweep = sweeps[sweepKeyOf(fieldMode, direction, peakCurrentA)] ?? null;
  const activeSweep = exactSweep ?? lastSolvedByModeRef.current[fieldMode] ?? null;
  const labReady = Object.keys(sweeps).length > 0;
  const frames = activeSweep?.frames ?? [];
  const lookupIndex = frames.length ? frameIndex % frames.length : 0;
  const solvedFrame = frames[lookupIndex] ?? null;
  const displayFrame = solvedFrame ?? geometry;
  const electricalAngle = frames.length && frameIndex === frames.length
    ? 360
    : solvedFrame?.electrical_angle_deg ?? 0;
  const phaseCOpen = fieldMode === 'open_c';
  const labComplete = cycleComplete && inspectedOpenPhase && reversedSequence;
  const sequenceLabel = direction === 1 ? 'A–B–C' : 'A–C–B';
  const isStatorOnlyMode = fieldMode === 'stator' || fieldMode === 'phase_a' || fieldMode === 'phase_b' || fieldMode === 'phase_c';
  const rotorMagnetActive = !isStatorOnlyMode;

  const storeSweep = React.useCallback((
    mode: ThreePhaseMotorFieldComponent,
    dir: RotationDirection,
    peakA: number,
    result: ThreePhaseMotorSweepData,
  ) => {
    lastSolvedByModeRef.current[mode] = result;
    setSweeps((previous) => ({
      ...previous,
      [sweepKeyOf(mode, dir, peakA)]: result,
    }));
  }, []);

  React.useEffect(() => {
    if (stage === 'mesh') onStageChange?.('solve');
  }, [onStageChange, stage]);

  React.useEffect(() => {
    if (quizPassed) setLessonComplete(LESSON_ID, true);
  }, [quizPassed, setLessonComplete]);

  React.useEffect(() => {
    if (cycleComplete && !prevCycleCompleteRef.current) {
      setSolvePart('stress');
    }
    prevCycleCompleteRef.current = cycleComplete;
  }, [cycleComplete]);

  const loadGeometry = React.useCallback(() => {
    if (geometry || geometryRequest.current) return geometryRequest.current;
    const request = solveClient.fetchThreePhaseMotorGeometry()
      .then(setGeometry)
      .catch((geometryError) => {
        setError(geometryError instanceof Error ? geometryError.message : 'The three-phase geometry failed to load.');
      })
      .finally(() => {
        geometryRequest.current = null;
      });
    geometryRequest.current = request;
    return request;
  }, [geometry, solveClient]);

  React.useEffect(() => {
    void loadGeometry();
  }, [loadGeometry]);

  React.useEffect(() => {
    if (!playing || !frames.length) return undefined;
    const timer = window.setInterval(() => {
      setFrameIndex((previous) => (previous >= frames.length ? 1 : previous + 1));
      setPlaySteps((previous) => {
        const next = previous + 1;
        if (next >= frames.length) {
          if (!phaseCOpen) setCycleComplete(true);
          setPlaying(false);
        }
        return next;
      });
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [frames.length, phaseCOpen, playing, setCycleComplete]);

  const loadSweep = React.useCallback(async (
    mode: ThreePhaseMotorFieldComponent,
    options: { autoPlay?: boolean; direction?: RotationDirection; peakA?: number } = {},
  ) => {
    const nextDirection = options.direction ?? direction;
    const nextPeakA = options.peakA ?? peakCurrentA;
    const key = sweepKeyOf(mode, nextDirection, nextPeakA);
    setPlaying(false);
    setError(null);
    const cached = sweeps[key];
    if (cached) {
      lastSolvedByModeRef.current[mode] = cached;
      setFieldMode(mode);
      setDirection(nextDirection);
      if (mode === 'open_c') setInspectedOpenPhase(true);
      if (options.autoPlay || nextDirection !== direction) setFrameIndex(0);
      if (options.autoPlay) {
        setPlaySteps(0);
        setPlaying(true);
      }
      return true;
    }
    if (busyMode) return false;
    setBusyMode(mode);
    try {
      const result = await solveClient.fetchThreePhaseMotorSweep(
        nextPeakA,
        mode,
        mode === 'open_c' || nextDirection === 1 ? 'forward' : 'reverse',
      );
      if (result.frames.length !== FRAME_COUNT || result.field_component !== mode) {
        throw new Error(`The solver did not return the complete ${mode} field cycle.`);
      }
      storeSweep(mode, nextDirection, nextPeakA, result);
      if (!geometry && result.frames[0]) setGeometry(result.frames[0]);
      setFieldMode(mode);
      setDirection(nextDirection);
      if (options.autoPlay || nextDirection !== direction) setFrameIndex(0);
      if (mode === 'open_c') setInspectedOpenPhase(true);
      if (options.autoPlay) {
        setPlaySteps(0);
        setPlaying(true);
      }
      return true;
    } catch (solveError) {
      setError(solveError instanceof Error ? solveError.message : 'The three-phase FEA sweep failed.');
      return false;
    } finally {
      setBusyMode(null);
    }
  }, [busyMode, direction, geometry, peakCurrentA, setDirection, setInspectedOpenPhase, solveClient, storeSweep, sweeps]);

  // Debounced solve whenever peak current changes in the lab so dragging stays smooth.
  React.useEffect(() => {
    if (lessonStage !== 'solve' || !labReady) return undefined;
    const key = sweepKeyOf(fieldMode, direction, peakCurrentA);
    if (sweeps[key]) {
      lastSolvedByModeRef.current[fieldMode] = sweeps[key];
      return undefined;
    }
    const gen = ++amplitudeSolveGenRef.current;
    const timer = window.setTimeout(() => {
      setBusyMode(fieldMode);
      setError(null);
      void solveClient.fetchThreePhaseMotorSweep(
        peakCurrentA,
        fieldMode,
        fieldMode === 'open_c' || direction === 1 ? 'forward' : 'reverse',
      )
        .then((result) => {
          if (result.frames.length !== FRAME_COUNT) return;
          storeSweep(fieldMode, direction, peakCurrentA, result);
        })
        .catch((solveError) => {
          if (amplitudeSolveGenRef.current === gen) {
            setError(solveError instanceof Error ? solveError.message : 'The three-phase FEA sweep failed.');
          }
        })
        .finally(() => {
          if (amplitudeSolveGenRef.current === gen) {
            setBusyMode(null);
          }
        });
    }, 160);
    return () => window.clearTimeout(timer);
  }, [direction, fieldMode, labReady, lessonStage, peakCurrentA, solveClient, storeSweep, sweeps]);

  const enterLab = React.useCallback(() => {
    setQuizOpen(false);
    setSolvePart('spin');
    onStageChange?.('solve');
    void loadGeometry();
    void loadSweep('combined', { autoPlay: true });
  }, [loadGeometry, loadSweep, onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, enterLab);

  const selectFrame = (nextIndex: number) => {
    if (!frames.length) return;
    setPlaying(false);
    if (nextIndex < 0) setFrameIndex(frames.length - 1);
    else if (nextIndex > frames.length) setFrameIndex(1);
    else setFrameIndex(nextIndex);
  };

  const selectAngle = (angleDeg: number) => {
    if (!frames.length) return;
    setPlaying(false);
    if (Math.abs(angleDeg - 360) < 0.1) {
      setFrameIndex(frames.length);
      return;
    }
    const target = normalizeAngle(angleDeg);
    let bestIndex = 0;
    let bestDiff = 360;
    frames.forEach((frame, index) => {
      const diff = Math.abs(((normalizeAngle(frame.electrical_angle_deg) - target + 180) % 360) - 180);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIndex = index;
      }
    });
    setFrameIndex(bestIndex);
  };

  const playCycle = () => {
    if (!frames.length) return;
    setFrameIndex(0);
    setPlaySteps(0);
    setPlaying(true);
  };

  const swapTwoPhases = async () => {
    const swapped = await loadSweep(phaseCOpen ? 'combined' : fieldMode, { direction: direction === 1 ? -1 : 1 });
    if (swapped) setReversedSequence(true);
  };

  const updatePeakCurrent = (nextValue: number) => {
    const clamped = Math.max(MIN_PEAK_CURRENT_A, Math.min(MAX_PEAK_CURRENT_A, Math.round(nextValue)));
    setPlaying(false);
    setPeakCurrentA(clamped);
  };

  const advanceDriveChecks = () => {
    if (!cycleComplete) {
      playCycle();
      return;
    }
    if (!inspectedOpenPhase) {
      void loadSweep('open_c');
      return;
    }
    if (phaseCOpen) {
      void loadSweep('combined');
      return;
    }
    if (!reversedSequence) void swapTwoPhases();
  };

  const driveCheckActionLabel = playing && !cycleComplete
    ? 'Playing cycle…'
    : !cycleComplete
      ? 'Play balanced cycle'
      : !inspectedOpenPhase
        ? 'Open Phase C'
        : phaseCOpen
          ? 'Restore Phase C'
          : 'Swap B/C to reverse';

  // Map raw solver regions onto dual-tone M350-50A steel poles + circular back-iron
  // and consistent Phase A (amber), B (green), C (violet) coils.
  const renderFrame = React.useMemo(() => {
    if (!displayFrame) return null;
    const hideRotorDisk = !rotorMagnetActive || !showPmRotor;
    const hideStatorSteel = !showStator;
    return {
      ...displayFrame,
      regions: displayFrame.regions.map((region) => {
        if (hideRotorDisk && region === 'three_phase_rotor_magnet') return 'air';
        if (region === 'three_phase_rotor_magnet') return 'rotor_core';
        if (
          hideStatorSteel
          && (region === 'three_phase_stator_pole' || region === 'three_phase_stator_yoke' || region.startsWith('phase_'))
        ) {
          return 'air';
        }
        if (region === 'three_phase_stator_pole') return 'motor_stator_pole';
        if (region === 'three_phase_stator_yoke') return 'motor_stator_yoke';
        if (region.startsWith('phase_a')) {
          if (fieldMode === 'phase_b' || fieldMode === 'phase_c' || fieldMode === 'rotor') return 'air';
          return 'slot_winding_a';
        }
        if (region.startsWith('phase_b')) {
          if (fieldMode === 'phase_a' || fieldMode === 'phase_c' || fieldMode === 'rotor') return 'air';
          return 'slot_winding_b';
        }
        if (region.startsWith('phase_c')) {
          if (fieldMode === 'phase_a' || fieldMode === 'phase_b' || fieldMode === 'rotor') return 'air';
          return 'slot_winding_c';
        }
        return region;
      }),
    };
  }, [displayFrame, fieldMode, rotorMagnetActive, showPmRotor, showStator]);

  // Crisp world-scaled geometric ⊙ / ⊗ / ○ markers centered in all 48 copper wires
  // hugging the 6 stator teeth (matches Lesson 6's exact visual grammar).
  const coilMarkers: MeshViewerPointLabel[] = React.useMemo(() => {
    if (!displayFrame || !showStator || fieldMode === 'rotor') return [];
    const radii = displayFrame.coil_radii_mm && displayFrame.coil_radii_mm.length > 0
      ? displayFrame.coil_radii_mm
      : DEFAULT_COIL_RADII_MM;
    const side = displayFrame.coil_side_mm;
    const radius = Math.max(0.9, displayFrame.coil_radius_mm || 1.05);
    const activePhases = {
      A: fieldMode !== 'phase_b' && fieldMode !== 'phase_c',
      B: fieldMode !== 'phase_a' && fieldMode !== 'phase_c',
      C: fieldMode !== 'phase_a' && fieldMode !== 'phase_b',
    };
    const currents = {
      A: activePhases.A ? displayFrame.phase_a_current_a : 0,
      B: activePhases.B ? displayFrame.phase_b_current_a : 0,
      C: activePhases.C && !displayFrame.phase_c_open ? displayFrame.phase_c_current_a : 0,
    };
    const axes: Array<{ phase: 'A' | 'B' | 'C'; deg: number }> = [
      { phase: 'A', deg: 0 },
      { phase: 'B', deg: 120 },
      { phase: 'C', deg: 240 },
    ];
    const makeCoil = (xMm: number, yMm: number, currentA: number, phaseName: string): MeshViewerPointLabel => ({
      xMm,
      yMm,
      label: `${phaseName} ${currentGlyph(currentA)}`,
      tone: 'neutral',
      showBadge: false,
      symbol: currentSymbol(currentA),
      symbolRadiusMm: radius,
    });
    const markers: MeshViewerPointLabel[] = [];
    for (const { phase, deg } of axes) {
      if (!activePhases[phase]) continue;
      const rad = deg * Math.PI / 180;
      const ux = Math.cos(rad);
      const uy = Math.sin(rad);
      const nx = -uy;
      const ny = ux;
      const currentA = currents[phase];
      for (const poleSign of [-1, 1]) {
        for (const rMm of radii) {
          markers.push(
            makeCoil(poleSign * rMm * ux + side * nx, poleSign * rMm * uy + side * ny, currentA, `Phase ${phase}`),
            makeCoil(poleSign * rMm * ux - side * nx, poleSign * rMm * uy - side * ny, -currentA, `Phase ${phase}`),
          );
        }
      }
    }
    return markers;
  }, [displayFrame, fieldMode, showStator]);

  const boreSpreadPct = React.useMemo(() => {
    if (!isStatorOnlyMode || fieldMode !== 'stator' || !frames.length) return null;
    const values = frames
      .map((frame) => frame.metrics?.center_b_t)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (values.length < 2) return null;
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    if (mean <= 1e-6) return null;
    return ((Math.max(...values) - Math.min(...values)) / mean) * 100;
  }, [fieldMode, frames, isStatorOnlyMode]);

  const statorVector = React.useMemo(() => {
    if (!displayFrame || fieldMode === 'rotor') return { mag: 0, angleDeg: 0 };
    const ia = fieldMode === 'phase_b' || fieldMode === 'phase_c' ? 0 : displayFrame.phase_a_current_a;
    const ib = fieldMode === 'phase_a' || fieldMode === 'phase_c' ? 0 : displayFrame.phase_b_current_a;
    const ic = fieldMode === 'phase_a' || fieldMode === 'phase_b' || displayFrame.phase_c_open ? 0 : displayFrame.phase_c_current_a;
    const vx = ia + ib * Math.cos(2 * Math.PI / 3) + ic * Math.cos(4 * Math.PI / 3);
    const vy = ib * Math.sin(2 * Math.PI / 3) + ic * Math.sin(4 * Math.PI / 3);
    return {
      mag: Math.hypot(vx, vy),
      angleDeg: (Math.atan2(vy, vx) * 180 / Math.PI + 360) % 360,
    };
  }, [displayFrame, fieldMode]);

  const directionVectors: MeshViewerDirectionVector[] = React.useMemo(() => {
    if (!solvedFrame) return [];
    const vectors: MeshViewerDirectionVector[] = [];

    if (isStatorOnlyMode) {
      const centerB = solvedFrame.metrics?.center_b_t ?? 0;
      const centerAngle = solvedFrame.metrics?.center_field_angle_deg ?? solvedFrame.field_target_angle_deg;
      if (centerB >= 0.004) {
        const rad = centerAngle * Math.PI / 180;
        const lenMm = Math.min(13.2, (centerB / REFERENCE_STATOR_B_AT_8A_T) * REFERENCE_VECTOR_LENGTH_MM);
        const vx = lenMm * Math.cos(rad);
        const vy = lenMm * Math.sin(rad);
        const nx = -Math.sin(rad);
        const ny = Math.cos(rad);
        const palette = fieldMode === 'phase_a'
          ? { colorStart: PHASE_COLORS.A, colorEnd: PHASE_COLORS.A, labelColor: PHASE_COLORS.A, prefix: 'Bₐ' }
          : fieldMode === 'phase_b'
            ? { colorStart: PHASE_COLORS.B, colorEnd: PHASE_COLORS.B, labelColor: PHASE_COLORS.B, prefix: 'Bᵦ' }
            : fieldMode === 'phase_c'
              ? { colorStart: PHASE_COLORS.C, colorEnd: PHASE_COLORS.C, labelColor: PHASE_COLORS.C, prefix: 'B꜀' }
              : { colorStart: RESULTANT_FIELD_COLOR, colorEnd: RESULTANT_FIELD_COLOR, labelColor: RESULTANT_FIELD_COLOR, prefix: 'B' };
        vectors.push({
          x1Mm: 0,
          y1Mm: 0,
          x2Mm: vx,
          y2Mm: vy,
          label: `${palette.prefix} ${fieldMilliTesla(centerB)}`,
          labelXmm: vx * 0.55 + nx * 3.8,
          labelYmm: vy * 0.55 + ny * 3.4,
          tone: 'cyan',
          strokeScale: 0.72,
          colorStart: palette.colorStart,
          colorEnd: palette.colorEnd,
          labelColor: palette.labelColor,
          ...(fieldMode === 'stator' ? { orbitGuideRadiusMm: lenMm } : {}),
        });
      }
      return vectors;
    }

    const rotorRad = solvedFrame.rotor_angle_deg * Math.PI / 180;
    const rotorLen = solvedFrame.rotor_radius_mm * 1.06;
    const trailSign = direction === 1 ? -1 : 1;

    if (fieldMode === 'rotor') {
      vectors.push({
        x1Mm: 0,
        y1Mm: 0,
        x2Mm: rotorLen * Math.cos(rotorRad),
        y2Mm: rotorLen * Math.sin(rotorRad),
        label: 'PM field',
        tone: 'amber',
        strokeScale: 0.76,
      });
      return vectors;
    }

    if (statorVector.mag > 0.08) {
      const targetRad = solvedFrame.field_target_angle_deg * Math.PI / 180;
      const targetLen = phaseCOpen
        ? Math.min(18.5, Math.max(4.5, (statorVector.mag / 12) * 16.5))
        : 16.8;
      const tx = targetLen * Math.cos(targetRad);
      const ty = targetLen * Math.sin(targetRad);
      vectors.push({
        x1Mm: 0,
        y1Mm: 0,
        x2Mm: tx,
        y2Mm: ty,
        label: phaseCOpen ? 'pulsing B' : 'B target',
        labelXmm: tx * 0.72 + trailSign * Math.sin(targetRad) * 4.0,
        labelYmm: ty * 0.72 - trailSign * Math.cos(targetRad) * 4.0,
        tone: phaseCOpen ? 'amber' : 'cyan',
        colorStart: phaseCOpen ? FAULT_FIELD_COLOR : RESULTANT_FIELD_COLOR,
        colorEnd: phaseCOpen ? FAULT_FIELD_COLOR : RESULTANT_FIELD_COLOR,
        labelColor: phaseCOpen ? FAULT_FIELD_COLOR : RESULTANT_FIELD_COLOR,
        strokeScale: 0.74,
      });
    }

    if (showPmRotor) {
      const rx = rotorLen * Math.cos(rotorRad);
      const ry = rotorLen * Math.sin(rotorRad);
      vectors.push({
        x1Mm: 0,
        y1Mm: 0,
        x2Mm: rx,
        y2Mm: ry,
        label: 'PM rotor',
        labelXmm: rx * 0.54 - trailSign * Math.sin(rotorRad) * 3.6,
        labelYmm: ry * 0.54 + trailSign * Math.cos(rotorRad) * 3.6,
        tone: 'amber',
        strokeScale: 0.68,
      });
    }
    return vectors;
  }, [direction, fieldMode, isStatorOnlyMode, phaseCOpen, showPmRotor, solvedFrame, statorVector.mag]);

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => [
    {
      id: 'connect',
      label: 'Connect wye',
      complete: lessonStage !== 'design',
      available: true,
    },
    {
      id: 'spin',
      label: 'Spin field',
      complete: cycleComplete,
      available: true,
    },
    {
      id: 'stress',
      label: 'Stress drive',
      complete: labComplete,
      available: cycleComplete,
    },
    {
      id: 'check',
      label: 'Check',
      complete: quizPassed,
      available: labComplete,
    },
  ], [cycleComplete, labComplete, lessonStage, quizPassed]);

  const currentStepId: ThreePhaseStepId = quizOpen
    ? 'check'
    : lessonStage === 'design'
      ? 'connect'
      : solvePart;

  const handleHeaderStepSelect = React.useCallback((stepId: string) => {
    setPlaying(false);
    if (stepId === 'connect') {
      setQuizOpen(false);
      onStageChange?.('design');
      return;
    }
    if (stepId === 'spin') {
      setQuizOpen(false);
      setSolvePart('spin');
      if (labReady) onStageChange?.('solve');
      else enterLab();
      return;
    }
    if (stepId === 'stress' && cycleComplete) {
      setQuizOpen(false);
      setSolvePart('stress');
      onStageChange?.('solve');
      return;
    }
    if (stepId === 'check' && labComplete) setQuizOpen(true);
  }, [cycleComplete, enterLab, labComplete, labReady, onStageChange]);

  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    lessonNumber: 7,
    lessonCount: 22,
    title: 'Three Wires, One Rotating Field',
    currentStepId,
    steps: progressSteps,
    onStepSelect: handleHeaderStepSelect,
  }), [currentStepId, handleHeaderStepSelect, progressSteps]);

  React.useEffect(() => {
    onHeaderProgressChange?.(headerProgress);
  }, [headerProgress, onHeaderProgressChange]);

  const currentStepLabel = progressSteps.find((item) => item.id === currentStepId)?.label ?? '';
  const goalCard = (
    <LessonGoal
      step={Math.max(1, progressSteps.findIndex((item) => item.id === currentStepId) + 1)}
      total={progressSteps.length}
      title={STEP_GOALS[currentStepId].title}
      detail={STEP_GOALS[currentStepId].detail}
    />
  );

  const renderViewDock = (unsolved: boolean) => {
    const threeD = !unsolved && canvasView === '3d';
    const twoDOnlyTitle = (title: string) => (threeD ? 'Switch to the 2D view to change this' : title);
    return (
      <LessonDock
        tabs={[
          { id: '2d', label: '2D' },
          { id: '3d', label: '3D', disabled: unsolved, title: unsolved ? 'Solve the field first' : '3D view of the six-tooth circular-back-iron motor' },
        ]}
        tab={threeD ? '3d' : '2d'}
        onTab={setCanvasView}
        feaOnly={{ on: feaOnly, onChange: setFeaOnly, twoDId: '2d', disabled: unsolved }}
        end={threeD ? null : <span ref={setZoomSlot} />}
      >
        <LessonDockGroup label="Show">
          <LessonDockToggle
            pressed={showFieldLines}
            onChange={setShowFieldLines}
            disabled={unsolved || threeD}
            title={twoDOnlyTitle('Magnetic flux lines')}
          >
            Field lines
          </LessonDockToggle>
          <LessonDockToggle
            pressed={showFluxDensity}
            onChange={setShowFluxDensity}
            disabled={unsolved}
            title="Color by magnetic flux density |B| (0–2.0 T)"
          >
            Flux |B|
          </LessonDockToggle>
          <LessonDockToggle
            pressed={showStator}
            onChange={setShowStator}
            disabled={unsolved}
            title="Show or hide the M350-50A stator teeth, back-iron ring, and coils"
          >
            Stator
          </LessonDockToggle>
          <LessonDockToggle
            pressed={showPmRotor}
            onChange={setShowPmRotor}
            disabled={unsolved}
            title="Show or hide the circular N42 PM rotor"
          >
            PM rotor
          </LessonDockToggle>
          <LessonDockToggle
            pressed={showMesh}
            onChange={setShowMesh}
            disabled={unsolved || threeD}
            title={twoDOnlyTitle('Show the finite-element triangle mesh')}
          >
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
      </LessonDock>
    );
  };

  const renderSolveCanvas = () => {
    const solved = Boolean(solvedFrame);
    if (!renderFrame || !displayFrame) {
      return (
        <LessonLabCanvas className="three-phase-viewer">
          <LessonLabViewport label="Six-tooth three-phase PM motor" hint="Solving" className="is-centered">
            <div className="rotating-field-solving-indicator"><i /> Solving the six-tooth back-iron motor…</div>
          </LessonLabViewport>
          {renderViewDock(true)}
        </LessonLabCanvas>
      );
    }
    const sourceLabel = phaseCOpen
      ? 'Open Phase C · single-phase fault'
      : FIELD_MODES.find((item) => item.mode === fieldMode)?.label ?? 'Combined';
    return (
      <LessonLabCanvas className="three-phase-viewer">
        <LessonLabViewport
          label={`Six-tooth PM motor · ${sourceLabel.toLowerCase()}`}
          hint={solved ? `θe = ${displayCycleAngle(electricalAngle)}° · ${phaseCOpen ? 'single-phasing' : sequenceLabel}` : 'Solving…'}
        >
          {solved && canvasView === '3d' ? (
            <div className="three-phase-three-viewport">
              <ThreePhaseMotor3D
                frameData={displayFrame}
                fieldMode={fieldMode}
                showFieldIntensity={showFluxDensity}
                fieldIntensityRange={MOTOR_FLUX_DENSITY_RANGE}
                showStator={showStator}
                showRotor={showPmRotor}
                playing={playing}
              />
            </div>
          ) : (
            <MeshViewer
              overlaysHidden={feaOnly}
              meshData={renderFrame}
              embedded
              compactEmbedded
              toolbarMode="zoom-only"
              zoomControlsSlot={zoomSlot}
              showMeshEdges={showMesh || !solved}
              showFieldIntensity={solved && showFluxDensity}
              fieldIntensityRange={MOTOR_FLUX_DENSITY_RANGE}
              smoothFieldIntensity
              fieldLinesVisible={solved && showFieldLines}
              animateFieldArrows={solved && playing && showFieldLines}
              viewportPanEnabled={false}
              // Playing swaps the solved frame many times a second: the zoom the reader chose stays.
              preserveViewportOnMeshChange
              pointLabels={coilMarkers}
              directionVectors={solved ? directionVectors : []}
              dipoleMarkers={showPmRotor ? [{
                xMm: 0,
                yMm: 0,
                angleDeg: displayFrame.rotor_angle_deg,
                lengthMm: displayFrame.rotor_radius_mm * 2,
                thicknessMm: displayFrame.rotor_radius_mm * 2,
                shape: 'disc',
                rotorRadiusMm: displayFrame.rotor_radius_mm,
                outlineOnly: isStatorOnlyMode,
                animateTorque: solved && !isStatorOnlyMode && !phaseCOpen && fieldMode !== 'rotor',
                torqueDirection: direction === 1 ? 'ccw' : 'cw',
              }] : []}
            />
          )}
        </LessonLabViewport>
        {renderViewDock(!solved)}
      </LessonLabCanvas>
    );
  };

  const termsBox = (
    <details className="lesson-lab-details">
      <summary>Reference · Terms ({LESSON_TERMS.length})</summary>
      <div className="lesson-lab-details-body">
        <LessonTerms terms={LESSON_TERMS} />
      </div>
    </details>
  );
  const selectedPrediction = CONNECT_PREDICTIONS.find((item) => item.id === predictionId) ?? null;

  const inspectPanel = lessonStage === 'design' && !quizOpen ? (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Internal Wye star point"
      summary="Compare Lesson 6's four-wire two-phase drive with three-phase Wye before energizing the six-tooth FEA motor."
      label="Wye connection and lesson steps"
    >
      <WyeConnectionCard />
      <section className="lesson-lab-card three-phase-pole-order-card" aria-label="Stator layout">
        <h3>Six wound teeth · circular back-iron</h3>
        <strong>A+ · C− · B+ · A− · C+ · B−</strong>
        <p>Three opposing tooth pairs fused into one circular M350-50A back-iron ring create a clean two-pole rotating field.</p>
      </section>
      {termsBox}
    </LessonLabPanel>
  ) : (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title={!solvedFrame
        ? 'Solving three-phase FEA…'
        : phaseCOpen
          ? 'Open Phase C fault'
          : isStatorOnlyMode
            ? 'Three-phase stator field'
            : 'Three-phase PM chase'}
      summary={!solvedFrame
        ? `Solving ${FRAME_COUNT} electrical angles on the six-tooth circular-back-iron mesh.`
        : phaseCOpen
          ? 'I꜀ = 0 forces Iᵦ = −Iₐ, collapsing the smooth circle into a single-axis pulse.'
          : 'Three 120°-shifted currents keep the field smooth while summing to 0 A.'}
      label="Solved three-phase measurements"
      scrollTopKey={`${fieldMode}:${direction}`}
    >
      {busyMode ? (
        <section className="lesson-lab-card three-phase-solve-status" aria-live="polite">
          <div className="rotating-field-solving-indicator">
            <i /> {busyMode === 'open_c' ? 'Solving Open Phase C fault…' : `Solving ${FRAME_COUNT} FEA frames…`}
          </div>
        </section>
      ) : null}

      {solvedFrame ? (
        <section className="three-phase-results">
          <div className="learning-metric-list">
            <div className="learning-metric-row">
              <span>Electrical angle θ<sub>e</sub></span>
              <strong>{displayCycleAngle(electricalAngle)}°</strong>
            </div>
            <div className="learning-metric-row">
              <span>{phaseCOpen ? 'Pulsating axis' : 'Field target direction'}</span>
              <strong>
                {phaseCOpen && statorVector.mag <= 0.08
                  ? '0 mT (collapses)'
                  : `${displayAngle(solvedFrame.field_target_angle_deg)}°`}
              </strong>
            </div>
            {!isStatorOnlyMode ? (
              <>
                <div className="learning-metric-row">
                  <span>PM rotor direction</span>
                  <strong>{displayAngle(solvedFrame.rotor_angle_deg)}°</strong>
                </div>
                <div className="learning-metric-row">
                  <span>Torque angle δ</span>
                  <strong>
                    {phaseCOpen
                      ? 'stalled (pulsing)'
                      : fieldMode === 'rotor'
                        ? '0.0°'
                        : `${Math.abs(solvedFrame.torque_angle_deg).toFixed(1)}°`}
                  </strong>
                </div>
              </>
            ) : (
              <>
                <div className="learning-metric-row">
                  <span>|B| at bore center</span>
                  <strong>{fieldMilliTesla(solvedFrame.metrics?.center_b_t ?? 0)}</strong>
                </div>
                {boreSpreadPct !== null ? (
                  <div className="learning-metric-row">
                    <span>|B| spread over 360°</span>
                    <strong>{boreSpreadPct.toFixed(2)}%</strong>
                  </div>
                ) : null}
              </>
            )}
            <div className="learning-metric-row">
              <span style={{ color: PHASE_COLORS.A }}>Phase A ({peakCurrentA} A pk)</span>
              <strong style={{ color: PHASE_COLORS.A }}>{signedCurrent(solvedFrame.phase_a_current_a)}</strong>
            </div>
            <div className="learning-metric-row">
              <span style={{ color: PHASE_COLORS.B }}>Phase B ({peakCurrentA} A pk)</span>
              <strong style={{ color: PHASE_COLORS.B }}>{signedCurrent(solvedFrame.phase_b_current_a)}</strong>
            </div>
            <div className="learning-metric-row">
              <span style={{ color: PHASE_COLORS.C }}>Phase C {phaseCOpen ? '(OPEN)' : `(${peakCurrentA} A pk)`}</span>
              <strong style={{ color: phaseCOpen ? '#f87171' : PHASE_COLORS.C }}>
                {phaseCOpen ? 'OPEN' : signedCurrent(solvedFrame.phase_c_current_a)}
              </strong>
            </div>
            <div className="learning-metric-row is-balance">
              <span>Sum I<sub>A</sub> + I<sub>B</sub> + I<sub>C</sub></span>
              <strong>{signedCurrent(solvedFrame.phase_current_sum_a)}</strong>
            </div>
          </div>

          <ThreePhaseWaveform
            angleDeg={electricalAngle}
            peakCurrentA={peakCurrentA}
            phaseACurrentA={solvedFrame.phase_a_current_a}
            phaseBCurrentA={solvedFrame.phase_b_current_a}
            phaseCCurrentA={solvedFrame.phase_c_current_a}
            phaseCOpen={phaseCOpen}
            direction={direction}
            onSelectAngle={selectAngle}
          />

          {!phaseCOpen ? (
            <details className="lesson-lab-details">
              <summary>Why add Phase C? · 2-phase vs. 3-phase</summary>
              <div className="lesson-lab-details-body">
                <DriveComparison
                  angleDeg={electricalAngle}
                  peakCurrentA={peakCurrentA}
                  phaseACurrentA={solvedFrame.phase_a_current_a}
                  phaseBCurrentA={solvedFrame.phase_b_current_a}
                  phaseCCurrentA={solvedFrame.phase_c_current_a}
                />
              </div>
            </details>
          ) : (
            <section className="lesson-lab-card three-phase-fault-explain">
              <h3>Single-phasing fault (Open C)</h3>
              <p className="lesson-lab-note">
                With wire W disconnected, current entering U must leave directly through V (I<sub>B</sub> = −I<sub>A</sub>).
                At θ<sub>e</sub> = 90° and 270°, both currents hit zero and the stator field vanishes instead of rotating smoothly.
              </p>
            </section>
          )}
        </section>
      ) : null}

      {labReady ? (
        <section className="lesson-lab-card three-phase-drive-checks" aria-label="Practical drive checks">
          <h3>Drive checks</h3>
          <div className="rotating-field-checklist">
            <span className={cycleComplete ? 'is-done' : ''}>{cycleComplete ? '✓' : '1'} Play balanced 0° → 360° cycle</span>
            <span className={inspectedOpenPhase ? 'is-done' : ''}>{inspectedOpenPhase ? '✓' : '2'} Open Phase C to see single-phasing</span>
            <span className={reversedSequence ? 'is-done' : ''}>{reversedSequence ? '✓' : '3'} Swap B/C (A–C–B) to reverse</span>
          </div>
        </section>
      ) : null}
      {termsBox}
    </LessonLabPanel>
  );

  const onRestart = React.useContext(LessonRestartContext);

  if (quizOpen) {
    return (
      <LessonLab className="three-phase-motor-lab">
        {inspectPanel}
        <LessonLabStage className="is-tall">
          <LessonLabViewport label={`Knowledge check · ${QUIZ.length} questions`} className="is-scroll">
            <KnowledgeCheck questions={QUIZ} onPassedChange={setQuizPassed} />
          </LessonLabViewport>
        </LessonLabStage>
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker="Experiment · Check"
          title="Knowledge check"
          label="Knowledge check"
          footer={(
            <LessonNextStep restart={false}>
              {quizPassed || lessonComplete ? (
                <a className="learning-primary-button" href="/tutorials/magnetic-circuit">Next: Build the 2p/6s Three-Phase Motor →</a>
              ) : (
                <button type="button" className="learning-primary-button" disabled>Complete check →</button>
              )}
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => { setQuizOpen(false); setSolvePart('stress'); }}>← Stress drive</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
              </div>
            </LessonNextStep>
          )}
        >
          <LessonAccordion
            resetKey="check"
            recommendedId="check"
            items={[
              {
                id: 'check',
                label: 'Explain the three-phase Wye motor',
                status: quizPassed || lessonComplete ? 'done' : 'active',
                summary: quizPassed || lessonComplete ? 'Passed ✓' : `${QUIZ.length} questions`,
                content: (
                  <p className="lesson-lab-note">Use what you observed from the balanced Wye sum, Open Phase C fault, and A–C–B swap.</p>
                ),
              },
            ]}
          />
        </LessonLabPanel>
      </LessonLab>
    );
  }

  if (lessonStage === 'design') {
    const previewFrame: ThreePhaseMotorFrameData | null = geometry
      ? {
        ...geometry,
        electrical_angle_deg: 30,
        field_target_angle_deg: 30,
        rotor_angle_deg: 15,
        phase_a_current_a: PEAK_CURRENT_A * Math.cos(Math.PI / 6),
        phase_b_current_a: PEAK_CURRENT_A * Math.cos(Math.PI / 6 - 2 * Math.PI / 3),
        phase_c_current_a: PEAK_CURRENT_A * Math.cos(Math.PI / 6 + 2 * Math.PI / 3),
      }
      : null;

    return (
      <LessonLab className="three-phase-motor-lab">
        {inspectPanel}
        <LessonLabStage>
          <LessonLabCanvas className="three-phase-viewer">
            <LessonLabViewport
              label={designCanvasView === '3d'
                ? 'Six-tooth circular-back-iron stator · 3D preview'
                : designPreviewMode === 'three-phase'
                  ? 'Six wound teeth · 3-phase Wye (3 wires)'
                  : 'Lesson 6 recap · 2-phase (4 wires)'}
              hint={designCanvasView === '3d' ? 'Drag to orbit' : 'Step 1 · Wiring'}
            >
              {designCanvasView === '3d' && previewFrame ? (
                <div className="three-phase-three-viewport">
                  <ThreePhaseMotor3D
                    frameData={previewFrame}
                    fieldMode="combined"
                    showStator
                    showRotor
                  />
                </div>
              ) : (
                <div className="rotating-field-recap-stage">
                  <ThreePhaseSetupDiagram mode={designPreviewMode} />
                </div>
              )}
            </LessonLabViewport>
            <LessonDock
              tabs={[
                { id: '2d', label: '2D' },
                { id: '3d', label: '3D', disabled: !previewFrame, title: 'Inspect the six-tooth back-iron stator in 3D' },
              ]}
              tab={designCanvasView}
              onTab={setDesignCanvasView}
            />
          </LessonLabCanvas>
        </LessonLabStage>
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker="Experiment · Connect wye"
          title="Three wires, one rotating field"
          label="Wye connection"
          footer={(
            <LessonNextStep restart={false}>
              <button type="button" className="learning-primary-button" disabled={Boolean(busyMode)} onClick={enterLab}>
                {busyMode ? 'Solving…' : 'Energize motor →'}
              </button>
              <div className="lesson-lab-next-row">
                <LessonLink onClick={onBackToCatalog}>← All lessons</LessonLink>
                {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
              </div>
            </LessonNextStep>
          )}
        >
          <LessonAccordion
            resetKey="design"
            recommendedId={selectedPrediction?.correct ? 'compare' : 'predict'}
            items={[
              {
                id: 'predict',
                label: 'Quick check: external Wye wires',
                status: selectedPrediction?.correct ? 'done' : 'active',
                summary: selectedPrediction?.correct ? '3 external wires (U, V, W) ✓' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Quick check">How many external wires leave a balanced Wye motor?</LessonQuestion>
                    <LessonChoices
                      label="External Wye wire count"
                      value={predictionId}
                      onChange={setPredictionId}
                      correctId={predictionId !== null ? 'three-wires' : undefined}
                      options={[
                        { id: 'three-wires', label: '3 wires (U, V, W)', detail: 'Balanced currents return through the other two phases.' },
                        { id: 'four-wires', label: '4 wires (+ neutral)', detail: 'One neutral lead carries return current back.' },
                        { id: 'six-wires', label: '6 wires (isolated)', detail: 'Every phase needs its own return lead.' },
                      ]}
                    />
                    {selectedPrediction && !selectedPrediction.correct ? (
                      <div className="mx-verdict is-warn" role="status">
                        <strong>Check Iₐ + Iᵦ + I꜀ = 0</strong>
                        <span>{selectedPrediction.feedback}</span>
                      </div>
                    ) : null}
                  </>
                ),
              },
              {
                id: 'compare',
                label: 'Compare 2-phase vs. 3-phase wiring',
                status: 'active',
                summary: designPreviewMode === 'three-phase' ? '3 leads · 6 switches' : '4 leads · 8 switches',
                content: (
                  <>
                    {selectedPrediction?.correct ? (
                      <div className="mx-verdict is-good" role="status">
                        <strong>Exact ✓: 3 external wires (U, V, W)</strong>
                        <span>Internal star point N* needs no fourth wire because Iₐ + Iᵦ + I꜀ = 0.</span>
                      </div>
                    ) : null}
                    <section className="three-phase-control-card">
                      <div className="three-phase-control-head">
                        <span className="three-phase-control-label">Compare stator</span>
                        <strong>{designPreviewMode === 'three-phase' ? '3 leads · 6 switches' : '4 leads · 8 switches'}</strong>
                      </div>
                      <LessonSegmented
                        stretch
                        label="Compare two-phase and three-phase wiring"
                        value={designPreviewMode}
                        onChange={(next) => {
                          setDesignPreviewMode(next);
                          setDesignCanvasView('2d');
                        }}
                        options={[
                          { id: 'two-phase', label: '2-phase (4 wires)' },
                          { id: 'three-phase', label: '3-phase (3 wires)' },
                        ]}
                      />
                    </section>
                  </>
                ),
              },
            ]}
          />
          {error ? <p className="lesson-lab-error">{error}</p> : null}
        </LessonLabPanel>
      </LessonLab>
    );
  }

  return (
    <LessonLab className="three-phase-motor-lab">
      {inspectPanel}
      <LessonLabStage>{renderSolveCanvas()}</LessonLabStage>
      <LessonLabPanel
        goal={goalCard}
        side="do"
        kicker={`Experiment · ${currentStepLabel}`}
        title="Three-phase PM motor"
        label="Three-phase motor experiment"
        footer={(
          <LessonNextStep restart={false}>
            {!labReady ? (
              <button type="button" className="learning-primary-button" disabled={Boolean(busyMode)} onClick={() => void loadSweep('combined', { autoPlay: true })}>
                {busyMode ? 'Solving…' : 'Solve + spin rotor →'}
              </button>
            ) : solvePart === 'spin' && cycleComplete ? (
              <button
                type="button"
                className="learning-primary-button"
                onClick={() => setSolvePart('stress')}
              >
                Next: Stress drive →
              </button>
            ) : labComplete ? (
              <button
                type="button"
                className="learning-primary-button"
                onClick={() => {
                  setPlaying(false);
                  setQuizOpen(true);
                }}
              >
                Next: Check →
              </button>
            ) : (
              <button
                type="button"
                className="learning-primary-button"
                disabled={Boolean(busyMode) || (playing && !cycleComplete)}
                onClick={advanceDriveChecks}
              >
                {busyMode ? 'Solving…' : driveCheckActionLabel}
              </button>
            )}
            <div className="lesson-lab-next-row">
              <LessonLink
                variant="back"
                onClick={() => handleHeaderStepSelect(solvePart === 'stress' ? 'spin' : 'connect')}
              >
                ← {solvePart === 'stress' ? 'Spin field' : 'Connect wye'}
              </LessonLink>
              <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
              {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
            </div>
          </LessonNextStep>
        )}
      >
        {labReady ? (
          <LessonAccordion
            resetKey={solvePart}
            recommendedId={solvePart === 'stress' ? 'fault' : 'cycle'}
            items={[
              {
                id: 'cycle',
                label: 'Electrical angle & playback',
                status: cycleComplete ? 'done' : 'active',
                summary: `${displayCycleAngle(electricalAngle)}° · ${playing ? 'Playing' : 'Paused'}`,
                content: (
                  <section className="three-phase-control-card" aria-label="Angle playback controls">
                    <label htmlFor="three-phase-angle-slider">
                      <span>Electrical angle</span>
                      <strong>{displayCycleAngle(electricalAngle)}°</strong>
                    </label>
                    <input
                      id="three-phase-angle-slider"
                      type="range"
                      min="0"
                      max={frames.length}
                      step="1"
                      value={frameIndex}
                      onChange={(event) => selectFrame(Number(event.currentTarget.value))}
                      aria-label="Solved three-phase electrical angle frame"
                    />
                    <div className="three-phase-angle-presets" role="group" aria-label="Electrical angle presets">
                      {ANGLE_PRESETS.map((angle) => {
                        const active = Math.abs(normalizeAngle(electricalAngle) - angle) < 0.2;
                        return (
                          <button
                            key={angle}
                            type="button"
                            aria-pressed={active}
                            onClick={() => selectAngle(angle)}
                          >
                            {angle}°
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="three-phase-play-chip"
                        aria-pressed={playing}
                        onClick={() => (playing ? setPlaying(false) : playCycle())}
                      >
                        {playing ? 'Pause' : 'Play cycle'}
                      </button>
                    </div>
                  </section>
                ),
              },
              {
                id: 'fault',
                label: 'Phase fault & reverse (A–C–B)',
                status: inspectedOpenPhase && reversedSequence ? 'done' : 'active',
                summary: phaseCOpen ? 'Fault · Open C' : direction === 1 ? 'A–B–C · CCW' : 'A–C–B · CW',
                content: (
                  <section className="three-phase-control-card" aria-label="Phase sequence and fault controls">
                    <div className="three-phase-control-head">
                      <span className="three-phase-control-label">Phase sequence</span>
                      <strong>{phaseCOpen ? 'Disabled (open C)' : direction === 1 ? 'CCW' : 'CW'}</strong>
                    </div>
                    <LessonSegmented
                      stretch
                      label="Phase sequence"
                      value={direction === 1 ? 'abc' : 'acb'}
                      onChange={(id) => { if ((id === 'abc') !== (direction === 1)) void swapTwoPhases(); }}
                      options={[
                        { id: 'abc', label: 'A–B–C · CCW', disabled: Boolean(busyMode) },
                        { id: 'acb', label: 'A–C–B · CW', disabled: Boolean(busyMode) },
                      ]}
                    />
                    <button
                      type="button"
                      className={`three-phase-control-button three-phase-fault-button${phaseCOpen ? ' is-fault' : ''}`}
                      disabled={Boolean(busyMode)}
                      aria-pressed={phaseCOpen}
                      onClick={() => void loadSweep(phaseCOpen ? 'combined' : 'open_c')}
                    >
                      {phaseCOpen ? 'Restore Phase C (fault active)' : 'Open Phase C (fault test)'}
                    </button>
                  </section>
                ),
              },
              {
                id: 'source',
                label: 'Field source & peak current',
                status: 'active',
                summary: `${FIELD_MODES.find((item) => item.mode === fieldMode)?.label ?? 'Combined'} · ${peakCurrentA} A`,
                content: (
                  <section className="three-phase-control-card" aria-label="Field source and current controls">
                    <div className="three-phase-control-head">
                      <span className="three-phase-control-label">Field source</span>
                      <strong>{phaseCOpen ? 'Fault · Open C' : FIELD_MODES.find((item) => item.mode === fieldMode)?.label}</strong>
                    </div>
                    <LessonSegmented
                      stretch
                      label="Motor field source"
                      value={FIELD_SOURCES.find((item) => item.id === fieldMode)?.id ?? null}
                      onChange={(id) => void loadSweep(id)}
                      options={FIELD_SOURCES.map((item) => ({ ...item, disabled: Boolean(busyMode) }))}
                    />
                    <div className="three-phase-single-row" role="group" aria-label="Isolate single phase">
                      {SINGLE_PHASE_MODES.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`three-phase-single-chip is-${item.phase.toLowerCase()}`}
                          aria-pressed={fieldMode === item.id}
                          disabled={Boolean(busyMode)}
                          onClick={() => void loadSweep(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    <div className="three-phase-control-head">
                      <span className="three-phase-control-label">Phase peak current</span>
                      <div className="three-phase-amp-actions">
                        {peakCurrentA !== PEAK_CURRENT_A ? (
                          <button
                            type="button"
                            className="three-phase-amp-reset"
                            onClick={() => updatePeakCurrent(PEAK_CURRENT_A)}
                            title="Reset balanced peak current to 8 A"
                          >
                            8 A
                          </button>
                        ) : null}
                        <strong>{peakCurrentA} A</strong>
                      </div>
                    </div>
                    <input
                      id="three-phase-peak-slider"
                      type="range"
                      min={MIN_PEAK_CURRENT_A}
                      max={MAX_PEAK_CURRENT_A}
                      step="1"
                      value={peakCurrentA}
                      onChange={(event) => updatePeakCurrent(Number(event.currentTarget.value))}
                      aria-label="Three-phase peak current amplitude in amperes"
                    />
                  </section>
                ),
              },
            ]}
          />
        ) : (
          <LessonAccordion
            resetKey="solve-wait"
            recommendedId="solve-wait"
            items={[
              {
                id: 'solve-wait',
                label: 'Solve balanced 360° cycle',
                status: 'active',
                summary: busyMode ? 'Solving…' : 'Ready',
                content: (
                  <p className="lesson-lab-note">Solving six wound teeth in a circular M350-50A back-iron ring across one full 360° electrical cycle.</p>
                ),
              },
            ]}
          />
        )}
        {error ? <p className="lesson-lab-error">{error}</p> : null}
      </LessonLabPanel>
    </LessonLab>
  );
};
