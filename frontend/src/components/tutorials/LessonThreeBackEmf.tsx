import React from 'react';
import { KnowledgeCheck } from './KnowledgeCheck';
import {
  LessonAccordion,
  LessonChoices,
  LessonDock,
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
} from './lab/LessonLab';
import type { LessonAccordionItem, LessonTerm } from './lab/LessonLab';
import { DimensionReadout } from '../../public/DimensionReadout';
import { buildDimensionAnnotations, type DimensionId } from '../../public/dimensionAnnotations';
import { MotorCanvas, NO_CANVAS_OVERLAYS, type PublicCanvasOverlays } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import { PUBLIC_PHASE_COLORS } from '../../public/motorPalette';
import type { PublicMotorComponentSelection } from '../../public/model';
import { BemfCircuitView } from './BemfCircuitView';
import { BemfVoltmeterScope } from './BemfVoltmeterScope';
import {
  buildLessonNineGeometryPreview,
  LESSON_NINE_WINDING,
  lessonNineMotorConfig,
  MOTOR_OVERLAY_OPTIONS,
} from './lesson2p6sMotor';
import {
  MAGNETIC_CIRCUIT_DEFAULT_DESIGN,
  type KnowledgeCheckQuestion,
} from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { LessonSolveClientContext } from './lessonSolveClient';
import type { MotorConstantsLessonData } from './lessonSolveTypes';
import {
  BEMF_ANGLE_CHECKPOINTS, BEMF_LAB_BASELINE,
  backEmfAnglesInspected, backEmfLabComplete,
  calculateBackEmfState, createBackEmfLabProgress,
  extractFeaBackEmfReference, samplePeriodicWaveformLinear,
} from './lessonTenBackEmf';
import type { BackEmfLabProgress, FeaBackEmfReference } from './lessonTenBackEmf';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
} from './lessonStage';
import './learning.css';
import './lesson-three-bemf.css';

type BackEmfStage = 'design' | 'mesh' | 'solve';
type BackEmfStepId = 'predict' | BackEmfStage | 'check';
type CenterViewMode = '2d' | '3d' | 'circuit';
type RpmLimitPrediction = 'friction' | 'resistance' | 'bemf' | 'switching';

const CORRECT_RPM_LIMIT_PREDICTION: RpmLimitPrediction = 'bemf';

const RPM_LIMIT_OPTIONS: ReadonlyArray<{
  id: RpmLimitPrediction;
  label: string;
  shortLabel: string;
  detail: string;
}> = [
  {
    id: 'friction',
    label: 'Bearing drag & air resistance',
    shortLabel: 'bearing drag',
    detail: 'Mechanical friction eventually grows until it matches motor torque.',
  },
  {
    id: 'resistance',
    label: 'Copper wire resistance',
    shortLabel: 'copper resistance',
    detail: 'Winding resistance chokes off current as speed climbs.',
  },
  {
    id: 'bemf',
    label: 'A reverse voltage from the spinning rotor',
    shortLabel: 'Back-EMF',
    detail: 'Spinning magnets generate an opposing voltage until it matches the supply.',
  },
  {
    id: 'switching',
    label: 'Inverter switching frequency limit',
    shortLabel: 'inverter switching',
    detail: 'The controller hits a hard RPM ceiling regardless of battery voltage.',
  },
];

interface LearningLessonThreeBackEmfProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: BackEmfStage;
  onStageChange?: (stage: BackEmfStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

interface WindingPreset {
  id: 'low' | 'medium' | 'high';
  label: string;
  turnsPerCoil: number;
  summary: string;
}

const FEA_BASELINE_DC_BUS_V = BEMF_LAB_BASELINE.dcBusV; // 48 V
const FEA_BASELINE_RESERVE_PCT = BEMF_LAB_BASELINE.reservePct; // 15%
const FEA_BASELINE_TURNS = LESSON_NINE_WINDING.turnsPerCoil; // 36 turns/coil
const FEA_BASELINE_RPM = 2400;
const FEA_RECOVERY_RPM = 4200;

const BEMF_STAGES: Array<{ id: BackEmfStage; title: string; kicker: string; summary: string }> = [
  { id: 'design', title: 'Origin & angle', kicker: 'Origin', summary: '' },
  { id: 'mesh', title: 'Speed limit', kicker: 'Speed limit', summary: 'Increase RPM until the FEA BEMF exhausts the 48 V DC bus reserve.' },
  { id: 'solve', title: 'Recover', kicker: 'Recover', summary: `Restore headroom at ${FEA_RECOVERY_RPM.toLocaleString()} RPM by raising DC bus or rewinding fewer turns.` },
];

const WINDING_PRESETS: WindingPreset[] = [
  {
    id: 'low',
    label: 'Low Ke',
    turnsPerCoil: 18,
    summary: 'Half the turns per coil (18t): half the BEMF per krpm, doubles top speed, needs twice the current for the same torque.',
  },
  {
    id: 'medium',
    label: 'Mid Ke',
    turnsPerCoil: 36,
    summary: 'Baseline 2p/6s SPM winding (36t): exact same 36-turn machine solved in Magneto2D FEA.',
  },
  {
    id: 'high',
    label: 'High Ke',
    turnsPerCoil: 54,
    summary: 'More turns per coil (54t): 1.5× BEMF per krpm, more torque per amp, hits the bus ceiling sooner.',
  },
];

const BUS_VOLTAGES = [24, 48, 72, 96] as const;
const SPEED_PRESETS = [1000, 2400, 3200, 4200] as const;

const BEMF_GOAL_TITLES: Record<BackEmfStepId, string> = {
  predict: 'What limits a motor’s top RPM?',
  design: 'See how spinning magnets induce Back-EMF',
  mesh: 'Spin faster into the bus ceiling',
  solve: 'Restore voltage headroom',
  check: 'Check your understanding',
};

const BEMF_TERMS: readonly LessonTerm[] = [
  { term: 'BEMF (back-EMF)', definition: 'The voltage a spinning motor generates in its own windings, in volts (V). By Faraday’s law (e = −N·dΦ/dt), spinning magnets sweep changing flux through the coils and induce a voltage that opposes the supply.' },
  { term: 'Back-EMF constant, Ke', definition: 'How many line-line RMS volts of BEMF the winding makes per 1,000 rpm (V/krpm). More winding turns N or stronger magnet flux Φ increase Ke. BEMF = Ke × RPM.' },
  { term: 'DC bus', definition: 'The battery or DC supply voltage feeding the inverter, in volts (V).' },
  { term: 'Inverter voltage ceiling', definition: 'The maximum three-phase AC voltage the inverter can synthesize from the DC bus. For ideal linear SVPWM it is Vdc ÷ √2 (line-line RMS).' },
  { term: 'Line-line RMS', definition: 'The effective AC voltage measured between two motor leads, in volts (V). BEMF and both voltage limits are compared in this unit.' },
  { term: 'Phase voltage', definition: 'The instantaneous voltage induced in one phase winding (A, B, or C) at a given rotor angle, swinging between ±E_peak.' },
  { term: 'Electrical angle', definition: 'Rotor position within one electrical cycle (0°–360°). In this 2-pole motor, one electrical cycle is one full mechanical turn.' },
  { term: 'Reserved headroom', definition: 'Spare voltage left after subtracting BEMF and the 15% reserve (kept for winding I·R and ω·L·I drops) from the inverter ceiling. At zero, the inverter runs out of authority to push torque current.' },
];

const BEMF_KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'rpm-scales-bemf',
    prompt: 'If the motor RPM doubles and the winding does not change, what happens to BEMF?',
    options: ['It roughly doubles.', 'It stays fixed by the battery.', 'It falls because the motor is moving faster.'],
    correctIndex: 0,
    explanation: 'BEMF is proportional to speed: E = Ke * RPM.',
  },
  {
    id: 'voltage-headroom',
    prompt: 'Why does high BEMF reduce high-speed torque?',
    options: [
      'It leaves less inverter voltage to push current into the windings.',
      'It removes the rotor magnets from the magnetic circuit.',
      'It makes the phase resistance disappear.',
    ],
    correctIndex: 0,
    explanation: 'The inverter must cover BEMF plus resistive and inductive voltage drops. Less headroom means less current authority.',
  },
  {
    id: 'dc-bus-convention',
    prompt: 'What should a 48 V setting in the designer usually mean?',
    options: [
      'The battery/DC bus feeding the inverter.',
      'A guaranteed 48 V RMS sine wave on each phase.',
      'The BEMF limit at every RPM.',
    ],
    correctIndex: 0,
    explanation: 'The inverter converts the DC bus into three-phase AC/PWM. The usable line-line RMS voltage is lower than Vdc.',
  },
];

