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
import { PENDING, Readout, fmtKt, fmtKv, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3LimitBar,
  Ch3RecapBridge,
  Ch3Verdict,
  DatasheetCompareBoard,
  SlotFillZoomSvg,
  StallArmBanner,
  WyeDeltaSchematicSvg,
} from './motorConstantsVisuals';
import { KT_KV_PRODUCT } from './motorConstantsLab';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type { MotorConstantsGeometryData, MotorConstantsLessonData } from './lessonSolveTypes';
import {
  BASE_TURNS, COPPER_FILLS, CORRECT_FILL_PREDICTION, CORRECT_HEAT_PREDICTION, CORRECT_KM_PREDICTION,
  CORRECT_MOTOR_CHOICE, DOUBLE_CURRENT_A, HIGH_FILL, HOLD_CURRENT_A, JOINT, LOW_FILL, REWOUND_TURNS,
  STANDARD_FILL,
  chooseComplete, completedKmLabProgress, copperComplete, copperLossW, createKmLabProgress,
  heatToHoldW, holdComplete, kmFromDatasheet, kmLabReducer, motorConstantKm, readStoredAfterCopper,
  readStoredKmProgress, solvesOnShow, terminalConstants, windingComplete,
} from './motorConstantKmLab';
import type { FillPrediction, HeatPrediction, KmPrediction, MotorChoice } from './motorConstantKmLab';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { MotorCanvas, NO_CANVAS_OVERLAYS } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import { formatResistance, readWindingResistance } from '../../public/windingResistance';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonThirteenMotorConstantKmProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then two more that follow the last one. */
type AfterCopper = 'job' | 'check';
type Panel = LearningLessonStage | AfterCopper;
type CanvasView = 'motor' | '3d' | 'heat' | 'windings' | 'copper' | 'job';

const LESSON_ID = 'motor-constant-km';

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Hold', title: 'Meet Km: torque for the heat', summary: 'Kv sets speed and Kt sets torque per amp; Km measures how much torque a motor holds for its copper heat.' },
  { id: 'mesh', label: 'Winding', title: 'Rewind it: does the heat change?', summary: 'A rewind changes the volts and amps a motor asks for. See what it does to the heat.' },
  { id: 'solve', label: 'Copper', title: 'Pack the slot with copper', summary: 'Keep all 36 turns, but wind them with thicker wire gauge so more of the slot is copper instead of air.' },
  { id: 'job', label: 'Choose', title: 'Choose a motor for a joint', summary: `Two datasheets. A small sealed joint must hold ${JOINT.holdTorqueNm} N·m without making more than ${JOINT.heatLimitW} W of heat.` },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All four lab exercises are complete.' },
];

