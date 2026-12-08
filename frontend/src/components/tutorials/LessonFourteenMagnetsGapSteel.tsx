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
import { LessonFieldPlayback } from './LessonFieldPlayback';
import { PENDING, Readout, fmtKt, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3RecapBridge,
  Ch3Verdict,
} from './motorConstantsVisuals';
import { FluxLoopBudgetSvg, IronCopperTradeoffBoard } from './chapterFourVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  MagnetCircuitLessonData, MotorConstantsGeometryData, MotorConstantsPlaybackData,
} from './lessonSolveTypes';
import {
  BASE, CORRECT_BALANCE_PREDICTION, CORRECT_FIELD_PREDICTION, CORRECT_GAP_PREDICTION,
  CORRECT_GRADE_PREDICTION, CORRECT_MAGNET_PREDICTION, DRIVE_CURRENT_A, GRADE_RATING_T,
  IRON_VARIANTS, MID_IRON, STRONG_GRADE, THICK_IRON, THICK_MAGNET, THIN_IRON, THIN_MAGNET,
  TIGHT_GAP, WIDE_GAP,
  balanceComplete, bestKmVariant, canSolve, completedMagnetCircuitLabProgress, createMagnetCircuitLabProgress,
  earnedOnShow, gapComplete, gradeComplete, hasSolved, loopComplete, magnetCircuitLabReducer, magnetComplete,
  magnetShare, percentChange, readStoredAfterMagnet, readStoredMagnetCircuitProgress, variantKey, variantKm,
} from './magnetCircuitLab';
import type {
  BalancePrediction, FieldPrediction, GapPrediction, GradePrediction, MagnetCircuitVariant,
  MagnetPrediction,
} from './magnetCircuitLab';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { MotorCanvas, NO_CANVAS_OVERLAYS } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import { RpmField } from '../../public/RpmField';
import {
  PUBLIC_FIELD_PLAYBACK_MAX_RPM, PUBLIC_FIELD_PLAYBACK_MIN_RPM,
} from '../../public/fieldPlaybackTiming';
import { formatResistance } from '../../public/windingResistance';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonFourteenMagnetsGapSteelProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type AfterMagnet = 'grade' | 'balance' | 'check';
type Panel = LearningLessonStage | AfterMagnet;
type CanvasView = 'motor' | '3d' | 'field' | 'results';

const LESSON_ID = 'magnets-gap-steel';
const DEFAULT_PLAYBACK_RPM = 20;

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Loop', title: 'The field travels in a loop', summary: 'A magnet’s flux has to get from one face round to the other. Follow the route it takes.' },
  { id: 'mesh', label: 'Gap', title: 'Widen the gap', summary: 'The rotor needs clearance to spin. See what that clearance costs.' },
  { id: 'solve', label: 'Magnet', title: 'Thicken the magnet', summary: 'Twice the magnet is twice the cost. See what it buys.' },
  { id: 'grade', label: 'Grade', title: 'Buy a stronger magnet', summary: 'N52 is rated 10% stronger than N42. Predict what it buys.' },
  { id: 'balance', label: 'Balance', title: 'Steel against copper', summary: 'More back iron made more torque for each amp. Is it a better motor?' },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five lab exercises are complete.' },
];