const clampNumber = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const formatVolts = (value: number): string => {
  const abs = Math.abs(value);
  const formatted = abs >= 100 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted} V`;
};
const formatSignedVolts = (value: number): string => {
  const clean = Math.abs(value) < 0.05 ? 0 : value;
  const abs = Math.abs(clean);
  const digits = abs >= 100 ? 0 : 1;
  return `${clean > 0 ? '+' : ''}${clean.toFixed(digits)} V`;
};
const formatRpm = (value: number): string => `${Math.round(value).toLocaleString()} rpm`;
const formatRevPerSec = (rpmValue: number): string => {
  const rps = rpmValue / 60;
  return rps >= 10 ? `${rps.toFixed(0)} rev/s` : `${rps.toFixed(1)} rev/s`;
};
const formatPercent = (value: number): string => `${Math.round(value)}%`;
const formatAngle = (value: number): string => `${Math.round(value)}°`;

/** Phase A/B/C colors match PUBLIC_PHASE_COLORS on the 2D/3D motor coils 1-to-1. */
const PHASES = [
  { id: 'A', key: 'phaseA', label: 'Phase A', short: 'A', color: PUBLIC_PHASE_COLORS.A },
  { id: 'B', key: 'phaseB', label: 'Phase B', short: 'B', color: PUBLIC_PHASE_COLORS.B },
  { id: 'C', key: 'phaseC', label: 'Phase C', short: 'C', color: PUBLIC_PHASE_COLORS.C },
] as const;

const LEGACY_MOTOR_PHASES = [
  { id: 'A', color: '#f87171' },
  { id: 'B', color: '#60a5fa' },
  { id: 'C', color: '#4ade80' },
] as const;

function stageOrder(stage: BackEmfStage): number {
  return BEMF_STAGES.findIndex((item) => item.id === stage);
}

function normalizeAngleDeg(angleDeg: number): number {
  const wrapped = ((angleDeg % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

function polarPoint(cx: number, cy: number, radius: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * radius,
    y: cy + Math.sin(rad) * radius,
  };
}

function annularSectorPath(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startDeg: number,
  endDeg: number,
): string {
  const largeArcFlag = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const outerStart = polarPoint(cx, cy, outerRadius, startDeg);
  const outerEnd = polarPoint(cx, cy, outerRadius, endDeg);
  const innerEnd = polarPoint(cx, cy, innerRadius, endDeg);
  const innerStart = polarPoint(cx, cy, innerRadius, startDeg);

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/** The two-pole rotor drawing, shared with Lesson 11. */
export function BEMFActionMotor({
  rotorAngleDeg,
  rpm,
  phasePeakV,
}: {
  rotorAngleDeg: number;
  rpm: number;
  phasePeakV: number;
}) {
  const center = 180;
  const coils = [
    { phase: 'A', angle: -90, polarity: '+', color: LEGACY_MOTOR_PHASES[0].color },
    { phase: 'B', angle: -30, polarity: '-', color: LEGACY_MOTOR_PHASES[1].color },
    { phase: 'C', angle: 30, polarity: '+', color: LEGACY_MOTOR_PHASES[2].color },
    { phase: 'A', angle: 90, polarity: '-', color: LEGACY_MOTOR_PHASES[0].color },
    { phase: 'B', angle: 150, polarity: '+', color: LEGACY_MOTOR_PHASES[1].color },
    { phase: 'C', angle: 210, polarity: '-', color: LEGACY_MOTOR_PHASES[2].color },
  ];
  const teeth = Array.from({ length: 12 }, (_, index) => index * 30);

  return (
    <figure className="bemf-motor-action">
      <svg className="bemf-motor-svg" viewBox="0 0 360 360" role="img" aria-label="Surface permanent magnet motor generating back EMF">
        <defs>
          <filter id="bemfMotorGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feColorMatrix
              in="blur"
              type="matrix"
              values="0 0 0 0 0.14 0 0 0 0 0.83 0 0 0 0 0.93 0 0 0 0.44 0"
            />
            <feBlend in="SourceGraphic" mode="screen" />
          </filter>
        </defs>
        <circle cx={center} cy={center} r="156" className="bemf-stator-outer" />
        <circle cx={center} cy={center} r="108" className="bemf-stator-bore" />
        <g className="bemf-stator-teeth">
          {teeth.map((angle) => {
            const start = polarPoint(center, center, 110, angle);
            const end = polarPoint(center, center, 153, angle);
            return <line key={angle} x1={start.x} y1={start.y} x2={end.x} y2={end.y} />;
          })}
        </g>
        <g className="bemf-phase-coils">
          {coils.map((coil) => {
            const point = polarPoint(center, center, 133, coil.angle);
            return (
              <g key={`${coil.phase}${coil.polarity}${coil.angle}`} transform={`translate(${point.x} ${point.y}) rotate(${coil.angle + 90})`}>
                <rect x="-17" y="-13" width="34" height="26" rx="6" style={{ fill: coil.color }} />
                <text x="0" y="4">{coil.phase}{coil.polarity}</text>
              </g>
            );
          })}
        </g>
        <g transform={`rotate(${rotorAngleDeg} ${center} ${center})`}>
          <circle cx={center} cy={center} r="82" className="bemf-rotor-core" />
          <path d={annularSectorPath(center, center, 64, 86, -72, 72)} className="bemf-magnet-n" />
          <path d={annularSectorPath(center, center, 64, 86, 108, 252)} className="bemf-magnet-s" />
          <line x1={center} y1={center} x2={center} y2={92} className="bemf-rotor-axis" />
          <text x={center} y="116" textAnchor="middle" className="bemf-magnet-label">N</text>
          <text x={center} y="258" textAnchor="middle" className="bemf-magnet-label">S</text>
        </g>
        <circle cx={center} cy={center} r="19" className="bemf-shaft" />
        <circle cx={center} cy={center} r="100" className="bemf-airgap" />
      </svg>
      <figcaption>
        <strong>{formatRpm(rpm)}</strong>
        <span>{formatVolts(phasePeakV)} phase peak generated</span>
      </figcaption>
    </figure>
  );
}

/** Compact solved 3-phase FEA induced BEMF waveform chart for the right-hand Inspect panel. */
function BEMFWaveformCard({
  feaRef,
  feaLoading,
  feaError,
  onRetryFea,
  waveScale,
  electricalAngleDeg,
  phasePeakV,
  reservedPhasePeakV,
  voltagePhasePeakV,
  onPickAngle,
}: {
  feaRef: FeaBackEmfReference | null;
  feaLoading: boolean;
  feaError: string | null;
  onRetryFea: () => void;
  waveScale: number;
  electricalAngleDeg: number;
  phasePeakV: number;
  reservedPhasePeakV: number;
  voltagePhasePeakV: number;
  onPickAngle?: (angleDeg: number) => void;
}) {
  const W = 320;
  const H = 152;
  const left = 36;
  const right = W - 10;
  const top = 14;
  const bottom = H - 22;
  const zeroY = (top + bottom) / 2;
  const scaleMax = Math.max(phasePeakV, reservedPhasePeakV, voltagePhasePeakV, 1) * 1.18;
  const x = (angleDeg: number) => left + (angleDeg / 360) * (right - left);
  const y = (voltage: number) => zeroY - (voltage / scaleMax) * ((bottom - top) / 2);
  const markerAngle = normalizeAngleDeg(electricalAngleDeg);
  const markerX = x(markerAngle);
  const reservedYp = y(reservedPhasePeakV);
  const reservedYn = y(-reservedPhasePeakV);
  const voltageYp = y(voltagePhasePeakV);
  const voltageYn = y(-voltagePhasePeakV);

  const handleSvgClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!onPickAngle || !feaRef) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * W;
    const fraction = clampNumber((svgX - left) / (right - left), 0, 1);
    onPickAngle(Math.round(fraction * 360));
  };

  if (!feaRef) {
    return (
      <section className="lesson-lab-card bemf-chart-card" aria-label="Three-phase FEA induced BEMF waveforms">
        <div className="bemf-card-head">
          <h3>Induced 3-Phase BEMF</h3>
          <span className="bemf-card-pill">{feaLoading ? 'Solving FEA…' : 'FEA pending'}</span>
        </div>
        <div className="bemf-fea-empty">
          <p>{feaLoading ? 'Solving 96-position Magneto2D open-circuit back-EMF sweep…' : (feaError ?? 'Connect the local backend to load the solved FEA back-EMF waveforms.')}</p>
          {feaError ? (
            <button type="button" className="bemf-scope-retry" onClick={onRetryFea}>Retry FEA solve</button>
          ) : null}
        </div>
      </section>
    );
  }

  const angles = [...feaRef.anglesDeg, 360];
  const feaPhasePath = (values: readonly number[]) => angles.map((angle, index) => (
    `${index === 0 ? 'M' : 'L'} ${x(angle).toFixed(1)} ${y(values[index % values.length] * waveScale).toFixed(1)}`
  )).join(' ');

  return (
    <section className="lesson-lab-card bemf-chart-card" aria-label="Three-phase FEA induced BEMF waveforms">
      <div className="bemf-card-head">
        <h3>Induced 3-Phase BEMF</h3>
        <span className="bemf-card-pill">FEA · {formatAngle(markerAngle)} · {phasePeakV.toFixed(1)} V pk</span>
      </div>
      <div className="bemf-chart-legend" aria-hidden="true">
        {PHASES.map((phase) => (
          <span key={phase.id}><i style={{ background: phase.color }} />{phase.short}</span>
        ))}
        <span className="is-reserve"><i className="is-dash" />Reserve</span>
        <span className="is-limit"><i className="is-line" />Inverter</span>
      </div>
      <svg
        className={`bemf-inspect-svg${onPickAngle ? ' is-interactive' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Solved Magneto2D FEA three phase BEMF waveforms over one electrical cycle"
        onClick={handleSvgClick}
      >
        <rect x={left} y={top} width={right - left} height={Math.max(0, voltageYp - top)} className="bemf-plot-danger" />
        <rect x={left} y={voltageYn} width={right - left} height={Math.max(0, bottom - voltageYn)} className="bemf-plot-danger" />
        <line x1={left} y1={zeroY} x2={right} y2={zeroY} className="bemf-plot-axis-line" />
        {[0, 90, 180, 270, 360].map((angle) => (
          <line key={angle} x1={x(angle)} y1={top} x2={x(angle)} y2={bottom} className="bemf-plot-grid" />
        ))}
        <line x1={left} y1={voltageYp} x2={right} y2={voltageYp} className="bemf-plot-limit" />
        <line x1={left} y1={voltageYn} x2={right} y2={voltageYn} className="bemf-plot-limit" />
        <line x1={left} y1={reservedYp} x2={right} y2={reservedYp} className="bemf-plot-reserve" />
        <line x1={left} y1={reservedYn} x2={right} y2={reservedYn} className="bemf-plot-reserve" />
        {PHASES.map((phase) => (
          <path
            key={phase.id}
            d={feaPhasePath(feaRef[phase.key])}
            fill="none"
            stroke={phase.color}
            className="bemf-plot-phase"
          />
        ))}
        <line x1={markerX} y1={top} x2={markerX} y2={bottom} className="bemf-plot-cursor" />
        {PHASES.map((phase) => {
          const voltage = samplePeriodicWaveformLinear(feaRef.anglesDeg, feaRef[phase.key], markerAngle) * waveScale;
          return <circle key={phase.id} cx={markerX} cy={y(voltage)} r="3.8" fill={phase.color} className="bemf-plot-dot" />;
        })}
        <text x={left - 5} y={voltageYp + 3} textAnchor="end" className="bemf-plot-tick is-limit">+{Math.round(voltagePhasePeakV)}</text>
        <text x={left - 5} y={zeroY + 3} textAnchor="end" className="bemf-plot-tick">0V</text>
        <text x={left - 5} y={voltageYn + 3} textAnchor="end" className="bemf-plot-tick is-limit">−{Math.round(voltagePhasePeakV)}</text>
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
      <div className="bemf-phase-strip" aria-label="Instantaneous FEA phase voltages">
        {PHASES.map((phase) => {
          const voltage = samplePeriodicWaveformLinear(feaRef.anglesDeg, feaRef[phase.key], markerAngle) * waveScale;
          return (
            <div key={phase.id} className="bemf-phase-cell">
              <span><i style={{ background: phase.color }} />{phase.label}</span>
              <output aria-live="off">{formatSignedVolts(voltage)}</output>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Compact BEMF vs. RPM ceiling chart for the right-hand Inspect panel. */
function BEMFSpeedCard({
  rpm,
  maxRpm,
  keVPerKrpm,
  voltageLimit,
  reservedLimit,
  baseSpeedRpm,
  inverterLimitRpm,
  bemfV,
  status,
}: {
  rpm: number;
  maxRpm: number;
  keVPerKrpm: number;
  voltageLimit: number;
  reservedLimit: number;
  baseSpeedRpm: number;
  inverterLimitRpm: number;
  bemfV: number;
  status: string;
}) {
  const W = 320;
  const H = 162;
  const left = 40;
  const right = W - 12;
  const top = 14;
  const bottom = H - 24;
  const yMax = Math.max(voltageLimit, bemfV, reservedLimit, keVPerKrpm * maxRpm / 1000, 1) * 1.15;
  const x = (value: number) => left + clampNumber(value / maxRpm, 0, 1) * (right - left);
  const y = (value: number) => bottom - clampNumber(value / yMax, 0, 1) * (bottom - top);

  const markerX = x(rpm);
  const markerY = y(bemfV);
  const voltageY = y(voltageLimit);
  const reserveY = y(reservedLimit);
  const bemfEndX = x(maxRpm);
  const bemfEndY = y((keVPerKrpm * maxRpm) / 1000);
  const dotColor = status === 'inverter-exceeded' ? '#f87171' : status === 'headroom-ok' ? '#f59e0b' : '#fbbf24';

  // Position the live voltage pill cleanly left or right of the operating dot so it never clips.
  const labelLeft = markerX > right - 88;
  const pillX = labelLeft ? Math.max(left + 4, markerX - 76) : Math.min(right - 74, markerX + 9);
  const pillY = clampNumber(markerY - 11, top + 4, bottom - 22);

  return (
    <section className="lesson-lab-card bemf-chart-card" aria-label="BEMF versus RPM voltage ceiling">
      <div className="bemf-card-head">
        <h3>BEMF vs. RPM</h3>
        <span className="bemf-card-pill">Slope {keVPerKrpm.toFixed(1)} V/krpm</span>
      </div>
      <div className="bemf-chart-legend" aria-hidden="true">
        <span className="is-bemf"><i className="is-line" />BEMF = Ke·RPM</span>
        <span className="is-reserve"><i className="is-dash" />Reserve</span>
        <span className="is-limit"><i className="is-line" />Bus limit</span>
      </div>
      <svg className="bemf-inspect-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="BEMF versus RPM voltage headroom chart">
        <rect x={left} y={top} width={right - left} height={Math.max(0, voltageY - top)} className="bemf-plot-danger" />
        <rect x={left} y={voltageY} width={right - left} height={Math.max(0, reserveY - voltageY)} className="bemf-plot-reserve-band" />
        <line x1={left} y1={bottom} x2={right} y2={bottom} className="bemf-plot-axis-line" />
        <line x1={left} y1={top} x2={left} y2={bottom} className="bemf-plot-axis-line" />
        {[0.25, 0.5, 0.75, 1].map((fraction) => (
          <line
            key={fraction}
            x1={left + (right - left) * fraction}
            y1={top}
            x2={left + (right - left) * fraction}
            y2={bottom}
            className="bemf-plot-grid"
          />
        ))}
        {baseSpeedRpm > 0 && baseSpeedRpm < maxRpm ? (
          <line x1={x(baseSpeedRpm)} y1={reserveY} x2={x(baseSpeedRpm)} y2={bottom} className="bemf-plot-drop is-reserve" />
        ) : null}
        {inverterLimitRpm > 0 && inverterLimitRpm < maxRpm ? (
          <line x1={x(inverterLimitRpm)} y1={voltageY} x2={x(inverterLimitRpm)} y2={bottom} className="bemf-plot-drop is-limit" />
        ) : null}
        <line x1={left} y1={voltageY} x2={right} y2={voltageY} className="bemf-plot-limit" />
        <line x1={left} y1={reserveY} x2={right} y2={reserveY} className="bemf-plot-reserve" />
        <line x1={left} y1={bottom} x2={bemfEndX} y2={bemfEndY} className="bemf-plot-bemf" />
        <line x1={markerX} y1={top} x2={markerX} y2={bottom} className="bemf-plot-cursor" />
        <circle cx={markerX} cy={markerY} r="5.2" fill={dotColor} className="bemf-plot-dot" />
        <g transform={`translate(${pillX} ${pillY})`}>
          <rect width="68" height="18" rx="4" className="bemf-plot-badge-bg" />
          <text x="34" y="12.5" textAnchor="middle" className="bemf-plot-badge-text">{formatVolts(bemfV)}</text>
        </g>
        <text x={left - 5} y={voltageY + 3} textAnchor="end" className="bemf-plot-tick is-limit">{Math.round(voltageLimit)}V</text>
        <text x={left - 5} y={bottom + 3} textAnchor="end" className="bemf-plot-tick">0V</text>
        <text x={left} y={H - 6} className="bemf-plot-tick">0</text>
        <text x={(left + right) / 2} y={H - 6} textAnchor="middle" className="bemf-plot-tick">
          {maxRpm % 2000 === 0 ? `${maxRpm / 2000}k rpm` : `${(maxRpm / 2000).toFixed(1)}k rpm`}
        </text>
        <text x={right} y={H - 6} textAnchor="end" className="bemf-plot-tick">{Math.round(maxRpm / 1000)}k rpm</text>
      </svg>
    </section>
  );
}

const LESSON_ID = 'back-emf-voltage-headroom';

/** The lab checkpoints as stored for the tab, or null when nothing valid is stored. */
function storedLabProgress(): BackEmfLabProgress | null {
  const stored = readLessonSession(LESSON_ID).labProgress as Partial<BackEmfLabProgress> | undefined;
  if (!stored || typeof stored !== 'object' || !Array.isArray(stored.inspectedAngles)) return null;
  return {
    inspectedAngles: BEMF_ANGLE_CHECKPOINTS.filter((angle) => stored.inspectedAngles?.includes(angle)),
    reserveCrossed: stored.reserveCrossed === true,
    recovered: stored.recovered === true,
  };
}

function storedRpmPrediction(): RpmLimitPrediction | null {
  const stored = readLessonSession(LESSON_ID).rpmPrediction;
  return RPM_LIMIT_OPTIONS.some((option) => option.id === stored)
    ? (stored as RpmLimitPrediction)
    : null;
}

type FeaLabAction =
  | { type: 'angle'; angleDeg: number }
  | { type: 'speed'; dcBusV: number; turnsPerCoil: number; reservePct: number; rpm: number; headroomV: number }
  | { type: 'match'; dcBusV: number; turnsPerCoil: number; reservePct: number; rpm: number; headroomV: number }
  | { type: 'reset' };

function feaLabReducer(progress: BackEmfLabProgress, action: FeaLabAction): BackEmfLabProgress {
  if (action.type === 'reset') return createBackEmfLabProgress();
  if (action.type === 'angle') {
    const normalized = normalizeAngleDeg(action.angleDeg);
    const checkpoint = BEMF_ANGLE_CHECKPOINTS.find((angle) => (
      Math.min(Math.abs(normalized - angle), 360 - Math.abs(normalized - angle)) <= 2
    ));
    if (checkpoint === undefined || progress.inspectedAngles.includes(checkpoint)) return progress;
    return { ...progress, inspectedAngles: [...progress.inspectedAngles, checkpoint] };
  }
  if (!backEmfAnglesInspected(progress)) return progress;
  if (
    action.type === 'speed'
    && action.dcBusV === FEA_BASELINE_DC_BUS_V
    && action.turnsPerCoil === FEA_BASELINE_TURNS
    && action.reservePct === FEA_BASELINE_RESERVE_PCT
    && action.rpm > FEA_BASELINE_RPM
    && action.headroomV <= 1e-9
  ) {
    return progress.reserveCrossed ? progress : { ...progress, reserveCrossed: true };
  }
  if (
    action.type === 'match'
    && progress.reserveCrossed
    && action.rpm === FEA_RECOVERY_RPM
    && action.reservePct === FEA_BASELINE_RESERVE_PCT
    && action.headroomV > 1e-9
    && (action.dcBusV !== FEA_BASELINE_DC_BUS_V || action.turnsPerCoil !== FEA_BASELINE_TURNS)
  ) {
    return progress.recovered ? progress : { ...progress, recovered: true };
  }
  return progress;
}

export const LearningLessonThreeBackEmf: React.FC<LearningLessonThreeBackEmfProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = React.useContext(LessonSolveClientContext);
  const [feaSolve, setFeaSolve] = React.useState<MotorConstantsLessonData | null>(null);
  const [feaLoading, setFeaLoading] = React.useState<boolean>(() => solveClient !== null);
  const [feaError, setFeaError] = React.useState<string | null>(null);
  const [feaRetryToken, setFeaRetryToken] = React.useState(0);

  React.useEffect(() => {
    if (!solveClient) {
      setFeaLoading(false);
      setFeaError('Local FEA solver client unavailable.');
      return undefined;
    }
    let cancelled = false;
    setFeaLoading(true);
    setFeaError(null);
    solveClient.fetchMotorConstantsSolve(0, 'inrunner').then((data) => {
      if (cancelled) return;
      setFeaSolve(data);
      setFeaLoading(false);
    }).catch((error: unknown) => {
      if (cancelled) return;
      setFeaLoading(false);
      setFeaError(error instanceof Error ? error.message : 'Failed to load Magneto2D FEA back-EMF solve.');
    });
    return () => { cancelled = true; };
  }, [solveClient, feaRetryToken]);

  const retryFea = React.useCallback(() => {
    setFeaRetryToken((n) => n + 1);
  }, []);

  const feaRef = React.useMemo(
    () => (feaSolve ? extractFeaBackEmfReference(feaSolve) : null),
    [feaSolve],
  );

  const [internalStage, setInternalStage] = React.useState<BackEmfStage>('design');
  const [dcBusV, setDcBusV] = React.useState<number>(FEA_BASELINE_DC_BUS_V);
  const [turnsPerCoil, setTurnsPerCoil] = React.useState<number>(FEA_BASELINE_TURNS);
  const [rpm, setRpm] = React.useState<number>(FEA_BASELINE_RPM);
  const [reservePct, setReservePct] = React.useState<number>(FEA_BASELINE_RESERVE_PCT);
  const [rotorAngleDeg, setRotorAngleDeg] = React.useState(0);
  const [isRotorAnimating, setIsRotorAnimating] = React.useState(true);
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [knowledgePassed, setKnowledgePassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const [quizOpen, setQuizOpen] = React.useState(false);
  const [rpmPrediction, setRpmPrediction] = React.useState<RpmLimitPrediction | null>(() => (
    storedRpmPrediction() ?? (isLessonComplete(LESSON_ID) ? CORRECT_RPM_LIMIT_PREDICTION : null)
  ));
  const [predictPassed, setPredictPassed] = React.useState<boolean>(() => (
    isLessonComplete(LESSON_ID) || readLessonSession(LESSON_ID).predictPassed === true
  ));
  const [predictActive, setPredictActive] = React.useState<boolean>(() => (
    !isLessonComplete(LESSON_ID) && readLessonSession(LESSON_ID).predictPassed !== true
  ));

  React.useEffect(() => {
    if (rpmPrediction !== null) writeLessonSessionValue(LESSON_ID, 'rpmPrediction', rpmPrediction);
  }, [rpmPrediction]);
  React.useEffect(() => {
    if (predictPassed) writeLessonSessionValue(LESSON_ID, 'predictPassed', true);
  }, [predictPassed]);

  // Real 2p/6s SPM motor viewport state (2D CAD + 3D cutaway + equivalent Circuit tab).
  const [centerView, setCenterView] = React.useState<CenterViewMode>('2d');
  const showThreeD = centerView === '3d';
  const showCircuit = centerView === 'circuit';
  const [threeResetSignal, setThreeResetSignal] = React.useState(0);
  const [threeExplodedAmount, setThreeExplodedAmount] = React.useState(0);
  const [showCoilColors, setShowCoilColors] = React.useState(true);
  const [showVoltmeter, setShowVoltmeter] = React.useState(true);
  const [viewOverlays, setViewOverlays] = React.useState<PublicCanvasOverlays>({
    ...NO_CANVAS_OVERLAYS,
    windings: true,
  });
  const [selectedComponent, setSelectedComponent] = React.useState<PublicMotorComponentSelection | null>(null);
  const [activeDimension, setActiveDimension] = React.useState<DimensionId | null>(null);
  const [hoveredDimension, setHoveredDimension] = React.useState<DimensionId | null>(null);
  const [motorNavSlot, setMotorNavSlot] = React.useState<HTMLSpanElement | null>(null);
  const [dock3dSlot, setDock3dSlot] = React.useState<HTMLSpanElement | null>(null);
  const benchStageRef = React.useRef<HTMLDivElement | null>(null);
  const motorPaneRef = React.useRef<HTMLDivElement | null>(null);

  // A finished lesson reopens with every exercise available; a lesson in
  // progress reopens with the checkpoints already earned in this tab.
  const [labProgress, dispatchLab] = React.useReducer(feaLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? { inspectedAngles: [...BEMF_ANGLE_CHECKPOINTS], reserveCrossed: true, recovered: true }
      : storedLabProgress() ?? createBackEmfLabProgress()
  ));
  React.useEffect(() => {
    writeLessonSessionValue(LESSON_ID, 'labProgress', labProgress);
  }, [labProgress]);

  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const anglesInspected = backEmfAnglesInspected(labProgress);
  const labComplete = backEmfLabComplete(labProgress);
  const checkOpen = quizOpen && labComplete;
  const requestedStage = stage ?? internalStage;
  const lessonStage = !anglesInspected ? 'design'
    : !labProgress.reserveCrossed && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const currentStageOrder = stageOrder(lessonStage);
  const activeStageItem = BEMF_STAGES[currentStageOrder];

  // Exact open-circuit FEA scaling: Faraday's law at I = 0 scales the solved 96-position
  // Magneto2D back-EMF waveform strictly linearly with turns (N) and speed (RPM).
  const refTurns = feaRef?.referenceTurns ?? FEA_BASELINE_TURNS;
  const refRpm = feaRef?.referenceRpm ?? 1000;
  // Nominal FEA Ke of the 36-turn 2p/6s SPM (~9.49 V/krpm true L-L RMS) while the initial fetch completes.
  const refLineLineRmsPerKrpm = feaRef?.lineLineRmsVPerKrpm ?? 9.49;
  const turnsScale = turnsPerCoil / refTurns;
  const waveScale = turnsScale * (rpm / refRpm);
  const keVPerKrpm = refLineLineRmsPerKrpm * turnsScale;
  const selectedWinding = WINDING_PRESETS.find((preset) => preset.turnsPerCoil === turnsPerCoil) ?? WINDING_PRESETS[1];
  const windingId: WindingPreset['id'] | '' = WINDING_PRESETS.find((preset) => preset.turnsPerCoil === turnsPerCoil)?.id ?? '';

  const model = calculateBackEmfState({ dcBusV, keVPerKrpm, rpm, reservePct });
  const {
    inverterLineLineRmsV, reservedLineLineRmsV, bemfV,
    voltagePhasePeakV, reservedPhasePeakV, headroomV, baseSpeedRpm, inverterLimitRpm,
  } = model;
  const phasePeakV = feaRef
    ? feaRef.phasePeakVPerKrpm * turnsScale * (rpm / 1000)
    : model.phasePeakV;

  const electricalAngleDeg = normalizeAngleDeg(rotorAngleDeg);
  // Matches Magneto2D's exact 2p/6s coordinate frame 1-to-1:
  // at 0°, N faces A+ (3 o'clock); at 90°, N rotates clockwise to 6 o'clock (S at 12 o'clock -> e_A = 0 V).
  const motorRotorAngleDeg = electricalAngleDeg;

  const motorConfig = React.useMemo(
    () => lessonNineMotorConfig(MAGNETIC_CIRCUIT_DEFAULT_DESIGN, 0, turnsPerCoil, false),
    [turnsPerCoil],
  );
  const motorGeometryPreview = React.useMemo(
    () => buildLessonNineGeometryPreview(motorConfig),
    [motorConfig],
  );
  const dimensionAnnotations = React.useMemo(
    () => buildDimensionAnnotations(motorConfig, motorGeometryPreview),
    [motorConfig, motorGeometryPreview],
  );

  const maxPlotRpm = Math.ceil(Math.max(6000, rpm * 1.22, inverterLimitRpm * 1.18) / 1000) * 1000;
  const status = {
    'inverter-exceeded': 'Inverter exceeded',
    'reserve-exhausted': 'Reserve exhausted',
    'low-headroom': 'Low headroom',
    'headroom-ok': 'Headroom ok',
  }[model.status];
  const statusClass = model.status === 'inverter-exceeded' ? 'is-danger'
    : model.status === 'headroom-ok' ? 'is-ok' : 'is-warning';

  const animationFrameRef = React.useRef<number | null>(null);
  const lastFrameMsRef = React.useRef<number | null>(null);
  const checkRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setIsRotorAnimating(true);
    setDcBusV(FEA_BASELINE_DC_BUS_V);
    setTurnsPerCoil(FEA_BASELINE_TURNS);
    setReservePct(FEA_BASELINE_RESERVE_PCT);
    setRpm(lessonStage === 'solve' ? FEA_RECOVERY_RPM : FEA_BASELINE_RPM);
  }, [lessonStage]);

  React.useEffect(() => {
    if (checkOpen) checkRef.current?.focus({ preventScroll: true });
  }, [checkOpen]);

  React.useEffect(() => {
    if (labComplete && knowledgePassed) setLessonComplete(LESSON_ID, true);
  }, [labComplete, knowledgePassed, setLessonComplete]);

  // Exact slow-motion time scale so on-screen rotation is strictly proportional to RPM
  // (never pretending 2,400 rpm = 40 rev/s is drawn in real time, and never aliasing at 60 Hz).
  const slowMoFactor = lessonStage === 'design'
    ? 250
    : rpm <= 9000
      ? 100
      : Math.ceil((rpm * 6) / 540 / 50) * 50;
  const visualDegPerSecond = rpm <= 0 ? 0 : (rpm * 6) / slowMoFactor;
  const realRevPerSecLabel = formatRevPerSec(rpm);

  React.useEffect(() => {
    if (!isRotorAnimating || checkOpen || rpm <= 0 || visualDegPerSecond <= 0) return undefined;
    const tick = (timestamp: number) => {
      const last = lastFrameMsRef.current ?? timestamp;
      const deltaS = Math.min(0.05, Math.max(0, (timestamp - last) / 1000));
      lastFrameMsRef.current = timestamp;
      setRotorAngleDeg((current) => normalizeAngleDeg(current + visualDegPerSecond * deltaS));
      animationFrameRef.current = window.requestAnimationFrame(tick);
    };
    animationFrameRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
      lastFrameMsRef.current = null;
    };
  }, [isRotorAnimating, checkOpen, rpm, visualDegPerSecond]);

  const setLessonStage = React.useCallback((nextStage: BackEmfStage) => {
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setPredictActive(false);
    setQuizOpen(false);
    setIsRotorAnimating(true);
    setDcBusV(FEA_BASELINE_DC_BUS_V);
    setTurnsPerCoil(FEA_BASELINE_TURNS);
    setReservePct(FEA_BASELINE_RESERVE_PCT);
    setRpm(nextStage === 'solve' ? FEA_RECOVERY_RPM : FEA_BASELINE_RPM);
  }, [onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    if (storedStage === 'mesh' || storedStage === 'solve') setLessonStage(storedStage);
  });

  const handleAngleChange = (nextAngle: number) => {
    setIsRotorAnimating(false);
    setRotorAngleDeg(nextAngle);
    if (!predictActive && lessonStage === 'design') dispatchLab({ type: 'angle', angleDeg: nextAngle });
  };
  const handleRpmChange = (nextRpm: number) => {
    setRpm(nextRpm);
    const nextModel = calculateBackEmfState({ dcBusV, keVPerKrpm, rpm: nextRpm, reservePct });
    if (!predictActive && lessonStage === 'mesh') {
      dispatchLab({ type: 'speed', dcBusV, turnsPerCoil, reservePct, rpm: nextRpm, headroomV: nextModel.headroomV });
    }
  };
  const handleBusChange = (nextBus: number) => {
    setDcBusV(nextBus);
    const nextModel = calculateBackEmfState({ dcBusV: nextBus, keVPerKrpm, rpm, reservePct });
    if (!predictActive && lessonStage === 'solve') {
      dispatchLab({ type: 'match', dcBusV: nextBus, turnsPerCoil, reservePct, rpm, headroomV: nextModel.headroomV });
    }
  };
  const handleTurnsChange = (nextTurns: number) => {
    const cleanTurns = clampNumber(Math.round(nextTurns), 6, 120);
    setTurnsPerCoil(cleanTurns);
    const nextKe = refLineLineRmsPerKrpm * (cleanTurns / refTurns);
    const nextModel = calculateBackEmfState({ dcBusV, keVPerKrpm: nextKe, rpm, reservePct });
    if (!predictActive && lessonStage === 'solve') {
      dispatchLab({ type: 'match', dcBusV, turnsPerCoil: cleanTurns, reservePct, rpm, headroomV: nextModel.headroomV });
    }
  };
  const toggleViewOverlay = (overlay: keyof PublicCanvasOverlays) => {
    setViewOverlays((current) => {
      const next = !current[overlay];
      if (overlay === 'dimensions' && !next) {
        setActiveDimension(null);
        setHoveredDimension(null);
      }
      return { ...current, [overlay]: next };
    });
  };

  const predictDone = predictPassed && rpmPrediction !== null;
  const activeStepId: BackEmfStepId = checkOpen ? 'check' : predictActive ? 'predict' : lessonStage;
  const nextCheckpointAngle = BEMF_ANGLE_CHECKPOINTS.find(
    (angle) => !labProgress.inspectedAngles.includes(angle),
  );
  const taskComplete = predictActive
    ? rpmPrediction !== null
    : lessonStage === 'design' ? anglesInspected
      : lessonStage === 'mesh' ? labProgress.reserveCrossed : labProgress.recovered;
  const primaryActionEnabled = predictActive
    ? rpmPrediction !== null
    : lessonStage === 'design' ? true : taskComplete;
  const primaryActionLabel = predictActive
    ? (rpmPrediction ? 'Test your prediction →' : 'Choose a prediction')
    : lessonStage === 'design'
      ? (nextCheckpointAngle !== undefined ? `Inspect ${nextCheckpointAngle}° →` : 'Next: Speed limit →')
      : lessonStage === 'mesh' ? 'Next: Recover →' : 'Next: Check →';
  const handlePrimaryAdvance = () => {
    if (predictActive) {
      if (!rpmPrediction) return;
      setPredictPassed(true);
      setPredictActive(false);
      setLessonStage('design');
      return;
    }
    if (lessonStage === 'design') {
      if (nextCheckpointAngle !== undefined) {
        handleAngleChange(nextCheckpointAngle);
        return;
      }
      setLessonStage('mesh');
      return;
    }
    if (!taskComplete) return;
    if (lessonStage === 'mesh') setLessonStage('solve');
    else if (labComplete) { setIsRotorAnimating(false); setQuizOpen(true); }
  };

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => [
    { id: 'predict', label: 'Predict', complete: predictDone, available: true },
    { id: 'design', label: 'Origin & angle', complete: anglesInspected, available: predictDone },
    { id: 'mesh', label: 'Speed limit', complete: labProgress.reserveCrossed, available: predictDone && anglesInspected },
    { id: 'solve', label: 'Recover', complete: labProgress.recovered, available: predictDone && labProgress.reserveCrossed },
    { id: 'check', label: 'Check', complete: labComplete && knowledgePassed, available: predictDone && labComplete },
  ], [predictDone, anglesInspected, labProgress.reserveCrossed, labProgress.recovered, labComplete, knowledgePassed]);

  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    lessonNumber: 9, lessonCount: 22, title: 'Back-EMF and Voltage Headroom',
    currentStepId: activeStepId,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (!progressSteps.find((item) => item.id === stepId)?.available) return;
      if (stepId === 'predict') { setQuizOpen(false); setPredictActive(true); }
      else if (stepId === 'check') { setPredictActive(false); setIsRotorAnimating(false); setQuizOpen(true); }
      else if (stepId === lessonStage) { setPredictActive(false); setQuizOpen(false); }
      else setLessonStage(stepId as BackEmfStage);
    },
  }), [activeStepId, lessonStage, progressSteps, setLessonStage]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const selectedPredictionOption = RPM_LIMIT_OPTIONS.find((option) => option.id === rpmPrediction) ?? null;

  const feedback = predictActive
    ? undefined
    : lessonStage === 'design'
      ? undefined
      : lessonStage === 'mesh'
        ? labProgress.reserveCrossed
          ? model.status === 'headroom-ok'
            ? 'Speed ceiling tested; back in positive headroom now. Advance to Recover when ready.'
            : 'Speed ceiling reached. Notice the gap between yellow (reserve exhausted) and cyan (hard inverter bus limit).'
          : `Raise RPM above ${Math.round(baseSpeedRpm).toLocaleString()} rpm on the 48 V bus to watch the FEA BEMF eat up all voltage headroom.`
        : labProgress.recovered
          ? `Headroom restored at ${FEA_RECOVERY_RPM.toLocaleString()} RPM. Higher DC bus raises the cyan ceiling; fewer turns lower the amber BEMF slope.`
          : `At ${FEA_RECOVERY_RPM.toLocaleString()} RPM on 48 V / 36t, reserve is exhausted. Raise the DC bus or pick Low Ke (18t) to restore positive headroom.`;

  const busControl = (label: string) => (
    <div className="back-emf-field">
      <span>DC bus voltage</span>
      <LessonSegmented
        stretch
        label={label}
        value={String(dcBusV)}
        onChange={(voltage) => handleBusChange(Number(voltage))}
        options={BUS_VOLTAGES.map((voltage) => ({ id: String(voltage), label: `${voltage} V` }))}
      />
    </div>
  );

  const windingControl = (label: string) => (
    <div className="back-emf-field back-emf-winding">
      <span>Winding turns (FEA Ke)</span>
      <LessonSegmented
        stretch
        label={label}
        value={windingId}
        onChange={(presetId) => {
          const preset = WINDING_PRESETS.find((item) => item.id === presetId);
          if (preset) handleTurnsChange(preset.turnsPerCoil);
        }}
        options={WINDING_PRESETS.map((preset) => {
          const presetKe = refLineLineRmsPerKrpm * (preset.turnsPerCoil / refTurns);
          return {
            id: preset.id,
            label: <>{preset.label}<small>{presetKe.toFixed(1)} · {preset.turnsPerCoil}t</small></>,
            title: preset.summary,
          };
        })}
      />
    </div>
  );

  const roundedAngleDeg = Math.round(electricalAngleDeg);
  const stepNumber = progressSteps.findIndex((item) => item.id === activeStepId) + 1;
  const goalDetail = checkOpen
    ? 'All three lab exercises are complete.'
    : predictActive
      ? ''
      : activeStageItem.summary;
  const goalCard = (
    <LessonGoal
      step={stepNumber}
      total={progressSteps.length}
      title={BEMF_GOAL_TITLES[activeStepId]}
      detail={goalDetail}
    />
  );

  // Horizontal voltage budget bar fractions (capped to 0..100%).
  const budgetScaleV = Math.max(inverterLineLineRmsV * 1.18, bemfV * 1.06, 1);
  const bemfBarPct = clampNumber((bemfV / budgetScaleV) * 100, 0, 100);
  const reserveTickPct = clampNumber((reservedLineLineRmsV / budgetScaleV) * 100, 0, 100);
  const inverterTickPct = clampNumber((inverterLineLineRmsV / budgetScaleV) * 100, 0, 100);

  const waveformCard = (
    <BEMFWaveformCard
      feaRef={feaRef}
      feaLoading={feaLoading}
      feaError={feaError}
      onRetryFea={retryFea}
      waveScale={waveScale}
      electricalAngleDeg={electricalAngleDeg}
      phasePeakV={phasePeakV}
      reservedPhasePeakV={reservedPhasePeakV}
      voltagePhasePeakV={voltagePhasePeakV}
      onPickAngle={handleAngleChange}
    />
  );
  const speedCard = (
    <BEMFSpeedCard
      rpm={rpm}
      maxRpm={maxPlotRpm}
      keVPerKrpm={keVPerKrpm}
      voltageLimit={inverterLineLineRmsV}
      reservedLimit={reservedLineLineRmsV}
      baseSpeedRpm={baseSpeedRpm}
      inverterLimitRpm={inverterLimitRpm}
      bemfV={bemfV}
      status={model.status}
    />
  );

  // Right card: Masked neutral setup during Predict so nothing spoils "What limits top speed?";
  // full Voltage Headroom Budget, FEA BEMF charts, equations, and Terms once Predict is submitted.
  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title={predictActive ? 'Bench Setup · Predict First' : 'Back-EMF & Voltage Budget'}
      summary={predictActive
        ? 'Pick a prediction on the left, then test it to unlock the solved 96-position Magneto2D FEA readouts and speed plots.'
        : feaRef ? undefined : 'Loading 96-position Magneto2D FEA open-circuit solve for this 2p/6s SPM motor…'}
      label={predictActive
        ? 'Motor setup parameters (readouts unlock after prediction)'
        : 'Back-EMF charts, headroom measurements, and reference terms'}
      scrollTopKey={activeStepId}
    >
      {predictActive ? (
        <section className="lesson-lab-card bemf-budget-card" aria-label="Test bench setup">
          <div className="bemf-card-head">
            <h3>No-load test bench</h3>
            <span className="bemf-status-badge is-ok">Predict first</span>
          </div>
          <div className="bemf-kpi-grid">
            <div className="bemf-kpi">
              <span>DC bus</span>
              <strong>{formatVolts(dcBusV)}</strong>
            </div>
            <div className="bemf-kpi">
              <span>Winding</span>
              <strong>{turnsPerCoil} t/coil</strong>
            </div>
            <div className="bemf-kpi">
              <span>Mech. load</span>
              <strong>0 N·m</strong>
            </div>
          </div>
          <p className="lesson-lab-note" style={{ marginTop: 10 }}>
            With zero friction and zero shaft load on a {formatVolts(dcBusV)} supply, choose what you think stops this 2p/6s SPM motor from accelerating forever. Live FEA voltage waveforms and speed-ceiling plots unlock as soon as you test your prediction.
          </p>
        </section>
      ) : (
        <>
      <section className="lesson-lab-card bemf-budget-card" aria-label="Voltage headroom budget">
        <div className="bemf-card-head">
          <h3>Voltage headroom</h3>
          <span className={`bemf-status-badge ${statusClass}`}>{status}</span>
        </div>

        <div className="bemf-budget-meter" aria-label={`BEMF ${formatVolts(bemfV)} against ${formatVolts(inverterLineLineRmsV)} inverter limit`}>
          <div className="bemf-budget-track">
            <div
              className="bemf-budget-reserve-zone"
              style={{ left: `${reserveTickPct}%`, width: `${Math.max(0, inverterTickPct - reserveTickPct)}%` }}
            />
            <div
              className="bemf-budget-danger-zone"
              style={{ left: `${inverterTickPct}%`, width: `${Math.max(0, 100 - inverterTickPct)}%` }}
            />
            <div className={`bemf-budget-fill ${statusClass}`} style={{ width: `${bemfBarPct}%` }} />
            <span className="bemf-budget-tick is-reserve" style={{ left: `${reserveTickPct}%` }} title={`Reserve exhausted: ${formatVolts(reservedLineLineRmsV)}`} />
            <span className="bemf-budget-tick is-limit" style={{ left: `${inverterTickPct}%` }} title={`Inverter ceiling: ${formatVolts(inverterLineLineRmsV)}`} />
          </div>
          <div className="bemf-budget-scale">
            <span>0 V</span>
            <span className="is-reserve">Reserve {formatVolts(reservedLineLineRmsV)}</span>
            <span className="is-limit">Bus limit {formatVolts(inverterLineLineRmsV)}</span>
          </div>
        </div>

        <div className="bemf-kpi-grid">
          <div className="bemf-kpi">
            <span>FEA BEMF</span>
            <strong>{formatVolts(bemfV)}</strong>
          </div>
          <div className="bemf-kpi" title={`Inverter ceiling ${formatVolts(inverterLineLineRmsV)} (${dcBusV} V ÷ √2 L-L RMS) minus ${reservePct}% reserve`}>
            <span>Reserve</span>
            <strong>{formatVolts(reservedLineLineRmsV)}</strong>
          </div>
          <div className={`bemf-kpi ${statusClass}`} title="Reserve minus FEA BEMF">
            <span>Headroom</span>
            <strong>{formatSignedVolts(headroomV)}</strong>
          </div>
        </div>

        <div className="bemf-speed-limits">
          <div>
            <span className="is-reserve">Reserve hits 0</span>
            <strong>{formatRpm(baseSpeedRpm)}</strong>
          </div>
          <div>
            <span className="is-limit">Bus ceiling</span>
            <strong>{formatRpm(inverterLimitRpm)}</strong>
          </div>
        </div>
      </section>

      {lessonStage === 'design' ? (
        <>
          {waveformCard}
          {speedCard}
        </>
      ) : (
        <>
          {speedCard}
          {waveformCard}
        </>
      )}

      <section className="lesson-lab-card bemf-physics-card" aria-label="BEMF origin and speed limit equations">
        <h3>Why BEMF matters</h3>
        <div className="bemf-formula-row">
          <strong>1. Origin (Faraday’s law · FEA)</strong>
          <code>e(θ) = −N·ω·dΦ_FEA/dθ → E = Ke × RPM</code>
          <p>
            {keVPerKrpm.toFixed(2)} V/krpm × {(rpm / 1000).toFixed(1)} krpm = <em>{formatVolts(bemfV)}</em> ({turnsPerCoil} turns/coil)
          </p>
        </div>
        <div className="bemf-formula-row">
          <strong>2. Bus ceiling (voltage loop)</strong>
          <code>V_inv = E_bemf + I·R + ω·L·I</code>
          <p>
            {formatVolts(dcBusV)} DC bus ÷ √2 = <em>{formatVolts(inverterLineLineRmsV)}</em> max AC. Once BEMF eats that budget, the inverter cannot push torque current.
          </p>
        </div>
      </section>

      <details className="bemf-terms-disclosure">
        <summary>Reference · Terms ({BEMF_TERMS.length})</summary>
        <dl className="bemf-terms-list">
          {BEMF_TERMS.map((item, idx) => (
            <div key={typeof item.term === 'string' ? item.term : idx}>
              <dt>{item.term}</dt>
              <dd>{item.definition}</dd>
            </div>
          ))}
        </dl>
      </details>

      <details className="back-emf-details">
        <summary>Model assumptions</summary>
        <p>
          Waveforms come directly from a 96-position open-circuit (I = 0) Magneto2D FEA sweep of this 2p/6s SPM motor ({refTurns} turns/coil: true line-line RMS {refLineLineRmsPerKrpm.toFixed(2)} V/krpm
          {feaRef ? `, fundamental Ke ${feaRef.fundamentalKeVPerKrpm.toFixed(2)} V/krpm, line-line peak ${feaRef.lineLinePeakVPerKrpm.toFixed(1)} V/krpm` : ''}).
        </p>
        <p>
          At open circuit, permanent-magnet flux is independent of turns and speed, so Faraday’s law scales the solved FEA waveform strictly linearly with turns (N) and RPM. Linear SVPWM ceiling is Vdc ÷ √2 with a {formatPercent(reservePct)} reserve for winding I·R and ω·L·I drops (no field weakening or loaded saturation).
        </p>
      </details>
        </>
      )}
    </LessonLabPanel>
  );

  const showDimensionReadout = centerView === '2d' && viewOverlays.dimensions;
  const overlayOptions = showThreeD
    ? MOTOR_OVERLAY_OPTIONS.filter(([overlay]) => overlay !== 'dimensions')
    : MOTOR_OVERLAY_OPTIONS;

  const timeScaleTag = rpm <= 0
    ? 'stopped'
    : isRotorAnimating
      ? `1/${slowMoFactor}× slow-mo`
      : 'paused';

  const viewportLabel = predictActive
    ? `2p/6s SPM · ${formatVolts(dcBusV)} DC bus · no mechanical load`
    : showCircuit
      ? `Voltage loop · ${dcBusV} V DC battery → ${formatVolts(inverterLineLineRmsV)} inverter vs ${formatVolts(bemfV)} BEMF`
      : showThreeD
        ? `2p/6s SPM · 3D · ${formatRpm(rpm)} (${timeScaleTag}) · ${turnsPerCoil}t/coil`
        : `2p/6s SPM · ${formatRpm(rpm)} (${timeScaleTag}) · ${formatVolts(bemfV)} FEA BEMF`;

  // Center card: spinning 2p/6s SPM motor (2D CAD + 3D cutaway) and equivalent Voltage Loop Circuit tab.
  const canvas = (
    <LessonLabCanvas>
      <LessonLabViewport label={viewportLabel} className={`bemf-motor-viewport${showCircuit ? ' is-circuit' : ''}`}>
        {showCircuit ? (
          <BemfCircuitView
            dcBusV={dcBusV}
            inverterLineLineRmsV={inverterLineLineRmsV}
            reservedLineLineRmsV={reservedLineLineRmsV}
            bemfV={bemfV}
            headroomV={headroomV}
            rpm={rpm}
            turnsPerCoil={turnsPerCoil}
            status={model.status}
          />
        ) : showThreeD ? (
          <PublicMotor3D
            config={motorConfig}
            geometry={motorGeometryPreview}
            resetSignal={threeResetSignal}
            rotorAngleDeg={motorRotorAngleDeg}
            explodedAmount={threeExplodedAmount}
            plainWinding={!showCoilColors}
            overlays={viewOverlays}
            previewRpm={Math.max(1, Math.round(rpm / 120))}
            controlsInDock
            dockSlot={dock3dSlot}
          />
        ) : (
          <>
            <div className={`bemf-stage-bench${showVoltmeter && !predictActive ? ' has-scope' : ''}`} ref={benchStageRef}>
              <div className="bemf-stage-motor-pane" ref={motorPaneRef}>
                {showDimensionReadout ? (
                  <DimensionReadout
                    annotations={dimensionAnnotations}
                    activeDimension={activeDimension}
                    onSelect={setActiveDimension}
                    onHover={setHoveredDimension}
                  />
                ) : null}
                <MotorCanvas
                  geometry={motorGeometryPreview}
                  mesh={null}
                  mode="geometry"
                  layer="none"
                  overlays={viewOverlays}
                  rotorAngleDeg={motorRotorAngleDeg}
                  windingType={motorConfig.winding.type}
                  selectedComponent={selectedComponent}
                  onComponentSelect={setSelectedComponent}
                  config={motorConfig}
                  activeDimension={showDimensionReadout ? activeDimension : null}
                  hoveredDimension={showDimensionReadout ? hoveredDimension : null}
                  onDimensionSelect={showDimensionReadout ? setActiveDimension : undefined}
                  rotorTurning={isRotorAnimating && rpm > 0}
                  plainWinding={!showCoilColors}
                  navigationSlot={motorNavSlot}
                />
              </div>
              {showVoltmeter && !predictActive ? (
                <BemfVoltmeterScope
                  stageRef={benchStageRef}
                  motorPaneRef={motorPaneRef}
                  feaRef={feaRef}
                  feaLoading={feaLoading}
                  feaError={feaError}
                  onRetryFea={retryFea}
                  electricalAngleDeg={electricalAngleDeg}
                  rpm={rpm}
                  turnsPerCoil={turnsPerCoil}
                  bemfV={bemfV}
                  dcBusV={dcBusV}
                  reservePct={reservePct}
                  status={model.status}
                />
              ) : null}
            </div>
            <div className="public-winding-key public-canvas-legend" aria-label="Winding phase and current direction legend">
              <span><i className="phase-a" />A</span>
              <span><i className="phase-b" />B</span>
              <span><i className="phase-c" />C</span>
              <span className="direction-key">⊙ out · ⊗ in</span>
            </div>
          </>
        )}
        {!showCircuit && !predictActive ? (
          <div
            className={`bemf-stage-hud ${statusClass}`}
            aria-live="off"
            title={rpm > 0 ? `${formatRpm(rpm)} is ${realRevPerSecLabel} in real time; animation is slowed ${slowMoFactor}× so the poles remain visible.` : 'Rotor stopped.'}
          >
            <span className="bemf-stage-hud-dot" aria-hidden="true" />
            <strong>{formatRpm(rpm)}</strong>
            {rpm > 0 ? <span className="bemf-hud-scale">{realRevPerSecLabel} · 1/{slowMoFactor}× view</span> : null}
            <span>→ {formatVolts(bemfV)} BEMF</span>
            <em>{headroomV > 0 ? `+${formatVolts(headroomV)} spare` : status}</em>
          </div>
        ) : null}
      </LessonLabViewport>

      <LessonDock
        tabs={[
          { id: '2d', label: '2D' },
          { id: '3d', label: '3D', title: 'Inspect the same spinning 2p/6s SPM motor in 3D' },
          {
            id: 'circuit',
            label: 'Circuit',
            disabled: predictActive,
            title: predictActive
              ? 'Test your prediction first to inspect the equivalent circuit'
              : 'See where DC bus voltage comes from and why Back-EMF blocks current at high speed',
          },
        ]}
        tab={centerView}
        onTab={(tab) => setCenterView(tab as CenterViewMode)}
        end={showThreeD ? (
          <button
            type="button"
            className="public-dock-reset-view"
            title="Reset the 3D camera"
            onClick={() => setThreeResetSignal((value) => value + 1)}
          >
            Reset view
          </button>
        ) : showCircuit ? undefined : (
          <span className="public-dock-nav-slot" ref={setMotorNavSlot} />
        )}
      >
        {showCircuit ? (
          <div className="bemf-circuit-dock-bar">
            <span className="bemf-circuit-dock-key">
              <i className="is-cyan" />
              DC bus ({dcBusV} V battery) → Inverter V<sub>inv</sub> ({formatVolts(inverterLineLineRmsV)})
            </span>
            <span className="bemf-circuit-dock-key">
              <i className={model.status === 'inverter-exceeded' ? 'is-danger' : 'is-amber'} />
              Opposing Back-EMF ({formatVolts(bemfV)} at {formatRpm(rpm)})
            </span>
          </div>
        ) : (
          <div className={`lesson-nine-motor-console${showThreeD ? ' is-3d' : ' is-2d'}`}>
            <span className="vc-group public-view-modes" role="group" aria-label="Display layers">
              <span className="public-dock-group-label" aria-hidden="true">Overlay</span>
              <span className="public-dock-segmented">
                {overlayOptions.map(([overlay, label, what]) => (
                  <button
                    key={overlay}
                    type="button"
                    aria-pressed={viewOverlays[overlay]}
                    title={`${viewOverlays[overlay] ? 'Hide' : 'Show'} the ${what}`}
                    onClick={() => toggleViewOverlay(overlay)}
                  >
                    {label}
                  </button>
                ))}
              </span>
            </span>

            <span className="vc-group public-view-toggles" role="group" aria-label="Display toggles">
              <span className="public-dock-group-label" aria-hidden="true">Show</span>
              <button
                type="button"
                className="public-dock-toggle"
                aria-pressed={showCoilColors}
                title={showCoilColors ? 'Draw all coils in plain copper' : 'Color each coil by phase (A amber, B emerald, C violet)'}
                onClick={() => setShowCoilColors((shown) => !shown)}
              >
                Coil colors
              </button>
              {!showThreeD ? (
                <button
                  type="button"
                  className="public-dock-toggle"
                  aria-pressed={showVoltmeter}
                  title={showVoltmeter
                    ? 'Hide the open-circuit phase leads and CH1 voltmeter / oscilloscope'
                    : 'Show phase leads and a 1-channel voltmeter / oscilloscope measuring line-to-line BEMF (V_AB)'}
                  onClick={() => setShowVoltmeter((shown) => !shown)}
                >
                  Voltmeter
                </button>
              ) : null}
            </span>

            <span className="vc-group public-preview-transport" role="group" aria-label="Rotor playback">
              <span className="public-dock-group-label" aria-hidden="true">Spin</span>
              <button
                type="button"
                className="public-field-transport-play"
                aria-label={isRotorAnimating ? 'Pause spinning rotor' : 'Spin rotor'}
                title={isRotorAnimating ? 'Pause slow-motion rotation' : 'Spin rotor in slow motion'}
                disabled={rpm <= 0 && !isRotorAnimating}
                onClick={() => setIsRotorAnimating((playing) => !playing)}
              >
                {isRotorAnimating ? 'Ⅱ' : '▶'}
              </button>
              <button
                type="button"
                className="public-field-transport-play"
                aria-label="Pause and reset rotor to 0 degrees"
                title="Reset angle to 0°"
                onClick={() => handleAngleChange(0)}
              >
                ■
              </button>
            </span>

            {showThreeD ? <span className="public-dock-3d-slot" ref={setDock3dSlot} /> : null}

            {showThreeD ? (
              <span className="vc-group public-explode-controls" role="group" aria-label="Exploded view">
                <span className="public-dock-group-label" aria-hidden="true">Explode</span>
                <button
                  type="button"
                  className="public-dock-toggle"
                  aria-pressed={threeExplodedAmount > 0.04}
                  title={threeExplodedAmount > 0.04 ? 'Assemble the motor' : 'Explode the motor into its parts'}
                  onClick={() => setThreeExplodedAmount((value) => (value > 0.04 ? 0 : 1))}
                >
                  Exploded
                </button>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={Math.round(threeExplodedAmount * 100)}
                  aria-label="Exploded view amount"
                  title={`Exploded view: ${Math.round(threeExplodedAmount * 100)}%`}
                  onChange={(event) => setThreeExplodedAmount(Number(event.target.value) / 100)}
                />
                <output aria-live="polite">{Math.round(threeExplodedAmount * 100)}%</output>
              </span>
            ) : null}
          </div>
        )}
      </LessonDock>
    </LessonLabCanvas>
  );

  const exploreInputsSection: LessonAccordionItem = {
    id: 'explore',
    label: 'Explore custom inputs',
    status: labComplete ? 'pending' : 'locked',
    summary: labComplete ? `${dcBusV} V · ${turnsPerCoil}t · ${formatRpm(rpm)}` : 'Unlocks after Recover',
    content: (
      <div className="back-emf-controls">
        <p className="lesson-lab-note">
          {labComplete
            ? 'Try any motor–inverter combination. Your completed exercises stay checked.'
            : 'Finish the three exercises to unlock free exploration.'}
        </p>
        <fieldset disabled={!labComplete}>
          {lessonStage !== 'solve' ? <>{busControl('Explore DC bus')}{windingControl('Explore winding turns')}</> : null}
          <label className="learning-setting-field">
            <span>Custom DC bus</span>
            <div>
              <input
                type="number"
                min={12}
                max={800}
                value={dcBusV}
                onChange={(event) => handleBusChange(clampNumber(event.currentTarget.valueAsNumber || 48, 12, 800))}
              />
              <em>V</em>
            </div>
          </label>
          <label className="learning-setting-field">
            <span>Custom turns / coil</span>
            <div>
              <input
                type="number"
                min={6}
                max={120}
                step={1}
                value={turnsPerCoil}
                onChange={(event) => handleTurnsChange(event.currentTarget.valueAsNumber || FEA_BASELINE_TURNS)}
              />
              <em>turns</em>
            </div>
          </label>
          <label className="learning-setting-field">
            <span>Explore RPM</span>
            <div>
              <input
                type="number"
                min={0}
                max={24000}
                step={100}
                value={rpm}
                onChange={(event) => handleRpmChange(clampNumber(event.currentTarget.valueAsNumber || 0, 0, 24000))}
              />
              <em>rpm</em>
            </div>
          </label>
          <label className="learning-setting-field">
            <span>Explore reserve</span>
            <div>
              <input
                type="number"
                min={0}
                max={35}
                step={1}
                value={reservePct}
                onChange={(event) => setReservePct(clampNumber(event.currentTarget.valueAsNumber || 0, 0, 35))}
              />
              <em>%</em>
            </div>
          </label>
        </fieldset>
      </div>
    ),
  };

  const predictSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict: top speed limit',
      status: rpmPrediction !== null ? 'done' : 'active',
      summary: selectedPredictionOption?.shortLabel,
      content: (
        <>
          <LessonQuestion kicker="Predict">
            On a fixed 48 V battery, even with zero load and zero friction, what limits how fast this motor can spin?
          </LessonQuestion>
          <LessonChoices
            label="What limits motor top RPM?"
            options={RPM_LIMIT_OPTIONS}
            value={rpmPrediction}
            onChange={setRpmPrediction}
            correctId={labProgress.reserveCrossed ? CORRECT_RPM_LIMIT_PREDICTION : undefined}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'Verified in Speed Limit lab',
      status: labProgress.reserveCrossed ? 'done' : 'locked',
      summary: labProgress.reserveCrossed ? 'Back-EMF sets the speed limit' : 'Test in Step 3 to reveal',
      content: (
        <section
          className={`lesson-lab-card bemf-callout-card ${rpmPrediction === CORRECT_RPM_LIMIT_PREDICTION ? 'is-ok' : 'is-warning'}`}
          aria-label="Prediction result"
        >
          <h3>
            {rpmPrediction === CORRECT_RPM_LIMIT_PREDICTION
                  ? 'Confirmed: Back-EMF sets the speed limit'
              : 'Answer: Back-EMF sets the speed limit'}
          </h3>
          <p>
            Spinning magnets induce an opposing voltage (E<sub>bemf</sub> = Ke × RPM) until it meets the inverter’s voltage ceiling, leaving zero headroom to drive forward current.
          </p>
        </section>
      ),
    },
  ];

  const designSections: readonly LessonAccordionItem[] = [
    {
      id: 'controls',
      label: 'Rotor angle & checkpoints',
      status: anglesInspected ? 'done' : 'active',
      summary: `${labProgress.inspectedAngles.length}/${BEMF_ANGLE_CHECKPOINTS.length} angles · ${roundedAngleDeg}°`,
      content: (
        <div className="back-emf-controls">
          <div className="bemf-control-top-row">
            <span>Rotor position</span>
            <button
              type="button"
              className={`bemf-spin-chip${isRotorAnimating ? ' is-active' : ''}`}
              onClick={() => setIsRotorAnimating((playing) => !playing)}
            >
              {isRotorAnimating ? 'Ⅱ Pause to inspect' : '▶ Spin motor'}
            </button>
          </div>
          <label className="learning-setting-field">
            <span>Electrical angle</span>
            <div>
              <input
                type="number"
                min={0}
                max={360}
                step={1}
                value={roundedAngleDeg}
                onChange={(event) => handleAngleChange(clampNumber(event.currentTarget.valueAsNumber || 0, 0, 360))}
              />
              <em>deg</em>
            </div>
            <input
              className="learning-setting-range"
              type="range"
              min={0}
              max={360}
              step={1}
              value={roundedAngleDeg}
              aria-label="Electrical angle slider"
              onChange={(event) => handleAngleChange(Number(event.currentTarget.value))}
            />
          </label>
          <div className="back-emf-field">
            <span>Inspect checkpoints (pauses rotor)</span>
            <LessonSegmented
              stretch
              label="Angle checkpoints"
              value={isRotorAnimating ? '' : String(roundedAngleDeg)}
              onChange={(angle) => handleAngleChange(Number(angle))}
              options={BEMF_ANGLE_CHECKPOINTS.map((angle) => ({
                id: String(angle),
                label: `${angle}°${labProgress.inspectedAngles.includes(angle) ? ' ✓' : ''}`,
                title: `Pause and inspect ${angle} degrees`,
              }))}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'Slow-motion view & Faraday origin',
      status: anglesInspected ? 'done' : 'pending',
      summary: `1/${slowMoFactor}× slow-mo · ${formatVolts(bemfV)} BEMF`,
      content: (
        <>
          <p className="bemf-timescale-note">
                <strong>1/{slowMoFactor}× slow-motion view:</strong> {formatRpm(rpm)} is <strong>{realRevPerSecLabel}</strong> in real life, slowed {slowMoFactor}× on screen so you can watch N/S magnets sweep past A, B, and C.
          </p>
          {anglesInspected ? (
            <section className="lesson-lab-card bemf-callout-card is-ok" aria-label="Angle inspection takeaway">
              <h3>All 4 checkpoints inspected</h3>
              <p>
                Phase voltage peaks where coil flux changes fastest (0° and 180°) and crosses 0 V where the magnet aligns straight with the tooth (90° and 270°).
              </p>
            </section>
          ) : null}
        </>
      ),
    },
    exploreInputsSection,
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'controls',
      label: 'Sweep motor speed',
      status: labProgress.reserveCrossed ? 'done' : 'active',
      summary: `${formatRpm(rpm)} · ${formatVolts(bemfV)} BEMF`,
      content: (
        <div className="back-emf-controls">
          <label className="learning-setting-field">
            <span>Motor speed</span>
            <div>
              <input
                type="number"
                min={0}
                max={6000}
                step={100}
                value={rpm}
                onChange={(event) => handleRpmChange(clampNumber(event.currentTarget.valueAsNumber || 0, 0, 6000))}
              />
              <em>rpm</em>
            </div>
            <input
              className="learning-setting-range"
              type="range"
              min={0}
              max={6000}
              step={100}
              value={rpm}
              aria-label="Motor speed slider"
              onChange={(event) => handleRpmChange(Number(event.currentTarget.value))}
            />
          </label>
          <div className="back-emf-field">
            <span>Quick speeds</span>
            <LessonSegmented
              stretch
              label="Quick RPM presets"
              value={String(rpm)}
              onChange={(value) => handleRpmChange(Number(value))}
              options={SPEED_PRESETS.map((presetRpm) => ({
                id: String(presetRpm),
                label: presetRpm % 1000 === 0 ? `${presetRpm / 1000}k` : `${(presetRpm / 1000).toFixed(1)}k`,
                title: presetRpm === 1000
                  ? 'Set speed to 1,000 rpm so the voltmeter reads Ke (V/krpm) directly'
                  : `Set speed to ${presetRpm.toLocaleString()} rpm`,
              }))}
            />
          </div>
          <p className="bemf-timescale-note is-inline">
            {rpm > 0 ? (
              <><strong>1/{slowMoFactor}× slow-mo:</strong> {formatRpm(rpm)} = <strong>{realRevPerSecLabel}</strong> in real time.</>
            ) : (
                  <><strong>0 rpm:</strong> Rotor is stopped, so zero flux change means 0.0 V BEMF.</>
            )}
          </p>
          {!labProgress.reserveCrossed && selectedPredictionOption ? (
            <p className="lesson-lab-note">
              Testing your prediction (<strong>{selectedPredictionOption.shortLabel}</strong>): raise RPM past {Math.round(baseSpeedRpm).toLocaleString()} rpm to see what limits speed.
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'result',
      label: 'Prediction verdict & ceiling',
      status: labProgress.reserveCrossed ? 'done' : 'locked',
      summary: labProgress.reserveCrossed
        ? `Ceiling ${formatRpm(inverterLimitRpm)}`
        : `Pass ${Math.round(baseSpeedRpm).toLocaleString()} rpm`,
      content: (
        <section
          className={`lesson-lab-card bemf-callout-card ${rpmPrediction === CORRECT_RPM_LIMIT_PREDICTION ? 'is-ok' : 'is-warning'}`}
          aria-label="Answer to your prediction"
        >
          <h3>
            {rpmPrediction === CORRECT_RPM_LIMIT_PREDICTION
                    ? 'Your prediction was right: Back-EMF limits top RPM'
                    : `Not ${selectedPredictionOption?.shortLabel ?? 'that'}: Back-EMF limits top RPM`}
          </h3>
          <p>
            With zero friction or load, spinning magnets still induce an opposing voltage (E<sub>bemf</sub> = Ke × RPM) until it meets the 48 V battery’s inverter ceiling ({formatVolts(inverterLineLineRmsV)}). With zero headroom left, forward current drops to 0 A.
          </p>
          {!showCircuit ? (
            <button
              type="button"
              className="bemf-circuit-cta"
              onClick={() => setCenterView('circuit')}
            >
              See why in Circuit diagram →
            </button>
          ) : null}
        </section>
      ),
    },
    exploreInputsSection,
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'controls',
      label: 'Raise DC bus or rewind turns',
      status: labProgress.recovered ? 'done' : 'active',
      summary: `${dcBusV} V · ${turnsPerCoil}t (${keVPerKrpm.toFixed(1)} V/krpm)`,
      content: (
        <div className="back-emf-controls">
          {busControl('Recovery DC bus')}
          {windingControl('Recovery winding turns')}
          <p className="bemf-timescale-note is-inline">
            <strong>1/{slowMoFactor}× slow-mo:</strong> {labComplete ? 'Recovery target' : 'Held'} at {formatRpm(rpm)} ({realRevPerSecLabel} real) · 15% reserve.
          </p>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'Recovery trade-off',
      status: labProgress.recovered ? 'done' : 'pending',
      summary: headroomV > 0 ? `+${formatVolts(headroomV)} headroom` : 'Out of headroom',
      content: (
        <section className={`lesson-lab-card bemf-callout-card ${statusClass}`} aria-label="Recovery trade-off explanation">
          <h3>
            {headroomV > 0
              ? `Headroom restored (+${formatVolts(headroomV)})`
              : `Out of voltage headroom at ${FEA_RECOVERY_RPM.toLocaleString()} RPM`}
          </h3>
          <p>
            {headroomV > 0
              ? dcBusV > FEA_BASELINE_DC_BUS_V
                ? `Raising the battery DC bus to ${formatVolts(dcBusV)} lifted the inverter ceiling V_inv to ${formatVolts(inverterLineLineRmsV)}, putting supply voltage back above Back-EMF so torque current flows up to ${formatRpm(inverterLimitRpm)}.`
                : `Rewinding to ${selectedWinding.label} (${turnsPerCoil} turns/coil) lowered FEA Ke to ${keVPerKrpm.toFixed(1)} V/krpm, flattening the Back-EMF slope so the motor stays below the 48 V bus ceiling.`
              : `At ${FEA_RECOVERY_RPM.toLocaleString()} RPM, the ${FEA_BASELINE_TURNS}-turn FEA winding generates ${formatVolts(bemfV)} Back-EMF against only ${formatVolts(reservedLineLineRmsV)} reserved voltage. Raise the DC bus or pick Low Ke (18t).`}
          </p>
          {!showCircuit ? (
            <button
              type="button"
              className="bemf-circuit-cta"
              onClick={() => setCenterView('circuit')}
            >
              Inspect higher voltage in Circuit diagram →
            </button>
          ) : null}
        </section>
      ),
    },
    exploreInputsSection,
  ];

  const exerciseControls = predictActive ? (
    <LessonAccordion
      label="Predict steps"
      resetKey={activeStepId}
      recommendedId={labProgress.reserveCrossed ? 'result' : 'predict'}
      items={predictSections}
    />
  ) : lessonStage === 'design' ? (
    <LessonAccordion
      label="Origin and angle steps"
      resetKey={activeStepId}
      recommendedId={anglesInspected ? 'result' : 'controls'}
      items={designSections}
    />
  ) : lessonStage === 'mesh' ? (
    <LessonAccordion
      label="Speed limit steps"
      resetKey={activeStepId}
      recommendedId={labProgress.reserveCrossed ? 'result' : 'controls'}
      items={meshSections}
    />
  ) : (
    <LessonAccordion
      label="Recover headroom steps"
      resetKey={activeStepId}
      recommendedId={labProgress.recovered ? 'result' : 'controls'}
      items={solveSections}
    />
  );

  return (
    <LessonLab className="back-emf-lab">
      {inspectPanel}
      <LessonLabStage className={checkOpen ? 'is-tall' : ''}>
        {labComplete ? (
          <LessonLabViewport
            label={`Knowledge check · ${BEMF_KNOWLEDGE_CHECK.length} questions`}
            className={`is-scroll${checkOpen ? '' : ' is-parked'}`}
          >
            <div ref={checkRef} tabIndex={-1} className="back-emf-check">
              <KnowledgeCheck questions={BEMF_KNOWLEDGE_CHECK} onPassedChange={setKnowledgePassed} />
            </div>
          </LessonLabViewport>
        ) : null}
        {checkOpen ? null : canvas}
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
                ? 'Lesson complete. Next, turn Ke into Kv and relate it to Kt in Lesson 10 (What Kv Really Measures).'
                : `Answer all ${BEMF_KNOWLEDGE_CHECK.length} questions to complete Lesson 9.`}
            >
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => setQuizOpen(false)}>← Recover</LessonLink>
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
          kicker={predictActive ? 'Experiment · Predict' : `Experiment · ${activeStageItem.kicker}`}
          title="Back-EMF lab"
          label="Current exercise"
          footer={(
            <LessonNextStep>
              <button type="button" className="learning-primary-button" disabled={!primaryActionEnabled} onClick={handlePrimaryAdvance}>
                {primaryActionLabel}
              </button>
              <div className="lesson-lab-next-row">
                {predictActive ? (
                  <LessonLink onClick={onBackToCatalog}>← All lessons</LessonLink>
                ) : lessonStage === 'design' ? (
                  <>
                    <LessonLink variant="back" onClick={() => setPredictActive(true)}>
                      ← Predict
                    </LessonLink>
                    <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                  </>
                ) : (
                  <>
                    <LessonLink variant="back" onClick={() => setLessonStage(lessonStage === 'solve' ? 'mesh' : 'design')}>
                      ← {lessonStage === 'solve' ? 'Speed limit' : 'Origin & angle'}
                    </LessonLink>
                    <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                  </>
                )}
              </div>
            </LessonNextStep>
          )}
        >
          {exerciseControls}
        </LessonLabPanel>
      )}
    </LessonLab>
  );
};
