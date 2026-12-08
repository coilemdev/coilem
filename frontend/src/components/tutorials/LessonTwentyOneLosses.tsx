import React from 'react';
import { KnowledgeCheck } from './KnowledgeCheck';
import { useLessonSolveAbort } from './useLessonSolveAbort';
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
  LessonTerms,
  LessonQuestion,
} from './lab/LessonLab';
import type { LessonAccordionItem, LessonTerm } from './lab/LessonLab';
import { PENDING, Readout, fmtRpm, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3RecapBridge,
  Ch3Verdict,
} from './motorConstantsVisuals';
import {
  InteractiveEfficiencyMap,
  LossAnatomyBoard,
  LossSplitGaugeSvg,
  MotorLossZonesBoard,
  electricalFreqHz,
  estimateIronCrossoverRpm,
  splitIronLoss,
} from './chapterSixVisuals';
import type { EfficiencyMapMarker, LossAnatomyRow } from './chapterSixVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type { LossesLessonData, MotorConstantsGeometryData } from './lessonSolveTypes';
import {
  IRON_SPEEDS,
  SOLVE_KEY as MAP_KEY,
  powerSplit,
} from './lossesLab';
import type { PowerSplit } from './lossesLab';
import {
  CORRECT_HOLD_WORK_PREDICTION,
  CORRECT_IRON_SCALING_PREDICTION,
  CORRECT_PEAK_ISLAND_PREDICTION,
  CORRECT_SPIN_COPPER_PREDICTION,
  canSolveMap,
  completedMotorLossesLabProgress,
  createMotorLossesLabProgress,
  hasSolvedMap,
  holdComplete,
  ironComplete,
  loadComplete,
  mapComplete,
  motorLossesLabComplete,
  motorLossesLabReducer,
  readStoredMotorLossesAfter,
  readStoredMotorLossesProgress,
} from './motorLossesLab';
import type {
  HoldWorkPrediction,
  IronScalingPrediction,
  MotorLossesAfterSolve,
  PeakIslandPrediction,
  SpinCopperPrediction,
} from './motorLossesLab';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { MotorCanvas, NO_CANVAS_OVERLAYS } from '../../public/MotorCanvas';
import type { MotorOperatingVisual } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import { readWindingResistance } from '../../public/windingResistance';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonTwentyOneLossesProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  onNextLesson?: () => void;
  nextLessonLabel?: string;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

type Panel = LearningLessonStage | MotorLossesAfterSolve;
type CanvasView = 'bars' | 'lossmap' | 'map' | 'motor' | '3d' | 'points';

const LESSON_ID = 'losses';
const HOLD_TORQUE_NM = 6.0;
const LOAD_SPEED_RPM = 900;

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Hold', title: 'Stall torque at 0 rpm', summary: 'Hold 6.00 N·m at standstill and see why electrical power turns into 100% DC copper heat and 0% efficiency.' },
  { id: 'mesh', label: 'Load', title: 'Spin under the same torque', summary: 'Spin the shaft at 900 rpm under the exact same 6.00 N·m and watch shaft work outgrow copper heat.' },
  { id: 'solve', label: 'Iron', title: 'Core losses & spatial loss map', summary: 'Sweep speed from 500 to 3,000 rpm to separate hysteresis (∝ f), eddy (∝ f²), and tooth-tip hotspots.' },
  { id: 'map', label: 'Map', title: 'Read coilEM’s 2D efficiency map', summary: 'Explore all four operating zones across the speed–torque plane and see how MTPA vs. Least-loss control behaves.' },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All four bare-motor loss and efficiency exercises are complete.' },
];

const HOLD_OPTIONS: ReadonlyArray<{ id: HoldWorkPrediction; label: string }> = [
  { id: 'most', label: 'Most of it' },
  { id: 'half', label: 'About half' },
  { id: 'none', label: 'None of it (0%)' },
];
const SPIN_OPTIONS: ReadonlyArray<{ id: SpinCopperPrediction; label: string }> = [
  { id: 'same', label: 'Stay nearly the same' },
  { id: 'tenfold', label: 'Climb roughly tenfold' },
  { id: 'zero', label: 'Drop to almost nothing' },
];
const IRON_OPTIONS: ReadonlyArray<{ id: IronScalingPrediction; label: string }> = [
  { id: 'flat', label: 'Stay about the same' },
  { id: 'double', label: 'Exactly double' },
  { id: 'more', label: 'More than double' },
];
const ISLAND_OPTIONS: ReadonlyArray<{ id: PeakIslandPrediction; label: string }> = [
  { id: 'stall-max', label: 'At maximum torque near 0 rpm' },
  { id: 'light-fast', label: 'At light torque near maximum speed' },
  { id: 'mid-base', label: 'At mid-to-high torque just below base speed' },
];

