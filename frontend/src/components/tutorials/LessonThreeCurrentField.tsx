import React from 'react';
import type {
  CurrentFieldData,
  IronSaturationFieldData,
  IronSaturationSpmToothFieldData,
  IronSaturationToothFieldData,
  TeachingBhPoint,
} from './lessonSolveTypes';
import { useLessonSolveClient } from './lessonSolveClient';
import { useLearningProgress } from './useLearningProgress';
import { oneOf, useLessonSessionState } from './lessonSession';
import { MeshViewer } from './MeshViewer';
import { FieldTools, type FieldProbeReading } from './FieldTools';
import type { FieldMesh } from './fieldProbe';
import { CurrentConductor3D } from './CurrentConductor3D';
import { MotorTooth3D } from './MotorTooth3D';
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
} from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import './learning.css';
import './maxwell.css';
import './current-field.css';

interface LearningLessonThreeCurrentFieldProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
  initialStep?: LessonThreeStepId;
}

type LessonThreeStepId = 'predict' | 'wire' | 'ring' | 'tooth' | 'spm' | 'check';
type DirectionPrediction = 'ccw' | 'cw' | 'radial';
type ScalePrediction = 'double' | 'same' | 'half';
type RingPrediction = 'linear' | 'knee' | 'zero';
type ToothPrediction = 'linear20' | 'saturates';
type SpmPrediction = 'zero' | 'baseline';
type CanvasView = '2d' | 'fea' | '3d';

interface CurrentRun {
  currentA: number;
  probeBT: number;
  data: CurrentFieldData;
}

interface SaturationRun {
  currentA: number;
  meanBT: number;
  meanHApm: number;
  effectiveMuRel: number;
  saturatedFraction: number;
  data: IronSaturationFieldData;
}

interface ToothRun {
  currentA: number;
  toothMeanBT: number;
  toothTipMeanBT: number;
  toothSaturatedFraction: number;
  airgapMeanBT: number;
  airgapFluxPerDepthWbPerM: number;
  data: IronSaturationToothFieldData;
}

interface SpmToothRun extends Omit<ToothRun, 'data'> {
  data: IronSaturationSpmToothFieldData;
}

const LESSON_ID = 'current-field';
const LESSON_COUNT = 22;
const PROBE_RADIUS_MM = 15;
const MU_0 = 4 * Math.PI * 1e-7;
const SATURATION_B_T = 1.6;
const NOOP_GATE: readonly [[number, number], [number, number]] = [[0, 0], [0, 0]];

const STEP_ORDER: readonly LessonThreeStepId[] = ['predict', 'wire', 'ring', 'tooth', 'spm', 'check'];

const STEP_META: Record<LessonThreeStepId, { shortLabel: string; label: string; title: string; detail: string }> = {
  predict: {
    shortLabel: '⊙ / ⊗',
    label: 'Convention & Predict',
    title: 'Read 3D current in 2D & predict B',
    detail: 'See how a 3D wire and motor stator slots map to ⊙ and ⊗, then predict which way B circulates.',
  },
  wire: {
    shortLabel: 'Wire',
    label: 'Wire in Air',
    title: 'Reverse & double current in air',
    detail: 'Solve real 2D FEA around a bare copper wire: sign flips direction, magnitude scales B linearly.',
  },
  ring: {
    shortLabel: 'Steel Ring',
    label: 'Steel & B–H Knee',
    title: 'Push electrical steel to saturation',
    detail: 'Wrap M350-50A steel around the same wire and watch effective permeability collapse past ~1.5 T.',
  },
  tooth: {
    shortLabel: 'Tooth',
    label: 'Motor Tooth',
    title: 'Put a coil around a stator tooth',
    detail: 'Compare 400× copper heating against diminishing airgap flux when a wound motor tooth saturates.',
  },
  spm: {
    shortLabel: 'SPM Pole',
    label: 'SPM Rotor Pole',
    title: 'Combine permanent magnet + coil',
    detail: 'Add an N42 surface magnet on the rotor and separate magnet baseline flux from coil-added flux.',
  },
  check: {
    shortLabel: 'Check',
    label: 'Check',
    title: 'Connect current, steel & saturation',
    detail: 'Answer 5 quick questions linking ⊙/⊗ slots, B = μ₀I/(2πr), and steel saturation in motors.',
  },
};

// Module-level solve caches & in-flight deduplication so preset switching is 0 ms instant.
const WIRE_CACHE = new Map<number, CurrentRun>();
const RING_CACHE = new Map<number, SaturationRun>();
const TOOTH_CACHE = new Map<number, ToothRun>();
const SPM_CACHE = new Map<number, SpmToothRun>();
const IN_FLIGHT = new Map<string, Promise<unknown>>();

const QUIZ: KnowledgeCheckQuestion[] = [
  {
    id: 'slot-symbol',
    prompt: 'On coilEM’s 2D motor view, a slot shows a cross (⊗). Which way does current flow, and how does B circulate?',
    options: [
      'Out of the screen (toward you); B wraps counterclockwise',
      'Into the screen (away from you); B wraps clockwise',
      'Radially toward the rotor; B points straight out',
    ],
    correctIndex: 1,
    explanation: 'Think of an arrow: ⊙ is the tip coming toward you (+I, CCW B), while ⊗ is the tail flying away from you (−I, CW B by the right-hand rule).',
  },
  {
    id: 'wire-scaling',
    prompt: 'Around a straight wire in air, if you double the current I at the same distance r, what happens to B?',
    options: ['B stays fixed', 'B quadruples', 'B doubles (linear in air)'],
    correctIndex: 2,
    explanation: 'In air μ₀ is constant, so B = μ₀I / (2πr) scales strictly linearly with current I and falls off as 1/r with radius.',
  },
  {
    id: 'steel-knee',
    prompt: 'What collapses sharply once electrical steel is pushed past its B–H knee (~1.5–1.6 T)?',
    options: ['Its effective permeability μᵣ', 'The coil current I', 'The field strength H'],
    correctIndex: 0,
    explanation: 'H keeps climbing linearly with current, but aligned magnetic domains run out, so incremental permeability drops toward air and B flattens.',
  },
  {
    id: 'local-saturation',
    prompt: 'In the 2D FEA flux-density heatmap, why do tooth tips turn hot before the rest of the stator?',
    options: [
      'The solver only uses nonlinear steel at tooth corners',
      'Geometry concentrates flux locally, so each mesh triangle sits on its own point of the B–H curve',
      'Copper heating melts the tooth tip',
    ],
    correctIndex: 1,
    explanation: 'Narrow cross-sections crowd flux lines together, raising local |B|. Nonlinear FEA evaluates μ(B) separately in every mesh triangle.',
  },
  {
    id: 'motor-saturation-cost',
    prompt: 'Why is driving a motor tooth deep into saturation expensive?',
    options: [
      'The N42 permanent magnet stops producing flux at 0 A',
      'The airgap becomes electrically conductive',
      'Copper heat rises with I² while airgap flux and torque gains flatten out',
    ],
    correctIndex: 2,
    explanation: 'Doubling current quadruples I²R copper loss. Once steel saturates, each extra ampere buys far less airgap flux, killing torque per watt.',
  },
];

const TERMS = [
  { term: '⊙ / ⊗ convention', definition: '⊙ (arrow tip) = current coming out of the screen (+I). ⊗ (arrow tail) = current going into the screen (−I).' },
  { term: 'Right-hand rule', definition: 'Point your right thumb along current I; your curled fingers trace the magnetic field B around the wire.' },
  { term: 'Field strength, H', definition: 'Magnetizing drive from current, in A/m. Around a wire, H = I / (2πr), independent of core material.' },
  { term: 'Permeability, μᵣ', definition: 'How much B a material yields per unit H relative to air (μᵣ = 1). Unsaturated M350 steel exceeds 2,000.' },
  { term: 'B–H knee & saturation', definition: 'Near 1.5–1.6 T, steel’s magnetic domains align nearly fully; extra H buys tiny extra B.' },
  { term: 'MMF (A·turns)', definition: 'Coil turns × current (N·I). The motor tooth here uses 400 turns across a 2 mm airgap.' },
  { term: 'SPM pole', definition: 'Surface Permanent Magnet (N42) bonded to the rotor back iron. It provides baseline airgap flux even at 0 A.' },
] as const;

const analyticProbeBT = (currentA: number) => (MU_0 * currentA) / (2 * Math.PI * PROBE_RADIUS_MM * 1e-3);
const formatSignedAmps = (currentA: number) => `${currentA > 0 ? '+' : ''}${currentA.toFixed(0)} A`;
const formatSignedMilliT = (valueT: number) => {
  const mT = valueT * 1e3;
  return `${mT > 0 ? '+' : ''}${mT.toFixed(3)} mT`;
};

const parseRingRun = (data: IronSaturationFieldData): SaturationRun => {
  const m = data.metrics;
  if (
    !m
    || m.iron_mean_b_t == null
    || m.iron_mean_h_a_per_m == null
    || m.iron_effective_mu_rel == null
    || m.iron_saturated_fraction == null
  ) {
    throw new Error('The nonlinear solver returned no iron B–H measurements.');
  }
  return {
    currentA: data.current_a,
    meanBT: m.iron_mean_b_t,
    meanHApm: m.iron_mean_h_a_per_m,
    effectiveMuRel: m.iron_effective_mu_rel,
    saturatedFraction: m.iron_saturated_fraction,
    data,
  };
};

const parseToothRun = (data: IronSaturationToothFieldData): ToothRun => {
  const m = data.metrics;
  if (
    !m
    || m.tooth_mean_b_t == null
    || m.tooth_tip_mean_b_t == null
    || m.tooth_saturated_fraction == null
    || m.airgap_mean_b_t == null
    || m.airgap_flux_per_depth_wb_per_m == null
  ) {
    throw new Error('The nonlinear tooth solve returned no tooth or airgap measurements.');
  }
  return {
    currentA: data.current_a,
    toothMeanBT: m.tooth_mean_b_t,
    toothTipMeanBT: m.tooth_tip_mean_b_t,
    toothSaturatedFraction: m.tooth_saturated_fraction,
    airgapMeanBT: m.airgap_mean_b_t,
    airgapFluxPerDepthWbPerM: m.airgap_flux_per_depth_wb_per_m,
    data,
  };
};

/**
 * Step 1 visual: 3D copper wire cutout -> 2D slice convention (⊙ / ⊗),
 * PLUS how a 3D wound motor tooth maps directly to coilEM's 2D motor slot dots!
 */
