import React from 'react';
import type {
  LessonPhaseSequence,
  RotatingFieldMotorFieldComponent,
  RotatingFieldMotorFrameData,
  RotatingFieldMotorSweepData,
} from './lessonSolveTypes';
import { useLessonSolveClient } from './lessonSolveClient';
import { useLearningProgress } from './useLearningProgress';
import { oneOf, useLessonResume, useLessonSessionState } from './lessonSession';
import {
  MeshViewer,
  type MeshViewerDirectionVector,
  type MeshViewerPointLabel,
} from './MeshViewer';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { KnowledgeCheck } from './KnowledgeCheck';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { TwoPhaseMotor3D } from './TwoPhaseMotor3D';
import { BACK_EMF_PHASE_COLORS } from './phaseColors';
import { FLUX_SCALE_MAX_T } from '../../public/fluxColorScale';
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
} from './lab/LessonLab';
import './learning.css';
import './rotating-field.css';

interface LearningLessonSevenRotatingFieldProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

type Prediction = 'quadrature' | 'together' | 'one-phase';
type PhaseFieldMode = 'combined' | 'phase-a' | 'phase-b';
type MotorFieldMode = 'combined' | 'stator' | 'rotor';
type MotorViewMode = 'fem' | 'three';
type RotationDirection = 1 | -1;
type DesignDiagramMode = 'slice' | 'physical';
type DesignRecapView = 'recap-1p' | 'setup-2p';
type LabPart = 'field' | 'motor';
type LessonSevenStepId = 'predict' | 'field' | 'motor' | 'check';

const LESSON_ID = 'rotating-field';
const PEAK_CURRENT_A = 8;
const MAX_PHASE_CURRENT_A = 16;
const MOTOR_FLUX_DENSITY_RANGE = { low: 0, high: FLUX_SCALE_MAX_T } as const;
const REFERENCE_B_AT_8A_T = 0.202;
const REFERENCE_VECTOR_LENGTH_MM = 7.4;
const FIELD_VECTOR_LENGTH_MM = 11.2;
const RESULTANT_FIELD_COLOR = '#67e8f9';
const FRAME_STEP_DEG = 45 / 16;
const FRAME_COUNT = Math.round(360 / FRAME_STEP_DEG);
const QUARTER_FRAME_INDEX = Math.round(90 / FRAME_STEP_DEG);
const PLAY_INTERVAL_MS = 60;
// The angles offered as one-click presets beside the slider.
const LANDMARK_ANGLES_DEG = [0, 90, 180, 270];

const LESSON_SEVEN_GOALS: Record<LessonSevenStepId, { title: string; detail: string }> = {
  predict: {
    title: 'Go from 2 poles to 4 poles',
    detail: 'Lesson 5’s single AC phase only flipped left ↔ right. Add Phase B to steer the field 360°.',
  },
  field: {
    title: 'Rotate B inside the stator',
    detail: 'Inspect θ = 0° and θ = 90°, compare Phase A, Phase B, and A + B, then play one full cycle.',
  },
  motor: {
    title: 'Let the PM rotor chase it',
    detail: 'Drop the PM rotor into the same four-pole stator and play one full synchronous chase.',
  },
  check: {
    title: 'Explain why it keeps turning',
    detail: 'Connect the circular back-iron, quadrature phase currents, and PM alignment torque.',
  },
};

const LESSON_SEVEN_TERMS = [
  { term: 'Phase', definition: 'One winding pair and the current driving it. Phase A (amber) wraps the horizontal poles; Phase B (green) wraps the vertical poles. ⊙ means current out toward you, ⊗ into the screen.' },
  { term: <>Electrical angle, θ<sub>e</sub></>, definition: 'Where the AC currents are in their repeating cycle, in degrees. 360° is one full electrical cycle.' },
  { term: 'Quadrature', definition: 'Two currents a quarter of a cycle (90°) apart: Phase A follows cos θ while Phase B follows sin θ, each peaking at 8 A.' },
  { term: 'Stator back-iron', definition: 'The circular M350-50A electrical-steel ring joining all four poles around the outside so magnetic flux has a low-reluctance return path.' },
  { term: 'Resultant field', definition: 'The vector sum of Phase A’s horizontal field and Phase B’s vertical field inside the stator bore.' },
  { term: 'Phase sequence', definition: 'Which phase peaks first. A leading B turns the field counterclockwise (CCW); B leading A turns it clockwise (CW).' },
  { term: 'Torque angle, δ', definition: 'How far the permanent-magnet (PM) rotor trails the moving stator target, in degrees. Alignment torque scales with sin δ.' },
];

const QUIZ: KnowledgeCheckQuestion[] = [
  {
    id: 'rotate-source',
    prompt: 'What turns the four fixed electromagnets into one smoothly rotating magnetic field?',
    options: [
      'Driving both horizontal and vertical poles with the exact same waveform',
      'Driving two perpendicular pole pairs 90 electrical degrees apart (cosine and sine)',
      'Holding steady DC current on only the horizontal poles',
    ],
    correctIndex: 1,
    explanation: 'Phase A (horizontal) follows cosine while Phase B (vertical) follows sine. Their perpendicular fields add into a constant-magnitude vector that sweeps smoothly around 360°.',
  },
  {
    id: 'rotate-rotor',
    prompt: 'Why does the center PM rotor keep spinning instead of aligning once and stopping?',
    options: [
      'The permanent magnet loses its poles every half-cycle',
      'The four steel poles physically rotate around the shaft',
      'The two-phase stator field keeps advancing its alignment target ahead of the rotor',
    ],
    correctIndex: 2,
    explanation: 'The stator steel and coils stay stationary. Quadrature AC advances the magnetic target continuously, so alignment torque keeps pulling the PM rotor forward.',
  },
  {
    id: 'rotate-sequence',
    prompt: 'What happens when you reverse the phase sequence (B leads A instead of A leads B)?',
    options: [
      'The rotating field and PM rotor reverse direction',
      'The magnetic field doubles in strength',
      'The field stops rotating and locks horizontally',
    ],
    correctIndex: 0,
    explanation: 'Flipping the sign of Phase B (sin θ → −sin θ) reverses the direction in which the stator target advances, reversing the rotor.',
  },
  {
    id: 'rotate-single-phase',
    prompt: 'What did Lesson 5’s single AC phase (Phase A alone) produce inside the bore?',
    options: [
      'A constant-speed rotating field',
      'A field that only pulsates and reverses along one fixed axis',
      'Zero magnetic field at all angles',
    ],
    correctIndex: 1,
    explanation: 'One phase only grows, shrinks, and reverses along its own pole axis. Adding perpendicular Phase B supplies the orthogonal component needed to rotate.',
  },
];

const normalizeAngle = (angleDeg: number) => ((angleDeg % 360) + 360) % 360;
const displayAngle = (angleDeg: number) => Number(normalizeAngle(angleDeg).toFixed(2)).toString();
const displayCycleAngle = (angleDeg: number) => (
  Math.abs(angleDeg - 360) < 0.1 ? '360' : displayAngle(angleDeg)
);
const signedCurrent = (currentA: number) => (
  Math.abs(currentA) < 0.05 ? '0.0 A' : `${currentA > 0 ? '+' : ''}${currentA.toFixed(1)} A`
);
const currentGlyph = (currentA: number) => (currentA > 0.05 ? '⊙' : currentA < -0.05 ? '⊗' : '○');
const currentSymbol = (currentA: number): 'current-out' | 'current-in' | 'current-zero' => (
  currentA > 0.05 ? 'current-out' : currentA < -0.05 ? 'current-in' : 'current-zero'
);
const fieldMilliTesla = (fieldT: number) => `${(fieldT * 1e3).toFixed(1)} mT`;
const frameAngle = (frame: RotatingFieldMotorFrameData) => normalizeAngle(
  frame.metrics?.center_field_angle_deg ?? frame.field_target_angle_deg,
);

type MotorSweepStore = Record<string, RotatingFieldMotorSweepData>;
const EMPTY_MOTOR_SWEEPS: MotorSweepStore = {};
const sequenceOf = (direction: RotationDirection): LessonPhaseSequence => (
  direction === 1 ? 'forward' : 'reverse'
);
const sweepKeyOf = (
  sequence: LessonPhaseSequence,
  peakA: number,
  peakB: number,
  mode: RotatingFieldMotorFieldComponent,
) => `${sequence}:${peakA}:${peakB}:${mode}`;
const phaseModeToComponent = (mode: PhaseFieldMode): RotatingFieldMotorFieldComponent => (
  mode === 'phase-a' ? 'phase_a' : mode === 'phase-b' ? 'phase_b' : 'stator'
);

