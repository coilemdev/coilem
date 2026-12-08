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
import { PENDING, Readout, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3RecapBridge,
  Ch3Verdict,
} from './motorConstantsVisuals';
import { FluxReturnArcSvg, SlotsPolesCompareBoard } from './chapterFiveVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  MotorConstantsGeometryData, MotorConstantsPlaybackData, SlotsPolesLessonData,
} from './lessonSolveTypes';
import {
  ALL_BUILDS, CORRECT_IRON_PREDICTION, CORRECT_LIMIT_PREDICTION, CORRECT_MATCH_PREDICTION,
  CORRECT_POLES_PREDICTION, CORRECT_THIN_PREDICTION, EIGHT_POLE, HEAT_W, MANY_POLE,
  MANY_POLE_THICK, MOST_POLE, PANEL_READINGS, TEN_POLE, TWO_POLE, TWO_POLE_THIN,
  buildKey, canSolve, coilCatch, completedSlotsPolesLabProgress, createSlotsPolesLabProgress,
  electricalHz, hasSolved, ironComplete, limitComplete, matchComplete, percentChange,
  polesComplete, readStoredSlotsPolesProgress, slotsPolesLabReducer, thinComplete,
} from './slotsPolesLab';
import type {
  IronPrediction, LimitPrediction, MatchPrediction, PolesPrediction, SlotsPolesBuild,
  ThinPrediction,
} from './slotsPolesLab';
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
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonSeventeenSlotsPolesProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type AfterIron = 'match' | 'limit' | 'check';
type Panel = LearningLessonStage | AfterIron;
type CanvasView = 'motor' | '3d' | 'field' | 'results';

const LESSON_ID = 'slots-poles';
/** Slow motion for the eye: a many-pole field turns through several cycles each turn of the shaft. */
const DEFAULT_PLAYBACK_RPM = 6;
const SPINDLE_RPM = 3000;
const JOINT_RPM = 200;

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Thin', title: 'Try to thin the back iron', summary: 'Lesson 13 found 12 mm was this motor’s best balance. Push it much thinner and see how badly it chokes.' },
  { id: 'mesh', label: 'Poles', title: 'Cut the magnets smaller', summary: 'Keep the same magnet material, steel and copper. Cut them into 14 poles and 12 teeth.' },
  { id: 'solve', label: 'Iron', title: 'Now thin the back iron', summary: 'Thin the 14-pole motor’s back iron as you did the two-pole’s.' },
  { id: 'match', label: 'Match', title: 'Match the magnets to the teeth', summary: 'Twelve teeth could face 8, 10 or 14 magnets. Find which suits them.' },
  { id: 'limit', label: 'Limit', title: 'Double the poles again', summary: 'If 14 poles beat 2 so easily, try 28.' },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five lab exercises are complete.' },
];