const HEAT_OPTIONS: ReadonlyArray<{ id: HeatPrediction; label: string }> = [
  { id: 'double', label: 'Double' },
  { id: 'quadruple', label: 'Four times' },
  { id: 'same', label: 'The same' },
];
const KM_OPTIONS: ReadonlyArray<{ id: KmPrediction; label: string }> = [
  { id: 'half', label: 'Half: it needs twice the current' },
  { id: 'same', label: 'The same' },
  { id: 'double', label: 'Double: it has a quarter of the resistance' },
];
const FILL_OPTIONS: ReadonlyArray<{ id: FillPrediction; label: string }> = [
  { id: 'double', label: 'It doubles' },
  { id: 'root-two', label: 'It rises about 1.4 times (√2)' },
  { id: 'same', label: 'It stays the same: the torque has not changed' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Holding, or stall', definition: 'Pushing without moving. The shaft does no work, so all the electricity going in becomes heat. A robot joint spends much of its life doing this.' },
  { term: 'Copper heat', definition: 'The heat made by current flowing through the copper wire, in watts (W). For the three windings of this motor: 3 × current × current × the resistance of one winding, with the rms current.' },
  { term: 'Km, the motor constant', definition: 'Torque ÷ √(copper heat), in N·m/√W. The torque a motor holds on 1 W of heat. A bigger Km means less heat for the same load.' },
  { term: 'Resistance, lead to lead', definition: 'What a meter reads between any two of the motor’s three wires. Datasheets print this one. In wye it is two windings in a row: twice the resistance of one.' },
  { term: 'Wye and delta', definition: 'Two ways to join the three windings. Wye joins one end of each at a center point; delta joins them end to end in a ring.' },
  { term: 'Copper fill', definition: 'How much of the slot is actually copper; the rest is insulation and gaps between wires. At the same turn count, higher fill means thicker wire gauge (or tighter packing / rectangular wire) with less wasted air. Hand-wound motors reach about 30–45%; machine or hairpin windings reach 60%+.' },
  { term: 'Kv and Kt', definition: 'From Lesson 10. Kv: how fast the motor spins per volt. Kt: how much torque it makes per amp.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'km-predicts-heat',
    prompt: 'A joint motor has Km = 0.5 N·m/√W. How much heat does it make holding 2 N·m?',
    options: ['4 W', '16 W', '1 W'],
    correctIndex: 1,
    explanation: 'Heat = (load ÷ Km)² = (2 ÷ 0.5)² = 4² = 16 W. Check it the other way: on 16 W it holds 0.5 × √16 = 2 N·m.',
  },
  {
    id: 'km-unchanged',
    prompt: 'Which of these changes a motor’s Km?',
    options: [
      'Rewinding it for half the Kv.',
      'Reconnecting it from wye to delta.',
      'Winding the same slots with more copper.',
    ],
    correctIndex: 2,
    explanation: 'Rewinding and reconnecting only reshape the same copper: they trade volts for amps and leave the heat alone. More copper means less resistance, so less heat for the same torque.',
  },
  {
    id: 'km-from-datasheet',
    prompt: 'A datasheet gives Kt = 0.10 N·m per rms amp and 0.15 Ω lead to lead. What is Km?',
    options: ['About 0.21 N·m/√W', 'About 0.67 N·m/√W', 'It needs the Kv as well'],
    correctIndex: 0,
    explanation: 'Km = Kt ÷ √(1.5 × R) = 0.10 ÷ √0.225 ≈ 0.21. Kt gives the torque and the resistance gives the heat. Kv is not needed.',
  },
];

const fmtHeat = (watts: number) => `${watts.toFixed(watts < 10 ? 2 : 1)} W`;
const fmtKm = (km: number) => `${km.toFixed(3)} N·m/√W`;
const fmtFill = (fill: number) => `${Math.round(fill * 100)}%`;
const solveKey = (turns: number, amps: number) => `${turns}:${amps}`;
const designKey = (turns: number, fill: number) => `${turns}:${fill}`;

/** Heat against torque: the measured points and the curve Km draws through them. */
function HeatCurve({ km, points, limitTorque }: {
  km: number;
  points: ReadonlyArray<{ torque: number; heat: number }>;
  /** The curve is drawn only as far as has been measured. */
  limitTorque: number;
}) {
  const W = 440;
  const H = 250;
  const left = 58;
  const right = W - 26;
  const top = 22;
  const bottom = H - 36;
  // One fixed axis: room for twice the first load, so the second point does not rescale it.
  const xMax = points[0].torque * 2.3;
  const yMax = heatToHoldW(xMax / 1.15, km);
  const x = (value: number) => left + (value / xMax) * (right - left);
  const y = (value: number) => bottom - (Math.min(value, yMax) / yMax) * (bottom - top);
  const steps = 40;
  const curve = Array.from({ length: steps + 1 }, (_, index) => {
    const torque = (limitTorque / steps) * index;
    return `${index === 0 ? 'M' : 'L'} ${x(torque).toFixed(1)} ${y(heatToHoldW(torque, km)).toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="bemf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Copper heat against the torque held">
      <line x1={left} y1={bottom} x2={right} y2={bottom} className="bemf-chart-grid" />
      <line x1={left} y1={top} x2={left} y2={bottom} className="bemf-chart-grid" />
      {[0.25, 0.5, 0.75, 1].map((fraction) => (
        <line key={fraction} x1={x(xMax * fraction)} y1={top} x2={x(xMax * fraction)} y2={bottom} className="bemf-chart-grid is-muted" />
      ))}
      <path d={curve} fill="none" className="mc-chart-slope" />
      {points.map((point) => (
        <g key={point.torque}>
          <circle cx={x(point.torque)} cy={y(point.heat)} r="6" className="bemf-chart-marker" />
          {/* The curve bends up to the right: a label in the right half sits up and to the left of its point. */}
          <text
            x={x(point.torque) + (point.torque > xMax / 2 ? -12 : 10)}
            y={y(point.heat) + (point.torque > xMax / 2 ? -8 : 14)}
            textAnchor={point.torque > xMax / 2 ? 'end' : 'start'}
            className="bemf-chart-label is-live"
          >
            {fmtHeat(point.heat)} at {fmtTorque(point.torque)}
          </text>
        </g>
      ))}
      <text x={left + 8} y={top + 12} className="bemf-chart-label">heat = (torque ÷ Km)²</text>
      <text x={left} y={H - 10} className="bemf-chart-axis">0 N·m</text>
      <text x={right} y={H - 10} textAnchor="end" className="bemf-chart-axis">{fmtTorque(xMax)}</text>
      <text x={left - 8} y={top + 10} textAnchor="end" className="bemf-chart-axis">{Math.round(yMax)} W</text>
    </svg>
  );
}

export const LearningLessonThirteenMotorConstantKm: React.FC<LearningLessonThirteenMotorConstantKmProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(kmLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedKmLabProgress()
      : readStoredKmProgress(readLessonSession(LESSON_ID).labProgress) ?? createKmLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  /** The step after Copper the student was on: the stored stage alone cannot tell Choose from Check. */
  const storedAfterRef = React.useRef(readStoredAfterCopper(readLessonSession(LESSON_ID).afterCopper));

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterCopper, setAfterCopper] = React.useState<AfterCopper | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterCopper', afterCopper); }, [afterCopper]);
  const [designs, setDesigns] = React.useState<Record<string, MotorConstantsGeometryData>>({});
  const [solves, setSolves] = React.useState<Record<string, MotorConstantsLessonData>>({});
  /** Solves a button has asked for, in order; one runs at a time. */
  const [queue, setQueue] = React.useState<Array<[number, number]>>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shownFill, setShownFill] = React.useState<number>(STANDARD_FILL);
  const [connection, setConnection] = React.useState<'wye' | 'delta'>('wye');
  const [canvasView, setCanvasView] = React.useState<CanvasView>('motor');
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeDockSlot, setThreeDockSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeResetSignal, setThreeResetSignal] = React.useState(0);
  const [knowledgePassed, setKnowledgePassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const checkRef = React.useRef<HTMLDivElement | null>(null);
  const mountedRef = React.useRef(true);
  const inFlightRef = React.useRef(false);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const holdDone = holdComplete(progress);
  const windingDone = windingComplete(progress);
  const copperDone = copperComplete(progress);
  const labDone = chooseComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !holdDone ? 'design'
    : !windingDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterCopper === null || !copperDone ? lessonStage
    : afterCopper === 'check' && labDone ? 'check' : 'job';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  // The windings the lesson reads resistance from: each fill of the standard
  // winding, the rewind, and the rewind wound full for the last exercise.
  React.useEffect(() => {
    let cancelled = false;
    const wanted: Array<[number, number]> = [
      ...COPPER_FILLS.map((fill) => [BASE_TURNS, fill] as [number, number]),
      [REWOUND_TURNS, STANDARD_FILL],
      [REWOUND_TURNS, HIGH_FILL],
    ];
    wanted.forEach(([turns, fill]) => {
      solveClient.fetchMotorConstantsGeometry('inrunner', turns, fill).then((data) => {
        if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [designKey(turns, fill)]: data }));
      }).catch(() => { /* The readings then stay blank. */ });
    });
    return () => { cancelled = true; };
  }, [solveClient]);
  const resistance = (turns: number, fill: number) => (
    readWindingResistance(designs[designKey(turns, fill)]?.geometry.metadata.winding_resistance)?.phase_resistance_ohm ?? null
  );
  const baseR = resistance(BASE_TURNS, STANDARD_FILL);
  const rewoundR = resistance(REWOUND_TURNS, STANDARD_FILL);

  // Readings follow the checkpoints, not the solves in hand.
  const solved = (turns: number, amps: number) => solves[solveKey(turns, amps)]?.avg_torque_Nm ?? null;
  const torqueHold = progress.held ? solved(BASE_TURNS, HOLD_CURRENT_A) : null;
  const torqueDouble = progress.heldDouble ? solved(BASE_TURNS, DOUBLE_CURRENT_A) : null;
  const torqueRewound = progress.rewoundHeld ? solved(REWOUND_TURNS, DOUBLE_CURRENT_A) : null;
  const heatHold = baseR === null ? null : copperLossW(HOLD_CURRENT_A, baseR);
  const heatDouble = baseR === null ? null : copperLossW(DOUBLE_CURRENT_A, baseR);
  const heatRewound = rewoundR === null ? null : copperLossW(DOUBLE_CURRENT_A, rewoundR);
  const km = torqueHold !== null && heatHold !== null ? motorConstantKm(torqueHold, heatHold) : null;
  const kmDouble = torqueDouble !== null && heatDouble !== null ? motorConstantKm(torqueDouble, heatDouble) : null;
  const kmRewound = torqueRewound !== null && heatRewound !== null ? motorConstantKm(torqueRewound, heatRewound) : null;
  const ktBase = torqueHold === null ? null : torqueHold / HOLD_CURRENT_A;
  const ktRewound = torqueRewound === null ? null : torqueRewound / DOUBLE_CURRENT_A;

  // A reopened lesson asks again only for the earned solves the step on show reads.
  const needed = solvesOnShow(panel, progress);
  const next = [...queue, ...needed].find(([turns, amps]) => !solves[solveKey(turns, amps)]) ?? null;
  const nextKey = next ? solveKey(...next) : null;
  React.useEffect(() => {
    // The ref holds across development mode's double mount, where state has not yet updated.
    if (!next || solving !== null || solveError !== null || inFlightRef.current) return;
    const [turns, amps] = next;
    const key = solveKey(turns, amps);
    inFlightRef.current = true;
    setSolving(key);
    solveClient.fetchMotorConstantsSolve(amps, 'inrunner', turns).then((data) => {
      if (mountedRef.current) setSolves((current) => ({ ...current, [key]: data }));
    }).catch((error: unknown) => {
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The solve did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextKey, solveClient, solveError, solving]);

  // A button's checkpoint is earned when the solve it asked for is in.
  const asked = (turns: number, amps: number) => queue.some(([queuedTurns, queuedAmps]) => queuedTurns === turns && queuedAmps === amps);
  const inHand = (turns: number, amps: number) => Boolean(solves[solveKey(turns, amps)]);
  const holdAsked = asked(BASE_TURNS, HOLD_CURRENT_A);
  const doubleAsked = asked(BASE_TURNS, DOUBLE_CURRENT_A);
  const rewoundAsked = asked(REWOUND_TURNS, DOUBLE_CURRENT_A);
  const holdIn = holdAsked && inHand(BASE_TURNS, HOLD_CURRENT_A);
  const doubleIn = doubleAsked && inHand(BASE_TURNS, DOUBLE_CURRENT_A);
  const rewoundIn = rewoundAsked && inHand(REWOUND_TURNS, DOUBLE_CURRENT_A);
  React.useEffect(() => {
    if (holdIn) {
      dispatch({ type: 'held' });
      // The first reading opens the chart it belongs on.
      setCanvasView((view) => (view === 'motor' ? 'heat' : view));
    }
    if (doubleIn) dispatch({ type: 'held-double' });
    if (rewoundIn) dispatch({ type: 'rewound-held' });
  }, [doubleIn, holdIn, rewoundIn]);
  const ask = (turns: number, amps: number) => {
    setSolveError(null);
    setQueue((current) => [...current, [turns, amps]]);
  };
  const waiting = (holdAsked && !progress.held) || (doubleAsked && !progress.heldDouble) || (rewoundAsked && !progress.rewoundHeld);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'job' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterCopper(after);
    setCanvasView(nextPanel === 'design' ? 'heat' : nextPanel === 'mesh' ? 'windings'
      : nextPanel === 'job' ? 'job' : 'copper');
  }, [onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    if (storedStage === 'mesh') openPanel(storedStage);
    if (storedStage === 'solve') openPanel(storedAfterRef.current ?? 'solve');
  });
  React.useEffect(() => {
    if (checkOpen) checkRef.current?.focus({ preventScroll: true });
  }, [checkOpen]);
  React.useEffect(() => {
    if (labDone && knowledgePassed) setLessonComplete(LESSON_ID, true);
  }, [labDone, knowledgePassed, setLessonComplete]);

  const selectConnection = (value: 'wye' | 'delta') => {
    setConnection(value);
    if (value === 'delta') dispatch({ type: 'delta-seen' });
  };
  const selectFill = (fill: number) => {
    setShownFill(fill);
    dispatch({ type: 'try-fill', fill });
  };
  const resetLab = () => {
    dispatch({ type: 'reset' });
    setKnowledgePassed(false);
    setQueue([]);
    setSolveError(null);
    setShownFill(STANDARD_FILL);
    setConnection('wye');
    openPanel('design');
    setCanvasView('motor');
  };

  const panelComplete: Record<Panel, boolean> = {
    design: holdDone, mesh: windingDone, solve: copperDone, job: labDone, check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [holdDone, windingDone, copperDone, labDone, labDone && knowledgePassed];
    const available = [true, holdDone, windingDone, copperDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [holdDone, windingDone, copperDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 3 · Lesson 12',
    lessonNumber: 12, lessonCount: 22, title: 'Km: Torque for the Heat',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  // Each copper fill of the standard winding: the same field and torque, a different resistance.
  const fillRows = COPPER_FILLS.map((fill) => {
    const r = resistance(BASE_TURNS, fill);
    const heat = r === null ? null : copperLossW(HOLD_CURRENT_A, r);
    return {
      fill, r, heat,
      km: torqueHold !== null && heat !== null ? motorConstantKm(torqueHold, heat) : null,
      tried: fill === STANDARD_FILL || progress.fillsTried.includes(fill),
    };
  });
  const shownFillRow = fillRows.find((row) => row.fill === shownFill) ?? fillRows[1];

  // The two datasheets of the last exercise, both from this motor's solves.
  const motorAR = resistance(BASE_TURNS, LOW_FILL);
  const motorBR = resistance(REWOUND_TURNS, HIGH_FILL);
  const motors = ktBase !== null && ktRewound !== null && motorAR !== null && motorBR !== null ? ([
    { id: 'a' as MotorChoice, name: 'Motor A', kt: ktBase, rLL: 2 * motorAR },
    { id: 'b' as MotorChoice, name: 'Motor B', kt: ktRewound, rLL: 2 * motorBR },
  ]).map((motor) => {
    const motorKm = kmFromDatasheet(motor.kt, motor.rLL);
    const heat = heatToHoldW(JOINT.holdTorqueNm, motorKm);
    return { ...motor, kv: KT_KV_PRODUCT / motor.kt, km: motorKm, heat, fits: heat <= JOINT.heatLimitW };
  }) : [];
  const chosen = progress.motorChoice;

  const wye = ktBase !== null && baseR !== null
    ? terminalConstants({ kvRpmPerV: KT_KV_PRODUCT / ktBase, ktNmPerA: ktBase, phaseResistanceOhm: baseR, connection: 'wye' }) : null;
  const delta = ktBase !== null && baseR !== null
    ? terminalConstants({ kvRpmPerV: KT_KV_PRODUCT / ktBase, ktNmPerA: ktBase, phaseResistanceOhm: baseR, connection: 'delta' }) : null;
  const rewoundWye = ktRewound !== null && rewoundR !== null
    ? terminalConstants({ kvRpmPerV: KT_KV_PRODUCT / ktRewound, ktNmPerA: ktRewound, phaseResistanceOhm: rewoundR, connection: 'wye' }) : null;

  const busy = solving !== null || waiting;
  const solvingNote = 'Solving the field at 96 rotor positions…';
  const verdict = (correct: boolean) => (correct ? 'You predicted it.' : 'Not what you predicted.');
  const feedback: string = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? !progress.held ? 'Hold a load, then read how hard it pushes and how much heat that costs.'
          : progress.heatPrediction === null ? 'Before you hold twice the load, predict the heat.'
            : !progress.heldDouble ? 'Now feed it twice the current.'
              : `Twice the current cost four times the heat, for nearly twice the torque. ${verdict(progress.heatPrediction === CORRECT_HEAT_PREDICTION)}`
        : panel === 'mesh'
          ? progress.kmPrediction === null ? `Recall Lesson 11, then predict the Km of the ${REWOUND_TURNS}-turn rewind.`
            : !progress.rewoundHeld ? `Now hold the same load with the ${REWOUND_TURNS}-turn winding.`
              : !progress.deltaSeen ? 'The rewind left Km alone. Now switch the connection to delta.'
                : `Kv and Kt moved. Km did not. ${verdict(progress.kmPrediction === CORRECT_KM_PREDICTION)}`
          : panel === 'solve'
            ? progress.fillPrediction === null ? 'Predict what twice the copper does to Km.'
              : !copperDone ? `Look at the loose slot (${fmtFill(LOW_FILL)}) and the packed one (${fmtFill(HIGH_FILL)}).`
                : `Twice the copper: half the heat, and Km up about 1.4 times. ${verdict(progress.fillPrediction === CORRECT_FILL_PREDICTION)}`
            : chosen === null ? 'Read the two datasheets and choose a motor for the joint.'
              : `Motor B holds the load on ${motors[1] ? fmtHeat(motors[1].heat) : '…'}. Motor A would need ${motors[0] ? fmtHeat(motors[0].heat) : '…'}. ${chosen === CORRECT_MOTOR_CHOICE ? 'You chose it.' : 'That is not the one you chose.'}`;
  // A finished step whose prediction missed reads red, not green.
  const predictionWrong = panel === 'design' ? progress.heatPrediction !== CORRECT_HEAT_PREDICTION
    : panel === 'mesh' ? progress.kmPrediction !== CORRECT_KM_PREDICTION
      : panel === 'solve' ? progress.fillPrediction !== CORRECT_FILL_PREDICTION
        : panel === 'job' ? chosen !== CORRECT_MOTOR_CHOICE : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const solveButton = (label: string, isAsked: boolean, turns: number, amps: number) => (
    <button type="button" className="learning-primary-button" disabled={isAsked || busy} onClick={() => ask(turns, amps)}>
      {isAsked && !solveError ? 'Solving…' : label}
    </button>
  );

  const heatText = (watts: number | null) => (watts === null ? '…' : fmtHeat(watts));
  const lowFillRow = fillRows[0];
  const highFillRow = fillRows[fillRows.length - 1];
  const kmRecapBridge = (
    <Ch3RecapBridge
      kicker="Recap · Lessons 10–11 → Meet Km"
      items={[
        {
          badge: 'L10',
          title: 'Kv & Kt (speed vs. torque)',
          tone: 'cyan',
          body: (
            <>
              <strong>Kv</strong> sets top speed per volt (<code>rpm/V</code>); <strong>Kt</strong> sets torque per amp (<code>N·m/A</code>), locked by <code>Kt × Kv = 11.7</code>.
            </>
          ),
        },
        {
          badge: 'L11',
          title: 'Rewinding turns',
          tone: 'amber',
          body: (
            <>
              Changing turns shifts <code>Kv</code> and <code>Kt</code> (<code>Kv ∝ 1/N</code>, <code>Kt ∝ N</code>), trading volts for amps to match your supply.
            </>
          ),
        },
        {
          badge: 'New',
          title: 'Km · Motor constant',
          tone: 'emerald',
          highlight: true,
          body: (
            <>
              Neither <code>Kv</code> nor <code>Kt</code> tells you how hot a motor gets under load. <strong>Km</strong> (<code>N·m/√W</code>) measures how much torque a motor holds for its copper heat.
            </>
          ),
        },
      ]}
    />
  );
  const optionLabel = <Id extends string>(options: readonly { id: Id; label: string }[], id: Id | null) =>
    options.find((option) => option.id === id)?.label ?? undefined;

  const designSections: readonly LessonAccordionItem[] = [
    {
      id: 'hold',
      label: `Hold a load at ${HOLD_CURRENT_A} A`,
      status: progress.held ? 'done' : 'active',
      summary: progress.held && torqueHold !== null ? `${fmtTorque(torqueHold)} · ${heatText(heatHold)}` : undefined,
      content: !progress.held ? (
        <>
          <p className="lesson-lab-note">Measure <strong>Km</strong> on the motor from Lessons 10 and 11: picture a robot arm held still at <strong>0 rpm</strong> (<code>ω = 0</code> ⇒ <strong>0 W</strong> shaft work, so every watt entering the copper becomes heat).</p>
          <p className="lesson-lab-note">Feed <strong>{HOLD_CURRENT_A} A</strong> to measure holding torque and copper heat.</p>
          {solveButton(`Hold a load at ${HOLD_CURRENT_A} A`, holdAsked, BASE_TURNS, HOLD_CURRENT_A)}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`Holds ${fmtTorque(torqueHold ?? 0)} at ${heatText(heatHold)} (0 W shaft work)`} tag="Stall load">
          <p className="ch3-verdict-body">Copper heat scales as <code>I² × R</code>. Now hang twice the weight on the arm.</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict',
      label: 'Predict heat at 2× load',
      status: progress.heatPrediction !== null ? 'done' : progress.held ? 'active' : 'locked',
      summary: optionLabel(HEAT_OPTIONS, progress.heatPrediction),
      content: (
        <>
          <LessonQuestion>To hold twice the load, the heat becomes…</LessonQuestion>
          <LessonChoices
            label="Heat prediction"
            options={HEAT_OPTIONS}
            value={progress.heatPrediction}
            correctId={holdDone ? CORRECT_HEAT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-heat', prediction })}
          />
        </>
      ),
    },
    {
      id: 'double',
      label: `Hold 2× load at ${DOUBLE_CURRENT_A} A`,
      status: progress.heldDouble ? 'done' : progress.heatPrediction !== null ? 'active' : 'locked',
      summary: progress.heldDouble && torqueDouble !== null ? `${fmtTorque(torqueDouble)} · ${heatText(heatDouble)}` : undefined,
      content: !progress.heldDouble ? (
        <>
          <p className="lesson-lab-note">Torque scales with current (Lesson 10), so twice the load takes about twice the current. Drive <strong>{DOUBLE_CURRENT_A} A</strong> to measure the heat.</p>
          {solveButton(`Hold twice the load at ${DOUBLE_CURRENT_A} A`, doubleAsked, BASE_TURNS, DOUBLE_CURRENT_A)}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved {DOUBLE_CURRENT_A} A stall: <strong>{fmtTorque(torqueDouble ?? 0)}</strong> at <strong>{heatText(heatDouble)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: holdDone ? 'done' : 'locked',
      summary: holdDone && km !== null ? `Km = ${fmtKm(km)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.heatPrediction === CORRECT_HEAT_PREDICTION ? 'good' : 'bad'}
            title={`2× torque → 4× heat (${heatText(heatHold)} → ${heatText(heatDouble)})`}
            tag={progress.heatPrediction === CORRECT_HEAT_PREDICTION ? 'Predicted' : 'Quadratic loss'}
          >
            <ul className="ch3-verdict-list">
              <li>Torque doubled ({torqueHold === null ? '…' : fmtTorque(torqueHold)} → {torqueDouble === null ? '…' : fmtTorque(torqueDouble)}) while heat quadrupled.</li>
              <li><strong>Km = τ ÷ √P_cu</strong> stays nearly constant: <strong>{km === null ? '…' : fmtKm(km)}</strong> (holds {km === null ? '…' : `${km.toFixed(2)} N·m`} on 1 W of heat).</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Holding heat law"
            equation="P_cu = (τ ÷ Km)²"
            note="Doubling torque quadruples heat: every extra N·m costs much more than the last."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict ${REWOUND_TURNS}-turn Km`,
      status: progress.kmPrediction !== null ? 'done' : 'active',
      summary: optionLabel(KM_OPTIONS, progress.kmPrediction),
      content: (
        <>
          <p className="lesson-lab-note">In Lesson 11 you rewound this motor from {BASE_TURNS} turns to {REWOUND_TURNS} turns of fatter wire (same 45% copper fill) and found identical torque for identical heat.</p>
          <LessonQuestion>Compared with the {BASE_TURNS}-turn winding, the {REWOUND_TURNS}-turn rewind’s Km is…</LessonQuestion>
          <LessonChoices
            label="Km prediction"
            options={KM_OPTIONS}
            value={progress.kmPrediction}
            correctId={progress.rewoundHeld ? CORRECT_KM_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-km', prediction })}
          />
        </>
      ),
    },
    {
      id: 'rewind',
      label: `Hold load with ${REWOUND_TURNS} turns`,
      status: progress.rewoundHeld ? 'done' : progress.kmPrediction !== null ? 'active' : 'locked',
      summary: progress.rewoundHeld && kmRewound !== null ? `Km = ${fmtKm(kmRewound)}` : undefined,
      content: !progress.rewoundHeld ? (
        <>
          <p className="lesson-lab-note">Hold the same {fmtTorque(torqueHold ?? 0)} load using the <strong>{REWOUND_TURNS}-turn</strong> winding at <strong>{DOUBLE_CURRENT_A} A</strong>.</p>
          {solveButton(`Hold the load with ${REWOUND_TURNS} turns`, rewoundAsked, REWOUND_TURNS, DOUBLE_CURRENT_A)}
        </>
      ) : (
        <Ch3Verdict
          tone={progress.kmPrediction === CORRECT_KM_PREDICTION ? 'good' : 'bad'}
          title={`Rewound Km = ${kmRewound === null ? '…' : fmtKm(kmRewound)} (unchanged!)`}
          tag="4 × ¼ = 1"
        >
          <p className="ch3-verdict-body">Twice the current (4× I²) through ¼ the resistance = exact same heat ({heatText(heatRewound)}).</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'connection',
      label: 'Switch Wye (Y) ⇄ Delta (Δ)',
      status: progress.deltaSeen ? 'done' : progress.rewoundHeld ? 'active' : 'locked',
      summary: progress.rewoundHeld ? (connection === 'wye' ? 'Wye (Y)' : 'Delta (Δ)') : undefined,
      content: (
        <div className="back-emf-controls">
          <p className="lesson-lab-note">Toggle <strong>Wye (Y) ⇄ Delta (Δ)</strong>, another way to trade volts for amps without changing copper.</p>
          <div className="back-emf-field">
            <span>3-phase connection</span>
            <LessonSegmented
              stretch
              label="Winding connection"
              value={connection}
              onChange={selectConnection}
              options={[{ id: 'wye', label: 'Wye (Y)' }, { id: 'delta', label: 'Delta (Δ)' }]}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: windingDone ? 'done' : 'locked',
      summary: windingDone ? 'Km stays invariant' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.kmPrediction === CORRECT_KM_PREDICTION ? 'good' : 'bad'}
            title={`Kv and Kt moved, while Km stayed ${kmRewound === null ? '…' : fmtKm(kmRewound)}`}
            tag={progress.kmPrediction === CORRECT_KM_PREDICTION ? 'Predicted' : 'Invariant'}
          >
            <p className="ch3-verdict-body">Rewinding and Y⇄Δ shift Kv, Kt, and R_LL to match your inverter, leaving holding efficiency untouched.</p>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="What Km measures"
            equation="Kv/Kt → Power supply  ·  Km → Motor quality"
            note="Rewinding and Y⇄Δ shift Kv, Kt, and R_LL; only Km stays invariant."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict Km at ${fmtFill(HIGH_FILL)} fill`,
      status: progress.fillPrediction !== null ? 'done' : 'active',
      summary: optionLabel(FILL_OPTIONS, progress.fillPrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li>Same <strong>{BASE_TURNS} turns</strong> at {HOLD_CURRENT_A} A → same <code>Kv</code>, <code>Kt</code>, and torque.</li>
            <li><strong>{fmtFill(LOW_FILL)} → {fmtFill(HIGH_FILL)} fill</strong> doubles wire area → <strong>½ R → ½ heat</strong>.</li>
          </ul>
          <LessonQuestion>Thickening wire from {fmtFill(LOW_FILL)} to {fmtFill(HIGH_FILL)} fill, Km…</LessonQuestion>
          <LessonChoices
            label="Copper fill prediction"
            options={FILL_OPTIONS}
            value={progress.fillPrediction}
            correctId={copperDone ? CORRECT_FILL_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-fill', prediction })}
          />
        </>
      ),
    },
    {
      id: 'controls',
      label: 'Compare loose vs. packed slot',
      status: copperDone ? 'done' : progress.fillPrediction !== null ? 'active' : 'locked',
      summary: `Showing ${fmtFill(shownFill)} fill`,
      content: (
        <div className="back-emf-controls">
          {!copperDone ? (
            <p className="lesson-lab-note">Compare <strong>{fmtFill(LOW_FILL)}</strong> (thinner wire) and <strong>{fmtFill(HIGH_FILL)}</strong> (thicker wire, same {BASE_TURNS} turns) below and watch resistance and heat drop in half.</p>
          ) : null}
          <div className="back-emf-field">
            <span>Copper fill of the slot</span>
            <LessonSegmented
              stretch
              label="Copper fill"
              value={String(shownFill)}
              onChange={(value) => selectFill(Number(value))}
              options={COPPER_FILLS.map((fill) => ({ id: String(fill), label: fmtFill(fill) }))}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: copperDone ? 'done' : 'locked',
      summary: copperDone ? '½ heat → √2× Km' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.fillPrediction === CORRECT_FILL_PREDICTION ? 'good' : 'bad'}
            title={`2× wire area → ½ heat (${heatText(lowFillRow.heat)} → ${heatText(highFillRow.heat)}) → √2× Km`}
            tag={progress.fillPrediction === CORRECT_FILL_PREDICTION ? 'Predicted' : '1.41× Km'}
          >
            <ul className="ch3-verdict-list">
              <li>Km jumped from <strong>{lowFillRow.km === null ? '…' : fmtKm(lowFillRow.km)}</strong> to <strong>{highFillRow.km === null ? '…' : fmtKm(highFillRow.km)}</strong>.</li>
              <li>Same {BASE_TURNS} turns with thicker wire (less air gap in the slot) genuinely cuts holding heat!</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Copper packing law"
            equation="Km ∝ √(Copper fill)  ·  P_cu ∝ 1 ÷ fill"
            note="High-density joint actuators pack heavier wire gauge (or flat wire) tight to maximize Km."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const jobSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Pick motor from datasheets',
      status: chosen !== null ? 'done' : 'active',
      summary: chosen !== null
        ? motors.find((motor) => motor.id === chosen)?.name
        : `${JOINT.holdTorqueNm} N·m · ≤${JOINT.heatLimitW} W`,
      content: (
        <>
          <p className="lesson-lab-note">Sealed joint spec: hold <strong>{JOINT.holdTorqueNm} N·m</strong> under a <strong>{JOINT.heatLimitW} W</strong> thermal ceiling. Same stator size, two different datasheets.</p>
          <Ch3FormulaCard
            kicker="Build Km from any 3-phase datasheet"
            equation="Km = Kt ÷ √(1.5 × R_LL)"
            note="Valid for both Wye and Delta when Kt is per rms amp."
            tone="cyan"
          />
          <LessonQuestion>Which motor holds {JOINT.holdTorqueNm} N·m without overheating?</LessonQuestion>
          <LessonChoices
            label="Motor choice"
            options={motors.map((motor) => ({
              id: motor.id,
              label: `${motor.name}: ${fmtKv(motor.kv)}`,
              detail: `Kt ${fmtKt(motor.kt)} · ${formatResistance(motor.rLL)} lead to lead`,
            }))}
            value={chosen}
            correctId={chosen === null ? undefined : CORRECT_MOTOR_CHOICE}
            onChange={(choice) => dispatch({ type: 'choose-motor', choice })}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: chosen !== null && motors.length === 2 ? 'done' : 'locked',
      summary: chosen !== null && motors.length === 2 ? `Motor B wins (${fmtHeat(motors[1].heat)})` : undefined,
      content: chosen !== null && motors.length === 2 ? (
        <Ch3Verdict
          tone={chosen === CORRECT_MOTOR_CHOICE ? 'good' : 'bad'}
          title={`Motor B wins (${fmtHeat(motors[1].heat)} ≤ ${JOINT.heatLimitW} W) despite ½ the Kt!`}
          tag={chosen === CORRECT_MOTOR_CHOICE ? 'Correct pick' : 'Check Km'}
        >
          <ul className="ch3-verdict-list">
            {motors.map((motor) => (
              <li key={motor.id}>
                <strong>{motor.name}:</strong> Km = {fmtKm(motor.km)} → {fmtHeat(motor.heat)} ({motor.fits ? 'within budget' : 'overheats'}).
              </li>
            ))}
            <li>Motor B has twice the copper fill ({fmtFill(HIGH_FILL)} vs {fmtFill(LOW_FILL)}). Pick holding motors by <strong>Km</strong>, never by Kv or Kt alone.</li>
          </ul>
        </Ch3Verdict>
      ) : null,
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <>
      <Ch3Disclosure title="Recap: Kv & Kt → Meet Km" badge="L10–12">
        {kmRecapBridge}
      </Ch3Disclosure>
      <LessonAccordion
        label="Hold a load steps"
        resetKey={panel}
        recommendedId={!progress.held ? 'hold' : progress.heatPrediction === null ? 'predict' : !progress.heldDouble ? 'double' : 'result'}
        items={designSections}
      />
    </>
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="Winding and connection steps"
      resetKey={panel}
      recommendedId={progress.kmPrediction === null ? 'predict' : !progress.rewoundHeld ? 'rewind' : !progress.deltaSeen ? 'connection' : 'result'}
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Copper fill steps"
      resetKey={panel}
      recommendedId={progress.fillPrediction === null ? 'predict' : !copperDone ? 'controls' : 'result'}
      items={solveSections}
    />
  ) : (
    <LessonAccordion
      label="Choose a motor steps"
      resetKey={panel}
      recommendedId={chosen === null ? 'predict' : 'result'}
      items={jobSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'job' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = panel === 'job'
    ? [{ id: 'job', label: 'Two datasheets' }, { id: '3d', label: '3D motor', disabled: !designs[designKey(BASE_TURNS, STANDARD_FILL)] }]
    : [
      { id: 'motor', label: 'Motor' },
      { id: '3d', label: '3D motor', disabled: !designs[designKey(BASE_TURNS, STANDARD_FILL)] },
      { id: 'heat', label: 'Heat vs. torque', disabled: !progress.held },
      { id: 'windings', label: 'Wye vs. delta', disabled: !holdDone },
      { id: 'copper', label: 'Copper fill', disabled: !windingDone },
    ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;
  const drawnFill = shownView === 'copper' ? shownFill : STANDARD_FILL;
  const design = designs[designKey(BASE_TURNS, drawnFill)] ?? null;
  const cell = (value: string | null) => value ?? PENDING;
  const heatPoints = [
    ...(torqueHold !== null && heatHold !== null ? [{ torque: torqueHold, heat: heatHold }] : []),
    ...(torqueDouble !== null && heatDouble !== null ? [{ torque: torqueDouble, heat: heatDouble }] : []),
  ];
  const kmMax = Math.max(...fillRows.map((row) => row.km ?? 0)) * 1.1 || 1;
  const heatMax = Math.max(...fillRows.map((row) => row.heat ?? 0)) * 1.1 || 1;
  const activeStageR = resistance(BASE_TURNS, drawnFill);
  const stageHud = (
    <div className="ch3-stage-hud" aria-hidden="true">
      <span className="ch3-hud-chip tone-amber"><span>Fill</span> {fmtFill(drawnFill)} copper</span>
      {activeStageR !== null ? (
        <span className="ch3-hud-chip"><span>R_phase</span> {formatResistance(activeStageR)}</span>
      ) : null}
      {km !== null && holdDone ? (
        <span className="ch3-hud-chip tone-emerald"><span>Km</span> {fmtKm(shownView === 'copper' && shownFillRow.tried && shownFillRow.km !== null ? shownFillRow.km : km)}</span>
      ) : null}
    </div>
  );
  const motorDrawing = (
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
      ) : <p className="mc-empty">Drawing the motor…</p>}
    </div>
  );

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport label={`2p/6s joint motor · ${BASE_TURNS} turns · ${fmtFill(STANDARD_FILL)} copper fill`} className="mc-field-viewport">
      {stageHud}
      <div className="mc-field-stack is-field-only">{motorDrawing}</div>
    </LessonLabViewport>
  ) : shownView === '3d' ? (
    <LessonLabViewport label={`2p/6s joint motor · ${fmtFill(drawnFill)} fill · 3D cutaway`} className="mc-field-viewport">
      {stageHud}
      <div className="ch3-three-stage">
        {design ? (
          <PublicMotor3D
            config={design.config}
            geometry={design.geometry}
            resetSignal={threeResetSignal}
            rotorAngleDeg={0}
            explodedAmount={0}
            plainWinding={false}
            controlsInDock
            dockSlot={threeDockSlot}
          />
        ) : <p className="mc-empty">Loading 3D motor…</p>}
      </div>
    </LessonLabViewport>
  ) : shownView === 'heat' ? (
    <LessonLabViewport label="Copper heat against the torque held · 0 rpm stall" className="is-centered">
      {km !== null && heatPoints.length > 0 ? (
        <div className="ch3-visual-board">
          <StallArmBanner
            torqueNm={heatPoints[heatPoints.length - 1].torque}
            heatW={heatPoints[heatPoints.length - 1].heat}
            km={holdDone ? km : null}
          />
          <HeatCurve km={km} points={heatPoints} limitTorque={heatPoints[heatPoints.length - 1].torque} />
          {heatPoints.length > 1 ? (
            <p className="mc-caption">Curve uses the {HOLD_CURRENT_A} A Km. Notice the {DOUBLE_CURRENT_A} A point sits slightly above the curve as steel begins to saturate.</p>
          ) : null}
        </div>
      ) : <p className="mc-empty">{busy ? solvingNote : 'Hold a load to measure its heat.'}</p>}
    </LessonLabViewport>
  ) : shownView === 'windings' ? (
    <LessonLabViewport label="Wye vs. Delta · same motor, invariant Km" className="is-centered">
      <div className="ch3-visual-board">
        {wye && delta ? (
          <WyeDeltaSchematicSvg
            selected={connection}
            wyeKv={wye.kvRpmPerV}
            deltaKv={delta.kvRpmPerV}
            wyeRll={wye.lineToLineOhm}
            deltaRll={delta.lineToLineOhm}
            km={wye.km}
            deltaRevealed={progress.deltaSeen}
            onSelect={(conn) => { if (progress.rewoundHeld) selectConnection(conn); }}
          />
        ) : null}
        <table className="mc-table">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">{BASE_TURNS}t Wye (Y)</th>
              <th scope="col">{REWOUND_TURNS}t Wye (Y)</th>
              <th scope="col">{BASE_TURNS}t Delta (Δ)</th>
            </tr>
          </thead>
          <tbody>
            <tr><th scope="row">Kv</th>
              <td>{cell(wye ? fmtKv(wye.kvRpmPerV) : null)}</td>
              <td>{cell(rewoundWye ? fmtKv(rewoundWye.kvRpmPerV) : null)}</td>
              <td>{cell(delta && progress.deltaSeen ? fmtKv(delta.kvRpmPerV) : null)}</td></tr>
            <tr><th scope="row">Kt (per lead rms A)</th>
              <td>{cell(wye ? fmtKt(wye.ktNmPerA) : null)}</td>
              <td>{cell(rewoundWye ? fmtKt(rewoundWye.ktNmPerA) : null)}</td>
              <td>{cell(delta && progress.deltaSeen ? fmtKt(delta.ktNmPerA) : null)}</td></tr>
            <tr><th scope="row">R_LL (lead to lead)</th>
              <td>{cell(wye ? formatResistance(wye.lineToLineOhm) : null)}</td>
              <td>{cell(rewoundWye ? formatResistance(rewoundWye.lineToLineOhm) : null)}</td>
              <td>{cell(delta && progress.deltaSeen ? formatResistance(delta.lineToLineOhm) : null)}</td></tr>
            <tr><th scope="row">Motor constant Km</th>
              <td>{cell(wye ? fmtKm(wye.km) : null)}</td>
              <td>{cell(kmRewound !== null ? fmtKm(kmRewound) : null)}</td>
              <td>{cell(delta && progress.deltaSeen ? fmtKm(delta.km) : null)}</td></tr>
          </tbody>
        </table>
        <div className="ch3-invariant-strip">
          <strong>Rewinding & Y⇄Δ move Kv, Kt, and R_LL, while Km never budges</strong>
          <span>
            {progress.deltaSeen
              ? 'Delta acts like 1/√3× turns: Kv ×1.73, Kt ÷1.73, R_LL ÷3, Km unchanged.'
              : progress.rewoundHeld ? 'Click Delta (Δ) on the schematic or left panel to complete the comparison.'
                : 'Hold the load with the 18-turn rewind to fill the middle column.'}
          </span>
        </div>
      </div>
    </LessonLabViewport>
  ) : shownView === 'copper' ? (
    <LessonLabViewport label={`Same ${BASE_TURNS} turns · ${fmtFill(shownFill)} fill`} className="mc-field-viewport">
      {stageHud}
      <div className="mc-field-stack">
        {motorDrawing}
        <div className="mc-copper-bars ch3-limit-bars" aria-label="Km and heat at each copper fill">
          {fillRows.map((row) => (
            <div
              key={row.fill}
              className={`ch3-limit-row${row.fill === shownFill ? ' is-selected' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => { if (progress.fillPrediction !== null) selectFill(row.fill); }}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && progress.fillPrediction !== null) { e.preventDefault(); selectFill(row.fill); } }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <Ch3LimitBar
                  label={`${fmtFill(row.fill)} fill · Km`}
                  valueLabel={row.tried && row.km !== null ? fmtKm(row.km) : 'Not read yet'}
                  fraction={row.tried && row.km !== null ? row.km / kmMax : 0}
                  tone="ok"
                  valueTone={row.tried ? 'ok' : undefined}
                />
                <Ch3LimitBar
                  label={`${fmtFill(row.fill)} fill · heat (${torqueHold === null ? 'hold' : fmtTorque(torqueHold)})`}
                  valueLabel={row.tried && row.heat !== null ? fmtHeat(row.heat) : 'Not read yet'}
                  fraction={row.tried && row.heat !== null ? row.heat / heatMax : 0}
                  tone="bad"
                  valueTone={row.tried ? 'bad' : undefined}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label={`Two datasheets · hold ${JOINT.holdTorqueNm} N·m within ${JOINT.heatLimitW} W`} className="is-centered">
      {motors.length === 2 ? (
        <DatasheetCompareBoard
          motors={motors.map((m, idx) => ({
            id: idx === 0 ? 'A' : 'B',
            title: m.name,
            subtitle: idx === 0 ? 'High Kt · higher R' : 'Lower Kt · low R',
            kv: m.kv,
            kt: m.kt,
            rll: m.rLL,
            km: m.km,
            heatW: m.heat,
            withinBudget: m.fits,
          }))}
          revealed={chosen !== null}
          budgetW={JOINT.heatLimitW}
          holdTorqueNm={JOINT.holdTorqueNm}
        />
      ) : <p className="mc-empty">Complete earlier exercises to load both motor datasheets.</p>}
    </LessonLabViewport>
  );

  const activeTorque = progress.heldDouble ? torqueDouble : torqueHold;
  const activeHeat = progress.heldDouble ? heatDouble : heatHold;
  const activeKm = shownView === 'copper' && shownFillRow.tried && shownFillRow.km !== null ? shownFillRow.km : km;
  const heroKpis = [
    {
      label: 'Hold torque',
      value: activeTorque === null ? PENDING : fmtTorque(activeTorque),
      sub: progress.heldDouble ? `at ${DOUBLE_CURRENT_A} A stall` : `at ${HOLD_CURRENT_A} A stall`,
      tone: 'amber' as const,
      pending: activeTorque === null,
    },
    {
      label: 'Copper heat',
      value: activeHeat === null || activeTorque === null ? PENDING : fmtHeat(activeHeat),
      sub: '100% of input power',
      tone: 'rose' as const,
      pending: activeHeat === null || activeTorque === null,
    },
    {
      label: 'Motor const. Km',
      value: activeKm === null || !holdDone ? PENDING : `${activeKm.toFixed(3)}`,
      sub: 'N·m / √W',
      tone: 'emerald' as const,
      pending: activeKm === null || !holdDone,
    },
    {
      label: 'Shaft power',
      value: torqueHold === null ? PENDING : '0.0 W',
      sub: '0 rpm (holding still)',
      tone: 'cyan' as const,
      pending: torqueHold === null,
    },
  ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary="Holding torque, copper heat, and motor constant Km (rms amps, 20 °C)."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      {windingDone && (panel === 'solve' || progress.fillPrediction !== null) ? (
        <section className="lesson-lab-card" aria-label="Magnified copper fill packing">
          <div className="bemf-card-head">
            <h3>Slot packing zoom</h3>
            <span className="bemf-card-pill">
              {progress.fillPrediction !== null ? 'Km ∝ √fill' : `Same ${BASE_TURNS} turns`}
            </span>
          </div>
          <SlotFillZoomSvg
            activeFill={shownFill}
            onSelectFill={progress.fillPrediction !== null ? selectFill : undefined}
          />
        </section>
      ) : null}
      <section className="lesson-lab-card" aria-label="Holding readouts">
        <h3>Holding & rewind breakdown</h3>
        <dl className="back-emf-readout">
          <Readout label={`Hold @ ${HOLD_CURRENT_A} A`}
            value={torqueHold !== null && heatHold !== null ? `${fmtTorque(torqueHold)} · ${fmtHeat(heatHold)}` : null}
            formula={baseR === null ? null : `3 × ${HOLD_CURRENT_A}² × ${(baseR * 1000).toFixed(1)} mΩ`} />
          <Readout label={`Hold @ ${DOUBLE_CURRENT_A} A`}
            value={torqueDouble !== null && heatDouble !== null ? `${fmtTorque(torqueDouble)} · ${fmtHeat(heatDouble)}` : null}
            formula={baseR === null ? null : `2× I → 4× heat = ${heatDouble === null ? '…' : fmtHeat(heatDouble)}`} />
          <Readout label="Km (5 A / 10 A)"
            value={km !== null && holdDone ? `${km.toFixed(3)}${kmDouble !== null ? ` / ${kmDouble.toFixed(3)}` : ''} N·m/√W` : null}
            formula={torqueHold !== null && heatHold !== null ? `τ ÷ √P = ${torqueHold.toFixed(2)} ÷ √${heatHold.toFixed(2)}` : null} />
          {holdDone ? (
            <Readout label={`${REWOUND_TURNS}t @ ${DOUBLE_CURRENT_A} A`}
              value={torqueRewound !== null && heatRewound !== null ? `${fmtTorque(torqueRewound)} · ${fmtHeat(heatRewound)}` : null}
              formula={kmRewound === null ? null : `Km = ${fmtKm(kmRewound)} (unchanged!)`} />
          ) : null}
          {windingDone && progress.fillPrediction !== null ? (
            <Readout label={`${fmtFill(shownFillRow.fill)} fill R / Km`}
              value={shownFillRow.tried && shownFillRow.r !== null && shownFillRow.km !== null
                ? `${formatResistance(shownFillRow.r)} · ${shownFillRow.km.toFixed(3)}`
                : null}
              formula={shownFillRow.tried && shownFillRow.heat !== null ? `heat @ ${HOLD_CURRENT_A} A = ${fmtHeat(shownFillRow.heat)}` : null} />
          ) : null}
        </dl>
      </section>
      <Ch3Disclosure title="Km cheat sheet & formulas" badge="4 laws">
        <ol className="mc-derivation">
          <li><strong>Definition:</strong> <code>Km = τ ÷ √P_cu</code> (N·m per √W).</li>
          <li><strong>Heat for any load:</strong> <code>P_cu = (τ ÷ Km)²</code> (quadruples when τ doubles).</li>
          <li><strong>From a datasheet:</strong> <code>Km = Kt ÷ √(1.5 × R_LL)</code> (rms amps, Wye or Delta).</li>
            <li><strong>How to raise Km:</strong> pack more copper (<code>Km ∝ √fill</code>), stronger air-gap field (Lesson 13), or bigger motor, never by rewinding.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge="20 °C">
        <p className="lesson-lab-note">Torque is averaged across 96 rotor angles with q-axis excitation; a real static joint holds at one angle with cogging/ripple around the mean.</p>
        <p className="lesson-lab-note">Why <code>1.5 × R_LL</code>? Total copper loss is <code>3·I²·R_phase</code>, and in Wye <code>R_LL = 2·R_phase</code>, so <code>3 ÷ 2 = 1.5</code> (and the exact same 1.5 factor holds in Delta!).</p>
        <p className="lesson-lab-note">Phase resistance is computed at 20 °C including end turns. At 100 °C hot copper increases R by ~30%, reducing Km by ~13%. Steel saturation at high current slightly lowers Km too.</p>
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
              end={shownView === 'motor' || shownView === 'copper' ? <span ref={setZoomSlot} /> : undefined}>
              {shownView === 'copper' && progress.fillPrediction !== null ? (
                <LessonDockGroup label="Copper fill">
                  <LessonSegmented
                    label="Copper fill on show"
                    value={String(shownFill)}
                    onChange={(value) => selectFill(Number(value))}
                    options={COPPER_FILLS.map((fill) => ({ id: String(fill), label: fmtFill(fill) }))}
                  />
                </LessonDockGroup>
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
                ? 'Lesson complete. Next, see what sets the magnetic field itself (magnets, air gap, and steel) in Lesson 13.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 12.`}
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
          title="Motor constant lab"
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
            <button type="button" className="learning-primary-button" onClick={() => setSolveError(null)}>
              Try the solve again
            </button>
          ) : null}
        </LessonLabPanel>
      )}
    </LessonLab>
  );
};