const CurrentConventionDiagram: React.FC<{
  sign: 'out' | 'in';
  onSignChange: (sign: 'out' | 'in') => void;
  prediction: DirectionPrediction | null;
}> = ({ sign, onSignChange, prediction }) => {
  const isOut = sign === 'out';
  return (
    <div className="cf-convention-wrap">
      <div className="cf-convention-bar">
        <span className="cf-convention-kicker">3D ↔ 2D CURRENT DIRECTION CONVENTION</span>
        <div className="cf-convention-toggle" role="group" aria-label="Toggle wire current direction preview">
          <button type="button" className={isOut ? 'is-active' : ''} onClick={() => onSignChange('out')}>
            ⊙ +I Out of screen
          </button>
          <button type="button" className={!isOut ? 'is-active' : ''} onClick={() => onSignChange('in')}>
            ⊗ −I Into screen
          </button>
        </div>
      </div>

      <svg
        className="cf-convention-svg"
        viewBox="0 0 880 510"
        role="img"
        aria-label="3D wire cutout and 2D cross-section explaining dot and cross current symbols, plus how 3D motor coils map to 2D stator slot dots"
      >
        <defs>
          <linearGradient id="cfCopperBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" />
            <stop offset="45%" stopColor="#c26518" />
            <stop offset="100%" stopColor="#7c2d12" />
          </linearGradient>
          <linearGradient id="cfSteelGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <marker id="cfWhiteArrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#fef3c7" />
          </marker>
          <marker id="cfAmberArrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#fbbf24" />
          </marker>
          <marker id="cfMutedArrow" markerWidth="7" markerHeight="7" refX="5.5" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 Z" fill="#94a3b8" />
          </marker>
          <marker id="cfEmeraldArrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#34d399" />
          </marker>
        </defs>

        {/* ── TOP LEFT CARD: 3D COPPER WIRE CUTOUT ── */}
        <rect x="14" y="10" width="424" height="246" rx="14" className="cf-card-bg" />
        <text x="32" y="34" className="cf-card-kicker">1 · 3D WIRE CUTOUT</text>
        <text x="422" y="34" textAnchor="end" className="cf-card-sub">
          {isOut ? 'Arrow tip coming AT you → ⊙' : 'Arrow tail going AWAY → ⊗'}
        </text>

        {/* Translucent 2D slice plane cutting the 3D cylinder */}
        <polygon points="184,56 306,82 282,216 160,190" className="cf-slice-plane" />
        <text x="294" y="96" className="cf-slice-tag">2D slice</text>

        {/* Isometric copper cylinder back-to-front */}
        <ellipse cx="116" cy="112" rx="18" ry="27" fill="#7c2d12" stroke="#f59e0b" strokeWidth="1.5" opacity="0.7" />
        <path d="M 116 85 L 250 117 L 250 173 L 116 139 Z" fill="url(#cfCopperBody)" stroke="#fbbf24" strokeWidth="1.6" />
        {/* Cut face highlight on the 2D slice */}
        <ellipse cx="250" cy="145" rx="20" ry="28" fill="#b45309" stroke="#fde68a" strokeWidth="2.4" />

        {/* 3D Current Arrow (reverses cleanly on toggle!) */}
        {isOut ? (
          <g>
            {/* Arrow shooting OUT toward the viewer */}
            <line x1="250" y1="145" x2="344" y2="167" stroke="#fef3c7" strokeWidth="5.5" strokeLinecap="round" markerEnd="url(#cfWhiteArrow)" />
            <circle cx="250" cy="145" r="5" fill="#fef3c7" />
            <text x="348" y="148" className="cf-current-callout">+I</text>
            <text x="352" y="190" className="cf-hint-small" textAnchor="middle">coming toward you</text>
          </g>
        ) : (
          <g>
            {/* Arrow diving INTO the wire away from viewer (fletching visible at front!) */}
            <line x1="322" y1="162" x2="262" y2="148" stroke="#fef3c7" strokeWidth="4.5" strokeLinecap="round" markerEnd="url(#cfWhiteArrow)" />
            {/* Crossed tail feathers at the back end of the arrow */}
            <g stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round">
              <line x1="316" y1="150" x2="336" y2="174" />
              <line x1="336" y1="150" x2="316" y2="174" />
            </g>
            <text x="348" y="146" className="cf-current-callout">−I</text>
            <text x="352" y="190" className="cf-hint-small" textAnchor="middle">going away from you</text>
          </g>
        )}

        {/* Eye / viewer cue */}
        <text x="32" y="236" className="cf-card-footnote">
          {isOut
            ? 'Look down the barrel: you see the sharp tip of the current arrow → dot (⊙).'
            : 'Look down the barrel: you see the tail feathers receding away → cross (⊗).'}
        </text>

        {/* Connector arrow from 3D Cutout to 2D Cross-Section */}
        <g>
          <line x1="442" y1="133" x2="468" y2="133" stroke="#fbbf24" strokeWidth="2.4" markerEnd="url(#cfAmberArrow)" />
        </g>

        {/* ── TOP RIGHT CARD: 2D CROSS-SECTION (FEA VIEW + NEUTRAL PREDICTION QUESTION) ── */}
        <rect x="476" y="10" width="390" height="246" rx="14" className="cf-card-bg" />
        <text x="494" y="34" className="cf-card-kicker">2 · 2D CROSS-SECTION (WHAT FEA SOLVES)</text>

        {/* Concentric neutral field rings around the wire */}
        <circle cx="671" cy="138" r="82" className="cf-predict-ring is-outer" />
        <circle cx="671" cy="138" r="56" className="cf-predict-ring" />

        {/* If user hasn't predicted yet, show NEUTRAL bidirectional ? arcs (zero spoilers!).
            Once predicted, highlight the true right-hand-rule direction in emerald! */}
        {prediction === null ? (
          <g>
            <path d="M 744 102 A 82 82 0 0 0 671 56" className="cf-question-arc" markerEnd="url(#cfMutedArrow)" />
            <path d="M 744 174 A 82 82 0 0 1 671 220" className="cf-question-arc" markerEnd="url(#cfMutedArrow)" />
            <text x="768" y="96" className="cf-q-tag">CCW?</text>
            <text x="768" y="186" className="cf-q-tag">CW?</text>
          </g>
        ) : (
          <g>
            {isOut ? (
              <path d="M 753 138 A 82 82 0 0 0 671 56" className="cf-revealed-arc" markerEnd="url(#cfEmeraldArrow)" />
            ) : (
              <path d="M 671 56 A 82 82 0 0 1 753 138" className="cf-revealed-arc" markerEnd="url(#cfEmeraldArrow)" />
            )}
            <text x="770" y="94" className="cf-revealed-tag">
              {isOut ? 'CCW (B)' : 'CW (B)'}
            </text>
          </g>
        )}

        {/* 2D Wire disc + exact ⊙ or ⊗ glyph */}
        <circle cx="671" cy="138" r="30" fill="#b45309" stroke="#fbbf24" strokeWidth="3" />
        {isOut ? (
          <circle cx="671" cy="138" r="6.5" fill="#fef3c7" />
        ) : (
          <g stroke="#fef3c7" strokeWidth="3.5" strokeLinecap="round">
            <line x1="661" y1="128" x2="681" y2="148" />
            <line x1="681" y1="128" x2="661" y2="148" />
          </g>
        )}
        <text x="671" y="238" textAnchor="middle" className="cf-card-footnote">
          {isOut ? '⊙ = +I out of screen · predict which way B wraps' : '⊗ = −I into screen · flips B to the opposite sense'}
        </text>

        {/* ── BOTTOM WIDE PANEL: HOW COILEM REPRESENTS CURRENT IN MOTORS (3D COIL → 2D SLOTS) ── */}
        <rect x="14" y="272" width="852" height="226" rx="14" className="cf-card-bg is-motor-bridge" />
        <text x="32" y="297" className="cf-card-kicker is-amber">HOW THIS MAPS TO COILEM’S MAIN MOTOR VIEW · 3D WINDING → 2D SLOT DOTS</text>

        {/* Left sub-illustration: Isometric 3D stator tooth + copper coil wrapping around it */}
        <g transform="translate(36, 314)">
          <text x="0" y="10" className="cf-mini-head">3D stator tooth &amp; copper coil</text>

          {/* Back copper end-turn */}
          <path d="M 100 50 C 122 30, 178 30, 198 50" fill="none" stroke="#9a4b12" strokeWidth="9" strokeLinecap="round" />

          {/* Isometric steel tooth + yoke block */}
          <polygon points="48,38 242,38 264,58 70,58" fill="#64748b" stroke="#94a3b8" strokeWidth="1.2" />
          <polygon points="116,58 176,58 176,132 116,132" fill="url(#cfSteelGrad)" stroke="#94a3b8" strokeWidth="1.5" />
          <polygon points="176,58 198,74 198,144 176,132" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
          <polygon points="116,132 176,132 198,144 138,144" fill="#1e293b" stroke="#64748b" strokeWidth="1.1" />
          <text x="146" y="99" textAnchor="middle" className="cf-slot-label">TOOTH</text>

          {/* Left slot wire coming OUT (⊙) */}
          <path d="M 96 54 L 82 112" stroke="#f59e0b" strokeWidth="11" strokeLinecap="round" />
          <line x1="88" y1="88" x2="72" y2="128" stroke="#fef3c7" strokeWidth="2.8" markerEnd="url(#cfWhiteArrow)" />
          <text x="16" y="106" className="cf-slot-caption is-amber">OUT (⊙)</text>

          {/* Front end-turn bridging left slot → right slot */}
          <path d="M 82 112 C 94 148, 206 148, 218 112" fill="none" stroke="#d97706" strokeWidth="10" strokeLinecap="round" />
          <path d="M 122 138 L 170 138" stroke="#fef3c7" strokeWidth="2.4" markerEnd="url(#cfWhiteArrow)" />

          {/* Right slot wire returning INTO motor (⊗) */}
          <path d="M 218 112 L 204 54" stroke="#b45309" strokeWidth="11" strokeLinecap="round" />
          <line x1="216" y1="104" x2="206" y2="68" stroke="#fef3c7" strokeWidth="2.8" markerEnd="url(#cfWhiteArrow)" />
          <text x="230" y="96" className="cf-slot-caption">IN (⊗)</text>

          <text x="156" y="168" textAnchor="middle" className="cf-card-footnote">
            Coil exits left slot (⊙) and returns down right slot (⊗).
          </text>
        </g>

        {/* Bridge arrow */}
        <g transform="translate(362, 396)">
          <line x1="0" y1="0" x2="72" y2="0" stroke="#fbbf24" strokeWidth="2.4" strokeDasharray="5 4" markerEnd="url(#cfAmberArrow)" />
          <text x="34" y="-10" textAnchor="middle" className="cf-bridge-label">2D slice</text>
        </g>

        {/* Right sub-illustration: Exact coilEM 2D motor stator cross-section with Phase A/B/C ⊙ & ⊗ markers */}
        <g transform="translate(454, 314)">
          <text x="0" y="10" className="cf-mini-head">2D motor cross-section (same markers as Design / Solve)</text>

          {/* Stator yoke arc & 3 teeth forming 2 full slots + outer slots */}
          <path
            d="M 16 32 Q 192 14 368 32 L 368 62 L 326 62 L 326 128 L 284 128 L 284 62 L 214 62 L 214 128 L 170 128 L 170 62 L 100 62 L 100 128 L 58 128 L 58 62 L 16 62 Z"
            fill="#475569"
            stroke="#94a3b8"
            strokeWidth="1.5"
          />

          {/* Slot 1: Phase A OUT (⊙) — matches PUBLIC_PHASE_COLORS.A = #f59e0b */}
          <rect x="108" y="68" width="54" height="54" rx="8" fill="rgba(245, 158, 11, 0.2)" stroke="#f59e0b" strokeWidth="1.5" />
          <circle cx="135" cy="95" r="14" fill="rgba(8, 10, 14, 0.88)" stroke="#f59e0b" strokeWidth="2.6" />
          <circle cx="135" cy="95" r="4.8" fill="#f8fafc" />
          <text x="135" y="146" textAnchor="middle" className="cf-slot-caption is-amber">Phase A · ⊙</text>

          {/* Slot 2: Phase A IN (⊗) */}
          <rect x="222" y="68" width="54" height="54" rx="8" fill="rgba(245, 158, 11, 0.2)" stroke="#f59e0b" strokeWidth="1.5" />
          <circle cx="249" cy="95" r="14" fill="rgba(8, 10, 14, 0.88)" stroke="#f59e0b" strokeWidth="2.6" />
          <g stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round">
            <line x1="242" y1="88" x2="256" y2="102" />
            <line x1="256" y1="88" x2="242" y2="102" />
          </g>
          <text x="249" y="146" textAnchor="middle" className="cf-slot-caption is-amber">Phase A · ⊗</text>

          {/* Neighbor slot hints (Phase B emerald & Phase C violet) */}
          <rect x="16" y="68" width="34" height="54" rx="6" fill="rgba(52, 211, 153, 0.16)" stroke="#34d399" strokeWidth="1.2" />
          <circle cx="33" cy="95" r="10" fill="rgba(8, 10, 14, 0.85)" stroke="#34d399" strokeWidth="2" />
          <g stroke="#f8fafc" strokeWidth="1.8" strokeLinecap="round">
            <line x1="28" y1="90" x2="38" y2="100" />
            <line x1="38" y1="90" x2="28" y2="100" />
          </g>

          <rect x="334" y="68" width="34" height="54" rx="6" fill="rgba(167, 139, 250, 0.16)" stroke="#a78bfa" strokeWidth="1.2" />
          <circle cx="351" cy="95" r="10" fill="rgba(8, 10, 14, 0.85)" stroke="#a78bfa" strokeWidth="2" />
          <circle cx="351" cy="95" r="3.4" fill="#f8fafc" />

          <text x="192" y="168" textAnchor="middle" className="cf-card-footnote">
            Ring color = phase (A/B/C) · dot/cross = current direction.
          </text>
        </g>
      </svg>
    </div>
  );
};

