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
import { JumpSpecBanner, SaturationGaugeCard, ThermalSoakBanner } from './chapterFourVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  MagnetCircuitLessonData, MotorConstantsGeometryData, MotorConstantsPlaybackData,
} from './lessonSolveTypes';
import {
  ALL_POINTS, BASE_IRON_MM, BURST, BURST_A, BURST_START_C, COPPER_LIMIT_C, CORRECT_BEND_PREDICTION,
  CORRECT_MOTOR_CHOICE, CORRECT_PUSH_PREDICTION, CORRECT_STEEL_PREDICTION, CORRECT_TIME_PREDICTION,
  CURRENTS_A, EXTREME, EXTREME_A, FILL_INS, JOB, RATED, RATED_A, STEEL_POINTS, TEMPERATURE_RISE_K,
  THICK_EXTREME, THICK_IRON_MM, THICK_JOB, THICK_RATED, THIN_JOB,
  bendComplete, burstSeconds, completedPeakTorqueLabProgress, createPeakTorqueLabProgress,
  expectedTorqueNm, hasSolved, heatBudgetJ, hotResistanceRisePct, jobComplete, peakTorqueLabReducer, pointHeatW,
  pointKey, pointKm, pushComplete, readStoredPeakTorqueProgress, shortfallPct, steelComplete,
  timeComplete,
} from './peakTorqueLab';
import type {
  BendPrediction, MotorChoice, PeakPoint, PushPrediction, SteelPrediction, TimePrediction,
} from './peakTorqueLab';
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

interface LearningLessonFifteenPeakTorqueProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type AfterHeat = 'steel' | 'job' | 'check';
type Panel = LearningLessonStage | AfterHeat;
type CanvasView = 'motor' | '3d' | 'field' | 'curve' | 'heat';
const AFTER_HEAT: readonly AfterHeat[] = ['steel', 'job', 'check'];
const isAfterHeat = (value: unknown): value is AfterHeat => AFTER_HEAT.includes(value as AfterHeat);

const LESSON_ID = 'peak-torque';
const DEFAULT_PLAYBACK_RPM = 20;

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Push', title: 'Ask for eight times the torque', summary: 'A robot that jumps needs a burst far above its everyday load. See if the torque comes.' },
  { id: 'mesh', label: 'Bend', title: 'Find where the line bends', summary: 'Double the current again and watch what each extra amp buys.' },
  { id: 'solve', label: 'Heat', title: 'Count the heat', summary: 'The torque falls behind the current. The heat runs ahead of it.' },
  { id: 'steel', label: 'Steel', title: 'Give the peak more steel', summary: `Lesson 13 chose ${BASE_IRON_MM} mm of back iron for the best Km. Ask the question again at ${EXTREME_A} A.` },
  { id: 'job', label: 'Jump', title: 'Pick a motor for a jump', summary: `A knee joint needs ${JOB.torqueNm} N·m for ${JOB.seconds} seconds from a controller capped at ${JOB.controllerA} A.` },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five lab exercises are complete.' },
];