const BASE_TERMS: readonly LessonTerm[] = [
  { term: 'Efficiency (η)', definition: 'Shaft work divided by electrical input power (P_out / P_in). Equals 0% whenever the shaft is held still.' },
  { term: 'Copper loss (3·I²·R)', definition: 'DC resistive heat in the stator coils (active slot length plus overhanging end turns), growing with torque squared.' },
  { term: 'Known loss subtotal', definition: 'In coilEM’s Losses card, the sum of modeled DC copper and stator iron losses. Magnet eddy, AC copper skin/proximity, windage/bearing drag, and inverter losses are flagged as unmodeled.' },
  { term: 'Hysteresis loss (∝ f)', definition: 'Energy spent flipping magnetic domains in the stator laminations once per electrical cycle; scales linearly with electrical frequency.' },
  { term: 'Lamination eddy loss (∝ f²)', definition: 'Circulating currents induced inside each steel lamination by fast dB/dt swings; grows with f² and lamination thickness squared, peaking at tooth tips.' },
];
const MAP_TERMS: readonly LessonTerm[] = [
  { term: '2D efficiency map', definition: 'Efficiency contoured across speed (horizontal) and torque (vertical) inside the torque–speed envelope, revealing where work beats copper and iron losses.' },
  { term: 'MTPA vs. Least-loss', definition: 'MTPA minimizes copper I²·R; coilEM’s Least-loss mode tweaks current angle slightly at light/medium loads to trim total (copper + iron) loss.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'held',
    prompt: 'A bare motor holds 6 N·m at 0 rpm while burning 33 W of copper heat. What is its efficiency?',
    options: ['0%, because no shaft work is leaving the motor.', 'About 50%.', 'About 90% because the motor is making strong torque.'],
    correctIndex: 0,
    explanation: 'Mechanical power is τ × ω = 0 W at standstill, so η = 0 / 33 = 0%. Static holding cares about watts of heat (τ² / Km²), not efficiency %.',
  },
  {
    id: 'iron-speed',
    prompt: 'At fixed light torque, you double a motor’s speed from 500 to 1,000 rpm. Why does stator iron loss MORE than double?',
    options: [
      'Copper resistance doubles with speed.',
      'Hysteresis loss doubles (∝ f) while lamination eddy-current loss quadruples (∝ f²).',
      'Permanent magnets lose strength at higher rpm.',
    ],
    correctIndex: 1,
    explanation: 'Steinmetz iron loss sums a linear hysteresis term (∝ f) and a quadratic eddy term (∝ f²), so doubling electrical frequency more than doubles core heat (2.49× here).',
  },
  {
    id: 'subtotal',
    prompt: 'coilEM reports 93% efficiency using its “known loss subtotal” (DC copper + stator iron). Why does a real dynamometer test usually read a few points lower?',
    options: [
      'coilEM leaves magnet eddy, AC copper proximity/skin, windage/bearing drag, and inverter losses unmodeled.',
      'Dynamometers cannot measure mechanical torque above 500 rpm.',
      'DC copper loss disappears when spinning.',
    ],
    correctIndex: 0,
    explanation: 'coilEM explicitly labels its sum a “known loss subtotal” so engineers know real hardware also pays unmodeled AC copper, magnet eddy, bearing/windage, and inverter switching losses.',
  },
  {
    id: 'efficiency-map',
    prompt: 'On coilEM’s 2D Efficiency Map, why does efficiency drop along the bottom (light torque) AND on the far right (high-speed field weakening)?',
    options: [
      'Both edges are purely copper heat.',
      'At light torque, fixed iron loss outweighs small shaft work; on the far right, f² eddy loss plus field-weakening d-axis current drive both iron and copper heat up.',
      'Voltage drops to zero along the bottom of the map.',
    ],
    correctIndex: 1,
    explanation: 'Efficiency peaks in the middle-right island just below base speed where shaft work outpaces both low-speed copper (left) and light-load / high-speed iron + field-weakening losses (bottom & right).',
  },
];

