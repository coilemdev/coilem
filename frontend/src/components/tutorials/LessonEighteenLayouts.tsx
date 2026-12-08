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
import { PENDING, Readout, fmtAmps, fmtKt, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3RecapBridge,
  Ch3Verdict,
} from './motorConstantsVisuals';
import { LayoutShowdownBoard, LeverCopperTradeoffSvg } from './chapterFiveVisuals';
import type { LayoutShowdownAxis } from './chapterFiveVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  LayoutLessonData, MotorConstantsGeometryData, MotorConstantsPlaybackData,
} from './lessonSolveTypes';
import {
  ALL_POINTS, CORRECT_COPPER_PREDICTION, CORRECT_HEAT_PREDICTION, CORRECT_LEVER_PREDICTION,
  CORRECT_RING_PREDICTION, CORRECT_SPIN_PREDICTION, EXAMPLE_GEAR_RATIO, FIXED_A, HEAT_W,
  IN_ALL_DAY, IN_AMPS, IN_HEAT, OUT_ALL_DAY, OUT_AMPS, OUT_HEAT, PANEL_READINGS, RING_HOLE_MM, RING_IN, RING_OUT,
  accelerationRadPerS2, completedLayoutsLabProgress, copperComplete, createLayoutsLabProgress,
  hasSolved, heatComplete, heatForSameTorque, hotKm, layoutName, layoutsLabReducer, leverComplete, percentChange, pointKey,
  readStoredLayoutsProgress, reflectedInertiaKgM2, ringComplete, spinComplete, toKgCm2,
} from './layoutsLab';
import type {
  LayoutDrive, LayoutName, LayoutPoint, LeverPrediction, SpinPrediction, Winner,
} from './layoutsLab';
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

interface LearningLessonEighteenLayoutsProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type AfterSpin = 'heat' | 'ring' | 'check';
type Panel = LearningLessonStage | AfterSpin;
type CanvasView = 'motor' | '3d' | 'field' | 'results';

const LESSON_ID = 'layouts';
const DEFAULT_PLAYBACK_RPM = 6;
const POLE_PAIRS = 7;

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Lever', title: 'The gap is a lever', summary: 'The push between magnets and coils acts at the airgap. Move the gap and the torque changes.' },
  { id: 'mesh', label: 'Copper', title: 'Count the copper', summary: 'Torque for each amp is not the measure. Torque for the heat is.' },
  { id: 'solve', label: 'Spin', title: 'Spin it up', summary: 'A joint starts, stops and reverses again and again. The rotor’s own inertia fights every change.' },
  { id: 'heat', label: 'Heat', title: 'Get the heat out', summary: 'Continuous torque depends on the heat’s way out. The two layouts give it very different routes.' },
  { id: 'ring', label: 'Ring', title: 'Make it a ring', summary: `A joint often needs a hole through the middle for cables or a shaft. Build both round an ${RING_HOLE_MM} mm hole.` },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five lab exercises are complete.' },
];