const THIN_OPTIONS: ReadonlyArray<{ id: ThinPrediction; label: string }> = [
  { id: 'little', label: 'Fall a little: under a tenth' },
  { id: 'quarter', label: 'Fall by about a quarter' },
  { id: 'half', label: 'Fall by close to half' },
];
const POLES_OPTIONS: ReadonlyArray<{ id: PolesPrediction; label: string }> = [
  { id: 'same', label: 'About the same: nothing was added' },
  { id: 'higher', label: 'Higher' },
  { id: 'lower', label: 'Lower: small magnets are weaker' },
];
const IRON_OPTIONS: ReadonlyArray<{ id: IronPrediction; label: string }> = [
  { id: 'fall', label: 'Fall again, as it did on two poles' },
  { id: 'same', label: 'Stay about the same' },
  { id: 'rise', label: 'Rise about 1.4 times: twice the copper' },
];
const MATCH_OPTIONS: ReadonlyArray<{ id: MatchPrediction; label: string }> = [
  { id: 'eight', label: '8 magnets' },
  { id: 'same', label: 'About the same' },
  { id: 'fourteen', label: '14 magnets' },
];
const LIMIT_OPTIONS: ReadonlyArray<{ id: LimitPrediction; label: string }> = [
  { id: 'double', label: 'Jump again, by half or more' },
  { id: 'little', label: 'Rise a little' },
  { id: 'fall', label: 'Fall a lot' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Pole', definition: 'One magnet face on the rotor, north or south. They alternate round the rotor, so the count is always even.' },
  { term: 'Slot and tooth', definition: 'A slot is a gap in the stator that holds copper. A tooth is the steel between two slots. Here each tooth has one coil wound round it.' },
  { term: 'Back iron', definition: 'The ring of stator steel behind the slots. It carries each magnet’s flux round to the neighboring magnets.' },
  { term: 'Km', definition: 'Torque for the heat (Lesson 12), in N·m/√W: torque ÷ √(copper heat). Every build in this lesson makes the same 10 W of copper heat, so its torque compares directly.' },
  { term: 'Coil catch (pitch factor)', definition: 'The share of a magnet’s flux that the coil on one tooth can catch. It is highest when the coil round one tooth spans about one magnet, that is, when one tooth plus one slot is about as wide as one magnet plus its gap.' },
  { term: 'Torque ripple', definition: 'The peak-to-peak swing of the torque as the rotor turns, as a share of the average. Small ripple feels smooth.' },
  { term: 'Electrical frequency', definition: 'How many full cycles, north then south then north again, the field in the steel goes through each second: rpm × poles ÷ 120. More poles means a higher frequency at the same speed.' },
  { term: 'Saturation', definition: 'Steel can only carry so much flux. It is full above about 1.6 to 1.8 T, and past that it lets flux through little better than air does.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'thin-back-iron',
    prompt: 'Why can a 14-pole motor use much thinner back iron than a 2-pole motor of the same size?',
    options: [
      'Its magnets are a stronger grade.',
      'Each magnet carries a small share of the flux, and only as far as the magnet next door.',
      'It turns more slowly.',
    ],
    correctIndex: 1,
    explanation: 'The back iron has to carry half of one magnet’s flux. Fourteen small magnets each have a seventh of the flux of two big ones, so a much thinner ring carries it.',
  },
  {
    id: 'slot-pole-match',
    prompt: 'You have a stator with 24 teeth, one coil on each. Which pole count is likely to suit it best?',
    options: ['16 poles.', '22 poles.', '24 poles.'],
    correctIndex: 1,
    explanation: 'A coil catches the most flux when it spans about one magnet, one tooth and one slot about as wide as one magnet’s share of the rotor. So the pole count should sit close beside the slot count: 22 here. Exactly 24 would line every tooth up at once and could not turn smoothly.',
  },
  {
    id: 'frequency',
    prompt: 'A motor design has 28 poles. For which job is that a poor choice?',
    options: [
      'A robot shoulder turning at 150 rpm.',
      'A direct-drive turntable at 33 rpm.',
      'A spindle turning at 30,000 rpm.',
    ],
    correctIndex: 2,
    explanation: 'Frequency = rpm × poles ÷ 120. At 30,000 rpm that is 7,000 Hz, which heats the steel and is hard for a controller to drive. At 150 rpm it is 35 Hz.',
  },
];

const fmtTesla = (value: number) => `${value.toFixed(2)} T`;
const fmtKm = (km: number) => `${km.toFixed(3)} N·m/√W`;
const fmtChange = (percent: number) => `${percent >= 0 ? '+' : '−'}${Math.abs(percent).toFixed(0)}%`;
const fmtPct = (ratio: number) => `${Math.round(ratio * 100)}%`;
const fmtArea = (mm2: number) => `${Math.round(mm2).toLocaleString()} mm²`;
const fmtHz = (hz: number) => `${Math.round(hz).toLocaleString()} Hz`;

/** A build in full, for the picture's label and the tables. */
const fullName = (build: SlotsPolesBuild) => `${build.poles} poles · ${build.slots} slots · ${build.iron} mm back iron`;

const PANEL_BUILDS: Record<Exclude<Panel, 'check'>, readonly SlotsPolesBuild[]> = {
  design: [TWO_POLE, TWO_POLE_THIN],
  mesh: [TWO_POLE, MANY_POLE_THICK],
  solve: [MANY_POLE_THICK, MANY_POLE],
  match: [EIGHT_POLE, TEN_POLE, MANY_POLE],
  limit: [TWO_POLE, MANY_POLE, MOST_POLE],
};

/** What a build is called in the row of builds under the picture. */
function buildLabel(build: SlotsPolesBuild, panel: Panel): string {
  if (panel === 'design' || panel === 'solve') return `${build.iron} mm back iron`;
  return `${build.poles} poles`;
}

export const LearningLessonSeventeenSlotsPoles: React.FC<LearningLessonSeventeenSlotsPolesProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(slotsPolesLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedSlotsPolesLabProgress()
      : readStoredSlotsPolesProgress(readLessonSession(LESSON_ID).labProgress) ?? createSlotsPolesLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const storedAfterRef = React.useRef(readLessonSession(LESSON_ID).afterIron);

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterIron, setAfterIron] = React.useState<AfterIron | null>(null);
  const [designs, setDesigns] = React.useState<Record<string, MotorConstantsGeometryData>>({});
  const [solves, setSolves] = React.useState<Record<string, SlotsPolesLessonData>>({});
  const [playbacks, setPlaybacks] = React.useState<Record<string, MotorConstantsPlaybackData | 'failed'>>({});
  /** Builds a button has asked for, in order; one solve runs at a time. */
  const [queue, setQueue] = React.useState<SlotsPolesBuild[]>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<SlotsPolesBuild>(TWO_POLE);
  const [canvasView, setCanvasView] = React.useState<CanvasView>('motor');
  const [playing, setPlaying] = React.useState(true);
  const [playbackRpm, setPlaybackRpm] = React.useState(DEFAULT_PLAYBACK_RPM);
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

  const thinDone = thinComplete(progress);
  const polesDone = polesComplete(progress);
  const ironDone = ironComplete(progress);
  const matchDone = matchComplete(progress);
  const labDone = limitComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !thinDone ? 'design'
    : !polesDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterIron === null || !ironDone ? lessonStage
    : afterIron === 'check' && labDone ? 'check'
      : afterIron !== 'match' && matchDone ? 'limit' : 'match';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  // Readings follow the checkpoints, not the solves in hand (Reset lab keeps the solves).
  const reading = (build: SlotsPolesBuild): SlotsPolesLessonData | null => (
    hasSolved(progress, build) ? solves[buildKey(build)] ?? null : null
  );
  const twoPole = reading(TWO_POLE);
  const twoPoleThin = reading(TWO_POLE_THIN);
  const manyThick = reading(MANY_POLE_THICK);
  const many = reading(MANY_POLE);
  const eight = reading(EIGHT_POLE);
  const ten = reading(TEN_POLE);
  const most = reading(MOST_POLE);

  // One solve at a time: what a button asked for, then the earned readings now on screen.
  const onScreen = canvasView === 'results' && !checkOpen ? ALL_BUILDS
    : [...PANEL_READINGS[panel], ...(checkOpen ? [] : [shown])];
  const neededKeys = onScreen.filter((build) => hasSolved(progress, build)).map(buildKey);
  const pendingKey = [...queue.map(buildKey), ...neededKeys].find((key) => !solves[key]) ?? null;
  const pendingBuild = pendingKey === null ? null : ALL_BUILDS.find((build) => buildKey(build) === pendingKey) ?? null;
  React.useEffect(() => {
    if (!pendingBuild || solving !== null || solveError !== null || inFlightRef.current) return;
    const key = buildKey(pendingBuild);
    inFlightRef.current = true;
    setSolving(key);
    solveClient.fetchSlotsPolesSolve(pendingBuild).then((data) => {
      if (mountedRef.current) setSolves((current) => ({ ...current, [key]: data }));
    }).catch((error: unknown) => {
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The solve did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, solveClient, solveError, solving]);

  React.useEffect(() => {
    queue.forEach((build) => {
      if (solves[buildKey(build)]) dispatch({ type: 'solved', build });
    });
  }, [queue, solves]);
  const asked = (builds: readonly SlotsPolesBuild[]) => builds.every((build) => (
    queue.some((item) => buildKey(item) === buildKey(build))
  ));
  const ask = (builds: readonly SlotsPolesBuild[]) => {
    setSolveError(null);
    setQueue((current) => [...current, ...builds]);
    setShown(builds[0]);
    setCanvasView('field');
  };
  const waiting = queue.some((build) => !hasSolved(progress, build));

  const shownKey = buildKey(shown);
  const design = designs[shownKey] ?? null;
  React.useEffect(() => {
    if (design) return undefined;
    let cancelled = false;
    solveClient.fetchSlotsPolesGeometry(shown).then((data) => {
      if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [shownKey]: data }));
    }).catch(() => { /* The picture then stays blank; the solves still work. */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, shownKey, solveClient]);

  const shownData = reading(shown);
  const playbackEntry = playbacks[shownKey];
  const playback = playbackEntry && playbackEntry !== 'failed' ? playbackEntry : null;
  const fieldShown = canvasView === 'field' && !checkOpen;
  React.useEffect(() => {
    if (!fieldShown || !shownData || playbackEntry !== undefined) return undefined;
    let cancelled = false;
    solveClient.fetchSlotsPolesPlayback(shown).then((data) => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: data }));
    }).catch(() => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: 'failed' }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldShown, playbackEntry, shownData, shownKey, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'match' || nextPanel === 'limit' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterIron(after);
    setShown(nextPanel === 'check' ? TWO_POLE : PANEL_BUILDS[nextPanel][0]);
    setCanvasView('motor');
  }, [onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    const storedAfter = storedAfterRef.current;
    if (storedStage === 'solve' && (storedAfter === 'match' || storedAfter === 'limit' || storedAfter === 'check')) {
      openPanel(storedAfter);
    } else if (storedStage === 'mesh' || storedStage === 'solve') openPanel(storedStage);
  });
  const afterIronPanel = panel === 'match' || panel === 'limit' || panel === 'check' ? panel : null;
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterIron', afterIronPanel); }, [afterIronPanel]);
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
    design: thinDone, mesh: polesDone, solve: ironDone, match: matchDone, limit: labDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [thinDone, polesDone, ironDone, matchDone, labDone, labDone && knowledgePassed];
    const available = [true, thinDone, polesDone, ironDone, matchDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [thinDone, polesDone, ironDone, matchDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 5 · Lesson 16',
    lessonNumber: 16, lessonCount: 22, title: 'Slots and Poles: Many Small Magnets',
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
  const torque = (data: SlotsPolesLessonData | null) => (data ? fmtTorque(data.avg_torque_Nm) : '…');
  const tesla = (value: number | null | undefined) => (value === null || value === undefined ? '…' : fmtTesla(value));
  const change = (from: SlotsPolesLessonData | null, to: SlotsPolesLessonData | null) => (
    from && to ? `${Math.abs(percentChange(from.avg_torque_Nm, to.avg_torque_Nm)).toFixed(0)}%` : '…'
  );
  const times = (from: SlotsPolesLessonData | null, to: SlotsPolesLessonData | null) => (
    from && to ? (to.avg_torque_Nm / from.avg_torque_Nm).toFixed(1) : '…'
  );
  const area = (data: SlotsPolesLessonData | null) => (data && data.total_slot_area_mm2 !== null ? fmtArea(data.total_slot_area_mm2) : '…');
  const turn = (data: SlotsPolesLessonData | null) => (data && data.mean_turn_length_mm !== null ? `${Math.round(data.mean_turn_length_mm)} mm` : '…');
  const active = (data: SlotsPolesLessonData | null) => (data && data.active_fraction !== null ? fmtPct(data.active_fraction) : '…');
  const ripple = (data: SlotsPolesLessonData | null) => (data && data.torque_ripple_ratio !== null ? fmtPct(data.torque_ripple_ratio) : '…');

  const feedback: string = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? !hasSolved(progress, TWO_POLE) ? 'Solve the two-pole motor to set the starting point.'
          : progress.thinPrediction === null ? 'Predict what thinner back iron does to the torque.'
            : !thinDone ? 'Now thin the back iron to 4 mm.'
              : `The torque fell ${change(twoPole, twoPoleThin)}. Two poles need their thick back iron. ${verdict(progress.thinPrediction === CORRECT_THIN_PREDICTION)}`
        : panel === 'mesh'
          ? progress.polesPrediction === null ? 'Predict what cutting the magnets into 14 poles does.'
            : !polesDone ? 'Now solve the 14-pole motor.'
              : `The same material in 14 poles makes ${change(twoPole, manyThick)} more torque for the heat. ${verdict(progress.polesPrediction === CORRECT_POLES_PREDICTION)}`
          : panel === 'solve'
            ? progress.ironPrediction === null ? 'Predict what thinner back iron does this time.'
              : !ironDone ? 'Now thin the 14-pole motor’s back iron.'
                : `This time it worked: ${change(manyThick, many)} more torque. ${verdict(progress.ironPrediction === CORRECT_IRON_PREDICTION)}`
            : panel === 'match'
              ? progress.matchPrediction === null ? 'Predict which pole count suits twelve teeth.'
                : !matchDone ? 'Now solve the 8-pole and 10-pole rotors.'
                  : `8 poles make ${torque(eight)}, 10 make ${torque(ten)} and 14 make ${torque(many)}. ${verdict(progress.matchPrediction === CORRECT_MATCH_PREDICTION)}`
              : progress.limitPrediction === null ? 'Predict what 28 poles do.'
                : !labDone ? 'Now solve the 28-pole motor.'
                  : `Twice the poles again bought only ${change(many, most)}. ${verdict(progress.limitPrediction === CORRECT_LIMIT_PREDICTION)}`;
  const predictionWrong = panel === 'design' ? progress.thinPrediction !== CORRECT_THIN_PREDICTION
    : panel === 'mesh' ? progress.polesPrediction !== CORRECT_POLES_PREDICTION
      : panel === 'solve' ? progress.ironPrediction !== CORRECT_IRON_PREDICTION
        : panel === 'match' ? progress.matchPrediction !== CORRECT_MATCH_PREDICTION
          : panel === 'limit' ? progress.limitPrediction !== CORRECT_LIMIT_PREDICTION : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const solveButton = (label: string, builds: readonly SlotsPolesBuild[]) => (
    <button type="button" className="learning-primary-button" disabled={(asked(builds) && !solveError) || busy}
      onClick={() => ask(builds)}>
      {asked(builds) && !solveError ? 'Solving…' : label}
    </button>
  );

  const slotsPolesRecap = (
    <Ch3RecapBridge
      kicker="Recap · Lessons 12–13 → Slots & poles"
      items={[
        {
          badge: 'L12',
          title: 'Km at equal copper heat',
          tone: 'cyan',
          body: (
            <>
              Every build here runs at <strong>{HEAT_W} W</strong> of copper heat, so higher torque directly means higher <code>Km</code>.
            </>
          ),
        },
        {
          badge: 'L13',
          title: '2-pole back iron trap',
          tone: 'amber',
          body: (
            <>
              With 2 big magnets, <code>12 mm</code> of back iron is already full; thinning it starves gap flux.
            </>
          ),
        },
        {
          badge: 'Now',
          title: 'Many small magnets',
          tone: 'emerald',
          highlight: true,
          body: (
            <>
              Robot joints are thin rings with dozens of poles (like Lesson 10’s 14-pole drone motor). Discover why splitting the magnets unlocks thin iron and deep copper.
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
      id: 'base',
      label: `Baseline 2p/6s at ${HEAT_W} W`,
      status: hasSolved(progress, TWO_POLE) ? 'done' : 'active',
      summary: hasSolved(progress, TWO_POLE) ? `${torque(twoPole)} · yoke ${tesla(twoPole?.back_iron_field_T)}` : undefined,
      content: !hasSolved(progress, TWO_POLE) ? (
        <>
          <p className="lesson-lab-note">Start from our 2-pole, 6-slot motor driven to <strong>{HEAT_W} W</strong> of copper heat.</p>
          {solveButton(`Solve the two-pole motor at ${HEAT_W} W`, [TWO_POLE])}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`2 poles · 12 mm yoke → ${torque(twoPole)}`} tag={`Yoke ${tesla(twoPole?.back_iron_field_T)}`}>
          <ul className="ch3-verdict-list">
            <li>Back iron is already near full at <strong>{tesla(twoPole?.back_iron_field_T)}</strong> (Lesson 13).</li>
            <li>Thinning it to 4 mm doubles copper room (~1.4× torque on its own), but chokes the return path.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict',
      label: 'Predict 4 mm back iron',
      status: progress.thinPrediction !== null ? 'done' : hasSolved(progress, TWO_POLE) ? 'active' : 'locked',
      summary: optionLabel(THIN_OPTIONS, progress.thinPrediction),
      content: (
        <>
          <LessonQuestion>Thin the two-pole motor’s back iron from 12 mm to 4 mm. How far will its torque at {HEAT_W} W fall?</LessonQuestion>
          <LessonChoices
            label="Thin back iron prediction"
            options={THIN_OPTIONS}
            value={progress.thinPrediction}
            correctId={thinDone ? CORRECT_THIN_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-thin', prediction })}
          />
        </>
      ),
    },
    {
      id: 'thin',
      label: 'Thin back iron to 4 mm',
      status: thinDone ? 'done' : progress.thinPrediction !== null ? 'active' : 'locked',
      summary: thinDone ? `${torque(twoPoleThin)} (${change(twoPole, twoPoleThin)})` : undefined,
      content: !thinDone ? (
        <>
          <p className="lesson-lab-note">Thin the back iron to <strong>4 mm</strong> and solve again.</p>
          {solveButton('Thin the back iron to 4 mm', [TWO_POLE_THIN])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved 4 mm yoke on 2 poles: <strong>{torque(twoPoleThin)}</strong> (gap fell to {tesla(twoPoleThin?.gap_field_T)}).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: thinDone ? 'done' : 'locked',
      summary: thinDone ? `Choked: gap ${tesla(twoPoleThin?.gap_field_T)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.thinPrediction === CORRECT_THIN_PREDICTION ? 'good' : 'bad'}
            title={`2 poles choked: torque fell ${change(twoPole, twoPoleThin)} (${torque(twoPole)} → ${torque(twoPoleThin)})`}
            tag={`Gap ${tesla(twoPoleThin?.gap_field_T)}`}
          >
            <ul className="ch3-verdict-list">
              <li>Copper room doubled ({area(twoPole)} → <strong>{area(twoPoleThin)}</strong>), yet torque collapsed.</li>
              <li>Half of each huge magnet’s flux must travel a quarter-circle through 4 mm steel, slamming yoke to <strong>{tesla(twoPoleThin?.back_iron_field_T)}</strong> and dropping gap B from {tesla(twoPole?.gap_field_T)} to {tesla(twoPoleThin?.gap_field_T)}.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="2-pole bottleneck"
            equation="Big magnets → Long flux loop → Thick back iron"
            note="The steel required for 2 poles eats the space copper wants."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict 14p/12s torque',
      status: progress.polesPrediction !== null ? 'done' : 'active',
      summary: optionLabel(POLES_OPTIONS, progress.polesPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Same magnet coverage, tooth width, copper area, and <strong>12 mm</strong> back iron, cut into 14 poles &amp; 12 teeth.</p>
          <LessonQuestion>Against 2-pole’s {torque(twoPole)}, torque at {HEAT_W} W will be…</LessonQuestion>
          <LessonChoices
            label="Pole count prediction"
            options={POLES_OPTIONS}
            value={progress.polesPrediction}
            correctId={polesDone ? CORRECT_POLES_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-poles', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Solve 14-pole motor (12 mm yoke)',
      status: polesDone ? 'done' : progress.polesPrediction !== null ? 'active' : 'locked',
      summary: polesDone ? `${torque(manyThick)} (+${change(twoPole, manyThick)})` : undefined,
      content: !polesDone ? (
        <>
          <p className="lesson-lab-note">Solve the <strong>14-pole, 12-slot</strong> motor with the same 12 mm back iron.</p>
          {solveButton('Solve the 14-pole motor', [MANY_POLE_THICK])}
        </>
      ) : (
        <p className="lesson-lab-note">
          14-pole motor at 12 mm yoke reached <strong>{torque(manyThick)}</strong> with yoke at {tesla(manyThick?.back_iron_field_T)}.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: polesDone ? 'done' : 'locked',
      summary: polesDone ? `Yoke dropped to ${tesla(manyThick?.back_iron_field_T)}` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.polesPrediction === CORRECT_POLES_PREDICTION ? 'good' : 'bad'}
          title={`Same material → +${change(twoPole, manyThick)} torque (${torque(twoPole)} → ${torque(manyThick)})`}
          tag={`Yoke ${tesla(manyThick?.back_iron_field_T)}`}
        >
          <ul className="ch3-verdict-list">
            <li><strong>Back iron emptied:</strong> each small magnet carries 1/7th the flux only to its neighbor; yoke fell {tesla(twoPole?.back_iron_field_T)} → <strong>{tesla(manyThick?.back_iron_field_T)}</strong>, gap rose {tesla(twoPole?.gap_field_T)} → {tesla(manyThick?.gap_field_T)}.</li>
            <li><strong>Better coil catch &amp; shorter end turns:</strong> catch jumped {fmtPct(coilCatch(TWO_POLE))} → <strong>{fmtPct(coilCatch(MANY_POLE))}</strong>, turn length shrank {turn(twoPole)} → {turn(manyThick)} ({active(manyThick)} active), and ripple fell {ripple(twoPole)} → <strong>{ripple(manyThick)}</strong>.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict 4 mm yoke on 14p',
      status: progress.ironPrediction !== null ? 'done' : 'active',
      summary: optionLabel(IRON_OPTIONS, progress.ironPrediction),
      content: (
        <>
          <Ch3Verdict tone="info" title={`14-pole yoke is mostly empty (${tesla(manyThick?.back_iron_field_T)})`} tag="Room to trim">
            <p className="ch3-verdict-body">Steel saturates above ~1.6–1.8 T. Thinning back iron from 12 mm to <strong>4 mm</strong> doubles copper room from {area(manyThick)} to ~2×.</p>
          </Ch3Verdict>
          <LessonQuestion>The torque at {HEAT_W} W will…</LessonQuestion>
          <LessonChoices
            label="Back iron prediction"
            options={IRON_OPTIONS}
            value={progress.ironPrediction}
            correctId={ironDone ? CORRECT_IRON_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-iron', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Thin 14p back iron to 4 mm',
      status: ironDone ? 'done' : progress.ironPrediction !== null ? 'active' : 'locked',
      summary: ironDone ? `${torque(many)} (${times(twoPole, many)}× start)` : undefined,
      content: !ironDone ? (
        <>
          <p className="lesson-lab-note">Thin the 14-pole motor’s back iron to <strong>4 mm</strong> and solve.</p>
          {solveButton('Thin the back iron to 4 mm', [MANY_POLE])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved 14p with 4 mm yoke: <strong>{torque(many)}</strong> ({times(twoPole, many)}× the 2-pole start).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: ironDone ? 'done' : 'locked',
      summary: ironDone ? `${times(twoPole, many)}× the 2-pole start` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.ironPrediction === CORRECT_IRON_PREDICTION ? 'good' : 'bad'}
            title={`+${change(manyThick, many)} torque (${torque(manyThick)} → ${torque(many)}) · ${times(twoPole, many)}× the 2-pole start`}
            tag={`Yoke ${tesla(many?.back_iron_field_T)}`}
          >
            <ul className="ch3-verdict-list">
              <li>Twice the copper bought ~1.4× torque (Lesson 12’s √fill rule) while the 4 mm yoke stayed unchoked at <strong>{tesla(many?.back_iron_field_T)}</strong> and gap held {tesla(many?.gap_field_T)}.</li>
              <li>Inspect <strong>Motor</strong> or <strong>3D motor</strong>: active parts form a thin outer ring, which is why joint motors have a hollow center.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Hollow ring rule"
            equation="Many small poles → Thin back iron → Deep copper slots"
            note="Same 120 mm OD, same 10 W heat, over 2× the torque."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const matchSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict 8p vs. 14p in 12 slots',
      status: progress.matchPrediction !== null ? 'done' : 'active',
      summary: optionLabel(MATCH_OPTIONS, progress.matchPrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li>A tooth coil catches peak flux when 1 tooth + 1 slot ≈ 1 magnet pitch.</li>
            <li>8p = ⅔ magnet/tooth · 10p = ⅚ · 14p = 1⅙.</li>
          </ul>
          <LessonQuestion>Which rotor makes more torque at {HEAT_W} W: 8 magnets or 14?</LessonQuestion>
          <LessonChoices
            label="Slot and pole match prediction"
            options={MATCH_OPTIONS}
            value={progress.matchPrediction}
            correctId={matchDone ? CORRECT_MATCH_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-match', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Solve 8p & 10p rotors',
      status: matchDone ? 'done' : progress.matchPrediction !== null ? 'active' : 'locked',
      summary: matchDone ? `8p ${torque(eight)} · 10p ${torque(ten)}` : undefined,
      content: !matchDone ? (
        <>
          <p className="lesson-lab-note">Solve the <strong>8-pole</strong> and <strong>10-pole</strong> rotors in the same 12-slot stator.</p>
          {solveButton('Solve 8 and 10 poles', [EIGHT_POLE, TEN_POLE])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved 8p ({torque(eight)}) and 10p ({torque(ten)}) in the 12-slot stator.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: matchDone ? 'done' : 'locked',
      summary: matchDone ? '14p & 10p beat 8p' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.matchPrediction === CORRECT_MATCH_PREDICTION ? 'good' : 'bad'}
            title={`14p (${torque(many)}) & 10p (${torque(ten)}) beat 8p (${torque(eight)})`}
            tag="Near-match wins"
          >
            <ul className="ch3-verdict-list">
              <li><strong>Coil catch + iron:</strong> 10p &amp; 14p catch <strong>{fmtPct(coilCatch(TEN_POLE))}</strong> vs. {fmtPct(coilCatch(EIGHT_POLE))} for 8p
                {eight && many && eight.back_iron_field_T !== null && many.back_iron_field_T !== null && eight.back_iron_field_T > many.back_iron_field_T
                  ? `, and 8p’s larger magnets push yoke B higher (${tesla(eight.back_iron_field_T)} vs. ${tesla(many.back_iron_field_T)}).`
                  : '.'}
              </li>
              <li><strong>Smoother torque:</strong> ripple dropped from {ripple(eight)} (8p) → {ripple(ten)} (10p) → <strong>{ripple(many)}</strong> (14p). Equal counts (12s/12p) lock all phases in unison and cannot turn smoothly.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Slot–pole rule of thumb"
            equation="Slots = 3k  ·  Poles ≈ Slots (never equal)"
            note="Classic pairs: 12s / 10p or 14p · 24s / 20p, 22p, 26p, or 28p."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const limitSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict 28p/24s torque',
      status: progress.limitPrediction !== null ? 'done' : 'active',
      summary: optionLabel(LIMIT_OPTIONS, progress.limitPrediction),
      content: (
        <>
          <p className="lesson-lab-note">2 → 14 poles gave <strong>{times(twoPole, many)}×</strong> torque. Double again to <strong>28 magnets, 24 teeth, 3 mm yoke</strong>.</p>
          <LessonQuestion>Against the 14-pole motor’s {torque(many)}, the torque at {HEAT_W} W will…</LessonQuestion>
          <LessonChoices
            label="More poles prediction"
            options={LIMIT_OPTIONS}
            value={progress.limitPrediction}
            correctId={labDone ? CORRECT_LIMIT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-limit', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Solve 28-pole motor',
      status: labDone ? 'done' : progress.limitPrediction !== null ? 'active' : 'locked',
      summary: labDone ? `${torque(most)} (+${change(many, most)})` : undefined,
      content: !labDone ? (
        <>
          <p className="lesson-lab-note">Solve the <strong>28-pole, 24-slot</strong> motor.</p>
          {solveButton('Solve the 28-pole motor', [MOST_POLE])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved 28p/24s motor: <strong>{torque(most)}</strong> (+{change(many, most)} over 14p).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: labDone ? 'done' : 'locked',
      summary: labDone ? 'Diminishing returns · f = rpm·p÷120' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.limitPrediction === CORRECT_LIMIT_PREDICTION ? 'good' : 'bad'}
            title={`28 poles added only +${change(many, most)} (${torque(many)} → ${torque(most)})`}
            tag="Diminishing returns"
          >
            <ul className="ch3-verdict-list">
              <li>Yoke could only shrink 4 → 3 mm ({area(many)} → {area(most)}),
                {many && most && many.gap_field_T !== null && most.gap_field_T !== null && most.gap_field_T < many.gap_field_T
                  ? ` and narrow magnets leaked sideways (gap B fell ${tesla(many.gap_field_T)} → ${tesla(most.gap_field_T)}).`
                  : ` with gap B ${tesla(most?.gap_field_T)}.`}
              </li>
              <li><strong>Frequency cost:</strong> at {SPINDLE_RPM.toLocaleString()} rpm, 2p = {fmtHz(electricalHz(2, SPINDLE_RPM))}, 14p = {fmtHz(electricalHz(14, SPINDLE_RPM))}, 28p = <strong>{fmtHz(electricalHz(28, SPINDLE_RPM))}</strong>. At {JOINT_RPM} rpm, 28p is only {fmtHz(electricalHz(28, JOINT_RPM))}.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Electrical frequency"
            equation="f_elec = rpm × poles ÷ 120"
            note="Slow robot joints want many poles; high-rpm spindles want few."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <>
      <Ch3Disclosure title="Recap: L12–13 → Slots & poles" badge="L12–16">
        {slotsPolesRecap}
      </Ch3Disclosure>
      <LessonAccordion
        label="Two-pole back iron steps"
        resetKey={panel}
        recommendedId={
          !hasSolved(progress, TWO_POLE) ? 'base'
            : progress.thinPrediction === null ? 'predict'
              : !thinDone ? 'thin'
                : 'result'
        }
        items={designSections}
      />
    </>
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="Fourteen poles steps"
      resetKey={panel}
      recommendedId={progress.polesPrediction === null ? 'predict' : !polesDone ? 'run' : 'result'}
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Thin 14-pole back iron steps"
      resetKey={panel}
      recommendedId={progress.ironPrediction === null ? 'predict' : !ironDone ? 'run' : 'result'}
      items={solveSections}
    />
  ) : panel === 'match' ? (
    <LessonAccordion
      label="Match poles to slots steps"
      resetKey={panel}
      recommendedId={progress.matchPrediction === null ? 'predict' : !matchDone ? 'run' : 'result'}
      items={matchSections}
    />
  ) : (
    <LessonAccordion
      label="Twenty-eight poles steps"
      resetKey={panel}
      recommendedId={progress.limitPrediction === null ? 'predict' : !labDone ? 'run' : 'result'}
      items={limitSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'limit' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const builds = panel === 'check' ? PANEL_BUILDS.limit : PANEL_BUILDS[panel];
  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = [
    { id: 'motor', label: 'Motor' },
    { id: '3d', label: '3D motor', disabled: !design },
    { id: 'field', label: 'Field', disabled: !hasSolved(progress, TWO_POLE) && !asked([TWO_POLE]) },
    { id: 'results', label: 'Results', disabled: !hasSolved(progress, TWO_POLE) },
  ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;
  const cell = (value: string | null) => value ?? PENDING;
  const measured = ALL_BUILDS.filter((build) => reading(build) !== null);

  const stageHud = (
    <div className="ch3-stage-hud" aria-label="Active slot-pole build">
      <span className="ch3-hud-chip is-amber">
        <span>Build</span>
        <strong>{shown.poles}p · {shown.slots}s · {shown.iron} mm</strong>
      </span>
      {shownData ? (
        <span className="ch3-hud-chip is-cyan">
          <span>@ {HEAT_W} W</span>
          <strong>{fmtTorque(shownData.avg_torque_Nm)}</strong>
        </span>
      ) : null}
      {shownData && shownData.back_iron_field_T !== null ? (
        <span className={`ch3-hud-chip${shownData.back_iron_field_T >= 1.75 ? ' is-rose' : ''}`}>
          <span>Yoke</span>
          <strong>{fmtTesla(shownData.back_iron_field_T)}</strong>
        </span>
      ) : null}
    </div>
  );

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport label={fullName(shown)} className="mc-field-viewport">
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
    <LessonLabViewport label={`3D view · ${fullName(shown)} · drag to orbit`} className="mc-field-viewport">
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
      label={shownData
        ? `${fullName(shown)} · solved field · back iron ${tesla(shownData.back_iron_field_T)}`
        : `${fullName(shown)} · not solved yet`}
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
              cyclesPerSecond={(playbackRpm / 60) * (shown.poles / 2)}
              onFrame={() => undefined}
              onLost={() => { playbackLost(shownKey); }}
              label={`Solved field: ${fullName(shown)}`}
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
  ) : (
    <LessonLabViewport label={`Builds measured · every one at ${HEAT_W} W of copper heat`} className="is-centered">
      <div className="ch4-heat-board">
        <SlotsPolesCompareBoard
          heatW={HEAT_W}
          items={measured.map((build) => {
            const data = reading(build)!;
            const isBase = buildKey(build) === buildKey(TWO_POLE);
            return {
              key: buildKey(build),
              label: `${build.poles} poles · ${build.slots} slots`,
              sub: `${build.iron} mm yoke`,
              torqueNm: data.avg_torque_Nm,
              changeLabel: isBase ? 'reference' : twoPole ? fmtChange(percentChange(twoPole.avg_torque_Nm, data.avg_torque_Nm)) : PENDING,
              backIronT: data.back_iron_field_T,
              gapFieldT: data.gap_field_T,
              slotAreaMm2: data.total_slot_area_mm2,
              rippleRatio: data.torque_ripple_ratio,
              active: buildKey(build) === shownKey,
              onSelect: () => setShown(build),
            };
          })}
        />
        <div className="mc-board">
          <table className="mc-table is-plain">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">Torque</th>
                <th scope="col">Change</th>
                <th scope="col">Back iron</th>
                <th scope="col">Gap field</th>
                <th scope="col">Ripple</th>
              </tr>
            </thead>
            <tbody>
              {measured.map((build) => {
                const data = reading(build);
                const isBase = buildKey(build) === buildKey(TWO_POLE);
                return (
                  <tr key={buildKey(build)} className={buildKey(build) === shownKey ? 'is-shown' : undefined}>
                    <th scope="row">{fullName(build)}</th>
                    <td>{cell(data ? fmtTorque(data.avg_torque_Nm) : null)}</td>
                    <td>{cell(isBase ? 'reference' : data && twoPole ? fmtChange(percentChange(twoPole.avg_torque_Nm, data.avg_torque_Nm)) : null)}</td>
                    <td>{cell(data && data.back_iron_field_T !== null ? fmtTesla(data.back_iron_field_T) : null)}</td>
                    <td>{cell(data && data.gap_field_T !== null ? fmtTesla(data.gap_field_T) : null)}</td>
                    <td>{cell(data && data.torque_ripple_ratio !== null ? fmtPct(data.torque_ripple_ratio) : null)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mc-caption">
            Same 120 mm OD, magnet material, total tooth width, and 45% fill, all at {HEAT_W} W copper heat.
          </p>
        </div>
      </div>
    </LessonLabViewport>
  );

  const heroKpis = [
    {
      label: `Torque @ ${HEAT_W} W`,
      value: shownData ? fmtTorque(shownData.avg_torque_Nm) : PENDING,
      sub: shownData ? `${shownData.phase_current_rms_A.toFixed(1)} A rms` : `${shown.poles}p · ${shown.slots}s`,
      tone: 'amber' as const,
      pending: !shownData,
    },
    {
      label: 'Km (20 °C)',
      value: shownData ? shownData.Km_Nm_per_sqrt_W.toFixed(3) : PENDING,
      sub: 'N·m / √W',
      tone: 'emerald' as const,
      pending: !shownData,
    },
    {
      label: 'Back iron B',
      value: shownData && shownData.back_iron_field_T !== null ? fmtTesla(shownData.back_iron_field_T) : PENDING,
      sub: `${shown.iron} mm yoke`,
      tone: (shownData?.back_iron_field_T ?? 0) >= 1.75 ? ('rose' as const) : ('cyan' as const),
      pending: !shownData || shownData.back_iron_field_T === null,
    },
    {
      label: 'Copper room',
      value: shownData && shownData.total_slot_area_mm2 !== null ? fmtArea(shownData.total_slot_area_mm2) : PENDING,
      sub: shownData && shownData.torque_ripple_ratio !== null ? `${fmtPct(shownData.torque_ripple_ratio)} ripple` : 'all slots',
      tone: 'cyan' as const,
      pending: !shownData || shownData.total_slot_area_mm2 === null,
    },
  ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary={`Every build runs at ${HEAT_W} W of copper heat (20 °C).`}
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      <FluxReturnArcSvg
        poles={shown.poles}
        slots={shown.slots}
        ironMm={shown.iron}
        coilCatchRatio={coilCatch(shown)}
        backIronT={shownData?.back_iron_field_T ?? null}
      />
      <section className="lesson-lab-card" aria-label="Build on show">
        <h3>{shown.poles} poles · {shown.slots} slots · {shown.iron} mm</h3>
        <dl className="back-emf-readout">
          <Readout label="Gap field" value={shownData && shownData.gap_field_T !== null ? fmtTesla(shownData.gap_field_T) : null} />
          <Readout label="Mean turn length" value={shownData && shownData.mean_turn_length_mm !== null ? `${Math.round(shownData.mean_turn_length_mm)} mm` : null}
            formula={shownData && shownData.active_fraction !== null ? `${fmtPct(shownData.active_fraction)} active inside stack` : null} />
          <Readout label="Torque ripple" value={shownData && shownData.torque_ripple_ratio !== null ? fmtPct(shownData.torque_ripple_ratio) : null}
            formula="peak-to-peak ÷ average" />
          <Readout label={`Freq @ ${SPINDLE_RPM.toLocaleString()} rpm`} value={fmtHz(electricalHz(shown.poles, SPINDLE_RPM))}
            formula={`${SPINDLE_RPM} × ${shown.poles} ÷ 120`} />
        </dl>
      </section>
      <Ch3Disclosure title="Slots & poles laws" badge="5 rules">
        <ol className="mc-derivation">
          <li><strong>Return loop:</strong> back iron carries half of one magnet’s flux to its neighbor.</li>
            <li><strong>Thin yoke:</strong> many small magnets carry little flux a short way, freeing slot depth for copper.</li>
          <li><strong>Coil catch:</strong> pitch factor peaks when pole count sits close beside slot count (never equal).</li>
          <li><strong>3-phase rule:</strong> slot count is a multiple of 3 (12s/10p or 14p; 24s/22p or 28p).</li>
            <li><strong>Speed tradeoff:</strong> electrical Hz = rpm × poles ÷ 120, so slow joints want many poles and fast spindles few.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge={`${HEAT_W} W copper`}>
        <p className="lesson-lab-note">Every build holds 120 mm OD, 74 mm bore, 40 mm stack, 1 mm gap, 4 mm magnets (74% arc), 96 mm total tooth width, 36 turns/coil, and 45% slot fill.</p>
        <p className="lesson-lab-note">Each build is driven on the q-axis at the current producing {HEAT_W} W of 20 °C copper heat, averaged over 96 rotor angles. Iron loss is measured in Chapter 6.</p>
        <p className="lesson-lab-note">Pitch factor sin(90° × poles ÷ slots) illustrates single-tooth catch; full winding factor is 0.93 for 12s/10p and 12s/14p.</p>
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
                    onChange={(key) => setShown(builds.find((build) => buildKey(build) === key) ?? TWO_POLE)}
                    options={builds.map((build) => ({
                      id: buildKey(build),
                      label: buildLabel(build, panel),
                      disabled: !hasSolved(progress, build) && !canSolve(progress, build),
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
                ? 'Lesson complete. Next, turn this motor inside out: inrunner or outrunner, in Lesson 17.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 16.`}
            >
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('limit')}>← Review experiment</LessonLink>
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
          title="Slots and poles lab"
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
