import React from 'react';
import type {
  FieldForceData,
  FieldForceMagnetData,
  FieldForceMotorData,
  FieldForceWireData,
} from './lessonSolveTypes';
import { snapToGrid, useLessonInputGrid, useLessonSolveClient } from './lessonSolveClient';
import { useLearningProgress } from './useLearningProgress';
import { oneOf, useLessonSessionState } from './lessonSession';
import {
  MeshViewer,
  type MeshViewerForceVector,
  type MeshViewerPointLabel,
} from './MeshViewer';
import { FieldTools, type FieldProbeReading } from './FieldTools';
import type { FieldMesh } from './fieldProbe';
import { FieldForce3D } from './FieldForce3D';
import { MotorEffectLoop3D } from './MotorEffectLoop3D';
import { MetricBar, MetricGrid, PresetRow, ProbeReadoutCard } from './foundationsShared';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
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
  LessonQuestion,
  LessonRestartContext,
  LessonSegmented,
  LessonTerms,
  type LessonTerm,
} from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import './learning.css';
import './maxwell.css';
import './field-force.css';

interface LearningLessonFiveFieldForceProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

type LessonFourStepId = 'predict' | 'force' | 'angle' | 'motor' | 'check';
type DirPrediction = 'up' | 'down' | 'none';
type ScalePrediction = 'double' | 'quadruple' | 'same';
type AnglePrediction = 'zero' | 'max' | 'reverse';
type MotorPrediction = 'couple' | 'stronger' | 'endturns';
type CanvasView = '2d' | 'fea' | '3d';
type FieldSourceMode = 'combined' | 'magnet' | 'wire';

interface ForceRun {
  currentA: number;
  poleGapMm: number;
  meanBxT: number;
  forceXN: number;
  forceYN: number;
  forceBilN: number;
  data: FieldForceData;
}

interface AngleRun {
  angleDeg: number;
  poleGapMm: number;
  baseCurrentA: number;
  effectiveCurrentA: number;
  forceYN: number;
  forceBilN: number;
  data: FieldForceData;
}

interface MotorCalibration {
  currentA: number;
  loopAngleDeg: number;
  poleGapMm: number;
  meanBxT: number;
  sideForceN: number;
  torqueNm: number;
  torqueMaxNm: number;
  activeSideSpacingMm: number;
  data: FieldForceMotorData;
}

const LESSON_ID = 'field-force';
const LESSON_COUNT = 22;
const DEFAULT_CURRENT_A = 8;
const DEFAULT_POLE_GAP_MM = 8;
const TEACHING_DEPTH_M = 0.01;
const NOOP_GATE: readonly [[number, number], [number, number]] = [[0, 0], [0, 0]];
const STEP_ORDER: readonly LessonFourStepId[] = ['predict', 'force', 'angle', 'motor', 'check'];
const ANGLE_SWEEP_DEGREES = [0, 30, 45, 60, 90, 180, 270] as const;
const MOTOR_PRESET_DEGREES = [0, 45, 90, 180, 270] as const;

const STEP_META: Record<LessonFourStepId, { label: string; shortLabel: string; title: string; detail: string }> = {
  predict: {
    label: 'Predict I × B',
    shortLabel: 'I × B',
    title: 'Predict which way the wire pushes',
    detail: 'Magnetic field B points right (+X) and current flows out of the screen (⊙ +Z). Predict the force before FEA solves it.',
  },
  force: {
    label: 'Wire & BIL',
    shortLabel: 'Wire & BIL',
    title: 'Reverse, double & dissect the force',
    detail: 'Switch between Combined, Magnets, and Wire FEA to see magnetic pressure, then flip and double current to prove F = B·I·L.',
  },
  angle: {
    label: 'Angle θ',
    shortLabel: 'Angle θ',
    title: 'Rotate current away from the field',
    detail: 'Only the perpendicular component I⊥ = I·sin θ creates force. Watch F = B·I·L·sin θ drop to zero when wire and field align.',
  },
  motor: {
    label: 'Motor Loop',
    shortLabel: 'Motor Loop',
    title: 'Turn opposite forces into torque',
    detail: 'Close the wire into a rectangular loop: equal opposite forces cancel as push, but create a rotating torque couple τ = 2·r·F·sin δ.',
  },
  check: {
    label: 'Check',
    shortLabel: 'Check',
    title: 'Connect field, current, angle & torque',
    detail: 'Answer 5 quick questions from the live FEA plots; no memorization needed.',
  },
};

const TERMS: LessonTerm[] = [
  { term: 'Lorentz force (F = I × B)', definition: 'Current crossing a magnetic field feels a sidewise force F = B·I·L·sin θ perpendicular to both I and B.' },
  { term: 'Right-hand rule', definition: 'Point your index finger along current I and middle finger along field B; your thumb points along the magnetic force F (I × B).' },
  { term: 'Magnetic pressure (B² / 2μ₀)', definition: 'Where the wire’s circular field adds to the magnet field, |B| and pressure rise; where they oppose, pressure drops, pushing the wire toward the weaker side.' },
  { term: 'Angle θ (sin θ)', definition: 'Angle between current I and field B. Only the perpendicular part I⊥ = I·sin θ makes force; parallel current (θ = 0° or 180°) makes zero force.' },
  { term: 'Torque couple (τ)', definition: 'Two equal opposite forces separated by a lever arm d = w·sin δ produce zero net linear push but a strong twisting torque τ = F·d (in mN·m).' },
  { term: 'Loop angle δ', definition: 'Angle between the loop face normal and the field B. Torque peaks when the loop lies flat along B (δ = 90°/270°) and hits dead spots at δ = 0°/180°.' },
];

const QUIZ: KnowledgeCheckQuestion[] = [
  {
    id: 'force-direction',
    prompt: 'B points left to right (+X) and current points out of the screen (⊙ +Z). Which way is the magnetic force?',
    options: ['Down (−Y)', 'Up (+Y)', 'Into the screen (−Z)'],
    correctIndex: 1,
    explanation: 'Using the right-hand rule (+Z × +X = +Y), or magnetic pressure (CCW wire field adds to B below the wire and cancels above), the wire is pushed upward.',
  },
  {
    id: 'force-reversal',
    prompt: 'What happens when the current reverses (+8 A → −8 A) while the magnets stay fixed?',
    options: ['The force stays upward', 'The force drops to zero', 'The force reverses sign'],
    correctIndex: 2,
    explanation: 'Flipping I reverses the cross product I × B (and moves the high-pressure crowding to the opposite side), reversing the force.',
  },
  {
    id: 'force-scale',
    prompt: 'With B and conductor length L fixed, what does doubling the current (+8 A → +16 A) do to the force?',
    options: ['Quadruples the force', 'Doubles the force (linear)', 'Leaves the force unchanged'],
    correctIndex: 1,
    explanation: 'Lorentz force is linear in current: F = B·I·L·sin θ, so 2× current gives 2× force.',
  },
  {
    id: 'force-angle',
    prompt: 'What happens when the wire is rotated parallel to the magnetic field (θ = 0°)?',
    options: ['Force drops to zero', 'Force stays at maximum', 'Force doubles'],
    correctIndex: 0,
    explanation: 'Only perpendicular current I⊥ = I·sin θ interacts with B to make transverse force. At θ = 0°, sin 0° = 0 so F = 0.',
  },
  {
    id: 'motor-effect',
    prompt: 'A closed motor loop has equal opposite vertical forces on its two sides. Why can it still rotate?',
    options: ['One side carries more current', 'The end turns drag it sideways', 'The separated forces form a torque couple'],
    correctIndex: 2,
    explanation: 'Equal opposite forces cancel as linear translation, but acting at opposite lever arms around the shaft makes their torques add: τ = 2·r·F·sin δ.',
  },
];

// Module-level caches + in-flight deduplication so revisiting presets/steps is instant!
const FORCE_CACHE = new Map<string, ForceRun>();
const WIRE_ONLY_CACHE = new Map<string, FieldForceWireData>();
const MAGNET_ONLY_CACHE = new Map<string, FieldForceMagnetData>();
const MOTOR_CACHE = new Map<string, MotorCalibration>();
const INFLIGHT = new Map<string, Promise<unknown>>();