/** Clean 2D cross-section geometry schematic (without FEA overlays) for Steps 2–5. */
const LessonThreeGeometry2D: React.FC<{
  mode: 'wire' | 'ring' | 'tooth' | 'spm';
  currentA: number;
  saturated?: boolean;
}> = ({ mode, currentA, saturated = false }) => {
  const isOut = currentA >= 0;
  const isZero = Math.abs(currentA) < 0.01;

  if (mode === 'wire') {
    return (
      <div className="cf-geom2d-wrap">
        <svg className="cf-geom2d-svg" viewBox="0 0 760 440" role="img" aria-label="2D cross-section of a straight copper wire in air">
          <defs>
            <radialGradient id="cfGeomCu" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="55%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#92400e" />
            </radialGradient>
            <marker id="cfDimArrow" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto-start-reverse">
              <path d="M7,0 L0,3.5 L7,7 Z" fill="#94a3b8" />
            </marker>
          </defs>

          {/* Air domain boundary */}
          <rect x="90" y="34" width="580" height="372" rx="18" className="cf-geom-domain" />
          <text x="112" y="62" className="cf-geom-tag">AIR DOMAIN · μᵣ = 1 (LINEAR)</text>

          {/* r = 15 mm probe circle */}
          <circle cx="380" cy="220" r="118" className="cf-geom-ref-ring" />
          <circle cx="498" cy="220" r="7.5" fill="rgba(56, 189, 248, 0.2)" stroke="#38bdf8" strokeWidth="2.2" />
          <circle cx="498" cy="220" r="2.6" fill="#e0f2fe" />
          <text x="514" y="216" className="cf-geom-accent-blue">Probe point</text>
          <text x="514" y="233" className="cf-geom-sub">r = 15 mm</text>

          {/* Radius dimension line */}
          <line x1="380" y1="220" x2="492" y2="220" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#cfDimArrow)" />
          <text x="436" y="210" textAnchor="middle" className="cf-geom-dim">15 mm</text>

          {/* Copper wire cross-section */}
          <circle cx="380" cy="220" r="34" fill="url(#cfGeomCu)" stroke="#fde68a" strokeWidth="2.4" />
          {isZero ? (
            <text x="380" y="225" textAnchor="middle" className="cf-geom-wire-zero">0 A</text>
          ) : isOut ? (
            <circle cx="380" cy="220" r="7.5" fill="#fffbeb" />
          ) : (
            <g stroke="#fffbeb" strokeWidth="3.2" strokeLinecap="round">
              <line x1="369" y1="209" x2="391" y2="231" />
              <line x1="391" y1="209" x2="369" y2="231" />
            </g>
          )}
          <text x="380" y="276" textAnchor="middle" className="cf-geom-accent-amber">
            Copper wire (r = 4 mm) · {isZero ? '0 A' : isOut ? `⊙ +${currentA.toFixed(0)} A out` : `⊗ ${currentA.toFixed(0)} A in`}
          </text>
          <text x="380" y="388" textAnchor="middle" className="cf-geom-foot">
            Switch to the FEA tab to see solved field lines &amp; hover-probe |B| = μ₀I / (2πr).
          </text>
        </svg>
      </div>
    );
  }

  if (mode === 'ring') {
    return (
      <div className="cf-geom2d-wrap">
        <svg className="cf-geom2d-svg" viewBox="0 0 760 440" role="img" aria-label="2D cross-section of a copper wire threaded through an M350 electrical steel ring">
          <defs>
            <radialGradient id="cfGeomCuRing" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="55%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#92400e" />
            </radialGradient>
            <marker id="cfDimRing" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto-start-reverse">
              <path d="M7,0 L0,3.5 L7,7 Z" fill="#94a3b8" />
            </marker>
          </defs>

          <rect x="90" y="28" width="580" height="384" rx="18" className="cf-geom-domain" />
          <text x="112" y="56" className="cf-geom-tag">M350-50A ELECTRICAL STEEL RING · 2D CROSS-SECTION</text>

          {/* Steel ring annulus */}
          <path
            d="M 332 76 A 144 144 0 1 0 332 364 A 144 144 0 1 0 332 76 Z M 332 140 A 80 80 0 1 1 332 300 A 80 80 0 1 1 332 140 Z"
            fillRule="evenodd"
            className={`cf-geom-steel${saturated ? ' is-sat' : ''}`}
          />

          {/* Inner clearance dashed guide */}
          <circle cx="332" cy="220" r="80" fill="none" stroke="rgba(226, 232, 240, 0.35)" strokeWidth="1.2" strokeDasharray="4 4" />

          {/* Copper wire at center */}
          <circle cx="332" cy="220" r="28" fill="url(#cfGeomCuRing)" stroke="#fde68a" strokeWidth="2.2" />
          <circle cx="332" cy="220" r="6.5" fill="#fffbeb" />
          <text x="332" y="268" textAnchor="middle" className="cf-geom-accent-amber">
            ⊙ +{currentA.toFixed(0)} A
          </text>

          {/* Dimension callouts */}
          <line x1="332" y1="220" x2="410" y2="220" stroke="#94a3b8" strokeWidth="1.4" strokeDasharray="3 3" markerEnd="url(#cfDimRing)" />
          <text x="372" y="211" textAnchor="middle" className="cf-geom-dim">rᵢₙ</text>
          <line x1="414" y1="220" x2="474" y2="220" stroke="#38bdf8" strokeWidth="1.8" markerStart="url(#cfDimRing)" markerEnd="url(#cfDimRing)" />
          <text x="444" y="209" textAnchor="middle" className="cf-geom-accent-blue">10 mm</text>

          {/* Right callouts */}
          <text x="504" y="150" className="cf-geom-accent-steel">M350-50A Steel</text>
          <text x="504" y="170" className="cf-geom-sub">Linear μᵣ ≈ 2,000×</text>
          <text x="504" y="188" className="cf-geom-sub">Knee ≈ 1.5–1.6 T</text>
          <text x="504" y="268" className="cf-geom-sub">H = I / (2πr) peaks</text>
          <text x="504" y="286" className="cf-geom-sub">at inner wall first</text>

          <text x="380" y="394" textAnchor="middle" className="cf-geom-foot">
            Switch to the FEA tab to see nonlinear local |B| saturation across the ring wall.
          </text>
        </svg>
      </div>
    );
  }

  // mode === 'tooth' | 'spm'
  const isSpm = mode === 'spm';
  const ampTurns = Math.round(currentA * 400);
  return (
    <div className="cf-geom2d-wrap">
      <svg className="cf-geom2d-svg" viewBox="0 0 760 440" role="img" aria-label={isSpm ? '2D cross-section of a wound stator tooth facing an N42 surface magnet rotor pole' : '2D cross-section of a wound stator tooth facing a curved steel rotor return'}>
        <defs>
          <marker id="cfGapArrow" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto-start-reverse">
            <path d="M6,0 L0,3 L6,6 Z" fill="#fbbf24" />
          </marker>
          <marker id="cfMagUp" markerWidth="7" markerHeight="7" refX="4.5" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 Z" fill="#fef2f2" />
          </marker>
        </defs>

        <rect x="44" y="22" width="672" height="396" rx="18" className="cf-geom-domain" />
        <text x="66" y="48" className="cf-geom-tag">
          {isSpm ? 'WOUND STATOR TOOTH + N42 SPM ROTOR POLE · 2D GEOMETRY' : 'WOUND STATOR TOOTH + CURVED STEEL ROTOR · 2D GEOMETRY'}
        </text>

        {/* Curved stator yoke + outer return legs + central wound tooth */}
        <path
          d="M 146 92 Q 380 62 614 92 L 614 274 L 542 274 L 542 146 L 424 146 L 424 274 L 336 274 L 336 146 L 218 146 L 218 274 L 146 274 Z"
          className={`cf-geom-steel${saturated ? ' is-sat' : ''}`}
        />
        <text x="380" y="106" textAnchor="middle" className="cf-geom-part-title">M350 STATOR BACK YOKE</text>
        <text x="380" y="206" textAnchor="middle" className="cf-geom-part-title">STATOR</text>
        <text x="380" y="224" textAnchor="middle" className="cf-geom-part-title">TOOTH</text>
        <text x="182" y="215" textAnchor="middle" className="cf-geom-sub">Return</text>
        <text x="578" y="215" textAnchor="middle" className="cf-geom-sub">Return</text>

        {/* Left copper coil slot — Phase A ⊙ OUT */}
        <rect x="232" y="160" width="90" height="102" rx="10" fill="rgba(245, 158, 11, 0.18)" stroke="#f59e0b" strokeWidth="2" />
        <circle cx="277" cy="204" r="18" fill="rgba(8, 10, 16, 0.9)" stroke="#f59e0b" strokeWidth="2.8" />
        <circle cx="277" cy="204" r="5.5" fill="#fffbeb" />
        <text x="277" y="246" textAnchor="middle" className="cf-geom-accent-amber">⊙ Out (+I)</text>

        {/* Right copper coil slot — Phase A ⊗ IN */}
        <rect x="438" y="160" width="90" height="102" rx="10" fill="rgba(245, 158, 11, 0.18)" stroke="#f59e0b" strokeWidth="2" />
        <circle cx="483" cy="204" r="18" fill="rgba(8, 10, 16, 0.9)" stroke="#f59e0b" strokeWidth="2.8" />
        <g stroke="#fffbeb" strokeWidth="2.8" strokeLinecap="round">
          <line x1="474" y1="195" x2="492" y2="213" />
          <line x1="492" y1="195" x2="474" y2="213" />
        </g>
        <text x="483" y="246" textAnchor="middle" className="cf-geom-accent-amber">⊗ In (−I)</text>

        {/* 2 mm airgap band */}
        <rect x="146" y="274" width="468" height="22" fill="rgba(251, 191, 36, 0.08)" />
        <line x1="146" y1="274" x2="614" y2="274" stroke="#fbbf24" strokeWidth="1" strokeDasharray="4 4" opacity="0.65" />
        <line x1="146" y1="296" x2="614" y2="296" stroke="#fbbf24" strokeWidth="1" strokeDasharray="4 4" opacity="0.65" />
        <line x1="636" y1="276" x2="636" y2="294" stroke="#fbbf24" strokeWidth="1.8" markerStart="url(#cfGapArrow)" markerEnd="url(#cfGapArrow)" />
        <text x="648" y="289" className="cf-geom-accent-amber">2 mm gap</text>

        {/* Rotor back iron + optional N42 surface magnet */}
        {isSpm ? (
          <>
            {/* N42 Surface Permanent Magnet */}
            <rect x="316" y="296" width="128" height="40" rx="6" fill="rgba(239, 68, 68, 0.3)" stroke="#f87171" strokeWidth="2" />
            <line x1="380" y1="330" x2="380" y2="306" stroke="#fef2f2" strokeWidth="2.4" markerEnd="url(#cfMagUp)" />
            <text x="344" y="321" textAnchor="middle" className="cf-geom-magnet-text">N42</text>
            <text x="414" y="321" textAnchor="middle" className="cf-geom-magnet-text">N ↑</text>
            {/* Curved rotor back iron beneath N42 magnet */}
            <path d="M 146 336 L 614 336 L 614 374 Q 380 390 146 374 Z" className="cf-geom-steel" />
            <text x="380" y="362" textAnchor="middle" className="cf-geom-part-title">CURVED ROTOR BACK IRON</text>
          </>
        ) : (
          <>
            <path d="M 146 296 L 614 296 L 614 352 Q 380 370 146 352 Z" className="cf-geom-steel" />
            <text x="380" y="330" textAnchor="middle" className="cf-geom-part-title">CURVED ROTOR STEEL RETURN</text>
          </>
        )}

        {/* Live excitation badge */}
        <text x="380" y="402" textAnchor="middle" className="cf-geom-foot">
            400-turn coil · {currentA.toFixed(0)} A ({ampTurns.toLocaleString()} A·t). Switch to FEA to inspect local |B| &amp; saturation.
        </text>
      </svg>
    </div>
  );
};

/** Step 2 Right-Panel Plot: Signed Bθ at 15 mm vs Conductor Current I (2D FEA vs μ₀I / 2πr). */
const WireFieldPlot: React.FC<{
  runs: CurrentRun[];
  activeCurrentA: number | null;
  onSelect: (currentA: number) => void;
}> = ({ runs, activeCurrentA, onSelect }) => {
  const sorted = [...runs].sort((a, b) => a.currentA - b.currentA);
  const width = 340;
  const height = 212;
  const margin = { top: 20, right: 16, bottom: 40, left: 48 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const xMin = -16;
  const xMax = 16;
  const yMax = analyticProbeBT(xMax) * 1e3 * 1.15;
  const yMin = -yMax;
  const xTicks = [-16, -8, 0, 8, 16];
  const yTicks = [yMin, yMin / 2, 0, yMax / 2, yMax];
  const xFor = (iA: number) => margin.left + ((iA - xMin) / (xMax - xMin)) * plotW;
  const yFor = (mT: number) => margin.top + plotH - ((mT - yMin) / (yMax - yMin)) * plotH;
  const modelLine = Array.from({ length: 33 }, (_, i) => {
    const curr = xMin + i;
    return `${xFor(curr).toFixed(1)},${yFor(analyticProbeBT(curr) * 1e3).toFixed(1)}`;
  }).join(' ');
  const femLine = sorted.map((r) => `${xFor(r.currentA).toFixed(1)},${yFor(r.probeBT * 1e3).toFixed(1)}`).join(' ');
  const activeRun = sorted.find((r) => activeCurrentA !== null && Math.abs(r.currentA - activeCurrentA) < 0.01) ?? null;
  const activeEq = activeRun ? analyticProbeBT(activeRun.currentA) : null;
  const diffPct = activeRun && activeEq && Math.abs(activeEq) > 1e-12
    ? ((activeRun.probeBT - activeEq) / activeEq) * 100
    : null;

  return (
    <div className="cf-plot-wrap">
      <div className="cf-plot-legend">
        <span className="is-fem">2D FEA (solved)</span>
        <span className="is-model">B = μ₀I / (2πr)</span>
      </div>
      <svg className="cf-plot" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Signed magnetic field versus conductor current">
        <g className="cf-plot-grid">
          {yTicks.map((t) => <line key={`y-${t}`} x1={margin.left} y1={yFor(t)} x2={width - margin.right} y2={yFor(t)} />)}
          {xTicks.map((t) => <line key={`x-${t}`} x1={xFor(t)} y1={margin.top} x2={xFor(t)} y2={height - margin.bottom} />)}
        </g>
        <g className="cf-plot-axes">
          <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height - margin.bottom} />
          <line x1={margin.left} y1={yFor(0)} x2={width - margin.right} y2={yFor(0)} />
        </g>
        <g className="cf-plot-ticks">
          {yTicks.map((t) => <text key={`yt-${t}`} x={margin.left - 8} y={yFor(t) + 3.5} textAnchor="end">{t.toFixed(2)}</text>)}
          {xTicks.map((t) => <text key={`xt-${t}`} x={xFor(t)} y={height - margin.bottom + 16} textAnchor="middle">{t}</text>)}
        </g>
        <text className="cf-plot-axis-title" x={12} y={margin.top + plotH / 2} transform={`rotate(-90 12 ${margin.top + plotH / 2})`} textAnchor="middle">Bθ at 15 mm (mT)</text>
        <text className="cf-plot-axis-title" x={margin.left + plotW / 2} y={height - 6} textAnchor="middle">Current I (A)</text>

        <polyline className="cf-plot-line is-model" points={modelLine} />
        {sorted.length > 1 ? <polyline className="cf-plot-line is-fem" points={femLine} /> : null}

        <g className="cf-plot-points">
          {sorted.map((run) => {
            const active = activeCurrentA !== null && Math.abs(run.currentA - activeCurrentA) < 0.01;
            const x = xFor(run.currentA);
            const y = yFor(run.probeBT * 1e3);
            return (
              <g
                key={run.currentA}
                className={active ? 'is-active' : ''}
                role="button"
                tabIndex={0}
                aria-label={`${run.currentA} A, ${formatSignedMilliT(run.probeBT)}`}
                onClick={() => onSelect(run.currentA)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(run.currentA); } }}
              >
                <circle className="cf-plot-hit" cx={x} cy={y} r="15" />
                <circle className="cf-plot-dot" cx={x} cy={y} r={active ? 6.2 : 4.6} />
              </g>
            );
          })}
        </g>
      </svg>
      {activeRun && activeEq !== null ? (
        <div className="cf-plot-note">
          <span>I = {formatSignedAmps(activeRun.currentA)}</span>
          <strong>FEA {formatSignedMilliT(activeRun.probeBT)}</strong>
          <span>Law {formatSignedMilliT(activeEq)}</span>
          {diffPct !== null ? <em className="is-good">{diffPct >= 0 ? '+' : ''}{diffPct.toFixed(1)}%</em> : null}
        </div>
      ) : null}
    </div>
  );
};