const StatorRecapDiagram: React.FC<{ view: DesignRecapView }> = ({ view }) => {
  const showPhaseB = view === 'setup-2p';
  return (
    <svg
      className="rotating-field-motor-geometry"
      viewBox="0 0 860 500"
      role="img"
      aria-label={showPhaseB
        ? 'Four wound electrical-steel poles joined by a circular steel back-iron ring surrounding a permanent-magnet rotor'
        : 'Lesson 5 recap: two horizontal Phase A electromagnets reversing left and right around a permanent-magnet rotor'}
    >
      <defs>
        <marker id="recapFieldArrowCyan" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,0 L9,4.5 L0,9 Z" fill="#67e8f9" />
        </marker>
        <marker id="recapFieldArrowAmber" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,0 L9,4.5 L0,9 Z" fill={BACK_EMF_PHASE_COLORS.A} />
        </marker>
        <marker id="recapFieldArrowGreen" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
          <path d="M0,0 L9,4.5 L0,9 Z" fill={BACK_EMF_PHASE_COLORS.B} />
        </marker>
      </defs>

      {showPhaseB ? (
        <>
          <circle cx="430" cy="250" r="188" className="rotating-field-motor-yoke" />
          <circle cx="430" cy="250" r="210" className="rotating-field-motor-yoke-edge" />
          <circle cx="430" cy="250" r="166" className="rotating-field-motor-yoke-edge" />
        </>
      ) : (
        <circle cx="430" cy="250" r="196" className="rotating-field-motor-domain" strokeDasharray="8 8" />
      )}

      {/* Horizontal Phase A steel poles (always present — carried over from Lesson 5) */}
      <g className="rotating-field-motor-cores">
        <rect x="256" y="218" width="96" height="64" rx="3" />
        <rect x="508" y="218" width="96" height="64" rx="3" />
        <text x="304" y="255">A Steel</text>
        <text x="556" y="255">A Steel</text>
      </g>

      {/* Vertical Phase B steel poles (added in Lesson 6) */}
      {showPhaseB ? (
        <g className="rotating-field-motor-cores">
          <rect x="398" y="76" width="64" height="96" rx="3" />
          <rect x="398" y="328" width="64" height="96" rx="3" />
          <text x="430" y="128">B Steel</text>
          <text x="430" y="382">B Steel</text>
        </g>
      ) : null}

      {/* Phase A coils (amber) — 5 wires along each side of the horizontal teeth */}
      <g className="rotating-field-motor-coils is-a">
        {[266, 285, 304, 323, 342].map((cx) => (
          <React.Fragment key={`a-left-${cx}`}>
            <circle cx={cx} cy="204" r="8.5" />
            <circle cx={cx} cy="296" r="8.5" />
            <circle cx={cx} cy="204" r="2.6" fill="#ffffff" stroke="none" />
            <path d={`M${cx - 3.6} 292.4 L${cx + 3.6} 299.6 M${cx + 3.6} 292.4 L${cx - 3.6} 299.6`} stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
          </React.Fragment>
        ))}
        {[518, 537, 556, 575, 594].map((cx) => (
          <React.Fragment key={`a-right-${cx}`}>
            <circle cx={cx} cy="204" r="8.5" />
            <circle cx={cx} cy="296" r="8.5" />
            <circle cx={cx} cy="204" r="2.6" fill="#ffffff" stroke="none" />
            <path d={`M${cx - 3.6} 292.4 L${cx + 3.6} 299.6 M${cx + 3.6} 292.4 L${cx - 3.6} 299.6`} stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
          </React.Fragment>
        ))}
      </g>

      {/* Phase B coils (green) — 5 wires along each side of the vertical teeth */}
      {showPhaseB ? (
        <g className="rotating-field-motor-coils is-b">
          {[86, 105, 124, 143, 162].map((cy) => (
            <React.Fragment key={`b-top-${cy}`}>
              <circle cx="384" cy={cy} r="8.5" />
              <circle cx="476" cy={cy} r="8.5" />
              <circle cx="384" cy={cy} r="2.6" fill="#ffffff" stroke="none" />
              <path d={`M472.4 ${cy - 3.6} L479.6 ${cy + 3.6} M479.6 ${cy - 3.6} L472.4 ${cy + 3.6}`} stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
            </React.Fragment>
          ))}
          {[338, 357, 376, 395, 414].map((cy) => (
            <React.Fragment key={`b-bot-${cy}`}>
              <circle cx="384" cy={cy} r="8.5" />
              <circle cx="476" cy={cy} r="8.5" />
              <circle cx="384" cy={cy} r="2.6" fill="#ffffff" stroke="none" />
              <path d={`M472.4 ${cy - 3.6} L479.6 ${cy + 3.6} M479.6 ${cy - 3.6} L472.4 ${cy + 3.6}`} stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
            </React.Fragment>
          ))}
        </g>
      ) : null}

      {/* Larger PM rotor */}
      <g className="rotating-field-motor-rotor" transform={showPhaseB ? 'rotate(-30 430 250)' : 'rotate(0 430 250)'}>
        <circle cx="430" cy="250" r="62" />
        <path d="M368 250 A62 62 0 0 1 430 188 L430 312 A62 62 0 0 1 368 250Z" className="is-south" />
        <path d="M430 188 A62 62 0 0 1 492 250 A62 62 0 0 1 430 312Z" className="is-north" />
        <text x="398" y="256">S</text>
        <text x="462" y="256">N</text>
      </g>

      {/* Field cue arrows */}
      {showPhaseB ? (
        <>
          <line x1="430" y1="250" x2="508" y2="250" stroke={BACK_EMF_PHASE_COLORS.A} strokeWidth="3.5" strokeDasharray="6 5" markerEnd="url(#recapFieldArrowAmber)" />
          <line x1="430" y1="250" x2="430" y2="174" stroke={BACK_EMF_PHASE_COLORS.B} strokeWidth="3.5" strokeDasharray="6 5" markerEnd="url(#recapFieldArrowGreen)" />
          <line x1="430" y1="250" x2="496" y2="188" stroke="#67e8f9" strokeWidth="5" markerEnd="url(#recapFieldArrowCyan)" />
          <path d="M 526 250 A 96 96 0 0 0 496 184" fill="none" stroke="#67e8f9" strokeWidth="3" strokeDasharray="5 5" markerEnd="url(#recapFieldArrowCyan)" />
          <text x="540" y="158" fill="#67e8f9" fontSize="14" fontWeight="800" fontFamily="var(--font-mono)">Rotating B</text>
        </>
      ) : (
        <>
          <line x1="364" y1="168" x2="496" y2="168" stroke={BACK_EMF_PHASE_COLORS.A} strokeWidth="4" markerEnd="url(#recapFieldArrowAmber)" />
          <line x1="496" y1="332" x2="364" y2="332" stroke={BACK_EMF_PHASE_COLORS.A} strokeWidth="4" markerEnd="url(#recapFieldArrowAmber)" />
          <text x="430" y="152" fill={BACK_EMF_PHASE_COLORS.A} fontSize="13" fontWeight="800" fontFamily="var(--font-mono)" textAnchor="middle">1-phase AC only reverses left ↔ right</text>
        </>
      )}

      <text x="430" y="28" className="rotating-field-motor-geometry-title">
        {showPhaseB
          ? 'LESSON 6 · FOUR WOUND POLES + CIRCULAR BACK-IRON RING'
          : 'LESSON 5 RECAP · TWO HORIZONTAL POLES (ONE AC PHASE)'}
      </text>
      <text x="430" y="484" className="rotating-field-motor-geometry-caption">
        {showPhaseB
          ? 'PHASE A (AMBER) · HORIZONTAL  PHASE B (GREEN) · VERTICAL  CIRCULAR STEEL BACK-IRON'
          : 'PHASE A ALONE FLIPS +X ↔ −X · NO VERTICAL COMPONENT TO PULL THE ROTOR PAST 180°'}
      </text>
    </svg>
  );
};

interface PhaseWaveformProps {
  angleDeg: number;
  phaseACurrentA: number;
  phaseBCurrentA: number;
  phaseAPeakA: number;
  phaseBPeakA: number;
  /** 1: Phase B follows sin θ (A leads). -1: Phase B follows −sin θ (B leads). */
  direction: RotationDirection;
  onSelectAngle: (angleDeg: number) => void;
}