const PUSH_OPTIONS: ReadonlyArray<{ id: PushPrediction; label: string }> = [
  { id: 'eight', label: 'Eight times: Kt is a constant' },
  { id: 'less', label: 'A little under eight times' },
  { id: 'flat', label: 'Barely more: no more flux can get through' },
];
const BEND_OPTIONS: ReadonlyArray<{ id: BendPrediction; label: string }> = [
  { id: 'sixteen', label: 'Sixteen times' },
  { id: 'same-loss', label: 'Short by the same share again' },
  { id: 'bigger-loss', label: 'Much further short' },
];
const TIME_OPTIONS: ReadonlyArray<{ id: TimePrediction; label: string }> = [
  { id: 'half', label: 'Half as long' },
  { id: 'quarter', label: 'A quarter as long' },
  { id: 'same', label: 'Just as long' },
];
const STEEL_OPTIONS: ReadonlyArray<{ id: SteelPrediction; label: string }> = [
  { id: 'more', label: 'More torque' },
  { id: 'same', label: 'About the same torque' },
  { id: 'less', label: 'Less torque' },
];
const MOTOR_OPTIONS: ReadonlyArray<{ id: MotorChoice; label: string; detail: string }> = [
  { id: 'thin', label: `The ${BASE_IRON_MM} mm motor`, detail: 'The best Km and the most copper' },
  { id: 'thick', label: `The ${THICK_IRON_MM} mm motor`, detail: 'The most steel, less than half the copper' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Everyday load', definition: `The ${RATED_A} A load this lesson starts from, the one Lesson 12 held. It is well inside what the motor can hold all day; Lesson 15 finds that limit, its continuous torque.` },
  { term: 'Peak torque', definition: 'The torque of a short burst, far above the everyday load. It is limited by how full the steel gets and by how long the copper can soak up the heat.' },
  { term: 'Saturation', definition: 'Steel is full above about 1.6 to 1.8 T. A large current pushes it further, so each extra amp adds less field and less torque.' },
  { term: 'Kt, the torque constant', definition: 'Torque for each amp of rms current, in N·m/A (Lesson 10). It is a constant only while the steel has room; it falls as the current rises.' },
  { term: 'Km, the motor constant', definition: 'Torque for the heat: torque ÷ √(copper heat), in N·m/√W (Lesson 12).' },
  { term: 'Heat budget', definition: `The heat the copper can soak up before it is too hot, in joules. Copper takes about 385 J to warm one kilogram by one degree. This lesson allows ${TEMPERATURE_RISE_K} °C: from about ${BURST_START_C} °C, where the copper sits holding the everyday load, to the ${COPPER_LIMIT_C} °C limit Lesson 15 explains.` },
  { term: 'Burst time', definition: 'Heat budget ÷ copper heat: how many seconds a burst can last if none of its heat escapes.' },
  { term: 'Controller current limit', definition: 'The most current a motor controller can supply, in amps. A motor cannot make more torque than that current buys.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'kt-sags',
    prompt: 'A motor has Kt = 0.10 N·m/A at low current. Its controller sends 50 A and expects 5 N·m. What does the motor most likely make?',
    options: ['Exactly 5 N·m.', 'Somewhat less than 5 N·m.', 'More than 5 N·m.'],
    correctIndex: 1,
    explanation: 'Kt holds only while the steel has room. At a large current the steel fills and each extra amp buys less torque, so the motor falls short of Kt × current.',
  },
  {
    id: 'burst-time',
    prompt: 'A burst at 30 A can last 40 seconds before the winding is too hot. About how long can a burst at 60 A last?',
    options: ['About 20 seconds.', 'About 10 seconds.', 'About 40 seconds.'],
    correctIndex: 1,
    explanation: 'Heat is current × current × resistance. Twice the current makes four times the heat, so the same heat budget lasts a quarter as long.',
  },
  {
    id: 'steel-or-copper',
    prompt: 'Two motors are the same size. Motor A has more copper; motor B has more steel. Which statement is right?',
    options: [
      'A is better at everything: copper is what makes torque.',
      'B is better at everything: steel is what carries the field.',
      'A holds a load with less heat; B reaches a higher peak from the same current.',
    ],
    correctIndex: 2,
    explanation: 'Copper sets the heat for a torque and how long a burst lasts. Steel sets how high the torque goes before it stops following the current. The job decides which matters more.',
  },
];

const fmtHeat = (watts: number) => `${watts >= 100 ? Math.round(watts).toLocaleString() : watts.toFixed(watts < 10 ? 2 : 1)} W`;
const fmtSeconds = (seconds: number) => (
  seconds >= 3600 ? `${(seconds / 3600).toFixed(1)} h`
    : seconds >= 300 ? `${(seconds / 60).toFixed(1)} min`
      : `${seconds >= 10 ? Math.round(seconds) : seconds.toFixed(1)} s`
);
const fmtTesla = (value: number) => `${value.toFixed(2)} T`;
const fmtMass = (kg: number) => `${kg.toFixed(2)} kg`;
const fmtTimes = (ratio: number) => `${ratio.toFixed(1)}×`;
const fmtKm = (km: number) => `${km.toFixed(3)} N·m/√W`;
const pointName = (point: PeakPoint) => `${point.iron} mm · ${point.amps} A`;

interface CurveSeries {
  label: string;
  alt?: boolean;
  /** Kt at the everyday load, for this motor's own straight line; null when that point is not solved. */
  kt: number | null;
  points: ReadonlyArray<{ amps: number; torque: number }>;
}

/** Torque against current: the measured points, and the straight line each motor's Kt would draw. */
function TorqueCurve({ series }: { series: readonly CurveSeries[] }) {
  const W = 520;
  const H = 290;
  const left = 58;
  const right = W - 24;
  const top = 22;
  const bottom = H - 36;
  const xMax = EXTREME_A * 1.06;
  const measured = series.flatMap((item) => item.points);
  const lastOf = (item: CurveSeries) => Math.max(...item.points.map((point) => point.amps));
  const ideals = series.filter((item) => item.kt !== null && item.points.length > 0 && lastOf(item) > RATED_A)
    .map((item) => ({ item, kt: item.kt as number, lastAmps: lastOf(item) }));
  const yMax = Math.max(
    ...ideals.map((ideal) => expectedTorqueNm(ideal.kt, ideal.lastAmps)),
    ...measured.map((point) => point.torque),
  ) * 1.12;
  const x = (amps: number) => left + (amps / xMax) * (right - left);
  const y = (torque: number) => bottom - (torque / yMax) * (bottom - top);
  return (
    <svg className="bemf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Torque against current">
      <line x1={left} y1={bottom} x2={right} y2={bottom} className="bemf-chart-grid" />
      <line x1={left} y1={top} x2={left} y2={bottom} className="bemf-chart-grid" />
      {[20, 40, 60, 80].map((amps) => (
        <g key={amps}>
          <line x1={x(amps)} y1={top} x2={x(amps)} y2={bottom} className="bemf-chart-grid is-muted" />
          <text x={x(amps)} y={H - 12} textAnchor="middle" className="bemf-chart-axis">{amps} A</text>
        </g>
      ))}
      {ideals.map(({ item, kt, lastAmps }) => (
        <line key={`ideal-${item.label}`} x1={x(0)} y1={y(0)} x2={x(lastAmps)} y2={y(expectedTorqueNm(kt, lastAmps))}
          className="mc-chart-ideal" />
      ))}
      {series.map((item, seriesIndex) => {
        const sorted = [...item.points].sort((a, b) => a.amps - b.amps);
        if (sorted.length === 0) return null;
        const path = sorted
          .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(point.amps).toFixed(1)} ${y(point.torque).toFixed(1)}`).join(' ');
        const last = sorted[sorted.length - 1];
        const ideal = ideals.find((entry) => entry.item === item);
        return (
          <g key={item.label}>
            <path d={path} fill="none" className={`mc-chart-slope${item.alt ? ' is-alt' : ''}`} />
            {sorted.map((point) => (
              <circle key={point.amps} cx={x(point.amps)} cy={y(point.torque)} r="5" className={`mc-chart-point${item.alt ? ' is-alt' : ''}`} />
            ))}
            <circle cx={left + 18} cy={top + 14 + seriesIndex * 20} r="5" className={`mc-chart-point${item.alt ? ' is-alt' : ''}`} />
            <text x={left + 30} y={top + 18 + seriesIndex * 20} className="bemf-chart-label is-live">
              {item.label}: {fmtTorque(last.torque)} at {last.amps} A
              {ideal ? ` · if Kt held ${fmtTorque(expectedTorqueNm(ideal.kt, ideal.lastAmps))}` : ''}
            </text>
          </g>
        );
      })}
      {ideals.length > 0 ? (
        <g>
          <line x1={left + 10} y1={top + 14 + series.length * 20} x2={left + 26} y2={top + 14 + series.length * 20} className="mc-chart-ideal" />
          <text x={left + 30} y={top + 18 + series.length * 20} className="bemf-chart-label">
            if Kt held: each motor’s Kt at {RATED_A} A × current
          </text>
        </g>
      ) : null}
      <text x={left} y={H - 12} className="bemf-chart-axis">0</text>
      <text x={left - 8} y={top + 10} textAnchor="end" className="bemf-chart-axis">{yMax.toFixed(yMax < 3 ? 1 : 0)} N·m</text>
    </svg>
  );
}

export const LearningLessonFifteenPeakTorque: React.FC<LearningLessonFifteenPeakTorqueProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(peakTorqueLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedPeakTorqueLabProgress()
      : readStoredPeakTorqueProgress(readLessonSession(LESSON_ID).labProgress) ?? createPeakTorqueLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const storedAfterHeatRef = React.useRef(readLessonSession(LESSON_ID).afterHeat);

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterHeat, setAfterHeat] = React.useState<AfterHeat | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterHeat', afterHeat); }, [afterHeat]);
  const [designs, setDesigns] = React.useState<Record<number, MotorConstantsGeometryData>>({});
  const [solves, setSolves] = React.useState<Record<string, MagnetCircuitLessonData>>({});
  const [playbacks, setPlaybacks] = React.useState<Record<string, MotorConstantsPlaybackData | 'failed'>>({});
  const [queue, setQueue] = React.useState<PeakPoint[]>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<PeakPoint>(RATED);
  const [heatAmps, setHeatAmps] = React.useState<number>(BURST_A);
  const [canvasView, setCanvasView] = React.useState<CanvasView>(() => (hasSolved(progress, RATED) ? 'field' : 'motor'));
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

  const pushDone = pushComplete(progress);
  const bendDone = bendComplete(progress);
  const heatDone = timeComplete(progress);
  const steelDone = steelComplete(progress);
  const labDone = jobComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !pushDone ? 'design'
    : !bendDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterHeat === null || !heatDone ? lessonStage
    : afterHeat === 'check' && labDone ? 'check'
      : afterHeat !== 'steel' && steelDone ? 'job' : 'steel';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  const reading = (point: PeakPoint): MagnetCircuitLessonData | null => (
    hasSolved(progress, point) ? solves[pointKey(point)] ?? null : null
  );
  const rated = reading(RATED);
  const burst = reading(BURST);
  const extreme = reading(EXTREME);
  const thickExtreme = reading(THICK_EXTREME);
  const thickRated = reading(THICK_RATED);
  const thinJob = reading(THIN_JOB);
  const thickJob = reading(THICK_JOB);
  const ratedKt = rated ? rated.Kt_Nm_per_A_rms : null;
  const thickKt = thickRated ? thickRated.Kt_Nm_per_A_rms : null;
  const heatOf = (point: PeakPoint) => {
    const data = reading(point);
    return data && data.phase_resistance_ohm !== null ? pointHeatW(point.amps, data.phase_resistance_ohm) : null;
  };
  const secondsOf = (point: PeakPoint) => {
    const data = reading(point);
    const heat = heatOf(point);
    return data && data.copper_mass_kg !== null && heat !== null ? burstSeconds(data.copper_mass_kg, heat) : null;
  };
  const kmOf = (point: PeakPoint) => {
    const data = reading(point);
    return data && data.phase_resistance_ohm !== null
      ? pointKm(data.avg_torque_Nm, point.amps, data.phase_resistance_ohm) : null;
  };
  const timesRated = (point: PeakPoint) => {
    const data = reading(point);
    return rated && data ? data.avg_torque_Nm / rated.avg_torque_Nm : null;
  };

  // Fetch geometry for the active back-iron thickness (12 mm or 18 mm) for 3D view.
  const shownIron = shown.iron;
  const activeDesign = designs[shownIron] ?? null;
  React.useEffect(() => {
    if (activeDesign) return undefined;
    let cancelled = false;
    solveClient.fetchMagnetCircuitGeometry({ gap: 1, magnet: 4, grade: 'N42', iron: shownIron }).then((data) => {
      if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [shownIron]: data }));
    }).catch(() => { /* 3D tab stays disabled if geometry unavailable; solves still work. */ });
    return () => { cancelled = true; };
  }, [activeDesign, shownIron, solveClient]);

  // One solve at a time: what a button asked for, then what a reopened lesson has earned but lost.
  const pendingKey = [...queue.map(pointKey), ...progress.solved].find((key) => !solves[key]) ?? null;
  const pendingPoint = pendingKey === null ? null
    : [...queue, ...ALL_POINTS].find((point) => pointKey(point) === pendingKey) ?? null;
  React.useEffect(() => {
    if (!pendingPoint || solving !== null || solveError !== null || inFlightRef.current) return;
    const key = pointKey(pendingPoint);
    inFlightRef.current = true;
    setSolving(key);
    solveClient.fetchMagnetCircuitSolve({
      gap: 1, magnet: 4, grade: 'N42', iron: pendingPoint.iron, amps: pendingPoint.amps,
    }).then((data) => {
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
  const asked = (points: readonly PeakPoint[]) => points.every((point) => (
    queue.some((item) => pointKey(item) === pointKey(point))
  ));
  const ask = (points: readonly PeakPoint[], view: CanvasView = 'field') => {
    setSolveError(null);
    setQueue((current) => [...current, ...points]);
    setShown(points[0]);
    setCanvasView(view);
  };
  const waiting = queue.some((point) => !hasSolved(progress, point));

  const shownKey = pointKey(shown);
  const shownData = reading(shown);
  const playbackEntry = playbacks[shownKey];
  const playback = playbackEntry && playbackEntry !== 'failed' ? playbackEntry : null;
  const fieldShown = canvasView === 'field' && !checkOpen;
  React.useEffect(() => {
    if (!fieldShown || !shownData || playbackEntry !== undefined) return undefined;
    let cancelled = false;
    solveClient.fetchMagnetCircuitPlayback({
      gap: 1, magnet: 4, grade: 'N42', iron: shown.iron, amps: shown.amps,
    }).then((data) => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: data }));
    }).catch(() => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [shownKey]: 'failed' }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldShown, playbackEntry, shownData, shownKey, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'steel' || nextPanel === 'job' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterHeat(after);
    setShown(RATED);
    setCanvasView(
      nextPanel === 'design' ? (hasSolved(progress, RATED) ? 'field' : 'motor')
        : nextPanel === 'solve' ? 'heat'
          : 'curve',
    );
  }, [onStageChange, progress]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    const storedAfterHeat = storedAfterHeatRef.current;
    if (storedStage === 'solve' && isAfterHeat(storedAfterHeat)) openPanel(storedAfterHeat);
    else if (storedStage === 'mesh' || storedStage === 'solve') openPanel(storedStage);
  });
  React.useEffect(() => {
    if (checkOpen) checkRef.current?.focus({ preventScroll: true });
  }, [checkOpen]);
  React.useEffect(() => {
    if (labDone && knowledgePassed) setLessonComplete(LESSON_ID, true);
  }, [labDone, knowledgePassed, setLessonComplete]);

  const selectHeatAmps = (amps: number) => {
    setHeatAmps(amps);
    if (amps === EXTREME_A) dispatch({ type: 'time-seen' });
  };
  const resetLab = () => {
    dispatch({ type: 'reset' });
    setKnowledgePassed(false);
    setQueue([]);
    setSolveError(null);
    setHeatAmps(BURST_A);
    setPlaying(true);
    openPanel('design');
    setCanvasView('motor');
  };

  const panelComplete: Record<Panel, boolean> = {
    design: pushDone, mesh: bendDone, solve: heatDone, steel: steelDone, job: labDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [pushDone, bendDone, heatDone, steelDone, labDone, labDone && knowledgePassed];
    const available = [true, pushDone, bendDone, heatDone, steelDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [pushDone, bendDone, heatDone, steelDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 4 · Lesson 14',
    lessonNumber: 14, lessonCount: 22, title: 'Peak Torque: Where the Line Bends',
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
  const torqueText = (point: PeakPoint) => {
    const data = reading(point);
    return data ? fmtTorque(data.avg_torque_Nm) : '…';
  };
  const timesText = (point: PeakPoint) => {
    const ratio = timesRated(point);
    return ratio === null ? '…' : fmtTimes(ratio);
  };
  const heatText = (point: PeakPoint) => {
    const heat = heatOf(point);
    return heat === null ? '…' : fmtHeat(heat);
  };
  const secondsText = (point: PeakPoint) => {
    const seconds = secondsOf(point);
    return seconds === null ? '…' : fmtSeconds(seconds);
  };
  const shortText = (point: PeakPoint) => {
    const data = reading(point);
    return ratedKt !== null && data ? `${Math.round(shortfallPct(ratedKt, point.amps, data.avg_torque_Nm))}%` : '…';
  };
  const expectedText = (amps: number) => (ratedKt === null ? '…' : fmtTorque(expectedTorqueNm(ratedKt, amps)));
  const teslaText = (value: number | null | undefined) => (value === null || value === undefined ? '…' : fmtTesla(value));
  const kmText = (point: PeakPoint) => {
    const km = kmOf(point);
    return km === null ? '…' : fmtKm(km);
  };
  const massText = (data: MagnetCircuitLessonData | null) => (data && data.copper_mass_kg !== null ? fmtMass(data.copper_mass_kg) : '…');
  const budgetKjValue = (data: MagnetCircuitLessonData | null) => (
    data && data.copper_mass_kg !== null ? heatBudgetJ(data.copper_mass_kg) / 1000 : null
  );
  const budgetText = (data: MagnetCircuitLessonData | null) => {
    const kj = budgetKjValue(data);
    return kj === null ? '…' : `${Math.round(kj)} kJ`;
  };
  const doublingGain = burst && extreme ? (extreme.avg_torque_Nm / burst.avg_torque_Nm).toFixed(2) : '…';
  const steelGainPct = extreme && thickExtreme
    ? `${Math.round((thickExtreme.avg_torque_Nm / extreme.avg_torque_Nm - 1) * 100)}%` : '…';
  const thickKtGainPct = rated && thickRated
    ? `${Math.round((thickRated.Kt_Nm_per_A_rms / rated.Kt_Nm_per_A_rms - 1) * 100)}%` : '…';
  const thickShort = thickKt !== null && thickExtreme ? shortfallPct(thickKt, EXTREME_A, thickExtreme.avg_torque_Nm) : null;
  const thinShort = ratedKt !== null && extreme ? shortfallPct(ratedKt, EXTREME_A, extreme.avg_torque_Nm) : null;
  const thickShortText = thickShort === null ? '…' : `${Math.round(thickShort)}%`;
  const steelRoomText = thickShort === null || thinShort === null ? ''
    : thickShort < thinShort ? 'Its steel still has room.' : 'Its steel bends as much: the gain came from its higher Kt.';

  const feedback: string = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? !hasSolved(progress, RATED) ? 'Hold a load at 5 A to set the starting point.'
          : progress.pushPrediction === null ? `Predict the torque at ${BURST_A} A before you push.`
            : !pushDone ? `Now push ${BURST_A} A.`
              : `8× current gave ${timesText(BURST)} the torque. ${verdict(progress.pushPrediction === CORRECT_PUSH_PREDICTION)}`
        : panel === 'mesh'
          ? progress.bendPrediction === null ? `Predict the torque at ${EXTREME_A} A.`
            : !hasSolved(progress, EXTREME) ? `Now push ${EXTREME_A} A.`
              : !bendDone ? 'Fill in the curve with two more points.'
                : `16× current gave ${timesText(EXTREME)} the torque. ${verdict(progress.bendPrediction === CORRECT_BEND_PREDICTION)}`
          : panel === 'solve'
            ? progress.timePrediction === null ? `Predict how long a burst at ${EXTREME_A} A can last.`
              : !heatDone ? `Pick ${EXTREME_A} A to read its burst time.`
                : `Twice the current: four times the heat, a quarter of the time. ${verdict(progress.timePrediction === CORRECT_TIME_PREDICTION)}`
            : panel === 'steel'
              ? progress.steelPrediction === null ? `Predict the torque of the ${THICK_IRON_MM} mm motor at ${EXTREME_A} A.`
                : !steelDone ? `Now push the ${THICK_IRON_MM} mm motor to ${EXTREME_A} A.`
                  : `More steel raised the peak by ${steelGainPct}, and cut the burst time. ${verdict(progress.steelPrediction === CORRECT_STEEL_PREDICTION)}`
              : progress.motorChoice === null ? 'Choose a motor for the jump.'
                : !labDone ? `Now test both motors at ${JOB.controllerA} A.`
                  : `The ${THICK_IRON_MM} mm motor makes the jump; the ${BASE_IRON_MM} mm one runs out of amps. ${progress.motorChoice === CORRECT_MOTOR_CHOICE ? 'You chose it.' : 'That is not the one you chose.'}`;
  const predictionWrong = panel === 'design' ? progress.pushPrediction !== CORRECT_PUSH_PREDICTION
    : panel === 'mesh' ? progress.bendPrediction !== CORRECT_BEND_PREDICTION
      : panel === 'solve' ? progress.timePrediction !== CORRECT_TIME_PREDICTION
        : panel === 'steel' ? progress.steelPrediction !== CORRECT_STEEL_PREDICTION
          : panel === 'job' ? progress.motorChoice !== CORRECT_MOTOR_CHOICE : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const solveButton = (label: string, points: readonly PeakPoint[], view: CanvasView = 'field') => (
    <button type="button" className="learning-primary-button" disabled={(asked(points) && !solveError) || busy}
      onClick={() => ask(points, view)}>
      {asked(points) && !solveError ? 'Solving…' : label}
    </button>
  );

  const peakRecapBridge = (
    <Ch3RecapBridge
      kicker="Recap · Lessons 12–13 → Peak torque"
      items={[
        {
          badge: 'L12',
          title: 'Km & holding heat',
          tone: 'cyan',
          body: (
            <>
              Holding a static load at <code>{RATED_A} A</code> costs ~3 W; heat climbs as <code>I² × R</code>.
            </>
          ),
        },
        {
          badge: 'L13',
          title: 'Steel vs. copper',
          tone: 'amber',
          body: (
            <>
              <code>{BASE_IRON_MM} mm</code> back iron maximized <code>Km</code> at everyday {RATED_A} A, leaving the yoke nearly full.
            </>
          ),
        },
        {
          badge: 'Now',
          title: 'Peak burst torque',
          tone: 'emerald',
          highlight: true,
          body: (
            <>
              A jumping robot asks for <strong>8×–16× current</strong>. See where steel saturates and how fast copper fills its thermal bucket.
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
      id: 'rated',
      label: `Baseline at ${RATED_A} A`,
      status: hasSolved(progress, RATED) ? 'done' : 'active',
      summary: hasSolved(progress, RATED) ? `${RATED_A} A → ${torqueText(RATED)}` : undefined,
      content: !hasSolved(progress, RATED) ? (
        <>
          <p className="lesson-lab-note">Start from the motor’s everyday <strong>{RATED_A} A</strong> load (Lesson 15 finds its all-day continuous rating).</p>
          {solveButton(`Hold a load at ${RATED_A} A`, [RATED])}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`Everyday ${RATED_A} A → ${torqueText(RATED)}`} tag="Baseline">
          <p className="ch3-verdict-body">Lesson 10’s <code>τ = Kt × I</code> line stopped at 10 A. Lesson 13 showed this yoke is already near full; the teeth still have room.</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict',
      label: `Predict 8× burst (${BURST_A} A)`,
      status: progress.pushPrediction !== null ? 'done' : hasSolved(progress, RATED) ? 'active' : 'locked',
      summary: optionLabel(PUSH_OPTIONS, progress.pushPrediction),
      content: (
        <>
          <LessonQuestion>Now push {BURST_A} A (8× everyday current). The torque will be…</LessonQuestion>
          <LessonChoices
            label="Burst prediction"
            options={PUSH_OPTIONS}
            value={progress.pushPrediction}
            correctId={pushDone ? CORRECT_PUSH_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-push', prediction })}
          />
        </>
      ),
    },
    {
      id: 'burst',
      label: `Push ${BURST_A} A & measure`,
      status: pushDone ? 'done' : progress.pushPrediction !== null ? 'active' : 'locked',
      summary: pushDone ? `${torqueText(BURST)} (${shortText(BURST)} sag)` : undefined,
      content: !pushDone ? (
        <>
          <p className="lesson-lab-note">Push <strong>{BURST_A} A</strong> through the windings and compare solved torque against <code>Kt × I</code>.</p>
          {solveButton(`Push ${BURST_A} A`, [BURST])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved {BURST_A} A burst: <strong>{torqueText(BURST)}</strong> vs. linear {expectedText(BURST_A)}.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: pushDone ? 'done' : 'locked',
      summary: pushDone ? `8× A → ${timesText(BURST)} torque` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.pushPrediction === CORRECT_PUSH_PREDICTION ? 'good' : 'bad'}
            title={`8× current → ${timesText(BURST)} torque (${torqueText(BURST)} vs. ${expectedText(BURST_A)})`}
            tag={`${shortText(BURST)} sag`}
          >
            <ul className="ch3-verdict-list">
              <li>Effective <code>Kt</code> slipped from {rated ? fmtKt(rated.Kt_Nm_per_A_rms) : '…'} to <strong>{burst ? fmtKt(burst.Kt_Nm_per_A_rms) : '…'}</strong>.</li>
              <li>Strong stator current adds to the magnets on one side of each pole and saturates the steel there.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Saturation rule"
            equation="Kt holds only while steel has room"
            note="Most of the torque still arrives; now double current again to find the bend."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict ${EXTREME_A} A (16× current)`,
      status: progress.bendPrediction !== null ? 'done' : 'active',
      summary: optionLabel(BEND_OPTIONS, progress.bendPrediction),
      content: (
        <>
          <p className="lesson-lab-note">At 8× current ({BURST_A} A), torque came up <strong>{shortText(BURST)} short</strong> of the straight <code>Kt × I</code> line.</p>
          <LessonQuestion>Double current again to {EXTREME_A} A (16× start). Against {torqueText(RATED)}, torque will be…</LessonQuestion>
          <LessonChoices
            label="Bend prediction"
            options={BEND_OPTIONS}
            value={progress.bendPrediction}
            correctId={hasSolved(progress, EXTREME) ? CORRECT_BEND_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-bend', prediction })}
          />
        </>
      ),
    },
    {
      id: 'extreme',
      label: `Push ${EXTREME_A} A`,
      status: hasSolved(progress, EXTREME) ? 'done' : progress.bendPrediction !== null ? 'active' : 'locked',
      summary: hasSolved(progress, EXTREME) ? `${torqueText(EXTREME)} (${shortText(EXTREME)} short)` : undefined,
      content: !hasSolved(progress, EXTREME) ? (
        <>
          <p className="lesson-lab-note">Push <strong>{EXTREME_A} A</strong> and plot it against the straight <code>Kt × I</code> line.</p>
          {solveButton(`Push ${EXTREME_A} A`, [EXTREME], 'curve')}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`${EXTREME_A} A → ${torqueText(EXTREME)} (${timesText(EXTREME)}, not 16×)`} tag={`${shortText(EXTREME)} short`}>
          <p className="ch3-verdict-body">Solve 20 A and 60 A next to reveal the full saturation knee curve.</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'fill',
      label: 'Fill in 20 A & 60 A knee curve',
      status: bendDone ? 'done' : hasSolved(progress, EXTREME) ? 'active' : 'locked',
      summary: bendDone ? 'Full curve solved' : undefined,
      content: !bendDone ? (
        <>
          <p className="lesson-lab-note">Solve 20 A and 60 A to reveal the full saturation knee curve.</p>
          {solveButton('Fill in the curve', FILL_INS, 'curve')}
        </>
      ) : (
        <p className="lesson-lab-note">All five current points solved on the Torque vs. current curve.</p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: bendDone ? 'done' : 'locked',
      summary: bendDone ? `16× A → ${timesText(EXTREME)} torque` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.bendPrediction === CORRECT_BEND_PREDICTION ? 'good' : 'bad'}
          title={`16× current → ${timesText(EXTREME)} torque (${shortText(EXTREME)} below line)`}
          tag="Gradual bend"
        >
          <ul className="ch3-verdict-list">
            <li>Doubling {BURST_A} A → {EXTREME_A} A added only <strong>{doublingGain}× torque</strong> as teeth climbed {teslaText(rated?.tooth_field_T)} → <strong>{teslaText(extreme?.tooth_field_T)}</strong> (magenta &gt;2 T in Field).</li>
            <li>A naive controller assuming constant <code>Kt</code> expects {expectedText(EXTREME_A)}, but the shaft delivers <strong>{torqueText(EXTREME)}</strong>.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict ${EXTREME_A} A burst duration`,
      status: progress.timePrediction !== null ? 'done' : 'active',
      summary: optionLabel(TIME_OPTIONS, progress.timePrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li>Copper bucket ({BURST_START_C}→{COPPER_LIMIT_C} °C): <strong>{budgetText(rated)}</strong> ({massText(rated)}).</li>
            <li>At {BURST_A} A, copper makes <strong>{heatText(BURST)}</strong> and lasts <strong>{secondsText(BURST)}</strong>.</li>
          </ul>
          <LessonQuestion>At {EXTREME_A} A (2× current), the same heat budget lasts…</LessonQuestion>
          <LessonChoices
            label="Burst time prediction"
            options={TIME_OPTIONS}
            value={progress.timePrediction}
            correctId={heatDone ? CORRECT_TIME_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-time', prediction })}
          />
        </>
      ),
    },
    {
      id: 'controls',
      label: 'Inspect burst currents',
      status: heatDone ? 'done' : progress.timePrediction !== null ? 'active' : 'locked',
      summary: `Inspecting ${heatAmps} A`,
      content: (
        <div className="back-emf-controls">
          {!heatDone ? (
            <p className="lesson-lab-note">Click each current below and pick <strong>{EXTREME_A} A</strong> to see how fast the {budgetText(rated)} budget runs out.</p>
          ) : null}
          <div className="back-emf-field">
            <span>Inspect burst current</span>
            <LessonSegmented
              stretch
              label="Burst current in amps"
              value={String(heatAmps)}
              onChange={(value) => selectHeatAmps(Number(value))}
              options={CURRENTS_A.map((amps) => ({ id: String(amps), label: `${amps} A` }))}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: heatDone ? 'done' : 'locked',
      summary: heatDone ? `${secondsText(BURST)} → ${secondsText(EXTREME)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.timePrediction === CORRECT_TIME_PREDICTION ? 'good' : 'bad'}
            title={`2× current → 4× heat → ¼ burst time (${secondsText(BURST)} → ${secondsText(EXTREME)})`}
            tag="Rented torque"
          >
            <ul className="ch3-verdict-list">
              <li>Heat quadrupled ({heatText(BURST)} → <strong>{heatText(EXTREME)}</strong>) for only {doublingGain}× more torque.</li>
              <li>Effective <code>Km</code> sagged from {kmText(RATED)} down to <strong>{kmText(EXTREME)}</strong> as steel saturated.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Adiabatic burst budget"
            equation="t_burst = (m_cu · c · ΔT) ÷ (3·I²·R)"
            note="Peak torque is rented, not owned: doubling I slashes burst time to ¼."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const steelSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict ${THICK_IRON_MM} mm iron at ${EXTREME_A} A`,
      status: progress.steelPrediction !== null ? 'done' : 'active',
      summary: optionLabel(STEEL_OPTIONS, progress.steelPrediction),
      content: (
        <>
          <p className="lesson-lab-note">In Lesson 13, <strong>{THICK_IRON_MM} mm</strong> back iron had worse <code>Km</code> (less copper) than <strong>{BASE_IRON_MM} mm</strong> for holding a load. A short burst asks a different question.</p>
          <LessonQuestion>Push both motors to {EXTREME_A} A. Against {BASE_IRON_MM} mm’s {torqueText(EXTREME)}, the {THICK_IRON_MM} mm motor makes…</LessonQuestion>
          <LessonChoices
            label="Back iron prediction"
            options={STEEL_OPTIONS}
            value={progress.steelPrediction}
            correctId={steelDone ? CORRECT_STEEL_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-steel', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Push ${THICK_IRON_MM} mm motor to ${EXTREME_A} A`,
      status: steelDone ? 'done' : progress.steelPrediction !== null ? 'active' : 'locked',
      summary: steelDone ? `${torqueText(THICK_EXTREME)} (${secondsText(THICK_EXTREME)})` : undefined,
      content: !steelDone ? (
        <>
          <p className="lesson-lab-note">Push the <strong>{THICK_IRON_MM} mm</strong> motor to <strong>{EXTREME_A} A</strong> (plus {RATED_A} A for its own straight <code>Kt</code> line).</p>
          {solveButton(`Push the ${THICK_IRON_MM} mm motor to ${EXTREME_A} A`, STEEL_POINTS, 'curve')}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved {THICK_IRON_MM} mm at {EXTREME_A} A: <strong>{torqueText(THICK_EXTREME)}</strong> for <strong>{secondsText(THICK_EXTREME)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: steelDone ? 'done' : 'locked',
      summary: steelDone ? `+${steelGainPct} peak, shorter burst` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.steelPrediction === CORRECT_STEEL_PREDICTION ? 'good' : 'bad'}
            title={`+${steelGainPct} higher peak (${torqueText(THICK_EXTREME)}), but shorter burst (${secondsText(THICK_EXTREME)})`}
            tag="Steel vs. time"
          >
            <ul className="ch3-verdict-list">
              <li>Already +{thickKtGainPct} Kt at {RATED_A} A; at {EXTREME_A} A it bends {thickShortText} vs. {shortText(EXTREME)}. {steelRoomText}</li>
              <li>Less copper ({massText(thickExtreme)} vs. {massText(extreme)}) raises heat ({heatText(THICK_EXTREME)} vs. {heatText(EXTREME)}), shrinking burst time.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Peak design rule"
            equation="Steel → Peak height  ·  Copper → Burst duration"
            note="Compare both motors in 3D or Torque vs. current."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const jobSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Pick motor for ${JOB.torqueNm} N·m jump`,
      status: progress.motorChoice !== null ? 'done' : 'active',
      summary: optionLabel(MOTOR_OPTIONS, progress.motorChoice),
      content: (
        <>
          <Ch3Verdict tone="info" title={`Knee jump spec: ${JOB.torqueNm} N·m for ${JOB.seconds} s`} tag={`${JOB.controllerA} A max`}>
            <p className="ch3-verdict-body">Same 120 mm OD and same magnets; controller tops out at <strong>{JOB.controllerA} A</strong>.</p>
          </Ch3Verdict>
          <LessonQuestion>Which motor makes the jump?</LessonQuestion>
          <LessonChoices
            label="Motor choice"
            options={MOTOR_OPTIONS}
            value={progress.motorChoice}
            correctId={labDone ? CORRECT_MOTOR_CHOICE : undefined}
            onChange={(choice) => dispatch({ type: 'choose-motor', choice })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Test both at ${JOB.controllerA} A`,
      status: labDone ? 'done' : progress.motorChoice !== null ? 'active' : 'locked',
      summary: labDone ? `${torqueText(THICK_JOB)} vs ${torqueText(THIN_JOB)}` : undefined,
      content: !labDone ? (
        <>
          <p className="lesson-lab-note">Test both builds at the controller’s <strong>{JOB.controllerA} A</strong> ceiling.</p>
          {solveButton(`Test both at ${JOB.controllerA} A`, [THICK_JOB], 'curve')}
        </>
      ) : (
        <p className="lesson-lab-note">
          At {JOB.controllerA} A: {THICK_IRON_MM} mm delivers <strong>{torqueText(THICK_JOB)}</strong> vs {BASE_IRON_MM} mm at <strong>{torqueText(THIN_JOB)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: labDone ? 'done' : 'locked',
      summary: labDone ? `${THICK_IRON_MM} mm makes the jump` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.motorChoice === CORRECT_MOTOR_CHOICE ? 'good' : 'bad'}
          title={`${THICK_IRON_MM} mm jumps (${torqueText(THICK_JOB)} · ${secondsText(THICK_JOB)}); ${BASE_IRON_MM} mm stalls short`}
          tag={progress.motorChoice === CORRECT_MOTOR_CHOICE ? 'Best fit' : 'Check spec'}
        >
          <ul className="ch3-verdict-list">
            <li>{BASE_IRON_MM} mm tops out at <strong>{torqueText(THIN_JOB)}</strong> at {JOB.controllerA} A, short of {JOB.torqueNm} N·m.</li>
            <li>All-day holding favors copper (Lessons 12–13); a {JOB.seconds}-second jump favors steel.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <>
      <Ch3Disclosure title="Recap: L12–13 → Peak torque" badge="L12–14">
        {peakRecapBridge}
      </Ch3Disclosure>
      <LessonAccordion
        label="Push for a burst steps"
        resetKey={panel}
        recommendedId={
          !hasSolved(progress, RATED) ? 'rated'
            : progress.pushPrediction === null ? 'predict'
              : !pushDone ? 'burst'
                : 'result'
        }
        items={designSections}
      />
    </>
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="Where the line bends steps"
      resetKey={panel}
      recommendedId={
        progress.bendPrediction === null ? 'predict'
          : !hasSolved(progress, EXTREME) ? 'extreme'
            : !bendDone ? 'fill'
              : 'result'
      }
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Heat and time steps"
      resetKey={panel}
      recommendedId={progress.timePrediction === null ? 'predict' : !heatDone ? 'controls' : 'result'}
      items={solveSections}
    />
  ) : panel === 'steel' ? (
    <LessonAccordion
      label="More steel steps"
      resetKey={panel}
      recommendedId={progress.steelPrediction === null ? 'predict' : !steelDone ? 'run' : 'result'}
      items={steelSections}
    />
  ) : (
    <LessonAccordion
      label="Pick a motor for a jump steps"
      resetKey={panel}
      recommendedId={progress.motorChoice === null ? 'predict' : !labDone ? 'run' : 'result'}
      items={jobSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'job' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const fieldPoints = ALL_POINTS.filter((point) => hasSolved(progress, point))
    .sort((a, b) => a.iron - b.iron || a.amps - b.amps);
  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = [
    { id: 'motor', label: 'Motor' },
    { id: '3d', label: '3D motor', disabled: !activeDesign },
    { id: 'field', label: 'Field', disabled: !hasSolved(progress, RATED) && !busy },
    { id: 'curve', label: 'Torque vs. current', disabled: !hasSolved(progress, RATED) },
    { id: 'heat', label: 'Heat and time', disabled: !bendDone },
  ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;
  const curvePoints = (iron: number) => ALL_POINTS
    .filter((point) => point.iron === iron)
    .map((point) => ({ amps: point.amps, torque: reading(point)?.avg_torque_Nm ?? null }))
    .filter((point): point is { amps: number; torque: number } => point.torque !== null);
  const thickCurve = curvePoints(THICK_IRON_MM);
  const curveSeries: CurveSeries[] = [
    { label: thickCurve.length > 0 ? `${BASE_IRON_MM} mm` : 'Measured', kt: ratedKt, points: curvePoints(BASE_IRON_MM) },
    ...(thickCurve.length > 0 ? [{ label: `${THICK_IRON_MM} mm`, alt: true, kt: thickKt, points: thickCurve }] : []),
  ];
  const heatRows: PeakPoint[] = [
    ...CURRENTS_A.map((amps) => ({ iron: BASE_IRON_MM, amps })),
    ...[THICK_JOB, THICK_EXTREME].filter((point) => hasSolved(progress, point)),
  ];
  const cell = (value: string | null) => value ?? PENDING;
  const timesRevealed = progress.timePrediction !== null;
  const activeHeatPoint: PeakPoint = { iron: BASE_IRON_MM, amps: heatAmps };
  const activeHeatVisible = timesRevealed || heatAmps === BURST_A;
  const activeTimeVisible = timesRevealed
    ? heatAmps !== EXTREME_A || progress.timeSeen
    : heatAmps === BURST_A;
  const activeBurstLabel = !activeTimeVisible
    ? null
    : heatAmps === RATED_A
      ? 'All day'
      : secondsOf(activeHeatPoint) !== null
        ? fmtSeconds(secondsOf(activeHeatPoint) as number)
        : null;

  const stageHud = (
    <div className="ch3-stage-hud" aria-label="Active operating point">
      <span className="ch3-hud-chip is-amber">
        <span>Point</span>
        <strong>{pointName(shown)}</strong>
      </span>
      {shownData ? (
        <span className="ch3-hud-chip is-cyan">
          <span>Torque</span>
          <strong>{fmtTorque(shownData.avg_torque_Nm)}</strong>
        </span>
      ) : null}
      {shownData && shownData.tooth_field_T !== null ? (
        <span className={`ch3-hud-chip${shownData.tooth_field_T >= 1.85 ? ' is-rose' : ''}`}>
          <span>Teeth</span>
          <strong>{fmtTesla(shownData.tooth_field_T)}</strong>
        </span>
      ) : null}
    </div>
  );

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport
      label={`2D geometry · ${shownIron} mm back iron · 120 mm OD`}
      className="mc-field-viewport"
    >
      {stageHud}
      <div className="mc-field-stack">
        <div className="mc-field-view">
          {activeDesign ? (
            <MotorCanvas
              geometry={activeDesign.geometry}
              mesh={null}
              mode="geometry"
              layer="none"
              overlays={NO_CANVAS_OVERLAYS}
              windingType={activeDesign.config.winding.type}
              config={activeDesign.config}
              plainWinding
              navigationSlot={zoomSlot}
            />
          ) : <p className="mc-empty">Drawing the motor…</p>}
        </div>
      </div>
    </LessonLabViewport>
  ) : shownView === 'field' ? (
    <LessonLabViewport
      label={shownData
        ? `${pointName(shown)} · solved field`
        : `${pointName(shown)} · solve to inspect field`}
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
              label={`Solved field at ${pointName(shown)}`}
            />
          ) : (
            <p
              className={`mc-empty mc-field-wait${playbackEntry !== 'failed' && (Boolean(shownData) || busy) ? ' is-working' : ''}`}
              role="status"
              aria-live="polite"
            >
              {playbackEntry === 'failed' ? 'The solved field could not be drawn.'
                : shownData ? 'Drawing the solved field…'
                  : busy ? solvingNote : 'Hold a load at 5 A to solve the baseline field.'}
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
  ) : shownView === '3d' ? (
    <LessonLabViewport
      label={`3D view · ${shownIron} mm back iron · drag to orbit`}
      className="mc-field-viewport"
    >
      {stageHud}
      <div className="ch3-three-stage">
        {activeDesign ? (
          <PublicMotor3D
            config={activeDesign.config}
            geometry={activeDesign.geometry}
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
  ) : shownView === 'curve' ? (
    <LessonLabViewport label="Torque against current · solved average torque" className="is-centered">
      {ratedKt !== null && curveSeries[0].points.length > 0 ? (
        <div className="ch3-visual-board">
          <div className="ch3-board-head">
            <div>
              <h3 className="ch3-board-title">Saturation curve: real torque vs. straight Kt × I line</h3>
              <p className="ch3-board-sub">Dashed line shows constant low-current Kt; solid curve bends away as steel saturates.</p>
            </div>
            <span className="ch3-badge is-amber">{thickCurve.length > 0 ? '12 mm vs. 18 mm yoke' : '12 mm yoke'}</span>
          </div>
          <TorqueCurve series={curveSeries} />
          {labDone && thinJob && thickJob ? (
            <JumpSpecBanner
              targetTorqueNm={JOB.torqueNm}
              targetSeconds={JOB.seconds}
              controllerA={JOB.controllerA}
              thin={{
                ironMm: BASE_IRON_MM,
                torqueNm: thinJob.avg_torque_Nm,
                burstLabel: secondsText(THIN_JOB),
                fits: thinJob.avg_torque_Nm >= JOB.torqueNm,
              }}
              thick={{
                ironMm: THICK_IRON_MM,
                torqueNm: thickJob.avg_torque_Nm,
                burstLabel: secondsText(THICK_JOB),
                fits: thickJob.avg_torque_Nm >= JOB.torqueNm,
              }}
            />
          ) : null}
        </div>
      ) : <p className="mc-empty">{busy ? solvingNote : 'Hold a load to start the curve.'}</p>}
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label={`Heat and burst time · ${BURST_START_C} °C to ${COPPER_LIMIT_C} °C`} className="is-centered">
      <div className="mc-board ch3-visual-board">
        <ThermalSoakBanner
          currentA={heatAmps}
          copperMassKg={rated?.copper_mass_kg ?? null}
          budgetKj={budgetKjValue(rated)}
          heatW={heatOf(activeHeatPoint)}
          burstLabel={activeBurstLabel}
          startC={BURST_START_C}
          limitC={COPPER_LIMIT_C}
          heatVisible={activeHeatVisible}
        />
        <table className="mc-table is-plain">
          <thead>
            <tr>
              <th scope="col"><span className="public-visually-hidden">Current</span></th>
              <th scope="col">Torque</th>
              <th scope="col">Copper heat</th>
              <th scope="col">Burst lasts</th>
              <th scope="col">Km (N·m/√W)</th>
            </tr>
          </thead>
          <tbody>
            {heatRows.map((point) => {
              const data = reading(point);
              const heat = heatOf(point);
              const seconds = secondsOf(point);
              const km = kmOf(point);
              const isShown = panel === 'solve' && point.iron === BASE_IRON_MM && point.amps === heatAmps;
              const isBurstRow = point.iron === BASE_IRON_MM && point.amps === BURST_A;
              const heatVisible = timesRevealed || isBurstRow;
              const timeVisible = timesRevealed
                ? point.amps !== EXTREME_A || point.iron !== BASE_IRON_MM || progress.timeSeen
                : isBurstRow;
              return (
                <tr key={pointKey(point)} className={isShown ? 'is-shown' : undefined}>
                  <th scope="row">{point.iron === BASE_IRON_MM ? `${point.amps} A` : `${point.iron} mm · ${point.amps} A`}</th>
                  <td>{cell(data ? fmtTorque(data.avg_torque_Nm) : null)}</td>
                  <td>{cell(heat === null || !heatVisible ? null : fmtHeat(heat))}</td>
                  <td>{cell(seconds === null || !timeVisible ? null : point.amps === RATED_A ? 'all day' : fmtSeconds(seconds))}</td>
                  <td>{cell(km === null || !timesRevealed ? null : km.toFixed(3))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="ch3-invariant-strip">
          <strong>{heatDone ? '2× current → 4× heat → ¼ burst time' : `Copper budget: ${budgetText(rated)} ÷ copper heat`}</strong>
            <span>{heatDone ? 'Torque bends down while heat shoots up, so Km falls steeply at peak amps.' : 'Select currents in the left panel to compare burst duration.'}</span>
        </div>
      </div>
    </LessonLabViewport>
  );

  const measured = ALL_POINTS.filter((point) => reading(point) !== null)
    .sort((a, b) => a.iron - b.iron || a.amps - b.amps);
  const kpiPoint = panel === 'solve' ? activeHeatPoint : (shownData ? shown : (measured[measured.length - 1] ?? RATED));
  const kpiData = reading(kpiPoint);
  const kpiHeat = heatOf(kpiPoint);
  const kpiHeatAllowed = panel !== 'solve' ? timesRevealed : activeHeatVisible;
  const kpiTimeAllowed = panel === 'solve'
    ? activeTimeVisible
    : timesRevealed && (kpiPoint.amps !== EXTREME_A || kpiPoint.iron !== BASE_IRON_MM || progress.timeSeen);
  const kpiBurst = !kpiTimeAllowed
    ? null
    : kpiPoint.amps === RATED_A
      ? 'All day'
      : secondsOf(kpiPoint) !== null
        ? fmtSeconds(secondsOf(kpiPoint) as number)
        : null;

  const heroKpis = [
    {
      label: `Torque @ ${kpiPoint.amps} A`,
      value: kpiData ? fmtTorque(kpiData.avg_torque_Nm) : PENDING,
      sub: `${kpiPoint.iron} mm back iron`,
      tone: 'amber' as const,
      pending: !kpiData,
    },
    {
      label: 'Effective Kt',
      value: kpiData ? `${kpiData.Kt_Nm_per_A_rms.toFixed(3)}` : PENDING,
      sub: 'N·m / A rms',
      tone: 'cyan' as const,
      pending: !kpiData,
    },
    {
      label: 'Copper heat',
      value: kpiHeatAllowed && kpiHeat !== null ? fmtHeat(kpiHeat) : PENDING,
      sub: '3 × I² × R (20 °C)',
      tone: 'rose' as const,
      pending: !kpiHeatAllowed || kpiHeat === null,
    },
    {
      label: 'Burst budget',
      value: kpiBurst ?? PENDING,
      sub: `${BURST_START_C}→${COPPER_LIMIT_C} °C soak`,
      tone: 'emerald' as const,
      pending: kpiBurst === null,
    },
  ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary="Peak torque, steel saturation, and burst soak time (rms amps, 20 °C)."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      {hasSolved(progress, RATED) ? (
        <SaturationGaugeCard
          label={pointName(kpiPoint)}
          teethT={kpiData?.tooth_field_T ?? null}
          yokeT={kpiData?.back_iron_field_T ?? null}
        />
      ) : null}
      <section className="lesson-lab-card" aria-label="Torque at each current">
        <h3>Torque by current</h3>
        <dl className="back-emf-readout">
          {measured.length === 0 ? <Readout label={`Torque at ${RATED_A} A`} value={null} /> : null}
          {measured.map((point) => {
            const data = reading(point);
            const short = ratedKt !== null && data ? shortfallPct(ratedKt, point.amps, data.avg_torque_Nm) : null;
            return (
              <Readout key={pointKey(point)}
                label={point.iron === BASE_IRON_MM ? `${point.amps} A` : `${point.iron} mm · ${point.amps} A`}
                value={data ? fmtTorque(data.avg_torque_Nm) : null}
                formula={data ? `Kt ${data.Kt_Nm_per_A_rms.toFixed(3)} N·m/A${point.iron === BASE_IRON_MM && point.amps !== RATED_A && short !== null ? ` · −${Math.round(short)}% sag` : ''}` : null} />
            );
          })}
        </dl>
      </section>
      {progress.timePrediction !== null ? (
        <section className="lesson-lab-card" aria-label="Heat budget readouts">
          <h3>Heat budget · {BASE_IRON_MM} mm</h3>
          <dl className="back-emf-readout">
            <Readout label="Copper mass" value={rated && rated.copper_mass_kg !== null ? fmtMass(rated.copper_mass_kg) : null} />
            <Readout label="Soak capacity" value={budgetText(rated)}
              formula={rated && rated.copper_mass_kg !== null ? `${rated.copper_mass_kg.toFixed(2)} kg × 385 × ${TEMPERATURE_RISE_K} °C` : null} />
            <Readout label={`Heat @ ${heatAmps} A`} value={heatText({ iron: BASE_IRON_MM, amps: heatAmps })}
              formula={rated && rated.phase_resistance_ohm !== null ? `3 × ${heatAmps}² × ${(rated.phase_resistance_ohm * 1000).toFixed(1)} mΩ` : null} />
            <Readout label={`Burst @ ${heatAmps} A`}
              value={heatAmps === EXTREME_A && !progress.timeSeen ? null
                : heatAmps === RATED_A ? 'all day' : secondsText({ iron: BASE_IRON_MM, amps: heatAmps })}
              formula={heatAmps === RATED_A ? 'housing sheds this heat (Lesson 15)' : 'heat budget ÷ copper heat'} />
          </dl>
        </section>
      ) : null}
      <Ch3Disclosure title="Peak torque laws" badge="5 rules">
        <ol className="mc-derivation">
          <li><strong>Kt sags:</strong> constant only while steel has room; high current saturates teeth and yoke.</li>
          <li><strong>Gradual knee:</strong> no sharp wall, just falling torque per amp (magenta &gt;2 T in Field).</li>
          <li><strong>Quadratic heat:</strong> 2× current → 4× heat → ¼ burst duration.</li>
          <li><strong>Steel vs. copper:</strong> steel sets peak height; copper sets burst duration and continuous Km.</li>
          <li><strong>Job decides:</strong> all-day hold favors copper (12 mm); 3 s jump favors steel (18 mm).</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge="Adiabatic">
        <p className="lesson-lab-note">Each solve runs 96 rotor angles with q-axis current. Real controllers can apply slight field-weakening/MTPA angle shift at saturation.</p>
        <p className="lesson-lab-note">Burst time assumes adiabatic heating (no heat leaving copper) at 20 °C resistance. Hot copper resists ~{Math.round(hotResistanceRisePct(COPPER_LIMIT_C))}% more at {COPPER_LIMIT_C} °C, shortening real bursts.</p>
        <p className="lesson-lab-note">Magnets are modeled without irreversible demagnetization; real high-burst designs must verify demagnetization margin at peak hot current.</p>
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
            <LessonDock tabs={views} tab={shownView} onTab={setCanvasView}>
              {(shownView === 'motor' || shownView === 'field' || shownView === '3d') && fieldPoints.length > 1 ? (
                <LessonDockGroup label="Point">
                  <LessonSegmented
                    label="Operating point on show"
                    value={shownKey}
                    onChange={(key) => setShown(fieldPoints.find((point) => pointKey(point) === key) ?? RATED)}
                    options={fieldPoints.map((point) => ({
                      id: pointKey(point),
                      label: point.iron === BASE_IRON_MM ? `${point.amps} A` : `${point.iron} mm · ${point.amps} A`,
                    }))}
                  />
                </LessonDockGroup>
              ) : null}
              {shownView === 'motor' ? <span ref={setZoomSlot} className="lesson-dock-slot" /> : null}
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
                ? 'Lesson complete. Next, find what the motor can hold all day: where the heat goes, in Lesson 15.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 14.`}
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
          title="Peak torque lab"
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