const FIELD_OPTIONS: ReadonlyArray<{ id: FieldPrediction; label: string }> = [
  { id: 'full', label: 'About 1.3 T: the full rating' },
  { id: 'half', label: 'About 0.7 T: roughly half' },
  { id: 'more', label: 'More than 1.3 T: the steel concentrates it' },
];
const GAP_OPTIONS: ReadonlyArray<{ id: GapPrediction; label: string }> = [
  { id: 'halves', label: 'Fall by about half: it is twice the gap' },
  { id: 'little', label: `Fall a little: the gap is only part of the ${BASE.magnet + BASE.gap} mm` },
  { id: 'same', label: 'Stay the same' },
];
const MAGNET_OPTIONS: ReadonlyArray<{ id: MagnetPrediction; label: string }> = [
  { id: 'double', label: 'About double' },
  { id: 'tenth', label: 'Rise about 10%' },
  { id: 'same', label: 'Stay the same' },
];
const GRADE_OPTIONS: ReadonlyArray<{ id: GradePrediction; label: string }> = [
  { id: 'ten', label: 'About 10%: in step with the rating' },
  { id: 'three', label: 'About 3%: much less' },
  { id: 'twenty', label: 'About 20%: torque goes as field squared' },
];
const BALANCE_OPTIONS: ReadonlyArray<{ id: BalancePrediction; label: string }> = [
  { id: 'higher', label: 'Higher: it makes more torque for each amp' },
  { id: 'same', label: 'About the same' },
  { id: 'lower', label: 'Lower: the copper lost more than the steel gained' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Flux', definition: 'The magnetic field counted as a flow. It always travels in a closed loop: out of one magnet face, round, and back into the other.' },
  { term: 'Airgap', definition: 'The clearance between the magnets and the stator teeth, here 1 mm. The rotor needs it to spin, and flux finds it hard to cross.' },
  { term: 'Magnet rating (remanence)', definition: 'The field a magnet could give with a perfect steel path and no gap, in tesla (T). N42 is rated about 1.32 T, N52 about 1.45 T.' },
  { term: 'Gap field', definition: 'The field the coils actually sit in, in tesla (T). Here it is read at the middle of the gap, under a magnet. More gap field means more torque for each amp.' },
  { term: 'Back iron (yoke)', definition: 'The ring of stator steel behind the slots. It carries the flux from one magnet round to the next.' },
  { term: 'Saturation', definition: 'Steel carries flux easily only up to a point, about 1.6 to 1.8 T. Past that it is full: each extra bit of flux takes far more push, heading toward what air would need. Lesson 3 measured this.' },
  { term: 'Kt and Km', definition: 'Kt is torque for each amp, in N·m/A (Lesson 10). Km is torque for the heat, in N·m/√W (Lesson 12): the number that benchmarks a motor thermally.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'magnet-share',
    prompt: 'A motor has magnets 2 mm thick and a 0.5 mm gap. By the rough rule, what share of the magnet’s rating reaches the gap?',
    options: ['About 80%', 'About 50%', 'About 25%'],
    correctIndex: 0,
    explanation: 'Magnet ÷ (magnet + gap) = 2 ÷ 2.5 = 80%. What counts is the gap compared with the magnet, which is why thin magnets need tight gaps.',
  },
  {
    id: 'steel-full',
    prompt: 'You swap N42 magnets for N52 and the torque barely moves. What is the most likely reason?',
    options: [
      'N52 magnets only work at high speed.',
      'The steel was already full, so it could not carry the extra flux.',
      'The gap is too small for a stronger magnet.',
    ],
    correctIndex: 1,
    explanation: 'The field is set by the weakest part of the loop. If the steel is saturated, a stronger magnet pushes on a path that is already full. Give the flux more steel first.',
  },
  {
    id: 'km-decides',
    prompt: 'Adding back iron gives a design a higher Kt but a lower Km. A robot joint has to hold loads for a long time. Which design suits it?',
    options: [
      'The higher Kt: it makes more torque for each amp.',
      'Either: Kt and Km always move together.',
      'The higher Km: it holds the load with less heat.',
    ],
    correctIndex: 2,
    explanation: 'The extra steel took room from the copper, so each amp makes more torque but costs much more heat. Holding a load is limited by heat, and Km is torque for the heat.',
  },
];

/** Two decimals, with 1.315 shown as 1.32 rather than the 1.31 its binary form rounds to. */
const tesla2 = (value: number) => (value + 1e-9).toFixed(2);
const fmtTesla = (value: number) => `${tesla2(value)} T`;
const fmtChange = (percent: number) => `${percent >= 0 ? '+' : '−'}${Math.abs(percent).toFixed(1)}%`;
const fmtKm = (km: number) => `${km.toFixed(3)} N·m/√W`;
const fmtArea = (mm2: number) => `${Math.round(mm2)} mm²`;

/** What a build is called in the row of builds under the picture. */
function buildLabel(variant: MagnetCircuitVariant, panel: Panel): string {
  if (panel === 'mesh') return `${variant.gap} mm gap`;
  if (panel === 'solve') return `${variant.magnet} mm magnet`;
  if (panel === 'balance') return `${variant.iron} mm`;
  if (variant.iron !== BASE.iron) return `${variant.iron} mm back iron`;
  return variant.grade === BASE.grade ? 'As built' : variant.grade;
}

/** A build named in full, for the picture's label and the results table. */
function buildName(variant: MagnetCircuitVariant): string {
  const key = variantKey(variant);
  if (key === variantKey(BASE)) return 'As built';
  if (variant.gap !== BASE.gap) return `${variant.gap} mm gap`;
  if (variant.magnet !== BASE.magnet) return `${variant.magnet} mm magnet`;
  if (variant.grade !== BASE.grade) return `${variant.grade} magnets`;
  return `${variant.iron} mm back iron`;
}

const PANEL_BUILDS: Record<Exclude<Panel, 'check'>, readonly MagnetCircuitVariant[]> = {
  design: [BASE],
  mesh: [TIGHT_GAP, BASE, WIDE_GAP],
  solve: [THIN_MAGNET, BASE, THICK_MAGNET],
  grade: [BASE, STRONG_GRADE, THICK_IRON],
  balance: IRON_VARIANTS,
};

export const LearningLessonFourteenMagnetsGapSteel: React.FC<LearningLessonFourteenMagnetsGapSteelProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(magnetCircuitLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedMagnetCircuitLabProgress()
      : readStoredMagnetCircuitProgress(readLessonSession(LESSON_ID).labProgress) ?? createMagnetCircuitLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  /** The step after Magnet the student was on: the stored stage alone cannot tell them apart. */
  const storedAfterRef = React.useRef(readStoredAfterMagnet(readLessonSession(LESSON_ID).afterMagnet));

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterMagnet, setAfterMagnet] = React.useState<AfterMagnet | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterMagnet', afterMagnet); }, [afterMagnet]);
  const [designs, setDesigns] = React.useState<Record<string, MotorConstantsGeometryData>>({});
  const [solves, setSolves] = React.useState<Record<string, MagnetCircuitLessonData>>({});
  const [playbacks, setPlaybacks] = React.useState<Record<string, MotorConstantsPlaybackData | 'failed'>>({});
  /** Builds a button has asked for, in order; one solve runs at a time. */
  const [queue, setQueue] = React.useState<MagnetCircuitVariant[]>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<MagnetCircuitVariant>(BASE);
  const [canvasView, setCanvasView] = React.useState<CanvasView>('motor');
  const [playing, setPlaying] = React.useState(true);
  const [playbackRpm, setPlaybackRpm] = React.useState(DEFAULT_PLAYBACK_RPM);
  // The loop is easiest to follow as connected lines; the arrows are there to switch on.
  const [showFluxLines, setShowFluxLines] = React.useState(true);
  const [showFieldLines, setShowFieldLines] = React.useState(false);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeDockSlot, setThreeDockSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeResetSignal, setThreeResetSignal] = React.useState(0);
  const [knowledgePassed, setKnowledgePassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const checkRef = React.useRef<HTMLDivElement | null>(null);
  const mountedRef = React.useRef(true);
  const inFlightRef = React.useRef(false);
  /** Drawn fields already asked for a second time, so a lasting failure is not retried for ever. */
  const redrawnRef = React.useRef(new Set<string>());
  const playbackLost = (key: string) => {
    if (redrawnRef.current.has(key)) {
      setPlaybacks((current) => ({ ...current, [key]: 'failed' }));
      return;
    }
    redrawnRef.current.add(key);
    setPlaybacks(({ [key]: _lost, ...rest }) => rest);
  };
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const loopDone = loopComplete(progress);
  const gapDone = gapComplete(progress);
  const magnetDone = magnetComplete(progress);
  const gradeDone = gradeComplete(progress);
  const labDone = balanceComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !loopDone ? 'design'
    : !gapDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterMagnet === null || !magnetDone ? lessonStage
    : afterMagnet === 'check' && labDone ? 'check'
      : afterMagnet !== 'grade' && gradeDone ? 'balance' : 'grade';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  // Readings follow the checkpoints, not the solves in hand (Reset lab keeps the solves).
  const reading = (variant: MagnetCircuitVariant): MagnetCircuitLessonData | null => (
    hasSolved(progress, variant) ? solves[variantKey(variant)] ?? null : null
  );
  const base = reading(BASE);
  const torqueOf = (variant: MagnetCircuitVariant) => reading(variant)?.avg_torque_Nm ?? null;
  const changeOf = (variant: MagnetCircuitVariant) => {
    const torque = torqueOf(variant);
    return base && torque !== null ? percentChange(base.avg_torque_Nm, torque) : null;
  };
  const kmOf = (variant: MagnetCircuitVariant) => {
    const data = reading(variant);
    return data && data.phase_resistance_ohm !== null ? variantKm(data.avg_torque_Nm, data.phase_resistance_ohm) : null;
  };

  // One solve at a time: what a button asked for, then what a reopened lesson has
  // earned but lost, only for the builds whose readings the step on show uses.
  const earnedShown = earnedOnShow(progress, panel === 'check' ? [] : PANEL_BUILDS[panel]);
  const pendingVariant = [...queue, ...earnedShown].find((variant) => !solves[variantKey(variant)]) ?? null;
  const pending = pendingVariant === null ? null : variantKey(pendingVariant);
  React.useEffect(() => {
    if (!pendingVariant || solving !== null || solveError !== null || inFlightRef.current) return;
    const key = variantKey(pendingVariant);
    inFlightRef.current = true;
    setSolving(key);
    solveClient.fetchMagnetCircuitSolve(pendingVariant).then((data) => {
      if (mountedRef.current) setSolves((current) => ({ ...current, [key]: data }));
    }).catch((error: unknown) => {
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The solve did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, solveClient, solveError, solving]);

  // A button's checkpoint is earned when the solve it asked for is in.
  React.useEffect(() => {
    queue.forEach((variant) => {
      if (solves[variantKey(variant)]) dispatch({ type: 'solved', variant });
    });
  }, [queue, solves]);
  const asked = (variant: MagnetCircuitVariant) => queue.some((item) => variantKey(item) === variantKey(variant));
  const ask = (variant: MagnetCircuitVariant) => {
    setSolveError(null);
    setQueue((current) => [...current, variant]);
    setShown(variant);
    setCanvasView('field');
  };
  const waiting = queue.some((variant) => !hasSolved(progress, variant));

  // The drawing of the build on show, as the Design view draws it.
  const shownKey = variantKey(shown);
  const design = designs[shownKey] ?? null;
  React.useEffect(() => {
    if (design) return undefined;
    let cancelled = false;
    solveClient.fetchMagnetCircuitGeometry(shown).then((data) => {
      if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [shownKey]: data }));
    }).catch(() => { /* The picture then stays blank; the solves still work. */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, shownKey, solveClient]);

  // The drawn field of the build on show, asked for once its solve has been earned.
  const shownData = reading(shown);
  const playbackEntry = playbacks[shownKey];
  const playback = playbackEntry && playbackEntry !== 'failed' ? playbackEntry : null;
  const fieldShown = canvasView === 'field' && !checkOpen;
  React.useEffect(() => {
    if (!fieldShown || !shownData || playbackEntry !== undefined) return undefined;
    let cancelled = false;
    solveClient.fetchMagnetCircuitPlayback(shown).then((data) => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: data }));
    }).catch(() => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: 'failed' }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldShown, playbackEntry, shownData, shownKey, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'grade' || nextPanel === 'balance' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterMagnet(after);
    setShown(BASE);
    setCanvasView(nextPanel === 'balance' ? 'results' : 'motor');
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

  const resetLab = () => {
    dispatch({ type: 'reset' });
    setKnowledgePassed(false);
    setQueue([]);
    setSolveError(null);
    setPlaying(true);
    openPanel('design');
  };

  const panelComplete: Record<Panel, boolean> = {
    design: loopDone, mesh: gapDone, solve: magnetDone, grade: gradeDone, balance: labDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [loopDone, gapDone, magnetDone, gradeDone, labDone, labDone && knowledgePassed];
    const available = [true, loopDone, gapDone, magnetDone, gradeDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [loopDone, gapDone, magnetDone, gradeDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 4 · Lesson 13',
    lessonNumber: 13, lessonCount: 22, title: 'Magnets, Gap and Steel',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const busy = solving !== null || waiting;
  const solvingNote = 'Solving the field at 96 rotor positions…';
  const verdict = (correct: boolean) => (correct ? 'You predicted it.' : 'Not what you predicted.');
  const torqueText = (variant: MagnetCircuitVariant) => {
    const torque = torqueOf(variant);
    return torque === null ? '…' : fmtTorque(torque);
  };
  const changeText = (variant: MagnetCircuitVariant) => {
    const change = changeOf(variant);
    return change === null ? '…' : `${Math.abs(change).toFixed(1)}%`;
  };
  const teslaText = (value: number | null | undefined) => (value === null || value === undefined ? '…' : fmtTesla(value));
  const kmText = (variant: MagnetCircuitVariant) => {
    const km = kmOf(variant);
    return km === null ? '…' : fmtKm(km);
  };
  const ratingT = GRADE_RATING_T[BASE.grade];
  const strongRatingT = GRADE_RATING_T[STRONG_GRADE.grade];
  const ratingGainPct = Math.round(percentChange(ratingT, strongRatingT));
  const thickIron = reading(THICK_IRON);
  /** The back iron with the best Km of the four solved, from the solves themselves. */
  const kmPeak = bestKmVariant(IRON_VARIANTS.map((variant) => ({ variant, km: kmOf(variant) })));
  const kmPeakText = kmPeak === null ? '…' : `${kmPeak.iron} mm`;
  const shareNow = magnetShare(BASE.magnet, BASE.gap);
  const shareThick = magnetShare(THICK_MAGNET.magnet, BASE.gap);

  const feedback: string = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? progress.fieldPrediction === null ? 'Predict the field in the gap before you solve it.'
          : !loopDone ? 'Now solve the motor as built and read the gap.'
            : `About half the magnet’s rating reaches the gap. ${verdict(progress.fieldPrediction === CORRECT_FIELD_PREDICTION)}`
        : panel === 'mesh'
          ? progress.gapPrediction === null ? 'Predict what twice the gap does to the torque.'
            : !gapDone ? 'Solve the wider gap, then the tighter one.'
              : `Twice the gap cost only ${changeText(WIDE_GAP)} of the torque. ${verdict(progress.gapPrediction === CORRECT_GAP_PREDICTION)}`
          : panel === 'solve'
            ? progress.magnetPrediction === null ? 'Predict what twice the magnet does to the torque.'
              : !magnetDone ? 'Solve the thicker magnet, then the thinner one.'
                : `Twice the magnet bought ${changeText(THICK_MAGNET)} more torque. ${verdict(progress.magnetPrediction === CORRECT_MAGNET_PREDICTION)}`
            : panel === 'grade'
              ? progress.gradePrediction === null ? 'Predict what a 10% stronger magnet does to the torque.'
                : !hasSolved(progress, STRONG_GRADE) ? 'Now solve the motor with N52 magnets.'
                  : !gradeDone ? 'The stronger magnet barely helped. Now give the flux more steel.'
                    : `The steel was the limit, not the magnet. ${verdict(progress.gradePrediction === CORRECT_GRADE_PREDICTION)}`
              : progress.balancePrediction === null ? 'Predict the Km of the motor with 18 mm of back iron.'
                : !labDone ? 'Solve the 9 mm and 15 mm back irons to see which gives the best Km.'
                  : `Kt kept rising with more steel. Of the four, Km was best at ${kmPeakText}. ${verdict(progress.balancePrediction === CORRECT_BALANCE_PREDICTION)}`;
  // A finished step whose prediction missed reads red, not green.
  const predictionWrong = panel === 'design' ? progress.fieldPrediction !== CORRECT_FIELD_PREDICTION
    : panel === 'mesh' ? progress.gapPrediction !== CORRECT_GAP_PREDICTION
      : panel === 'solve' ? progress.magnetPrediction !== CORRECT_MAGNET_PREDICTION
        : panel === 'grade' ? progress.gradePrediction !== CORRECT_GRADE_PREDICTION
          : panel === 'balance' ? progress.balancePrediction !== CORRECT_BALANCE_PREDICTION : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const solveButton = (label: string, variant: MagnetCircuitVariant) => (
    <button type="button" className="learning-primary-button" disabled={asked(variant) || busy} onClick={() => ask(variant)}>
      {asked(variant) && !solveError ? 'Solving…' : label}
    </button>
  );
  const nextSolve = (steps: ReadonlyArray<{ variant: MagnetCircuitVariant; label: string }>) => {
    const next = steps.find((item) => !hasSolved(progress, item.variant));
    return next ? solveButton(next.label, next.variant) : null;
  };

  const chapterThreeRecap = (
    <Ch3RecapBridge
      kicker="Recap · Chapter 3 → Magnetic circuit"
      items={[
        {
          badge: 'L10–11',
          title: 'Kv, Kt & rewinding',
          tone: 'cyan',
          body: (
            <>
              Rewinding trades volts for amps, but both <code>Kt</code> and <code>Km</code> start with the <strong>magnetic field in the airgap</strong>.
            </>
          ),
        },
        {
          badge: 'L12',
          title: 'Km (torque for the heat)',
          tone: 'amber',
          body: (
            <>
              <code>Km = τ ÷ √P_cu</code> measures thermal strength: packing more copper or boosting gap flux raises it.
            </>
          ),
        },
        {
          badge: 'Now',
          title: 'What sets the gap field?',
          tone: 'emerald',
          highlight: true,
          body: (
            <>
              Flux travels a closed loop: <strong>magnet → airgap → teeth → back iron → return</strong>. Test each part one by one.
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
      id: 'predict',
      label: `Predict gap field (${BASE.grade})`,
      status: progress.fieldPrediction !== null ? 'done' : 'active',
      summary: optionLabel(FIELD_OPTIONS, progress.fieldPrediction),
      content: (
        <>
          <p className="lesson-lab-note">These magnets are grade <strong>{BASE.grade}</strong>, rated <code>{tesla2(ratingT)} T</code> (the field with a perfect steel path and zero airgap).</p>
          <LessonQuestion>In this motor’s 1 mm airgap, the field reaching the coils will be…</LessonQuestion>
          <LessonChoices
            label="Gap field prediction"
            options={FIELD_OPTIONS}
            value={progress.fieldPrediction}
            correctId={loopDone ? CORRECT_FIELD_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-field', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Solve the motor at ${DRIVE_CURRENT_A} A`,
      status: loopDone ? 'done' : progress.fieldPrediction !== null ? 'active' : 'locked',
      summary: loopDone ? `${teslaText(base?.gap_field_T)} · ${torqueText(BASE)}` : undefined,
      content: !loopDone ? (
        <>
          <p className="lesson-lab-note">Solve the motor as built at <strong>{DRIVE_CURRENT_A} A</strong> and measure the field actually crossing the airgap.</p>
          {solveButton('Solve the field', BASE)}
        </>
      ) : (
        <p className="lesson-lab-note">
          Measured gap field: <strong>{teslaText(base?.gap_field_T)}</strong> producing <strong>{torqueText(BASE)}</strong> at {DRIVE_CURRENT_A} A.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: loopDone ? 'done' : 'locked',
      summary: loopDone ? `Gap holds ${teslaText(base?.gap_field_T)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.fieldPrediction === CORRECT_FIELD_PREDICTION ? 'good' : 'bad'}
            title={`Gap holds ${teslaText(base?.gap_field_T)} (~half of ${tesla2(ratingT)} T rating)`}
            tag={progress.fieldPrediction === CORRECT_FIELD_PREDICTION ? 'Predicted' : 'Loop tax'}
          >
            <ul className="ch3-verdict-list">
              <li>Flux pays a tax crossing {BASE.magnet} mm magnet + {BASE.gap} mm gap twice and squeezing through the steel.</li>
              <li>That {teslaText(base?.gap_field_T)} produces {torqueText(BASE)} at {DRIVE_CURRENT_A} A (<code>Kt = {base ? fmtKt(base.Kt_Nm_per_A_rms) : '…'}</code> from Lesson 10).</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Closed flux loop"
            equation="B_gap ≈ ½ × B_rem (here)"
            note="Trace the Field tab loop: next, change one part at a time to see what holds B_gap back."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict 2× airgap (${WIDE_GAP.gap} mm)`,
      status: progress.gapPrediction !== null ? 'done' : 'active',
      summary: optionLabel(GAP_OPTIONS, progress.gapPrediction),
      content: (
        <>
          <Ch3Verdict tone="info" title={`Hard path = ${BASE.magnet} mm magnet + ${BASE.gap} mm air`} tag={`${BASE.magnet + BASE.gap} mm total`}>
            <p className="ch3-verdict-body">Magnet material is just as hard for flux to cross as air (~1,000× harder than steel).</p>
          </Ch3Verdict>
          <LessonQuestion>Double the gap to {WIDE_GAP.gap} mm. The torque at {DRIVE_CURRENT_A} A will…</LessonQuestion>
          <LessonChoices
            label="Airgap prediction"
            options={GAP_OPTIONS}
            value={progress.gapPrediction}
            correctId={gapDone ? CORRECT_GAP_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-gap', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Solve ${WIDE_GAP.gap} mm & ${TIGHT_GAP.gap} mm gaps`,
      status: gapDone ? 'done' : progress.gapPrediction !== null ? 'active' : 'locked',
      summary: gapDone
        ? `${torqueText(WIDE_GAP)} / ${torqueText(TIGHT_GAP)}`
        : hasSolved(progress, WIDE_GAP)
          ? `${WIDE_GAP.gap} mm solved`
          : undefined,
      content: !gapDone ? (
        <>
          <p className="lesson-lab-note">{hasSolved(progress, WIDE_GAP)
            ? `2× gap: ${torqueText(BASE)} → ${torqueText(WIDE_GAP)}. Now test halving the gap to ${TIGHT_GAP.gap} mm.`
            : `Solve the motor with twice the airgap (${WIDE_GAP.gap} mm).`}</p>
          {nextSolve([
            { variant: WIDE_GAP, label: `Solve with a ${WIDE_GAP.gap} mm gap` },
            { variant: TIGHT_GAP, label: `Solve with a ${TIGHT_GAP.gap} mm gap` },
          ])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved {WIDE_GAP.gap} mm ({torqueText(WIDE_GAP)}) and {TIGHT_GAP.gap} mm ({torqueText(TIGHT_GAP)}).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: gapDone ? 'done' : 'locked',
      summary: gapDone ? `2× gap: ${changeText(WIDE_GAP)} · ½× gap: +${changeText(TIGHT_GAP)}` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.gapPrediction === CORRECT_GAP_PREDICTION ? 'good' : 'bad'}
          title={`2× gap cost only ${changeText(WIDE_GAP)}; ½× gap gained ${changeText(TIGHT_GAP)}`}
          tag={progress.gapPrediction === CORRECT_GAP_PREDICTION ? 'Predicted' : 'Gap vs. magnet'}
        >
          <ul className="ch3-verdict-list">
            <li>Hard path grew from {BASE.magnet + BASE.gap} mm to {WIDE_GAP.magnet + WIDE_GAP.gap} mm (not 1 to 2), and saturated back iron dampened the drop further.</li>
            <li>Lesson 10’s drone motor has 1.5 mm magnets, so it needs a 0.4 mm gap: <strong>thin magnets need tight gaps</strong>.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict 2× magnet (${THICK_MAGNET.magnet} mm)`,
      status: progress.magnetPrediction !== null ? 'done' : 'active',
      summary: optionLabel(MAGNET_OPTIONS, progress.magnetPrediction),
      content: (
        <>
          <p className="lesson-lab-note">A thicker magnet pushes harder, yet adds more magnet thickness for flux to cross (just as reluctant as air).</p>
          <LessonQuestion>Double the magnet to {THICK_MAGNET.magnet} mm. The torque at {DRIVE_CURRENT_A} A will…</LessonQuestion>
          <LessonChoices
            label="Magnet thickness prediction"
            options={MAGNET_OPTIONS}
            value={progress.magnetPrediction}
            correctId={magnetDone ? CORRECT_MAGNET_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-magnet', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Solve ${THICK_MAGNET.magnet} mm & ${THIN_MAGNET.magnet} mm magnets`,
      status: magnetDone ? 'done' : progress.magnetPrediction !== null ? 'active' : 'locked',
      summary: magnetDone
        ? `${torqueText(THICK_MAGNET)} / ${torqueText(THIN_MAGNET)}`
        : hasSolved(progress, THICK_MAGNET)
          ? `${THICK_MAGNET.magnet} mm solved`
          : undefined,
      content: !magnetDone ? (
        <>
          <p className="lesson-lab-note">{hasSolved(progress, THICK_MAGNET)
            ? `2× magnet: ${torqueText(BASE)} → ${torqueText(THICK_MAGNET)}. Now try halving the magnet to ${THIN_MAGNET.magnet} mm.`
            : `Solve the motor with twice the magnet (${THICK_MAGNET.magnet} mm).`}</p>
          {nextSolve([
            { variant: THICK_MAGNET, label: `Solve with an ${THICK_MAGNET.magnet} mm magnet` },
            { variant: THIN_MAGNET, label: `Solve with a ${THIN_MAGNET.magnet} mm magnet` },
          ])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved {THICK_MAGNET.magnet} mm ({torqueText(THICK_MAGNET)}) and {THIN_MAGNET.magnet} mm ({torqueText(THIN_MAGNET)}).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: magnetDone ? 'done' : 'locked',
      summary: magnetDone ? `2× magnet: +${changeText(THICK_MAGNET)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.magnetPrediction === CORRECT_MAGNET_PREDICTION ? 'good' : 'bad'}
            title={`2× magnet bought +${changeText(THICK_MAGNET)}; ½× magnet cost −${changeText(THIN_MAGNET)}`}
            tag={progress.magnetPrediction === CORRECT_MAGNET_PREDICTION ? 'Predicted' : 'Diminishing returns'}
          >
            <ul className="ch3-verdict-list">
              <li>First millimeters do most of the work: {BASE.magnet}÷({BASE.magnet}+{BASE.gap}) = {Math.round(shareNow * 100)}% vs. {THICK_MAGNET.magnet}÷({THICK_MAGNET.magnet}+{BASE.gap}) = {Math.round(shareThick * 100)}%.</li>
              <li>Solved gains are even smaller than the rough rule because slot openings and saturated steel hold flux back.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Rough gap-share trend"
            equation="Share ≈ t_mag ÷ (t_mag + t_gap)"
            note="Extra thickness also guards against demagnetization at peak current and high heat."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const gradeSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict ${STRONG_GRADE.grade} magnet swap`,
      status: progress.gradePrediction !== null ? 'done' : 'active',
      summary: optionLabel(GRADE_OPTIONS, progress.gradePrediction),
      content: (
        <>
          <p className="lesson-lab-note"><strong>{STRONG_GRADE.grade}</strong> is rated <code>{tesla2(strongRatingT)} T</code> vs. <strong>{BASE.grade}</strong>’s <code>{tesla2(ratingT)} T</code> (+{ratingGainPct}%), costs more, and loses strength sooner when hot.</p>
          <LessonQuestion>Swap the magnets for {STRONG_GRADE.grade} and change nothing else. The torque at {DRIVE_CURRENT_A} A will rise by…</LessonQuestion>
          <LessonChoices
            label="Magnet grade prediction"
            options={GRADE_OPTIONS}
            value={progress.gradePrediction}
            correctId={hasSolved(progress, STRONG_GRADE) ? CORRECT_GRADE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-grade', prediction })}
          />
        </>
      ),
    },
    {
      id: 'grade',
      label: `Solve with ${STRONG_GRADE.grade} magnets`,
      status: hasSolved(progress, STRONG_GRADE) ? 'done' : progress.gradePrediction !== null ? 'active' : 'locked',
      summary: hasSolved(progress, STRONG_GRADE) ? `+${changeText(STRONG_GRADE)} (yoke saturated)` : undefined,
      content: !hasSolved(progress, STRONG_GRADE) ? (
        <>
          <p className="lesson-lab-note">Solve the motor with <strong>{STRONG_GRADE.grade}</strong> magnets.</p>
          {solveButton(`Solve with ${STRONG_GRADE.grade} magnets`, STRONG_GRADE)}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`+${ratingGainPct}% magnet rating → only +${changeText(STRONG_GRADE)} torque!`} tag="Yoke saturated">
          <p className="ch3-verdict-body">Back iron jumped from <strong>{teslaText(base?.back_iron_field_T)}</strong> to <strong>{teslaText(reading(STRONG_GRADE)?.back_iron_field_T)}</strong> (steel is full above ~1.6–1.8 T).</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'iron',
      label: `Unclog with ${THICK_IRON.iron} mm back iron`,
      status: gradeDone ? 'done' : hasSolved(progress, STRONG_GRADE) ? 'active' : 'locked',
      summary: gradeDone ? `+${changeText(THICK_IRON)} torque` : undefined,
      content: !gradeDone ? (
        <>
          <p className="lesson-lab-note">Put {BASE.grade} back and thicken the back iron from {BASE.iron} mm to <strong>{THICK_IRON.iron} mm</strong> to unclog the pipe.</p>
          {solveButton(`Solve with ${THICK_IRON.iron} mm of back iron`, THICK_IRON)}
        </>
      ) : (
        <p className="lesson-lab-note">
          Thickening the back iron to {THICK_IRON.iron} mm lifted torque by <strong>+{changeText(THICK_IRON)}</strong> on the original {BASE.grade} magnets.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: gradeDone ? 'done' : 'locked',
      summary: gradeDone ? 'Weakest link sets the field' : undefined,
      content: (
        <Ch3Verdict
          tone={progress.gradePrediction === CORRECT_GRADE_PREDICTION ? 'good' : 'bad'}
          title={`+${changeText(STRONG_GRADE)} from N52 vs. +${changeText(THICK_IRON)} from ${THICK_IRON.iron} mm steel`}
          tag="Weakest link"
        >
          <ul className="ch3-verdict-list">
            <li>Back iron eased from {teslaText(base?.back_iron_field_T)} to <strong>{teslaText(thickIron?.back_iron_field_T)}</strong>, lifting gap field to <strong>{teslaText(thickIron?.gap_field_T)}</strong>.</li>
            <li><strong>The weakest part of the loop sets the field.</strong> Before paying for stronger magnets, check where steel is glowing red in Field view.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const balanceSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict ${THICK_IRON.iron} mm back-iron Km`,
      status: progress.balancePrediction !== null ? 'done' : 'active',
      summary: optionLabel(BALANCE_OPTIONS, progress.balancePrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li>Fixed 120 mm OD: slot shrank {base?.slot_area_mm2 ? fmtArea(base.slot_area_mm2) : '…'} → <strong>{thickIron?.slot_area_mm2 ? fmtArea(thickIron.slot_area_mm2) : '…'}</strong>.</li>
            <li>Thinner wire raised R: {base?.phase_resistance_ohm ? formatResistance(base.phase_resistance_ohm) : '…'} → <strong>{thickIron?.phase_resistance_ohm ? formatResistance(thickIron.phase_resistance_ohm) : '…'}</strong>.</li>
          </ul>
          <LessonQuestion>Against {BASE.iron} mm, the {THICK_IRON.iron} mm motor’s Km is…</LessonQuestion>
          <LessonChoices
            label="Km prediction"
            options={BALANCE_OPTIONS}
            value={progress.balancePrediction}
            correctId={labDone ? CORRECT_BALANCE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-balance', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Sweep ${THIN_IRON.iron} mm & ${MID_IRON.iron} mm iron`,
      status: labDone ? 'done' : progress.balancePrediction !== null ? 'active' : 'locked',
      summary: labDone ? `Peaked at ${kmPeakText}` : undefined,
      content: !labDone ? (
        <>
          <Ch3Verdict tone="info" title={`18 mm iron: higher Kt, lower Km (${kmText(BASE)} → ${kmText(THICK_IRON)})`} tag="Copper lost">
            <p className="ch3-verdict-body">Is thinner always better? Solve <strong>{THIN_IRON.iron} mm</strong> and <strong>{MID_IRON.iron} mm</strong> to locate the Km peak.</p>
          </Ch3Verdict>
          {nextSolve([
            { variant: THIN_IRON, label: `Solve with ${THIN_IRON.iron} mm of back iron` },
            { variant: MID_IRON, label: `Solve with ${MID_IRON.iron} mm of back iron` },
          ])}
        </>
      ) : (
        <p className="lesson-lab-note">
          All four back-iron thicknesses solved ({THIN_IRON.iron}, {BASE.iron}, {MID_IRON.iron}, {THICK_IRON.iron} mm).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: labDone ? 'done' : 'locked',
      summary: labDone && kmPeak ? `${kmPeakText}: ${kmText(kmPeak)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.balancePrediction === CORRECT_BALANCE_PREDICTION ? 'good' : 'bad'}
            title={`Kt kept rising, but Km peaked at ${kmPeakText} (${kmPeak ? kmText(kmPeak) : '…'})`}
            tag="Design by Km"
          >
            <ul className="ch3-verdict-list">
              <li>{THICK_IRON.iron} mm: highest Kt, least copper → {kmText(THICK_IRON)}.</li>
              <li>{THIN_IRON.iron} mm: most copper, steel chokes field → {kmText(THIN_IRON)}.</li>
              <li>Best balance leaves the back iron slightly past full: a little saturation pays for copper room.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Magnetic circuit takeaway"
            equation="Max Km = Balance steel flux vs. copper area"
            note="Next (Lesson 14): see what happens when peak bursts push this same steel far harder."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <>
      <Ch3Disclosure title="Recap: Chapter 3 → Magnetic circuit" badge="L10–13">
        {chapterThreeRecap}
      </Ch3Disclosure>
      <LessonAccordion
        label="Flux loop steps"
        resetKey={panel}
        recommendedId={progress.fieldPrediction === null ? 'predict' : !loopDone ? 'run' : 'result'}
        items={designSections}
      />
    </>
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="Airgap steps"
      resetKey={panel}
      recommendedId={progress.gapPrediction === null ? 'predict' : !gapDone ? 'run' : 'result'}
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Magnet thickness steps"
      resetKey={panel}
      recommendedId={progress.magnetPrediction === null ? 'predict' : !magnetDone ? 'run' : 'result'}
      items={solveSections}
    />
  ) : panel === 'grade' ? (
    <LessonAccordion
      label="Magnet grade steps"
      resetKey={panel}
      recommendedId={
        progress.gradePrediction === null ? 'predict'
          : !hasSolved(progress, STRONG_GRADE) ? 'grade'
            : !gradeDone ? 'iron'
              : 'result'
      }
      items={gradeSections}
    />
  ) : (
    <LessonAccordion
      label="Steel against copper steps"
      resetKey={panel}
      recommendedId={progress.balancePrediction === null ? 'predict' : !labDone ? 'run' : 'result'}
      items={balanceSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'balance' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const builds = panel === 'check' ? PANEL_BUILDS.balance : PANEL_BUILDS[panel];
  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = [
    { id: 'motor', label: 'Motor' },
    { id: '3d', label: '3D motor', disabled: !design },
    { id: 'field', label: 'Field', disabled: !loopDone && !asked(BASE) },
    { id: 'results', label: panel === 'balance' ? 'Kt and Km' : 'Results', disabled: !loopDone },
  ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;
  const cell = (value: string | null) => value ?? PENDING;

  const stageHud = (
    <div className="ch3-stage-hud" aria-label="Active build measurements">
      <span className="ch3-hud-chip is-amber">
        <span>Build</span>
        <strong>{buildName(shown)}</strong>
      </span>
      {shownData?.gap_field_T !== null && shownData?.gap_field_T !== undefined ? (
        <span className="ch3-hud-chip is-cyan">
          <span>B_gap</span>
          <strong>{fmtTesla(shownData.gap_field_T)}</strong>
        </span>
      ) : null}
      {shownData?.back_iron_field_T !== null && shownData?.back_iron_field_T !== undefined ? (
        <span className={`ch3-hud-chip${shownData.back_iron_field_T >= 1.75 ? ' is-rose' : ''}`}>
          <span>Yoke</span>
          <strong>{fmtTesla(shownData.back_iron_field_T)}</strong>
        </span>
      ) : null}
    </div>
  );

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport
      label={`${shown.gap} mm gap · ${shown.magnet} mm ${shown.grade} · ${shown.iron} mm yoke`}
      className="mc-field-viewport"
    >
      {stageHud}
      <div className="mc-field-stack">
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
      </div>
    </LessonLabViewport>
  ) : shownView === '3d' ? (
    <LessonLabViewport
      label={`3D view · ${buildName(shown)} · drag to orbit`}
      className="mc-field-viewport"
    >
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
  ) : shownView === 'field' ? (
    <LessonLabViewport
      label={`${buildName(shown)} · ${DRIVE_CURRENT_A} A · solved field`}
      className="mc-field-viewport"
    >
      {stageHud}
      <div className="mc-field-stack">
        <div className="mc-field-view">
          {shownData && playback ? (
            <LessonFieldPlayback
              playback={playback}
              showFluxDensity={showFluxDensity}
              showFieldLines={showFieldLines}
              showFluxLines={showFluxLines}
              showMesh={showMesh}
              playing={playing}
              cyclesPerSecond={playbackRpm / 60}
              onFrame={() => undefined}
              onLost={() => { playbackLost(shownKey); }}
              label={`Solved field: ${buildName(shown)}`}
            />
          ) : (
            <p
              className={`mc-empty mc-field-wait${playbackEntry !== 'failed' && (Boolean(shownData) || busy) ? ' is-working' : ''}`}
              role="status"
              aria-live="polite"
            >
              {playbackEntry === 'failed' ? 'The solved field could not be drawn.'
                : shownData ? 'Drawing the solved field…'
                  : busy ? solvingNote : 'Solve this build to see its field.'}
              {playbackEntry === 'failed' ? (
                <>
                  <br />
                  <button type="button" className="learning-ghost-button"
                    onClick={() => { redrawnRef.current.delete(shownKey); setPlaybacks(({ [shownKey]: _failed, ...rest }) => rest); }}>
                    Draw it again
                  </button>
                </>
              ) : null}
            </p>
          )}
        </div>
      </div>
    </LessonLabViewport>
  ) : panel === 'balance' ? (
    <LessonLabViewport label={`Back iron sweep · 120 mm OD · ${DRIVE_CURRENT_A} A`} className="is-centered">
      <IronCopperTradeoffBoard
        driveCurrentA={DRIVE_CURRENT_A}
        kmRevealed={progress.balancePrediction !== null}
        winnerIronMm={kmPeak?.iron ?? null}
        entries={IRON_VARIANTS.map((variant) => {
          const data = reading(variant);
          return {
            ironMm: variant.iron,
            kt: data ? data.avg_torque_Nm / DRIVE_CURRENT_A : null,
            km: kmOf(variant),
            slotAreaMm2: data?.slot_area_mm2 ?? null,
            resistanceMohm: data && data.phase_resistance_ohm !== null ? data.phase_resistance_ohm * 1000 : null,
          };
        })}
      />
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label={`Builds measured · ${DRIVE_CURRENT_A} A`} className="is-centered">
      <div className="mc-board ch3-visual-board">
        <div className="ch3-board-head">
          <div>
            <h3 className="ch3-board-title">Magnetic circuit builds at {DRIVE_CURRENT_A} A</h3>
            <p className="ch3-board-sub">Gap field is measured under a magnet; back iron is its busiest tenth.</p>
          </div>
          <span className="ch3-badge is-cyan">{builds.filter((v) => reading(v) !== null).length} / {builds.length} solved</span>
        </div>
        <table className="mc-table is-plain">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">Torque</th>
              <th scope="col">Change</th>
              <th scope="col">Gap field</th>
              <th scope="col">Back iron</th>
            </tr>
          </thead>
          <tbody>
            {builds.map((variant) => {
              const data = reading(variant);
              const change = changeOf(variant);
              const isBase = variantKey(variant) === variantKey(BASE);
              return (
                <tr key={variantKey(variant)} className={variantKey(variant) === shownKey ? 'is-shown' : undefined}>
                  <th scope="row">{buildName(variant)}</th>
                  <td>{cell(data ? fmtTorque(data.avg_torque_Nm) : null)}</td>
                  <td>{cell(isBase && data ? 'reference' : change === null ? null : fmtChange(change))}</td>
                  <td>{cell(data && data.gap_field_T !== null ? fmtTesla(data.gap_field_T) : null)}</td>
                  <td>{cell(data && data.back_iron_field_T !== null ? fmtTesla(data.back_iron_field_T) : null)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="ch3-invariant-strip">
          <strong>
            {panel === 'grade' && gradeDone
                ? 'Stronger magnets pushed on full steel; thickening the yoke unclogged the loop'
              : 'Every change tests one link of the closed magnetic loop'}
          </strong>
          <span>Click any solved build in the dock below to compare its 2D, 3D, and solved Field views.</span>
        </div>
      </div>
    </LessonLabViewport>
  );

  const activeData = shownData ?? base;
  const activeVariant = shownData ? shown : BASE;
  const activeRatingT = GRADE_RATING_T[activeVariant.grade];
  const activeKm = kmOf(activeVariant);
  const kmAllowedInHero = progress.balancePrediction !== null;
  const heroKpis = [
    {
      label: 'Gap field',
      value: activeData && activeData.gap_field_T !== null ? fmtTesla(activeData.gap_field_T) : PENDING,
      sub: activeData && activeData.gap_field_T !== null
        ? `${Math.round((activeData.gap_field_T / activeRatingT) * 100)}% of ${activeVariant.grade} rating`
        : `${activeVariant.grade} rated ${tesla2(activeRatingT)} T`,
      tone: 'cyan' as const,
      pending: !activeData || activeData.gap_field_T === null,
    },
    {
      label: 'Back iron B',
      value: activeData && activeData.back_iron_field_T !== null ? fmtTesla(activeData.back_iron_field_T) : PENDING,
      sub: 'knee ~1.6–1.8 T',
      tone: (activeData && activeData.back_iron_field_T !== null && activeData.back_iron_field_T >= 1.75 ? 'rose' : 'amber') as 'rose' | 'amber',
      pending: !activeData || activeData.back_iron_field_T === null,
    },
    {
      label: `Torque @ ${DRIVE_CURRENT_A} A`,
      value: activeData ? fmtTorque(activeData.avg_torque_Nm) : PENDING,
      sub: buildName(activeVariant),
      tone: 'amber' as const,
      pending: !activeData,
    },
    kmAllowedInHero
      ? {
          label: 'Motor const. Km',
          value: activeKm !== null ? `${activeKm.toFixed(3)}` : PENDING,
          sub: 'N·m / √W',
          tone: 'emerald' as const,
          pending: activeKm === null,
        }
      : {
          label: 'Torque const. Kt',
          value: activeData ? `${activeData.Kt_Nm_per_A_rms.toFixed(3)}` : PENDING,
          sub: 'N·m / A rms',
          tone: 'emerald' as const,
          pending: !activeData,
        },
  ];

  const measured = [WIDE_GAP, TIGHT_GAP, THICK_MAGNET, THIN_MAGNET, STRONG_GRADE, THICK_IRON, THIN_IRON, MID_IRON]
    .filter((variant) => reading(variant) !== null);
  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary={`Gap field, steel saturation, and Km at ${DRIVE_CURRENT_A} A rms (20 °C).`}
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      <section className="lesson-lab-card" aria-label="Closed flux loop budget">
        <div className="bemf-card-head">
          <h3>Flux loop · {buildName(shown)}</h3>
          <span className="bemf-card-pill">{shown.magnet}t / {shown.gap}g / {shown.iron}y</span>
        </div>
        <FluxLoopBudgetSvg
          grade={shown.grade}
          magnetMm={shown.magnet}
          gapMm={shown.gap}
          ironMm={shown.iron}
          bRemT={GRADE_RATING_T[shown.grade]}
          bGapT={shownData?.gap_field_T ?? null}
          bYokeT={shownData?.back_iron_field_T ?? null}
        />
      </section>
      {measured.length > 0 ? (
        <section className="lesson-lab-card" aria-label="Builds measured">
          <h3>Torque by build</h3>
          <dl className="back-emf-readout">
            {measured.map((variant) => {
              const change = changeOf(variant);
              return (
                <Readout key={variantKey(variant)} label={buildName(variant)} value={torqueText(variant)}
                  formula={change === null ? null : `${fmtChange(change)} vs. as built`} />
              );
            })}
          </dl>
        </section>
      ) : null}
      {progress.balancePrediction !== null ? (
        <section className="lesson-lab-card" aria-label="Km at each back iron">
          <h3>Km by back iron</h3>
          <dl className="back-emf-readout">
            {IRON_VARIANTS.map((variant) => {
              const data = reading(variant);
              const km = kmOf(variant);
              return (
                <Readout key={variantKey(variant)} label={`${variant.iron} mm`} value={km === null ? null : fmtKm(km)}
                  formula={data && data.phase_resistance_ohm !== null
                    ? `${data.avg_torque_Nm.toFixed(2)} ÷ √(3 × ${DRIVE_CURRENT_A}² × ${(data.phase_resistance_ohm * 1000).toFixed(1)} mΩ)` : null} />
              );
            })}
          </dl>
        </section>
      ) : null}
      <Ch3Disclosure title="Magnetic circuit laws" badge="5 rules">
        <ol className="mc-derivation">
          <li><strong>Closed loop:</strong> flux crosses magnet, gap, teeth, back iron, and returns through rotor steel.</li>
            <li><strong>Gap vs. magnet:</strong> magnet material resists flux like air, so thin magnets need tight gaps.</li>
          <li><strong>Rough share:</strong> <code>t_mag ÷ (t_mag + t_gap)</code> sets diminishing returns on thicker magnets.</li>
          <li><strong>Weakest link:</strong> once back iron saturates (&gt;1.6–1.8 T), stronger magnets barely add flux.</li>
          <li><strong>Steel vs. copper:</strong> at fixed OD, judge back iron thickness by <strong>Km</strong>, not Kt alone.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge="96 angles">
        <p className="lesson-lab-note">Each solve runs 96 rotor angles across one electrical cycle with {DRIVE_CURRENT_A} A rms on the q-axis; torque is the cycle average.</p>
        <p className="lesson-lab-note">Gap field is the mean radial |B| at mid-gap over the magnet arc (above half peak). Back-iron field is the 90th-percentile flux density in the yoke.</p>
        <p className="lesson-lab-note">Back-iron sweeps hold outer diameter fixed at 120 mm with 36 turns and 45% fill, so thicker yokes shrink the slots and raise resistance (20 °C including end turns).</p>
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
              end={shownView === 'motor' ? <span ref={setZoomSlot} /> : undefined}>
              {(shownView === 'motor' || shownView === '3d' || shownView === 'field') && builds.length > 1 ? (
                <LessonDockGroup label="Build">
                  <LessonSegmented
                    label="Build on show"
                    value={shownKey}
                    onChange={(key) => setShown(builds.find((variant) => variantKey(variant) === key) ?? BASE)}
                    options={builds.map((variant) => ({
                      id: variantKey(variant),
                      label: buildLabel(variant, panel),
                      disabled: !hasSolved(progress, variant) && !canSolve(progress, variant),
                    }))}
                  />
                </LessonDockGroup>
              ) : null}
              {shownView === '3d' ? (
                <>
                  <span ref={setThreeDockSlot} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} />
                  <LessonDockGroup label="Camera">
                    <LessonDockToggle pressed={false} onChange={() => setThreeResetSignal((n) => n + 1)}
                      title="Reset 3D camera view">Reset view</LessonDockToggle>
                  </LessonDockGroup>
                </>
              ) : null}
              {shownView === 'field' ? (
                <>
                  <LessonDockGroup label="Show">
                    <LessonDockToggle pressed={showFluxLines} onChange={setShowFluxLines}
                      title="Connected lines the flux follows round its loop">Flux lines</LessonDockToggle>
                    <LessonDockToggle pressed={showFieldLines} onChange={setShowFieldLines}
                      title="Arrows that follow the direction of the field">Arrows</LessonDockToggle>
                    <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity}
                      title="Color by field strength, |B|">Flux density</LessonDockToggle>
                    <LessonDockToggle pressed={showMesh} onChange={setShowMesh}
                      title="The triangles the solver divides the motor into">Mesh</LessonDockToggle>
                  </LessonDockGroup>
                  <LessonDockGroup label="Rotor">
                    <LessonDockToggle pressed={playing} onChange={setPlaying}
                      title="Step through the solved rotor positions">{playing ? 'Pause' : 'Play'}</LessonDockToggle>
                    <RpmField
                      value={playbackRpm}
                      min={PUBLIC_FIELD_PLAYBACK_MIN_RPM}
                      max={PUBLIC_FIELD_PLAYBACK_MAX_RPM}
                      label="Slow-mo"
                      ariaLabel="Visual slow-motion playback speed (rpm)"
                      title="Visual playback speed, not the speed of the reading. Type 0.1 to 100 or use the arrows."
                      onChange={setPlaybackRpm}
                    />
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
                ? 'Lesson complete. Next, push this motor far past its everyday load: peak torque, in Lesson 14.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 13.`}
            >
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('balance')}>← Review experiment</LessonLink>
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
          title="Magnet circuit lab"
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
            <button type="button" className="learning-primary-button" onClick={() => setSolveError(null)}>
              Try the solve again
            </button>
          ) : null}
        </LessonLabPanel>
      )}
    </LessonLab>
  );
};