const LEVER_OPTIONS: ReadonlyArray<{ id: LeverPrediction; label: string }> = [
  { id: 'same', label: 'The same: same magnets, same current' },
  { id: 'third', label: 'About a third more' },
  { id: 'double', label: 'About double: it goes as radius squared' },
];
const COPPER_OPTIONS: ReadonlyArray<{ id: Winner; label: string }> = [
  { id: 'outrunner', label: 'The outrunner, by about a third' },
  { id: 'equal', label: 'About equal' },
  { id: 'inrunner', label: 'The inrunner, by about a third' },
];
const SPIN_OPTIONS: ReadonlyArray<{ id: SpinPrediction; label: string }> = [
  { id: 'same', label: 'About the same' },
  { id: 'half-more', label: 'About half as much again' },
  { id: 'triple', label: 'More than three times' },
];
const HEAT_OPTIONS: ReadonlyArray<{ id: Winner; label: string }> = [
  { id: 'outrunner', label: 'The outrunner' },
  { id: 'equal', label: 'About equal' },
  { id: 'inrunner', label: 'The inrunner' },
];
const RING_OPTIONS: ReadonlyArray<{ id: Winner; label: string }> = [
  { id: 'outrunner', label: 'The outrunner, clearly' },
  { id: 'equal', label: 'About the same' },
  { id: 'inrunner', label: 'The inrunner, clearly' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Inrunner', definition: 'A motor with the rotor inside the stator. The copper sits in the outer part, against the housing.' },
  { term: 'Outrunner', definition: 'A motor turned inside out: the stator is in the middle and the magnets are on a ring that spins round it. Most drone motors are built this way.' },
  { term: 'Gap radius', definition: 'The distance from the shaft to the airgap. The push between magnets and coils acts there, so it is the length of the lever.' },
  { term: 'Inertia', definition: 'How hard a part is to spin up or slow down, in kg·m², with kg·cm² in brackets (10,000 kg·cm² make 1 kg·m²). It grows with the part’s mass times the square of its distance from the shaft.' },
  { term: 'Reflected inertia', definition: 'The rotor’s inertia as the joint feels it through a gearbox: the rotor’s inertia times the gear ratio squared.' },
  { term: 'Ring motor', definition: 'A motor built as a thin ring round a large hole, so cables or a shaft can pass through the joint. Often sold “frameless”, as a bare stator and rotor.' },
  { term: 'Km', definition: 'Torque for the heat (Lesson 12), in N·m/√W: torque ÷ √(copper heat). The measure of a motor that does not depend on how it is wound.' },
  { term: 'Hot Km', definition: 'Km with the copper at its working temperature. Hot copper has more resistance, so the same torque costs more heat and the hot Km is lower. Continuous torque = hot Km × √(the heat the motor can shed).' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'lever',
    prompt: 'Two motors have the same magnets, turns and current. Motor B’s airgap is twice as far from the shaft as motor A’s. Motor B’s torque is about…',
    options: ['The same as A’s.', 'Twice A’s.', 'Four times A’s.'],
    correctIndex: 1,
    explanation: 'The push at the gap is the same; the lever is twice as long. Torque for each amp grows with the gap’s radius.',
  },
  {
    id: 'pinched-slots',
    prompt: 'In this lesson, why did the outrunner not beat the inrunner on torque for the heat?',
    options: [
      'Its magnets are weaker.',
      'Its slots narrow toward the center, so it has less room for copper.',
      'It has to spin more slowly.',
    ],
    correctIndex: 1,
    explanation: 'It has the longer lever, but its stator is in the middle, where space runs out. Less copper means more resistance, and the heat it makes for each amp cancels what the lever gained.',
  },
  {
    id: 'what-decides',
    prompt: 'A geared robot leg starts and reverses all the time, inside a sealed housing. Which properties help it most?',
    options: [
      'A light rotor close to the shaft, and copper that sits against the housing.',
      'The largest possible gap radius.',
      'A heavy rotor at the outside of the motor.',
    ],
    correctIndex: 0,
    explanation: 'A gearbox multiplies the rotor’s inertia by the gear ratio squared, so a light rotor reverses faster. Copper against the housing gets its heat out. Both favor the inrunner.',
  },
];

const fmtMm = (value: number) => `${value.toFixed(1)} mm`;
const fmtArea = (mm2: number) => `${Math.round(mm2).toLocaleString()} mm²`;
const fmtInertia = (kgM2: number) => {
  const value = toKgCm2(kgM2);
  const cm2 = value >= 100 ? Math.round(value).toLocaleString() : value.toFixed(1);
  return `${Number(kgM2.toPrecision(2))} kg·m² (${cm2} kg·cm²)`;
};
const fmtInertiaShort = (kgM2: number) => {
  const value = toKgCm2(kgM2);
  return `${value >= 100 ? Math.round(value).toLocaleString() : value.toFixed(1)} kg·cm²`;
};
const fmtMass = (kg: number) => `${kg.toFixed(2)} kg`;
const fmtHeat = (watts: number) => `${watts >= 100 ? Math.round(watts) : watts.toFixed(1)} W`;
const fmtKm = (km: number) => `${km.toFixed(3)} N·m/√W`;

/** What sets the current in each exercise. */
const PANEL_DRIVE: Record<Exclude<Panel, 'check'>, LayoutDrive> = {
  design: 'amps', mesh: 'heat', solve: 'heat', heat: 'continuous', ring: 'heat',
};
const PANEL_LAYOUTS: Record<Exclude<Panel, 'check'>, readonly LayoutName[]> = {
  design: ['inrunner', 'outrunner'],
  mesh: ['inrunner', 'outrunner'],
  solve: ['inrunner', 'outrunner'],
  heat: ['inrunner', 'outrunner'],
  ring: ['ring_inrunner', 'ring_outrunner'],
};
const DRIVE_NAMES: Record<LayoutDrive, string> = {
  amps: `${FIXED_A} A`, heat: `${HEAT_W} W of copper heat`, continuous: 'all-day current, with a fan',
};

export const LearningLessonEighteenLayouts: React.FC<LearningLessonEighteenLayoutsProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(layoutsLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedLayoutsLabProgress()
      : readStoredLayoutsProgress(readLessonSession(LESSON_ID).labProgress) ?? createLayoutsLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const storedAfterRef = React.useRef(readLessonSession(LESSON_ID).afterSpin);

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterSpin, setAfterSpin] = React.useState<AfterSpin | null>(null);
  const [designs, setDesigns] = React.useState<Partial<Record<LayoutName, MotorConstantsGeometryData>>>({});
  const [solves, setSolves] = React.useState<Record<string, LayoutLessonData>>({});
  const [playbacks, setPlaybacks] = React.useState<Record<string, MotorConstantsPlaybackData | 'failed'>>({});
  /** Points a button has asked for, in order; one solve runs at a time. */
  const [queue, setQueue] = React.useState<LayoutPoint[]>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shownLayout, setShownLayout] = React.useState<LayoutName>('inrunner');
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

  const leverDone = leverComplete(progress);
  const copperDone = copperComplete(progress);
  const spinDone = spinComplete(progress);
  const heatDone = heatComplete(progress);
  const labDone = ringComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !leverDone ? 'design'
    : !copperDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterSpin === null || !spinDone ? lessonStage
    : afterSpin === 'check' && labDone ? 'check'
      : afterSpin !== 'heat' && heatDone ? 'ring' : 'heat';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  const reading = (point: LayoutPoint): LayoutLessonData | null => (
    hasSolved(progress, point) ? solves[pointKey(point)] ?? null : null
  );
  const inAmps = reading(IN_AMPS);
  const outAmps = reading(OUT_AMPS);
  const inHeat = reading(IN_HEAT);
  const outHeat = reading(OUT_HEAT);
  const inAllDay = reading(IN_ALL_DAY);
  const outAllDay = reading(OUT_ALL_DAY);
  const ringIn = reading(RING_IN);
  const ringOut = reading(RING_OUT);

  const onScreen = canvasView === 'results' && !checkOpen ? ALL_POINTS
    : checkOpen ? PANEL_READINGS.check
      : [...PANEL_READINGS[panel], { layout: shownLayout, drive: PANEL_DRIVE[panel] }];
  const neededKeys = onScreen.filter((point) => hasSolved(progress, point)).map(pointKey);
  const pendingKey = [...queue.map(pointKey), ...neededKeys].find((key) => !solves[key]) ?? null;
  const pendingPoint = pendingKey === null ? null : ALL_POINTS.find((point) => pointKey(point) === pendingKey) ?? null;
  React.useEffect(() => {
    if (!pendingPoint || solving !== null || solveError !== null || inFlightRef.current) return;
    const key = pointKey(pendingPoint);
    inFlightRef.current = true;
    setSolving(key);
    solveClient.fetchLayoutSolve(pendingPoint).then((data) => {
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
    queue.forEach((point) => {
      if (solves[pointKey(point)]) dispatch({ type: 'solved', point });
    });
  }, [queue, solves]);
  const asked = (points: readonly LayoutPoint[]) => points.every((point) => (
    queue.some((item) => pointKey(item) === pointKey(point))
  ));
  const ask = (points: readonly LayoutPoint[]) => {
    setSolveError(null);
    setQueue((current) => [...current, ...points]);
    setShownLayout(points[0].layout);
    setCanvasView('field');
  };
  const waiting = queue.some((point) => !hasSolved(progress, point));

  const design = designs[shownLayout] ?? null;
  React.useEffect(() => {
    if (design) return undefined;
    let cancelled = false;
    solveClient.fetchLayoutGeometry(shownLayout).then((data) => {
      if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [shownLayout]: data }));
    }).catch(() => { /* The picture then stays blank; the solves still work. */ });
    return () => { cancelled = true; };
  }, [design, shownLayout, solveClient]);

  const shownPoint: LayoutPoint = { layout: shownLayout, drive: panel === 'check' ? 'heat' : PANEL_DRIVE[panel] };
  const shownKey = pointKey(shownPoint);
  const shownData = reading(shownPoint);
  const playbackEntry = playbacks[shownKey];
  const playback = playbackEntry && playbackEntry !== 'failed' ? playbackEntry : null;
  const fieldShown = canvasView === 'field' && !checkOpen;
  React.useEffect(() => {
    if (!fieldShown || !shownData || playbackEntry !== undefined) return undefined;
    let cancelled = false;
    solveClient.fetchLayoutPlayback(shownPoint).then((data) => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: data }));
    }).catch(() => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: 'failed' }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldShown, playbackEntry, shownData, shownKey, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'heat' || nextPanel === 'ring' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterSpin(after);
    setShownLayout(nextPanel === 'ring' ? 'ring_inrunner' : nextPanel === 'solve' ? 'outrunner' : 'inrunner');
    setCanvasView('motor');
  }, [onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    const storedAfter = storedAfterRef.current;
    if (storedStage === 'solve' && (storedAfter === 'heat' || storedAfter === 'ring' || storedAfter === 'check')) {
      openPanel(storedAfter);
    } else if (storedStage === 'mesh' || storedStage === 'solve') openPanel(storedStage);
  });
  const afterSpinPanel = panel === 'heat' || panel === 'ring' || panel === 'check' ? panel : null;
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterSpin', afterSpinPanel); }, [afterSpinPanel]);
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
    design: leverDone, mesh: copperDone, solve: spinDone, heat: heatDone, ring: labDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [leverDone, copperDone, spinDone, heatDone, labDone, labDone && knowledgePassed];
    const available = [true, leverDone, copperDone, spinDone, heatDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [leverDone, copperDone, spinDone, heatDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 5 · Lesson 17',
    lessonNumber: 17, lessonCount: 22, title: 'Inrunner or Outrunner: Where the Gap Sits',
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
  const torque = (data: LayoutLessonData | null) => (data ? fmtTorque(data.avg_torque_Nm) : '…');
  const amps = (data: LayoutLessonData | null) => (data ? fmtAmps(data.phase_current_rms_A) : '…');
  const lever = (data: LayoutLessonData | null) => (data ? fmtMm(data.gap_radius_mm) : '…');
  const area = (data: LayoutLessonData | null) => (data && data.total_slot_area_mm2 !== null ? fmtArea(data.total_slot_area_mm2) : '…');
  const ohms = (data: LayoutLessonData | null) => (data && data.phase_resistance_ohm !== null ? formatResistance(data.phase_resistance_ohm) : '…');
  const inertia = (data: LayoutLessonData | null) => (data ? fmtInertia(data.rotor_inertia_kg_m2) : '…');
  const shed = (data: LayoutLessonData | null) => (data && data.heat_shed_W !== null ? fmtHeat(data.heat_shed_W) : '…');
  const pct = (from: number | undefined, to: number | undefined) => (
    from === undefined || to === undefined ? '…' : `${Math.abs(percentChange(from, to)).toFixed(0)}%`
  );
  const ratio = (from: number | undefined, to: number | undefined) => (
    from === undefined || to === undefined ? '…' : (to / from).toFixed(1)
  );
  const tesla = (data: LayoutLessonData | null) => (data && data.gap_field_T !== null ? `${data.gap_field_T.toFixed(2)} T` : '…');
  const hot = (data: LayoutLessonData | null) => (data && data.heat_shed_W ? hotKm(data.avg_torque_Nm, data.heat_shed_W) : null);
  const kmText = (value: number | null | undefined) => (value === null || value === undefined ? '…' : fmtKm(value));
  const perKg = (data: LayoutLessonData | null) => (
    data && data.copper_mass_kg ? `${(data.avg_torque_Nm / data.copper_mass_kg).toFixed(1)} N·m/kg Cu` : '…'
  );
  const spinUp = (data: LayoutLessonData | null) => (
    data ? `${Math.round(accelerationRadPerS2(data.avg_torque_Nm, data.rotor_inertia_kg_m2)).toLocaleString()} rad/s²` : '…'
  );

  const feedback: string = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? progress.leverPrediction === null ? `Predict the outrunner’s torque at the same ${FIXED_A} A.`
          : !leverDone ? `Now drive both motors at ${FIXED_A} A.`
            : `The longer lever made ${pct(inAmps?.avg_torque_Nm, outAmps?.avg_torque_Nm)} more torque for the same current. ${verdict(progress.leverPrediction === CORRECT_LEVER_PREDICTION)}`
        : panel === 'mesh'
          ? progress.copperPrediction === null ? `Predict which makes more torque at ${HEAT_W} W.`
            : !copperDone ? `Now drive both until their copper makes ${HEAT_W} W.`
              : `At the same heat the two are within ${pct(inHeat?.avg_torque_Nm, outHeat?.avg_torque_Nm)}. ${verdict(progress.copperPrediction === CORRECT_COPPER_PREDICTION)}`
          : panel === 'solve'
            ? progress.spinPrediction === null ? 'Predict how much harder the outrunner’s rotor is to spin up.'
              : `The outrunner’s rotor has ${ratio(inHeat?.rotor_inertia_kg_m2, outHeat?.rotor_inertia_kg_m2)} times the inertia. ${verdict(progress.spinPrediction === CORRECT_SPIN_PREDICTION)}`
            : panel === 'heat'
              ? progress.heatPrediction === null ? 'Predict which holds more torque all day with a fan.'
                : !heatDone ? 'Now find the all-day torque of each.'
                  : `With a fan the inrunner holds ${pct(outAllDay?.avg_torque_Nm, inAllDay?.avg_torque_Nm)} more all day. ${verdict(progress.heatPrediction === CORRECT_HEAT_PREDICTION)}`
              : progress.ringPrediction === null ? 'Predict which ring makes more torque.'
                : !labDone ? 'Now solve both rings.'
                  : `As thin rings the two are within ${pct(ringIn?.avg_torque_Nm, ringOut?.avg_torque_Nm)} of each other. ${verdict(progress.ringPrediction === CORRECT_RING_PREDICTION)}`;
  const predictionWrong = panel === 'design' ? progress.leverPrediction !== CORRECT_LEVER_PREDICTION
    : panel === 'mesh' ? progress.copperPrediction !== CORRECT_COPPER_PREDICTION
      : panel === 'solve' ? progress.spinPrediction !== CORRECT_SPIN_PREDICTION
        : panel === 'heat' ? progress.heatPrediction !== CORRECT_HEAT_PREDICTION
          : panel === 'ring' ? progress.ringPrediction !== CORRECT_RING_PREDICTION : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const solveButton = (label: string, points: readonly LayoutPoint[]) => (
    <button type="button" className="learning-primary-button" disabled={(asked(points) && !solveError) || busy}
      onClick={() => ask(points)}>
      {asked(points) && !solveError ? 'Solving…' : label}
    </button>
  );

  const layoutRecap = (
    <Ch3RecapBridge
      kicker="Recap · Lessons 15–16 → Motor layouts"
      items={[
        {
          badge: 'L15',
          title: 'Heat path sets continuous τ',
          tone: 'amber',
          body: (
            <>
              All-day torque equals <code>hot Km × √P_shed</code>, so where copper sits relative to the housing matters.
            </>
          ),
        },
        {
          badge: 'L16',
          title: '14 poles, 12 slots',
          tone: 'cyan',
          body: (
            <>
              Many small magnets turned our 120 × 40 mm motor into a compact thin-yoke machine.
            </>
          ),
        },
        {
          badge: 'Now',
          title: 'Turn it inside out',
          tone: 'emerald',
          highlight: true,
          body: (
            <>
              Flip stator inside and rotor outside (like Lesson 10’s drone motor). Toggle <strong>Inrunner / Outrunner</strong> in 2D or <strong>3D motor</strong>.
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
      label: `Predict torque at ${FIXED_A} A`,
      status: progress.leverPrediction !== null ? 'done' : 'active',
      summary: optionLabel(LEVER_OPTIONS, progress.leverPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Same 120 × 40 mm size &amp; 36 turns: airgap lever sits at <strong>36.5 mm</strong> (inrunner) vs. <strong>51.5 mm</strong> (+41% outrunner).</p>
          <LessonQuestion>Send {FIXED_A} A through each. Against the inrunner, the outrunner’s torque is…</LessonQuestion>
          <LessonChoices
            label="Lever prediction"
            options={LEVER_OPTIONS}
            value={progress.leverPrediction}
            correctId={leverDone ? CORRECT_LEVER_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-lever', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Drive both at ${FIXED_A} A`,
      status: leverDone ? 'done' : progress.leverPrediction !== null ? 'active' : 'locked',
      summary: leverDone ? `Outrunner ${torque(outAmps)} vs ${torque(inAmps)}` : undefined,
      content: !leverDone ? (
        <>
          <p className="lesson-lab-note">Drive both motors at <strong>{FIXED_A} A</strong> and compare torque per amp.</p>
          {solveButton(`Drive both at ${FIXED_A} A`, [IN_AMPS, OUT_AMPS])}
        </>
      ) : (
        <p className="lesson-lab-note">
          At {FIXED_A} A: outrunner produces <strong>{torque(outAmps)}</strong> vs. inrunner <strong>{torque(inAmps)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: leverDone ? 'done' : 'locked',
      summary: leverDone ? `Outrunner +${pct(inAmps?.avg_torque_Nm, outAmps?.avg_torque_Nm)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.leverPrediction === CORRECT_LEVER_PREDICTION ? 'good' : 'bad'}
            title={`Outrunner +${pct(inAmps?.avg_torque_Nm, outAmps?.avg_torque_Nm)} @ ${FIXED_A} A (${torque(outAmps)} vs. ${torque(inAmps)})`}
            tag="Longer lever"
          >
            <ul className="ch3-verdict-list">
              <li>Same turns, current &amp; gap field ({tesla(inAmps)} vs. {tesla(outAmps)}), applied at <strong>{lever(outAmps)}</strong> vs. {lever(inAmps)}.</li>
              <li>At fixed turns &amp; amps, torque scales with <strong>R_gap</strong> (not R²); “D²” only applies when copper grows too.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Lever rule"
            equation="Kt ∝ R_gap  (at fixed turns & gap B)"
            note="Longer gap radius is why outrunners earn higher Kt per amp."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict torque at ${HEAT_W} W`,
      status: progress.copperPrediction !== null ? 'done' : 'active',
      summary: optionLabel(COPPER_OPTIONS, progress.copperPrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li>Inrunner slots flare out: <strong>{area(inAmps)}</strong> ({ohms(inAmps)}).</li>
            <li>Outrunner slots pinch in: <strong>{area(outAmps)}</strong> (~½ room → {ohms(outAmps)}).</li>
          </ul>
          <LessonQuestion>Drive each until copper makes {HEAT_W} W. Which makes more torque?</LessonQuestion>
          <LessonChoices
            label="Copper prediction"
            options={COPPER_OPTIONS}
            value={progress.copperPrediction}
            correctId={copperDone ? CORRECT_COPPER_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-copper', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Drive both at ${HEAT_W} W`,
      status: copperDone ? 'done' : progress.copperPrediction !== null ? 'active' : 'locked',
      summary: copperDone ? `${torque(inHeat)} vs ${torque(outHeat)}` : undefined,
      content: !copperDone ? (
        <>
          <p className="lesson-lab-note">Drive both until their copper makes <strong>{HEAT_W} W</strong>.</p>
          {solveButton(`Drive both at ${HEAT_W} W`, [IN_HEAT, OUT_HEAT])}
        </>
      ) : (
        <p className="lesson-lab-note">
          At {HEAT_W} W: inrunner <strong>{torque(inHeat)}</strong> vs. outrunner <strong>{torque(outHeat)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: copperDone ? 'done' : 'locked',
      summary: copperDone ? 'Tie at equal heat (same Km)' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.copperPrediction === CORRECT_COPPER_PREDICTION ? 'good' : 'bad'}
            title={`Tie at ${HEAT_W} W: ${torque(inHeat)} vs. ${torque(outHeat)} (within ${pct(inHeat?.avg_torque_Nm, outHeat?.avg_torque_Nm)})`}
            tag="Lever ≈ Copper"
          >
            <ul className="ch3-verdict-list">
              <li>With ~2× resistance, the outrunner affords fewer amps at {HEAT_W} W ({amps(outHeat)} vs. {amps(inHeat)}), giving back its lever advantage.</li>
              {inHeat?.copper_mass_kg && outHeat?.copper_mass_kg ? (
                <li>Copper mass: inrunner {fmtMass(inHeat.copper_mass_kg)} ({perKg(inHeat)}) vs. outrunner {fmtMass(outHeat.copper_mass_kg)} ({perKg(outHeat)}).</li>
              ) : null}
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Equal-envelope Km"
            equation="Longer lever × √(less copper) ≈ Same Km"
            note="Since Km ties, inertia and heat path decide which layout wins."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict outrunner rotor inertia',
      status: progress.spinPrediction !== null ? 'done' : 'active',
      summary: optionLabel(SPIN_OPTIONS, progress.spinPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Inertia grows as <strong>m · r²</strong>, so putting magnets and steel at the 120 mm rim acts like a flywheel.</p>
          <LessonQuestion>Against the inrunner’s rotor, the outrunner’s is harder to spin up by…</LessonQuestion>
          <LessonChoices
            label="Inertia prediction"
            options={SPIN_OPTIONS}
            value={progress.spinPrediction}
            correctId={progress.spinPrediction !== null ? CORRECT_SPIN_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-spin', prediction })}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: progress.spinPrediction !== null ? 'done' : 'locked',
      summary: progress.spinPrediction !== null
        ? `${ratio(inHeat?.rotor_inertia_kg_m2, outHeat?.rotor_inertia_kg_m2)}× higher inertia`
        : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.spinPrediction === CORRECT_SPIN_PREDICTION ? 'good' : 'bad'}
            title={`Outrunner inertia is ${ratio(inHeat?.rotor_inertia_kg_m2, outHeat?.rotor_inertia_kg_m2)}× higher`}
            tag={`${spinUp(inHeat)} vs ${spinUp(outHeat)}`}
          >
            <ul className="ch3-verdict-list">
              <li>Inrunner: <strong>{inertia(inHeat)}</strong> · Outrunner: <strong>{inertia(outHeat)}</strong>.</li>
              <li>Through a {EXAMPLE_GEAR_RATIO}:1 gearbox (<strong>×{EXAMPLE_GEAR_RATIO * EXAMPLE_GEAR_RATIO}</strong> reflected), the joint feels {inHeat ? fmtInertiaShort(reflectedInertiaKgM2(inHeat.rotor_inertia_kg_m2, EXAMPLE_GEAR_RATIO)) : '…'} vs. <strong>{outHeat ? fmtInertiaShort(reflectedInertiaKgM2(outHeat.rotor_inertia_kg_m2, EXAMPLE_GEAR_RATIO)) : '…'}</strong>.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Reflected inertia"
            equation="J_joint = J_rotor × N²"
            note="Fast-reversing geared joints want a light inner rotor; steady props welcome rim inertia."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const heatSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict fan-cooled continuous torque',
      status: progress.heatPrediction !== null ? 'done' : 'active',
      summary: optionLabel(HEAT_OPTIONS, progress.heatPrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li><strong>Inrunner:</strong> copper sits directly inside the outer housing.</li>
            <li><strong>Outrunner:</strong> copper sits inside the bell and drains down the central hub.</li>
          </ul>
          <LessonQuestion>Put a fan on each. Which holds more torque all day?</LessonQuestion>
          <LessonChoices
            label="Heat path prediction"
            options={HEAT_OPTIONS}
            value={progress.heatPrediction}
            correctId={heatDone ? CORRECT_HEAT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-heat', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Solve all-day torque with fan',
      status: heatDone ? 'done' : progress.heatPrediction !== null ? 'active' : 'locked',
      summary: heatDone ? `${torque(inAllDay)} vs ${torque(outAllDay)}` : undefined,
      content: !heatDone ? (
        <>
          <p className="lesson-lab-note">Solve the all-day current and continuous torque for both layouts with a fan.</p>
          {solveButton('Find the all-day torque of each', [IN_ALL_DAY, OUT_ALL_DAY])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Fan-cooled continuous torque: inrunner <strong>{torque(inAllDay)}</strong> vs. outrunner <strong>{torque(outAllDay)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: heatDone ? 'done' : 'locked',
      summary: heatDone ? `Inrunner +${pct(outAllDay?.avg_torque_Nm, inAllDay?.avg_torque_Nm)}` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.heatPrediction === CORRECT_HEAT_PREDICTION ? 'good' : 'bad'}
          title={`Inrunner holds +${pct(outAllDay?.avg_torque_Nm, inAllDay?.avg_torque_Nm)} all day (${torque(inAllDay)} vs. ${torque(outAllDay)})`}
          tag={`${shed(inAllDay)} vs ${shed(outAllDay)}`}
        >
          <ul className="ch3-verdict-list">
            <li>Both share nearly identical hot <code>Km</code> ({kmText(hot(inAllDay))} vs. {kmText(hot(outAllDay))}); the entire advantage comes from shedding <strong>{shed(inAllDay)}</strong> vs. {shed(outAllDay)}.</li>
            <li>Hot copper resists more, pulling inrunner hot <code>Km</code> {pct(inHeat?.Km_Nm_per_sqrt_W ?? undefined, hot(inAllDay) ?? undefined)} below cold {kmText(inHeat?.Km_Nm_per_sqrt_W)} (Lesson 15).</li>
            <li>Open drone outrunners survive in prop wash; sealed robot joints favor copper against the housing.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const ringSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict hollow-ring torque at ${HEAT_W} W`,
      status: progress.ringPrediction !== null ? 'done' : 'active',
      summary: optionLabel(RING_OPTIONS, progress.ringPrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li>Hollow <strong>{RING_HOLE_MM} mm</strong> bore → 20 mm radial ring (frameless).</li>
            <li>Inrunner gap shifts out to <strong>48.5 mm</strong>; outrunner stays at <strong>51.5 mm</strong>.</li>
          </ul>
          <LessonQuestion>At {HEAT_W} W, which ring makes more torque?</LessonQuestion>
          <LessonChoices
            label="Ring prediction"
            options={RING_OPTIONS}
            value={progress.ringPrediction}
            correctId={labDone ? CORRECT_RING_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-ring', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Solve both hollow rings at ${HEAT_W} W`,
      status: labDone ? 'done' : progress.ringPrediction !== null ? 'active' : 'locked',
      summary: labDone ? `${torque(ringIn)} vs ${torque(ringOut)}` : undefined,
      content: !labDone ? (
        <>
          <p className="lesson-lab-note">Solve both hollow rings at <strong>{HEAT_W} W</strong>.</p>
          {solveButton('Solve both rings', [RING_IN, RING_OUT])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Hollow rings at {HEAT_W} W: inrunner <strong>{torque(ringIn)}</strong> vs. outrunner <strong>{torque(ringOut)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: labDone ? 'done' : 'locked',
      summary: labDone ? 'Thin rings converge' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.ringPrediction === CORRECT_RING_PREDICTION ? 'good' : 'bad'}
            title={`Rings converge: ${torque(ringIn)} vs. ${torque(ringOut)} (within ${pct(ringIn?.avg_torque_Nm, ringOut?.avg_torque_Nm)})`}
            tag="Near tie"
          >
            <ul className="ch3-verdict-list">
              <li>Levers nearly match ({lever(ringIn)} vs. {lever(ringOut)}) and slot room shrinks ({area(ringIn)} vs. {area(ringOut)}), trading torque vs. full motors ({torque(inHeat)} / {torque(outHeat)}) for the cable pass-through.</li>
              {ringIn && ringOut && ringIn.avg_torque_Nm !== ringOut.avg_torque_Nm ? (() => {
                const inLeads = ringIn.avg_torque_Nm > ringOut.avg_torque_Nm;
                const lead = inLeads ? ringIn : ringOut;
                const other = inLeads ? ringOut : ringIn;
                return (
                  <li>The {inLeads ? 'inrunner' : 'outrunner'} ring edges ahead by {pct(other.avg_torque_Nm, lead.avg_torque_Nm)} (~{Math.round((1 - heatForSameTorque(lead.avg_torque_Nm, other.avg_torque_Nm)) * 100)}% less heat for equal torque), which is small compared to cooling, inertia, and mounting.</li>
                );
              })() : null}
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Layout decision rule"
            equation="Thin rings converge → Pick by inertia, cooling & mounting"
            note="Legged robots often pick short burst outrunners; sealed continuous joints favor inrunners."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <>
      <Ch3Disclosure title="Recap: L15–16 → Motor layouts" badge="L15–17">
        {layoutRecap}
      </Ch3Disclosure>
      <LessonAccordion
        label="Gap lever steps"
        resetKey={panel}
        recommendedId={progress.leverPrediction === null ? 'predict' : !leverDone ? 'run' : 'result'}
        items={designSections}
      />
    </>
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="Copper room steps"
      resetKey={panel}
      recommendedId={progress.copperPrediction === null ? 'predict' : !copperDone ? 'run' : 'result'}
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Rotor inertia steps"
      resetKey={panel}
      recommendedId={progress.spinPrediction === null ? 'predict' : 'result'}
      items={solveSections}
    />
  ) : panel === 'heat' ? (
    <LessonAccordion
      label="Heat path steps"
      resetKey={panel}
      recommendedId={progress.heatPrediction === null ? 'predict' : !heatDone ? 'run' : 'result'}
      items={heatSections}
    />
  ) : (
    <LessonAccordion
      label="Thin rings steps"
      resetKey={panel}
      recommendedId={progress.ringPrediction === null ? 'predict' : !labDone ? 'run' : 'result'}
      items={ringSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'ring' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const layouts = panel === 'check' ? PANEL_LAYOUTS.ring : PANEL_LAYOUTS[panel];
  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = [
    { id: 'motor', label: 'Motor' },
    { id: '3d', label: '3D motor', disabled: !design },
    { id: 'field', label: 'Field', disabled: progress.leverPrediction === null },
    { id: 'results', label: 'Results', disabled: !leverDone },
  ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;
  const cell = (value: string | null) => value ?? PENDING;
  const measured = ALL_POINTS.filter((point) => reading(point) !== null);

  // Facts about the layout on show, from any solve of it in hand.
  const shownFacts = shownData
    ?? ALL_POINTS.filter((point) => point.layout === shownLayout).map(reading).find((data) => data !== null) ?? null;

  const stageHud = (
    <div className="ch3-stage-hud" aria-label="Active motor layout">
      <span className="ch3-hud-chip is-amber">
        <span>Layout</span>
        <strong>{layoutName(shownLayout)}</strong>
      </span>
      <span className="ch3-hud-chip is-cyan">
        <span>Gap lever</span>
        <strong>{shownFacts ? fmtMm(shownFacts.gap_radius_mm) : shownLayout.includes('outrunner') ? '51.5 mm' : shownLayout === 'ring_inrunner' ? '48.5 mm' : '36.5 mm'}</strong>
      </span>
      {shownData ? (
        <span className="ch3-hud-chip is-emerald">
          <span>Torque</span>
          <strong>{fmtTorque(shownData.avg_torque_Nm)}</strong>
        </span>
      ) : null}
    </div>
  );

  const showdownAxes: LayoutShowdownAxis[] = [
    {
      id: 'lever',
      axis: '1. Lever (Kt @ 5 A)',
      hint: 'Torque per amp',
      inrunnerValue: leverDone && inAmps ? fmtTorque(inAmps.avg_torque_Nm) : PENDING,
      outrunnerValue: leverDone && outAmps ? fmtTorque(outAmps.avg_torque_Nm) : PENDING,
      winner: leverDone ? 'outrunner' : 'locked',
      verdictLabel: leverDone ? `Outrunner +${pct(inAmps?.avg_torque_Nm, outAmps?.avg_torque_Nm)}` : 'Step 1',
    },
    {
      id: 'copper',
      axis: '2. Copper (Km @ 10 W)',
      hint: 'Torque per √W',
      inrunnerValue: copperDone && inHeat ? fmtTorque(inHeat.avg_torque_Nm) : PENDING,
      outrunnerValue: copperDone && outHeat ? fmtTorque(outHeat.avg_torque_Nm) : PENDING,
      winner: copperDone ? 'tie' : 'locked',
      verdictLabel: copperDone ? 'Tie (~3%)' : 'Step 2',
    },
    {
      id: 'spin',
      axis: '3. Rotor inertia (J)',
      hint: 'Lower reverses faster',
      inrunnerValue: spinDone && inHeat ? fmtInertiaShort(inHeat.rotor_inertia_kg_m2) : PENDING,
      outrunnerValue: spinDone && outHeat ? fmtInertiaShort(outHeat.rotor_inertia_kg_m2) : PENDING,
      winner: spinDone ? 'inrunner' : 'locked',
      verdictLabel: spinDone ? `Inrunner ${ratio(inHeat?.rotor_inertia_kg_m2, outHeat?.rotor_inertia_kg_m2)}× lighter` : 'Step 3',
    },
    {
      id: 'heat',
      axis: '4. All-day heat (fan)',
      hint: 'Continuous torque',
      inrunnerValue: heatDone && inAllDay ? `${fmtTorque(inAllDay.avg_torque_Nm)} (${shed(inAllDay)})` : PENDING,
      outrunnerValue: heatDone && outAllDay ? `${fmtTorque(outAllDay.avg_torque_Nm)} (${shed(outAllDay)})` : PENDING,
      winner: heatDone ? 'inrunner' : 'locked',
      verdictLabel: heatDone ? `Inrunner +${pct(outAllDay?.avg_torque_Nm, inAllDay?.avg_torque_Nm)}` : 'Step 4',
    },
    {
      id: 'ring',
      axis: `5. Thin ring (${RING_HOLE_MM} mm bore)`,
      hint: 'Torque @ 10 W',
      inrunnerValue: labDone && ringIn ? fmtTorque(ringIn.avg_torque_Nm) : PENDING,
      outrunnerValue: labDone && ringOut ? fmtTorque(ringOut.avg_torque_Nm) : PENDING,
      winner: labDone ? 'tie' : 'locked',
      verdictLabel: labDone ? 'Converges' : 'Step 5',
    },
  ];

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport
      label={`${layoutName(shownLayout)} · 14 poles · 12 slots · 120 mm across${shownLayout.startsWith('ring') ? ` · ${RING_HOLE_MM} mm hole` : ''}`}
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
      label={`3D view · ${layoutName(shownLayout)} · drag to orbit`}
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
      label={`${layoutName(shownLayout)} · ${DRIVE_NAMES[shownPoint.drive]}${shownData ? ` · ${fmtTorque(shownData.avg_torque_Nm)}` : ' · not solved yet'}`}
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
              cyclesPerSecond={(playbackRpm / 60) * POLE_PAIRS}
              onFrame={() => undefined}
              onLost={() => playbackLost(shownKey)}
              label={`Solved field of the ${layoutName(shownLayout).toLowerCase()}`}
            />
          ) : (
            <p
              className={`mc-empty mc-field-wait${playbackEntry !== 'failed' && (Boolean(shownData) || busy) ? ' is-working' : ''}`}
              role="status"
              aria-live="polite"
            >
              {playbackEntry === 'failed' ? 'The solved field could not be drawn.'
                : shownData ? 'Drawing the solved field…'
                  : busy ? solvingNote : 'Solve this motor to see its field.'}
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
    <LessonLabViewport label="Solves so far · same 120 mm by 40 mm envelope" className="is-centered">
      <div className="ch4-heat-board">
        <LayoutShowdownBoard axes={showdownAxes} />
        <div className="mc-board">
          <table className="mc-table is-plain">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">Current</th>
                <th scope="col">Torque</th>
                <th scope="col">Per amp</th>
                {copperDone ? <th scope="col">Km (N·m/√W)</th> : null}
                <th scope="col">Lever</th>
              </tr>
            </thead>
            <tbody>
              {measured.map((point) => {
                const data = reading(point);
                return (
                  <tr key={pointKey(point)} className={pointKey(point) === shownKey ? 'is-shown' : undefined}>
                    <th scope="row">{layoutName(point.layout)} · {point.drive === 'amps' ? `${FIXED_A} A` : point.drive === 'heat' ? `${HEAT_W} W` : 'all day'}</th>
                    <td>{cell(data ? fmtAmps(data.phase_current_rms_A) : null)}</td>
                    <td>{cell(data ? fmtTorque(data.avg_torque_Nm) : null)}</td>
                    <td>{cell(data ? fmtKt(data.Kt_Nm_per_A_rms) : null)}</td>
                    {copperDone ? <td>{cell(data && data.Km_Nm_per_sqrt_W !== null ? data.Km_Nm_per_sqrt_W.toFixed(3) : null)}</td> : null}
                    <td>{cell(data ? fmtMm(data.gap_radius_mm) : null)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mc-caption">
            Per amp follows the lever.{copperDone ? ' Km (20 °C) barely shifts between layouts.' : ''}
          </p>
        </div>
      </div>
    </LessonLabViewport>
  );

  const fourthKpi = panel === 'solve'
    ? {
      label: 'Rotor inertia',
      value: (spinDone || progress.spinPrediction !== null) && shownFacts ? fmtInertiaShort(shownFacts.rotor_inertia_kg_m2) : PENDING,
      sub: 'lower reverses faster',
      tone: 'rose' as const,
      pending: !(spinDone || progress.spinPrediction !== null) || !shownFacts,
    }
    : panel === 'heat'
      ? {
        label: 'Heat shed (fan)',
        value: shownData && shownData.heat_shed_W !== null ? fmtHeat(shownData.heat_shed_W) : PENDING,
        sub: shownData && shownData.heat_shed_W ? `hot Km ${hot(shownData)?.toFixed(3)}` : 'at 140 °C limit',
        tone: 'emerald' as const,
        pending: !shownData || shownData.heat_shed_W === null,
      }
      : {
        label: 'Km (20 °C)',
        value: copperDone && shownData && shownData.Km_Nm_per_sqrt_W !== null ? shownData.Km_Nm_per_sqrt_W.toFixed(3) : PENDING,
        sub: 'N·m / √W',
        tone: 'emerald' as const,
        pending: !copperDone || !shownData || shownData.Km_Nm_per_sqrt_W === null,
      };

  const heroKpis = [
    {
      label: `Torque (${shownPoint.drive === 'amps' ? `${FIXED_A} A` : shownPoint.drive === 'heat' ? `${HEAT_W} W` : 'all day'})`,
      value: shownData ? fmtTorque(shownData.avg_torque_Nm) : PENDING,
      sub: shownData ? `${shownData.Kt_Nm_per_A_rms.toFixed(3)} N·m/A` : layoutName(shownLayout),
      tone: 'amber' as const,
      pending: !shownData,
    },
    {
      label: 'Gap lever',
      value: shownFacts ? fmtMm(shownFacts.gap_radius_mm) : PENDING,
      sub: 'shaft → airgap',
      tone: 'cyan' as const,
      pending: !shownFacts,
    },
    {
      label: 'Copper room',
      value: shownFacts && shownFacts.total_slot_area_mm2 !== null ? fmtArea(shownFacts.total_slot_area_mm2) : PENDING,
      sub: shownFacts && shownFacts.phase_resistance_ohm !== null ? formatResistance(shownFacts.phase_resistance_ohm) : 'all slots',
      tone: 'cyan' as const,
      pending: !shownFacts || shownFacts.total_slot_area_mm2 === null,
    },
    fourthKpi,
  ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary="Lever arm, copper slot area, rotor inertia, and continuous heat shed (rms amps, 20 °C R)."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      <LeverCopperTradeoffSvg
        layout={shownLayout}
        gapRadiusMm={shownFacts?.gap_radius_mm ?? null}
        slotAreaMm2={shownFacts?.total_slot_area_mm2 ?? null}
        isRing={shownLayout.startsWith('ring')}
      />
      <section className="lesson-lab-card" aria-label="Layout on show">
        <h3>{layoutName(shownLayout)}</h3>
        <dl className="back-emf-readout">
          <Readout label="Phase resistance" value={shownFacts && shownFacts.phase_resistance_ohm !== null ? formatResistance(shownFacts.phase_resistance_ohm) : null} />
          <Readout label="Rotor inertia" value={spinDone || progress.spinPrediction !== null ? (shownFacts ? fmtInertia(shownFacts.rotor_inertia_kg_m2) : null) : null}
            formula="½ × m × (R_out² + R_in²)" />
          {shownData && shownData.heat_shed_W !== null ? (
            <>
              <Readout label="Heat shed at limit" value={fmtHeat(shownData.heat_shed_W)}
                formula={shownData.stator_sink_C !== null ? `${shownData.outer_rotor ? 'mount' : 'housing'} ${Math.round(shownData.stator_sink_C)} °C (fan)` : null} />
              <Readout label="Hot Km" value={shownData.heat_shed_W > 0 ? fmtKm(hotKm(shownData.avg_torque_Nm, shownData.heat_shed_W)) : null}
                formula={`${shownData.avg_torque_Nm.toFixed(2)} ÷ √${shownData.heat_shed_W.toFixed(1)} W`} />
            </>
          ) : null}
          <Readout label="Copper mass" value={shownFacts && shownFacts.copper_mass_kg !== null ? fmtMass(shownFacts.copper_mass_kg) : null}
            formula="slots + end turns" />
        </dl>
      </section>
      <Ch3Disclosure title="Layout tradeoff laws" badge="5 rules">
        <ol className="mc-derivation">
            <li><strong>Gap lever:</strong> Kt grows linearly with gap radius, so outrunners earn more torque per amp.</li>
          <li><strong>Pinched slots:</strong> inner stator slots narrow, raising R so Km ties at fixed envelope.</li>
          <li><strong>Rotor inertia:</strong> outer rims multiply J (&times;N² through a gearbox); light inner rotors reverse faster.</li>
          <li><strong>Heat path:</strong> inrunner copper sits on the outer case, holding more continuous torque in sealed joints.</li>
            <li><strong>Thin rings:</strong> hollow cable bores make both layouts converge on Km; choose by cooling, inertia, and mounting.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge="120 × 40 mm">
        <p className="lesson-lab-note">All four builds hold 120 mm OD, 40 mm stack, 1 mm gap, 4 mm magnets (74% arc), 4 mm stator yoke, 36 turns/coil, and 45% fill. Outrunner inner bore is 60 mm; both rings have an {RING_HOLE_MM} mm hollow bore.</p>
        <p className="lesson-lab-note">Rotor inertia models steel and magnets as rings (bearings, shaft, and end caps omitted). All-day fan cooling uses Lesson 15’s thermal model with an illustrative 3 °C/W hub path for the outrunner.</p>
        <p className="lesson-lab-note">Table Km uses 20 °C resistance (Lessons 12 and 16); all-day step uses hot Km at the 140 °C winding limit.</p>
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
              {shownView === 'motor' || shownView === '3d' || shownView === 'field' ? (
                <LessonDockGroup label="Layout">
                  <LessonSegmented
                    label="Layout on show"
                    value={shownLayout}
                    onChange={(value) => setShownLayout(value as LayoutName)}
                    options={layouts.map((layout) => ({ id: layout, label: layoutName(layout) }))}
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
                ? 'Lesson complete. Next, turn a motor by hand and find out why it feels notchy: cogging, in Lesson 18.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 17.`}
            >
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('ring')}>← Review experiment</LessonLink>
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
          title="Layout lab"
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