const runKey = (i: number, g: number) => `${i.toFixed(2)}:${g.toFixed(2)}`;
const motorKey = (i: number, deg: number, g: number) => `${i.toFixed(2)}:${Math.round(((deg % 360) + 360) % 360)}:${g.toFixed(2)}`;
const signed = (v: number, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;
const effectiveAngleCurrentA = (baseI: number, deg: number) => {
  const projected = baseI * Math.sin((deg * Math.PI) / 180);
  return Math.abs(projected) < 1e-6 ? 0 : Number(projected.toFixed(3));
};

const parseForceRun = (data: FieldForceData): ForceRun => {
  const m = data.metrics;
  return {
    currentA: data.current_a,
    poleGapMm: data.pole_gap_mm,
    meanBxT: m?.wire_mean_bx_t ?? 0,
    forceXN: m?.wire_force_x_n ?? 0,
    forceYN: m?.wire_force_y_n ?? 0,
    forceBilN: m?.wire_force_bil_n ?? 0,
    data,
  };
};

const parseMotorCalibration = (data: FieldForceMotorData): MotorCalibration => ({
  currentA: data.current_a,
  loopAngleDeg: Math.round(((data.loop_angle_deg % 360) + 360) % 360),
  poleGapMm: data.pole_gap_mm,
  meanBxT: data.metrics?.wire_mean_bx_t ?? 0,
  sideForceN: data.side_force_magnitude_n,
  torqueNm: data.torque_nm,
  torqueMaxNm: data.torque_max_nm,
  activeSideSpacingMm: data.loop_active_side_spacing_mm,
  data,
});

const WIRE_ONLY_FLUX_RANGE = { low: 0, high: 3e-3 } as const;

/** Step 1 & Step 2 clean 2D cross-section geometry (without FEA overlays). */
const ForceGeometry2D: React.FC<{
  currentA: number;
  poleGapMm: number;
  forceYN?: number | null;
  revealed: boolean;
  subtitle?: string;
}> = ({ currentA, poleGapMm, forceYN = null, revealed, subtitle }) => {
  const isOut = currentA >= 0;
  const isZero = Math.abs(currentA) < 0.01;
  const gapPx = Math.round(34 + Math.min(16, Math.max(2, poleGapMm)) * 6.5);
  const wireCx = 380;
  const wireCy = 216;
  const wireR = 32;
  const leftPoleRight = wireCx - wireR - gapPx;
  const rightPoleLeft = wireCx + wireR + gapPx;
  const poleW = 148;
  const poleTop = 122;
  const poleH = 188;
  const forceUp = forceYN !== null ? forceYN > 0 : isOut;
  const hasForce = revealed && !isZero && (forceYN === null || Math.abs(forceYN) > 1e-6);

  return (
    <div className="ff-geom2d-wrap">
      <svg className="ff-geom2d-svg" viewBox="0 0 760 440" role="img" aria-label="2D cross-section of a copper wire between N and S magnetic poles">
        <defs>
          <radialGradient id="ffCuGrad" cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="55%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#92400e" />
          </radialGradient>
          <marker id="ffCyanArr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
          </marker>
          <marker id="ffAmberArr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#fbbf24" />
          </marker>
          <marker id="ffEmeraldArr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#34d399" />
          </marker>
          <marker id="ffMutedArr" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 Z" fill="#64748b" />
          </marker>
        </defs>

        <rect x="34" y="24" width="692" height="392" rx="18" className="ff-geom-domain" />
        <text x="56" y="50" className="ff-geom-tag">2D CROSS-SECTION · WIRE BETWEEN N42 MAGNETIC POLES</text>

        {/* Left magnet (S left half, N pole face facing wire) */}
        <rect x={leftPoleRight - poleW} y={poleTop} width={poleW / 2} height={poleH} rx="6" className="ff-pole-s" />
        <rect x={leftPoleRight - poleW / 2} y={poleTop} width={poleW / 2} height={poleH} rx="6" className="ff-pole-n" />
        <text x={leftPoleRight - poleW * 0.75} y={wireCy + 9} textAnchor="middle" className="ff-pole-text" opacity="0.65">S</text>
        <text x={leftPoleRight - poleW * 0.25} y={wireCy + 9} textAnchor="middle" className="ff-pole-text">N</text>
        <text x={leftPoleRight - poleW / 2} y={poleTop - 10} textAnchor="middle" className="ff-pole-sub">LEFT MAGNET</text>

        {/* Right magnet (S pole face facing wire, N right half) */}
        <rect x={rightPoleLeft} y={poleTop} width={poleW / 2} height={poleH} rx="6" className="ff-pole-s" />
        <rect x={rightPoleLeft + poleW / 2} y={poleTop} width={poleW / 2} height={poleH} rx="6" className="ff-pole-n" />
        <text x={rightPoleLeft + poleW * 0.25} y={wireCy + 9} textAnchor="middle" className="ff-pole-text">S</text>
        <text x={rightPoleLeft + poleW * 0.75} y={wireCy + 9} textAnchor="middle" className="ff-pole-text" opacity="0.65">N</text>
        <text x={rightPoleLeft + poleW / 2} y={poleTop - 10} textAnchor="middle" className="ff-pole-sub">RIGHT MAGNET</text>

        {/* Uniform horizontal B field lines from N -> S (+X) */}
        {[wireCy - 56, wireCy, wireCy + 56].map((y) => (
          <line
            key={y}
            x1={leftPoleRight + 10}
            y1={y}
            x2={rightPoleLeft - 12}
            y2={y}
            className="ff-b-arrow"
            markerEnd="url(#ffCyanArr)"
          />
        ))}
        <text x={wireCx} y={poleTop - 36} textAnchor="middle" className="ff-accent-blue">B → +X (N to S)</text>

        {/* Neutral "?" up/down arrows BEFORE prediction; revealed F arrow AFTER */}
        {!revealed ? (
          <>
            <line x1={wireCx} y1={wireCy - wireR - 10} x2={wireCx} y2={wireCy - wireR - 56} stroke="#64748b" strokeWidth="2.4" strokeDasharray="5 4" markerEnd="url(#ffMutedArr)" />
            <text x={wireCx + 14} y={wireCy - wireR - 44} className="ff-dim">+Y?</text>
            <line x1={wireCx} y1={wireCy + wireR + 10} x2={wireCx} y2={wireCy + wireR + 56} stroke="#64748b" strokeWidth="2.4" strokeDasharray="5 4" markerEnd="url(#ffMutedArr)" />
            <text x={wireCx + 14} y={wireCy + wireR + 52} className="ff-dim">−Y?</text>
          </>
        ) : hasForce ? (
          <>
            <line
              x1={wireCx}
              y1={forceUp ? wireCy - wireR - 10 : wireCy + wireR + 10}
              x2={wireCx}
              y2={forceUp ? wireCy - wireR - 66 : wireCy + wireR + 66}
              stroke="#fbbf24"
              strokeWidth="4.2"
              strokeLinecap="round"
              markerEnd="url(#ffAmberArr)"
            />
            <text
              x={wireCx}
              y={forceUp ? wireCy - wireR - 78 : wireCy + wireR + 86}
              textAnchor="middle"
              className="ff-accent-amber"
            >
              {forceUp ? 'F ↑ (+Y)' : 'F ↓ (−Y)'}
              {forceYN !== null ? ` · ${(Math.abs(forceYN) * 1e3).toFixed(1)} mN` : ''}
            </text>
            {/* Subtle pressure explanation note cleanly centered inside the airgap */}
            <text x={wireCx} y={forceUp ? wireCy + 84 : wireCy - 74} textAnchor="middle" className="ff-accent-amber">
              {forceUp ? 'Fields ADD below → ↑ pressure' : 'Fields ADD above → ↓ pressure'}
            </text>
          </>
        ) : null}

        {/* Copper conductor cross-section */}
        <circle cx={wireCx} cy={wireCy} r={wireR} fill="url(#ffCuGrad)" stroke="#fde68a" strokeWidth="2.5" />
        {isZero ? (
          <text x={wireCx} y={wireCy + 5} textAnchor="middle" fill="#fffbeb" fontFamily="var(--font-mono)" fontWeight="800" fontSize="13">0 A</text>
        ) : isOut ? (
          <circle cx={wireCx} cy={wireCy} r="7.5" fill="#fffbeb" />
        ) : (
          <g stroke="#fffbeb" strokeWidth="3.2" strokeLinecap="round">
            <line x1={wireCx - 10} y1={wireCy - 10} x2={wireCx + 10} y2={wireCy + 10} />
            <line x1={wireCx + 10} y1={wireCy - 10} x2={wireCx - 10} y2={wireCy + 10} />
          </g>
        )}

        {/* Gap & Current labels (cleanly separated rows — zero overlap) */}
        <line x1={leftPoleRight + 4} y1={poleTop + poleH + 22} x2={wireCx - wireR - 4} y2={poleTop + poleH + 22} stroke="#94a3b8" strokeWidth="1.4" strokeDasharray="3 3" />
        <text x={(leftPoleRight + wireCx - wireR) / 2} y={poleTop + poleH + 38} textAnchor="middle" className="ff-dim">
          gap {poleGapMm.toFixed(1)} mm
        </text>
        <text x={wireCx} y={poleTop + poleH + 62} textAnchor="middle" className="ff-accent-amber">
          {isZero ? 'I = 0 A' : isOut ? `I = ⊙ +${currentA.toFixed(0)} A (+Z out)` : `I = ⊗ ${currentA.toFixed(0)} A (−Z in)`}
        </text>

        <text x="380" y="402" textAnchor="middle" className="ff-foot">
          {subtitle ?? 'Switch to the FEA tab to see solved field lines, pressure crowding & hover-probe |B|.'}
        </text>
      </svg>
    </div>
  );
};

/** Step 3 clean top-down (X–Z plane) 2D schematic showing θ projection I⊥ = I sin θ. */
const AngleGeometry2D: React.FC<{
  angleDeg: number;
  currentA: number;
  forceYN: number;
}> = ({ angleDeg, currentA, forceYN }) => {
  const rad = (angleDeg * Math.PI) / 180;
  const cx = 380;
  const cy = 220;
  const halfLen = 112;
  const dx = Math.cos(rad) * halfLen;
  const dz = Math.sin(rad) * halfLen; // +Z drawn downward on top-down X-Z view
  const sinT = Math.sin(rad);
  const cosT = Math.cos(rad);
  const effI = currentA * sinT;

  return (
    <div className="ff-geom2d-wrap">
      <svg className="ff-geom2d-svg" viewBox="0 0 760 440" role="img" aria-label={`Top-down view of wire at angle ${angleDeg} degrees to the magnetic field`}>
        <defs>
          <marker id="ffAngCyan" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
          </marker>
          <marker id="ffAngGreen" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#34d399" />
          </marker>
          <marker id="ffAngAmber" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#fbbf24" />
          </marker>
        </defs>

        <rect x="34" y="24" width="692" height="392" rx="18" className="ff-geom-domain" />
        <text x="56" y="50" className="ff-geom-tag">TOP-DOWN 2D VIEW (X–Z PLANE) · ANGLE θ BETWEEN I AND B</text>

        {/* N & S magnet faces on left & right */}
        <rect x="76" y="100" width="68" height="240" rx="8" className="ff-pole-n" />
        <text x="110" y="228" textAnchor="middle" className="ff-pole-text">N</text>
        <rect x="616" y="100" width="68" height="240" rx="8" className="ff-pole-s" />
        <text x="650" y="228" textAnchor="middle" className="ff-pole-text">S</text>

        {/* Horizontal B field lines (+X) */}
        {[140, 220, 300].map((y) => (
          <line key={y} x1="158" y1={y} x2="602" y2={y} className="ff-b-arrow" opacity="0.55" markerEnd="url(#ffAngCyan)" />
        ))}
        <text x="556" y="128" textAnchor="end" className="ff-accent-blue">B → +X</text>

        {/* Reference circle for wire rotation */}
        <circle cx={cx} cy={cy} r={halfLen} fill="none" stroke="rgba(148, 163, 184, 0.2)" strokeWidth="1.3" strokeDasharray="5 5" />

        {/* Projection triangle: I∥ (horizontal, zero force) and I⊥ (vertical, makes force) */}
        {Math.abs(sinT) > 0.04 && Math.abs(cosT) > 0.04 ? (
          <>
            <line x1={cx} y1={cy} x2={cx + dx} y2={cy} stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 4" />
            <line x1={cx + dx} y1={cy} x2={cx + dx} y2={cy + dz} stroke="#fbbf24" strokeWidth="2.8" markerEnd="url(#ffAngAmber)" />
            <text
              x={cx + dx * 0.72 + (dx >= 0 ? 10 : -10)}
              y={dz >= 0 ? cy - 12 : cy + 20}
              textAnchor={dx >= 0 ? 'start' : 'end'}
              className="ff-dim"
            >
              I∥ = I·cos θ (0 force)
            </text>
            <text x={cx + dx + (dx >= 0 ? 12 : -12)} y={cy + dz / 2 + 4} textAnchor={dx >= 0 ? 'start' : 'end'} className="ff-accent-amber">
              I⊥ = {signed(effI, 1)} A
            </text>
          </>
        ) : null}

        {/* Rotated copper wire bar */}
        <line
          x1={cx - dx}
          y1={cy - dz}
          x2={cx + dx}
          y2={cy + dz}
          stroke="#d97706"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <line
          x1={cx - dx * 0.72}
          y1={cy - dz * 0.72}
          x2={cx + dx * 0.72}
          y2={cy + dz * 0.72}
          stroke="#34d399"
          strokeWidth="3.2"
          markerEnd="url(#ffAngGreen)"
        />
        <circle cx={cx} cy={cy} r="5" fill="#fffbeb" />

        {/* θ badge + Force readout */}
        <rect x="56" y="346" width="648" height="44" rx="10" fill="rgba(8, 13, 24, 0.85)" stroke="rgba(148, 163, 184, 0.24)" />
        <text x="80" y="373" className="ff-accent-green">θ = {angleDeg}°</text>
        <text x="215" y="373" className="ff-accent-blue">sin θ = {sinT.toFixed(2)}</text>
        <text x="385" y="373" className="ff-accent-amber">I⊥ = {signed(effI, 1)} A</text>
        <text x="684" y="373" textAnchor="end" className="ff-accent-amber">
          F = {signed(forceYN * 1e3, 1)} mN {Math.abs(forceYN) < 1e-5 ? '(zero!)' : forceYN > 0 ? '(↑ out)' : '(↓ in)'}
        </text>
      </svg>
    </div>
  );
};

/** Step 4 clean end-on 2D schematic of the rotating motor loop & lever arm d = w sin δ. */
const MotorLoopGeometry2D: React.FC<{
  loopAngleDeg: number;
  currentA: number;
  sideForceN: number;
  torqueNm: number;
}> = ({ loopAngleDeg, currentA, sideForceN, torqueNm }) => {
  const positive = currentA >= 0;
  // At δ = 90° loop lies horizontal (max lever arm); at δ = 0° loop is vertical (zero lever arm)
  const rotRad = ((loopAngleDeg - 90) * Math.PI) / 180;
  const cx = 380;
  const cy = 216;
  const rPx = 92;

  const lx = cx - Math.cos(rotRad) * rPx;
  const ly = cy + Math.sin(rotRad) * rPx;
  const rx = cx + Math.cos(rotRad) * rPx;
  const ry = cy - Math.sin(rotRad) * rPx;

  const fLen = 46;
  const leftUp = positive;
  const leverFraction = Math.abs(Math.sin((loopAngleDeg * Math.PI) / 180));
  const deadSpot = leverFraction < 0.05;

  return (
    <div className="ff-geom2d-wrap">
      <svg className="ff-geom2d-svg" viewBox="0 0 760 440" role="img" aria-label={`End-on 2D view of rotating motor loop at ${loopAngleDeg} degrees`}>
        <defs>
          <marker id="ffLoopCyan" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
          </marker>
          <marker id="ffLoopAmber" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#fbbf24" />
          </marker>
        </defs>

        <rect x="34" y="24" width="692" height="392" rx="18" className="ff-geom-domain" />
        <text x="56" y="50" className="ff-geom-tag">END-ON 2D MOTOR LOOP · OPPOSITE FORCES + LEVER ARM = TORQUE</text>

        {/* N & S magnet faces */}
        <rect x="76" y="102" width="76" height="228" rx="8" className="ff-pole-n" />
        <text x="114" y="226" textAnchor="middle" className="ff-pole-text">N</text>
        <rect x="608" y="102" width="76" height="228" rx="8" className="ff-pole-s" />
        <text x="646" y="226" textAnchor="middle" className="ff-pole-text">S</text>

        {/* B arrows */}
        {[148, 216, 284].map((y) => (
          <line key={y} x1="164" y1={y} x2="594" y2={y} className="ff-b-arrow" opacity="0.45" markerEnd="url(#ffLoopCyan)" />
        ))}

        {/* Orbit path circle & shaft center */}
        <circle cx={cx} cy={cy} r={rPx} fill="none" stroke="rgba(148, 163, 184, 0.22)" strokeWidth="1.4" strokeDasharray="5 5" />

        {/* Loop bar connecting active sides */}
        <line x1={lx} y1={ly} x2={rx} y2={ry} stroke="#94a3b8" strokeWidth="6" strokeLinecap="round" />
        <circle cx={cx} cy={cy} r="6.5" fill="#0f172a" stroke="#e2e8f0" strokeWidth="2.4" />

        {/* Horizontal lever arm d = w·sin δ cleanly below force arrows */}
        {!deadSpot ? (
          <>
            <line x1={lx} y1={356} x2={rx} y2={356} stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 4" />
            <line x1={lx} y1={ly} x2={lx} y2={360} stroke="rgba(56, 189, 248, 0.3)" strokeWidth="1.2" strokeDasharray="3 3" />
            <line x1={rx} y1={ry} x2={rx} y2={360} stroke="rgba(56, 189, 248, 0.3)" strokeWidth="1.2" strokeDasharray="3 3" />
            <text x={cx} y="376" textAnchor="middle" className="ff-accent-blue">
              Lever arm d = w·sin δ = {(leverFraction * 100).toFixed(0)}% of max
            </text>
          </>
        ) : (
          <text x={cx} y="376" textAnchor="middle" className="ff-accent-red">
            Dead spot (δ = {loopAngleDeg}°): lever arm d = 0 → forces pull directly apart, τ = 0
          </text>
        )}

        {/* Opposite vertical force arrows on the two active sides */}
        <line
          x1={lx}
          y1={leftUp ? ly - 22 : ly + 22}
          x2={lx}
          y2={leftUp ? ly - 22 - fLen : ly + 22 + fLen}
          stroke="#fbbf24"
          strokeWidth="3.6"
          markerEnd="url(#ffLoopAmber)"
        />
        <line
          x1={rx}
          y1={leftUp ? ry + 22 : ry - 22}
          x2={rx}
          y2={leftUp ? ry + 22 + fLen : ry - 22 - fLen}
          stroke="#fbbf24"
          strokeWidth="3.6"
          markerEnd="url(#ffLoopAmber)"
        />

        {/* Left active conductor */}
        <circle cx={lx} cy={ly} r="18" fill="#b45309" stroke="#fde68a" strokeWidth="2.4" />
        {positive ? (
          <circle cx={lx} cy={ly} r="4.8" fill="#fffbeb" />
        ) : (
          <g stroke="#fffbeb" strokeWidth="2.4" strokeLinecap="round">
            <line x1={lx - 6} y1={ly - 6} x2={lx + 6} y2={ly + 6} />
            <line x1={lx + 6} y1={ly - 6} x2={lx - 6} y2={ly + 6} />
          </g>
        )}

        {/* Right active conductor */}
        <circle cx={rx} cy={ry} r="18" fill="#b45309" stroke="#fde68a" strokeWidth="2.4" />
        {!positive ? (
          <circle cx={rx} cy={ry} r="4.8" fill="#fffbeb" />
        ) : (
          <g stroke="#fffbeb" strokeWidth="2.4" strokeLinecap="round">
            <line x1={rx - 6} y1={ry - 6} x2={rx + 6} y2={ry + 6} />
            <line x1={rx + 6} y1={ry - 6} x2={rx - 6} y2={ry + 6} />
          </g>
        )}

        {/* Bottom summary strip */}
        <text x="380" y="404" textAnchor="middle" className="ff-foot">
          Side force F = ±{(sideForceN * 1e3).toFixed(1)} mN (net push = 0) · Torque τ = {signed(torqueNm * 1e3, 2)} mN·m
        </text>
      </svg>
    </div>
  );
};

/** Step 2 Right-Panel Plot: Signed FEA Force Fy vs Current I compared to F = B·I·L. */
const ForceVsCurrentPlot: React.FC<{
  runs: ForceRun[];
  activeCurrentA: number | null;
  meanBxT: number;
  onSelect: (currentA: number) => void;
}> = ({ runs, activeCurrentA, meanBxT, onSelect }) => {
  const sorted = [...runs].sort((a, b) => a.currentA - b.currentA);
  const width = 340;
  const height = 204;
  const margin = { top: 18, right: 16, bottom: 38, left: 48 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const bilMaxMn = Math.max(20, Math.abs(meanBxT * 16 * TEACHING_DEPTH_M * 1e3));
  const dataMaxMn = Math.max(...sorted.map((r) => Math.abs(r.forceYN * 1e3)), bilMaxMn);
  const yMax = Math.ceil((dataMaxMn * 1.15) / 10) * 10;
  const yMin = -yMax;
  const xMin = -16;
  const xMax = 16;
  const xFor = (i: number) => margin.left + ((i - xMin) / (xMax - xMin)) * plotW;
  const yFor = (mn: number) => margin.top + plotH - ((mn - yMin) / (yMax - yMin)) * plotH;

  const modelPts = `${xFor(-16).toFixed(1)},${yFor(-meanBxT * 16 * TEACHING_DEPTH_M * 1e3).toFixed(1)} ${xFor(16).toFixed(1)},${yFor(meanBxT * 16 * TEACHING_DEPTH_M * 1e3).toFixed(1)}`;
  const femPts = sorted.map((r) => `${xFor(r.currentA).toFixed(1)},${yFor(r.forceYN * 1e3).toFixed(1)}`).join(' ');
  const activeRun = sorted.find((r) => activeCurrentA !== null && Math.abs(r.currentA - activeCurrentA) < 0.05) ?? null;

  return (
    <div className="ff-plot-wrap">
      <div className="ff-plot-legend">
        <span className="is-fem">2D FEA (J × B)</span>
        <span className="is-model">F = B·I·L</span>
      </div>
      <svg className="ff-plot" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Signed conductor force versus current">
        <g className="ff-plot-grid">
          {[-yMax, -yMax / 2, 0, yMax / 2, yMax].map((t) => (
            <line key={`y-${t}`} x1={margin.left} y1={yFor(t)} x2={width - margin.right} y2={yFor(t)} />
          ))}
          {[-16, -8, 0, 8, 16].map((t) => (
            <line key={`x-${t}`} x1={xFor(t)} y1={margin.top} x2={xFor(t)} y2={height - margin.bottom} />
          ))}
        </g>
        <g className="ff-plot-axes">
          <line x1={xFor(0)} y1={margin.top} x2={xFor(0)} y2={height - margin.bottom} />
          <line x1={margin.left} y1={yFor(0)} x2={width - margin.right} y2={yFor(0)} />
        </g>
        <g className="ff-plot-ticks">
          {[-yMax, 0, yMax].map((t) => (
            <text key={`yt-${t}`} x={margin.left - 8} y={yFor(t) + 3.5} textAnchor="end">{t.toFixed(0)}</text>
          ))}
          {[-16, -8, 0, 8, 16].map((t) => (
            <text key={`xt-${t}`} x={xFor(t)} y={height - margin.bottom + 15} textAnchor="middle">{t}</text>
          ))}
        </g>
        <text className="ff-plot-axis-title" x={12} y={margin.top + plotH / 2} transform={`rotate(-90 12 ${margin.top + plotH / 2})`} textAnchor="middle">
          Force Fᵧ (mN)
        </text>
        <text className="ff-plot-axis-title" x={margin.left + plotW / 2} y={height - 6} textAnchor="middle">
          Current I (A)
        </text>
        <polyline className="ff-plot-line is-model" points={modelPts} />
        {sorted.length > 1 ? <polyline className="ff-plot-line is-fem" points={femPts} /> : null}
        <g className="ff-plot-points">
          {sorted.map((r) => {
            const active = activeCurrentA !== null && Math.abs(r.currentA - activeCurrentA) < 0.05;
            const x = xFor(r.currentA);
            const y = yFor(r.forceYN * 1e3);
            return (
              <g
                key={r.currentA}
                className={active ? 'is-active' : ''}
                role="button"
                tabIndex={0}
                aria-label={`${r.currentA} A, ${(r.forceYN * 1e3).toFixed(1)} mN`}
                onClick={() => onSelect(r.currentA)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(r.currentA); } }}
              >
                <circle className="ff-plot-hit" cx={x} cy={y} r="14" />
                <circle className="ff-plot-dot" cx={x} cy={y} r={active ? 6.2 : 4.5} />
              </g>
            );
          })}
        </g>
      </svg>
      {activeRun ? (
        <div className="ff-plot-note">
          <span>I = {signed(activeRun.currentA, 0)} A</span>
          <span className="is-amber">FEA {signed(activeRun.forceYN * 1e3, 1)} mN</span>
          <span className="is-blue">BIL {signed(activeRun.forceBilN * 1e3, 1)} mN</span>
        </div>
      ) : null}
    </div>
  );
};

