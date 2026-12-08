import React from 'react';
import { KnowledgeCheck } from './KnowledgeCheck';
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
  LessonSegmented,
  LessonTerms,
  LessonQuestion,
} from './lab/LessonLab';
import type { LessonAccordionItem, LessonTerm } from './lab/LessonLab';
import { BEMFActionMotor } from './LessonThreeBackEmf';
import { LessonFieldPlayback } from './LessonFieldPlayback';
import { MeshViewer } from './MeshViewer';
import {
  PENDING, Readout, fmtAmps, fmtKt, fmtKv, fmtRpm, fmtTorque, fmtVolts, fmtWatts,
} from './motorConstantsParts';
import {
  BatteryCeilingBoard,
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3Verdict,
  PowerBalanceDiagram,
  TorqueWaveformCard,
  TwoMotorsBoard,
} from './motorConstantsVisuals';
import { MotorCanvas, NO_CANVAS_OVERLAYS } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import { PUBLIC_PHASE_COLORS } from '../../public/motorPalette';
import { RpmField } from '../../public/RpmField';
import {
  PUBLIC_FIELD_PLAYBACK_MAX_RPM, PUBLIC_FIELD_PLAYBACK_MIN_RPM,
} from '../../public/fieldPlaybackTiming';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  FieldLinePlotData, MotorConstantsGeometryData, MotorConstantsLessonData, MotorConstantsMotor,
  MotorConstantsPlaybackData,
} from './lessonSolveTypes';
import {
  CORRECT_KT_PREDICTION, CORRECT_PRODUCT_PREDICTION, CORRECT_SCALE_PREDICTION, JOB, JOB_BATTERIES_V, KT_KV_PRODUCT,
  LAB_CURRENTS_A, LAB_HIGH_CURRENT_A, LAB_LOW_CURRENT_A, LAB_PREDICTION_RPM, LAB_REFERENCE_RPM,
  LAB_SPEEDS_RPM, OUTRUNNER_CURRENT_A,
  backEmfAtSpeed, compareComplete, completedMotorConstantsLabProgress,
  createMotorConstantsLabProgress, jobCheck, jobComplete, ktFromKv, loadComplete,
  motorConstantsLabReducer, outrunnerComplete, percentDifference, pointCurrentsRead, powerBalance,
  readStoredMotorConstantsProgress, smallestBatteryForJob, spinComplete,
} from './motorConstantsLab';
import type { KtPrediction, ProductPrediction, ScalePrediction } from './motorConstantsLab';
import { BEMF_LAB_BASELINE } from './lessonTenBackEmf';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonElevenMotorConstantsProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type AfterCompare = 'outrunner' | 'job' | 'check';
type Panel = LearningLessonStage | AfterCompare;
type CanvasView = 'field' | '3d' | 'line' | 'torque' | 'balance' | 'motors' | 'job';

const LESSON_ID = 'motor-constants';
const TORQUE_AXIS_MAX_A = 12;
/**
 * Playback speed each motor opens at, in rpm. It is slow motion for the eye, not
 * the speed of the reading: the outrunner has seven pole pairs, so it starts slower.
 */
const DEFAULT_PLAYBACK_RPM: Record<MotorConstantsMotor, number> = { inrunner: 20, outrunner: 5 };
/** The slower rate of the fallback that draws each position from the solver's own data. */
const FALLBACK_FRAMES_PER_SECOND = 5;
const LESSON_NINE_SHAFT_RADIUS_MM = 9;

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Spin', title: 'A spinning motor makes voltage', summary: 'Turn the shaft with nothing connected. The magnets alone make a voltage.' },
  { id: 'mesh', label: 'Load', title: 'Current makes torque', summary: 'Now push current through the windings and read how hard the motor turns.' },
  { id: 'solve', label: 'Compare', title: 'Two numbers, one motor', summary: 'You measured a speed number and a torque number. See why one fixes the other.' },
  { id: 'outrunner', label: 'Outrunner', title: 'Try it on a very different motor', summary: 'A drone motor with its rotor on the outside and 14 magnets. Does the same rule hold?' },
  { id: 'job', label: 'The job', title: 'Decide if it can do a job', summary: `Back to the first motor: can it give ${JOB.torqueNm} N·m at ${JOB.rpm.toLocaleString()} rpm? Kv answers the speed. Kt answers the torque.` },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five lab exercises are complete.' },
];

const PHASES = [
  { id: 'A', key: 'phase_a_V', label: 'Phase A', short: 'A', color: PUBLIC_PHASE_COLORS.A },
  { id: 'B', key: 'phase_b_V', label: 'Phase B', short: 'B', color: PUBLIC_PHASE_COLORS.B },
  { id: 'C', key: 'phase_c_V', label: 'Phase C', short: 'C', color: PUBLIC_PHASE_COLORS.C },
] as const;

const SCALE_OPTIONS: ReadonlyArray<{ id: ScalePrediction; label: string }> = [
  { id: 'same', label: 'About the same' },
  { id: 'double', label: 'About double' },
  { id: 'quadruple', label: 'About four times' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Back-EMF', definition: 'The voltage a spinning motor makes in its own windings, in volts (V). Magnets sweeping past the coils make it, with or without a battery connected. “Back” because it pushes against the battery.' },
  { term: 'Ke, the back-EMF constant', definition: 'Volts of back-EMF for every 1,000 rpm (V/krpm), as a meter reads them across two motor wires. You read this directly at 1,000 rpm in Lesson 9; here you turn it into Kv and link it to Kt.' },
  { term: 'Kv, the speed constant', definition: 'Ke flipped over: rpm for each volt (rpm/V). The volt here is the peak of the voltage between two wires, not the meter’s rms reading. Hobby motors are sold by it. Kv × battery volts is the fastest the motor can spin.' },
  { term: 'Rms and peak', definition: 'An AC voltage swings between plus and minus its peak. A meter shows its rms value: the steady voltage that would deliver the same power. For a sine wave the peak is √2 ≈ 1.414 times the rms. A battery has to beat the peak.' },
  { term: 'Kt, the torque constant', definition: 'Torque for each rms amp in a motor wire, in newton-meters per amp (N·m/A). Torque = Kt × current. Some datasheets count peak amps; their Kt is √2 ≈ 1.41 times smaller.' },
  { term: 'Line-line rms', definition: 'The meter reading between two of the three motor wires, in volts (V).' },
  { term: 'Phase voltage', definition: 'The voltage across one winding alone, which is what the waves show. The meter between two wires reads √3 ≈ 1.73 times a winding’s rms voltage, because it sees two windings whose voltages are out of step.' },
  { term: 'Rms current', definition: 'The effective AC current in each motor wire, in amperes (A). Currents in this lesson are rms.' },
  { term: 'Outrunner', definition: 'A motor whose rotor is a ring of magnets turning around the outside of the stator. Most drone and hobby motors are built this way.' },
  { term: 'Top speed, or no-load speed', definition: 'The speed where the back-EMF has climbed to meet the battery, in rpm. Nothing is left over to push current, so no torque is left either.' },
  { term: 'Q-axis current', definition: 'Current timed to line up with each winding’s back-EMF. It gives the most torque for each amp, and it is how this lesson drives the motor.' },
  { term: 'Power balance', definition: 'Power going in as electricity equals power coming out at the shaft, apart from losses. It is why Kv and Kt cannot be chosen separately.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'kv-sets-speed',
    prompt: 'A motor has Kv = 80 rpm/V. With no load on a 24 V battery, about how fast can it spin?',
    options: ['About 1,900 rpm.', 'About 80 rpm.', 'As fast as you like; Kv does not limit speed.'],
    correctIndex: 0,
    explanation: 'The motor speeds up until its back-EMF meets the battery: 80 rpm/V × 24 V ≈ 1,900 rpm. After that the battery cannot push any more current in.',
  },
  {
    id: 'current-sets-torque',
    prompt: 'You need twice the torque from the same motor. What has to double?',
    options: ['The battery voltage.', 'The current.', 'The Kv.'],
    correctIndex: 1,
    explanation: 'Torque = Kt × current. Voltage buys speed, not torque, and Kv is fixed by how the motor is built. How far the current can go is set by heat, which Lesson 12 measures.',
  },
  {
    id: 'kt-from-kv',
    prompt: 'A datasheet gives Kv = 200 rpm/V and no torque constant. What is Kt?',
    options: [
      'It cannot be known without a torque test.',
      'About 0.058 N·m per amp.',
      'About 0.58 N·m per amp.',
    ],
    correctIndex: 1,
    explanation: 'Kv and Kt are one fact about the motor read two ways, so Kt ≈ 11.7 ÷ Kv = 11.7 ÷ 200 ≈ 0.058 N·m per rms amp. It holds for an inrunner or an outrunner. A real motor gives a little less at high current, when its steel saturates.',
  },
];

const solveKey = (motor: MotorConstantsMotor, amps: number) => `${motor}:${amps}`;

function samplePeriodicWaveform(angles: readonly number[], values: readonly number[], angleDeg: number): number {
  if (angles.length === 0 || values.length === 0) return 0;
  const wrapped = ((angleDeg % 360) + 360) % 360;
  let nearest = 0;
  let bestDist = Infinity;
  for (let i = 0; i < angles.length; i += 1) {
    const raw = Math.abs(angles[i] - wrapped);
    const dist = Math.min(raw, 360 - raw);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = i;
    }
  }
  return values[nearest] ?? 0;
}

function formatSignedPhaseVolts(value: number): string {
  const clean = Math.abs(value) < 0.05 ? 0 : value;
  const abs = Math.abs(clean);
  const digits = abs >= 100 ? 0 : 1;
  return `${clean > 0 ? '+' : ''}${clean.toFixed(digits)} V`;
}