const PhaseWaveform: React.FC<PhaseWaveformProps> = ({
  angleDeg,
  phaseACurrentA,
  phaseBCurrentA,
  phaseAPeakA,
  phaseBPeakA,
  direction,
  onSelectAngle,
}) => {
  const width = 260;
  const height = 168;
  const margin = { top: 10, right: 16, bottom: 26, left: 32 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const xFor = (angle: number) => margin.left + (angle / 360) * plotWidth;
  const yFor = (current: number) => (
    margin.top + plotHeight / 2 - (current / MAX_PHASE_CURRENT_A) * (plotHeight * 0.44)
  );
  const angles = Array.from({ length: 73 }, (_, index) => index * 5);
  const phaseA = angles.map((angle) => (
    `${xFor(angle)},${yFor(phaseAPeakA * Math.cos(angle * Math.PI / 180))}`
  )).join(' ');
  const phaseB = angles.map((angle) => (
    `${xFor(angle)},${yFor(direction * phaseBPeakA * Math.sin(angle * Math.PI / 180))}`
  )).join(' ');
  const selectedX = xFor(Math.abs(angleDeg - 360) < 0.1 ? 360 : normalizeAngle(angleDeg));

  return (
    <div className="rotating-field-waveform-wrap">
      <div className="rotating-field-waveform-legend">
        <span className="is-a">Phase A · {phaseAPeakA} A cos θ</span>
        <span className="is-b">Phase B · {direction === 1 ? '' : '−'}{phaseBPeakA} A sin θ</span>
      </div>
      <svg className="rotating-field-waveform" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Quadrature Phase A and Phase B current waveforms">
        <g className="rotating-field-waveform-grid">
          {[-MAX_PHASE_CURRENT_A, -PEAK_CURRENT_A, 0, PEAK_CURRENT_A, MAX_PHASE_CURRENT_A].map((current) => (
            <line
              key={current}
              x1={margin.left}
              y1={yFor(current)}
              x2={width - margin.right}
              y2={yFor(current)}
              opacity={Math.abs(current) === PEAK_CURRENT_A ? 0.42 : undefined}
            />
          ))}
          {[0, 90, 180, 270, 360].map((angle) => (
            <line key={angle} x1={xFor(angle)} y1={margin.top} x2={xFor(angle)} y2={height - margin.bottom} />
          ))}
        </g>
        <polyline className="is-a" points={phaseA} />
        <polyline className="is-b" points={phaseB} />
        <line className="rotating-field-waveform-cursor" x1={selectedX} y1={margin.top} x2={selectedX} y2={height - margin.bottom} />
        <circle className="is-a" cx={selectedX} cy={yFor(phaseACurrentA)} r="4.5" />
        <circle className="is-b" cx={selectedX} cy={yFor(phaseBCurrentA)} r="4.5" />
        <g className="rotating-field-waveform-ticks">
          {[0, 90, 180, 270, 360].map((angle) => (
            <text key={angle} x={xFor(angle)} y={height - 8} textAnchor="middle">{angle}°</text>
          ))}
          <text x={margin.left - 6} y={yFor(MAX_PHASE_CURRENT_A) + 4} textAnchor="end">+16</text>
          <text x={margin.left - 6} y={yFor(PEAK_CURRENT_A) + 4} textAnchor="end">+8</text>
          <text x={margin.left - 6} y={yFor(0) + 4} textAnchor="end">0</text>
          <text x={margin.left - 6} y={yFor(-PEAK_CURRENT_A) + 4} textAnchor="end">−8</text>
          <text x={margin.left - 6} y={yFor(-MAX_PHASE_CURRENT_A) + 4} textAnchor="end">−16</text>
        </g>
        {Array.from({ length: FRAME_COUNT + 1 }, (_, index) => index * FRAME_STEP_DEG).map((angle) => (
          <rect
            key={angle}
            className="rotating-field-waveform-hit"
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

export const LearningLessonSevenRotatingField: React.FC<LearningLessonSevenRotatingFieldProps> = ({
  onBackToCatalog,
  onBackHome,
  stage = 'design',
  onStageChange,
  onHeaderProgressChange,
}) => {
  const lessonStage: 'design' | 'solve' = stage === 'design' ? 'design' : 'solve';
  const [prediction, setPrediction] = useLessonSessionState<Prediction | null>(
    LESSON_ID, 'prediction', null, oneOf<Prediction>(['quadrature', 'together', 'one-phase']),
  );
  const [motorGeometry, setMotorGeometry] = React.useState<RotatingFieldMotorFrameData | null>(null);
  const [motorSweeps, setMotorSweeps] = React.useState<MotorSweepStore>(EMPTY_MOTOR_SWEEPS);
  const [labPart, setLabPart] = useLessonSessionState<LabPart>(LESSON_ID, 'labPart', 'field', oneOf<LabPart>(['field', 'motor']));
  const [fieldFrameIndex, setFieldFrameIndex] = React.useState(0);
  const [motorFrameIndex, setMotorFrameIndex] = React.useState(0);
  const [direction, setDirection] = useLessonSessionState<RotationDirection>(
    LESSON_ID, 'direction', 1, (value) => value === 1 || value === -1,
  );
  const [phaseAPeakA, setPhaseAPeakA] = useLessonSessionState<number>(
    LESSON_ID, 'phaseAPeakA', PEAK_CURRENT_A, (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_PHASE_CURRENT_A,
  );
  const [phaseBPeakA, setPhaseBPeakA] = useLessonSessionState<number>(
    LESSON_ID, 'phaseBPeakA', PEAK_CURRENT_A, (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_PHASE_CURRENT_A,
  );
  const [linkPhaseAmplitudes, setLinkPhaseAmplitudes] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [, setPlaySteps] = React.useState(0);
  const [fieldCycleComplete, setFieldCycleComplete] = useLessonSessionState(LESSON_ID, 'fieldCycleComplete', false);
  const [motorCycleComplete, setMotorCycleComplete] = useLessonSessionState(LESSON_ID, 'motorCycleComplete', false);
  const [fieldLabReached, setFieldLabReached] = useLessonSessionState(LESSON_ID, 'fieldLabReached', false);
  const [visitedFieldFrames, setVisitedFieldFrames] = React.useState<Set<number>>(() => new Set());
  const [busyField, setBusyField] = React.useState(false);
  const [busyMotor, setBusyMotor] = React.useState(false);
  const [busyPhaseFieldMode, setBusyPhaseFieldMode] = React.useState<PhaseFieldMode | null>(null);
  const [busyMotorFieldMode, setBusyMotorFieldMode] = React.useState<MotorFieldMode | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [showFieldLines, setShowFieldLines] = React.useState(true);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [phaseFieldMode, setPhaseFieldMode] = React.useState<PhaseFieldMode>('combined');
  const [motorFieldMode, setMotorFieldMode] = React.useState<MotorFieldMode>('combined');
  const [feaOnly, setFeaOnly] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<MotorViewMode>('fem');
  const [showMesh, setShowMesh] = React.useState(false);
  const [showElectromagnets, setShowElectromagnets] = React.useState(true);
  const [showPmRotor, setShowPmRotor] = React.useState(true);
  const [designDiagramMode, setDesignDiagramMode] = React.useState<DesignDiagramMode>('slice');
  const [designRecapView, setDesignRecapView] = React.useState<DesignRecapView>('setup-2p');
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [quizOpen, setQuizOpen] = React.useState(false);
  const [quizPassed, setQuizPassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const motorGeometryRequest = React.useRef<Promise<void> | null>(null);
  const lastSolvedSweepsRef = React.useRef<Partial<Record<RotatingFieldMotorFieldComponent, RotatingFieldMotorSweepData>>>({});
  const amplitudeSolveGenRef = React.useRef(0);
  const solveClient = useLessonSolveClient();

  const predictionCorrect = prediction === 'quadrature';
  const phaseSequence = sequenceOf(direction);

  // Exact sweeps for the active (sequence, Phase A peak, Phase B peak) tuple.
  const exactStatorSweep = motorSweeps[sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, 'stator')] ?? null;
  const exactPhaseASweep = motorSweeps[sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, 'phase_a')] ?? null;
  const exactPhaseBSweep = motorSweeps[sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, 'phase_b')] ?? null;
  const exactMotorSweep = motorSweeps[sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, 'combined')] ?? null;
  const exactMotorRotorSweep = motorSweeps[sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, 'rotor')] ?? null;

  // Keep the most recently solved sweep visible while a new amplitude sweep finishes
  // so dragging the Phase A / Phase B amplitude sliders never flashes back to a schematic.
  const statorCombinedSweep = exactStatorSweep ?? lastSolvedSweepsRef.current.stator ?? null;
  const phaseASweep = exactPhaseASweep ?? lastSolvedSweepsRef.current.phase_a ?? null;
  const phaseBSweep = exactPhaseBSweep ?? lastSolvedSweepsRef.current.phase_b ?? null;
  const motorSweep = exactMotorSweep ?? lastSolvedSweepsRef.current.combined ?? null;
  const motorRotorSweep = exactMotorRotorSweep ?? lastSolvedSweepsRef.current.rotor ?? null;

  const fieldFrames = statorCombinedSweep?.frames ?? [];
  const phaseAFrames = phaseASweep?.frames ?? [];
  const phaseBFrames = phaseBSweep?.frames ?? [];
  const motorFrames = motorSweep?.frames ?? [];
  const motorRotorFrames = motorRotorSweep?.frames ?? [];

  const fieldFrame = fieldFrames[fieldFrameIndex] ?? null;
  const phaseViewerFrames = phaseFieldMode === 'phase-a'
    ? phaseAFrames
    : phaseFieldMode === 'phase-b'
      ? phaseBFrames
      : fieldFrames;
  const phaseViewerFrame = phaseViewerFrames[fieldFrameIndex] ?? fieldFrame ?? motorGeometry;

  const motorFrameLookupIndex = motorFrames.length
    ? motorFrameIndex % motorFrames.length
    : 0;
  const motorFrame = motorFrames[motorFrameLookupIndex] ?? null;
  const motorViewerFrames = motorFieldMode === 'stator'
    ? fieldFrames
    : motorFieldMode === 'rotor'
      ? motorRotorFrames
      : motorFrames;
  const motorViewerFrame = motorViewerFrames[motorFrameLookupIndex] ?? motorFrame;
  const motorDisplayFrame = motorViewerFrame ?? motorGeometry;

  const motorElectricalAngle = motorFrames.length && motorFrameIndex === motorFrames.length
    ? 360
    : motorFrame?.electrical_angle_deg ?? 0;
  const motorFieldTargetAngle = motorDisplayFrame?.field_target_angle_deg
    ?? motorFrame?.field_target_angle_deg
    ?? 0;

  const activeFrame = labPart === 'motor' ? motorDisplayFrame : phaseViewerFrame;

  const inspectedZero = visitedFieldFrames.has(0);
  const inspectedQuarter = visitedFieldFrames.has(QUARTER_FRAME_INDEX);
  const lessonComplete = isLessonComplete(LESSON_ID);
  const fieldLabComplete = lessonComplete || fieldLabReached || (inspectedZero && inspectedQuarter && fieldCycleComplete);
  const motorLabComplete = lessonComplete || motorCycleComplete;
  const predictionDone = lessonComplete || predictionCorrect;

  React.useEffect(() => {
    if (inspectedZero && inspectedQuarter && fieldCycleComplete) setFieldLabReached(true);
  }, [fieldCycleComplete, inspectedQuarter, inspectedZero, setFieldLabReached]);

  React.useEffect(() => {
    if (stage === 'mesh') onStageChange?.('solve');
  }, [stage, onStageChange]);

  React.useEffect(() => {
    if (quizPassed) setLessonComplete(LESSON_ID, true);
  }, [quizPassed, setLessonComplete]);

  React.useEffect(() => {
    if (!playing) return undefined;
    const frameCount = labPart === 'field' ? fieldFrames.length : motorFrames.length;
    if (!frameCount) return undefined;
    const timer = window.setInterval(() => {
      if (labPart === 'field') {
        setFieldFrameIndex((previous) => (previous + 1) % frameCount);
      } else {
        setMotorFrameIndex((previous) => (previous >= frameCount ? 1 : previous + 1));
      }
      setPlaySteps((previous) => {
        const next = previous + 1;
        if (next >= frameCount) {
          if (labPart === 'field') setFieldCycleComplete(true);
          else setMotorCycleComplete(true);
          setPlaying(false);
        }
        return next;
      });
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [
    fieldFrames.length,
    labPart,
    motorFrames.length,
    playing,
    setFieldCycleComplete,
    setMotorCycleComplete,
  ]);

  React.useEffect(() => {
    if (!fieldFrame) return;
    setVisitedFieldFrames((previous) => {
      if (previous.has(fieldFrameIndex)) return previous;
      const next = new Set(previous);
      next.add(fieldFrameIndex);
      return next;
    });
  }, [fieldFrame, fieldFrameIndex]);

  const enterSolveStage = React.useCallback(() => {
    setQuizOpen(false);
    onStageChange?.('solve');
  }, [onStageChange]);

  const loadMotorGeometry = () => {
    if (motorGeometry || motorGeometryRequest.current) return motorGeometryRequest.current;
    const request = solveClient.fetchRotatingFieldMotorGeometry()
      .then((geometry) => {
        setMotorGeometry(geometry);
      })
      .catch(() => {
        // The schematic cross-section stays visible while the solve retries.
      })
      .finally(() => {
        motorGeometryRequest.current = null;
      });
    motorGeometryRequest.current = request;
    return request;
  };

  const storeMotorSweep = React.useCallback((
    sequence: LessonPhaseSequence,
    peakA: number,
    peakB: number,
    mode: RotatingFieldMotorFieldComponent,
    result: RotatingFieldMotorSweepData,
  ) => {
    lastSolvedSweepsRef.current[mode] = result;
    setMotorSweeps((previous) => ({
      ...previous,
      [sweepKeyOf(sequence, peakA, peakB, mode)]: result,
    }));
  }, []);

  const fetchSweepFor = React.useCallback((
    sequence: LessonPhaseSequence,
    peakA: number,
    peakB: number,
    mode: RotatingFieldMotorFieldComponent,
  ) => solveClient.fetchRotatingFieldMotorSweep(
    Math.max(0.1, peakA, peakB),
    mode,
    sequence,
    peakA,
    peakB,
  ), [solveClient]);

  const solveStatorSweeps = async (
    sequence: LessonPhaseSequence = phaseSequence,
    peakA: number = phaseAPeakA,
    peakB: number = phaseBPeakA,
    resetFrame = true,
  ) => {
    setBusyField(true);
    setError(null);
    try {
      const [statorResult, phaseAResult, phaseBResult] = await Promise.all([
        fetchSweepFor(sequence, peakA, peakB, 'stator'),
        fetchSweepFor(sequence, peakA, peakB, 'phase_a'),
        fetchSweepFor(sequence, peakA, peakB, 'phase_b'),
      ]);
      if (
        statorResult.frames.length !== FRAME_COUNT
        || phaseAResult.frames.length !== FRAME_COUNT
        || phaseBResult.frames.length !== FRAME_COUNT
      ) {
        throw new Error('The solver did not return the complete 11.25° four-pole stator cycle.');
      }
      lastSolvedSweepsRef.current.stator = statorResult;
      lastSolvedSweepsRef.current.phase_a = phaseAResult;
      lastSolvedSweepsRef.current.phase_b = phaseBResult;
      setMotorSweeps((previous) => ({
        ...previous,
        [sweepKeyOf(sequence, peakA, peakB, 'stator')]: statorResult,
        [sweepKeyOf(sequence, peakA, peakB, 'phase_a')]: phaseAResult,
        [sweepKeyOf(sequence, peakA, peakB, 'phase_b')]: phaseBResult,
      }));
      if (!motorGeometry && statorResult.frames[0]) {
        setMotorGeometry(statorResult.frames[0]);
      }
      if (resetFrame) {
        setFieldFrameIndex(0);
        setVisitedFieldFrames(new Set([0]));
      }
    } catch (solveError) {
      setError(solveError instanceof Error ? solveError.message : 'The four-pole stator sweep failed.');
    } finally {
      setBusyField(false);
    }
  };

  const solveMotorSweep = async (
    sequence: LessonPhaseSequence = phaseSequence,
    peakA: number = phaseAPeakA,
    peakB: number = phaseBPeakA,
    autoPlay = true,
  ) => {
    setBusyMotor(true);
    setError(null);
    try {
      const result = await fetchSweepFor(sequence, peakA, peakB, 'combined');
      if (result.frames.length !== FRAME_COUNT) {
        throw new Error('The solver did not return the complete four-pole motor cycle.');
      }
      storeMotorSweep(sequence, peakA, peakB, 'combined', result);
      if (!motorGeometry && result.frames[0]) {
        setMotorGeometry(result.frames[0]);
      }
      if (autoPlay) {
        setMotorFrameIndex(0);
        setPlaySteps(0);
        setPlaying(true);
      }
    } catch (solveError) {
      setError(solveError instanceof Error ? solveError.message : 'The four-pole motor sweep failed.');
    } finally {
      setBusyMotor(false);
    }
  };

  const selectMotorFieldMode = async (mode: MotorFieldMode) => {
    setPlaying(false);
    const cached = motorSweeps[sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, mode)];
    if (cached) {
      lastSolvedSweepsRef.current[mode] = cached;
      setMotorFieldMode(mode);
      return;
    }
    if (busyMotorFieldMode) return;
    setBusyMotorFieldMode(mode);
    setError(null);
    try {
      const sequence = phaseSequence;
      const peakA = phaseAPeakA;
      const peakB = phaseBPeakA;
      const result = await fetchSweepFor(sequence, peakA, peakB, mode);
      if (result.frames.length !== FRAME_COUNT || result.field_component !== mode) {
        throw new Error(`The solver did not return the complete ${mode}-only motor cycle.`);
      }
      storeMotorSweep(sequence, peakA, peakB, mode, result);
      setMotorFieldMode(mode);
    } catch (solveError) {
      setError(solveError instanceof Error ? solveError.message : `The ${mode}-only motor sweep failed.`);
    } finally {
      setBusyMotorFieldMode(null);
    }
  };

  // Debounced solve whenever Phase A or Phase B amplitude changes in Step 2 or Step 3.
  // Fetches only the currently visible source component so dragging responds quickly.
  React.useEffect(() => {
    if (lessonStage !== 'solve') return undefined;
    const activeComponent: RotatingFieldMotorFieldComponent = labPart === 'field'
      ? phaseModeToComponent(phaseFieldMode)
      : motorFieldMode;
    const hasInitialSweep = labPart === 'field' ? Boolean(statorCombinedSweep) : Boolean(motorSweep);
    if (!hasInitialSweep) return undefined;
    const targetKey = sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, activeComponent);
    if (motorSweeps[targetKey]) {
      lastSolvedSweepsRef.current[activeComponent] = motorSweeps[targetKey];
      return undefined;
    }
    const gen = ++amplitudeSolveGenRef.current;
    const timer = window.setTimeout(() => {
      if (labPart === 'field') setBusyField(true);
      else setBusyMotorFieldMode(motorFieldMode);
      setError(null);
      void fetchSweepFor(phaseSequence, phaseAPeakA, phaseBPeakA, activeComponent)
        .then((result) => {
          if (result.frames.length !== FRAME_COUNT) return;
          storeMotorSweep(phaseSequence, phaseAPeakA, phaseBPeakA, activeComponent, result);
        })
        .catch((solveError) => {
          if (amplitudeSolveGenRef.current === gen) {
            setError(solveError instanceof Error ? solveError.message : 'The amplitude sweep failed.');
          }
        })
        .finally(() => {
          if (amplitudeSolveGenRef.current === gen) {
            setBusyField(false);
            setBusyMotorFieldMode(null);
          }
        });
    }, 160);
    return () => window.clearTimeout(timer);
  }, [
    fetchSweepFor,
    labPart,
    lessonStage,
    motorFieldMode,
    motorSweep,
    motorSweeps,
    phaseAPeakA,
    phaseBPeakA,
    phaseFieldMode,
    phaseSequence,
    statorCombinedSweep,
    storeMotorSweep,
  ]);

  const updatePhaseAmplitude = (phase: 'a' | 'b', nextValue: number) => {
    const clamped = Math.max(0, Math.min(MAX_PHASE_CURRENT_A, Math.round(nextValue)));
    setPlaying(false);
    if (linkPhaseAmplitudes) {
      setPhaseAPeakA(clamped);
      setPhaseBPeakA(clamped);
    } else if (phase === 'a') {
      setPhaseAPeakA(clamped);
    } else {
      setPhaseBPeakA(clamped);
    }
  };

  const toggleLinkAmplitudes = () => {
    const next = !linkPhaseAmplitudes;
    setLinkPhaseAmplitudes(next);
    if (next && phaseBPeakA !== phaseAPeakA) {
      setPlaying(false);
      setPhaseBPeakA(phaseAPeakA);
    }
  };

  const resetPhaseAmplitudes = () => {
    setPlaying(false);
    setPhaseAPeakA(PEAK_CURRENT_A);
    setPhaseBPeakA(PEAK_CURRENT_A);
  };

  const continueToMotor = () => {
    setPlaying(false);
    setQuizOpen(false);
    setPlaySteps(0);
    setLabPart('motor');
    if (!motorGeometry) void loadMotorGeometry();
    if (!motorSweep && !busyMotor) void solveMotorSweep();
  };

  const startPlaying = () => {
    setPlaySteps(0);
    setPlaying(true);
  };

  useLessonResume(LESSON_ID, lessonStage, predictionDone ? () => {
    enterSolveStage();
    if (labPart === 'motor' && fieldLabComplete) continueToMotor();
    else {
      setLabPart('field');
      void solveStatorSweeps();
    }
  } : null);

  const selectDirection = (next: RotationDirection) => {
    if (next === direction) return;
    setPlaying(false);
    setPlaySteps(0);
    setDirection(next);
    const sequence = sequenceOf(next);
    if (labPart === 'field') {
      const key = sweepKeyOf(sequence, phaseAPeakA, phaseBPeakA, 'stator');
      if (!motorSweeps[key] && !busyField) void solveStatorSweeps(sequence, phaseAPeakA, phaseBPeakA, false);
      return;
    }
    setMotorFrameIndex(0);
    const modeKey = sweepKeyOf(sequence, phaseAPeakA, phaseBPeakA, motorFieldMode);
    if (motorFieldMode !== 'combined' && !motorSweeps[modeKey]) {
      setMotorFieldMode('combined');
    }
    const combinedKey = sweepKeyOf(sequence, phaseAPeakA, phaseBPeakA, 'combined');
    if (!motorSweeps[combinedKey] && !busyMotor) void solveMotorSweep(sequence, phaseAPeakA, phaseBPeakA);
  };

  const selectActiveFrame = (index: number) => {
    setPlaying(false);
    const frameCount = labPart === 'field' ? fieldFrames.length : motorFrames.length;
    if (!frameCount) return;
    if (labPart === 'field') {
      setFieldFrameIndex((index + frameCount) % frameCount);
    } else if (index < 0) {
      setMotorFrameIndex(frameCount - 1);
    } else if (index > frameCount) {
      setMotorFrameIndex(1);
    } else {
      setMotorFrameIndex(index);
    }
  };

  const selectFieldAngle = (angleDeg: number) => {
    const index = fieldFrames.findIndex((item) => (
      Math.abs(normalizeAngle(item.electrical_angle_deg) - normalizeAngle(angleDeg)) < 0.1
    ));
    if (index >= 0) {
      setPlaying(false);
      setFieldFrameIndex(index);
    }
  };

  const selectPhaseContribution = (mode: PhaseFieldMode) => {
    setPlaying(false);
    setPhaseFieldMode(mode);
    const component = phaseModeToComponent(mode);
    const cached = motorSweeps[sweepKeyOf(phaseSequence, phaseAPeakA, phaseBPeakA, component)];
    if (!cached && !busyPhaseFieldMode) {
      setBusyPhaseFieldMode(mode);
      setError(null);
      void fetchSweepFor(phaseSequence, phaseAPeakA, phaseBPeakA, component)
        .then((result) => {
          if (result.frames.length === FRAME_COUNT) {
            storeMotorSweep(phaseSequence, phaseAPeakA, phaseBPeakA, component, result);
          }
        })
        .catch((solveError) => {
          setError(solveError instanceof Error ? solveError.message : 'The phase sweep failed.');
        })
        .finally(() => {
          setBusyPhaseFieldMode(null);
        });
    }
    if (mode === 'combined' || fieldFrames.length === 0) return;

    const phaseCurrent = (frame: RotatingFieldMotorFrameData) => (
      mode === 'phase-a' ? frame.phase_a_current_a : frame.phase_b_current_a
    );
    const activeMagnitude = Math.abs(phaseCurrent(fieldFrames[fieldFrameIndex] ?? fieldFrames[0]));
    const peakIndex = fieldFrames.reduce((bestIndex, frame, index) => (
      Math.abs(phaseCurrent(frame)) > Math.abs(phaseCurrent(fieldFrames[bestIndex]))
        ? index
        : bestIndex
    ), 0);
    const peakMagnitude = Math.abs(phaseCurrent(fieldFrames[peakIndex]));
    if (peakMagnitude > 0 && activeMagnitude <= peakMagnitude * 0.02) {
      setFieldFrameIndex(peakIndex);
    }
  };

  const selectMotorAngle = (angleDeg: number) => {
    if (Math.abs(angleDeg - 360) < 0.1 && motorFrames.length) {
      setPlaying(false);
      setMotorFrameIndex(motorFrames.length);
      return;
    }
    const index = motorFrames.findIndex((item) => (
      Math.abs(normalizeAngle(item.electrical_angle_deg) - normalizeAngle(angleDeg)) < 0.1
    ));
    if (index >= 0) {
      setPlaying(false);
      setMotorFrameIndex(index);
    }
  };

  const phaseMagnitudeSpreadPct = React.useMemo(() => {
    const magnitudes = fieldFrames
      .map((item) => item.metrics?.center_b_t)
      .filter((value): value is number => (
        value !== null && value !== undefined && Number.isFinite(value)
      ));
    if (!magnitudes.length) return null;
    const mean = magnitudes.reduce((sum, value) => sum + value, 0) / magnitudes.length;
    return mean > 1e-6 ? ((Math.max(...magnitudes) - Math.min(...magnitudes)) / mean) * 100 : 0;
  }, [fieldFrames]);

  // Map raw solver regions onto metallic electrical-steel back-iron + poles
  // and matching Phase A (#f0a030) / Phase B (#34d399) windings.
  const rotorMagnetActive = labPart === 'motor' && motorFieldMode !== 'stator';
  const renderFrame = React.useMemo(() => {
    if (!activeFrame) return null;
    const hideRotorDisk = !rotorMagnetActive || !showPmRotor;
    const hideStatorSteel = !showElectromagnets;
    return {
      ...activeFrame,
      regions: activeFrame.regions.map((region) => {
        if (hideRotorDisk && region === 'motor_rotor_magnet') return 'air';
        if (region === 'motor_rotor_magnet') return 'rotor_core';
        if (
          hideStatorSteel
          && (region === 'motor_stator_pole' || region === 'motor_stator_yoke' || region.startsWith('phase_'))
        ) {
          return 'air';
        }
        if (region.startsWith('phase_a')) {
          if (labPart === 'field' && phaseFieldMode === 'phase-b') return 'air';
          return 'slot_winding_a';
        }
        if (region.startsWith('phase_b')) {
          if (labPart === 'field' && phaseFieldMode === 'phase-a') return 'air';
          return 'slot_winding_b';
        }
        return region;
      }),
    };
  }, [activeFrame, labPart, phaseFieldMode, rotorMagnetActive, showElectromagnets, showPmRotor]);

  // Crisp world-scaled geometric ⊙ / ⊗ / ○ markers centered in every wire along
  // either side of all four stator teeth (stays visible in FEA only too!).
  const coilMarkers: MeshViewerPointLabel[] = React.useMemo(() => {
    const frame = activeFrame;
    if (!frame) return [];
    if (!showElectromagnets || (labPart === 'motor' && motorFieldMode === 'rotor')) return [];
    const showA = labPart === 'motor' || phaseFieldMode !== 'phase-b';
    const showB = labPart === 'motor' || phaseFieldMode !== 'phase-a';
    const a = showA ? frame.phase_a_current_a : 0;
    const b = showB ? frame.phase_b_current_a : 0;
    const radii = frame.coil_radii_mm && frame.coil_radii_mm.length > 0
      ? frame.coil_radii_mm
      : [frame.coil_center_mm];
    const side = frame.coil_side_mm;
    const radius = Math.max(0.95, frame.coil_radius_mm || 1.15);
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
    for (const rMm of radii) {
      if (showA) {
        markers.push(
          makeCoil(-rMm, side, a, 'Phase A'),
          makeCoil(-rMm, -side, -a, 'Phase A'),
          makeCoil(rMm, side, a, 'Phase A'),
          makeCoil(rMm, -side, -a, 'Phase A'),
        );
      }
      if (showB) {
        markers.push(
          makeCoil(-side, rMm, b, 'Phase B'),
          makeCoil(side, rMm, -b, 'Phase B'),
          makeCoil(-side, -rMm, b, 'Phase B'),
          makeCoil(side, -rMm, -b, 'Phase B'),
        );
      }
    }
    return markers;
  }, [activeFrame, labPart, motorFieldMode, phaseFieldMode, showElectromagnets]);

  const fieldDirectionAngle = phaseViewerFrame ? frameAngle(phaseViewerFrame) : 0;
  const fieldMagnitudeT = phaseViewerFrame?.metrics?.center_b_t ?? 0;
  const activeElectricalAngle = labPart === 'motor'
    ? motorElectricalAngle
    : fieldFrame?.electrical_angle_deg ?? 0;

  const directionVectors: MeshViewerDirectionVector[] = activeFrame ? (() => {
    if (labPart === 'field') {
      const fieldAngleRad = fieldDirectionAngle * Math.PI / 180;
      const fieldVectorLengthMm = (fieldMagnitudeT / REFERENCE_B_AT_8A_T) * REFERENCE_VECTOR_LENGTH_MM;
      const fieldVectorLabel = phaseFieldMode === 'phase-a'
        ? `Bₐ ${fieldMilliTesla(fieldMagnitudeT)}`
        : phaseFieldMode === 'phase-b'
          ? `Bᵦ ${fieldMilliTesla(fieldMagnitudeT)}`
          : `B ${fieldMilliTesla(fieldMagnitudeT)}`;
      const fieldVectorPalette = phaseFieldMode === 'phase-a'
        ? {
          colorStart: BACK_EMF_PHASE_COLORS.A,
          colorEnd: BACK_EMF_PHASE_COLORS.A,
          labelColor: BACK_EMF_PHASE_COLORS.A,
        }
        : phaseFieldMode === 'phase-b'
          ? {
            colorStart: BACK_EMF_PHASE_COLORS.B,
            colorEnd: BACK_EMF_PHASE_COLORS.B,
            labelColor: BACK_EMF_PHASE_COLORS.B,
          }
          : {
            colorStart: RESULTANT_FIELD_COLOR,
            colorEnd: RESULTANT_FIELD_COLOR,
            labelColor: RESULTANT_FIELD_COLOR,
          };
      const vectors: MeshViewerDirectionVector[] = [];
      if (fieldMagnitudeT >= 0.004) {
        const cosA = Math.cos(fieldAngleRad);
        const sinA = Math.sin(fieldAngleRad);
        const vx = fieldVectorLengthMm * cosA;
        const vy = fieldVectorLengthMm * sinA;
        const showComponentTriangle = phaseFieldMode === 'combined'
          && Math.abs(vx) >= 0.8
          && Math.abs(vy) >= 0.8;
        const isCircularOrbit = phaseFieldMode === 'combined'
          && phaseAPeakA === phaseBPeakA
          && phaseAPeakA > 0;
        const awaySign = (cosA * sinA) >= 0 ? 1 : -1;
        const nx = -awaySign * sinA;
        const ny = awaySign * cosA;
        vectors.push({
          x1Mm: 0,
          y1Mm: 0,
          x2Mm: vx,
          y2Mm: vy,
          label: fieldVectorLabel,
          labelXmm: vx * 0.52 + nx * (3.8 + 2.4 * Math.abs(nx)),
          labelYmm: vy * 0.52 + ny * 3.4,
          tone: 'cyan',
          strokeScale: 0.68,
          ...fieldVectorPalette,
          ...(isCircularOrbit ? { orbitGuideRadiusMm: fieldVectorLengthMm } : {}),
        });
        if (showComponentTriangle) {
          vectors.push(
            {
              x1Mm: 0,
              y1Mm: 0,
              x2Mm: vx,
              y2Mm: 0,
              label: Math.abs(vx) >= 2.2 ? 'Bₐ' : undefined,
              labelXmm: vx * 0.5,
              labelYmm: vy >= 0 ? -2.4 : 2.4,
              tone: 'cyan',
              colorStart: BACK_EMF_PHASE_COLORS.A,
              colorEnd: BACK_EMF_PHASE_COLORS.A,
              labelColor: BACK_EMF_PHASE_COLORS.A,
              dashed: true,
              strokeScale: 0.5,
            },
            {
              x1Mm: vx,
              y1Mm: 0,
              x2Mm: vx,
              y2Mm: vy,
              label: Math.abs(vy) >= 2.2 ? 'Bᵦ' : undefined,
              labelXmm: vx + (vx >= 0 ? 2.4 : -2.4),
              labelYmm: vy * 0.5,
              tone: 'cyan',
              colorStart: BACK_EMF_PHASE_COLORS.B,
              colorEnd: BACK_EMF_PHASE_COLORS.B,
              labelColor: BACK_EMF_PHASE_COLORS.B,
              dashed: true,
              strokeScale: 0.5,
            },
          );
        }
      }
      return vectors;
    }

    // Step 3: start target + PM rotor arrows at the rotor rim when the solid PM rotor
    // is drawn so the N/S magnet stays 100% unobstructed; start from center in stator-only mode.
    const vectors: MeshViewerDirectionVector[] = [];
    const targetRad = (motorDisplayFrame?.field_target_angle_deg ?? 0) * Math.PI / 180;
    const rotorRad = (motorDisplayFrame?.rotor_angle_deg ?? 0) * Math.PI / 180;
    const rotorR = motorDisplayFrame?.rotor_radius_mm ?? 11.0;
    const solidRotorDrawn = showPmRotor && motorFieldMode !== 'stator';
    const startR = solidRotorDrawn ? rotorR * 0.98 : 0;
    if (motorFieldMode !== 'rotor') {
      const endR = solidRotorDrawn ? rotorR + 8.5 : FIELD_VECTOR_LENGTH_MM + 4.5;
      const sx = startR * Math.cos(targetRad);
      const sy = startR * Math.sin(targetRad);
      const tx = endR * Math.cos(targetRad);
      const ty = endR * Math.sin(targetRad);
      const leadSign = direction;
      vectors.push({
        x1Mm: sx,
        y1Mm: sy,
        x2Mm: tx,
        y2Mm: ty,
        label: 'B target',
        labelXmm: (sx + tx) * 0.54 - leadSign * Math.sin(targetRad) * 3.1,
        labelYmm: (sy + ty) * 0.54 + leadSign * Math.cos(targetRad) * 3.1,
        tone: 'cyan',
        colorStart: RESULTANT_FIELD_COLOR,
        colorEnd: RESULTANT_FIELD_COLOR,
        labelColor: RESULTANT_FIELD_COLOR,
        strokeScale: 0.62,
      });
    }
    if (motorDisplayFrame && showPmRotor) {
      const endR = solidRotorDrawn ? rotorR + 5.6 : rotorR + 2.4;
      const sx = startR * Math.cos(rotorRad);
      const sy = startR * Math.sin(rotorRad);
      const rx = endR * Math.cos(rotorRad);
      const ry = endR * Math.sin(rotorRad);
      const trailSign = -direction;
      vectors.push({
        x1Mm: sx,
        y1Mm: sy,
        x2Mm: rx,
        y2Mm: ry,
        label: motorFieldMode === 'rotor' ? 'PM field' : 'PM rotor',
        labelXmm: (sx + rx) * 0.42 - trailSign * Math.sin(rotorRad) * 2.2,
        labelYmm: (sy + ry) * 0.42 + trailSign * Math.cos(rotorRad) * 2.2,
        tone: 'amber',
        strokeScale: 0.62,
      });
    }
    return vectors;
  })() : [];

  const fieldModeLabel = phaseFieldMode === 'phase-a'
    ? 'Phase A only (Lesson 5 axis)'
    : phaseFieldMode === 'phase-b'
      ? 'Phase B only (vertical axis)'
      : 'A + B resultant';
  const motorModeLabel = motorFieldMode === 'stator'
    ? 'stator field only'
    : motorFieldMode === 'rotor'
      ? 'rotor PM field only'
      : 'combined field';

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => [
    {
      id: 'predict',
      label: 'Predict',
      complete: lessonStage !== 'design',
      available: true,
    },
    {
      id: 'field',
      label: 'Rotate B',
      complete: fieldLabComplete || labPart === 'motor',
      available: predictionDone,
    },
    {
      id: 'motor',
      label: 'Play cycle',
      complete: motorLabComplete,
      available: fieldLabComplete,
    },
    {
      id: 'check',
      label: 'Check',
      complete: quizPassed,
      available: motorLabComplete,
    },
  ], [
    fieldLabComplete,
    labPart,
    lessonStage,
    motorLabComplete,
    predictionDone,
    quizPassed,
  ]);

  const currentStepId: LessonSevenStepId = quizOpen
    ? 'check'
    : lessonStage === 'design'
      ? 'predict'
      : labPart === 'motor'
        ? 'motor'
        : 'field';

  const handleHeaderStepSelect = React.useCallback((stepId: string) => {
    setPlaying(false);
    if (stepId === 'predict') {
      setQuizOpen(false);
      onStageChange?.('design');
      return;
    }
    if (stepId === 'field' && predictionDone) {
      setQuizOpen(false);
      setLabPart('field');
      enterSolveStage();
      if (!statorCombinedSweep && !busyField) void solveStatorSweeps();
      return;
    }
    if (stepId === 'motor' && fieldLabComplete) {
      continueToMotor();
      return;
    }
    if (stepId === 'check' && motorLabComplete) setQuizOpen(true);
  }, [
    busyField,
    busyMotor,
    enterSolveStage,
    fieldLabComplete,
    motorLabComplete,
    motorSweep,
    onStageChange,
    phaseSequence,
    predictionDone,
    statorCombinedSweep,
  ]);

  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    lessonNumber: 6,
    lessonCount: 22,
    title: 'Make the Field Rotate',
    currentStepId,
    steps: progressSteps,
    onStepSelect: handleHeaderStepSelect,
  }), [currentStepId, handleHeaderStepSelect, progressSteps]);

  React.useEffect(() => {
    onHeaderProgressChange?.(headerProgress);
  }, [headerProgress, onHeaderProgressChange]);

  const currentGoal = LESSON_SEVEN_GOALS[currentStepId];
  const currentStepNumber = Math.max(1, progressSteps.findIndex((item) => item.id === currentStepId) + 1);
  const goalCard = (
    <LessonGoal step={currentStepNumber} total={progressSteps.length} title={currentGoal.title} detail={currentGoal.detail} />
  );
  const stepKicker = `Experiment · ${progressSteps.find((item) => item.id === currentStepId)?.label ?? ''}`;

  const fieldPrimaryLabel = busyField
    ? 'Solving…'
    : !statorCombinedSweep
      ? 'Solve four-pole field'
      : !inspectedZero
        ? 'Show θ = 0°'
        : !inspectedQuarter
          ? 'Show θ = 90°'
          : !fieldCycleComplete
            ? playing ? 'Playing…' : 'Play one full cycle'
            : 'Next: Full motor chase';

  const handleFieldPrimary = () => {
    if (!statorCombinedSweep) {
      void solveStatorSweeps();
      return;
    }
    if (!inspectedZero || !inspectedQuarter) {
      setPhaseFieldMode('combined');
      selectFieldAngle(inspectedZero ? 90 : 0);
      return;
    }
    if (!fieldCycleComplete) {
      startPlaying();
      return;
    }
    continueToMotor();
  };

  const motorPrimaryLabel = busyMotor
    ? 'Solving…'
    : !motorSweep
      ? 'Run motor sweep'
      : !motorLabComplete
        ? playing ? 'Playing…' : 'Play one full cycle'
        : 'Next: Check';

  const handleMotorPrimary = () => {
    if (!motorSweep) {
      void solveMotorSweep();
      return;
    }
    if (!motorLabComplete) {
      startPlaying();
      return;
    }
    setPlaying(false);
    setQuizOpen(true);
  };

  const renderViewDock = (unsolved: boolean) => {
    const threeD = Boolean(activeFrame) && viewMode === 'three';
    const layersOff = unsolved || threeD;
    const layerTitle = (title: string) => (threeD ? 'Switch to the 2D view to change this' : title);
    const zoomAvailable = !threeD && (!unsolved || Boolean(activeFrame));
    return (
      <LessonDock<MotorViewMode>
        tabs={[
          { id: 'fem', label: '2D' },
          { id: 'three', label: '3D', disabled: !activeFrame, title: activeFrame ? 'The same four-pole motor drawn in 3D' : 'The motor geometry is still loading' },
        ]}
        tab={threeD ? 'three' : 'fem'}
        onTab={setViewMode}
        feaOnly={{ on: feaOnly, onChange: setFeaOnly, twoDId: 'fem', disabled: unsolved }}
        end={(
          <>
            {unsolved ? 'Solve to see the field' : null}
            {zoomAvailable ? <span ref={setZoomSlot} /> : null}
          </>
        )}
      >
        <LessonDockGroup label="Show">
          <LessonDockToggle
            pressed={showFieldLines && !layersOff}
            onChange={setShowFieldLines}
            disabled={layersOff}
            title={layerTitle('Lines that follow the direction of the field')}
          >
            Field lines
          </LessonDockToggle>
          <LessonDockToggle
            pressed={showFluxDensity && !layersOff}
            onChange={setShowFluxDensity}
            disabled={layersOff}
            title={layerTitle('Color by field strength, |B|')}
          >
            Flux density
          </LessonDockToggle>
          <LessonDockToggle pressed={showElectromagnets} onChange={setShowElectromagnets} disabled={!activeFrame} title="The circular back-iron, four wound poles, and coils">
            Stator
          </LessonDockToggle>
          {labPart === 'motor' ? (
            <LessonDockToggle pressed={showPmRotor} onChange={setShowPmRotor} disabled={!activeFrame} title="The permanent-magnet rotor">
              PM rotor
            </LessonDockToggle>
          ) : null}
          <LessonDockToggle
            pressed={showMesh}
            onChange={setShowMesh}
            disabled={layersOff}
            title={layerTitle('The triangles the solver divides the space into')}
          >
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
      </LessonDock>
    );
  };

  const onRestart = React.useContext(LessonRestartContext);

  const renderAngleControls = (options: {
    sliderId: string;
    sliderLabel: string;
    angleText: string;
    angleDeg: number;
    max: number;
    value: number;
    onSelectAngle: (angleDeg: number) => void;
  }) => {
    const landmark = LANDMARK_ANGLES_DEG.find((angleDeg) => (
      Math.abs(normalizeAngle(options.angleDeg) - angleDeg) < 0.1
    ));
    return (
      <>
        <label className="rotating-field-control-row" htmlFor={options.sliderId}>
          <span>Electrical angle</span><strong>{options.angleText}°</strong>
        </label>
        <input
          id={options.sliderId}
          type="range"
          min="0"
          max={options.max}
          step="1"
          value={options.value}
          onChange={(event) => selectActiveFrame(Number(event.currentTarget.value))}
          aria-label={options.sliderLabel}
        />
        <LessonSegmented
          stretch
          label="Electrical angle presets"
          value={landmark === undefined ? null : String(landmark)}
          onChange={(value) => options.onSelectAngle(Number(value))}
          options={LANDMARK_ANGLES_DEG.map((angleDeg) => ({ id: String(angleDeg), label: `${angleDeg}°` }))}
        />
        <button
          type="button"
          className="rotating-field-play"
          aria-pressed={playing}
          onClick={() => (playing ? setPlaying(false) : startPlaying())}
        >
          {playing ? 'Pause' : 'Play cycle'}
        </button>
      </>
    );
  };

  const renderDriveControls = (sliderId: string) => (
    <section className="rotating-field-controls" aria-label="Sequence and phase amplitude controls">
      <div className="rotating-field-control-row">
        <span>Phase sequence</span><strong>{direction === 1 ? 'Field turns CCW' : 'Field turns CW'}</strong>
      </div>
      <LessonSegmented
        stretch
        label="Phase sequence"
        value={direction === 1 ? 'ccw' : 'cw'}
        onChange={(value) => selectDirection(value === 'ccw' ? 1 : -1)}
        options={[
          { id: 'ccw', label: 'A leads B · CCW' },
          { id: 'cw', label: 'B leads A · CW' },
        ]}
      />
      <div className="rotating-field-amplitude-group" aria-label="Phase current amplitudes">
        <div className="rotating-field-amplitude-header">
          <span>Phase amplitudes</span>
          <div className="rotating-field-amplitude-actions">
            {(phaseAPeakA !== PEAK_CURRENT_A || phaseBPeakA !== PEAK_CURRENT_A) ? (
              <button
                type="button"
                className="rotating-field-amplitude-chip"
                onClick={resetPhaseAmplitudes}
                title="Reset both Phase A and Phase B amplitudes to 8 A"
              >
                8 A
              </button>
            ) : null}
            <button
              type="button"
              className="rotating-field-amplitude-chip"
              aria-pressed={linkPhaseAmplitudes}
              onClick={toggleLinkAmplitudes}
              title="Keep Phase A and Phase B amplitudes equal while dragging"
            >
              Link A = B
            </button>
          </div>
        </div>
        <div className="rotating-field-amplitude-slider is-a">
          <label htmlFor={`${sliderId}-amp-a`}>
            <span>Phase A peak</span>
            <strong>{phaseAPeakA} A</strong>
          </label>
          <input
            id={`${sliderId}-amp-a`}
            type="range"
            min="0"
            max={MAX_PHASE_CURRENT_A}
            step="1"
            value={phaseAPeakA}
            onChange={(event) => updatePhaseAmplitude('a', Number(event.currentTarget.value))}
            aria-label="Phase A current amplitude in amperes"
          />
        </div>
        <div className="rotating-field-amplitude-slider is-b">
          <label htmlFor={`${sliderId}-amp-b`}>
            <span>Phase B peak</span>
            <strong>{phaseBPeakA} A</strong>
          </label>
          <input
            id={`${sliderId}-amp-b`}
            type="range"
            min="0"
            max={MAX_PHASE_CURRENT_A}
            step="1"
            value={phaseBPeakA}
            onChange={(event) => updatePhaseAmplitude('b', Number(event.currentTarget.value))}
            aria-label="Phase B current amplitude in amperes"
          />
        </div>
      </div>
    </section>
  );

  const fieldEvidence = fieldFrame ? (
    <>
      <div className="rotating-field-angle-readout" aria-label="Solved two-phase stator field at this angle">
        <p><span>Electrical angle θ<sub>e</sub></span><b>{displayAngle(fieldFrame.electrical_angle_deg)}°</b></p>
        <p className="is-a"><span>Phase A · {phaseAPeakA} A cos θ</span><b>{signedCurrent(phaseAPeakA * Math.cos(fieldFrame.electrical_angle_deg * Math.PI / 180))}</b></p>
        <p className="is-b"><span>Phase B · {direction === 1 ? '' : '−'}{phaseBPeakA} A sin θ</span><b>{signedCurrent(direction * phaseBPeakA * Math.sin(fieldFrame.electrical_angle_deg * Math.PI / 180))}</b></p>
        <p><span>|B| at bore center · {fieldModeLabel}</span><b>{fieldMilliTesla(fieldMagnitudeT)}</b></p>
        <p><span>|B| spread over 360° (A + B)</span><b>{phaseMagnitudeSpreadPct === null ? '—' : `${phaseMagnitudeSpreadPct.toFixed(2)}%`}</b></p>
      </div>
      <PhaseWaveform
        angleDeg={fieldFrame.electrical_angle_deg}
        phaseACurrentA={phaseAPeakA * Math.cos(fieldFrame.electrical_angle_deg * Math.PI / 180)}
        phaseBCurrentA={direction * phaseBPeakA * Math.sin(fieldFrame.electrical_angle_deg * Math.PI / 180)}
        phaseAPeakA={phaseAPeakA}
        phaseBPeakA={phaseBPeakA}
        direction={direction}
        onSelectAngle={selectFieldAngle}
      />
      <section className="lesson-lab-card rotating-field-recipe" aria-label="How the two phases add">
        <h3>Resultant inside the bore</h3>
        <div><b style={{ color: BACK_EMF_PHASE_COLORS.A }}>B<sub>x</sub></b><em>∝ I<sub>A</sub> = {phaseAPeakA} A · cos θ</em></div>
        <div><b style={{ color: BACK_EMF_PHASE_COLORS.B }}>B<sub>y</sub></b><em>∝ I<sub>B</sub> = {direction === 1 ? '' : '−'}{phaseBPeakA} A · sin θ</em></div>
        <p>
          {phaseAPeakA === phaseBPeakA
            ? `Try switching to Phase A alone to see Lesson 5’s horizontal back-and-forth pulse, then back to A + B: equal amplitudes sweep a circular B smoothly ${direction === 1 ? 'counterclockwise' : 'clockwise'}.`
            : phaseAPeakA === 0 || phaseBPeakA === 0
              ? 'With one phase at 0 A, the field only pulsates along a single axis, just like Lesson 5.'
              : 'With unequal phase amplitudes, the resultant B vector traces an ellipse instead of a circle, increasing |B| spread over 360°.'}
        </p>
      </section>
      <section className="lesson-lab-card" aria-label="Field step checklist">
        <h3>Checklist</h3>
        <div className="rotating-field-checklist">
          <span className={inspectedZero ? 'is-done' : ''}>{inspectedZero ? '✓' : '1'} Inspect θ = 0° (Phase A peak)</span>
          <span className={inspectedQuarter ? 'is-done' : ''}>{inspectedQuarter ? '✓' : '2'} Inspect θ = 90° (Phase B peak)</span>
          <span className={fieldCycleComplete ? 'is-done' : ''}>{fieldCycleComplete ? '✓' : '3'} Play one full field cycle</span>
        </div>
      </section>
      <section className="lesson-lab-card rotating-field-recipe" aria-label="Next step">
        <h3>Next · drop in the PM rotor</h3>
        <p>Here the bore is empty so FEA isolates the stator windings’ rotating field (~202 mT at 8 A). Next we drop the magnetized circular PM rotor into the bore and watch it chase the field with a 15° torque lag δ.</p>
      </section>
    </>
  ) : null;

  const motorEvidence = motorDisplayFrame ? (
    <>
      <div className="rotating-field-angle-readout" aria-label="Field target and rotor at this angle">
        <p><span>Electrical angle θ<sub>e</sub></span><b>{displayCycleAngle(motorElectricalAngle)}°</b></p>
        <p><span>Field target direction</span><b>{displayAngle(motorFieldTargetAngle)}°</b></p>
        <p><span>PM rotor direction</span><b>{displayAngle(motorDisplayFrame.rotor_angle_deg)}°</b></p>
        <p><span>Torque angle δ · rotor behind target</span><b>{Math.abs(motorDisplayFrame.torque_angle_deg ?? 0).toFixed(1)}°</b></p>
        <p className="is-a"><span>Phase A current ({phaseAPeakA} A pk)</span><b>{signedCurrent(phaseAPeakA * Math.cos(motorElectricalAngle * Math.PI / 180))}</b></p>
        <p className="is-b"><span>Phase B current ({phaseBPeakA} A pk)</span><b>{signedCurrent(direction * phaseBPeakA * Math.sin(motorElectricalAngle * Math.PI / 180))}</b></p>
      </div>
      <PhaseWaveform
        angleDeg={motorElectricalAngle}
        phaseACurrentA={phaseAPeakA * Math.cos(motorElectricalAngle * Math.PI / 180)}
        phaseBCurrentA={direction * phaseBPeakA * Math.sin(motorElectricalAngle * Math.PI / 180)}
        phaseAPeakA={phaseAPeakA}
        phaseBPeakA={phaseBPeakA}
        direction={direction}
        onSelectAngle={motorFrame ? selectMotorAngle : () => undefined}
      />
      <section className="lesson-lab-card rotating-field-recipe" aria-label="Why the rotor follows">
        <h3>Synchronous chase</h3>
        <strong className="rotating-field-torque-equation">τ ∝ sin(δ)</strong>
        <p>
          {phaseAPeakA === 0 || phaseBPeakA === 0
            ? 'With one phase at 0 A, the stator field cannot rotate; it only pulsates along one axis so the PM rotor stalls.'
            : `The 15° teaching lag keeps the PM rotor trailing the moving target (${direction === 1 ? 'counterclockwise' : 'clockwise'}). Flux leaves the energized teeth, crosses the airgap, and returns around the circular steel back-iron.`}
        </p>
      </section>
    </>
  ) : (
    <section className="lesson-lab-card rotating-field-recipe" aria-label="Motor geometry">
      <h3>Four-pole PM motor</h3>
      <p>Four M350-50A steel poles joined by a circular steel back-iron ring surround the N42 rotor.</p>
    </section>
  );

  const solveStatus = busyField
    ? 'Updating the four-pole stator FEA field…'
    : busyPhaseFieldMode
      ? `Solving ${busyPhaseFieldMode === 'phase-a' ? 'Phase A' : busyPhaseFieldMode === 'phase-b' ? 'Phase B' : 'A + B'} frames…`
      : busyMotor
        ? 'Solving the combined motor FEA frames…'
        : busyMotorFieldMode
          ? `Updating ${busyMotorFieldMode} motor frames…`
          : null;
  const showingMotorEvidence = lessonStage !== 'design' && labPart === 'motor';

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title={lessonStage === 'design' ? 'Lesson 5 → Lesson 6' : showingMotorEvidence ? 'PM rotor chase' : 'Rotating stator field'}
      summary={lessonStage === 'design'
        ? 'Lesson 5 gave you two horizontal electromagnets (one AC phase). Now add a perpendicular second phase and circular steel back-iron.'
        : showingMotorEvidence
          ? 'The target advances; the rotor follows.'
          : 'Phase A (amber) and Phase B (green) add into one rotating vector.'}
      label="Lesson evidence and solved results"
      scrollTopKey={`${currentStepId}:${statorCombinedSweep ? 1 : 0}:${motorSweep ? 1 : 0}`}
    >
      {lessonStage === 'design' ? (
        <>
          <section className="lesson-lab-card rotating-field-recipe" aria-label="Recap from Lesson 5">
            <h3>Recap · why 1 phase was not enough</h3>
            <p>
              At the end of Lesson 5, driving two horizontal electromagnets with AC only reversed the magnetic target back and forth (+X ↔ −X).
            </p>
            <p style={{ marginTop: 8 }}>
              Adding two vertical poles (<strong style={{ color: BACK_EMF_PHASE_COLORS.B }}>Phase B</strong>) perpendicular to the horizontal poles (<strong style={{ color: BACK_EMF_PHASE_COLORS.A }}>Phase A</strong>) inside a circular steel back-iron ring lets the stator point B in <em>any</em> direction.
            </p>
          </section>
        </>
      ) : (
        <>
          {solveStatus ? (
            <p className="rotating-field-solving-indicator" role="status"><i /> {solveStatus}</p>
          ) : null}
          {showingMotorEvidence ? motorEvidence : fieldEvidence ?? (
            <section className="lesson-lab-card rotating-field-recipe" aria-label="Waiting for the solve">
              <h3>Waiting for solve</h3>
              <p>Solved phase currents, bore field angle, and rotor lag will appear here.</p>
            </section>
          )}
        </>
      )}
      <details className="lesson-lab-details">
        <summary>Reference · Terms ({LESSON_SEVEN_TERMS.length})</summary>
        <div className="lesson-lab-details-body">
          <LessonTerms terms={LESSON_SEVEN_TERMS} />
        </div>
      </details>
    </LessonLabPanel>
  );

  if (quizOpen) {
    return (
      <LessonLab className="rotating-field-lab">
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
                <a className="learning-primary-button" href="/tutorials/three-phase-motor">Next: Three Wires, One Rotating Field →</a>
              ) : (
                <button type="button" className="learning-primary-button" disabled>Complete check →</button>
              )}
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => setQuizOpen(false)}>← Play cycle</LessonLink>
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
                label: 'Rotating field & synchronous spin',
                status: quizPassed || lessonComplete ? 'done' : 'active',
                summary: quizPassed || lessonComplete ? 'Passed ✓' : `${QUIZ.length} questions`,
                content: (
                  <p className="lesson-lab-note">Answer all {QUIZ.length} questions on the stage. Your solved frames stay live on the right.</p>
                ),
              },
            ]}
          />
        </LessonLabPanel>
      </LessonLab>
    );
  }

  if (lessonStage === 'design') {
    const physical = designDiagramMode === 'physical';
    const showingTwoPhase = designRecapView === 'setup-2p';
    return (
      <LessonLab className="rotating-field-lab">
        {inspectPanel}
        <LessonLabStage>
          <LessonLabCanvas className="rotating-field-canvas">
            <LessonLabViewport
              label={showingTwoPhase ? 'Four-pole two-phase stator · not solved yet' : 'Lesson 5 recap · one-phase horizontal poles'}
              className={physical ? '' : 'is-centered'}
            >
              <div className="rotating-field-recap-stage">
                <div className="rotating-field-recap-switch" role="group" aria-label="Recap versus two-phase setup">
                  <button
                    type="button"
                    className={designRecapView === 'recap-1p' ? 'is-active' : ''}
                    aria-pressed={designRecapView === 'recap-1p'}
                    onClick={() => setDesignRecapView('recap-1p')}
                  >
                    Lesson 5 · 1 phase (2 poles)
                  </button>
                  <button
                    type="button"
                    className={designRecapView === 'setup-2p' ? 'is-active' : ''}
                    aria-pressed={designRecapView === 'setup-2p'}
                    onClick={() => setDesignRecapView('setup-2p')}
                  >
                    Add Phase B · 4 poles
                  </button>
                </div>
                {physical ? (
                  <TwoPhaseMotor3D
                    electricalAngleDeg={showingTwoPhase ? 45 : 0}
                    rotorAngleDeg={showingTwoPhase ? 30 : 0}
                    phaseACurrentA={showingTwoPhase ? 5.7 : 8}
                    phaseBCurrentA={showingTwoPhase ? 5.7 : 0}
                    fieldMode={showingTwoPhase ? 'combined' : 'phase_a'}
                    showStator
                    showRotor
                    showPhaseB={showingTwoPhase}
                    showBackIron={showingTwoPhase}
                  />
                ) : (
                  <StatorRecapDiagram view={designRecapView} />
                )}
              </div>
            </LessonLabViewport>
            <LessonDock<DesignDiagramMode>
              tabs={[
                { id: 'slice', label: '2D', title: 'The cross-section the solver works on' },
                { id: 'physical', label: '3D', title: 'The four-pole steel stator in 3D' },
              ]}
              tab={designDiagramMode}
              onTab={setDesignDiagramMode}
            />
          </LessonLabCanvas>
        </LessonLabStage>
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker="Experiment · Predict"
          title="Rotating-field prediction"
          label="Rotating-field prediction"
          footer={(
            <LessonNextStep restart={false}>
              <button
                type="button"
                className="learning-primary-button"
                disabled={!predictionCorrect}
                onClick={() => {
                  enterSolveStage();
                  void solveStatorSweeps();
                }}
              >
                {predictionCorrect ? 'Solve four-pole rotating field →' : 'Pick correct pattern ↑'}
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
            recommendedId={predictionCorrect ? 'verdict' : 'predict'}
            items={[
              {
                id: 'predict',
                label: 'Predict: current pattern across A & B',
                status: predictionCorrect ? 'done' : 'active',
                summary: predictionCorrect ? '90°-shifted phases ✓' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">What phase relationship between Phase A and Phase B rotates B smoothly?</LessonQuestion>
                    <LessonChoices
                      label="Current pattern prediction"
                      value={prediction}
                      onChange={setPrediction}
                      correctId="quadrature"
                      options={[
                        { id: 'together', label: 'Identical phases', detail: 'Both pole pairs rise and fall in lockstep.' },
                        { id: 'quadrature', label: '90°-shifted phases', detail: 'Phase A follows cosine; Phase B follows sine.' },
                        { id: 'one-phase', label: 'One phase only', detail: 'Keep horizontal poles flipping left ↔ right.' },
                      ]}
                    />
                    {prediction && !predictionCorrect ? (
                      <div className="mx-verdict is-warn" role="status">
                        <strong>Stuck on one axis</strong>
                        <span>Look for perpendicular phases separated by a quarter-cycle (90°).</span>
                      </div>
                    ) : null}
                  </>
                ),
              },
              {
                id: 'verdict',
                label: 'Quadrature rotating vector',
                status: predictionCorrect ? 'done' : 'locked',
                summary: predictionCorrect ? 'cos θ + j·sin θ sweeps 360°' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>Exact ✓: 90°-shifted phases rotate B</strong>
                    <span>Perpendicular cosine and sine currents trace one smooth circular field.</span>
                  </div>
                ),
              },
            ]}
          />
        </LessonLabPanel>
      </LessonLab>
    );
  }

  if (labPart === 'motor') {
    const threeD = Boolean(motorDisplayFrame) && viewMode === 'three';
    return (
      <LessonLab className="rotating-field-lab">
        {inspectPanel}
        <LessonLabStage>
          <LessonLabCanvas className="rotating-field-canvas">
            {motorDisplayFrame ? (
              <LessonLabViewport
                label={`Four-pole PM motor · ${motorModeLabel}`}
                hint={motorFrame ? <>θ<sub>e</sub> = {displayCycleAngle(activeElectricalAngle)}°</> : 'Geometry only, field not solved yet'}
              >
                {threeD ? (
                  <TwoPhaseMotor3D
                    electricalAngleDeg={motorFieldTargetAngle}
                    rotorAngleDeg={motorDisplayFrame.rotor_angle_deg}
                    phaseACurrentA={motorDisplayFrame.phase_a_current_a}
                    phaseBCurrentA={motorDisplayFrame.phase_b_current_a}
                    fieldMode={motorFieldMode}
                    showStator={showElectromagnets}
                    showRotor={showPmRotor}
                    playing={playing}
                  />
                ) : (
                  <MeshViewer
                    meshData={renderFrame ?? motorDisplayFrame}
                    embedded
                    compactEmbedded
                    toolbarMode="zoom-only"
                    zoomControlsSlot={zoomSlot}
                    showMeshEdges={showMesh || !motorFrame}
                    showFieldIntensity={showFluxDensity && Boolean(motorFrame)}
                    fieldIntensityRange={MOTOR_FLUX_DENSITY_RANGE}
                    smoothFieldIntensity
                    fieldLinesVisible={showFieldLines && Boolean(motorFrame)}
                    animateFieldArrows={playing && showFieldLines}
                    preserveViewportOnMeshChange
                    viewportPanEnabled={false}
                    pointLabels={coilMarkers}
                    directionVectors={feaOnly ? [] : directionVectors}
                    dipoleMarkers={!feaOnly && showPmRotor ? [{
                      xMm: 0,
                      yMm: 0,
                      angleDeg: motorDisplayFrame.rotor_angle_deg,
                      lengthMm: motorDisplayFrame.rotor_radius_mm * 1.92,
                      thicknessMm: motorDisplayFrame.rotor_radius_mm * 0.84,
                      shape: 'disc',
                      rotorRadiusMm: motorDisplayFrame.rotor_radius_mm,
                      outlineOnly: motorFieldMode === 'stator',
                      animateTorque: playing && motorFieldMode !== 'stator',
                      torqueDirection: motorFieldMode === 'stator' ? undefined : direction === 1 ? 'ccw' : 'cw',
                    }] : []}
                  />
                )}
              </LessonLabViewport>
            ) : (
              <LessonLabViewport label="Four-pole PM motor" hint="Loading the geometry" className="is-centered">
                <StatorRecapDiagram view="setup-2p" />
              </LessonLabViewport>
            )}
            {renderViewDock(!motorFrame)}
          </LessonLabCanvas>
        </LessonLabStage>
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker={stepKicker}
          title="Four-pole PM motor lab"
          label="Four-pole PM motor experiment"
          footer={(
            <LessonNextStep restart={false}>
              <button
                type="button"
                className="learning-primary-button"
                disabled={busyMotor || (Boolean(motorSweep) && !motorLabComplete && playing)}
                onClick={handleMotorPrimary}
              >
                {motorPrimaryLabel}
              </button>
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => handleHeaderStepSelect('field')}>← Rotate B</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
              </div>
            </LessonNextStep>
          )}
        >
          {motorFrame ? (
            <LessonAccordion
              resetKey="motor"
              recommendedId="cycle"
              items={[
                {
                  id: 'cycle',
                  label: 'Field source & cycle playback',
                  status: motorLabComplete ? 'done' : 'active',
                  summary: `${displayCycleAngle(motorElectricalAngle)}° · ${motorFieldMode}`,
                  content: (
                    <section className="rotating-field-controls" aria-label="Motor playback controls">
                      <div className="rotating-field-control-row">
                        <span>Field source</span><strong>{motorFieldMode === 'combined' ? 'Stator + rotor' : `${motorFieldMode === 'stator' ? 'Stator' : 'Rotor'} only`}</strong>
                      </div>
                      <LessonSegmented<MotorFieldMode>
                        stretch
                        label="Motor field source"
                        value={motorFieldMode}
                        onChange={(mode) => void selectMotorFieldMode(mode)}
                        options={[
                          { id: 'stator', label: 'Stator', disabled: Boolean(busyMotorFieldMode), title: 'The field of the winding currents alone' },
                          { id: 'rotor', label: 'Rotor', disabled: Boolean(busyMotorFieldMode), title: 'The field of the permanent magnet alone' },
                          { id: 'combined', label: 'Combined', disabled: Boolean(busyMotorFieldMode), title: 'Both sources together' },
                        ]}
                      />
                      {renderAngleControls({
                        sliderId: 'rotating-field-motor-angle',
                        sliderLabel: 'Solved motor angle frame',
                        angleText: displayCycleAngle(motorElectricalAngle),
                        angleDeg: motorElectricalAngle,
                        max: motorFrames.length,
                        value: motorFrameIndex,
                        onSelectAngle: selectMotorAngle,
                      })}
                    </section>
                  ),
                },
                {
                  id: 'drive',
                  label: 'Sequence & phase amplitudes',
                  status: 'active',
                  summary: `${direction === 1 ? 'CCW' : 'CW'} · ${phaseAPeakA} A / ${phaseBPeakA} A`,
                  content: renderDriveControls('rotating-field-motor-angle'),
                },
              ]}
            />
          ) : (
            <LessonAccordion
              resetKey="motor-wait"
              recommendedId="motor-wait"
              items={[
                {
                  id: 'motor-wait',
                  label: 'Solve four-pole PM motor',
                  status: 'active',
                  summary: busyMotor ? 'Solving…' : 'Ready',
                  content: (
                    <p className="lesson-lab-note">
                      {busyMotor
                        ? 'FEA is solving the angle-dependent motor frames in the background.'
                        : 'Run the motor sweep below to solve four wound poles, back-iron, and the PM rotor.'}
                    </p>
                  ),
                },
              ]}
            />
          )}
          {error ? <p className="lesson-lab-error">{error}</p> : null}
        </LessonLabPanel>
      </LessonLab>
    );
  }

  // Step 2: Rotate B — 4-pole circular back-iron stator isolating Phase A, Phase B, and A + B
  const fieldThreeD = Boolean(phaseViewerFrame) && viewMode === 'three';
  const step2ThreeDMode: RotatingFieldMotorFieldComponent = phaseFieldMode === 'phase-a'
    ? 'phase_a'
    : phaseFieldMode === 'phase-b'
      ? 'phase_b'
      : 'stator';

  return (
    <LessonLab className="rotating-field-lab">
      {inspectPanel}
      <LessonLabStage>
        <LessonLabCanvas className="rotating-field-canvas">
          {phaseViewerFrame && statorCombinedSweep ? (
            <LessonLabViewport
              label={`Four-pole stator · ${fieldModeLabel}`}
              hint={<>θ<sub>e</sub> = {displayAngle(activeElectricalAngle)}°</>}
            >
              {fieldThreeD ? (
                <TwoPhaseMotor3D
                  electricalAngleDeg={phaseViewerFrame.field_target_angle_deg}
                  rotorAngleDeg={phaseViewerFrame.field_target_angle_deg}
                  phaseACurrentA={phaseViewerFrame.phase_a_current_a}
                  phaseBCurrentA={phaseViewerFrame.phase_b_current_a}
                  fieldMode={step2ThreeDMode}
                  showStator={showElectromagnets}
                  showRotor={false}
                  showPhaseB={phaseFieldMode !== 'phase-a'}
                  playing={playing}
                />
              ) : (
                <MeshViewer
                  meshData={renderFrame ?? phaseViewerFrame}
                  embedded
                  compactEmbedded
                  toolbarMode="zoom-only"
                  zoomControlsSlot={zoomSlot}
                  showMeshEdges={showMesh}
                  showFieldIntensity={showFluxDensity}
                  fieldIntensityRange={MOTOR_FLUX_DENSITY_RANGE}
                  smoothFieldIntensity
                  fieldLinesVisible={showFieldLines}
                  animateFieldArrows={playing && showFieldLines}
                  preserveViewportOnMeshChange
                  viewportPanEnabled={false}
                  pointLabels={coilMarkers}
                  directionVectors={feaOnly ? [] : directionVectors}
                />
              )}
            </LessonLabViewport>
          ) : (
            <LessonLabViewport label="Four-pole stator · solving field" hint={busyField ? 'Solving…' : 'Not solved yet'} className="is-centered">
              <StatorRecapDiagram view="setup-2p" />
            </LessonLabViewport>
          )}
          {renderViewDock(!statorCombinedSweep)}
        </LessonLabCanvas>
      </LessonLabStage>
      <LessonLabPanel
        goal={goalCard}
        side="do"
        kicker={stepKicker}
        title="Four-pole rotating field"
        label="Four-pole stator rotating-field experiment"
        footer={(
          <LessonNextStep restart={false}>
            <button
              type="button"
              className="learning-primary-button"
              disabled={busyField || (Boolean(statorCombinedSweep) && inspectedZero && inspectedQuarter && !fieldCycleComplete && playing)}
              onClick={handleFieldPrimary}
            >
              {fieldPrimaryLabel}
            </button>
            <div className="lesson-lab-next-row">
              <LessonLink variant="back" onClick={() => handleHeaderStepSelect('predict')}>← Predict</LessonLink>
              <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
              {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
            </div>
          </LessonNextStep>
        )}
      >
        {statorCombinedSweep ? (
          <LessonAccordion
            resetKey="field"
            recommendedId="cycle"
            items={[
              {
                id: 'cycle',
                label: 'Phase source & cycle playback',
                status: fieldLabComplete ? 'done' : 'active',
                summary: `${displayAngle(fieldFrame?.electrical_angle_deg ?? 0)}° · ${fieldModeLabel}`,
                content: (
                  <section className="rotating-field-controls" aria-label="Field controls">
                    <div className="rotating-field-control-row">
                      <span>Field shown</span><strong>{fieldModeLabel}</strong>
                    </div>
                    <LessonSegmented<PhaseFieldMode>
                      stretch
                      label="Solved phase contribution"
                      value={phaseFieldMode}
                      onChange={selectPhaseContribution}
                      options={[
                        { id: 'phase-a', label: 'Phase A', title: 'Horizontal poles alone (Lesson 5 single-phase axis)' },
                        { id: 'phase-b', label: 'Phase B', title: 'Vertical poles alone (new orthogonal axis)' },
                        { id: 'combined', label: 'A + B', title: 'Both phases together in 90° quadrature' },
                      ]}
                    />
                    {renderAngleControls({
                      sliderId: 'rotating-field-angle',
                      sliderLabel: 'Solved electrical angle frame',
                      angleText: displayAngle(fieldFrame?.electrical_angle_deg ?? 0),
                      angleDeg: fieldFrame?.electrical_angle_deg ?? 0,
                      max: Math.max(0, fieldFrames.length - 1),
                      value: fieldFrameIndex,
                      onSelectAngle: selectFieldAngle,
                    })}
                  </section>
                ),
              },
              {
                id: 'drive',
                label: 'Sequence & phase amplitudes',
                status: 'active',
                summary: `${direction === 1 ? 'CCW' : 'CW'} · ${phaseAPeakA} A / ${phaseBPeakA} A`,
                content: renderDriveControls('rotating-field-angle'),
              },
            ]}
          />
        ) : (
          <LessonAccordion
            resetKey="field-wait"
            recommendedId="field-wait"
            items={[
              {
                id: 'field-wait',
                label: 'Solve four-pole rotating field',
                status: 'active',
                summary: busyField ? 'Solving…' : 'Ready',
                content: (
                  <p className="lesson-lab-note">FEA solves Phase A, Phase B, and A + B inside the four-pole circular back-iron stator.</p>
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