/** Step 3 Right-Panel Plot: Force vs Angle θ (BIL sin θ curve + FEA checkpoints). */
const ForceVsAnglePlot: React.FC<{
  runs: AngleRun[];
  activeAngleDeg: number;
  peakForceMn: number;
  onSelect: (angleDeg: number) => void;
}> = ({ runs, activeAngleDeg, peakForceMn, onSelect }) => {
  const width = 340;
  const height = 204;
  const margin = { top: 18, right: 16, bottom: 38, left: 48 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const yMax = Math.max(20, Math.ceil((Math.abs(peakForceMn) * 1.18) / 10) * 10);
  const xFor = (deg: number) => margin.left + (deg / 360) * plotW;
  const yFor = (mn: number) => margin.top + plotH - ((mn + yMax) / (2 * yMax)) * plotH;

  const sinePts = Array.from({ length: 73 }, (_, i) => {
    const deg = i * 5;
    const mn = peakForceMn * Math.sin((deg * Math.PI) / 180);
    return `${xFor(deg).toFixed(1)},${yFor(mn).toFixed(1)}`;
  }).join(' ');
  const activeY = peakForceMn * Math.sin((activeAngleDeg * Math.PI) / 180);

  return (
    <div className="ff-plot-wrap">
      <div className="ff-plot-legend">
        <span className="is-model">F = B·I·L·sin θ</span>
        <span className="is-fem">FEA checkpoints</span>
      </div>
      <svg className="ff-plot" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Wire force versus angle theta">
        <g className="ff-plot-grid">
          {[-yMax, 0, yMax].map((t) => (
            <line key={`y-${t}`} x1={margin.left} y1={yFor(t)} x2={width - margin.right} y2={yFor(t)} />
          ))}
          {[0, 90, 180, 270, 360].map((t) => (
            <line key={`x-${t}`} x1={xFor(t)} y1={margin.top} x2={xFor(t)} y2={height - margin.bottom} />
          ))}
        </g>
        <g className="ff-plot-axes">
          <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height - margin.bottom} />
          <line x1={margin.left} y1={yFor(0)} x2={width - margin.right} y2={yFor(0)} />
        </g>
        <g className="ff-plot-ticks">
          {[-yMax, 0, yMax].map((t) => (
            <text key={`yt-${t}`} x={margin.left - 8} y={yFor(t) + 3.5} textAnchor="end">{t.toFixed(0)}</text>
          ))}
          {[0, 90, 180, 270, 360].map((t) => (
            <text key={`xt-${t}`} x={xFor(t)} y={height - margin.bottom + 15} textAnchor="middle">{t}°</text>
          ))}
        </g>
        <text className="ff-plot-axis-title" x={12} y={margin.top + plotH / 2} transform={`rotate(-90 12 ${margin.top + plotH / 2})`} textAnchor="middle">
          Force Fᵧ (mN)
        </text>
        <text className="ff-plot-axis-title" x={margin.left + plotW / 2} y={height - 6} textAnchor="middle">
          Angle θ between I and B
        </text>
        <polyline className="ff-plot-line is-model" points={sinePts} />
        {/* Current cursor vertical marker */}
        <line x1={xFor(activeAngleDeg)} y1={margin.top} x2={xFor(activeAngleDeg)} y2={height - margin.bottom} stroke="rgba(251, 191, 36, 0.35)" strokeWidth="1.2" strokeDasharray="3 3" />
        <circle cx={xFor(activeAngleDeg)} cy={yFor(activeY)} r="6" fill="none" stroke="#38bdf8" strokeWidth="2" />
        <g className="ff-plot-points">
          {runs.map((r) => {
            const active = Math.abs(r.angleDeg - activeAngleDeg) < 0.5;
            const x = xFor(r.angleDeg);
            const y = yFor(r.forceYN * 1e3);
            return (
              <g
                key={r.angleDeg}
                className={active ? 'is-active' : ''}
                role="button"
                tabIndex={0}
                aria-label={`θ = ${r.angleDeg}°, ${(r.forceYN * 1e3).toFixed(1)} mN`}
                onClick={() => onSelect(r.angleDeg)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(r.angleDeg); } }}
              >
                <circle className="ff-plot-hit" cx={x} cy={y} r="13" />
                <circle className="ff-plot-dot" cx={x} cy={y} r={active ? 6.2 : 4.5} />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};

/** Step 4 Right-Panel Plot: Torque τ vs Loop Angle δ with real 2-conductor FEA checkpoints. */
const TorqueVsAnglePlot: React.FC<{
  activeAngleDeg: number;
  activeTorqueMnm: number;
  torqueMaxMnm: number;
  currentSign: number;
  feaPoints: ReadonlyArray<{ angleDeg: number; torqueMnm: number }>;
  onSelect: (angleDeg: number) => void;
}> = ({ activeAngleDeg, activeTorqueMnm, torqueMaxMnm, currentSign, feaPoints, onSelect }) => {
  const width = 340;
  const height = 204;
  const margin = { top: 18, right: 16, bottom: 38, left: 48 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const maxVal = Math.max(Math.abs(torqueMaxMnm), ...feaPoints.map((p) => Math.abs(p.torqueMnm)), 0.12);
  const yMax = Math.max(0.2, Math.ceil((maxVal * 1.25) * 10) / 10);
  const xFor = (deg: number) => margin.left + (deg / 360) * plotW;
  const yFor = (val: number) => margin.top + plotH - ((val + yMax) / (2 * yMax)) * plotH;

  // True right-hand-rule Z-torque: +I on left & -I on right gives CW (-Z) torque for 0° < δ < 180°
  const torqueAt = (deg: number) => -currentSign * torqueMaxMnm * Math.sin((deg * Math.PI) / 180);
  const pts = Array.from({ length: 73 }, (_, i) => {
    const deg = i * 5;
    return `${xFor(deg).toFixed(1)},${yFor(torqueAt(deg)).toFixed(1)}`;
  }).join(' ');

  return (
    <div className="ff-plot-wrap">
      <div className="ff-plot-legend">
        <span className="is-emerald">−2·r·F·sin δ model</span>
        <span className="is-fem">2-wire FEA τ</span>
      </div>
      <svg className="ff-plot" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Loop torque versus rotation angle delta">
        <g className="ff-plot-grid">
          {[-yMax, 0, yMax].map((t) => (
            <line key={`y-${t}`} x1={margin.left} y1={yFor(t)} x2={width - margin.right} y2={yFor(t)} />
          ))}
          {[0, 90, 180, 270, 360].map((t) => (
            <line key={`x-${t}`} x1={xFor(t)} y1={margin.top} x2={xFor(t)} y2={height - margin.bottom} />
          ))}
        </g>
        <g className="ff-plot-axes">
          <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height - margin.bottom} />
          <line x1={margin.left} y1={yFor(0)} x2={width - margin.right} y2={yFor(0)} />
        </g>
        <g className="ff-plot-ticks">
          {[-yMax, 0, yMax].map((t) => (
            <text key={`yt-${t}`} x={margin.left - 8} y={yFor(t) + 3.5} textAnchor="end">{t.toFixed(1)}</text>
          ))}
          {[0, 90, 180, 270, 360].map((t) => (
            <text key={`xt-${t}`} x={xFor(t)} y={height - margin.bottom + 15} textAnchor="middle">{t}°</text>
          ))}
        </g>
        <text className="ff-plot-axis-title" x={12} y={margin.top + plotH / 2} transform={`rotate(-90 12 ${margin.top + plotH / 2})`} textAnchor="middle">
          Torque τ (mN·m)
        </text>
        <text className="ff-plot-axis-title" x={margin.left + plotW / 2} y={height - 6} textAnchor="middle">
          Loop angle δ
        </text>
        <polyline className="ff-plot-line is-emerald" points={pts} />
        <g className="ff-plot-points">
          {feaPoints.map((pt) => {
            const active = Math.abs(pt.angleDeg - activeAngleDeg) < 2;
            return (
              <g
                key={pt.angleDeg}
                className={active ? 'is-active' : ''}
                role="button"
                tabIndex={0}
                aria-label={`FEA δ = ${pt.angleDeg}°, ${pt.torqueMnm.toFixed(2)} mN·m`}
                onClick={() => onSelect(pt.angleDeg)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(pt.angleDeg); } }}
              >
                <circle className="ff-plot-hit" cx={xFor(pt.angleDeg)} cy={yFor(pt.torqueMnm)} r="12" />
                <circle className="ff-plot-dot" cx={xFor(pt.angleDeg)} cy={yFor(pt.torqueMnm)} r={active ? 6 : 4.2} />
              </g>
            );
          })}
        </g>
        <circle cx={xFor(activeAngleDeg)} cy={yFor(activeTorqueMnm)} r="6.2" fill="#fef3c7" stroke="#f59e0b" strokeWidth="2.4" />
      </svg>
    </div>
  );
};

export const LearningLessonFiveFieldForce: React.FC<LearningLessonFiveFieldForceProps> = ({
  onBackToCatalog,
  onBackHome,
  stage,
  onStageChange,
  onHeaderProgressChange,
}) => {
  const [stepId, setStepId] = useLessonSessionState<LessonFourStepId>(
    LESSON_ID,
    'step',
    'predict',
    oneOf<LessonFourStepId>(STEP_ORDER),
  );
  const [dirPrediction, setDirPrediction] = useLessonSessionState<DirPrediction | null>(
    LESSON_ID, 'dirPrediction', null, oneOf<DirPrediction>(['up', 'down', 'none']),
  );
  const [scalePrediction, setScalePrediction] = useLessonSessionState<ScalePrediction | null>(
    LESSON_ID, 'scalePrediction', null, oneOf<ScalePrediction>(['double', 'quadruple', 'same']),
  );
  const [anglePrediction, setAnglePrediction] = useLessonSessionState<AnglePrediction | null>(
    LESSON_ID, 'anglePrediction', null, oneOf<AnglePrediction>(['zero', 'max', 'reverse']),
  );
  const [motorPrediction, setMotorPrediction] = useLessonSessionState<MotorPrediction | null>(
    LESSON_ID, 'motorPrediction', null, oneOf<MotorPrediction>(['couple', 'stronger', 'endturns']),
  );

  // Step 1 preview toggle
  const [predictView, setPredictView] = React.useState<'2d' | '3d'>('2d');
  const [previewCurrentA, setPreviewCurrentA] = React.useState<number>(DEFAULT_CURRENT_A);

  // Shared lab view state: clean 2D | solved FEA | persistent 3D
  const [canvasView, setCanvasView] = React.useState<CanvasView>('fea');
  const [fieldSource, setFieldSource] = React.useState<FieldSourceMode>('combined');
  const [showFieldLines, setShowFieldLines] = React.useState(true);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showPressure, setShowPressure] = React.useState(false);
  const [showMesh, setShowMesh] = React.useState(false);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [probeReading, setProbeReading] = React.useState<FieldProbeReading | null>(null);

  // Experiment controls
  const webGrid = useLessonInputGrid().fieldForce;
  const snapGap = React.useCallback(
    (g: number) => (webGrid ? snapToGrid(g, webGrid.poleGapMm) : Math.round(g * 2) / 2),
    [webGrid],
  );
  const [currentA, setCurrentA] = React.useState<number>(DEFAULT_CURRENT_A);
  const [poleGapMm, setPoleGapMm] = React.useState<number>(() => snapGap(DEFAULT_POLE_GAP_MM));
  const [angleDeg, setAngleDeg] = React.useState<number>(90);
  const [loopAngleDeg, setLoopAngleDeg] = React.useState<number>(90);
  const [motorCurrentA, setMotorCurrentA] = React.useState<number>(DEFAULT_CURRENT_A);
  const [loopSpinning, setLoopSpinning] = React.useState(false);
  const [visitedAngles, setVisitedAngles] = React.useState<number[]>([90]);
  const [visitedLoopAngles, setVisitedLoopAngles] = React.useState<number[]>([90]);

  // Solved FEA collections (hydrated from module cache!)
  const [forceRuns, setForceRuns] = React.useState<ForceRun[]>(() => [...FORCE_CACHE.values()]);
  const [wireOnlyMap, setWireOnlyMap] = React.useState<Record<string, FieldForceWireData>>(() => Object.fromEntries(WIRE_ONLY_CACHE));
  const [magnetOnlyMap, setMagnetOnlyMap] = React.useState<Record<string, FieldForceMagnetData>>(() => Object.fromEntries(MAGNET_ONLY_CACHE));
  const [angleRuns, setAngleRuns] = React.useState<AngleRun[]>([]);
  const [motorMap, setMotorMap] = React.useState<Record<string, MotorCalibration>>(() => Object.fromEntries(MOTOR_CACHE));

  const [busy, setBusy] = React.useState(false);
  const [sweepingAngles, setSweepingAngles] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [quizPassed, setQuizPassed] = React.useState(false);

  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const solveClient = useLessonSolveClient();
  const lessonComplete = isLessonComplete(LESSON_ID);

  React.useEffect(() => {
    if (stage === 'mesh') onStageChange?.('solve');
  }, [stage, onStageChange]);

  React.useEffect(() => {
    if (quizPassed) setLessonComplete(LESSON_ID, true);
  }, [quizPassed, setLessonComplete]);

  // Reset probe & pick optimal default view per step
  React.useEffect(() => {
    setProbeReading(null);
    setError(null);
    setLoopSpinning(false);
    if (stepId === 'force') {
      setCanvasView('fea');
      setFieldSource('combined');
    } else if (stepId === 'angle') {
      setCanvasView('3d');
    } else if (stepId === 'motor') {
      setCanvasView('3d');
    }
  }, [stepId]);

  // Smooth 60 FPS motor loop spin animation
  React.useEffect(() => {
    if (!loopSpinning || stepId !== 'motor') return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setLoopAngleDeg((prev) => (prev + dt * 52) % 360);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [loopSpinning, stepId]);

  // Track visited angles for checklist progression
  React.useEffect(() => {
    const rounded = Math.round(angleDeg);
    setVisitedAngles((prev) => (prev.includes(rounded) ? prev : [...prev, rounded]));
  }, [angleDeg]);

  React.useEffect(() => {
    const rounded = Math.round(loopAngleDeg);
    setVisitedLoopAngles((prev) => (prev.includes(rounded) ? prev : [...prev, rounded]));
  }, [loopAngleDeg]);

  // ── Cached & deduplicated FEA fetchers ──
  const fetchForce = React.useCallback(async (curr: number, gap: number, quiet = false): Promise<ForceRun | null> => {
    const k = runKey(curr, gap);
    const cached = FORCE_CACHE.get(k);
    if (cached) {
      setForceRuns((prev) => (prev.some((r) => runKey(r.currentA, r.poleGapMm) === k) ? prev : [cached, ...prev]));
      return cached;
    }
    const inflightKey = `force:${k}`;
    let p = INFLIGHT.get(inflightKey) as Promise<ForceRun> | undefined;
    if (!p) {
      p = solveClient.fetchFieldForceSolve(curr, gap).then((data) => {
        const parsed = parseForceRun(data);
        FORCE_CACHE.set(k, parsed);
        return parsed;
      });
      INFLIGHT.set(inflightKey, p);
    }
    if (!quiet) { setBusy(true); setError(null); }
    try {
      const run = await p;
      setForceRuns((prev) => (prev.some((r) => runKey(r.currentA, r.poleGapMm) === k) ? prev : [run, ...prev]));
      return run;
    } catch (e) {
      if (!quiet) setError(e instanceof Error ? e.message : 'Field-force solve failed.');
      return null;
    } finally {
      INFLIGHT.delete(inflightKey);
      if (!quiet) setBusy(false);
    }
  }, [solveClient]);

  const fetchWireOnly = React.useCallback(async (curr: number, gap: number, quiet = false): Promise<FieldForceWireData | null> => {
    const k = runKey(curr, gap);
    const cached = WIRE_ONLY_CACHE.get(k);
    if (cached) return cached;
    const inflightKey = `wire:${k}`;
    let p = INFLIGHT.get(inflightKey) as Promise<FieldForceWireData> | undefined;
    if (!p) {
      p = solveClient.fetchFieldForceWireSolve(curr, gap).then((data) => {
        WIRE_ONLY_CACHE.set(k, data);
        return data;
      });
      INFLIGHT.set(inflightKey, p);
    }
    try {
      const data = await p;
      setWireOnlyMap((prev) => ({ ...prev, [k]: data }));
      return data;
    } catch (e) {
      if (!quiet) setError(e instanceof Error ? e.message : 'Wire-only solve failed.');
      return null;
    } finally {
      INFLIGHT.delete(inflightKey);
    }
  }, [solveClient]);

  const fetchMagnetOnly = React.useCallback(async (gap: number, quiet = false): Promise<FieldForceMagnetData | null> => {
    const k = gap.toFixed(2);
    const cached = MAGNET_ONLY_CACHE.get(k);
    if (cached) return cached;
    const inflightKey = `mag:${k}`;
    let p = INFLIGHT.get(inflightKey) as Promise<FieldForceMagnetData> | undefined;
    if (!p) {
      p = solveClient.fetchFieldForceMagnetSolve(gap).then((data) => {
        MAGNET_ONLY_CACHE.set(k, data);
        return data;
      });
      INFLIGHT.set(inflightKey, p);
    }
    try {
      const data = await p;
      setMagnetOnlyMap((prev) => ({ ...prev, [k]: data }));
      return data;
    } catch (e) {
      if (!quiet) setError(e instanceof Error ? e.message : 'Magnet-only solve failed.');
      return null;
    } finally {
      INFLIGHT.delete(inflightKey);
    }
  }, [solveClient]);

  const fetchAnglePoint = React.useCallback(async (deg: number, baseI: number, gap: number, quiet = false): Promise<AngleRun | null> => {
    const effI = effectiveAngleCurrentA(baseI, deg);
    const run = await fetchForce(effI, gap, quiet);
    if (!run) return null;
    const entry: AngleRun = {
      angleDeg: deg,
      poleGapMm: gap,
      baseCurrentA: baseI,
      effectiveCurrentA: effI,
      forceYN: run.forceYN,
      forceBilN: run.forceBilN,
      data: run.data,
    };
    setAngleRuns((prev) => {
      const exists = prev.some((a) => Math.abs(a.angleDeg - deg) < 0.5 && Math.abs(a.poleGapMm - gap) < 0.05);
      return exists ? prev : [...prev, entry].sort((a, b) => a.angleDeg - b.angleDeg);
    });
    return entry;
  }, [fetchForce]);

  const fetchMotorCal = React.useCallback(async (curr: number, deg: number, gap: number, quiet = false): Promise<MotorCalibration | null> => {
    const roundedDeg = Math.round(((deg % 360) + 360) % 360);
    const k = motorKey(curr, roundedDeg, gap);
    const cached = MOTOR_CACHE.get(k);
    if (cached) return cached;
    const inflightKey = `motor:${k}`;
    let p = INFLIGHT.get(inflightKey) as Promise<MotorCalibration> | undefined;
    if (!p) {
      p = solveClient.fetchFieldForceMotorSolve(curr, roundedDeg, gap).then((data) => {
        const cal = parseMotorCalibration(data);
        MOTOR_CACHE.set(k, cal);
        return cal;
      });
      INFLIGHT.set(inflightKey, p);
    }
    if (!quiet) { setBusy(true); setError(null); }
    try {
      const cal = await p;
      setMotorMap((prev) => ({ ...prev, [k]: cal }));
      return cal;
    } catch (e) {
      if (!quiet) setError(e instanceof Error ? e.message : 'Motor-loop FEA solve failed.');
      return null;
    } finally {
      INFLIGHT.delete(inflightKey);
      if (!quiet) setBusy(false);
    }
  }, [solveClient]);

  // Auto-solve active step parameters (debounced on motor angle scrub; paused during smooth 60 FPS spin on 2D/3D)
  React.useEffect(() => {
    if (stepId === 'force') {
      void fetchForce(currentA, poleGapMm);
      if (fieldSource === 'wire') void fetchWireOnly(currentA, poleGapMm);
      if (fieldSource === 'magnet') void fetchMagnetOnly(poleGapMm);
    } else if (stepId === 'angle') {
      void fetchAnglePoint(angleDeg, DEFAULT_CURRENT_A, poleGapMm);
    } else if (stepId === 'motor') {
      const motorAngleStep = webGrid?.motorLoopAngleStepDeg ?? 5;
      const rawDeg = Math.round(((loopAngleDeg % 360) + 360) % 360);
      const snappedDeg = (Math.round(rawDeg / motorAngleStep) * motorAngleStep) % 360;
      if (snappedDeg !== 90) void fetchMotorCal(motorCurrentA, 90, poleGapMm, true);
      if (loopSpinning && canvasView !== 'fea') return undefined;
      const isPreset = (MOTOR_PRESET_DEGREES as readonly number[]).includes(snappedDeg);
      const delayMs = isPreset ? 0 : 140;
      const timer = window.setTimeout(() => {
        void fetchMotorCal(motorCurrentA, snappedDeg, poleGapMm, canvasView !== 'fea');
      }, delayMs);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [stepId, currentA, poleGapMm, fieldSource, angleDeg, motorCurrentA, loopAngleDeg, loopSpinning, canvasView, webGrid, fetchForce, fetchWireOnly, fetchMagnetOnly, fetchAnglePoint, fetchMotorCal]);

  // Silent background prefetch on desktop so switching steps/presets feels instantaneous;
  // skipped on web where precomputed R2 responses are already instant.
  React.useEffect(() => {
    if (solveClient.inputGrid) return undefined;
    const timer = window.setTimeout(() => {
      if (stepId === 'predict') {
        void fetchForce(8, poleGapMm, true);
        void fetchForce(-8, poleGapMm, true);
      } else if (stepId === 'force') {
        void fetchForce(16, poleGapMm, true);
        void fetchMagnetOnly(poleGapMm, true);
        void fetchWireOnly(currentA, poleGapMm, true);
      } else if (stepId === 'angle') {
        void fetchAnglePoint(0, DEFAULT_CURRENT_A, poleGapMm, true);
        void fetchAnglePoint(45, DEFAULT_CURRENT_A, poleGapMm, true);
        void fetchMotorCal(DEFAULT_CURRENT_A, 90, poleGapMm, true);
      } else if (stepId === 'motor') {
        for (const deg of MOTOR_PRESET_DEGREES) {
          void fetchMotorCal(motorCurrentA, deg, poleGapMm, true);
        }
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [stepId, poleGapMm, currentA, motorCurrentA, solveClient, fetchForce, fetchMagnetOnly, fetchWireOnly, fetchAnglePoint, fetchMotorCal]);

  const handleSweepAngles = async () => {
    setSweepingAngles(true);
    try {
      for (const deg of ANGLE_SWEEP_DEGREES) {
        await fetchAnglePoint(deg, DEFAULT_CURRENT_A, poleGapMm, true);
      }
    } finally {
      setSweepingAngles(false);
    }
  };

  // ── Derived active solves & step completion ──
  const gapRuns = forceRuns.filter((r) => Math.abs(r.poleGapMm - poleGapMm) < 0.05);
  const activeForceRun = gapRuns.find((r) => Math.abs(r.currentA - currentA) < 0.05) ?? gapRuns[0] ?? null;
  const baseline8Run = gapRuns.find((r) => Math.abs(r.currentA - DEFAULT_CURRENT_A) < 0.05) ?? activeForceRun;
  const activeWireOnly = wireOnlyMap[runKey(currentA, poleGapMm)] ?? null;
  const activeMagnetOnly = magnetOnlyMap[poleGapMm.toFixed(2)] ?? null;

  const gapAngleRuns = angleRuns.filter((r) => Math.abs(r.poleGapMm - poleGapMm) < 0.05);
  const activeAngleRun = gapAngleRuns.find((r) => Math.abs(r.angleDeg - angleDeg) < 0.5) ?? null;
  const peakAngleForceMn = baseline8Run ? Math.abs(baseline8Run.forceYN * 1e3) : 26;
  const liveAngleForceN = activeAngleRun
    ? activeAngleRun.forceYN
    : ((baseline8Run?.forceYN ?? 0.026) * Math.sin((angleDeg * Math.PI) / 180));

  const roundedLoopDeg = Math.round(((loopAngleDeg % 360) + 360) % 360);
  const matchingMotorFrames = Object.values(motorMap)
    .filter((m) => Math.abs(m.currentA - motorCurrentA) < 0.05 && Math.abs(m.poleGapMm - poleGapMm) < 0.05)
    .sort((a, b) => a.loopAngleDeg - b.loopAngleDeg);
  const exactMotorFrame = motorMap[motorKey(motorCurrentA, roundedLoopDeg, poleGapMm)] ?? null;
  const peakMotorCal = motorMap[motorKey(motorCurrentA, 90, poleGapMm)]
    ?? motorMap[motorKey(DEFAULT_CURRENT_A, 90, poleGapMm)]
    ?? matchingMotorFrames[0]
    ?? null;
  const activeMotorCal = exactMotorFrame
    ?? matchingMotorFrames.reduce<MotorCalibration | null>((best, item) => {
      if (!best) return item;
      const dItem = Math.min(Math.abs(item.loopAngleDeg - roundedLoopDeg), 360 - Math.abs(item.loopAngleDeg - roundedLoopDeg));
      const dBest = Math.min(Math.abs(best.loopAngleDeg - roundedLoopDeg), 360 - Math.abs(best.loopAngleDeg - roundedLoopDeg));
      return dItem < dBest ? item : best;
    }, null)
    ?? peakMotorCal;
  const motorSign = motorCurrentA >= 0 ? 1 : -1;
  const liveSideForceN = exactMotorFrame?.sideForceN ?? peakMotorCal?.sideForceN ?? Math.abs(baseline8Run?.forceYN ?? 0.01);
  const liveTorqueMaxNm = peakMotorCal ? Math.abs(peakMotorCal.torqueNm || peakMotorCal.torqueMaxNm) : (liveSideForceN * 0.015);
  // True right-hand-rule Z-torque: exact FEA torque when solved at this angle, smooth -2rF sin(δ) while spinning
  const liveTorqueNm = exactMotorFrame
    ? exactMotorFrame.torqueNm
    : (-motorSign * liveTorqueMaxNm * Math.sin((loopAngleDeg * Math.PI) / 180));

  // Completion flags
  const forceFlipped = gapRuns.some((r) => r.currentA > 1) && gapRuns.some((r) => r.currentA < -1);
  const forceMags = [...new Set(gapRuns.filter((r) => Math.abs(r.currentA) >= 4).map((r) => Math.abs(r.currentA)))].sort((a, b) => a - b);
  const forceDoubled = forceMags.length >= 2 && forceMags[forceMags.length - 1] >= forceMags[0] * 1.9;
  const angleExplored = visitedAngles.some((a) => a === 0 || a === 180) || visitedAngles.length >= 3 || angleRuns.length >= 4;
  const motorExplored = visitedLoopAngles.some((a) => a <= 15 || Math.abs(a - 180) <= 15) || visitedLoopAngles.length >= 4;

  const stepDone: Record<LessonFourStepId, boolean> = {
    predict: lessonComplete || dirPrediction !== null,
    force: lessonComplete || (forceFlipped && forceDoubled),
    angle: lessonComplete || (anglePrediction !== null && angleExplored),
    motor: lessonComplete || (motorPrediction !== null && motorExplored),
    check: lessonComplete || quizPassed,
  };

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => (
    STEP_ORDER.map((id, idx) => ({
      id,
      label: STEP_META[id].shortLabel,
      complete: stepDone[id],
      available: idx === 0 || stepDone[STEP_ORDER[idx - 1]] || lessonComplete,
    }))
  ), [lessonComplete, stepDone.predict, stepDone.force, stepDone.angle, stepDone.motor, stepDone.check]);

  const goStep = React.useCallback((id: string) => {
    const next = id as LessonFourStepId;
    const target = progressSteps.find((s) => s.id === next);
    if (!target?.available) return;
    setStepId(next);
    onStageChange?.(next === 'predict' ? 'design' : 'solve');
  }, [onStageChange, progressSteps, setStepId]);

  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    lessonNumber: 4,
    lessonCount: LESSON_COUNT,
    title: 'Turn Field into Force',
    currentStepId: stepId,
    steps: progressSteps,
    onStepSelect: goStep,
  }), [goStep, progressSteps, stepId]);

  React.useEffect(() => {
    onHeaderProgressChange?.(headerProgress);
  }, [headerProgress, onHeaderProgressChange]);

  // Active FEA data for MeshViewer + FieldTools hover probe
  type AnyFieldForceFea = FieldForceData | FieldForceMotorData | FieldForceWireData | FieldForceMagnetData;
  const shownFeaData = React.useMemo<AnyFieldForceFea | null>(() => {
    if (stepId === 'force') {
      if (fieldSource === 'wire') return activeWireOnly ?? activeForceRun?.data ?? null;
      if (fieldSource === 'magnet') return activeMagnetOnly ?? activeForceRun?.data ?? null;
      return activeForceRun?.data ?? null;
    }
    if (stepId === 'angle') return activeAngleRun?.data ?? baseline8Run?.data ?? null;
    if (stepId === 'motor') return activeMotorCal?.data ?? baseline8Run?.data ?? null;
    return null;
  }, [stepId, fieldSource, activeWireOnly, activeMagnetOnly, activeForceRun, activeAngleRun, baseline8Run, activeMotorCal]);

  const activeFieldMesh = React.useMemo<{ mesh: FieldMesh; bounds: { xMin: number; xMax: number; yMin: number; yMax: number } } | null>(() => {
    if (
      !shownFeaData?.nodes_mm?.length ||
      !shownFeaData?.triangles?.length ||
      !shownFeaData.element_bx_t ||
      !shownFeaData.element_by_t ||
      !shownFeaData.az_nodal
    ) {
      return null;
    }
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const [x, y] of shownFeaData.nodes_mm) {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
    return {
      mesh: {
        nodes: shownFeaData.nodes_mm,
        triangles: shownFeaData.triangles,
        bx: shownFeaData.element_bx_t,
        by: shownFeaData.element_by_t,
        az: shownFeaData.az_nodal,
      },
      bounds: { xMin, xMax, yMin, yMax },
    };
  }, [shownFeaData]);

  const intensityRange = stepId === 'force' && fieldSource === 'wire'
    ? WIRE_ONLY_FLUX_RANGE
    : undefined;

  // Shared 2D | FEA | 3D Dock (matching Lesson 2 & Lesson 3!)
  const renderLabDock = (hasFea: boolean, allowSourceAndPressure: boolean) => {
    const activeTab: CanvasView = !hasFea && canvasView === 'fea' ? '2d' : canvasView;
    const layersOff = !hasFea || activeTab !== 'fea';
    return (
      <LessonDock
        tabs={[
          { id: '2d', label: '2D', title: 'Clean 2D engineering schematic without FEA overlays' },
          { id: 'fea', label: 'FEA', disabled: !hasFea, title: hasFea ? 'Real 2D Magneto2D FEA field + hover probe' : 'Solving FEA…' },
          { id: '3d', label: '3D', title: 'Persistent 60 FPS interactive 3D model' },
        ]}
        tab={activeTab}
        onTab={(t) => setCanvasView(t as CanvasView)}
        end={
          activeTab === 'fea' && hasFea
            ? <span ref={setZoomSlot} />
            : activeTab === '2d'
              ? '2D geometry · switch to FEA for field'
              : 'Interactive 3D · 60 FPS'
        }
      >
        {allowSourceAndPressure && activeTab === 'fea' ? (
          <LessonDockGroup label="Source">
            <LessonSegmented
              label="Field source"
              value={fieldSource}
              onChange={(s) => {
                setFieldSource(s as FieldSourceMode);
                if (s !== 'combined') setShowPressure(false);
              }}
              options={[
                { id: 'combined', label: 'Combined' },
                { id: 'magnet', label: 'Magnets' },
                { id: 'wire', label: 'Wire' },
              ]}
            />
          </LessonDockGroup>
        ) : null}
        <LessonDockGroup label="Show">
          <LessonDockToggle pressed={showFieldLines} onChange={setShowFieldLines} disabled={layersOff}>
            Field lines
          </LessonDockToggle>
          <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={layersOff}>
            Flux density |B|
          </LessonDockToggle>
          {allowSourceAndPressure ? (
            <LessonDockToggle
              pressed={showPressure && fieldSource === 'combined'}
              onChange={(on) => { setShowPressure(on); if (on) { setFieldSource('combined'); setShowFluxDensity(true); } }}
              disabled={layersOff || fieldSource !== 'combined'}
            >
              Pressure
            </LessonDockToggle>
          ) : null}
          <LessonDockToggle pressed={showMesh} onChange={setShowMesh} disabled={layersOff}>
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
      </LessonDock>
    );
  };

  const renderFeaViewer = (data: AnyFieldForceFea, forceYN: number, showForceVec: boolean, showPressureNote: boolean) => {
    const gapMm = 'pole_gap_mm' in data && typeof data.pole_gap_mm === 'number' ? data.pole_gap_mm : poleGapMm;
    const innerX = ('magnet_inner_x_mm' in data && typeof data.magnet_inner_x_mm === 'number') ? data.magnet_inner_x_mm : (4 + gapMm);
    const outerX = ('magnet_outer_x_mm' in data && typeof data.magnet_outer_x_mm === 'number') ? data.magnet_outer_x_mm : (innerX + 24);
    const midX = (innerX + outerX) / 2;
    const curA = 'current_a' in data && typeof data.current_a === 'number' ? data.current_a : currentA;

    const isTwoWireMotor = data.fixture === 'current_force_motor'
      && typeof data.side1_x_mm === 'number'
      && typeof data.side1_y_mm === 'number'
      && typeof data.side2_x_mm === 'number'
      && typeof data.side2_y_mm === 'number';

    const poleLabels: MeshViewerPointLabel[] = isTwoWireMotor
      ? [
          { xMm: -midX, yMm: 0, label: 'N', tone: 'north' },
          { xMm: midX, yMm: 0, label: 'S', tone: 'south' },
          {
            xMm: data.side1_x_mm!,
            yMm: data.side1_y_mm!,
            label: curA >= 0 ? '•' : '×',
            tone: 'neutral',
            textScale: 1.55,
          },
          {
            xMm: data.side2_x_mm!,
            yMm: data.side2_y_mm!,
            label: curA >= 0 ? '×' : '•',
            tone: 'neutral',
            textScale: 1.55,
          },
        ]
      : fieldSource === 'wire'
        ? [{
            xMm: 0,
            yMm: 0,
            label: curA > 0 ? '•' : curA < 0 ? '×' : '0 A',
            tone: 'neutral',
            textScale: Math.abs(curA) < 0.01 ? 1.0 : 1.7,
          }]
        : [
            { xMm: -midX, yMm: 0, label: 'N', tone: 'north' },
            { xMm: midX, yMm: 0, label: 'S', tone: 'south' },
            {
              xMm: 0,
              yMm: 0,
              label: fieldSource === 'magnet' ? '0 A' : curA > 0 ? '•' : curA < 0 ? '×' : '0 A',
              tone: 'neutral',
              textScale: fieldSource === 'magnet' || Math.abs(curA) < 0.01 ? 1.0 : 1.7,
            },
          ];

    let forceVectors: MeshViewerForceVector[] = [];
    if (isTwoWireMotor && showForceVec) {
      const f1x = data.side1_force_x_n ?? 0;
      const f1y = data.side1_force_y_n ?? data.active_side_force_y_n ?? 0;
      const f2x = data.side2_force_x_n ?? 0;
      const f2y = data.side2_force_y_n ?? data.opposite_side_force_y_n ?? 0;
      const f1Mag = Math.hypot(f1x, f1y);
      const f2Mag = Math.hypot(f2x, f2y);
      const scaleMm = (mag: number) => Math.min(18, Math.max(9.5, mag * 1500));
      if (f1Mag > 1e-6) {
        const len1 = scaleMm(f1Mag);
        forceVectors.push({
          x1Mm: data.side1_x_mm!,
          y1Mm: data.side1_y_mm!,
          x2Mm: data.side1_x_mm! + (f1x / f1Mag) * len1,
          y2Mm: data.side1_y_mm! + (f1y / f1Mag) * len1,
          label: `F₁ ${(f1Mag * 1e3).toFixed(1)} mN`,
        });
      }
      if (f2Mag > 1e-6) {
        const len2 = scaleMm(f2Mag);
        forceVectors.push({
          x1Mm: data.side2_x_mm!,
          y1Mm: data.side2_y_mm!,
          x2Mm: data.side2_x_mm! + (f2x / f2Mag) * len2,
          y2Mm: data.side2_y_mm! + (f2y / f2Mag) * len2,
          label: `F₂ ${(f2Mag * 1e3).toFixed(1)} mN`,
        });
      }
    } else if (showForceVec && Math.abs(forceYN) > 1e-6) {
      const arrowLenMm = Math.min(28, Math.max(12, Math.abs(forceYN) * 140));
      forceVectors = [{
        x1Mm: 0,
        y1Mm: 0,
        x2Mm: 0,
        y2Mm: (forceYN >= 0 ? 1 : -1) * arrowLenMm,
        label: `F ${signed(forceYN * 1e3, 1)} mN`,
      }];
    }

    const forceUp = forceYN >= 0;
    return (
      <>
        <MeshViewer
          meshData={data}
          embedded
          compactEmbedded
          toolbarMode="zoom-only"
          zoomControlsSlot={zoomSlot}
          splitForceMagnetPolarity
          showMeshEdges={showMesh}
          showFieldIntensity={showFluxDensity || showPressureNote}
          fieldIntensityRange={intensityRange}
          smoothFieldIntensity
          fieldLinesVisible={showFieldLines}
          animateFieldArrows={showFieldLines}
          viewportPanEnabled={false}
          pointLabels={poleLabels}
          forceVectors={forceVectors}
          modelOverlay={activeFieldMesh ? (
            <FieldTools
              tool="probe"
              mesh={activeFieldMesh.mesh}
              bounds={activeFieldMesh.bounds}
              lines={[]}
              onTrace={() => undefined}
              gate={NOOP_GATE}
              onGateChange={() => undefined}
              onProbeChange={setProbeReading}
            />
          ) : undefined}
        />
        {showPressureNote && Math.abs(forceYN) > 1e-6 ? (
          <div className="ff-pressure-overlay" aria-hidden="true">
            <span className={`ff-pressure-badge ${forceUp ? 'is-low' : 'is-high'}`}>
              {forceUp ? 'Low B²/2μ₀ pressure (fields oppose) → wire pushed toward here ↑' : 'High B²/2μ₀ pressure (fields add) → pushes wire DOWN ↓'}
            </span>
            <span className={`ff-pressure-badge ${forceUp ? 'is-high' : 'is-low'}`}>
              {forceUp ? 'High B²/2μ₀ pressure (fields add) → pushes wire UP ↑' : 'Low B²/2μ₀ pressure (fields oppose) → wire pushed toward here ↓'}
            </span>
          </div>
        ) : null}
      </>
    );
  };

  const stepIndex = STEP_ORDER.indexOf(stepId) + 1;
  const meta = STEP_META[stepId];
  const goalCard = <LessonGoal step={stepIndex} total={STEP_ORDER.length} title={meta.title} detail={meta.detail} />;

  // ── Center Stage ──
  const renderStage = () => {
    if (stepId === 'check') {
      return (
        <LessonLabViewport label={`Knowledge Check · ${QUIZ.length} Questions`} className="is-scroll">
          <KnowledgeCheck questions={QUIZ} onPassedChange={setQuizPassed} />
        </LessonLabViewport>
      );
    }

    if (stepId === 'predict') {
      const revealed = dirPrediction !== null;
      return (
        <LessonLabCanvas className="field-force-viewer">
          <LessonLabViewport
            label={predictView === '2d' ? 'Wire Between N42 Poles · Predict F = I × B' : 'Interactive 3D Wire & Poles · Predict I × B'}
            hint={predictView === '2d' ? 'Toggle ⊙ / ⊗ or switch to 3D, then predict 1–3' : undefined}
            className={predictView === '2d' ? 'is-centered' : ''}
          >
            {predictView === '2d' ? (
              <ForceGeometry2D
                currentA={previewCurrentA}
                poleGapMm={poleGapMm}
                revealed={revealed}
                subtitle={revealed ? 'Right-hand rule (+Z × +X = +Y) and magnetic pressure agree: net upward push!' : 'Compare the 2D slice with the 3D view, then pick 1–3 on the left.'}
              />
            ) : (
              <FieldForce3D
                currentA={previewCurrentA}
                fieldSource="combined"
                forceYN={previewCurrentA >= 0 ? 0.026 : -0.026}
                poleGapMm={poleGapMm}
                previewOnly={!revealed}
              />
            )}
          </LessonLabViewport>
          <LessonDock
            tabs={[
              { id: '2d', label: '2D' },
              { id: '3d', label: '3D' },
            ]}
            tab={predictView}
            onTab={(t) => setPredictView(t as '2d' | '3d')}
            end={(
              <button
                type="button"
                className="ff-dock-flip"
                onClick={() => setPreviewCurrentA((v) => -v)}
              >
                Flip: {previewCurrentA >= 0 ? '⊙ +8 A' : '⊗ −8 A'}
              </button>
            )}
          />
        </LessonLabCanvas>
      );
    }

    if (stepId === 'force') {
      const showing2d = canvasView === '2d' || (!shownFeaData && canvasView === 'fea');
      return (
        <LessonLabCanvas className="field-force-viewer">
          <LessonLabViewport
            label={`Wire Between Poles · ${signed(currentA, 0)} A · ${poleGapMm.toFixed(1)} mm gap`}
            hint={
              busy
                ? 'Solving Magneto2D FEA…'
                : showing2d
                  ? 'Clean 2D geometry (no FEA)'
                  : canvasView === 'fea'
                    ? 'Hover above & below the wire to compare |B|'
                    : undefined
            }
            className={showing2d ? 'is-centered' : ''}
          >
            {showing2d ? (
              <ForceGeometry2D
                currentA={currentA}
                poleGapMm={poleGapMm}
                forceYN={activeForceRun?.forceYN ?? null}
                revealed
              />
            ) : canvasView === '3d' ? (
              <FieldForce3D
                currentA={currentA}
                fieldSource={fieldSource}
                forceYN={activeForceRun?.forceYN ?? 0}
                poleGapMm={poleGapMm}
              />
            ) : shownFeaData ? (
              renderFeaViewer(shownFeaData, activeForceRun?.forceYN ?? 0, fieldSource === 'combined', showPressure && fieldSource === 'combined')
            ) : null}
          </LessonLabViewport>
          {renderLabDock(Boolean(shownFeaData), true)}
        </LessonLabCanvas>
      );
    }

    if (stepId === 'angle') {
      const showing2d = canvasView === '2d' || (!shownFeaData && canvasView === 'fea');
      return (
        <LessonLabCanvas className="field-force-viewer">
          <LessonLabViewport
            label={`Angle Sweep · θ = ${angleDeg}° · I⊥ = ${signed(effectiveAngleCurrentA(DEFAULT_CURRENT_A, angleDeg), 1)} A`}
            hint={
              busy
                ? 'Solving θ checkpoint FEA…'
                : showing2d
                  ? 'Top-down X–Z projection (no FEA)'
                  : canvasView === 'fea'
                    ? '2D FEA solved at effective perpendicular current I⊥ = I·sin θ'
                    : undefined
            }
            className={showing2d ? 'is-centered' : ''}
          >
            {showing2d ? (
              <AngleGeometry2D angleDeg={angleDeg} currentA={DEFAULT_CURRENT_A} forceYN={liveAngleForceN} />
            ) : canvasView === '3d' ? (
              <FieldForce3D
                angleDeg={angleDeg}
                currentA={DEFAULT_CURRENT_A}
                fieldSource="combined"
                forceYN={liveAngleForceN}
                poleGapMm={poleGapMm}
              />
            ) : shownFeaData ? (
              renderFeaViewer(shownFeaData, liveAngleForceN, true, false)
            ) : null}
          </LessonLabViewport>
          {renderLabDock(Boolean(shownFeaData), false)}
        </LessonLabCanvas>
      );
    }

    // stepId === 'motor'
    const showing2d = canvasView === '2d' || (!shownFeaData && canvasView === 'fea');
    return (
      <LessonLabCanvas className="field-force-viewer">
        <LessonLabViewport
          label={`Motor Effect Loop · δ = ${Math.round(loopAngleDeg)}° · τ = ${signed(liveTorqueNm * 1e3, 2)} mN·m`}
          hint={
            busy
              ? 'Solving 2-conductor rotating loop FEA…'
              : showing2d
                ? 'End-on 2D cross-section & lever arm (no FEA)'
                : canvasView === 'fea'
                  ? 'Real 2-conductor loop FEA · hover anywhere to probe |B|'
                  : undefined
          }
          className={showing2d ? 'is-centered' : ''}
        >
          {showing2d ? (
            <MotorLoopGeometry2D
              loopAngleDeg={Math.round(loopAngleDeg)}
              currentA={motorCurrentA}
              sideForceN={liveSideForceN}
              torqueNm={liveTorqueNm}
            />
          ) : canvasView === '3d' ? (
            <MotorEffectLoop3D
              currentA={motorCurrentA}
              fieldT={activeMotorCal?.meanBxT ?? baseline8Run?.meanBxT ?? 0.32}
              sideForceN={liveSideForceN}
              loopAngleDeg={Math.round(loopAngleDeg)}
              torqueNm={liveTorqueNm}
            />
          ) : shownFeaData ? (
            renderFeaViewer(shownFeaData, motorSign * liveSideForceN, true, false)
          ) : null}
        </LessonLabViewport>
        {renderLabDock(Boolean(shownFeaData), false)}
      </LessonLabCanvas>
    );
  };

  // ── Left Panel Footer ──
  const onRestart = React.useContext(LessonRestartContext);
  const renderFooter = () => {
    if (stepId === 'predict') {
      return (
        <LessonNextStep restart={false}>
          <button type="button" className="learning-primary-button" disabled={!dirPrediction} onClick={() => goStep('force')}>
            {dirPrediction ? 'Next: Solve Wire Force (FEA) →' : 'Pick 1–3 above ↑'}
          </button>
          <div className="lesson-lab-next-row">
            <LessonLink onClick={onBackToCatalog}>← All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    if (stepId === 'force') {
      const nextI = !gapRuns.some((r) => r.currentA < -1) ? -8 : !forceDoubled ? 16 : null;
      return (
        <LessonNextStep restart={false}>
          {forceFlipped && forceDoubled ? (
            <button type="button" className="learning-primary-button" onClick={() => goStep('angle')}>
              Next: Rotate Wire Angle θ →
            </button>
          ) : (
            <button
              type="button"
              className="learning-primary-button"
              disabled={busy}
              onClick={() => { if (nextI !== null) setCurrentA(nextI); }}
            >
              {busy ? 'Solving…' : `Try ${signed(nextI ?? -8, 0)} A →`}
            </button>
          )}
          <div className="lesson-lab-next-row">
            <LessonLink variant="back" onClick={() => goStep('predict')}>← Predict</LessonLink>
            <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    if (stepId === 'angle') {
      const ready = anglePrediction !== null && angleExplored;
      return (
        <LessonNextStep restart={false}>
          {ready ? (
            <button type="button" className="learning-primary-button" onClick={() => goStep('motor')}>
              Next: Build the Motor Loop →
            </button>
          ) : (
            <button
              type="button"
              className="learning-primary-button"
              disabled={!anglePrediction}
              onClick={() => setAngleDeg(0)}
            >
              {!anglePrediction ? 'Pick prediction above ↑' : 'Try θ = 0° (Parallel) →'}
            </button>
          )}
          <div className="lesson-lab-next-row">
            <LessonLink variant="back" onClick={() => goStep('force')}>← Wire &amp; BIL</LessonLink>
            <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    if (stepId === 'motor') {
      const ready = motorPrediction !== null && motorExplored;
      return (
        <LessonNextStep restart={false}>
          {ready ? (
            <button type="button" className="learning-primary-button" onClick={() => goStep('check')}>
              Next: Knowledge Check →
            </button>
          ) : (
            <button
              type="button"
              className="learning-primary-button"
              disabled={!motorPrediction}
              onClick={() => setLoopAngleDeg(0)}
            >
              {!motorPrediction ? 'Pick prediction above ↑' : 'Inspect δ = 0° Dead Spot →'}
            </button>
          )}
          <div className="lesson-lab-next-row">
            <LessonLink variant="back" onClick={() => goStep('angle')}>← Angle θ</LessonLink>
            <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    return (
      <LessonNextStep restart={false}>
        {quizPassed || lessonComplete ? (
          <a className="learning-primary-button" href="/tutorials/rotor-chase">
            Next: Give the Rotor Something to Chase →
          </a>
        ) : (
          <button type="button" className="learning-primary-button" disabled>
            Complete check →
          </button>
        )}
        <div className="lesson-lab-next-row">
          <LessonLink variant="back" onClick={() => goStep('motor')}>← Motor Loop</LessonLink>
          <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
          {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
        </div>
      </LessonNextStep>
    );
  };

  // ── Right Panel (Inspect / Live Measurements + Plots + Roadmap) ──
  const leverFraction = Math.abs(Math.sin((loopAngleDeg * Math.PI) / 180));
  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Readout"
      title={meta.label}
      summary={
        stepId === 'predict'
          ? 'Current crossing a magnetic field feels F = I × B.'
          : stepId === 'force'
            ? 'Unequal magnetic pressure (B²/2μ₀) creates F = B·I·L.'
            : stepId === 'angle'
              ? 'Only the perpendicular projection I⊥ = I·sin θ creates force.'
              : stepId === 'motor'
                ? 'Separated opposite forces create torque τ = 2·r·F·sin δ.'
                : 'Connect I × B direction, BIL scaling, sin θ, and torque couples.'
      }
      label="Live measurements and solved curves"
    >
      {stepId === 'predict' ? (
        <MetricGrid
          title="Vector Setup"
          badge="Right-hand rule"
          items={[
            { label: 'Field B', value: '→ +X', tone: 'blue' },
            { label: 'Current I', value: previewCurrentA >= 0 ? '⊙ +Z' : '⊗ −Z', tone: 'amber' },
            { label: 'Force F', value: dirPrediction ? (previewCurrentA >= 0 ? '↑ +Y' : '↓ −Y') : '?', tone: 'emerald' },
          ]}
        >
          <p className="mx-micro-note">
            Every stator slot in a motor holds a copper conductor crossing the rotor’s airgap field. This exact <strong>I × B</strong> push is what spins the shaft.
          </p>
        </MetricGrid>
      ) : null}

      {stepId === 'force' ? (
        <>
          <MetricGrid
            title="Wire Force (2D FEA)"
            badge={`gap ${poleGapMm.toFixed(1)} mm`}
            items={[
              { label: 'FEA Fᵧ', value: activeForceRun ? `${signed(activeForceRun.forceYN * 1e3, 1)} mN` : '…', tone: 'amber' },
              { label: 'BIL Model', value: activeForceRun ? `${signed(activeForceRun.forceBilN * 1e3, 1)} mN` : '…', tone: 'blue' },
              { label: 'Gap Bₓ', value: activeForceRun ? `${activeForceRun.meanBxT.toFixed(2)} T` : '…', tone: 'emerald' },
            ]}
          >
            <ForceVsCurrentPlot
              runs={gapRuns}
              activeCurrentA={activeForceRun?.currentA ?? currentA}
              meanBxT={activeForceRun?.meanBxT ?? 0.32}
              onSelect={setCurrentA}
            />
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} hint="Switch to FEA & hover below vs above the wire to see stronger |B| on the high-pressure side." />
          <section className="mx-equation-card">
            <span>Lorentz Force · Straight Wire</span>
            <code>F = B · I · L   (L = 10 mm)</code>
            <p>Tightening the pole gap boosts B linearly, increasing force without adding a single watt of I²R copper heat.</p>
          </section>
        </>
      ) : null}

      {stepId === 'angle' ? (
        <>
          <MetricGrid
            title="Cross-Product Projection"
            badge={`I = +${DEFAULT_CURRENT_A} A`}
            items={[
              { label: 'Angle θ', value: `${angleDeg}°`, tone: 'blue' },
              { label: 'I⊥ = I sin θ', value: `${signed(effectiveAngleCurrentA(DEFAULT_CURRENT_A, angleDeg), 1)} A`, tone: 'emerald' },
              { label: 'Force Fᵧ', value: `${signed(liveAngleForceN * 1e3, 1)} mN`, tone: 'amber' },
            ]}
          >
            <ForceVsAnglePlot
              runs={gapAngleRuns}
              activeAngleDeg={angleDeg}
              peakForceMn={peakAngleForceMn}
              onSelect={setAngleDeg}
            />
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} hint="Switch to FEA to inspect the solved cross-section at effective current I⊥." />
          <section className="mx-equation-card">
            <span>Cross-Product Magnitude</span>
            <code>F = B · I · L · sin θ</code>
            <p>Motor designers run stator slots strictly axial (+Z) and airgap flux radial (R) so θ = 90° and sin θ = 1 everywhere.</p>
          </section>
        </>
      ) : null}

      {stepId === 'motor' ? (
        <>
          <MetricGrid
            title="Motor Torque Couple"
            badge={`${signed(motorCurrentA, 0)} A`}
            items={[
              { label: 'Loop δ', value: `${Math.round(loopAngleDeg)}°`, tone: 'blue' },
              { label: 'Side F', value: `±${(liveSideForceN * 1e3).toFixed(1)} mN`, tone: 'amber' },
              { label: 'Torque τ', value: `${signed(liveTorqueNm * 1e3, 2)} mN·m`, tone: 'emerald' },
            ]}
          >
            <TorqueVsAnglePlot
              activeAngleDeg={Math.round(loopAngleDeg)}
              activeTorqueMnm={liveTorqueNm * 1e3}
              torqueMaxMnm={liveTorqueMaxNm * 1e3}
              currentSign={motorSign}
              feaPoints={matchingMotorFrames.map((m) => ({ angleDeg: m.loopAngleDeg, torqueMnm: m.torqueNm * 1e3 }))}
              onSelect={(deg) => { setLoopSpinning(false); setLoopAngleDeg(deg); }}
            />
            <div className="mx-bar-stack">
              <MetricBar
                label="Effective lever arm"
                sublabel="d = w·sin δ"
                valueText={`${(leverFraction * 100).toFixed(0)}%`}
                fraction={leverFraction}
                tone="blue"
              />
              <MetricBar
                label="Shaft torque |τ|"
                sublabel={Math.abs(liveTorqueNm) < 1e-6 ? 'dead spot' : liveTorqueNm < 0 ? 'CW (−Z)' : 'CCW (+Z)'}
                valueText={`${(Math.abs(liveTorqueNm) * 1e3).toFixed(2)} mN·m`}
                fraction={liveTorqueMaxNm > 1e-9 ? Math.min(1, Math.abs(liveTorqueNm) / liveTorqueMaxNm) : 0}
                tone="emerald"
              />
            </div>
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} hint="Switch to FEA & hover around both conductors to see opposing field crowding." />
          <section className="mx-equation-card">
            <span>Single-Loop Torque</span>
            <code>τ = 2 · r · F · sin δ = N · I · A · B · sin δ</code>
            <p>Real motors keep δ near 90° continuously by switching phase currents electronically (FOC / commutation), eliminating the 0°/180° dead spots.</p>
          </section>
        </>
      ) : null}

      {stepId === 'check' ? (
        <MetricGrid
          title="Lesson 4 Summary"
          badge="Verified"
          items={[
            { label: 'Direction', value: 'I × B', tone: 'blue' },
            { label: 'Magnitude', value: 'BIL sin θ', tone: 'amber' },
            { label: 'Torque', value: '2rF sin δ', tone: 'emerald' },
          ]}
        >
          <p className="mx-micro-note">
            You proved all four steps from magnetic field to shaft rotation: right-hand rule &amp; magnetic pressure, linear BIL scaling, sin θ projection, and the opposing-force torque couple.
          </p>
        </MetricGrid>
      ) : null}

      <div className="mx-why-box">
        <h4>Why Motors Care</h4>
        <p>Every newton-meter of motor torque comes from stator currents crossing rotor airgap flux at 90° (F = BIL) multiplied by the airgap radius r. Bigger radius, stronger B, and perpendicular alignment all multiply torque without extra heat.</p>
      </div>

      {stepId !== 'predict' || dirPrediction !== null ? (
        <details className="lesson-lab-details">
          <summary>Reference · Terms ({TERMS.length})</summary>
          <div className="lesson-lab-details-body">
            <LessonTerms terms={TERMS} />
          </div>
        </details>
      ) : null}
    </LessonLabPanel>
  );

  return (
    <LessonLab className="field-force-lab mx-lab">
      <LessonLabPanel
        goal={goalCard}
        side="do"
        kicker="Lesson 4"
        title={meta.title}
        label="Lesson 4 experiment controls"
        scrollTopKey={stepId}
        footer={renderFooter()}
      >
        {stepId === 'predict' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={dirPrediction ? 'rule' : 'predict'}
            items={[
              {
                id: 'predict',
                label: 'Predict: force direction (I × B)',
                status: dirPrediction ? 'done' : 'active',
                summary: dirPrediction === 'up' ? 'Up (+Y) ✓' : dirPrediction === 'down' ? 'Down (−Y)' : dirPrediction === 'none' ? 'No force' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">B points right (+X) and current flows out (⊙ +Z). Which way is the wire pushed?</LessonQuestion>
                    <LessonChoices
                      label="Force direction prediction"
                      value={dirPrediction}
                      onChange={(val) => { setPreviewCurrentA(DEFAULT_CURRENT_A); setDirPrediction(val); }}
                      correctId={dirPrediction !== null ? 'up' : undefined}
                      options={[
                        { id: 'down', label: 'Down (−Y)', detail: 'Pushed straight downward across B.' },
                        { id: 'up', label: 'Up (+Y)', detail: 'Pushed straight upward across B.' },
                        { id: 'none', label: 'No force', detail: 'Current and field do not push each other.' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'rule',
                label: 'Right-hand rule & pressure',
                status: dirPrediction ? 'done' : 'locked',
                summary: dirPrediction ? '+Z × +X = +Y (Up ↑)' : undefined,
                content: (
                  <div className={`mx-verdict is-${dirPrediction === 'up' ? 'good' : 'warn'}`} role="status">
            <strong>{dirPrediction === 'up' ? 'Spot on ✓: pushed UP (+Y)' : 'I × B points UP (+Y)'}</strong>
            <span>Fields add below the wire and cancel above, so higher magnetic pressure below pushes it up.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'force' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={scalePrediction === null ? 'predict' : !(forceFlipped && forceDoubled) ? 'controls' : 'result'}
            items={[
              {
                id: 'predict',
                label: 'Predict: double current (+8 → +16 A)',
                status: scalePrediction !== null ? 'done' : 'active',
                summary: scalePrediction === 'double' ? 'Force doubles ✓' : scalePrediction === 'same' ? 'Stays same' : scalePrediction === 'quadruple' ? 'Quadruples (I²)' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Keep magnets fixed and double current from +8 A to +16 A. What happens to force?</LessonQuestion>
                    <LessonChoices
                      label="Force scaling prediction"
                      value={scalePrediction}
                      onChange={setScalePrediction}
                      correctId={scalePrediction !== null ? 'double' : undefined}
                      options={[
                        { id: 'same', label: 'Force stays the same' },
                        { id: 'quadruple', label: 'Force quadruples (∝ I²)' },
                        { id: 'double', label: 'Force doubles cleanly (F = B·I·L)' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'controls',
                label: 'Sweep current I & pole gap',
                status: forceFlipped && forceDoubled ? 'done' : scalePrediction !== null ? 'active' : 'locked',
                summary: scalePrediction !== null ? `${signed(currentA, 0)} A · ${poleGapMm.toFixed(1)} mm gap` : undefined,
                content: (
                  <section className="mx-controls-card" aria-label="Wire force controls">
                    <div className="mx-controls-head">
                      <span>Conductor current I</span>
                      <strong>{signed(currentA, 0)} A ({currentA >= 0 ? '⊙' : '⊗'})</strong>
                    </div>
                    <PresetRow
                      label="Current presets"
                      options={[
                        { id: 'n8', label: '−8 A (Flip)', active: currentA === -8, onClick: () => setCurrentA(-8) },
                        { id: 'p8', label: '+8 A', active: currentA === 8, onClick: () => setCurrentA(8) },
                        { id: 'p16', label: '+16 A (2×)', active: currentA === 16, onClick: () => setCurrentA(16) },
                      ]}
                    />
                    <Slider label="Current I" unit="A" value={currentA} min={-16} max={16} step={2} onChange={setCurrentA} digits={0} />
                    <div className="mx-controls-head" style={{ marginTop: 4 }}>
                      <span>Pole gap (each side)</span>
                      <strong>{poleGapMm.toFixed(1)} mm</strong>
                    </div>
                    <PresetRow
                      label="Pole gap presets"
                      options={[
                        { id: 'close', label: 'Close (4 mm)', active: Math.abs(poleGapMm - snapGap(4)) < 0.1, onClick: () => setPoleGapMm(snapGap(4)) },
                        { id: 'base', label: 'Base (8 mm)', active: Math.abs(poleGapMm - snapGap(8)) < 0.1, onClick: () => setPoleGapMm(snapGap(8)) },
                        { id: 'wide', label: 'Wide (12 mm)', active: Math.abs(poleGapMm - snapGap(12)) < 0.1, onClick: () => setPoleGapMm(snapGap(12)) },
                      ]}
                    />
                    <div className="ff-checklist">
                      <div className={forceFlipped ? 'is-done' : ''}><span>{forceFlipped ? '✓' : '1'}</span><strong>Flip current (+A ↔ −A) to reverse force</strong></div>
                      <div className={forceDoubled ? 'is-done' : ''}><span>{forceDoubled ? '✓' : '2'}</span><strong>Double current to verify F ∝ I</strong></div>
                    </div>
                  </section>
                ),
              },
              {
                id: 'result',
                label: 'Lorentz law F = B · I · L',
                status: forceFlipped && forceDoubled ? 'done' : 'locked',
                summary: forceFlipped && forceDoubled ? 'Linear in B & I · tighter gap = free boost' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>Verified ✓: F = B·I·L scales linearly</strong>
                    <span>Tighter pole gap boosts B and force with zero extra copper heat.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'angle' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={anglePrediction === null ? 'predict' : !angleExplored ? 'controls' : 'result'}
            items={[
              {
                id: 'predict',
                label: 'Predict: parallel wire (θ = 0°)',
                status: anglePrediction !== null ? 'done' : 'active',
                summary: anglePrediction === 'zero' ? 'Drops to zero ✓' : anglePrediction === 'max' ? 'Stays at peak' : anglePrediction === 'reverse' ? 'Reverses sign' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Rotate the wire parallel to B (θ = 0°). What happens to the force?</LessonQuestion>
                    <LessonChoices
                      label="Wire angle prediction"
                      value={anglePrediction}
                      onChange={setAnglePrediction}
                      correctId={anglePrediction !== null ? 'zero' : undefined}
                      options={[
                        { id: 'max', label: 'Stays at peak force' },
                        { id: 'zero', label: 'Drops to zero (sin 0° = 0)' },
                        { id: 'reverse', label: 'Reverses sign' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'controls',
                label: 'Rotate wire angle θ',
                status: angleExplored ? 'done' : anglePrediction !== null ? 'active' : 'locked',
                summary: anglePrediction !== null ? `θ = ${angleDeg}° · sin θ = ${Math.sin((angleDeg * Math.PI) / 180).toFixed(2)}` : undefined,
                content: (
                  <section className="mx-controls-card" aria-label="Wire angle controls">
                    <div className="mx-controls-head">
                      <span>Angle θ (I to B)</span>
                      <strong>{angleDeg}° · sin θ = {Math.sin((angleDeg * Math.PI) / 180).toFixed(2)}</strong>
                    </div>
                    <PresetRow
                      label="Angle presets"
                      options={[
                        { id: 'a0', label: '0° (∥)', active: angleDeg === 0, onClick: () => setAngleDeg(0) },
                        { id: 'a30', label: '30°', active: angleDeg === 30, onClick: () => setAngleDeg(30) },
                        { id: 'a45', label: '45°', active: angleDeg === 45, onClick: () => setAngleDeg(45) },
                        { id: 'a90', label: '90° (⊥)', active: angleDeg === 90, onClick: () => setAngleDeg(90) },
                        { id: 'a180', label: '180°', active: angleDeg === 180, onClick: () => setAngleDeg(180) },
                        { id: 'a270', label: '270°', active: angleDeg === 270, onClick: () => setAngleDeg(270) },
                      ]}
                    />
                    <Slider label="Wire angle θ" unit="°" value={angleDeg} min={0} max={360} step={15} onChange={setAngleDeg} digits={0} />
                    <button
                      type="button"
                      className="ff-sweep-btn"
                      disabled={sweepingAngles}
                      onClick={() => void handleSweepAngles()}
                    >
                      {sweepingAngles ? 'Solving 7 FEA checkpoints…' : `Solve 7-point FEA sine curve (${gapAngleRuns.length}/7)`}
                    </button>
                  </section>
                ),
              },
              {
                id: 'result',
                label: 'Sine law F = B·I·L·sin θ',
                status: angleExplored ? 'done' : 'locked',
                summary: angleExplored ? 'Peaks at 90° · 0 at 0° / 180°' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>Confirmed ✓: F = B·I·L·sin θ</strong>
                    <span>Only the perpendicular component of current cuts across B to make force.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'motor' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={motorPrediction === null ? 'predict' : !motorExplored ? 'controls' : 'result'}
            items={[
              {
                id: 'predict',
                label: 'Predict: why equal opposite forces turn',
                status: motorPrediction !== null ? 'done' : 'active',
                summary: motorPrediction === 'couple' ? 'Torque couple ✓' : motorPrediction === 'stronger' ? 'Larger side force' : motorPrediction === 'endturns' ? 'End turns pull' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Equal opposite forces on the two loop sides give zero net push. Why does it still turn?</LessonQuestion>
                    <LessonChoices
                      label="Motor loop torque prediction"
                      value={motorPrediction}
                      onChange={setMotorPrediction}
                      correctId={motorPrediction !== null ? 'couple' : undefined}
                      options={[
                        { id: 'stronger', label: 'One side secretly feels a larger force' },
                        { id: 'endturns', label: 'The end turns pull the loop around' },
                        { id: 'couple', label: 'Separated opposite forces form a torque couple' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'controls',
                label: 'Rotate motor loop δ & polarity',
                status: motorExplored ? 'done' : motorPrediction !== null ? 'active' : 'locked',
                summary: motorPrediction !== null ? `δ = ${Math.round(loopAngleDeg)}° · τ = ${signed(liveTorqueNm * 1e3, 2)} mN·m` : undefined,
                content: (
                  <section className="mx-controls-card" aria-label="Motor loop controls">
                    <div className="mx-controls-head">
                      <span>Loop angle δ</span>
                      <strong>{Math.round(loopAngleDeg)}° · τ = {signed(liveTorqueNm * 1e3, 2)} mN·m</strong>
                    </div>
                    <PresetRow
                      label="Loop angle presets"
                      options={[
                        { id: 'd0', label: '0° (Dead)', active: Math.round(loopAngleDeg) === 0, onClick: () => { setLoopSpinning(false); setLoopAngleDeg(0); } },
                        { id: 'd45', label: '45°', active: Math.round(loopAngleDeg) === 45, onClick: () => { setLoopSpinning(false); setLoopAngleDeg(45); } },
                        { id: 'd90', label: '90° (Peak)', active: Math.round(loopAngleDeg) === 90, onClick: () => { setLoopSpinning(false); setLoopAngleDeg(90); } },
                        { id: 'd180', label: '180° (Dead)', active: Math.round(loopAngleDeg) === 180, onClick: () => { setLoopSpinning(false); setLoopAngleDeg(180); } },
                        { id: 'd270', label: '270° (−Peak)', active: Math.round(loopAngleDeg) === 270, onClick: () => { setLoopSpinning(false); setLoopAngleDeg(270); } },
                      ]}
                    />
                    <Slider
                      label="Loop angle δ"
                      unit="°"
                      value={Math.round(loopAngleDeg)}
                      min={0}
                      max={360}
                      step={webGrid?.motorLoopAngleStepDeg ?? 5}
                      onChange={(v) => { setLoopSpinning(false); setLoopAngleDeg(v); }}
                      digits={0}
                    />
                    <button
                      type="button"
                      className={`ff-spin-btn${loopSpinning ? ' is-playing' : ''}`}
                      onClick={() => setLoopSpinning((p) => !p)}
                    >
                      {loopSpinning ? '⏸ Pause 360° loop spin' : '▶ Spin loop smoothly (360°)'}
                    </button>
                    <PresetRow
                      label="Loop current polarity"
                      options={[
                        { id: 'mp', label: '+8 A (CCW)', active: motorCurrentA > 0, onClick: () => setMotorCurrentA(DEFAULT_CURRENT_A) },
                        { id: 'mn', label: '−8 A (CW)', active: motorCurrentA < 0, onClick: () => setMotorCurrentA(-DEFAULT_CURRENT_A) },
                      ]}
                    />
                  </section>
                ),
              },
              {
                id: 'result',
                label: 'Torque couple τ = 2·r·F·sin δ',
                status: motorExplored ? 'done' : 'locked',
                summary: motorExplored ? 'Peaks at 90° · dead spots at 0° / 180°' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>Torque couple τ = 2·r·F·sin δ</strong>
                    <span>Peaks at 90° and drops to 0 at 0°/180° dead spots. Click step 2 to spin or flip polarity.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'check' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId="check"
            items={[
              {
                id: 'check',
                label: 'Knowledge Check',
                status: quizPassed || lessonComplete ? 'done' : 'active',
                summary: quizPassed || lessonComplete ? 'Passed ✓' : `${QUIZ.length} questions`,
                content: (
                  <p className="lesson-lab-note">
                    Answer all {QUIZ.length} questions on the stage from the FEA curves you tested.
                  </p>
                ),
              },
            ]}
          />
        ) : null}

        {error ? <p className="learning-error" role="alert">{error}</p> : null}
      </LessonLabPanel>
      <LessonLabStage className={stepId === 'check' ? 'is-tall' : undefined}>
        {renderStage()}
      </LessonLabStage>
      {inspectPanel}
    </LessonLab>
  );
};