/** Compact solved 3-phase back-EMF card for the right-hand Inspect panel. */
function WaveformCard({
  data,
  rpm,
  angleDeg,
  emptyMessage,
}: {
  data: MotorConstantsLessonData | null;
  rpm: number;
  angleDeg: number;
  emptyMessage: string;
}) {
  const emf = data?.back_emf ?? null;
  const markerAngle = ((angleDeg % 360) + 360) % 360;

  if (!data || !emf) {
    return (
      <section className="lesson-lab-card mc-wave-card" aria-label="Solved three-phase back-EMF waveforms">
        <div className="bemf-card-head">
          <h3>Induced 3-Phase BEMF</h3>
          <span className="bemf-card-pill">Pending spin</span>
        </div>
        <p className="mc-wave-card-empty">{emptyMessage}</p>
      </section>
    );
  }

  const W = 320;
  const H = 148;
  const left = 36;
  const right = W - 10;
  const top = 14;
  const bottom = H - 22;
  const zeroY = (top + bottom) / 2;
  const scale = rpm / data.reference_speed_rpm;
  const topSpeedScale = LAB_SPEEDS_RPM[LAB_SPEEDS_RPM.length - 1] / data.reference_speed_rpm;
  // One fixed axis for every speed, so the waves visibly grow as RPM doubles/triples.
  const peak = Math.max(1e-9, ...PHASES.flatMap((phase) => emf[phase.key].map(Math.abs)));
  const yMax = peak * topSpeedScale * 1.12;
  const x = (angle: number) => left + (angle / 360) * (right - left);
  const y = (volts: number) => zeroY - (volts / yMax) * ((bottom - top) / 2);
  const angles = [...emf.electrical_angle_deg, 360];
  const path = (values: number[]) => angles.map((angle, index) => (
    `${index === 0 ? 'M' : 'L'} ${x(angle).toFixed(1)} ${y(values[index % values.length] * scale).toFixed(1)}`
  )).join(' ');
  const markerX = x(markerAngle);
  const axisVolts = yMax / 1.12;
  const axisTick = axisVolts >= 10 ? `${Math.round(axisVolts)}` : axisVolts.toFixed(1);

  return (
    <section className="lesson-lab-card mc-wave-card" aria-label="Solved three-phase back-EMF waveforms">
      <div className="bemf-card-head">
        <h3>Induced 3-Phase BEMF</h3>
        <span className="bemf-card-pill">{Math.round(markerAngle)}° · {fmtRpm(rpm)}</span>
      </div>
      <div className="bemf-chart-legend" aria-hidden="true">
        {PHASES.map((phase) => (
          <span key={phase.id}><i style={{ background: phase.color }} />{phase.short}</span>
        ))}
        <span style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>one winding’s volts</span>
      </div>
      <svg className="mc-waveform" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Solved three phase back-EMF waveforms">
        <line x1={left} y1={zeroY} x2={right} y2={zeroY} className="bemf-plot-axis-line" />
        {[0, 90, 180, 270, 360].map((angle) => (
          <line key={angle} x1={x(angle)} y1={top} x2={x(angle)} y2={bottom} className="bemf-plot-grid" />
        ))}
        {PHASES.map((phase) => (
          <path key={phase.id} d={path(emf[phase.key])} fill="none" stroke={phase.color} className="bemf-plot-phase" />
        ))}
        <line x1={markerX} y1={top} x2={markerX} y2={bottom} className="bemf-plot-cursor" />
        {PHASES.map((phase) => {
          const sample = samplePeriodicWaveform(emf.electrical_angle_deg, emf[phase.key], markerAngle) * scale;
          return <circle key={phase.id} cx={markerX} cy={y(sample)} r="3.6" fill={phase.color} className="bemf-plot-dot" />;
        })}
        <text x={left - 5} y={y(axisVolts) + 3} textAnchor="end" className="bemf-plot-tick">+{axisTick}V</text>
        <text x={left - 5} y={zeroY + 3} textAnchor="end" className="bemf-plot-tick">0V</text>
        <text x={left - 5} y={y(-axisVolts) + 3} textAnchor="end" className="bemf-plot-tick">−{axisTick}V</text>
        {[0, 90, 180, 270, 360].map((angle) => (
          <text
            key={angle}
            x={x(angle)}
            y={H - 6}
            textAnchor={angle === 0 ? 'start' : angle === 360 ? 'end' : 'middle'}
            className="bemf-plot-tick"
          >
            {angle}°
          </text>
        ))}
      </svg>
      <div className="bemf-phase-strip" aria-label="Instantaneous phase voltages">
        {PHASES.map((phase) => {
          const sample = samplePeriodicWaveform(emf.electrical_angle_deg, emf[phase.key], markerAngle) * scale;
          return (
            <div key={phase.id} className="bemf-phase-cell">
              <span><i style={{ background: phase.color }} />{phase.label}</span>
              <output aria-live="off">{formatSignedPhaseVolts(sample)}</output>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** A straight line through the origin with the measured points on it. */
function SlopeChart({ label, xMax, yMax, slope, lineTo, beyond, points, marker, xUnit, yFormat, xFormat, lineLabel }: {
  label: string;
  xMax: number;
  yMax: number;
  slope: number;
  /** How far the line is drawn: only as far as has been measured, so it cannot give a prediction away. */
  lineTo: number;
  /** Names the region past the last measurement, when the line must not be read on into it. */
  beyond?: readonly string[];
  points: ReadonlyArray<{ x: number; y: number }>;
  marker: { x: number; y: number } | null;
  xUnit: string;
  yFormat: (value: number) => string;
  xFormat: (value: number) => string;
  lineLabel: string;
}) {
  const W = 440;
  const H = 250;
  const left = 58;
  const right = W - 26;
  const top = 22;
  const bottom = H - 36;
  const x = (value: number) => left + (value / xMax) * (right - left);
  const y = (value: number) => bottom - (value / yMax) * (bottom - top);
  return (
    <svg className="bemf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <line x1={left} y1={bottom} x2={right} y2={bottom} className="bemf-chart-grid" />
      <line x1={left} y1={top} x2={left} y2={bottom} className="bemf-chart-grid" />
      {[0.25, 0.5, 0.75, 1].map((fraction) => (
        <line key={fraction} x1={x(xMax * fraction)} y1={top} x2={x(xMax * fraction)} y2={bottom} className="bemf-chart-grid is-muted" />
      ))}
      {beyond && lineTo < xMax ? (
        <g>
          <rect x={x(lineTo)} y={top} width={right - x(lineTo)} height={bottom - top} className="mc-chart-beyond" />
          {beyond.map((line, index) => (
            <text key={line} x={(x(lineTo) + right) / 2} y={bottom - 34 + index * 12} textAnchor="middle" className="mc-chart-beyond-label">{line}</text>
          ))}
        </g>
      ) : null}
      <line x1={x(0)} y1={y(0)} x2={x(lineTo)} y2={y(slope * lineTo)} className="mc-chart-slope" />
      {points.map((point) => (
        <circle key={`${point.x}`} cx={x(point.x)} cy={y(point.y)} r="5" className="mc-chart-point" />
      ))}
      {marker ? (
        <>
          <line x1={x(marker.x)} y1={top} x2={x(marker.x)} y2={bottom} className="bemf-chart-marker-line" />
          <circle cx={x(marker.x)} cy={y(marker.y)} r="6" className="bemf-chart-marker" />
          {/* The line rises to the right, so a label up and to the left of the point stays clear of it. */}
          <text x={Math.max(x(marker.x) - 10, left + 130)} y={Math.max(y(marker.y) - 14, top + 30)} textAnchor="end" className="bemf-chart-label is-live">
            {yFormat(marker.y)} at {xFormat(marker.x)}
          </text>
        </>
      ) : null}
      <text x={left + 8} y={top + 12} className="bemf-chart-label">{lineLabel}</text>
      <text x={left} y={H - 10} className="bemf-chart-axis">0 {xUnit}</text>
      <text x={right} y={H - 10} textAnchor="end" className="bemf-chart-axis">{xFormat(xMax)}</text>
      <text x={left - 8} y={y(yMax) + 10} textAnchor="end" className="bemf-chart-axis">{yFormat(yMax)}</text>
    </svg>
  );
}

export const LearningLessonElevenMotorConstants: React.FC<LearningLessonElevenMotorConstantsProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(motorConstantsLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedMotorConstantsLabProgress()
      : readStoredMotorConstantsProgress(readLessonSession(LESSON_ID).labProgress) ?? createMotorConstantsLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const storedAfterCompareRef = React.useRef(readLessonSession(LESSON_ID).afterCompare);

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  /** Which of the exercises after Compare is open, if any. */
  const [afterCompare, setAfterCompare] = React.useState<AfterCompare | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterCompare', afterCompare); }, [afterCompare]);
  const [solves, setSolves] = React.useState<Record<string, MotorConstantsLessonData>>({});
  const [solving, setSolving] = React.useState<{ key: string; silent: boolean } | null>(null);
  /** Motors whose Spin button has been pressed; the reading is revealed once its solve is in. */
  const [spinRequested, setSpinRequested] = React.useState<Record<MotorConstantsMotor, boolean>>({ inrunner: false, outrunner: false });
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [rpm, setRpm] = React.useState<number>(LAB_REFERENCE_RPM);
  const [currentA, setCurrentA] = React.useState<number>(LAB_LOW_CURRENT_A);
  const [batteryV, setBatteryV] = React.useState<number | null>(null);
  const [triedBatteries, setTriedBatteries] = React.useState<number[]>([]);
  const [canvasView, setCanvasView] = React.useState<CanvasView>('field');
  const [frameIndex, setFrameIndex] = React.useState(0);
  const [playing, setPlaying] = React.useState(true);
  const [playbackRpm, setPlaybackRpm] = React.useState(DEFAULT_PLAYBACK_RPM);
  // The field is easiest to follow as connected lines; the arrows are there to switch on.
  const [showFluxLines, setShowFluxLines] = React.useState(true);
  const [showFieldLines, setShowFieldLines] = React.useState(false);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [fieldFrame, setFieldFrame] = React.useState<{ id: string; data: FieldLinePlotData } | null>(null);
  const [fieldFrameError, setFieldFrameError] = React.useState(false);
  /** The drawn field of each solve, or 'failed' when it could not be drawn. */
  const [playbacks, setPlaybacks] = React.useState<Record<string, MotorConstantsPlaybackData | 'failed'>>({});
  const [designs, setDesigns] = React.useState<Partial<Record<MotorConstantsMotor, MotorConstantsGeometryData>>>({});
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeDockSlot, setThreeDockSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeResetSignal, setThreeResetSignal] = React.useState(0);
  const [knowledgePassed, setKnowledgePassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const fieldFrameCacheRef = React.useRef(new Map<string, FieldLinePlotData>());
  const checkRef = React.useRef<HTMLDivElement | null>(null);
  const mountedRef = React.useRef(true);
  const inFlightRef = React.useRef(false);
  /** The last solve asked for, so a failed one can be asked for again. */
  const lastRequestRef = React.useRef<{ motor: MotorConstantsMotor; amps: number; silent: boolean } | null>(null);
  React.useEffect(() => {
    // Set on every mount: development mode mounts, unmounts and mounts again.
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const spinDone = spinComplete(progress);
  const loadDone = loadComplete(progress);
  const compareDone = compareComplete(progress);
  const outrunnerDone = outrunnerComplete(progress);
  const labDone = jobComplete(progress);

  // Route stage names stay compatible, but cannot skip an exercise.
  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !spinDone ? 'design'
    : !loadDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterCompare === null || !compareDone ? lessonStage
    : afterCompare === 'check' && labDone ? 'check'
      : afterCompare !== 'outrunner' && outrunnerDone ? 'job' : 'outrunner';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';
  const onOutrunner = panel === 'outrunner';

  const noLoad = solves[solveKey('inrunner', 0)] ?? null;
  const low = solves[solveKey('inrunner', LAB_LOW_CURRENT_A)] ?? null;
  const high = solves[solveKey('inrunner', LAB_HIGH_CURRENT_A)] ?? null;
  const outNoLoad = solves[solveKey('outrunner', 0)] ?? null;
  const outLoaded = solves[solveKey('outrunner', OUTRUNNER_CURRENT_A)] ?? null;
  // A solve can be in hand before its reading has been earned (the motor is
  // drawn before it is spun, and Reset lab keeps the solves): the checkpoints,
  // not the data, decide what is shown.
  const ke = progress.spun ? noLoad?.Ke_V_per_krpm ?? null : null;
  const kv = progress.spun ? noLoad?.Kv_rpm_per_V ?? null : null;
  const torqueLow = progress.lowSolved ? low?.avg_torque_Nm ?? null : null;
  const torqueHigh = progress.highSolved ? high?.avg_torque_Nm ?? null : null;
  const ktLow = progress.lowSolved ? low?.Kt_Nm_per_A_rms ?? null : null;
  const ktHigh = progress.highSolved ? high?.Kt_Nm_per_A_rms ?? null : null;
  const voltsNow = ke === null ? null : backEmfAtSpeed(ke, rpm);
  const ktPredicted = kv === null ? null : ktFromKv(kv);
  const outKe = progress.outrunnerSpun ? outNoLoad?.Ke_V_per_krpm ?? null : null;
  const outKv = progress.outrunnerSpun ? outNoLoad?.Kv_rpm_per_V ?? null : null;
  const outTorque = progress.outrunnerLoaded ? outLoaded?.avg_torque_Nm ?? null : null;
  const outKt = progress.outrunnerLoaded ? outLoaded?.Kt_Nm_per_A_rms ?? null : null;
  const outKtPredicted = outKv === null ? null : ktFromKv(outKv);

  // `silent` is the no-load solve run ahead of the Spin button, so the motor
  // can be drawn before it is spun. Spinning is recorded by the button, below.
  const runSolve = React.useCallback((motor: MotorConstantsMotor, amps: number, silent = false) => {
    // One solve at a time. The ref holds across development mode's double
    // mount, where the state below has not yet updated.
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    lastRequestRef.current = { motor, amps, silent };
    setSolving({ key: solveKey(motor, amps), silent });
    setSolveError(null);
    solveClient.fetchMotorConstantsSolve(amps, motor).then((data) => {
      if (!mountedRef.current) return;
      setSolves((current) => ({ ...current, [solveKey(motor, amps)]: data }));
      setFrameIndex(0);
      if (amps === 0) return;
      dispatch(motor === 'outrunner' ? { type: 'outrunner-loaded' } : { type: 'solved', currentA: amps });
    }).catch((error: unknown) => {
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The solve did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(null);
    });
  }, [solveClient]);

  // A reopened lesson has its checkpoints but not its numbers: measure again,
  // one solve at a time. The local app answers repeats from memory.
  // The no-load solve of the motor on show is also fetched ahead of its Spin
  // button, to draw the motor.
  const missingSolve: [MotorConstantsMotor, number] | null = !noLoad ? ['inrunner', 0]
    : progress.lowSolved && !low ? ['inrunner', LAB_LOW_CURRENT_A]
      : progress.highSolved && !high ? ['inrunner', LAB_HIGH_CURRENT_A]
        : (progress.outrunnerSpun || onOutrunner) && !outNoLoad ? ['outrunner', 0]
          : progress.outrunnerLoaded && !outLoaded ? ['outrunner', OUTRUNNER_CURRENT_A] : null;
  const missingKey = missingSolve ? solveKey(...missingSolve) : null;
  React.useEffect(() => {
    if (missingSolve !== null && solving === null && solveError === null) runSolve(...missingSolve, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey, runSolve, solveError, solving]);

  // Spin: the reading is revealed as soon as the no-load solve is in hand.
  React.useEffect(() => {
    if (spinRequested.inrunner && noLoad) dispatch({ type: 'spun' });
    if (spinRequested.outrunner && outNoLoad) dispatch({ type: 'outrunner-spun' });
  }, [noLoad, outNoLoad, spinRequested]);
  const spin = (motor: MotorConstantsMotor) => {
    setSolveError(null);
    setSpinRequested((current) => ({ ...current, [motor]: true }));
  };
  // A failed solve is asked for again. A no-load or re-measuring solve comes
  // back through the missing-solve effect once the error is cleared; a button's
  // solve is run again here.
  const retrySolve = () => {
    const last = lastRequestRef.current;
    setSolveError(null);
    if (last && !last.silent) runSolve(last.motor, last.amps);
  };

  // Fetch geometry for the active motor so both the pre-spin 2D view and the 3D motor cutaway work at every step.
  const shownMotor: MotorConstantsMotor = onOutrunner ? 'outrunner' : 'inrunner';
  const design = designs[shownMotor] ?? null;
  React.useEffect(() => {
    if (design) return undefined;
    let cancelled = false;
    solveClient.fetchMotorConstantsGeometry(shownMotor).then((data) => {
      if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [shownMotor]: data }));
    }).catch(() => { /* The lesson still works; the picture arrives with the spin. */ });
    return () => { cancelled = true; };
  }, [design, shownMotor, solveClient]);

  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = panel === 'job'
    ? [{ id: 'job', label: 'Top speed' }, { id: '3d', label: '3D motor', disabled: !design }]
    : onOutrunner
      ? [
        { id: 'field', label: 'Solved field' },
        { id: '3d', label: '3D motor', disabled: !design },
        { id: 'motors', label: 'Two motors' },
      ]
      : [
        { id: 'field', label: 'Solved field' },
        { id: '3d', label: '3D motor', disabled: !design },
        { id: 'line', label: 'Volts vs. speed' },
        { id: 'torque', label: 'Torque vs. current', disabled: !low },
        { id: 'balance', label: 'Power in and out', disabled: !progress.compared },
      ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;

  // The solve whose field the canvas shows: the one the open exercise is about.
  const fieldSolve = onOutrunner ? outLoaded ?? outNoLoad
    : panel === 'design' ? noLoad
      : panel === 'mesh' ? high ?? low ?? noLoad
        : (currentA === LAB_HIGH_CURRENT_A ? high : low) ?? noLoad;
  // Before a motor is spun only its cross-section is drawn: no field, no voltages.
  const revealed = onOutrunner ? progress.outrunnerSpun : progress.spun;
  const waveSolve = !revealed ? null : onOutrunner ? outNoLoad : noLoad;
  const frames = fieldSolve?.field_line_frames ?? [];
  const activeFrame = frames.length > 0 ? frames[revealed ? frameIndex % frames.length : 0] : null;
  const activeFrameId = activeFrame?.field_frame_artifact.artifact_id ?? null;
  const frameAngleDeg = activeFrame?.angle_deg ?? 0;
  // Use `shownView` (not raw `canvasView`) so falling back to `'field'` while
  // another tab (e.g. `'balance'` on Step 3) is still disabled still fetches playback.
  const fieldShown = shownView === 'field' && !checkOpen;

  // The drawn field of the solve on show. It takes a few seconds to draw, so
  // it is asked for after the solve has answered: the readings never wait for it.
  const fieldKey = fieldSolve ? solveKey(fieldSolve.motor, fieldSolve.phase_current_rms_A) : null;
  const playbackEntry = fieldKey ? playbacks[fieldKey] : undefined;
  const playback = playbackEntry && playbackEntry !== 'failed' ? playbackEntry : null;
  React.useEffect(() => {
    if (!revealed || !fieldShown || !fieldSolve || !fieldKey || playbackEntry !== undefined) return undefined;
    let cancelled = false;
    solveClient.fetchMotorConstantsPlayback(fieldSolve.phase_current_rms_A, fieldSolve.motor).then((data) => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [fieldKey]: data }));
    }).catch(() => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [fieldKey]: 'failed' }));
    });
    return () => { cancelled = true; };
  }, [fieldKey, fieldShown, fieldSolve, playbackEntry, revealed, solveClient]);

  React.useEffect(() => {
    // Only the fallback draws from the solver's own data.
    if (!fieldShown || !activeFrameId || !revealed || playbackEntry !== 'failed') return undefined;
    const cached = fieldFrameCacheRef.current.get(activeFrameId);
    if (cached) {
      setFieldFrame({ id: activeFrameId, data: cached });
      setFieldFrameError(false);
      return undefined;
    }
    let cancelled = false;
    solveClient.fetchSolveFieldFrameArtifact(activeFrameId).then((payload) => {
      if (cancelled || !mountedRef.current) return;
      const frame = payload.field_line_frame as unknown as FieldLinePlotData;
      if (!Array.isArray(frame.nodes_mm) || frame.nodes_mm.length === 0) throw new Error('empty frame');
      fieldFrameCacheRef.current.set(activeFrameId, frame);
      setFieldFrame({ id: activeFrameId, data: frame });
      setFieldFrameError(false);
    }).catch(() => {
      if (cancelled || !mountedRef.current) return;
      setPlaying(false);
      setFieldFrameError(true);
    });
    return () => { cancelled = true; };
  }, [activeFrameId, fieldShown, playbackEntry, revealed, solveClient]);

  // Step to the next solved rotor position only once the shown one has
  // arrived, so playback never asks for more frames than it can draw.
  const frameReady = fieldFrame !== null && fieldFrame.id === activeFrameId;
  // A frame of the solve on show; never the last motor's picture under this one's label.
  const frameBelongs = fieldFrame !== null
    && frames.some((frame) => frame.field_frame_artifact.artifact_id === fieldFrame.id);
  React.useEffect(() => {
    if (playbackEntry !== 'failed') return undefined;
    if (!playing || !revealed || !fieldShown || !frameReady || frames.length < 2) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = window.setTimeout(() => {
      setFrameIndex((index) => (index + 1) % frames.length);
    }, 1000 / FALLBACK_FRAMES_PER_SECOND);
    return () => window.clearTimeout(timer);
  }, [fieldShown, frameReady, frames.length, playbackEntry, playing, frameIndex, revealed]);

  const openPanel = React.useCallback((next: Panel) => {
    const after = next === 'outrunner' || next === 'job' || next === 'check' ? next : null;
    const nextStage: LearningLessonStage = after ? 'solve' : next as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterCompare(after);
    setFrameIndex(0);
    setCanvasView(next === 'design' || next === 'outrunner' ? 'field'
      : next === 'mesh' ? 'torque' : next === 'job' ? 'job' : 'balance');
  }, [onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    if (storedStage === 'mesh') openPanel(storedStage);
    if (storedStage === 'solve') {
      const storedAfter = storedAfterCompareRef.current;
      openPanel(storedAfter === 'outrunner' || storedAfter === 'job' || storedAfter === 'check' ? storedAfter : 'solve');
    }
  });

  React.useEffect(() => {
    if (checkOpen) checkRef.current?.focus({ preventScroll: true });
  }, [checkOpen]);
  React.useEffect(() => {
    if (labDone && knowledgePassed) setLessonComplete(LESSON_ID, true);
  }, [labDone, knowledgePassed, setLessonComplete]);

  // The point on screen when the power check opens counts as read.
  React.useEffect(() => {
    if (panel === 'solve' && progress.compared) dispatch({ type: 'inspect-point', rpm, currentA });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, progress.compared]);

  const selectSpeed = (nextRpm: number) => {
    setRpm(nextRpm);
    if (panel === 'design') dispatch({ type: 'inspect-speed', rpm: nextRpm });
    if (panel === 'solve') dispatch({ type: 'inspect-point', rpm: nextRpm, currentA });
  };
  const selectCurrent = (nextCurrentA: number) => {
    setCurrentA(nextCurrentA);
    if (panel === 'solve') dispatch({ type: 'inspect-point', rpm, currentA: nextCurrentA });
  };
  const selectBattery = (volts: number) => {
    setBatteryV(volts);
    setTriedBatteries((tried) => (tried.includes(volts) ? tried : [...tried, volts]));
    if (kv === null || ktLow === null) return;
    dispatch({ type: 'try-battery', reachable: jobCheck({ kvRpmPerV: kv, ktNmPerA: ktLow, batteryV: volts, ...JOB }).reachable });
  };
  const resetLab = () => {
    dispatch({ type: 'reset' });
    setKnowledgePassed(false);
    setRpm(LAB_REFERENCE_RPM);
    setCurrentA(LAB_LOW_CURRENT_A);
    setBatteryV(null);
    setTriedBatteries([]);
    setSolveError(null);
    setSpinRequested({ inrunner: false, outrunner: false });
    setFrameIndex(0);
    setPlaying(true);
    openPanel('design');
  };

  const panelComplete: Record<Panel, boolean> = {
    design: spinDone, mesh: loadDone, solve: compareDone, outrunner: outrunnerDone,
    job: labDone, check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [spinDone, loadDone, compareDone, outrunnerDone, labDone, labDone && knowledgePassed];
    const available = [true, spinDone, loadDone, compareDone, outrunnerDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [spinDone, loadDone, compareDone, outrunnerDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 3 · Lesson 10',
    lessonNumber: 10, lessonCount: 22, title: 'What Kv Really Measures',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const awaitingSpin = (spinRequested.inrunner && !progress.spun) || (spinRequested.outrunner && !progress.outrunnerSpun);
  // A solve run ahead to draw the motor is not something the student is waiting for.
  const busy = solveError === null && ((solving !== null && !solving.silent) || awaitingSpin);
  const solvingNote = 'Solving the field at 96 rotor positions…';
  const predictionVerdict = (correct: boolean) => (correct ? 'You predicted it.' : 'Not what you predicted.');
  const kvRatio = kv !== null && outKv !== null ? outKv / kv : null;
  const productIn = kv !== null && ktLow !== null ? ktLow * kv : null;
  const productOut = outKv !== null && outKt !== null ? outKt * outKv : null;
  const batteryAnswer = kv === null ? null : smallestBatteryForJob(kv);
  const currentsRead = pointCurrentsRead(progress).length;
  // The worst mismatch of power in and out over the two currents, in whole percent.
  const balanceRange = ke === null || torqueLow === null || torqueHigh === null ? null
    : Math.max(1, Math.ceil(Math.max(
      ...[[LAB_LOW_CURRENT_A, torqueLow], [LAB_HIGH_CURRENT_A, torqueHigh]].map(([amps, torque]) => Math.abs(
        powerBalance({ keVPerKrpm: ke, torqueNm: torque, currentA: amps, rpm: LAB_REFERENCE_RPM }).differencePct,
      )),
    )));
  const jobReachers = kv === null ? [] : JOB_BATTERIES_V.filter((volts) => kv * volts >= JOB.rpm);
  const reservePct = BEMF_LAB_BASELINE.reservePct;
  const feedback: string = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? !progress.spun ? 'Spin the rotor. No battery is connected: the magnets alone make the voltage.'
          : progress.speedPrediction === null ? 'Before you change the speed, predict the reading at 2,000 rpm.'
            : !spinDone ? 'Now set 2,000 rpm and read the meter.'
              : `Twice the speed, twice the volts. ${predictionVerdict(progress.speedPrediction === CORRECT_SCALE_PREDICTION)}`
        : panel === 'mesh'
          ? !progress.lowSolved ? 'Drive 5 A through the windings and read the torque.'
            : progress.torquePrediction === null ? 'Before you raise the current, predict the torque at 10 A.'
              : !progress.highSolved ? 'Now drive 10 A and read the torque.'
                : `Twice the current, twice the torque. ${predictionVerdict(progress.torquePrediction === CORRECT_SCALE_PREDICTION)}`
          : panel === 'solve'
            ? progress.productPrediction === null ? 'Before you compare, predict what Kt × Kv comes to.'
              : !progress.compared ? 'Compare the Kt you measured with the one Kv predicts.'
                : !compareDone ? `Read the power at both currents (${currentsRead}/${LAB_CURRENTS_A.length}): pick a speed and a current.`
                  : `Power in equals power out at both currents. ${predictionVerdict(progress.productPrediction === CORRECT_PRODUCT_PREDICTION)}`
            : panel === 'outrunner'
              ? !progress.outrunnerSpun ? 'Spin the outrunner and read its Kv.'
                : progress.outrunnerPrediction === null ? 'Before you drive it, predict its torque constant from its Kv.'
                  : !progress.outrunnerLoaded ? `Now drive ${OUTRUNNER_CURRENT_A} A and read the torque.`
                    : `High Kv, low Kt, by the same rule. ${predictionVerdict(progress.outrunnerPrediction === CORRECT_KT_PREDICTION)}`
              : progress.batteryPrediction === null ? `Before you try the batteries, predict the smallest one that reaches ${JOB.rpm.toLocaleString()} rpm.`
                : !labDone ? 'Try the batteries. Find one that cannot reach the speed and one that can.'
                  : `Kv told you the volts the speed needs. Kt told you the amps the torque needs. ${predictionVerdict(progress.batteryPrediction === batteryAnswer)}`;

  // A finished step whose prediction missed reads red, not green.
  const predictionWrong = panel === 'design' ? progress.speedPrediction !== CORRECT_SCALE_PREDICTION
    : panel === 'mesh' ? progress.torquePrediction !== CORRECT_SCALE_PREDICTION
      : panel === 'solve' ? progress.productPrediction !== CORRECT_PRODUCT_PREDICTION
        : panel === 'outrunner' ? progress.outrunnerPrediction !== CORRECT_KT_PREDICTION
          : panel === 'job' ? progress.batteryPrediction !== batteryAnswer : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );

  const speedControl = (label: string) => (
    <div className="back-emf-field">
      <span>Speed</span>
      <LessonSegmented
        stretch
        label={label}
        value={String(rpm)}
        onChange={(value) => selectSpeed(Number(value))}
        options={LAB_SPEEDS_RPM.map((value) => ({ id: String(value), label: value.toLocaleString() }))}
      />
    </div>
  );
  const solveButton = (motor: MotorConstantsMotor, amps: number, label: string) => (
    <button type="button" className="learning-primary-button" disabled={busy || solving !== null}
      onClick={() => runSolve(motor, amps)}>
      {solveError ? `Retry: ${label}` : solving?.key === solveKey(motor, amps) ? 'Solving…' : label}
    </button>
  );
  const spinButton = (motor: MotorConstantsMotor, label: string) => (
    <button type="button" className="learning-primary-button" disabled={spinRequested[motor] && !solveError} onClick={() => spin(motor)}>
      {solveError ? `Retry: ${label}` : spinRequested[motor] ? 'Solving…' : label}
    </button>
  );
  const productOptions: ReadonlyArray<{ id: ProductPrediction; label: string }> = [
    { id: 'one', label: 'About 1' },
    { id: 'constant', label: `About ${KT_KV_PRODUCT.toFixed(1)}` },
    { id: 'kv', label: `About ${kv === null ? '…' : kv.toFixed(1)}` },
  ];
  const batteryOptions = JOB_BATTERIES_V.map((volts) => ({ id: String(volts), label: `${volts} V` }));
  const ktOptions: ReadonlyArray<{ id: KtPrediction; label: string }> = [
    { id: 'larger', label: `About ${Math.round(kvRatio ?? 0)} times larger` },
    { id: 'same', label: 'About the same' },
    { id: 'smaller', label: `About ${Math.round(kvRatio ?? 0)} times smaller` },
  ];

  const optionLabel = <Id extends string>(options: readonly { id: Id; label: string }[], id: Id | null) =>
    options.find((option) => option.id === id)?.label ?? undefined;

  const voltsAt = (speed: number) => (ke === null ? '…' : fmtVolts(backEmfAtSpeed(ke, speed)));

  const designSections: readonly LessonAccordionItem[] = [
    {
      id: 'spin',
      label: 'Spin rotor at 1,000 rpm',
      status: progress.spun ? 'done' : 'active',
      summary: progress.spun ? `${voltsAt(LAB_REFERENCE_RPM)} · ${kv === null ? '…' : fmtKv(kv)}` : undefined,
      content: !progress.spun ? (
        <>
          <p className="lesson-lab-note">In Lesson 9 you watched this 2p/6s motor generate back-EMF as it spun. Now spin it open-circuit at 1,000 rpm to turn that voltmeter reading into two datasheet constants: <strong>Ke</strong> and <strong>Kv</strong>.</p>
          {spinButton('inrunner', 'Spin the rotor')}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`Meter reads ${voltsAt(LAB_REFERENCE_RPM)} at 1,000 rpm`} tag="Open-circuit">
          <p className="ch3-verdict-body">The magnets sweep past the coils twice as fast at {LAB_PREDICTION_RPM.toLocaleString()} rpm.</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict',
      label: `Predict meter at ${LAB_PREDICTION_RPM.toLocaleString()} rpm`,
      status: progress.speedPrediction !== null ? 'done' : progress.spun ? 'active' : 'locked',
      summary: optionLabel(SCALE_OPTIONS, progress.speedPrediction),
      content: (
        <>
          <LessonQuestion>What will the meter read at {LAB_PREDICTION_RPM.toLocaleString()} rpm?</LessonQuestion>
          <LessonChoices
            label="Voltage prediction"
            options={SCALE_OPTIONS}
            value={progress.speedPrediction}
            correctId={spinDone ? CORRECT_SCALE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-speed', prediction })}
          />
        </>
      ),
    },
    {
      id: 'measure',
      label: `Set ${LAB_PREDICTION_RPM.toLocaleString()} rpm & read`,
      status: spinDone ? 'done' : progress.speedPrediction !== null ? 'active' : 'locked',
      summary: spinDone ? `${voltsAt(LAB_PREDICTION_RPM)} at 2,000 rpm` : `${rpm.toLocaleString()} rpm`,
      content: (
        <div className="back-emf-controls">
          {!spinDone ? (
            <p className="lesson-lab-note">Select <strong>{LAB_PREDICTION_RPM.toLocaleString()} rpm</strong> below to check your prediction.</p>
          ) : null}
          {speedControl('Rotor speed in rpm')}
        </div>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: spinDone ? 'done' : 'locked',
      summary: spinDone ? `Kv = ${kv === null ? '…' : fmtKv(kv)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.speedPrediction === CORRECT_SCALE_PREDICTION ? 'good' : 'bad'}
            title={`2× speed → 2× volts (${voltsAt(LAB_REFERENCE_RPM)} → ${voltsAt(LAB_PREDICTION_RPM)})`}
            tag={progress.speedPrediction === CORRECT_SCALE_PREDICTION ? 'Predicted' : 'Check result'}
          >
            <ul className="ch3-verdict-list">
              <li><strong>Ke = {ke === null ? '…' : `${ke.toFixed(2)} V/krpm`}</strong> (wire-to-wire rms per 1,000 rpm).</li>
              <li><strong>Kv = {kv === null ? '…' : fmtKv(kv)}</strong> flips Ke using peak volts (√2 × rms).</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="No-load speed ceiling"
            equation="Top speed = Kv × V_battery"
            note="Acceleration stops once back-EMF climbs to meet battery volts."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'low',
      label: `Drive ${LAB_LOW_CURRENT_A} A through windings`,
      status: progress.lowSolved && low ? 'done' : 'active',
      summary: progress.lowSolved && torqueLow !== null ? `${LAB_LOW_CURRENT_A} A → ${fmtTorque(torqueLow)}` : undefined,
      content: !progress.lowSolved || !low ? (
        <>
          <p className="lesson-lab-note">Now run the physics in reverse: drive <strong>{LAB_LOW_CURRENT_A} A</strong> of q-axis current through the three windings so the magnetic field pushes sideways on the copper and twists the shaft.</p>
          {solveButton('inrunner', LAB_LOW_CURRENT_A, `Drive ${LAB_LOW_CURRENT_A} A`)}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`${LAB_LOW_CURRENT_A} A produces ${fmtTorque(torqueLow ?? 0)}`} tag="Linear regime">
          <p className="ch3-verdict-body">Every amp in the stator windings gets the same magnetic push from the rotor magnets.</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict',
      label: `Predict torque at ${LAB_HIGH_CURRENT_A} A`,
      status: progress.torquePrediction !== null ? 'done' : progress.lowSolved && low ? 'active' : 'locked',
      summary: optionLabel(SCALE_OPTIONS, progress.torquePrediction),
      content: (
        <>
          <LessonQuestion>What will the torque be at {LAB_HIGH_CURRENT_A} A?</LessonQuestion>
          <LessonChoices
            label="Torque prediction"
            options={SCALE_OPTIONS}
            value={progress.torquePrediction}
            correctId={loadDone ? CORRECT_SCALE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-torque', prediction })}
          />
        </>
      ),
    },
    {
      id: 'high',
      label: `Drive ${LAB_HIGH_CURRENT_A} A & check`,
      status: progress.highSolved && high ? 'done' : progress.torquePrediction !== null ? 'active' : 'locked',
      summary: progress.highSolved && torqueHigh !== null ? `${LAB_HIGH_CURRENT_A} A → ${fmtTorque(torqueHigh)}` : undefined,
      content: !progress.highSolved || !high ? (
        <>
          <p className="lesson-lab-note">Drive <strong>{LAB_HIGH_CURRENT_A} A</strong> through the solver to check your prediction.</p>
          {solveButton('inrunner', LAB_HIGH_CURRENT_A, `Drive ${LAB_HIGH_CURRENT_A} A`)}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved FEA torque at {LAB_HIGH_CURRENT_A} A: <strong>{fmtTorque(torqueHigh ?? 0)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: loadDone && high ? 'done' : 'locked',
      summary: loadDone && ktLow !== null ? `Kt = ${fmtKt(ktLow)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.torquePrediction === CORRECT_SCALE_PREDICTION ? 'good' : 'bad'}
            title={`2× current → 2× torque (${fmtTorque(torqueLow ?? 0)} → ${fmtTorque(torqueHigh ?? 0)})`}
            tag={progress.torquePrediction === CORRECT_SCALE_PREDICTION ? 'Predicted' : 'Check result'}
          >
            <ul className="ch3-verdict-list">
              <li><strong>Kt = {ktLow === null ? '…' : fmtKt(ktLow)}</strong> stays constant across linear current.</li>
              <li><strong>Volts set top speed. Amps set torque.</strong> (Heat sets the current limit, covered in Lesson 12.)</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Torque law"
            equation="τ = Kt × I_rms"
            note="The chart stops past 10 A on purpose: copper I²R heat climbs four times faster than current."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict Kt × Kv',
      status: progress.productPrediction !== null ? 'done' : 'active',
      summary: optionLabel(productOptions, progress.productPrediction),
      content: (
        <>
          <p className="lesson-lab-note">You measured <strong>Kv</strong> with a voltmeter (0 A) and <strong>Kt</strong> with current (0 V meter), yet the exact same magnets and coils create both.</p>
          <LessonQuestion>Your Kv is {kv === null ? '…' : fmtKv(kv)} and your Kt {ktLow === null ? '…' : fmtKt(ktLow)}. Kt × Kv is about…</LessonQuestion>
          <LessonChoices
            label="Kt times Kv prediction"
            options={productOptions}
            value={progress.productPrediction}
            correctId={compareDone ? CORRECT_PRODUCT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-product', prediction })}
          />
        </>
      ),
    },
    {
      id: 'controls',
      label: progress.compared ? 'Check power balance' : `Compare Kt with ${KT_KV_PRODUCT.toFixed(1)} ÷ Kv`,
      status: compareDone ? 'done' : progress.productPrediction !== null ? 'active' : 'locked',
      summary: compareDone
        ? `${currentsRead}/${LAB_CURRENTS_A.length} currents checked`
        : progress.compared
          ? `${rpm.toLocaleString()} rpm · ${currentA} A`
          : undefined,
      content: !progress.compared ? (
        <>
          <Ch3FormulaCard
            kicker="Energy conservation link"
            equation={`Kt = ${KT_KV_PRODUCT.toFixed(1)} ÷ Kv`}
            note="Test this rule against your solved FEA torque."
            tone="emerald"
          />
          <button type="button" className="learning-primary-button" onClick={() => dispatch({ type: 'compare' })}>
            Compare Kt with {KT_KV_PRODUCT.toFixed(1)} ÷ Kv
          </button>
        </>
      ) : (
        <div className="back-emf-controls">
          {!compareDone ? (
            <Ch3Verdict tone="info" title={`Measured Kt matches ${KT_KV_PRODUCT.toFixed(1)} ÷ Kv within ${ktLow === null || ktPredicted === null ? '…' : `${Math.abs(percentDifference(ktLow, ktPredicted)).toFixed(1)}%`}`} tag={`Kt × Kv = ${productIn === null ? '…' : productIn.toFixed(1)}`}>
              <p className="ch3-verdict-body">Test power balance at both <strong>{LAB_LOW_CURRENT_A} A</strong> and <strong>{LAB_HIGH_CURRENT_A} A</strong> below.</p>
            </Ch3Verdict>
          ) : null}
          {speedControl('Operating speed in rpm')}
          <div className="back-emf-field">
            <span>Current</span>
            <LessonSegmented
              stretch
              label="Operating current in amps"
              value={String(currentA)}
              onChange={(value) => selectCurrent(Number(value))}
              options={LAB_CURRENTS_A.map((value) => ({ id: String(value), label: `${value} A` }))}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: compareDone ? 'done' : 'locked',
      summary: compareDone ? `Kt × Kv = ${productIn === null ? '…' : productIn.toFixed(1)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.productPrediction === CORRECT_PRODUCT_PREDICTION ? 'good' : 'bad'}
            title={`Electrical power = shaft power${balanceRange === null ? '' : ` (within ${balanceRange}%)`}`}
            tag={`Kt × Kv = ${productIn === null ? '…' : productIn.toFixed(1)}`}
          >
            <ul className="ch3-verdict-list">
              <li><strong>Power in:</strong> √3 · V_LL · I_rms (volts come from Kv).</li>
              <li><strong>Power out:</strong> τ · ω (torque comes from Kt).</li>
              <li>Because energy is conserved, knowing <strong>Kv</strong> immediately fixes <strong>Kt</strong>.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Universal motor constant link"
            equation={`Kt × Kv = ${KT_KV_PRODUCT.toFixed(1)}  (rms A, peak V)`}
            note="The 11.7 factor is pure unit conversion (rpm, rms, 3-phase). See the Inspect panel."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const outrunnerSections: readonly LessonAccordionItem[] = [
    {
      id: 'spin',
      label: 'Spin the 14p/12s outrunner',
      status: progress.outrunnerSpun ? 'done' : 'active',
      summary: progress.outrunnerSpun && outKv !== null ? `Kv = ${fmtKv(outKv)}` : undefined,
      content: !progress.outrunnerSpun ? (
        <>
          <p className="lesson-lab-note">Test the rule on a radically different machine: a tiny <strong>35 mm 14p/12s drone outrunner</strong> with its magnet ring spinning on the outside.</p>
          {spinButton('outrunner', 'Spin the outrunner')}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`Outrunner Kv = ${fmtKv(outKv ?? 0)} (~${Math.round(kvRatio ?? 0)}× higher)`} tag="High-speed build">
          <p className="ch3-verdict-body">It spins nearly {Math.round(kvRatio ?? 0)} times faster per volt than the 120 mm inrunner.</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict',
      label: 'Predict outrunner Kt',
      status: progress.outrunnerPrediction !== null ? 'done' : progress.outrunnerSpun ? 'active' : 'locked',
      summary: optionLabel(ktOptions, progress.outrunnerPrediction),
      content: (
        <>
          <LessonQuestion>How will its Kt compare with the first motor’s {fmtKt(ktLow ?? 0)}?</LessonQuestion>
          <LessonChoices
            label="Torque constant prediction"
            options={ktOptions}
            value={progress.outrunnerPrediction}
            correctId={outrunnerDone ? CORRECT_KT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-outrunner', prediction })}
          />
        </>
      ),
    },
    {
      id: 'drive',
      label: `Drive ${OUTRUNNER_CURRENT_A} A & solve`,
      status: progress.outrunnerLoaded && outLoaded ? 'done' : progress.outrunnerPrediction !== null ? 'active' : 'locked',
      summary: progress.outrunnerLoaded && outTorque !== null ? `${OUTRUNNER_CURRENT_A} A → ${fmtTorque(outTorque)}` : undefined,
      content: !progress.outrunnerLoaded || !outLoaded ? (
        <>
          <p className="lesson-lab-note">Drive <strong>{OUTRUNNER_CURRENT_A} A</strong> through the outrunner to measure its FEA torque.</p>
          {solveButton('outrunner', OUTRUNNER_CURRENT_A, `Drive ${OUTRUNNER_CURRENT_A} A`)}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved outrunner FEA torque at {OUTRUNNER_CURRENT_A} A: <strong>{fmtTorque(outTorque ?? 0)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: outrunnerDone && outLoaded ? 'done' : 'locked',
      summary: outrunnerDone && outKt !== null ? `Kt = ${fmtKt(outKt)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.outrunnerPrediction === CORRECT_KT_PREDICTION ? 'good' : 'bad'}
            title={`~${Math.round(kvRatio ?? 0)}× higher Kv → ~${Math.round(kvRatio ?? 0)}× lower Kt`}
            tag={progress.outrunnerPrediction === CORRECT_KT_PREDICTION ? 'Predicted' : 'Check result'}
          >
            <ul className="ch3-verdict-list">
              <li><strong>Predicted Kt:</strong> {KT_KV_PRODUCT.toFixed(1)} ÷ {Math.round(outKv ?? 0).toLocaleString()} = {outKtPredicted === null ? '…' : fmtKt(outKtPredicted)}.</li>
              <li><strong>Solved FEA Kt:</strong> {outKt === null ? '…' : fmtKt(outKt)}.</li>
              <li><strong>Kt × Kv:</strong> {productIn === null ? '…' : productIn.toFixed(1)} (inrunner) vs {productOut === null ? '…' : productOut.toFixed(1)} (outrunner).</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="No free lunch"
            equation="High Kv ⇔ Low Kt"
            note="Fast and light per amp, or slow and strong per amp: no motor gets both."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const jobSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict smallest battery',
      status: progress.batteryPrediction !== null ? 'done' : 'active',
      summary: progress.batteryPrediction !== null ? `${progress.batteryPrediction} V` : undefined,
      content: (
        <>
          <p className="lesson-lab-note">Job spec on the 2p/6s inrunner: <strong>{JOB.torqueNm} N·m at {JOB.rpm.toLocaleString()} rpm</strong>. Check speed with <strong>Kv</strong> and current with <strong>Kt</strong>.</p>
          <LessonQuestion>Your Kv is {kv === null ? '…' : fmtKv(kv)}. What is the smallest battery that reaches {JOB.rpm.toLocaleString()} rpm?</LessonQuestion>
          <LessonChoices
            label="Battery prediction"
            options={batteryOptions}
            value={progress.batteryPrediction === null ? null : String(progress.batteryPrediction)}
            correctId={labDone && batteryAnswer !== null ? String(batteryAnswer) : undefined}
            onChange={(volts) => dispatch({ type: 'predict-battery', batteryV: Number(volts) })}
          />
        </>
      ),
    },
    {
      id: 'controls',
      label: 'Test battery packs',
      status: labDone ? 'done' : progress.batteryPrediction !== null ? 'active' : 'locked',
      summary: batteryV !== null ? `Testing ${batteryV} V` : undefined,
      content: (
        <div className="back-emf-controls">
          <div className="back-emf-field">
            <span>Test battery pack</span>
            <LessonSegmented
              stretch
              label="Battery voltage"
              value={batteryV === null ? null : String(batteryV)}
              onChange={(value) => selectBattery(Number(value))}
              options={batteryOptions}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: labDone && kv !== null && ktLow !== null ? 'done' : 'locked',
      summary: labDone && ktLow !== null ? `48 V · ${fmtAmps(JOB.torqueNm / ktLow)}` : undefined,
      content: kv !== null && ktLow !== null ? (
        <>
          <Ch3Verdict
            tone={progress.batteryPrediction === batteryAnswer ? 'good' : 'bad'}
            title={`48 V clears ${fmtRpm(JOB.rpm)}; torque costs ${fmtAmps(JOB.torqueNm / ktLow)} on every pack`}
            tag={progress.batteryPrediction === batteryAnswer ? 'Predicted' : 'Check result'}
          >
            <ul className="ch3-verdict-list">
              <li><strong>Top speed (Kv × V):</strong> {JOB_BATTERIES_V.map((volts) => `${volts} V → ${fmtRpm(kv * volts)}`).join(' · ')}.</li>
              <li><strong>Load current:</strong> {JOB.torqueNm} ÷ {ktLow.toFixed(3)} = <strong>{fmtAmps(JOB.torqueNm / ktLow)}</strong> (unchanged by battery voltage).</li>
              <li><strong>Shaft power:</strong> {fmtWatts(JOB.torqueNm * JOB.rpm * 2 * Math.PI / 60)}.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Sizing split"
            equation="Volts → Speed ceiling · Amps → Torque"
            note={jobReachers.length === 1 ? `Only ${jobReachers[0]} V clears ${JOB.rpm.toLocaleString()} rpm with headroom.` : 'Pick voltage for speed headroom and wire/drive amps for torque.'}
            tone="emerald"
          />
        </>
      ) : null,
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <LessonAccordion
      label="Spin open-circuit steps"
      resetKey={panel}
      recommendedId={!progress.spun ? 'spin' : progress.speedPrediction === null ? 'predict' : !spinDone ? 'measure' : 'result'}
      items={designSections}
    />
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="Drive current steps"
      resetKey={panel}
      recommendedId={!progress.lowSolved || !low ? 'low' : progress.torquePrediction === null ? 'predict' : !progress.highSolved || !high ? 'high' : 'result'}
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Compare Kt and Kv steps"
      resetKey={panel}
      recommendedId={progress.productPrediction === null ? 'predict' : !compareDone ? 'controls' : 'result'}
      items={solveSections}
    />
  ) : panel === 'outrunner' ? (
    <LessonAccordion
      label="Outrunner steps"
      resetKey={panel}
      recommendedId={!progress.outrunnerSpun ? 'spin' : progress.outrunnerPrediction === null ? 'predict' : !progress.outrunnerLoaded || !outLoaded ? 'drive' : 'result'}
      items={outrunnerSections}
    />
  ) : (
    <LessonAccordion
      label="Battery sizing steps"
      resetKey={panel}
      recommendedId={progress.batteryPrediction === null ? 'predict' : !labDone ? 'controls' : 'result'}
      items={jobSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'job' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const balance = ke !== null && torqueLow !== null && torqueHigh !== null
    ? powerBalance({ keVPerKrpm: ke, torqueNm: currentA === LAB_LOW_CURRENT_A ? torqueLow : torqueHigh, currentA, rpm })
    : null;
  const torquePoints = [
    ...(torqueLow !== null ? [{ x: LAB_LOW_CURRENT_A, y: torqueLow }] : []),
    ...(torqueHigh !== null ? [{ x: LAB_HIGH_CURRENT_A, y: torqueHigh }] : []),
  ];
  const bothTorques = progress.highSolved && high !== null;
  const fieldCurrentA = fieldSolve?.phase_current_rms_A ?? 0;
  const motorName = onOutrunner ? '14p/12s outrunner' : '2p/6s inrunner';
  const fieldLabel = !revealed ? `${motorName} · design · not yet spun`
    : !fieldSolve ? `${motorName} · loading`
      : `${motorName} · solved field · ${fieldCurrentA > 0 ? `${fieldCurrentA} A` : 'no current'} · ${Math.round(frameAngleDeg)}° elec`;
  const emptyNote = busy ? solvingNote : 'Drawing the motor…';
  const layersOff = !fieldSolve || !revealed;
  const polePairs = Math.max(1, (fieldSolve?.pole_count ?? (onOutrunner ? 14 : 2)) / 2);
  const mechAngleDeg = (frameAngleDeg / polePairs) % 360;

  // Floating HUD readout chips on the 2D/FEA/3D stage.
  const activeMotorKv = onOutrunner ? outKv : kv;
  const activeMotorKt = onOutrunner ? outKt : ktLow;
  const productRevealed = onOutrunner ? outKt !== null : progress.compared;
  const stageHud = revealed && (activeMotorKv !== null || activeMotorKt !== null) ? (
    <div className="ch3-stage-hud" aria-hidden="true">
      {activeMotorKv !== null ? (
        <span className="ch3-hud-chip tone-cyan"><span>Kv</span> {fmtKv(activeMotorKv)}</span>
      ) : null}
      {activeMotorKt !== null ? (
        <span className="ch3-hud-chip tone-amber"><span>Kt</span> {fmtKt(activeMotorKt)}</span>
      ) : null}
      {productRevealed && activeMotorKv !== null && activeMotorKt !== null ? (
        <span className="ch3-hud-chip tone-emerald"><span>Kt×Kv</span> {(activeMotorKt * activeMotorKv).toFixed(1)}</span>
      ) : null}
    </div>
  ) : null;

  const canvasBody = shownView === 'field' ? (
    <LessonLabViewport label={fieldLabel} className="mc-field-viewport">
      {stageHud}
      {!revealed ? (
        <div className="mc-field-stack is-field-only">
          <div className="mc-field-view">
            {design ? (
              <MotorCanvas
                geometry={design.geometry}
                mesh={null}
                mode="geometry"
                layer="none"
                overlays={NO_CANVAS_OVERLAYS}
                windingType={design.config.winding.type}
                config={design.config}
                plainWinding
                navigationSlot={zoomSlot}
              />
            ) : <p className="mc-empty mc-field-wait is-working" role="status" aria-live="polite">Drawing the motor…</p>}
          </div>
        </div>
      ) : fieldSolve && playback ? (
        <div className="mc-field-stack is-field-only">
          <div className="mc-field-view">
            <LessonFieldPlayback
              playback={playback}
              showFluxDensity={showFluxDensity}
              showFieldLines={showFieldLines}
              showFluxLines={showFluxLines}
              showMesh={showMesh}
              playing={playing}
              cyclesPerSecond={(playbackRpm[shownMotor] / 60) * ((fieldSolve.pole_count ?? 2) / 2)}
              onFrame={setFrameIndex}
              label={`Solved field of the ${motorName}`}
            />
          </div>
        </div>
      ) : fieldSolve && playbackEntry === undefined ? (
        <div className="mc-field-stack is-field-only">
          <div className="mc-field-view"><p className="mc-empty mc-field-wait is-working" role="status" aria-live="polite">Drawing the solved field…</p></div>
        </div>
      ) : fieldSolve && fieldFrame && frameBelongs && !fieldFrameError ? (
        <div className="mc-field-stack is-field-only">
          <div className="mc-field-view">
            <MeshViewer
              meshData={fieldFrame.data}
              embedded
              compactEmbedded
              minScale={0.2}
              // Each solved frame already holds the rotor at its sweep angle.
              rotorAngleDeg={0}
              tutorialOverlayMode="flux"
              shaftRadiusMm={fieldSolve.motor === 'inrunner' ? LESSON_NINE_SHAFT_RADIUS_MM : undefined}
              // As the solver winds them: Lesson 9's full-pitch 2p/6s inrunner, and
              // the 14p/12s outrunner's tooth coils on every tooth.
              concentratedWinding={fieldSolve.motor === 'inrunner'
                ? { layers: 1, turnsPerCoil: 36 }
                : { layers: 2, turnsPerCoil: 12 }}
              toolbarMode="zoom-only"
              zoomControlsSlot={zoomSlot}
              preserveViewportOnMeshChange
              showMeshEdges={showMesh}
              showFieldIntensity={showFluxDensity}
              smoothFieldIntensity
              fieldLinesVisible={showFieldLines || showFluxLines}
            />
          </div>
        </div>
      ) : (
        <div className="bemf-hero-panel">
          {onOutrunner ? null : <BEMFActionMotor rotorAngleDeg={0} rpm={0} phasePeakV={0} />}
          <p className="mc-empty">{fieldFrameError ? 'The solved field could not be loaded. The measurements are still valid.'
            : fieldSolve ? 'Loading the solved field…' : emptyNote}</p>
        </div>
      )}
    </LessonLabViewport>
  ) : shownView === '3d' ? (
    <LessonLabViewport label={`${motorName} · 3D cutaway · drag to orbit`} className="mc-field-viewport">
      {stageHud}
      <div className="ch3-three-stage">
        {design ? (
          <PublicMotor3D
            config={design.config}
            geometry={design.geometry}
            resetSignal={threeResetSignal}
            rotorAngleDeg={mechAngleDeg}
            explodedAmount={0}
            plainWinding={false}
            previewRpm={Math.max(1, Math.round(playbackRpm[shownMotor]))}
            controlsInDock
            dockSlot={threeDockSlot}
          />
        ) : <p className="mc-empty mc-field-wait is-working" role="status" aria-live="polite">Loading 3D motor…</p>}
      </div>
    </LessonLabViewport>
  ) : shownView === 'line' ? (
    <LessonLabViewport label="Back-EMF vs. speed · line-line rms" className="is-centered">
      {ke !== null ? (
        <SlopeChart
          label="Back-EMF against speed"
          xMax={LAB_SPEEDS_RPM[LAB_SPEEDS_RPM.length - 1]}
          yMax={backEmfAtSpeed(ke, LAB_SPEEDS_RPM[LAB_SPEEDS_RPM.length - 1]) * 1.15}
          slope={ke / 1000}
          lineTo={spinDone ? LAB_SPEEDS_RPM[LAB_SPEEDS_RPM.length - 1] : LAB_REFERENCE_RPM}
          points={progress.speedsInspected.map((value) => ({ x: value, y: backEmfAtSpeed(ke, value) }))}
          marker={{ x: rpm, y: voltsNow ?? 0 }}
          xUnit="rpm" xFormat={fmtRpm} yFormat={fmtVolts}
          lineLabel={spinDone ? `slope Ke = ${ke.toFixed(2)} V/krpm` : 'one reading so far'}
        />
      ) : <p className="mc-empty">{busy ? solvingNote : 'Spin the rotor to measure the voltage it generates.'}</p>}
    </LessonLabViewport>
  ) : shownView === 'torque' ? (
    <LessonLabViewport label="Torque vs. current · solved average torque" className="is-centered">
      {ktLow !== null && torqueLow !== null ? (
        <SlopeChart
          label="Torque against current"
          xMax={TORQUE_AXIS_MAX_A}
          yMax={ktLow * TORQUE_AXIS_MAX_A * 1.15}
          slope={ktLow}
          lineTo={bothTorques ? LAB_HIGH_CURRENT_A : LAB_LOW_CURRENT_A}
          beyond={bothTorques ? ['not measured', 'heat sets', 'the limit'] : undefined}
          points={torquePoints}
          marker={torquePoints[torquePoints.length - 1] ?? null}
          xUnit="A" xFormat={fmtAmps} yFormat={fmtTorque}
          lineLabel={bothTorques ? `slope Kt = ${ktLow.toFixed(3)} N·m/A` : 'one reading so far'}
        />
      ) : <p className="mc-empty">{busy ? solvingNote : 'Drive current to measure torque.'}</p>}
    </LessonLabViewport>
  ) : shownView === 'balance' ? (
    <LessonLabViewport label="Power balance · measured values" className="is-centered">
      {balance && progress.compared && kv !== null && ktLow !== null && voltsNow !== null ? (
        <PowerBalanceDiagram
          speedRpm={rpm}
          currentA={currentA}
          voltsRms={voltsNow}
          torqueNm={currentA === LAB_LOW_CURRENT_A ? torqueLow ?? 0 : torqueHigh ?? 0}
          powerInW={balance.electricalW}
          powerOutW={balance.mechanicalW}
          kt={ktLow}
          kv={kv}
          product={ktLow * kv}
        />
      ) : (
        <div className="ch3-visual-board">
          <Ch3KpiGrid
            columns={3}
            items={[
              { label: 'Kt measured', value: ktLow === null ? PENDING : fmtKt(ktLow), tone: 'amber', pending: ktLow === null },
              { label: `${KT_KV_PRODUCT.toFixed(1)} ÷ Kv`, value: ktPredicted === null || !progress.compared ? PENDING : fmtKt(ktPredicted), tone: 'cyan', pending: ktPredicted === null || !progress.compared },
              {
                label: 'Difference',
                value: ktLow === null || ktPredicted === null || !progress.compared
                  ? PENDING : `${Math.abs(percentDifference(ktLow, ktPredicted)).toFixed(1)}%`,
                tone: progress.compared ? 'emerald' : 'neutral',
                pending: !progress.compared,
              },
            ]}
          />
          <p className="mc-caption">Click “Compare Kt with {KT_KV_PRODUCT.toFixed(1)} ÷ Kv” on the left to unlock the live power balance check.</p>
        </div>
      )}
    </LessonLabViewport>
  ) : shownView === 'motors' ? (
    <LessonLabViewport label="Two motors · one exact law" className="is-centered">
      <TwoMotorsBoard
        activeMotor={shownMotor}
        inrunner={kv !== null && ktLow !== null && ke !== null ? { kv, kt: ktLow, ke, product: ktLow * kv } : null}
        outrunner={outKv !== null && outKt !== null && outKe !== null ? { kv: outKv, kt: outKt, ke: outKe, product: outKt * outKv } : null}
        onSelectMotor={(motor) => {
          if (motor === 'inrunner') openPanel('solve');
          else setCanvasView('field');
        }}
      />
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label="Top speed · Kv × battery volts" className="is-centered">
      {kv !== null && ktLow !== null ? (
        <BatteryCeilingBoard
          kv={kv}
          kt={ktLow}
          selectedBatteryV={batteryV}
          batteries={JOB_BATTERIES_V}
          triedBatteries={triedBatteries}
          targetRpm={JOB.rpm}
          targetTorqueNm={JOB.torqueNm}
        />
      ) : <p className="mc-empty">Complete Spin and Load first to evaluate the battery packs.</p>}
    </LessonLabViewport>
  );

  const krpm = rpm / 1000;
  const torqueWaveSolve = onOutrunner ? outLoaded : (panel === 'mesh' ? (high ?? low) : (currentA === LAB_HIGH_CURRENT_A ? high : low));
  const heroKpis = onOutrunner
    ? [
      { label: 'Ke (outrunner)', value: outKe === null ? PENDING : `${outKe.toFixed(2)} V/k`, sub: 'rms per 1,000 rpm', tone: 'neutral' as const, pending: outKe === null },
      { label: 'Kv (outrunner)', value: outKv === null ? PENDING : fmtKv(outKv), sub: 'peak speed const.', tone: 'cyan' as const, pending: outKv === null },
      { label: 'Kt (outrunner)', value: outKt === null ? PENDING : fmtKt(outKt), sub: `at ${OUTRUNNER_CURRENT_A} A FEA`, tone: 'amber' as const, pending: outKt === null },
      { label: 'Kt × Kv', value: productOut === null ? PENDING : productOut.toFixed(1), sub: `rule: ${KT_KV_PRODUCT.toFixed(1)}`, tone: 'emerald' as const, pending: productOut === null },
    ]
    : [
      { label: 'Ke (back-EMF)', value: ke === null ? PENDING : `${ke.toFixed(2)} V/k`, sub: 'rms per 1,000 rpm', tone: 'neutral' as const, pending: ke === null },
      { label: 'Kv (speed)', value: kv === null || !spinDone ? PENDING : fmtKv(kv), sub: '1000 ÷ (√2 · Ke)', tone: 'cyan' as const, pending: kv === null || !spinDone },
      { label: 'Kt (torque)', value: ktLow === null || !loadDone ? PENDING : fmtKt(ktLow), sub: 'N·m per rms A', tone: 'amber' as const, pending: ktLow === null || !loadDone },
      { label: 'Kt × Kv', value: productIn === null || !progress.compared ? PENDING : productIn.toFixed(1), sub: progress.compared ? `rule: ${KT_KV_PRODUCT.toFixed(1)}` : 'predict first', tone: 'emerald' as const, pending: productIn === null || !progress.compared },
    ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary="Live FEA constants and waveforms (line-line rms volts, rms amps)."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      <WaveformCard
        data={waveSolve}
        rpm={onOutrunner ? LAB_REFERENCE_RPM : rpm}
        angleDeg={frameAngleDeg}
        emptyMessage={busy ? solvingNote : `Spin the ${onOutrunner ? 'outrunner' : 'rotor'} to reveal the solved 3-phase back-EMF waveform.`}
      />
      <TorqueWaveformCard
        waveform={torqueWaveSolve?.torque_waveform}
        avgTorqueNm={torqueWaveSolve?.avg_torque_Nm ?? null}
        currentA={torqueWaveSolve?.phase_current_rms_A ?? 0}
        frameIndex={frameIndex}
        emptyText={onOutrunner
          ? `Drive ${OUTRUNNER_CURRENT_A} A on the outrunner to plot its solved 96-angle torque waveform.`
          : `Drive ${LAB_LOW_CURRENT_A} A in Step 2 (Load) to plot the real FEA torque ripple across 360° elec.`}
      />
      <section className="lesson-lab-card" aria-label="Speed side readouts">
        <h3>Speed & torque breakdown</h3>
        <dl className="back-emf-readout">
          <Readout label="Operating speed" value={progress.spun && noLoad ? fmtRpm(rpm) : null} />
          <Readout label="Meter, line-to-line" value={voltsNow === null ? null : fmtVolts(voltsNow)}
            formula={ke === null ? null : `Ke × krpm = ${ke.toFixed(2)} × ${krpm}`} />
          <Readout label="Peak V_LL at 1,000 rpm" value={ke === null || !spinDone ? null : fmtVolts(ke * Math.SQRT2)}
            formula={ke === null ? null : `√2 × ${ke.toFixed(2)} V`} />
          <Readout label={`Torque @ ${LAB_LOW_CURRENT_A} A / ${LAB_HIGH_CURRENT_A} A`}
            value={torqueLow === null ? null : `${fmtTorque(torqueLow)}${torqueHigh === null ? '' : ` / ${fmtTorque(torqueHigh)}`}`}
            formula={ktLow === null ? null : `Kt = ${ktLow.toFixed(3)} N·m/A`} />
          <Readout label={progress.compared ? `${KT_KV_PRODUCT.toFixed(1)} ÷ Kv` : 'Kt predicted from Kv'} value={ktPredicted === null || !progress.compared ? null : fmtKt(ktPredicted)}
            formula={kv === null || !progress.compared ? null : `${KT_KV_PRODUCT.toFixed(1)} ÷ ${kv.toFixed(1)}`} />
          {compareDone && outKv !== null ? (
            <Readout label="Outrunner Kv / Kt"
              value={`${fmtKv(outKv)} / ${outKt === null ? PENDING : fmtKt(outKt)}`}
              formula={outKtPredicted === null ? null : `rule predicts ${fmtKt(outKtPredicted)}`} />
          ) : null}
        </dl>
      </section>
      <Ch3Disclosure title="Derivations: Ke → Kv & Kt × Kv" badge="Math">
        <ol className="mc-derivation">
          <li><strong>Ke to Kv:</strong> Meter reads rms V_LL per 1,000 rpm. Battery beats peak V_LL = √2 × rms, so <code>Kv = 1000 ÷ (√2 × Ke)</code>.</li>
          <li><strong>Power in:</strong> <code>P_in = √3 × V_LL,rms × I_rms</code>.</li>
          <li><strong>Power out:</strong> <code>P_out = τ × rpm × (2π ÷ 60)</code>.</li>
          <li><strong>Equate P_in = P_out:</strong> <code>Kt = τ ÷ I = (√3 × 60 ÷ (2π × √2)) ÷ Kv = {KT_KV_PRODUCT.toFixed(1)} ÷ Kv</code>.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge="96-pos">
        <p className="lesson-lab-note">Each solve runs Magneto2D FEA across 96 rotor angles (one electrical cycle). Spinning solves 0 A open-circuit flux linkage; loading injects balanced q-axis sine currents aligned with back-EMF.</p>
        <p className="lesson-lab-note">Ke uses the fundamental line-line rms; torque is averaged across the cycle (notice the 2-pole ripple from Lesson 8). Kv uses peak line-line volts; Lesson 9 keeps a {reservePct}% headroom reserve for resistance and losses.</p>
        <p className="lesson-lab-note">Other unit conventions of the same law: <code>Kt = {(KT_KV_PRODUCT / Math.SQRT2).toFixed(2)} ÷ Kv</code> (peak amps) and <code>Kt = {(60 / (2 * Math.PI)).toFixed(2)} ÷ Kv</code> (DC motor).</p>
      </Ch3Disclosure>
    </LessonLabPanel>
  );

  return (
    <LessonLab className="back-emf-lab motor-constants-lab ch3-lab">
      {inspectPanel}
      <LessonLabStage className={checkOpen ? 'is-tall' : ''}>
        {labDone ? (
          <LessonLabViewport
            label={`Knowledge check · ${KNOWLEDGE_CHECK.length} questions`}
            className={`is-scroll${checkOpen ? '' : ' is-parked'}`}
          >
            <div ref={checkRef} tabIndex={-1} className="back-emf-check">
              <KnowledgeCheck questions={KNOWLEDGE_CHECK} onPassedChange={setKnowledgePassed} />
            </div>
          </LessonLabViewport>
        ) : null}
        {checkOpen ? null : (
          <LessonLabCanvas>
            {canvasBody}
            <LessonDock tabs={views} tab={shownView} onTab={setCanvasView}
              end={shownView === 'field' && (!revealed || playbackEntry === 'failed') ? <span ref={setZoomSlot} /> : undefined}>
              {shownView === 'field' ? (
                <>
                  <LessonDockGroup label="Show">
                    <LessonDockToggle pressed={showFluxLines} onChange={setShowFluxLines} disabled={layersOff}
                      title="Connected lines the flux follows round its loop">Flux lines</LessonDockToggle>
                    <LessonDockToggle pressed={showFieldLines} onChange={setShowFieldLines} disabled={layersOff}
                      title="Arrows that follow the direction of the field">Arrows</LessonDockToggle>
                    <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={layersOff}
                      title="Color by field strength, |B|">Flux density</LessonDockToggle>
                    <LessonDockToggle pressed={showMesh} onChange={setShowMesh} disabled={layersOff}
                      title="The triangles the solver divides the motor into">Mesh</LessonDockToggle>
                  </LessonDockGroup>
                  <LessonDockGroup label="Rotor">
                    <LessonDockToggle pressed={playing} onChange={setPlaying} disabled={layersOff}
                      title="Step through the solved rotor positions">{playing ? 'Pause' : 'Play'}</LessonDockToggle>
                    <RpmField
                      value={playbackRpm[shownMotor]}
                      min={PUBLIC_FIELD_PLAYBACK_MIN_RPM}
                      max={PUBLIC_FIELD_PLAYBACK_MAX_RPM}
                      label="Slow-mo"
                      ariaLabel="Visual slow-motion playback speed (rpm)"
                      title="Visual slow-motion playback speed (not the operating test speed). Type 0.1 to 100 or use the arrows."
                      onChange={(value) => setPlaybackRpm((current) => ({ ...current, [shownMotor]: value }))}
                    />
                  </LessonDockGroup>
                </>
              ) : shownView === '3d' ? (
                <>
                  <span ref={setThreeDockSlot} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} />
                  <LessonDockGroup label="Camera">
                    <LessonDockToggle pressed={false} onChange={() => setThreeResetSignal((n) => n + 1)}
                      title="Reset 3D camera view">Reset view</LessonDockToggle>
                  </LessonDockGroup>
                </>
              ) : null}
            </LessonDock>
          </LessonLabCanvas>
        )}
      </LessonLabStage>
      {checkOpen ? (
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker="Experiment · Check"
          title="Knowledge check"
          label="Knowledge check"
          footer={(
            <LessonNextStep
              tone={knowledgePassed ? 'good' : undefined}
              hint={knowledgePassed
                ? 'Lesson complete. Next, rewind this motor in Lesson 11 and see what turns do to Kv, amps, and heat.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 10.`}
            >
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('job')}>← Review experiment</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
              </div>
            </LessonNextStep>
          )}
        >
          <p className="lesson-lab-note">Answer the questions in the middle to finish this lesson.</p>
        </LessonLabPanel>
      ) : (
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker={`Experiment · ${panelItem.label}`}
          title="Motor constants lab"
          label="Current exercise"
          footer={(
            <LessonNextStep hint={solveError ? `The solve did not finish: ${solveError}` : busy ? solvingNote : undefined} tone={solveError ? 'warn' : undefined}>
              <button type="button" className="learning-primary-button" disabled={!panelComplete[panel] || nextPanel === null}
                onClick={() => { if (nextPanel) openPanel(nextPanel); }}>
                {primaryLabel}
              </button>
              <div className="lesson-lab-next-row">
                {panel === 'design' ? (
                  <LessonLink onClick={onBackToCatalog}>← All lessons</LessonLink>
                ) : (
                  <>
                    <LessonLink variant="back" onClick={() => openPanel(PANELS[panelIndex - 1].id)}>
                      ← {PANELS[panelIndex - 1].label}
                    </LessonLink>
                    <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                  </>
                )}
              </div>
            </LessonNextStep>
          )}
        >
          {exerciseControls}
          {solveError ? (
            // A failed solve is asked for again when the error is cleared.
            <button type="button" className="learning-primary-button" onClick={retrySolve}>
              Try the solve again
            </button>
          ) : null}
        </LessonLabPanel>
      )}
    </LessonLab>
  );
};