const fmtHeat = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString()} W`;
const fmtPct = (value: number) => `${value < 10 ? value.toFixed(0) : value.toFixed(1)}%`;

function bestEfficiency(data: LossesLessonData): { efficiencyPct: number; torqueNm: number; speedRpm: number } | null {
  let best: { efficiencyPct: number; torqueNm: number; speedRpm: number } | null = null;
  data.torque_Nm.forEach((torqueNm, row) => {
    data.speed_rpm.forEach((speedRpm, col) => {
      const pct = data.efficiency_pct[row]?.[col];
      if (pct !== null && pct !== undefined && (!best || pct > best.efficiencyPct)) {
        best = { efficiencyPct: pct, torqueNm, speedRpm };
      }
    });
  });
  return best;
}

export const LearningLessonTwentyOneLosses: React.FC<LearningLessonTwentyOneLossesProps> = ({
  onBackToCatalog,
  onBackHome,
  onNextLesson,
  nextLessonLabel,
  stage,
  onStageChange,
  onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(motorLossesLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedMotorLossesLabProgress()
      : readStoredMotorLossesProgress(readLessonSession(LESSON_ID).labProgress) ?? createMotorLossesLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const storedAfterRef = React.useRef<MotorLossesAfterSolve | null>(
    readStoredMotorLossesAfter(readLessonSession(LESSON_ID).afterSolve),
  );

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterSolve, setAfterSolve] = React.useState<MotorLossesAfterSolve | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterSolve', afterSolve); }, [afterSolve]);

  const [geometry, setGeometry] = React.useState<MotorConstantsGeometryData | null>(null);
  const [solvedData, setSolvedData] = React.useState<LossesLessonData | null>(null);
  const [asked, setAsked] = React.useState(false);
  const [solving, setSolving] = React.useState(false);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shownRow, setShownRow] = React.useState<string | null>(null);
  const [canvasView, setCanvasView] = React.useState<CanvasView>('motor');
  const [showMotorPhases, setShowMotorPhases] = React.useState(true);
  const [showMotorPoles, setShowMotorPoles] = React.useState(true);
  const [rotorAngleDeg, setRotorAngleDeg] = React.useState(0);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeDockSlot, setThreeDockSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeResetSignal, setThreeResetSignal] = React.useState(0);
  const [knowledgePassed, setKnowledgePassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const checkRef = React.useRef<HTMLDivElement | null>(null);
  const mountedRef = React.useRef(true);
  const inFlightRef = React.useRef(false);
  const solveAbort = useLessonSolveAbort();
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const holdDone = holdComplete(progress);
  const loadDone = loadComplete(progress);
  const ironDone = ironComplete(progress);
  const mapDone = mapComplete(progress);
  const labDone = motorLossesLabComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !holdDone
    ? 'design'
    : !loadDone && requestedStage === 'solve'
      ? 'mesh'
      : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterSolve === null || !ironDone
    ? lessonStage
    : afterSolve === 'check' && labDone
      ? 'check'
      : 'map';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  const data = hasSolvedMap(progress) ? solvedData : null;
  const wanted = solvedData === null && (hasSolvedMap(progress) || (asked && canSolveMap(progress)));

  React.useEffect(() => {
    if (!wanted || solving || solveError !== null || inFlightRef.current) return;
    inFlightRef.current = true;
    setSolving(true);
    const signal = solveAbort.start();
    solveClient.fetchLossesSolve(signal).then((result) => {
      if (mountedRef.current) setSolvedData(result);
    }).catch((error: unknown) => {
      if (signal.aborted) return; // The learner left the lesson: not a failure.
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The solve did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(false);
    });
  }, [solveAbort, solveClient, solveError, solving, wanted]);

  React.useEffect(() => {
    if (asked && solvedData && canSolveMap(progress)) dispatch({ type: 'solved', key: MAP_KEY });
  }, [asked, progress, solvedData]);

  const ask = () => {
    setSolveError(null);
    setAsked(true);
  };
  const waiting = asked && canSolveMap(progress) && !hasSolvedMap(progress);
  const busy = solving || waiting;

  React.useEffect(() => {
    if (geometry) return undefined;
    let cancelled = false;
    solveClient.fetchSpeedGearGeometry().then((result) => {
      if (!cancelled && mountedRef.current) setGeometry(result);
    }).catch(() => { /* Canvas falls back cleanly. */ });
    return () => { cancelled = true; };
  }, [geometry, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after: MotorLossesAfterSolve | null = nextPanel === 'map' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterSolve(after);
    setShownRow(null);
    if (nextPanel === 'map') setCanvasView('map');
    else if (nextPanel === 'design') setCanvasView((curr) => (curr === '3d' ? '3d' : 'motor'));
    else if (nextPanel === 'mesh') setCanvasView((curr) => (curr === 'motor' || curr === '3d' ? curr : 'bars'));
    else if (nextPanel === 'solve') setCanvasView('bars');
  }, [onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    if (storedStage === 'solve') openPanel(storedAfterRef.current ?? storedStage);
    else if (storedStage === 'mesh') openPanel(storedStage);
  });
  React.useEffect(() => {
    if (checkOpen) checkRef.current?.focus({ preventScroll: true });
  }, [checkOpen]);
  React.useEffect(() => {
    if (labDone && knowledgePassed) setLessonComplete(LESSON_ID, true);
  }, [knowledgePassed, labDone, setLessonComplete]);

  // Bare-motor operating points on 48 V
  const holdSplit = React.useMemo(() => (data ? powerSplit(data, HOLD_TORQUE_NM, 0) : null), [data]);
  const loadSplit = React.useMemo(() => (data ? powerSplit(data, HOLD_TORQUE_NM, LOAD_SPEED_RPM) : null), [data]);
  const lightTorque = data ? data.torque_Nm[1] : 1.1;
  const ironSplits = React.useMemo(() => (
    data ? IRON_SPEEDS.map((rpm) => powerSplit(data, lightTorque, rpm)) : []
  ), [data, lightTorque]);
  const best = React.useMemo(() => (data ? bestEfficiency(data) : null), [data]);
  const bestSplit = React.useMemo(() => (
    data && best ? powerSplit(data, best.torqueNm, best.speedRpm) : null
  ), [best, data]);
  const poles = geometry?.config.rotor.pole_count ?? data?.pole_count ?? 14;
  const ironRatio = ironSplits[0] && ironSplits[1] && ironSplits[0].ironW > 0
    ? ironSplits[1].ironW / ironSplits[0].ironW : null;
  const crossoverRpm = React.useMemo(() => estimateIronCrossoverRpm(data), [data]);

  const panelComplete: Record<Panel, boolean> = {
    design: holdDone,
    mesh: loadDone,
    solve: ironDone,
    map: mapDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [holdDone, loadDone, ironDone, mapDone, labDone && knowledgePassed];
    const available = [true, holdDone, loadDone, ironDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id,
      label: item.label,
      complete: complete[index],
      available: available[index],
    }));
  }, [holdDone, ironDone, knowledgePassed, labDone, loadDone, mapDone]);

  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 6 · Lesson 20',
    lessonNumber: 20,
    lessonCount: 22,
    title: 'Losses & 2D Efficiency Map',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const terms: LessonTerm[] = [...BASE_TERMS, ...(ironDone ? MAP_TERMS : [])];
  const solvingNote = 'Solving the 48 V loss & efficiency map…';

  const footerHint = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote : undefined;
  const hintTone = solveError ? 'warn' as const : undefined;

  const optionLabel = <T extends string>(
    options: ReadonlyArray<{ id: T; label: string }>,
    id: T | null,
  ) => options.find((item) => item.id === id)?.label;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );

  const lossesRecap = (
    <Ch3Disclosure title="Recap from earlier lessons" badge="L12–L19" defaultOpen={false}>
      <Ch3RecapBridge
        kicker="Chapter 6 · Inside coilEM’s Losses & Efficiency Map"
        items={[
          {
            badge: 'L12 · L15',
            title: 'Torque costs copper heat',
            tone: 'amber',
            body: <>Producing torque requires phase current, dissipating 3·I²·R watts in the winding.</>,
          },
          {
            badge: 'L19',
            title: 'Torque–speed envelope',
            tone: 'cyan',
            body: <>Now ask what electrical power costs at every point inside that 48 V envelope.</>,
          },
          {
            badge: 'L20 · New',
            title: 'Losses & 2D Efficiency Map',
            tone: 'emerald',
            highlight: true,
            body: <>Separate Shaft Work, Copper, Hysteresis, and Eddy losses, then read coilEM’s 2D map.</>,
          },
        ]}
      />
    </Ch3Disclosure>
  );

  const designSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict shaft work at stall (0 rpm)',
      status: progress.holdPrediction !== null ? 'done' : 'active',
      summary: optionLabel(HOLD_OPTIONS, progress.holdPrediction),
      content: (
        <>
          <LessonQuestion>Hold {fmtTorque(HOLD_TORQUE_NM)} at standstill (0 rpm). How much electrical input power becomes shaft work?</LessonQuestion>
          <LessonChoices
            label="Work at stall prediction"
            options={HOLD_OPTIONS}
            value={progress.holdPrediction}
            correctId={holdDone ? CORRECT_HOLD_WORK_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-hold', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Solve 48 V loss & efficiency map',
      status: holdDone ? 'done' : progress.holdPrediction !== null ? 'active' : 'locked',
      summary: holdSplit ? `0 W work · ${fmtHeat(holdSplit.copperW)} copper` : undefined,
      content: !holdDone ? (
        <>
          <p className="lesson-lab-note">Solve copper and stator-iron losses across the motor’s 48 V speed–torque map.</p>
          <button
            type="button"
            className="learning-primary-button"
            disabled={busy || (asked && !solveError)}
            onClick={() => { ask(); }}
          >
            {busy ? 'Solving…' : 'Solve the loss & efficiency map'}
          </button>
        </>
      ) : (
        <p className="lesson-lab-note">
          At stall (0 rpm): <strong>0 W</strong> shaft work, <strong>{holdSplit ? fmtHeat(holdSplit.copperW) : '…'}</strong> DC copper heat, 0 W iron loss.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: holdDone ? 'done' : 'locked',
      summary: holdSplit ? `0% efficient · ${fmtHeat(holdSplit.copperW)} copper` : undefined,
      content: holdSplit ? (
        <>
          <Ch3Verdict
            tone={progress.holdPrediction === CORRECT_HOLD_WORK_PREDICTION ? 'good' : 'bad'}
            title={`0% efficient at stall: 100% of ${fmtHeat(holdSplit.copperW)} is copper heat`}
            tag="ω = 0 rpm"
          >
            <ul className="ch3-verdict-list">
              <li><strong>Zero shaft work:</strong> P_out = τ · ω = {fmtTorque(HOLD_TORQUE_NM)} × 0 = 0 W.</li>
              <li><strong>Active stack + ends:</strong> ~62% ({fmtHeat(holdSplit.copperW * 0.62)}) slot copper + ~38% ({fmtHeat(holdSplit.copperW * 0.38)}) end turns; 0 W iron loss (f_e = 0 Hz).</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Static holding uses Km, not %"
            equation="P_Cu = 3 · I² · R = (τ ÷ Km)²"
            note={data?.Km_Nm_per_sqrt_W ? `At Km = ${data.Km_Nm_per_sqrt_W.toFixed(2)} N·m/√W, holding 6.00 N·m always costs ${fmtHeat(holdSplit.copperW)} (20 °C).` : undefined}
            tone="amber"
          />
        </>
      ) : null,
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict copper heat at ${fmtRpm(LOAD_SPEED_RPM)}`,
      status: progress.spinPrediction !== null ? 'done' : 'active',
      summary: optionLabel(SPIN_OPTIONS, progress.spinPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Keep torque at <strong>{fmtTorque(HOLD_TORQUE_NM)}</strong> and spin at {fmtRpm(LOAD_SPEED_RPM)} (below base speed) → shaft work jumps 0 → <strong>{loadSplit ? fmtHeat(loadSplit.outW) : '565 W'}</strong>.</p>
          <LessonQuestion>Now delivering 565 W of shaft work at the same torque, copper heat (3·I²·R) will…</LessonQuestion>
          <LessonChoices
            label="Copper heat when spinning prediction"
            options={SPIN_OPTIONS}
            value={progress.spinPrediction}
            correctId={loadDone ? CORRECT_SPIN_COPPER_PREDICTION : undefined}
            onChange={(prediction) => {
              dispatch({ type: 'predict-spin', prediction });
              setCanvasView((curr) => (curr === 'motor' || curr === '3d' ? curr : 'bars'));
            }}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: loadDone ? 'done' : 'locked',
      summary: loadSplit ? `Copper flat (${fmtHeat(loadSplit.copperW)}) → ${fmtPct(loadSplit.efficiencyPct)} η` : undefined,
      content: loadSplit && holdSplit ? (
        <Ch3Verdict
          tone={progress.spinPrediction === CORRECT_SPIN_COPPER_PREDICTION ? 'good' : 'bad'}
          title={`Copper stays ${fmtHeat(loadSplit.copperW)}; efficiency jumps 0% → ${fmtPct(loadSplit.efficiencyPct)}`}
          tag="MTPA sweet spot"
        >
          <ul className="ch3-verdict-list">
            <li><strong>Same torque = same current:</strong> below base speed, 6.00 N·m uses the same current whether standing still or spinning at 900 rpm.</li>
            <li><strong>Speed buys shaft work:</strong> output climbs to {fmtHeat(loadSplit.outW)} while copper stays flat at {fmtHeat(loadSplit.copperW)}.</li>
            <li><strong>Iron loss appears:</strong> 14 poles at 900 rpm = {Math.round(electricalFreqHz(LOAD_SPEED_RPM, poles))} Hz alternating flux → {fmtHeat(loadSplit.ironW)} core heat.</li>
          </ul>
        </Ch3Verdict>
      ) : null,
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict iron heat at 2× speed',
      status: progress.ironPrediction !== null ? 'done' : 'active',
      summary: optionLabel(IRON_OPTIONS, progress.ironPrediction),
      content: (
        <>
          <p className="lesson-lab-note">At light torque ({fmtTorque(lightTorque)}), copper is ~1.1 W; at 500 rpm (58 Hz), stator iron burns <strong>{ironSplits[0] ? fmtHeat(ironSplits[0].ironW) : '…'}</strong>.</p>
          <LessonQuestion>Double speed from 500 rpm (58 Hz) to 1,000 rpm (117 Hz) at the same light torque. Stator iron heat will…</LessonQuestion>
          <LessonChoices
            label="Iron heat at double speed prediction"
            options={IRON_OPTIONS}
            value={progress.ironPrediction}
            correctId={ironDone ? CORRECT_IRON_SCALING_PREDICTION : undefined}
            onChange={(prediction) => { dispatch({ type: 'predict-iron', prediction }); setCanvasView('bars'); }}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: ironDone ? 'done' : 'locked',
      summary: ironRatio ? `Iron jumps ${ironRatio.toFixed(2)}× (f + f²)` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.ironPrediction === CORRECT_IRON_SCALING_PREDICTION ? 'good' : 'bad'}
            title={`Iron jumps ${ironRatio ? `${ironRatio.toFixed(2)}×` : '…'} (${ironSplits[0] ? fmtHeat(ironSplits[0].ironW) : '…'} → ${ironSplits[1] ? fmtHeat(ironSplits[1].ironW) : '…'})`}
            tag="f + f²"
          >
            <ul className="ch3-verdict-list">
              <li><strong>Hysteresis (∝ f):</strong> doubles ({ironSplits[0] ? fmtHeat(splitIronLoss(ironSplits[0].ironW, IRON_SPEEDS[0], crossoverRpm).hystW) : '…'} → {ironSplits[1] ? fmtHeat(splitIronLoss(ironSplits[1].ironW, IRON_SPEEDS[1], crossoverRpm).hystW) : '…'}).</li>
              <li><strong>Eddy (∝ f²):</strong> quadruples ({ironSplits[0] ? fmtHeat(splitIronLoss(ironSplits[0].ironW, IRON_SPEEDS[0], crossoverRpm).eddyW) : '…'} → {ironSplits[1] ? fmtHeat(splitIronLoss(ironSplits[1].ironW, IRON_SPEEDS[1], crossoverRpm).eddyW) : '…'}), overtaking past ~{Math.round(crossoverRpm).toLocaleString()} rpm.</li>
              <li><strong>Past base speed:</strong> FW current raises copper ({ironSplits[2] ? fmtHeat(ironSplits[2].copperW) : '…'} → {ironSplits[3] ? fmtHeat(ironSplits[3].copperW) : '…'}) while iron hits {ironSplits[3] ? fmtHeat(ironSplits[3].ironW) : '…'}.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Inspect coilEM’s spatial Loss map"
            equation="Open “Loss map” tab → Iron / Hyst. / Eddy / Copper"
            note="Tooth tips glow hottest in Eddy mode while yoke iron runs cooler."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const mapSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict peak efficiency island',
      status: progress.islandPrediction !== null ? 'done' : 'active',
      summary: optionLabel(ISLAND_OPTIONS, progress.islandPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Every reachable (rpm, N·m) point is colored by η = P_out / (P_out + P_Cu + P_Fe).</p>
          <LessonQuestion>With low-speed copper (left) and high-speed iron + FW (right &amp; bottom), where does the peak efficiency island live?</LessonQuestion>
          <LessonChoices
            label="Peak efficiency island prediction"
            options={ISLAND_OPTIONS}
            value={progress.islandPrediction}
            correctId={mapDone ? CORRECT_PEAK_ISLAND_PREDICTION : undefined}
            onChange={(prediction) => { dispatch({ type: 'predict-island', prediction }); setCanvasView('map'); }}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: mapDone ? 'done' : 'locked',
      summary: best ? `Peak ${fmtPct(best.efficiencyPct)} @ ${fmtTorque(best.torqueNm)}, ${fmtRpm(best.speedRpm)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.islandPrediction === CORRECT_PEAK_ISLAND_PREDICTION ? 'good' : 'bad'}
            title={`Peak island: ${best ? fmtPct(best.efficiencyPct) : '…'} at ${best ? `${fmtTorque(best.torqueNm)}, ${fmtRpm(best.speedRpm)}` : '…'}`}
            tag="4 map zones"
          >
            <ul className="ch3-verdict-list">
              <li><strong>Left edge:</strong> copper cliff (0% at stall, rising fast with rpm).</li>
              <li><strong>Bottom band:</strong> light-torque iron drag dominates small shaft output.</li>
              <li><strong>Center (~base speed):</strong> shaft work outpaces both → {best ? fmtPct(best.efficiencyPct) : '94%'} peak island.</li>
              <li><strong>Far right (FW):</strong> f² eddy heat + negative I_d copper pull η back down.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Reading coilEM’s workspace controls"
            equation="MTPA minimizes I²·R  ·  Least-loss trims (Copper + Iron)"
            note="Hover any cell for exact η%, Work, Copper, and Iron."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const activeSections = panel === 'design' ? designSections
    : panel === 'mesh' ? meshSections
      : panel === 'solve' ? solveSections
        : mapSections;
  const activeRecommendedId = panel === 'design'
    ? (progress.holdPrediction === null ? 'predict' : !holdDone ? 'run' : 'result')
    : panel === 'mesh'
      ? (progress.spinPrediction === null ? 'predict' : 'result')
      : panel === 'solve'
        ? (progress.ironPrediction === null ? 'predict' : 'result')
        : (progress.islandPrediction === null ? 'predict' : 'result');

  const exerciseControls = (
    <>
      {panel === 'design' ? lossesRecap : null}
      <LessonAccordion
        label={`${panelItem.label} steps`}
        resetKey={panel}
        recommendedId={activeRecommendedId}
        items={activeSections}
      />
    </>
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'map' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const barRows: LossAnatomyRow[] = panel === 'design' && holdSplit ? [
    { id: 'hold', label: '6.00 N·m · 0 rpm (stall)', split: holdSplit },
  ] : panel === 'mesh' && holdSplit && loadSplit ? (
    loadDone ? [
      { id: 'hold', label: '6.00 N·m · 0 rpm (stall)', split: holdSplit },
      { id: 'load', label: '6.00 N·m · 900 rpm (MTPA)', split: loadSplit },
    ] : [
      { id: 'hold', label: '6.00 N·m · 0 rpm (stall)', split: holdSplit },
    ]
  ) : panel === 'solve' && ironSplits[0] ? (
    ironDone
      ? IRON_SPEEDS.map((rpm, index): LossAnatomyRow | null => {
        const split = ironSplits[index];
        return split ? {
          id: `iron:${rpm}`,
          label: `${fmtTorque(lightTorque)} · ${fmtRpm(rpm)} (${Math.round(electricalFreqHz(rpm, poles))} Hz)`,
          split,
        } : null;
      }).filter((row): row is LossAnatomyRow => row !== null)
      : [{ id: 'iron:500', label: `${fmtTorque(lightTorque)} · 500 rpm (58 Hz)`, split: ironSplits[0] }]
  ) : bestSplit && holdSplit && loadSplit ? [
    { id: 'hold', label: 'Stall · 6.00 N·m @ 0 rpm', split: holdSplit },
    { id: 'load', label: 'Loaded · 6.00 N·m @ 900 rpm', split: loadSplit },
    { id: 'best', label: `Peak island · ${best ? `${fmtTorque(best.torqueNm)} @ ${fmtRpm(best.speedRpm)}` : ''}`, split: bestSplit },
    ...(ironSplits[3] ? [{ id: 'fast', label: `Field weakening · ${fmtTorque(lightTorque)} @ 3,000 rpm`, split: ironSplits[3] }] : []),
  ] : [];

  const activeBarRow = barRows.find((row) => row.id === shownRow) ?? barRows[barRows.length - 1] ?? null;
  const shownSplit: PowerSplit | null = activeBarRow?.split ?? holdSplit;
  const shownLabel = activeBarRow?.label ?? '6.00 N·m · 0 rpm';
  const ironRevealed = loadDone;
  const shownIronParts = shownSplit ? splitIronLoss(shownSplit.ironW, shownSplit.speedRpm, crossoverRpm) : null;

  const mapMarkers: EfficiencyMapMarker[] = [
    ...(holdSplit ? [{ id: 'hold', torqueNm: holdSplit.torqueNm, speedRpm: 0, label: 'Stall (0%)' }] : []),
    ...(loadSplit ? [{ id: 'load', torqueNm: loadSplit.torqueNm, speedRpm: loadSplit.speedRpm, label: `6 N·m @ 900 (${fmtPct(loadSplit.efficiencyPct)})`, active: panel === 'mesh' }] : []),
    ...(ironDone && ironSplits[0] ? [{ id: 'i500', torqueNm: lightTorque, speedRpm: 500, label: '500 rpm' }] : []),
    ...(ironDone && ironSplits[3] ? [{ id: 'i3000', torqueNm: lightTorque, speedRpm: 3000, label: '3,000 rpm (FW)', active: panel === 'solve' }] : []),
  ];

  const allPointsRows: ReadonlyArray<{ label: string; split: PowerSplit | null; show: boolean }> = [
    { label: '6.00 N·m, 0 rpm (stall)', split: holdSplit, show: holdDone },
    { label: '6.00 N·m, 900 rpm (MTPA)', split: loadSplit, show: loadDone },
    ...IRON_SPEEDS.map((rpm, i) => ({
      label: `${fmtTorque(lightTorque)}, ${fmtRpm(rpm)} (${Math.round(electricalFreqHz(rpm, poles))} Hz)`,
      split: ironSplits[i] ?? null,
      show: ironDone,
    })),
    { label: `Peak island (${best ? `${fmtTorque(best.torqueNm)}, ${fmtRpm(best.speedRpm)}` : ''})`, split: bestSplit, show: mapDone },
  ].filter((row) => row.show && row.split !== null);

  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = [
    { id: 'motor', label: '2D motor' },
    { id: '3d', label: '3D motor' },
    { id: 'bars', label: 'Power & losses', disabled: !data },
    { id: 'lossmap', label: 'Loss map', disabled: !data },
    { id: 'map', label: 'Efficiency map', disabled: !data || !ironDone },
    { id: 'points', label: 'All points', disabled: !data },
  ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled)
    ? canvasView : 'motor';

  // Energize the 2D/3D motor config with the actual solved phase current (from P_Cu = 3·I²·R)
  // so coilEM's Phases waveforms (flat 0.00 Hz DC at stall vs. scrolling AC when spinning)
  // and N/S stator tooth poles reflect the active operating point.
  const energizedConfig = React.useMemo(() => {
    if (!geometry) return undefined;
    if (!shownSplit) return geometry.config;
    const phaseR = readWindingResistance(geometry.geometry.metadata?.winding_resistance)?.phase_resistance_ohm;
    const iRms = typeof phaseR === 'number' && phaseR > 0 && shownSplit.copperW > 0
      ? Math.sqrt(shownSplit.copperW / (3 * phaseR))
      : 13.5;
    const iPeak = Math.max(0.5, iRms * Math.SQRT2);
    return {
      ...geometry.config,
      solve_params: {
        ...geometry.config.solve_params,
        current_amplitude_A: iPeak,
      },
    };
  }, [geometry, shownSplit]);

  const operatingVisual = React.useMemo<MotorOperatingVisual | null>(() => {
    if (!shownSplit) return null;
    const copperGlow = Math.min(1, Math.max(0.12, shownSplit.copperW / 38));
    const ironGlow = shownSplit.speedRpm <= 0.5 ? 0 : Math.min(1, Math.max(0, shownSplit.ironW / 24));
    return {
      torqueNm: shownSplit.torqueNm,
      speedRpm: shownSplit.speedRpm,
      copperHeatW: shownSplit.copperW,
      ironHeatW: shownSplit.ironW,
      shaftWorkW: shownSplit.outW,
      efficiencyPct: shownSplit.efficiencyPct,
      copperGlow,
      ironGlow,
    };
  }, [shownSplit]);

  const motorSpinning = Boolean(
    operatingVisual && operatingVisual.speedRpm > 0.5 && (shownView === 'motor' || shownView === '3d'),
  );
  const visualSpinRpm = operatingVisual && operatingVisual.speedRpm > 0.5
    ? Math.min(36, Math.max(8, operatingVisual.speedRpm / 45))
    : 0;
  const motorPreviewRpm = operatingVisual ? visualSpinRpm : 0;

  React.useEffect(() => {
    if (!motorSpinning || visualSpinRpm <= 0) {
      if (!operatingVisual || operatingVisual.speedRpm <= 0.5) setRotorAngleDeg(0);
      return undefined;
    }
    let rafId = 0;
    let lastTime = performance.now();
    const degPerSec = visualSpinRpm * 6;
    const tick = (now: number) => {
      const dt = Math.min(0.08, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      setRotorAngleDeg((angle) => (angle + degPerSec * dt) % 360);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [motorSpinning, operatingVisual, visualSpinRpm]);

  const motorEnergyHud = operatingVisual ? (() => {
    const stalled = operatingVisual.speedRpm <= 0.5;
    const inW = Math.max(0.01, operatingVisual.shaftWorkW + operatingVisual.copperHeatW + operatingVisual.ironHeatW);
    const workPct = (operatingVisual.shaftWorkW / inW) * 100;
    const cuPct = (operatingVisual.copperHeatW / inW) * 100;
    const fePct = (operatingVisual.ironHeatW / inW) * 100;
    const elecHz = Math.round(electricalFreqHz(operatingVisual.speedRpm, poles));
    return (
      <div className={`ch6-motor-energy-hud${stalled ? ' is-stall' : ' is-spin'}`} aria-live="polite">
        <div className="ch6-motor-hud-head">
          <span className="ch6-motor-hud-dot" aria-hidden="true" />
          <strong>
            {stalled
              ? `STALL · ${fmtTorque(operatingVisual.torqueNm)} @ 0 rpm (DC · 0 Hz)`
              : `SPINNING · ${fmtTorque(operatingVisual.torqueNm)} @ ${fmtRpm(operatingVisual.speedRpm)} (${elecHz} Hz AC · slow-mo)`}
          </strong>
          <span className="ch6-motor-hud-eta">
            {fmtPct(operatingVisual.efficiencyPct)} eff.
          </span>
        </div>
        <div className="ch6-motor-hud-bar" role="presentation">
          {workPct > 0.2 ? <i className="is-work" style={{ width: `${workPct.toFixed(1)}%` }} /> : null}
          {cuPct > 0.2 ? <i className="is-copper" style={{ width: `${cuPct.toFixed(1)}%` }} /> : null}
          {fePct > 0.2 ? <i className="is-iron" style={{ width: `${fePct.toFixed(1)}%` }} /> : null}
        </div>
        <div className="ch6-motor-hud-stats">
          <span><strong>{fmtHeat(inW)}</strong> in</span>
          <span>→</span>
          <span className="is-work"><strong>{fmtHeat(operatingVisual.shaftWorkW)}</strong> work</span>
          <span>+</span>
          <span className="is-copper"><strong>{fmtHeat(operatingVisual.copperHeatW)}</strong> Cu heat</span>
          {operatingVisual.ironHeatW > 0.05 || ironRevealed ? (
            <>
              <span>+</span>
              <span className="is-iron"><strong>{fmtHeat(operatingVisual.ironHeatW)}</strong> iron</span>
            </>
          ) : (
            <span className="is-muted">· 0 W iron (static flux)</span>
          )}
        </div>
      </div>
    );
  })() : null;

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport
      label={operatingVisual
        ? operatingVisual.speedRpm <= 0.5
          ? `2D motor · Stall ${fmtTorque(operatingVisual.torqueNm)} @ 0 rpm · DC current heats copper slots`
          : `2D motor · ${fmtTorque(operatingVisual.torqueNm)} @ ${fmtRpm(operatingVisual.speedRpm)} · ${fmtHeat(operatingVisual.shaftWorkW)} shaft work`
        : '12 slots · 14 poles · 120 mm OD × 40 mm stack · 48 V bare motor'}
      className="mc-field-viewport"
    >
      <div className={`mc-field-stack${motorEnergyHud ? '' : ' is-field-only'}`}>
        <div className="mc-field-view">
          {geometry && energizedConfig ? (
            <MotorCanvas
              geometry={geometry.geometry}
              mesh={null}
              mode="geometry"
              layer={operatingVisual && showMotorPhases ? 'phases' : 'none'}
              overlays={NO_CANVAS_OVERLAYS}
              rotorAngleDeg={rotorAngleDeg}
              rotorTurning={motorSpinning}
              showToothPoles={Boolean(operatingVisual && showMotorPoles)}
              previewRpm={motorPreviewRpm}
              windingType={energizedConfig.winding.type}
              config={energizedConfig}
              plainWinding={!operatingVisual || !showMotorPhases}
              operatingVisual={operatingVisual}
              navigationSlot={zoomSlot}
            />
          ) : <p className="mc-empty">Drawing the motor…</p>}
        </div>
        {motorEnergyHud}
      </div>
    </LessonLabViewport>
  ) : shownView === '3d' ? (
    <LessonLabViewport
      label={operatingVisual
        ? operatingVisual.speedRpm <= 0.5
          ? `3D motor · Stall ${fmtTorque(operatingVisual.torqueNm)} @ 0 rpm · slot + end-turn copper glow · drag to orbit`
          : `3D motor · ${fmtTorque(operatingVisual.torqueNm)} @ ${fmtRpm(operatingVisual.speedRpm)} · drag to orbit`
        : '3D view · 12s/14p inrunner · drag to orbit'}
      className="mc-field-viewport"
    >
      <div className={`mc-field-stack${motorEnergyHud ? '' : ' is-field-only'}`}>
        <div className="ch3-three-stage">
          {geometry && energizedConfig ? (
            <PublicMotor3D
              config={energizedConfig}
              geometry={geometry.geometry}
              resetSignal={threeResetSignal}
              rotorAngleDeg={rotorAngleDeg}
              explodedAmount={0}
              plainWinding={false}
              showPhases={Boolean(operatingVisual && showMotorPhases)}
              showToothPoles={Boolean(operatingVisual && showMotorPoles)}
              previewRpm={motorPreviewRpm}
              operatingVisual={operatingVisual}
              controlsInDock
              dockSlot={threeDockSlot}
            />
          ) : <p className="mc-empty">Loading 3D motor…</p>}
        </div>
        {motorEnergyHud}
      </div>
    </LessonLabViewport>
  ) : shownView === 'lossmap' ? (
    <LessonLabViewport label="coilEM Spatial Loss Map · 12s/14p cross-section" className="is-centered">
      <MotorLossZonesBoard
        split={shownSplit}
        poles={poles}
        crossoverRpm={crossoverRpm}
        label={shownLabel}
        defaultMode={shownSplit && shownSplit.speedRpm <= 0.5 ? 'copper' : 'iron'}
      />
    </LessonLabViewport>
  ) : shownView === 'map' ? (
    <LessonLabViewport label="coilEM 2D Efficiency Map · 48 V · hover any cell" className="is-centered">
      {data ? (
        <InteractiveEfficiencyMap
          title="48 V 2D Efficiency Map · 12s/14p Bare Motor"
          subtitle="Hover any reachable (rpm, N·m) cell to inspect efficiency, shaft work, copper heat, iron heat, and zone."
          data={data}
          markers={mapMarkers}
          defaultGuideOpen={panel === 'map' && mapDone}
          showControlNote
        />
      ) : <p className="mc-empty">{busy ? solvingNote : 'Solve the map first.'}</p>}
    </LessonLabViewport>
  ) : shownView === 'points' ? (
    <LessonLabViewport label="Bare-motor loss breakdown across tested operating points" className="is-centered">
      {allPointsRows.length > 0 ? (
        <div className="ch3-visual-board">
          <div className="ch3-board-head">
            <div>
              <h3 className="ch3-board-title">Tested operating points · 48 V</h3>
              <p className="ch3-board-sub">Known loss subtotal = DC copper (20 °C, stack + ends) + stator iron (hysteresis + eddy).</p>
            </div>
            <span className="ch3-badge is-cyan">{allPointsRows.length} points</span>
          </div>
          <table className="mc-table is-plain">
            <thead>
              <tr>
                <th scope="col">Operating point</th>
                <th scope="col">Shaft work</th>
                <th scope="col">Copper heat</th>
                <th scope="col">Stator iron</th>
                <th scope="col">Efficiency</th>
              </tr>
            </thead>
            <tbody>
              {allPointsRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td>{fmtHeat(row.split!.outW)}</td>
                  <td>{fmtHeat(row.split!.copperW)}</td>
                  <td>{ironRevealed ? fmtHeat(row.split!.ironW) : PENDING}</td>
                  <td><strong>{fmtPct(row.split!.efficiencyPct)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="mc-empty">Solve the map first.</p>}
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label="coilEM Losses breakdown · electrical power → work + heat" className="is-centered">
      {barRows.length > 0 ? (
        <LossAnatomyBoard
          title={panel === 'solve' ? 'Iron loss rises faster than speed (f + f²)' : 'Where the electrical power goes'}
          subtitle="Click any row to inspect its exact Copper, Hysteresis, and Eddy breakdown."
          rows={barRows}
          shownId={activeBarRow?.id ?? null}
          onSelectRow={setShownRow}
          crossoverRpm={crossoverRpm}
          poles={poles}
          showIronSplit={ironDone}
          showSubtotalNote={ironDone}
        />
      ) : <p className="mc-empty">{busy ? solvingNote : 'Predict first, then solve the loss map.'}</p>}
    </LessonLabViewport>
  );

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Loss & efficiency metrics"
      summary="Live copper, hysteresis, eddy, and efficiency readouts on 48 V."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid
        items={[
          {
            label: 'Shaft efficiency',
            value: shownSplit ? fmtPct(shownSplit.efficiencyPct) : PENDING,
            sub: shownSplit ? `${fmtTorque(shownSplit.torqueNm)} @ ${fmtRpm(shownSplit.speedRpm)}` : 'Solve map',
            tone: shownSplit ? (shownSplit.efficiencyPct >= 85 ? 'emerald' : shownSplit.efficiencyPct === 0 ? 'rose' : 'amber') : 'neutral',
            pending: !shownSplit,
          },
          {
            label: 'Copper heat',
            value: shownSplit ? fmtHeat(shownSplit.copperW) : PENDING,
            sub: '3·I²·R (stack + ends)',
            tone: 'amber',
            pending: !shownSplit,
          },
          {
            label: 'Stator iron heat',
            value: shownSplit && ironRevealed ? fmtHeat(shownSplit.ironW) : PENDING,
            sub: shownSplit && ironDone && shownIronParts
              ? `H ${fmtHeat(shownIronParts.hystW)} · E ${fmtHeat(shownIronParts.eddyW)}`
              : shownSplit && ironRevealed ? `${Math.round(electricalFreqHz(shownSplit.speedRpm, poles))} Hz elec.` : 'Revealed in Load',
            tone: 'cyan',
            pending: !(shownSplit && ironRevealed),
          },
          {
            label: 'Peak efficiency',
            value: best && mapDone ? fmtPct(best.efficiencyPct) : PENDING,
            sub: best && mapDone ? `${fmtTorque(best.torqueNm)} @ ${fmtRpm(best.speedRpm)}` : 'Revealed in Map',
            tone: 'emerald',
            pending: !(best && mapDone),
          },
        ]}
      />

      <LossSplitGaugeSvg
        label={shownLabel}
        split={shownSplit}
        crossoverRpm={crossoverRpm}
        poles={poles}
        showIronSplit={ironDone}
      />


      <Ch3Disclosure title="Exact point breakdown" badge={shownSplit ? fmtPct(shownSplit.efficiencyPct) : PENDING}>
        <dl className="back-emf-readout">
          <Readout label="Shaft work" value={shownSplit ? fmtHeat(shownSplit.outW) : null} formula="τ × ω" />
          <Readout label="Copper (stack / ends)" value={shownSplit ? `${fmtHeat(shownSplit.copperW * 0.62)} / ${fmtHeat(shownSplit.copperW * 0.38)}` : null} formula="3·I²·R @ 20 °C" />
          <Readout label="Hysteresis / Eddy" value={shownSplit && ironDone && shownIronParts ? `${fmtHeat(shownIronParts.hystW)} / ${fmtHeat(shownIronParts.eddyW)}` : null} formula={`crossover ~${Math.round(crossoverRpm)} rpm`} />
          <Readout label="Electrical freq." value={shownSplit ? `${Math.round(electricalFreqHz(shownSplit.speedRpm, poles))} Hz` : null} formula="(14/2) × rpm / 60" />
        </dl>
      </Ch3Disclosure>

      <Ch3Disclosure title="Loss rules learned" badge={`${[holdDone, loadDone, ironDone, mapDone].filter(Boolean).length}/4`}>
        <ol className="mc-derivation">
            <li>At stall (0 rpm), efficiency is 0%: 100% of electrical input becomes DC copper heat.</li>
          {loadDone ? <li>At constant MTPA torque, spinning multiplies shaft work linearly while copper stays nearly constant.</li> : null}
          {ironDone ? <li>Stator iron combines hysteresis (∝ f) and lamination eddy (∝ f²), concentrating hottest at tooth tips.</li> : null}
          {mapDone ? <li>The 2D efficiency map peaks in a mid-torque island near base speed, falling on the left (copper), bottom (light-load iron), and right (FW + f²).</li> : null}
        </ol>
      </Ch3Disclosure>

      <Ch3Disclosure title="Key terms" badge={`${terms.length}`}>
        <LessonTerms terms={terms} />
      </Ch3Disclosure>

      <Ch3Disclosure title="How coilEM models losses">
        <p className="lesson-lab-note">Modeled (known loss subtotal): 20 °C DC copper (active slot length + overhanging end turns) and Steinmetz stator iron (hysteresis ∝ f + lamination eddy ∝ f²) across the 48 V d–q flux map.</p>
        <p className="lesson-lab-note">Not modeled here: magnet eddy currents, AC copper skin/proximity effects, bearing &amp; windage drag, and inverter switching losses.</p>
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
            <LessonDock
              tabs={views}
              tab={shownView}
              onTab={setCanvasView}
              end={shownView === 'motor' ? <span ref={setZoomSlot} /> : shownView === '3d' ? (
                <button
                  type="button"
                  className="public-dock-reset-view"
                  title="Reset the 3D camera"
                  onClick={() => setThreeResetSignal((n) => n + 1)}
                >
                  Reset view
                </button>
              ) : undefined}
            >
              {shownView === 'motor' && operatingVisual ? (
                <div className="ch6-motor-dock-bar">
                  <div className="ch6-motor-dock-group" role="group" aria-label="Motor display overlays">
                    <span className="ch6-motor-dock-label">Overlays</span>
                    <button
                      type="button"
                      className={`ch6-dock-chip${showMotorPhases ? ' is-active' : ''}`}
                      aria-pressed={showMotorPhases}
                      onClick={() => setShowMotorPhases((v) => !v)}
                    >
                      {operatingVisual.speedRpm <= 0.5 ? 'DC phases' : 'AC phases'}
                    </button>
                    <button
                      type="button"
                      className={`ch6-dock-chip${showMotorPoles ? ' is-active' : ''}`}
                      aria-pressed={showMotorPoles}
                      onClick={() => setShowMotorPoles((v) => !v)}
                    >
                      Tooth poles
                    </button>
                  </div>
                  {barRows.length > 1 ? (
                    <div className="ch6-motor-dock-group" role="group" aria-label="Compare operating points on motor">
                      <span className="ch6-motor-dock-label">Point</span>
                      {barRows.map((row) => (
                        <button
                          key={row.id}
                          type="button"
                          className={`ch6-dock-chip${activeBarRow?.id === row.id ? ' is-active' : ''}`}
                          aria-pressed={activeBarRow?.id === row.id}
                          onClick={() => setShownRow(row.id)}
                        >
                          {row.split && row.split.speedRpm <= 0.5
                            ? '0 rpm stall'
                            : row.split
                              ? `${Math.round(row.split.speedRpm).toLocaleString()} rpm`
                              : row.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {shownView === '3d' ? (
                <div className="ch6-motor-dock-bar is-3d">
                  <span ref={setThreeDockSlot} className="ch3-3d-dock-slot" />
                  {operatingVisual ? (
                    <div className="ch6-motor-dock-group" role="group" aria-label="3D motor overlays">
                      <button
                        type="button"
                        className={`ch6-dock-chip${showMotorPhases ? ' is-active' : ''}`}
                        aria-pressed={showMotorPhases}
                        onClick={() => setShowMotorPhases((v) => !v)}
                      >
                        {operatingVisual.speedRpm <= 0.5 ? 'DC phases' : 'AC phases'}
                      </button>
                      <button
                        type="button"
                        className={`ch6-dock-chip${showMotorPoles ? ' is-active' : ''}`}
                        aria-pressed={showMotorPoles}
                        onClick={() => setShowMotorPoles((v) => !v)}
                      >
                        Poles
                      </button>
                    </div>
                  ) : null}
                </div>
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
                ? 'Chapter 6 complete! Next in Chapter 7: pair this motor with a gearbox to build a complete joint actuator.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 20.`}
            >
              {knowledgePassed && onNextLesson ? (
                <button type="button" className="learning-primary-button" onClick={onNextLesson}>
                  Next lesson: {nextLessonLabel ?? 'Actuators: Gearboxes, Inertia & Holding Heat'}
                </button>
              ) : null}
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('map')}>← Review experiment</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
              </div>
            </LessonNextStep>
          )}
        >
          <p className="lesson-lab-note">Answer the questions in the center stage to complete Lesson 20.</p>
        </LessonLabPanel>
      ) : (
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker={`Experiment · ${panelItem.label}`}
          title="Losses & map lab"
          label="Current exercise"
          scrollTopKey={panel}
          footer={(
            <LessonNextStep hint={footerHint} tone={hintTone}>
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
            <button type="button" className="learning-primary-button" onClick={() => setSolveError(null)}>
              Try the solve again
            </button>
          ) : null}
        </LessonLabPanel>
      )}
    </LessonLab>
  );
};