/** Step 3 Right-Panel Plot: M350-50A B–H Saturation Curve with clickable FEA points. */
const BhCurvePlot: React.FC<{
  runs: SaturationRun[];
  curve: TeachingBhPoint[];
  activeCurrentA: number | null;
  onSelect: (currentA: number) => void;
}> = ({ runs, curve, activeCurrentA, onSelect }) => {
  const width = 340;
  const height = 216;
  const margin = { top: 20, right: 16, bottom: 40, left: 46 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const displayed = curve.filter((pt) => pt.h_a_per_m <= 18_000 && pt.b_t <= 1.95);
  const xMax = 18;
  const yMax = 2.0;
  const xTicks = [0, 6, 12, 18];
  const yTicks = [0, 0.5, 1.0, 1.5, 2.0];
  const xFor = (hApm: number) => margin.left + Math.min(hApm / 1000 / xMax, 1) * plotW;
  const yFor = (bT: number) => margin.top + plotH - Math.min(bT / yMax, 1) * plotH;
  const curvePts = displayed.map((pt) => `${xFor(pt.h_a_per_m).toFixed(1)},${yFor(pt.b_t).toFixed(1)}`).join(' ');
  const initPt = curve.find((pt) => pt.b_t >= 0.05 && pt.h_a_per_m > 0);
  const initMu = initPt ? initPt.b_t / (MU_0 * initPt.h_a_per_m) : 2500;
  const linearEndH = yMax / (MU_0 * initMu);
  const sorted = [...runs].sort((a, b) => a.meanHApm - b.meanHApm);
  const femPts = sorted.map((r) => `${xFor(r.meanHApm).toFixed(1)},${yFor(r.meanBT).toFixed(1)}`).join(' ');

  return (
    <div className="cf-plot-wrap">
      <div className="cf-plot-legend">
        <span className="is-fem">M350 steel B–H</span>
        <span className="is-model">If μ stayed linear</span>
        <span className="is-emerald">Solved points</span>
      </div>
      <svg className="cf-plot" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Electrical steel flux density B versus field strength H">
        <g className="cf-plot-grid">
          {xTicks.map((t) => <line key={`x-${t}`} x1={xFor(t * 1000)} y1={margin.top} x2={xFor(t * 1000)} y2={height - margin.bottom} />)}
          {yTicks.map((t) => <line key={`y-${t}`} x1={margin.left} y1={yFor(t)} x2={width - margin.right} y2={yFor(t)} />)}
        </g>
        <g className="cf-plot-axes">
          <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height - margin.bottom} />
          <line x1={margin.left} y1={height - margin.bottom} x2={width - margin.right} y2={height - margin.bottom} />
        </g>
        <g className="cf-plot-ticks">
          {xTicks.map((t) => <text key={`xt-${t}`} x={xFor(t * 1000)} y={height - margin.bottom + 16} textAnchor="middle">{t}</text>)}
          {yTicks.map((t) => <text key={`yt-${t}`} x={margin.left - 8} y={yFor(t) + 3.5} textAnchor="end">{t.toFixed(1)}</text>)}
        </g>
        <text className="cf-plot-axis-title" x={12} y={margin.top + plotH / 2} transform={`rotate(-90 12 ${margin.top + plotH / 2})`} textAnchor="middle">Flux density B (T)</text>
        <text className="cf-plot-axis-title" x={margin.left + plotW / 2} y={height - 6} textAnchor="middle">Field strength H (kA/m)</text>

        <line className="cf-plot-line is-model" x1={xFor(0)} y1={yFor(0)} x2={xFor(linearEndH)} y2={yFor(yMax)} />
        {curvePts ? <polyline className="cf-plot-line is-fem" points={curvePts} /> : null}
        {sorted.length > 1 ? <polyline className="cf-plot-line is-emerald" points={femPts} /> : null}

        <g className="cf-knee-badge">
          <circle cx={xFor(1100)} cy={yFor(1.5)} r="14" />
          <text x={xFor(1100) + 18} y={yFor(1.5) - 18}>KNEE ~1.5 T</text>
        </g>

        <g className="cf-plot-points is-emerald">
          {sorted.map((run) => {
            const active = activeCurrentA !== null && Math.abs(run.currentA - activeCurrentA) < 0.1;
            const x = xFor(run.meanHApm);
            const y = yFor(run.meanBT);
            return (
              <g
                key={run.currentA}
                className={active ? 'is-active' : ''}
                role="button"
                tabIndex={0}
                aria-label={`${run.currentA} A, ${run.meanBT.toFixed(2)} T`}
                onClick={() => onSelect(run.currentA)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(run.currentA); } }}
              >
                <circle className="cf-plot-hit" cx={x} cy={y} r="15" />
                <circle className="cf-plot-dot" cx={x} cy={y} r={active ? 6.5 : 4.8} />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};

/** Step 4 & 5 Right-Panel Plot: Airgap Flux per Meter Depth vs Coil Current (shows diminishing returns!). */
const ToothFluxPlot: React.FC<{
  runs: ReadonlyArray<{ currentA: number; airgapFluxPerDepthWbPerM: number }>;
  activeCurrentA: number | null;
  onSelect: (currentA: number) => void;
  xMax: number;
  withMagnet?: boolean;
}> = ({ runs, activeCurrentA, onSelect, xMax, withMagnet = false }) => {
  const sorted = [...runs].sort((a, b) => a.currentA - b.currentA);
  const width = 340;
  const height = 200;
  const margin = { top: 18, right: 16, bottom: 38, left: 48 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const maxVal = Math.max(...sorted.map((r) => Math.abs(r.airgapFluxPerDepthWbPerM) * 1e3), 24);
  const yMax = Math.ceil((maxVal * 1.18) / 5) * 5;
  const xTicks = [0, xMax * 0.25, xMax * 0.5, xMax * 0.75, xMax];
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];
  const xFor = (iA: number) => margin.left + Math.min(Math.max(iA / xMax, 0), 1) * plotW;
  const yFor = (mWbM: number) => margin.top + plotH - Math.min(Math.max(mWbM / yMax, 0), 1) * plotH;
  const femPts = sorted.map((r) => `${xFor(r.currentA).toFixed(1)},${yFor(Math.abs(r.airgapFluxPerDepthWbPerM) * 1e3).toFixed(1)}`).join(' ');

  // Reference linear extrapolation from lowest non-zero run (for Step 4 wound tooth)
  const lowRef = !withMagnet ? sorted.find((r) => r.currentA > 0 && r.currentA <= 3) : null;
  const linearEndI = lowRef && Math.abs(lowRef.airgapFluxPerDepthWbPerM) > 1e-9
    ? Math.min(xMax, yMax / ((Math.abs(lowRef.airgapFluxPerDepthWbPerM) * 1e3) / lowRef.currentA))
    : null;
  const linearEndY = lowRef && linearEndI !== null
    ? (Math.abs(lowRef.airgapFluxPerDepthWbPerM) * 1e3) * (linearEndI / lowRef.currentA)
    : null;

  return (
    <div className="cf-plot-wrap">
      <div className="cf-plot-legend">
        <span className="is-fem">Solved airgap Φ/L</span>
        {linearEndI !== null ? <span className="is-model">If tooth didn’t saturate</span> : null}
      </div>
      <svg className="cf-plot" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Airgap flux per meter depth versus coil current">
        <g className="cf-plot-grid">
          {xTicks.map((t) => <line key={`x-${t}`} x1={xFor(t)} y1={margin.top} x2={xFor(t)} y2={height - margin.bottom} />)}
          {yTicks.map((t) => <line key={`y-${t}`} x1={margin.left} y1={yFor(t)} x2={width - margin.right} y2={yFor(t)} />)}
        </g>
        <g className="cf-plot-axes">
          <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height - margin.bottom} />
          <line x1={margin.left} y1={height - margin.bottom} x2={width - margin.right} y2={height - margin.bottom} />
        </g>
        <g className="cf-plot-ticks">
          {xTicks.map((t) => <text key={`xt-${t}`} x={xFor(t)} y={height - margin.bottom + 16} textAnchor="middle">{t.toFixed(0)}</text>)}
          {yTicks.map((t) => <text key={`yt-${t}`} x={margin.left - 8} y={yFor(t) + 3.5} textAnchor="end">{t.toFixed(0)}</text>)}
        </g>
        <text className="cf-plot-axis-title" x={12} y={margin.top + plotH / 2} transform={`rotate(-90 12 ${margin.top + plotH / 2})`} textAnchor="middle">Airgap Φ (mWb/m)</text>
        <text className="cf-plot-axis-title" x={margin.left + plotW / 2} y={height - 6} textAnchor="middle">Coil current I (A · 400 turns)</text>

        {linearEndI !== null && linearEndY !== null ? (
          <line className="cf-plot-line is-model" x1={xFor(0)} y1={yFor(0)} x2={xFor(linearEndI)} y2={yFor(linearEndY)} />
        ) : null}
        {sorted.length > 1 ? <polyline className="cf-plot-line is-fem" points={femPts} /> : null}

        <g className="cf-plot-points">
          {sorted.map((run) => {
            const active = activeCurrentA !== null && Math.abs(run.currentA - activeCurrentA) < 0.1;
            const x = xFor(run.currentA);
            const y = yFor(Math.abs(run.airgapFluxPerDepthWbPerM) * 1e3);
            return (
              <g
                key={run.currentA}
                className={active ? 'is-active' : ''}
                role="button"
                tabIndex={0}
                aria-label={`${run.currentA} A, ${(Math.abs(run.airgapFluxPerDepthWbPerM) * 1e3).toFixed(1)} mWb/m`}
                onClick={() => onSelect(run.currentA)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(run.currentA); } }}
              >
                <circle className="cf-plot-hit" cx={x} cy={y} r="15" />
                <circle className="cf-plot-dot" cx={x} cy={y} r={active ? 6.4 : 4.8} />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};

export const LearningLessonThreeCurrentField: React.FC<LearningLessonThreeCurrentFieldProps> = ({
  onBackToCatalog,
  onBackHome,
  stage,
  onStageChange,
  onHeaderProgressChange,
  initialStep = 'predict',
}) => {
  const [stepId, setStepId] = useLessonSessionState<LessonThreeStepId>(
    LESSON_ID,
    'step',
    initialStep,
    oneOf<LessonThreeStepId>(STEP_ORDER),
  );
  const [dirPrediction, setDirPrediction] = useLessonSessionState<DirectionPrediction | null>(
    LESSON_ID, 'dirPrediction', null, oneOf<DirectionPrediction>(['ccw', 'cw', 'radial']),
  );
  const [scalePrediction, setScalePrediction] = useLessonSessionState<ScalePrediction | null>(
    LESSON_ID, 'scalePrediction', null, oneOf<ScalePrediction>(['double', 'same', 'half']),
  );
  const [ringPrediction, setRingPrediction] = useLessonSessionState<RingPrediction | null>(
    LESSON_ID, 'ringPrediction', null, oneOf<RingPrediction>(['linear', 'knee', 'zero']),
  );
  const [toothPrediction, setToothPrediction] = useLessonSessionState<ToothPrediction | null>(
    LESSON_ID, 'toothPrediction', null, oneOf<ToothPrediction>(['linear20', 'saturates']),
  );
  const [spmPrediction, setSpmPrediction] = useLessonSessionState<SpmPrediction | null>(
    LESSON_ID, 'spmPrediction', null, oneOf<SpmPrediction>(['zero', 'baseline']),
  );

  // Step 1 preview toggle (⊙ vs ⊗)
  const [previewSign, setPreviewSign] = React.useState<'out' | 'in'>('out');
  const [predictView, setPredictView] = React.useState<'diagram' | '3d'>('diagram');

  // Shared canvas dock state
  const [canvasView, setCanvasView] = React.useState<CanvasView>('fea');
  const [showFieldLines, setShowFieldLines] = React.useState(true);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [probeReading, setProbeReading] = React.useState<FieldProbeReading | null>(null);

  // Per-step solve states (initialized from module cache for instant resume!)
  const [wireCurrentA, setWireCurrentA] = React.useState(8);
  const [wireRuns, setWireRuns] = React.useState<CurrentRun[]>(() => [...WIRE_CACHE.values()]);
  const [ringCurrentA, setRingCurrentA] = React.useState(10);
  const [ringRuns, setRingRuns] = React.useState<SaturationRun[]>(() => [...RING_CACHE.values()]);
  const [toothCurrentA, setToothCurrentA] = React.useState(1);
  const [toothRuns, setToothRuns] = React.useState<ToothRun[]>(() => [...TOOTH_CACHE.values()]);
  const [spmCurrentA, setSpmCurrentA] = React.useState(0);
  const [spmRuns, setSpmRuns] = React.useState<SpmToothRun[]>(() => [...SPM_CACHE.values()]);

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [quizPassed, setQuizPassed] = React.useState(false);

  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const solveClient = useLessonSolveClient();
  const lessonComplete = isLessonComplete(LESSON_ID);

  // Respect initialStep if routed explicitly via /tutorials/lesson-4 or /tutorials/iron-saturation
  const initialApplied = React.useRef(false);
  React.useEffect(() => {
    if (!initialApplied.current && initialStep !== 'predict') {
      initialApplied.current = true;
      setStepId(initialStep);
    }
  }, [initialStep, setStepId]);

  React.useEffect(() => {
    if (stage === 'mesh') onStageChange?.('solve');
  }, [stage, onStageChange]);

  React.useEffect(() => {
    if (quizPassed) {
      setLessonComplete(LESSON_ID, true);
      setLessonComplete('iron-saturation', true);
    }
  }, [quizPassed, setLessonComplete]);

  // Clear hover probe & return to FEA view when switching steps
  React.useEffect(() => {
    setProbeReading(null);
    setError(null);
    setCanvasView('fea');
  }, [stepId]);

  // ── Cached & deduplicated FEA fetchers ──
  const fetchWire = React.useCallback(async (curr: number, quiet = false): Promise<CurrentRun | null> => {
    const key = Math.round(curr * 100) / 100;
    const cached = WIRE_CACHE.get(key);
    if (cached) {
      setWireRuns((prev) => (prev.some((r) => Math.abs(r.currentA - key) < 0.01) ? prev : [cached, ...prev]));
      return cached;
    }
    const flightKey = `wire:${key}`;
    if (!quiet) { setBusy(true); setError(null); }
    try {
      let promise = IN_FLIGHT.get(flightKey) as Promise<CurrentRun> | undefined;
      if (!promise) {
        promise = solveClient.fetchCurrentFieldSolve(key).then((data) => {
          const probeBT = data.metrics?.probe_tangential_b_t;
          if (probeBT == null) throw new Error('The solver returned no signed probe field.');
          const run: CurrentRun = { currentA: key, probeBT, data };
          WIRE_CACHE.set(key, run);
          return run;
        }).finally(() => { IN_FLIGHT.delete(flightKey); });
        IN_FLIGHT.set(flightKey, promise);
      }
      const run = await promise;
      setWireRuns((prev) => [run, ...prev.filter((r) => Math.abs(r.currentA - key) >= 0.01)]);
      return run;
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : 'Wire field solve failed.');
      return null;
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [solveClient]);

  const fetchRing = React.useCallback(async (curr: number, quiet = false): Promise<SaturationRun | null> => {
    const key = Math.round(curr);
    const cached = RING_CACHE.get(key);
    if (cached) {
      setRingRuns((prev) => (prev.some((r) => Math.abs(r.currentA - key) < 0.1) ? prev : [cached, ...prev]));
      return cached;
    }
    const flightKey = `ring:${key}`;
    if (!quiet) { setBusy(true); setError(null); }
    try {
      let promise = IN_FLIGHT.get(flightKey) as Promise<SaturationRun> | undefined;
      if (!promise) {
        promise = solveClient.fetchIronSaturationSolve(key).then((data) => {
          const run = parseRingRun(data);
          RING_CACHE.set(key, run);
          return run;
        }).finally(() => { IN_FLIGHT.delete(flightKey); });
        IN_FLIGHT.set(flightKey, promise);
      }
      const run = await promise;
      setRingRuns((prev) => [run, ...prev.filter((r) => Math.abs(r.currentA - key) >= 0.1)]);
      return run;
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : 'Steel ring solve failed.');
      return null;
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [solveClient]);

  const fetchTooth = React.useCallback(async (curr: number, quiet = false): Promise<ToothRun | null> => {
    const key = Math.round(curr);
    const cached = TOOTH_CACHE.get(key);
    if (cached) {
      setToothRuns((prev) => (prev.some((r) => Math.abs(r.currentA - key) < 0.1) ? prev : [cached, ...prev]));
      return cached;
    }
    const flightKey = `tooth:${key}`;
    if (!quiet) { setBusy(true); setError(null); }
    try {
      let promise = IN_FLIGHT.get(flightKey) as Promise<ToothRun> | undefined;
      if (!promise) {
        promise = solveClient.fetchIronSaturationToothSolve(key).then((data) => {
          const run = parseToothRun(data);
          TOOTH_CACHE.set(key, run);
          return run;
        }).finally(() => { IN_FLIGHT.delete(flightKey); });
        IN_FLIGHT.set(flightKey, promise);
      }
      const run = await promise;
      setToothRuns((prev) => [run, ...prev.filter((r) => Math.abs(r.currentA - key) >= 0.1)]);
      return run;
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : 'Motor tooth solve failed.');
      return null;
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [solveClient]);

  const fetchSpm = React.useCallback(async (curr: number, quiet = false): Promise<SpmToothRun | null> => {
    const key = Math.round(curr);
    const cached = SPM_CACHE.get(key);
    if (cached) {
      setSpmRuns((prev) => (prev.some((r) => Math.abs(r.currentA - key) < 0.1) ? prev : [cached, ...prev]));
      return cached;
    }
    const flightKey = `spm:${key}`;
    if (!quiet) { setBusy(true); setError(null); }
    try {
      let promise = IN_FLIGHT.get(flightKey) as Promise<SpmToothRun> | undefined;
      if (!promise) {
        promise = solveClient.fetchIronSaturationSpmToothSolve(key).then((data) => {
          const base = parseToothRun(data as unknown as IronSaturationToothFieldData);
          const run: SpmToothRun = { ...base, data };
          SPM_CACHE.set(key, run);
          return run;
        }).finally(() => { IN_FLIGHT.delete(flightKey); });
        IN_FLIGHT.set(flightKey, promise);
      }
      const run = await promise;
      setSpmRuns((prev) => [run, ...prev.filter((r) => Math.abs(r.currentA - key) >= 0.1)]);
      return run;
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : 'SPM tooth solve failed.');
      return null;
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [solveClient]);

  // Auto-solve active value (debounced 140 ms so slider drags stay fluid & cached values are 0 ms)
  React.useEffect(() => {
    if (stepId === 'wire') {
      const t = window.setTimeout(() => void fetchWire(wireCurrentA), WIRE_CACHE.has(wireCurrentA) ? 0 : 120);
      return () => window.clearTimeout(t);
    }
    if (stepId === 'ring') {
      const t = window.setTimeout(() => void fetchRing(ringCurrentA), RING_CACHE.has(ringCurrentA) ? 0 : 140);
      return () => window.clearTimeout(t);
    }
    if (stepId === 'tooth') {
      const t = window.setTimeout(() => void fetchTooth(toothCurrentA), TOOTH_CACHE.has(toothCurrentA) ? 0 : 160);
      return () => window.clearTimeout(t);
    }
    if (stepId === 'spm') {
      const t = window.setTimeout(() => void fetchSpm(spmCurrentA), SPM_CACHE.has(spmCurrentA) ? 0 : 160);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [stepId, wireCurrentA, ringCurrentA, toothCurrentA, spmCurrentA, fetchWire, fetchRing, fetchTooth, fetchSpm]);

  // Silent background prefetch of upcoming step baselines on desktop so transitions
  // feel instantaneous; skipped on web where R2 responses are already instant.
  React.useEffect(() => {
    if (solveClient.inputGrid) return undefined;
    const timer = window.setTimeout(() => {
      if (stepId === 'predict') {
        void fetchWire(8, true);
        void fetchWire(-8, true);
      } else if (stepId === 'wire') {
        void fetchRing(10, true);
      } else if (stepId === 'ring') {
        void fetchRing(100, true);
        void fetchTooth(1, true);
      } else if (stepId === 'tooth') {
        void fetchSpm(0, true);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [stepId, solveClient, fetchWire, fetchRing, fetchTooth, fetchSpm]);

  // ── Completion & derived state ──
  const activeWireRun = wireRuns.find((r) => Math.abs(r.currentA - wireCurrentA) < 0.01) ?? wireRuns[0] ?? null;
  const activeRingRun = ringRuns.find((r) => Math.abs(r.currentA - ringCurrentA) < 0.1) ?? ringRuns[0] ?? null;
  const activeToothRun = toothRuns.find((r) => Math.abs(r.currentA - toothCurrentA) < 0.1) ?? toothRuns[0] ?? null;
  const activeSpmRun = spmRuns.find((r) => Math.abs(r.currentA - spmCurrentA) < 0.1) ?? spmRuns[0] ?? null;

  const wireHasPos = wireRuns.some((r) => r.currentA > 0);
  const wireHasNeg = wireRuns.some((r) => r.currentA < 0);
  const wireMags = [...new Set(wireRuns.filter((r) => r.currentA !== 0).map((r) => Math.abs(r.currentA)))].sort((a, b) => a - b);
  const wireFlipped = wireHasPos && wireHasNeg;
  const wireDoubled = wireMags.length >= 2 && wireMags[wireMags.length - 1] >= wireMags[0] * 1.9;

  const ringHasLow = ringRuns.some((r) => r.currentA <= 25);
  const ringHasKnee = ringRuns.some((r) => r.currentA >= 70 && r.currentA <= 200);
  const ringHasHigh = ringRuns.some((r) => r.currentA >= 500);

  const toothHasLow = toothRuns.some((r) => r.currentA <= 3);
  const toothHasHigh = toothRuns.some((r) => r.currentA >= 15);
  const toothLowRun = toothRuns.find((r) => r.currentA <= 3) ?? null;
  const toothHighRun = toothRuns.find((r) => r.currentA >= 15) ?? null;

  const spmHasBase = spmRuns.some((r) => r.currentA <= 1);
  const spmHasHigh = spmRuns.some((r) => r.currentA >= 15);
  const spmBaseRun = spmRuns.find((r) => r.currentA <= 1) ?? null;
  const spmHighRun = spmRuns.find((r) => r.currentA >= 15) ?? null;

  const stepDone: Record<LessonThreeStepId, boolean> = {
    predict: lessonComplete || dirPrediction !== null,
    wire: lessonComplete || (wireFlipped && wireDoubled),
    ring: lessonComplete || (ringPrediction !== null && ringHasLow && ringHasHigh),
    tooth: lessonComplete || (toothPrediction !== null && toothHasLow && toothHasHigh),
    spm: lessonComplete || (spmPrediction !== null && spmHasBase && spmHasHigh),
    check: lessonComplete || quizPassed,
  };

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => (
    STEP_ORDER.map((id, idx) => ({
      id,
      label: STEP_META[id].shortLabel,
      complete: stepDone[id],
      available: idx === 0 || stepDone[STEP_ORDER[idx - 1]] || lessonComplete,
    }))
  ), [lessonComplete, stepDone.predict, stepDone.wire, stepDone.ring, stepDone.tooth, stepDone.spm, stepDone.check]);

  const goStep = React.useCallback((id: string) => {
    const next = id as LessonThreeStepId;
    const target = progressSteps.find((s) => s.id === next);
    if (!target?.available) return;
    setStepId(next);
    onStageChange?.(next === 'predict' ? 'design' : 'solve');
  }, [onStageChange, progressSteps, setStepId]);

  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    lessonNumber: 3,
    lessonCount: LESSON_COUNT,
    title: 'Current, Steel & Saturation',
    currentStepId: stepId,
    steps: progressSteps,
    onStepSelect: goStep,
  }), [goStep, progressSteps, stepId]);

  React.useEffect(() => {
    onHeaderProgressChange?.(headerProgress);
  }, [headerProgress, onHeaderProgressChange]);

  const activeFieldMesh = React.useMemo<{ mesh: FieldMesh; bounds: { xMin: number; xMax: number; yMin: number; yMax: number } } | null>(() => {
    const data = stepId === 'wire'
      ? activeWireRun?.data
      : stepId === 'ring'
        ? activeRingRun?.data
        : stepId === 'tooth'
          ? activeToothRun?.data
          : stepId === 'spm'
            ? activeSpmRun?.data
            : null;
    if (!data?.az_nodal || !data.nodes_mm.length) return null;
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const [x, y] of data.nodes_mm) {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
    return {
      mesh: {
        nodes: data.nodes_mm,
        triangles: data.triangles,
        bx: data.element_bx_t,
        by: data.element_by_t,
        az: data.az_nodal,
      },
      bounds: { xMin, xMax, yMin, yMax },
    };
  }, [stepId, activeWireRun, activeRingRun, activeToothRun, activeSpmRun]);

  // ── Shared 2D / FEA / 3D View Dock ──
  const renderFeaDock = (hasSolve: boolean) => {
    const activeTab: CanvasView = !hasSolve && canvasView !== '2d' ? '2d' : canvasView;
    const layersOff = !hasSolve || activeTab !== 'fea';
    return (
      <LessonDock
        tabs={[
          { id: '2d', label: '2D', title: 'Clean 2D geometry cross-section without FEA overlays' },
          { id: 'fea', label: 'FEA', disabled: !hasSolve, title: hasSolve ? 'Solved 2D FEA field with hover probe' : 'Solving FEA…' },
          { id: '3d', label: '3D', disabled: !hasSolve, title: hasSolve ? 'Interactive 3D view of this exact geometry' : 'Solving…' },
        ]}
        tab={activeTab}
        onTab={(tab) => setCanvasView(tab as CanvasView)}
        end={activeTab === 'fea' && hasSolve ? <span ref={setZoomSlot} /> : (!hasSolve ? 'Solving 2D FEA…' : activeTab === '2d' ? '2D geometry · switch to FEA for field' : 'Interactive 3D')}
      >
        <LessonDockGroup label="Show">
          <LessonDockToggle pressed={showFieldLines} onChange={setShowFieldLines} disabled={layersOff}>
            Field lines
          </LessonDockToggle>
          <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={layersOff}>
            Flux density |B|
          </LessonDockToggle>
          <LessonDockToggle pressed={showMesh} onChange={setShowMesh} disabled={layersOff}>
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
      </LessonDock>
    );
  };

  const renderViewerOverlay = (
    meshData: CurrentFieldData | IronSaturationFieldData | IronSaturationToothFieldData | IronSaturationSpmToothFieldData,
    pointLabels: Array<{ xMm: number; yMm: number; label: string; tone?: 'neutral' | 'north' | 'south'; showBadge?: boolean; textScale?: number }>,
    fluxRange?: { low: number; high: number },
  ) => (
    <MeshViewer
      meshData={meshData}
      embedded
      compactEmbedded
      toolbarMode="zoom-only"
      zoomControlsSlot={zoomSlot}
      showMeshEdges={showMesh}
      showFieldIntensity={showFluxDensity}
      fieldIntensityRange={fluxRange}
      smoothFieldIntensity
      fieldLinesVisible={showFieldLines}
      animateFieldArrows={showFieldLines}
      viewportPanEnabled={false}
      pointLabels={pointLabels}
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
  );

  const stepIndex = STEP_ORDER.indexOf(stepId) + 1;
  const meta = STEP_META[stepId];
  const goalCard = <LessonGoal step={stepIndex} total={STEP_ORDER.length} title={meta.title} detail={meta.detail} />;

  // ── Right Panel (Inspect / Live Measurements + Roadmap + Reference Terms) ──
  const bhCurve = activeRingRun?.data.bh_curve ?? [];
  const toothRatioFlux = toothLowRun && toothHighRun && Math.abs(toothLowRun.airgapFluxPerDepthWbPerM) > 1e-9
    ? Math.abs(toothHighRun.airgapFluxPerDepthWbPerM / toothLowRun.airgapFluxPerDepthWbPerM)
    : null;
  const toothRatioCurrent = toothLowRun && toothHighRun && toothLowRun.currentA > 0
    ? toothHighRun.currentA / toothLowRun.currentA
    : null;

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Readout"
      title={meta.label}
      summary={
        stepId === 'predict'
          ? 'Dot (⊙) and cross (⊗) are 2D slices of 3D copper wires.'
          : stepId === 'wire'
            ? 'In air, B = μ₀I / (2πr), strictly linear and weak.'
            : stepId === 'ring'
              ? 'Electrical steel amplifies B ~2,000×, then bends into saturation.'
              : stepId === 'tooth'
                ? 'Tooth tips saturate first: copper heat (I²R) outruns airgap flux.'
                : stepId === 'spm'
                  ? 'N42 magnet supplies baseline flux; coil pushes the shared tooth.'
                  : 'Connect ⊙/⊗, straight-wire scaling, and motor saturation.'
      }
      label="Live measurements and solved curves"
    >
      {stepId === 'predict' ? (
        <MetricGrid
          title="3D ↔ 2D Symbol Key"
          badge="Right-hand rule"
          items={[
            { label: '⊙ (Dot)', value: '+I Out', tone: 'amber' },
            { label: '⊗ (Cross)', value: '−I In', tone: 'blue' },
          ]}
        >
          <p className="mx-micro-note">
            Every stator slot on coilEM’s motor page shows a <strong>⊙</strong> or <strong>⊗</strong> inside a phase-colored ring (A amber, B emerald, C violet) so you can trace 3D winding loops on a 2D slice.
          </p>
        </MetricGrid>
      ) : null}

      {stepId === 'wire' ? (
        <>
          <MetricGrid
            title="Straight Wire in Air"
            badge="r = 15 mm"
            items={[
              { label: 'Bθ (15 mm)', value: activeWireRun ? formatSignedMilliT(activeWireRun.probeBT) : '…', tone: 'amber' },
              {
                label: 'Wrap',
                value: activeWireRun
                  ? (Math.abs(activeWireRun.currentA) < 0.01 ? 'None' : activeWireRun.currentA > 0 ? 'CCW ↺' : 'CW ↻')
                  : '…',
                tone: 'emerald',
              },
              { label: 'Peak |B|', value: activeWireRun?.data.metrics ? `${(activeWireRun.data.metrics.peak_b_t * 1e3).toFixed(2)} mT` : '…', tone: 'blue' },
            ]}
          >
            <WireFieldPlot runs={wireRuns} activeCurrentA={activeWireRun?.currentA ?? null} onSelect={setWireCurrentA} />
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} hint="Hover over the 2D wire FEA to verify B falls as 1/r." />
          <section className="mx-equation-card">
            <span>Ampère’s Law · Straight Wire</span>
            <code>B = μ₀ · I / (2π · r)</code>
            <p>Even +16 A in bare air gives only ~0.21 mT at 15 mm, thousands of times weaker than a real motor airgap.</p>
          </section>
        </>
      ) : null}

      {stepId === 'ring' ? (
        <>
          <MetricGrid
            title="M350-50A Steel Ring"
            badge={`${activeRingRun ? `${activeRingRun.currentA.toFixed(0)} A` : 'Solving…'}`}
            items={[
              { label: 'Mean B', value: activeRingRun ? `${activeRingRun.meanBT.toFixed(2)} T` : '…', tone: activeRingRun && activeRingRun.meanBT >= SATURATION_B_T ? 'red' : 'amber' },
              { label: 'Eff. μᵣ', value: activeRingRun ? `${Math.round(activeRingRun.effectiveMuRel).toLocaleString()}×` : '…', tone: 'emerald' },
              { label: 'Saturated', value: activeRingRun ? `${(activeRingRun.saturatedFraction * 100).toFixed(0)}%` : '…', tone: activeRingRun && activeRingRun.saturatedFraction > 0.25 ? 'red' : 'blue' },
            ]}
          >
            <BhCurvePlot runs={ringRuns} curve={bhCurve} activeCurrentA={activeRingRun?.currentA ?? null} onSelect={setRingCurrentA} />
            {activeRingRun ? (
              <div className="mx-bar-stack">
                <MetricBar label="Steel flux density B" sublabel="knee ≈ 1.5 T" valueText={`${activeRingRun.meanBT.toFixed(2)} T`} fraction={activeRingRun.meanBT / 2.0} tone={activeRingRun.meanBT >= SATURATION_B_T ? 'red' : 'amber'} />
                <MetricBar label="Effective permeability μᵣ" valueText={`${Math.round(activeRingRun.effectiveMuRel).toLocaleString()}× air`} fraction={Math.min(1, Math.log10(Math.max(1, activeRingRun.effectiveMuRel)) / 3.6)} tone="emerald" />
              </div>
            ) : null}
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} hint="Hover inside the steel ring (inner radius saturates first because H = I/2πr is highest there!)." />
          <section className="mx-equation-card">
            <span>Nonlinear Steel</span>
            <code>B = μ₀ · μᵣ(H) · H   (H = I / 2πr)</code>
            <p>Each mesh triangle sits on its own point of the B–H curve, so inner steel saturates before the outer wall.</p>
          </section>
        </>
      ) : null}

      {stepId === 'tooth' ? (
        <>
          <MetricGrid
            title="Wound Stator Tooth (400 turns)"
            badge={activeToothRun ? `${(activeToothRun.currentA * 400).toLocaleString()} A·t` : 'Solving…'}
            items={[
              { label: 'Tooth B', value: activeToothRun ? `${activeToothRun.toothMeanBT.toFixed(2)} T` : '…', tone: activeToothRun && activeToothRun.toothMeanBT >= SATURATION_B_T ? 'red' : 'amber' },
              { label: 'Airgap Φ/L', value: activeToothRun ? `${(Math.abs(activeToothRun.airgapFluxPerDepthWbPerM) * 1e3).toFixed(1)} mWb/m` : '…', tone: 'emerald' },
              { label: 'Saturated', value: activeToothRun ? `${(activeToothRun.toothSaturatedFraction * 100).toFixed(0)}%` : '…', tone: activeToothRun && activeToothRun.toothSaturatedFraction > 0.2 ? 'red' : 'blue' },
            ]}
          >
            <ToothFluxPlot runs={toothRuns} activeCurrentA={activeToothRun?.currentA ?? null} onSelect={setToothCurrentA} xMax={20} />
            {toothRatioCurrent !== null && toothRatioFlux !== null ? (
              <div className="mx-bar-stack">
                <MetricBar label="Copper heat (I²R)" sublabel={`${toothLowRun?.currentA}→${toothHighRun?.currentA} A`} valueText={`${Math.round(toothRatioCurrent ** 2)}×`} fraction={1} tone="red" />
                <MetricBar label="Airgap flux gain" sublabel="vs linear ideal" valueText={`${toothRatioFlux.toFixed(1)}× (not ${toothRatioCurrent.toFixed(0)}×)`} fraction={Math.min(1, toothRatioFlux / toothRatioCurrent)} tone="emerald" />
              </div>
            ) : null}
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} hint="Hover over the tooth tip & 2 mm airgap to inspect local |B|." />
        </>
      ) : null}

      {stepId === 'spm' ? (
        <>
          <MetricGrid
            title="SPM Pole + Wound Tooth"
            badge={activeSpmRun ? `${activeSpmRun.currentA.toFixed(0)} A + N42` : 'Solving…'}
            items={[
              { label: 'Tooth B', value: activeSpmRun ? `${activeSpmRun.toothMeanBT.toFixed(2)} T` : '…', tone: activeSpmRun && activeSpmRun.toothMeanBT >= SATURATION_B_T ? 'red' : 'amber' },
              { label: 'Airgap Φ/L', value: activeSpmRun ? `${(Math.abs(activeSpmRun.airgapFluxPerDepthWbPerM) * 1e3).toFixed(1)} mWb/m` : '…', tone: 'emerald' },
              { label: 'Saturated', value: activeSpmRun ? `${(activeSpmRun.toothSaturatedFraction * 100).toFixed(0)}%` : '…', tone: activeSpmRun && activeSpmRun.toothSaturatedFraction > 0.2 ? 'red' : 'blue' },
            ]}
          >
            <ToothFluxPlot runs={spmRuns} activeCurrentA={activeSpmRun?.currentA ?? null} onSelect={setSpmCurrentA} xMax={20} withMagnet />
            {spmBaseRun && spmHighRun ? (
              <div className="mx-bar-stack">
                <MetricBar
                  label="Magnet baseline (0 A)"
                  valueText={`${(Math.abs(spmBaseRun.airgapFluxPerDepthWbPerM) * 1e3).toFixed(1)} mWb/m`}
                  fraction={Math.abs(spmBaseRun.airgapFluxPerDepthWbPerM) / Math.max(Math.abs(spmHighRun.airgapFluxPerDepthWbPerM), 1e-6)}
                  tone="blue"
                />
                <MetricBar
                  label={`Magnet + ${spmHighRun.currentA} A coil`}
                  valueText={`${(Math.abs(spmHighRun.airgapFluxPerDepthWbPerM) * 1e3).toFixed(1)} mWb/m`}
                  fraction={1}
                  tone="emerald"
                />
              </div>
            ) : null}
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} hint="Hover over the N42 magnet, 2 mm airgap, and tooth tip." />
        </>
      ) : null}

      {stepId === 'check' ? (
        <MetricGrid
          title="Lesson 3 Summary"
          badge="Verified"
          items={[
            { label: 'Air law', value: 'B ∝ I / r', tone: 'blue' },
            { label: 'Steel knee', value: '~1.5–1.6 T', tone: 'amber' },
            { label: 'Heat cost', value: 'P ∝ I²', tone: 'red' },
          ]}
        >
          <p className="mx-micro-note">
            You proved all three pillars of motor electromagnetics with real 2D FEA: <strong>⊙/⊗</strong> current circulation, steel’s <strong>B–H knee</strong>, and why saturated teeth trade huge I²R heat for shrinking airgap flux.
          </p>
        </MetricGrid>
      ) : null}

      <section className="mx-motor-card">
        <span>Why Motors Care</span>
        <p>
          Stator coils (⊙/⊗ in slots) and rotor magnets share the same electrical steel teeth. Keeping tooth flux near (not buried past) the 1.6 T knee maximizes torque per watt.
        </p>
      </section>

      <details className="mx-terms-collapse">
        <summary>Reference · Terms ({TERMS.length})</summary>
        <dl className="mx-terms-list">
          {TERMS.map((t) => (
            <div key={t.term}>
              <dt>{t.term}</dt>
              <dd>{t.definition}</dd>
            </div>
          ))}
        </dl>
      </details>
    </LessonLabPanel>
  );

  // ── Center Stage ──
  const renderStage = () => {
    if (stepId === 'predict') {
      return (
        <LessonLabCanvas className="current-field-viewer">
          <LessonLabViewport
            label={predictView === '3d' ? 'Interactive 3D Wire Cutout · Predict B Wrap' : '3D Wire Cutout → 2D Slice & Motor Slots'}
            hint={predictView === '3d' ? 'Drag to orbit · white arrow & red + = conventional current I' : 'Toggle ⊙ / ⊗ to compare 3D current & 2D slots'}
            className={predictView === 'diagram' ? 'is-centered' : undefined}
          >
            {predictView === '3d' ? (
              <CurrentConductor3D currentA={previewSign === 'out' ? 8 : -8} previewOnly />
            ) : (
              <CurrentConventionDiagram
                sign={previewSign}
                onSignChange={setPreviewSign}
                prediction={dirPrediction}
              />
            )}
          </LessonLabViewport>
          <LessonDock
            tabs={[
              { id: 'diagram', label: '2D ↔ 3D Cutout' },
              { id: '3d', label: 'Interactive 3D Wire' },
            ]}
            tab={predictView}
            onTab={(id) => setPredictView(id as 'diagram' | '3d')}
            end={
              <button
                type="button"
                className="cf-dock-flip"
                onClick={() => setPreviewSign((s) => (s === 'out' ? 'in' : 'out'))}
              >
                Flip: {previewSign === 'out' ? '⊙ +I Out' : '⊗ −I In'}
              </button>
            }
          />
        </LessonLabCanvas>
      );
    }

    if (stepId === 'check') {
      return (
        <LessonLabViewport label={`Knowledge Check · ${QUIZ.length} questions`} className="is-scroll">
          <KnowledgeCheck questions={QUIZ} onPassedChange={setQuizPassed} />
        </LessonLabViewport>
      );
    }

    if (stepId === 'wire') {
      const showing2d = canvasView === '2d' || !activeWireRun;
      return (
        <LessonLabCanvas className="current-field-viewer">
          <LessonLabViewport
            label={activeWireRun ? `Straight Wire in Air · ${formatSignedAmps(activeWireRun.currentA)}` : 'Solving Straight Wire in Air…'}
            hint={busy ? 'Solving Magneto2D…' : showing2d ? '2D cross-section geometry (no FEA)' : canvasView === 'fea' ? 'Hover anywhere to probe |B|' : 'Drag to orbit · Scroll to zoom'}
            className={showing2d ? 'is-centered' : ''}
          >
            {showing2d ? (
              <LessonThreeGeometry2D mode="wire" currentA={activeWireRun?.currentA ?? wireCurrentA} />
            ) : canvasView === '3d' ? (
              <CurrentConductor3D currentA={activeWireRun.currentA} mode="air" />
            ) : (
              renderViewerOverlay(activeWireRun.data, [
                { xMm: 0, yMm: 0, label: activeWireRun.currentA === 0 ? '0 A' : activeWireRun.currentA > 0 ? `⊙ +${activeWireRun.currentA.toFixed(0)} A` : `⊗ ${activeWireRun.currentA.toFixed(0)} A`, tone: 'neutral' },
                { xMm: PROBE_RADIUS_MM, yMm: 0, label: 'probe 15 mm', tone: 'neutral' },
              ], { low: 0, high: 3e-3 })
            )}
          </LessonLabViewport>
          {renderFeaDock(Boolean(activeWireRun))}
        </LessonLabCanvas>
      );
    }

    if (stepId === 'ring') {
      const sat = Boolean(activeRingRun && activeRingRun.meanBT >= SATURATION_B_T);
      const showing2d = canvasView === '2d' || !activeRingRun;
      return (
        <LessonLabCanvas className="current-field-viewer">
          <LessonLabViewport
            label={activeRingRun ? `M350-50A Steel Ring · ${activeRingRun.currentA.toFixed(0)} A` : 'Solving M350-50A Steel Ring…'}
            hint={busy ? 'Solving nonlinear B–H iterations…' : showing2d ? '2D cross-section geometry (no FEA)' : canvasView === 'fea' ? 'Hover inside steel ring to probe local |B|' : 'Drag to orbit · Scroll to zoom'}
            className={showing2d ? 'is-centered' : ''}
          >
            {showing2d ? (
              <LessonThreeGeometry2D mode="ring" currentA={activeRingRun?.currentA ?? ringCurrentA} saturated={sat} />
            ) : canvasView === '3d' ? (
              <CurrentConductor3D currentA={activeRingRun.currentA} mode="iron-ring" saturated={sat} />
            ) : (
              renderViewerOverlay(activeRingRun.data, [
                { xMm: 0, yMm: 0, label: `⊙ ${activeRingRun.currentA.toFixed(0)} A`, tone: 'neutral' },
                { xMm: 17, yMm: 0, label: sat ? 'Steel · SATURATED' : 'M350 Steel', tone: sat ? 'north' : 'neutral' },
              ])
            )}
          </LessonLabViewport>
          {renderFeaDock(Boolean(activeRingRun))}
        </LessonLabCanvas>
      );
    }

    if (stepId === 'tooth') {
      const sat = Boolean(activeToothRun && activeToothRun.toothMeanBT >= SATURATION_B_T);
      const showing2d = canvasView === '2d' || !activeToothRun;
      return (
        <LessonLabCanvas className="current-field-viewer">
          <LessonLabViewport
            label={activeToothRun ? `Wound Motor Tooth (400 turns) · ${activeToothRun.currentA.toFixed(0)} A` : 'Solving Wound Motor Tooth…'}
            hint={busy ? 'Solving nonlinear stator tooth…' : showing2d ? '2D stator & rotor geometry (no FEA)' : canvasView === 'fea' ? 'Left slot ⊙ · Right slot ⊗ · Hover to probe |B|' : 'Drag to orbit · Scroll to zoom'}
            className={showing2d ? 'is-centered' : ''}
          >
            {showing2d ? (
              <LessonThreeGeometry2D mode="tooth" currentA={activeToothRun?.currentA ?? toothCurrentA} saturated={sat} />
            ) : canvasView === '3d' ? (
              <MotorTooth3D currentA={activeToothRun.currentA} rotorMode="steel" saturated={sat} />
            ) : (
              renderViewerOverlay(activeToothRun.data, [
                { xMm: -14.5, yMm: 5.5, label: '•', tone: 'neutral', textScale: 1.7 },
                { xMm: 14.5, yMm: 5.5, label: '×', tone: 'neutral', textScale: 1.7 },
                { xMm: 0, yMm: 4, label: sat ? 'TOOTH · SATURATED' : 'STEEL TOOTH', tone: sat ? 'north' : 'neutral', showBadge: false },
                { xMm: 0, yMm: -9, label: '2 mm airgap', tone: 'neutral', showBadge: false },
              ])
            )}
          </LessonLabViewport>
          {renderFeaDock(Boolean(activeToothRun))}
        </LessonLabCanvas>
      );
    }

    // stepId === 'spm'
    const spmSat = Boolean(activeSpmRun && activeSpmRun.toothMeanBT >= SATURATION_B_T);
    const showing2d = canvasView === '2d' || !activeSpmRun;
    return (
      <LessonLabCanvas className="current-field-viewer">
        <LessonLabViewport
          label={activeSpmRun ? `SPM Rotor Pole + Wound Tooth · ${activeSpmRun.currentA.toFixed(0)} A` : 'Solving SPM Pole + Tooth…'}
          hint={busy ? 'Solving N42 magnet + nonlinear steel…' : showing2d ? '2D stator tooth + N42 rotor magnet (no FEA)' : canvasView === 'fea' ? 'Hover N42 pole, airgap & tooth tip to probe |B|' : 'Drag to orbit · Scroll to zoom'}
          className={showing2d ? 'is-centered' : ''}
        >
          {showing2d ? (
            <LessonThreeGeometry2D mode="spm" currentA={activeSpmRun?.currentA ?? spmCurrentA} saturated={spmSat} />
          ) : canvasView === '3d' ? (
            <MotorTooth3D currentA={activeSpmRun.currentA} rotorMode="spm" saturated={spmSat} />
          ) : (
            renderViewerOverlay(activeSpmRun.data, [
              { xMm: -14.5, yMm: 5.5, label: '•', tone: 'neutral', textScale: 1.7 },
              { xMm: 14.5, yMm: 5.5, label: '×', tone: 'neutral', textScale: 1.7 },
              { xMm: 0, yMm: 4, label: spmSat ? 'TOOTH · SATURATED' : 'STEEL TOOTH', tone: spmSat ? 'north' : 'neutral', showBadge: false },
              { xMm: 0, yMm: -9, label: '2 mm airgap', tone: 'neutral', showBadge: false },
              { xMm: 0, yMm: -12.5, label: 'N42 · N', tone: 'north', showBadge: false },
            ])
          )}
        </LessonLabViewport>
        {renderFeaDock(Boolean(activeSpmRun))}
      </LessonLabCanvas>
    );
  };

  // ── Left Panel (Do) Footer & Body per Step ──
  const onRestart = React.useContext(LessonRestartContext);
  const renderFooter = () => {
    if (stepId === 'predict') {
      return (
        <LessonNextStep restart={false}>
          <button type="button" className="learning-primary-button" disabled={!dirPrediction} onClick={() => goStep('wire')}>
            {dirPrediction ? 'Next: Wire in Air (FEA) →' : 'Pick 1–3 above ↑'}
          </button>
          <div className="lesson-lab-next-row">
            <LessonLink onClick={onBackToCatalog}>← All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    if (stepId === 'wire') {
      const nextPreset = !wireHasNeg ? -8 : !wireDoubled ? 16 : null;
      return (
        <LessonNextStep restart={false}>
          {wireFlipped && wireDoubled ? (
            <button type="button" className="learning-primary-button" onClick={() => goStep('ring')}>
              Next: Wrap Wire in Steel →
            </button>
          ) : (
            <button type="button" className="learning-primary-button" disabled={busy} onClick={() => { if (nextPreset !== null) setWireCurrentA(nextPreset); }}>
              {busy ? 'Solving…' : `Try ${formatSignedAmps(nextPreset ?? -8)} →`}
            </button>
          )}
          <div className="lesson-lab-next-row">
            <LessonLink variant="back" onClick={() => goStep('predict')}>← Convention</LessonLink>
            <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    if (stepId === 'ring') {
      const ready = ringPrediction !== null && ringHasLow && ringHasHigh;
      const nextI = !ringHasLow ? 10 : !ringHasKnee ? 100 : !ringHasHigh ? 800 : null;
      return (
        <LessonNextStep restart={false}>
          {ready ? (
            <button type="button" className="learning-primary-button" onClick={() => goStep('tooth')}>
              Next: Wound Motor Tooth →
            </button>
          ) : (
            <button
              type="button"
              className="learning-primary-button"
              disabled={busy || !ringPrediction}
              onClick={() => { if (nextI !== null) setRingCurrentA(nextI); }}
            >
              {busy ? 'Solving nonlinear B–H…' : !ringPrediction ? 'Pick prediction above ↑' : `Solve ${nextI} A →`}
            </button>
          )}
          <div className="lesson-lab-next-row">
            <LessonLink variant="back" onClick={() => goStep('wire')}>← Wire in Air</LessonLink>
            <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    if (stepId === 'tooth') {
      const ready = toothPrediction !== null && toothHasLow && toothHasHigh;
      const nextI = !toothHasLow ? 1 : !toothHasHigh ? 20 : null;
      return (
        <LessonNextStep restart={false}>
          {ready ? (
            <button type="button" className="learning-primary-button" onClick={() => goStep('spm')}>
              Next: Add N42 Rotor Magnet →
            </button>
          ) : (
            <button
              type="button"
              className="learning-primary-button"
              disabled={busy || !toothPrediction}
              onClick={() => { if (nextI !== null) setToothCurrentA(nextI); }}
            >
              {busy ? 'Solving motor tooth…' : !toothPrediction ? 'Pick prediction above ↑' : `Solve ${nextI} A →`}
            </button>
          )}
          <div className="lesson-lab-next-row">
            <LessonLink variant="back" onClick={() => goStep('ring')}>← Steel Ring</LessonLink>
            <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    if (stepId === 'spm') {
      const ready = spmPrediction !== null && spmHasBase && spmHasHigh;
      const nextI = !spmHasBase ? 0 : !spmHasHigh ? 20 : null;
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
              disabled={busy || !spmPrediction}
              onClick={() => { if (nextI !== null) setSpmCurrentA(nextI); }}
            >
              {busy ? 'Solving SPM tooth…' : !spmPrediction ? 'Pick prediction above ↑' : nextI === 0 ? 'Solve 0 A Baseline →' : 'Solve 20 A Peak →'}
            </button>
          )}
          <div className="lesson-lab-next-row">
            <LessonLink variant="back" onClick={() => goStep('tooth')}>← Motor Tooth</LessonLink>
            <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
            {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
          </div>
        </LessonNextStep>
      );
    }

    return (
      <LessonNextStep restart={false}>
        {quizPassed || lessonComplete ? (
          <a className="learning-primary-button" href="/tutorials/field-force">
            Next: Turn Field into Force →
          </a>
        ) : (
          <button type="button" className="learning-primary-button" disabled>
            Complete check →
          </button>
        )}
        <div className="lesson-lab-next-row">
          <LessonLink variant="back" onClick={() => goStep('spm')}>← SPM Pole</LessonLink>
          <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
          {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
        </div>
      </LessonNextStep>
    );
  };

  return (
    <LessonLab className="current-field-lab mx-lab">
      <LessonLabPanel
        goal={goalCard}
        side="do"
        kicker="Lesson 3"
        title={meta.title}
        label="Lesson 3 experiment controls"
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
                label: 'Predict: B wrap around ⊙ +I',
                status: dirPrediction ? 'done' : 'active',
                summary: dirPrediction === 'ccw' ? 'Counterclockwise ✓' : dirPrediction === 'cw' ? 'Clockwise' : dirPrediction === 'radial' ? 'Radially outward' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Current flows out of the screen (⊙ +I). Which way does B wrap?</LessonQuestion>
                    <LessonChoices
                      label="Current field direction prediction"
                      value={dirPrediction}
                      onChange={(val) => { setPreviewSign('out'); setDirPrediction(val); }}
                      correctId={dirPrediction !== null ? 'ccw' : undefined}
                      options={[
                        { id: 'cw', label: 'Clockwise', detail: 'Loops wrap clockwise around the wire.' },
                        { id: 'ccw', label: 'Counterclockwise', detail: 'Loops wrap counterclockwise around the wire.' },
                        { id: 'radial', label: 'Radially outward', detail: 'Spreads outward like electric charge.' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'rule',
                label: 'Right-hand rule takeaway',
                status: dirPrediction ? 'done' : 'locked',
                summary: dirPrediction ? 'Thumb ⊙ +I → CCW ↺' : undefined,
                content: (
                  <div className={`mx-verdict is-${dirPrediction === 'ccw' ? 'good' : 'warn'}`} role="status">
                    <strong>{dirPrediction === 'ccw' ? 'Spot on ✓: counterclockwise (CCW)' : 'Right-hand rule → counterclockwise (CCW)'}</strong>
                    <span>Point your right thumb out of the screen along ⊙ (+I); your fingers curl CCW.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'wire' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={scalePrediction === null ? 'predict' : !(wireFlipped && wireDoubled) ? 'controls' : 'result'}
            items={[
              {
                id: 'predict',
                label: 'Predict: double current (+8 → +16 A)',
                status: scalePrediction !== null ? 'done' : 'active',
                summary: scalePrediction === 'double' ? 'B doubles ✓' : scalePrediction === 'same' ? 'B stays same' : scalePrediction === 'half' ? 'B halves' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Double current from +8 A to +16 A in bare air. What happens to B?</LessonQuestion>
                    <LessonChoices
                      label="Wire scaling prediction"
                      value={scalePrediction}
                      onChange={setScalePrediction}
                      correctId={scalePrediction !== null ? 'double' : undefined}
                      options={[
                        { id: 'same', label: 'B stays the same' },
                        { id: 'half', label: 'B halves' },
                        { id: 'double', label: 'B doubles cleanly (linear in air)' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'controls',
                label: 'Sweep conductor current I',
                status: wireFlipped && wireDoubled ? 'done' : scalePrediction !== null ? 'active' : 'locked',
                summary: scalePrediction !== null ? `${formatSignedAmps(wireCurrentA)} (${wireCurrentA >= 0 ? '⊙' : '⊗'})` : undefined,
                content: (
                  <section className="mx-controls-card" aria-label="Wire current controls">
                    <div className="mx-controls-head">
                      <span>Conductor current I</span>
                      <strong>{formatSignedAmps(wireCurrentA)} ({wireCurrentA >= 0 ? '⊙' : '⊗'})</strong>
                    </div>
                    <PresetRow
                      label="Wire current presets"
                      options={[
                        { id: 'n16', label: '−16 A', active: wireCurrentA === -16, onClick: () => setWireCurrentA(-16) },
                        { id: 'n8', label: '−8 A (Flip)', active: wireCurrentA === -8, onClick: () => setWireCurrentA(-8) },
                        { id: 'p8', label: '+8 A', active: wireCurrentA === 8, onClick: () => setWireCurrentA(8) },
                        { id: 'p16', label: '+16 A (2×)', active: wireCurrentA === 16, onClick: () => setWireCurrentA(16) },
                      ]}
                    />
                    <Slider label="Current I" unit="A" value={wireCurrentA} min={-16} max={16} step={2} onChange={setWireCurrentA} digits={0} />
                    <div className="cf-checklist">
                      <div className={wireFlipped ? 'is-done' : ''}><span>{wireFlipped ? '✓' : '1'}</span><strong>Flip sign (+A &amp; −A) to reverse B</strong></div>
                      <div className={wireDoubled ? 'is-done' : ''}><span>{wireDoubled ? '✓' : '2'}</span><strong>Double current to verify B ∝ I</strong></div>
                    </div>
                  </section>
                ),
              },
              {
                id: 'result',
                label: 'Bare air is linear (but weak)',
                status: wireFlipped && wireDoubled ? 'done' : 'locked',
                summary: wireFlipped && wireDoubled ? 'B ∝ I · ~0.21 mT at 16 A' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>Verified ✓: sign flips B, 2× I doubles B</strong>
                    <span>Bare air is perfectly linear, but very weak (~0.21 mT at 16 A). Next: add M350 steel!</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'ring' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={ringPrediction === null ? 'predict' : !(ringHasLow && ringHasHigh) ? 'controls' : 'result'}
            items={[
              {
                id: 'predict',
                label: 'Predict: M350 steel at 10 → 800 A',
                status: ringPrediction !== null ? 'done' : 'active',
                summary: ringPrediction === 'knee' ? 'Bends into plateau ✓' : ringPrediction === 'linear' ? 'Linear forever' : ringPrediction === 'zero' ? 'Drops to zero' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Wrap an M350 steel ring around the wire. As I climbs 10 → 800 A, what happens to B?</LessonQuestion>
                    <LessonChoices
                      label="Steel saturation prediction"
                      value={ringPrediction}
                      onChange={setRingPrediction}
                      correctId={ringPrediction !== null ? 'knee' : undefined}
                      options={[
                        { id: 'linear', label: 'B keeps scaling linearly forever' },
                        { id: 'knee', label: 'B surges early, then bends into a plateau (saturation)' },
                        { id: 'zero', label: 'B drops back to zero at high current' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'controls',
                label: 'Sweep M350 steel ring current',
                status: ringHasLow && ringHasHigh ? 'done' : ringPrediction !== null ? 'active' : 'locked',
                summary: ringPrediction !== null ? `${ringCurrentA.toFixed(0)} A` : undefined,
                content: (
                  <section className="mx-controls-card" aria-label="Steel ring current controls">
                    <div className="mx-controls-head">
                      <span>Wire inside M350 ring</span>
                      <strong>{ringCurrentA.toFixed(0)} A</strong>
                    </div>
                    <PresetRow
                      label="Steel ring presets"
                      options={[
                        { id: 'low', label: '10 A (Linear)', active: ringCurrentA === 10, onClick: () => setRingCurrentA(10) },
                        { id: 'knee', label: '100 A (Knee)', active: ringCurrentA === 100, onClick: () => setRingCurrentA(100) },
                        { id: 'sat', label: '800 A (Saturated)', active: ringCurrentA === 800, onClick: () => setRingCurrentA(800) },
                      ]}
                    />
                    <Slider label="Current I" unit="A" value={ringCurrentA} min={10} max={800} step={10} onChange={setRingCurrentA} digits={0} />
                    <div className="cf-checklist">
          <div className={ringHasLow ? 'is-done' : ''}><span>{ringHasLow ? '✓' : '1'}</span><strong>10 A · High μᵣ below knee</strong></div>
          <div className={ringHasKnee ? 'is-done' : ''}><span>{ringHasKnee ? '✓' : '2'}</span><strong>100 A · Reach ~1.5 T knee</strong></div>
          <div className={ringHasHigh ? 'is-done' : ''}><span>{ringHasHigh ? '✓' : '3'}</span><strong>800 A · Deep saturation (μᵣ collapses)</strong></div>
                    </div>
                  </section>
                ),
              },
              {
                id: 'result',
                label: 'M350 B–H saturation knee',
                status: ringHasLow && ringHasHigh ? 'done' : 'locked',
                summary: ringHasLow && ringHasHigh ? 'μᵣ collapses past ~1.5 T' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>Permeability collapsed past ~1.5 T!</strong>
                    <span>Steel multiplies B early, then saturates into a knee. Click step 2 to compare any current.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'tooth' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={toothPrediction === null ? 'predict' : !(toothHasLow && toothHasHigh) ? 'controls' : 'result'}
            items={[
              {
                id: 'predict',
                label: 'Predict: 20× current → 400× heat',
                status: toothPrediction !== null ? 'done' : 'active',
                summary: toothPrediction === 'saturates' ? 'Tooth saturates (< 20×) ✓' : toothPrediction === 'linear20' ? 'Linear 20× flux' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Push coil current 20× higher (1 → 20 A): heat jumps 400×. Does airgap flux jump 20×?</LessonQuestion>
                    <LessonChoices
                      label="Motor tooth saturation prediction"
                      value={toothPrediction}
                      onChange={setToothPrediction}
                      correctId={toothPrediction !== null ? 'saturates' : undefined}
                      options={[
              { id: 'saturates', label: 'No: tooth saturates, so flux gains far less than 20×' },
              { id: 'linear20', label: 'Yes: 20× current always gives 20× flux' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'controls',
                label: 'Sweep 400-turn tooth coil',
                status: toothHasLow && toothHasHigh ? 'done' : toothPrediction !== null ? 'active' : 'locked',
                summary: toothPrediction !== null ? `${toothCurrentA} A (${(toothCurrentA * 400).toLocaleString()} A·t)` : undefined,
                content: (
                  <section className="mx-controls-card" aria-label="Motor tooth controls">
                    <div className="mx-controls-head">
                      <span>400-turn tooth coil</span>
                      <strong>{toothCurrentA} A ({(toothCurrentA * 400).toLocaleString()} A·t)</strong>
                    </div>
                    <PresetRow
                      label="Tooth presets"
                      options={[
                        { id: 't1', label: '1 A (Linear)', active: toothCurrentA === 1, onClick: () => setToothCurrentA(1) },
                        { id: 't6', label: '6 A (Knee)', active: toothCurrentA === 6, onClick: () => setToothCurrentA(6) },
                        { id: 't20', label: '20 A (Saturated)', active: toothCurrentA === 20, onClick: () => setToothCurrentA(20) },
                      ]}
                    />
                    <Slider label="Coil current" unit="A" value={toothCurrentA} min={1} max={20} step={1} onChange={setToothCurrentA} digits={0} />
                    <div className="cf-checklist">
                      <div className={toothHasLow ? 'is-done' : ''}><span>{toothHasLow ? '✓' : '1'}</span><strong>Solve 1 A (below knee)</strong></div>
                      <div className={toothHasHigh ? 'is-done' : ''}><span>{toothHasHigh ? '✓' : '2'}</span><strong>Solve 20 A (saturated · 400× heat)</strong></div>
                    </div>
                  </section>
                ),
              },
              {
                id: 'result',
                label: 'Heat vs. tooth saturation',
                status: toothHasLow && toothHasHigh ? 'done' : 'locked',
                summary: toothHasLow && toothHasHigh ? '400× heat for far less than 20× Φ' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>400× copper heat for far less than 20× flux!</strong>
                    <span>Saturated stator teeth trade massive I²R loss for tiny airgap flux gains.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : null}

        {stepId === 'spm' ? (
          <LessonAccordion
            resetKey={stepId}
            recommendedId={spmPrediction === null ? 'predict' : !(spmHasBase && spmHasHigh) ? 'controls' : 'result'}
            items={[
              {
                id: 'predict',
                label: 'Predict: N42 rotor pole at 0 A',
                status: spmPrediction !== null ? 'done' : 'active',
                summary: spmPrediction === 'baseline' ? 'Strong magnet baseline ✓' : spmPrediction === 'zero' ? 'Zero airgap flux' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">Put an N42 magnet on the rotor at 0 A coil current. What is the airgap flux?</LessonQuestion>
                    <LessonChoices
                      label="SPM baseline prediction"
                      value={spmPrediction}
                      onChange={setSpmPrediction}
                      correctId={spmPrediction !== null ? 'baseline' : undefined}
                      options={[
              { id: 'zero', label: 'Zero: no coil current means no airgap flux' },
              { id: 'baseline', label: 'Already strong: N42 magnet drives baseline flux' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'controls',
                label: 'Compare 0 A baseline vs. 20 A burst',
                status: spmHasBase && spmHasHigh ? 'done' : spmPrediction !== null ? 'active' : 'locked',
                summary: spmPrediction !== null ? `${spmCurrentA} A + N42` : undefined,
                content: (
                  <section className="mx-controls-card" aria-label="SPM tooth controls">
                    <div className="mx-controls-head">
                      <span>N42 pole + 400-turn coil</span>
                      <strong>{spmCurrentA} A ({(spmCurrentA * 400).toLocaleString()} A·t)</strong>
                    </div>
                    <PresetRow
                      label="SPM presets"
                      options={[
                        { id: 's0', label: '0 A (Magnet)', active: spmCurrentA === 0, onClick: () => setSpmCurrentA(0) },
                        { id: 's8', label: '8 A (Assist)', active: spmCurrentA === 8, onClick: () => setSpmCurrentA(8) },
                        { id: 's20', label: '20 A (Peak)', active: spmCurrentA === 20, onClick: () => setSpmCurrentA(20) },
                      ]}
                    />
                    <Slider label="Coil current" unit="A" value={spmCurrentA} min={0} max={20} step={1} onChange={setSpmCurrentA} digits={0} />
                    <div className="cf-checklist">
          <div className={spmHasBase ? 'is-done' : ''}><span>{spmHasBase ? '✓' : '1'}</span><strong>0 A · N42 magnet baseline</strong></div>
          <div className={spmHasHigh ? 'is-done' : ''}><span>{spmHasHigh ? '✓' : '2'}</span><strong>20 A · Push shared tooth to saturation</strong></div>
                    </div>
                  </section>
                ),
              },
              {
                id: 'result',
                label: 'Magnet baseline + coil saturation',
                status: spmHasBase && spmHasHigh ? 'done' : 'locked',
                summary: spmHasBase && spmHasHigh ? 'Shared tooth starts partway up B–H' : undefined,
                content: (
                  <div className="mx-verdict is-good" role="status">
                    <strong>Magnet sets baseline · coil pushes into saturation</strong>
                    <span>The shared steel tooth already starts partway up the B–H curve at 0 A.</span>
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
                    Answer all {QUIZ.length} questions on the stage from the FEA curves you measured.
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
