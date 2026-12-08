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
  LessonRestartContext,
  LessonSegmented,
  LessonTerms,
  LessonQuestion,
} from './lab/LessonLab';
import type { LessonAccordionItem, LessonTerm } from './lab/LessonLab';
import { PENDING, Readout, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3RecapBridge,
  Ch3Verdict,
} from './motorConstantsVisuals';
import { CoggingScoreBoard, NotchStaggerGaugeSvg, SkewSummaryStrip } from './chapterFiveVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type { SkewCameraPreset } from './LessonSkewRotor3D';
import type {
  CoggingLessonData, MotorConstantsGeometryData, SkewLoadLessonData, SlotsPolesLessonData,
} from './lessonSolveTypes';
import {
  ALL_ROTORS, CORRECT_FEEL_PREDICTION, CORRECT_LOAD_PREDICTION, CORRECT_POLES_PREDICTION,
  CORRECT_SKEW_PREDICTION, CORRECT_WIDTH_PREDICTION, DRIVEN_NM, EIGHT, EXAMPLE_GEAR_RATIO, FOURTEEN, HEAT_W,
  LOADED_POLES, SKEW_LOADS, SLOTS, TEN, TUNED, WIDE,
  coggingLabReducer, completedCoggingLabProgress, createCoggingLabProgress, feelComplete,
  hasSolved, loadComplete, loadedKey, peakToPeak, polesComplete, readStoredAfterWidth, readStoredCoggingProgress,
  rotorKey, skewComplete, skewLoadKey, skewTorqueFactor, skewedCurve, steppedSkewCurve, steppedSkewTorqueFactor,
  widthComplete,
} from './coggingLab';
import type {
  AfterWidth, CoggingRotor, FeelPrediction, SkewLoad, LoadPrediction, PolesPrediction, SkewPrediction, WidthPrediction,
} from './coggingLab';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { MotorCanvas, NO_CANVAS_OVERLAYS } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonNineteenCoggingProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type Panel = LearningLessonStage | AfterWidth;
type CanvasView = 'side' | '3d' | 'motor3d' | 'curve' | 'motor' | 'load' | 'results';

const LESSON_ID = 'cogging';
/** The stretch of rotation the chart shows, in shaft degrees. */
const CHART_SPAN_DEG = 30;
/** Each chart draws one solved notch over and over: said under every chart. */
const REPEAT_NOTE = 'One notch is solved; the chart repeats it, as the motor does.';
/** A way to slant the magnets: how much of a notch, and in how many straight pieces (0 for a smooth slant). */
interface SkewMode {
  id: SkewLoad;
  label: string;
  readout: string;
  fraction: number;
  steps: number;
}
const SKEW_PIECES = 3;
const SKEW_MODES: readonly SkewMode[] = [
  { id: 'none', label: 'None', readout: 'With no twist', fraction: 0, steps: 0 },
  { id: 'half', label: '½ notch', readout: 'Twisted half a notch', fraction: 0.5, steps: 0 },
  { id: 'full', label: '1 notch', readout: 'Twisted one notch', fraction: 1, steps: 0 },
  { id: 'stepped', label: `${SKEW_PIECES} steps`, readout: `One notch in ${SKEW_PIECES} steps`, fraction: 1, steps: SKEW_PIECES },
];
const CAMERA_PRESETS: ReadonlyArray<{ id: SkewCameraPreset; label: string }> = [
  { id: 'angle', label: 'Angle' },
  { id: 'side', label: 'Side' },
  { id: 'end', label: 'End' },
];

// The 3D skew viewer brings its own Three.js scene, loaded lazily when opened.
const LessonSkewRotor3D = React.lazy(() => (
  import('./LessonSkewRotor3D').then((module) => ({ default: module.LessonSkewRotor3D }))
));

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Feel', title: 'Turn it by hand', summary: 'Power off (0 A). Turn the shaft by hand.' },
  { id: 'mesh', label: 'Poles', title: 'Stagger the notches', summary: 'Same 12-slot stator, more rotor magnets.' },
  { id: 'solve', label: 'Width', title: 'Tune magnet width', summary: 'Keep 8 poles and adjust magnet coverage.' },
  { id: 'skew', label: 'Skew', title: 'Twist the magnets', summary: 'Slant the magnets along the motor length.' },
  { id: 'load', label: 'Load', title: 'Switch current on', summary: 'Test cogging while driving torque under load.' },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five lab exercises complete.' },
];

const FEEL_OPTIONS: ReadonlyArray<{ id: FeelPrediction; label: string }> = [
  { id: 'percent', label: 'About 1% of it' },
  { id: 'tenth', label: 'About 10% of it' },
  { id: 'half', label: 'More than half of it' },
];
const POLES_OPTIONS: ReadonlyArray<{ id: PolesPrediction; label: string }> = [
  { id: 'same', label: 'About the same' },
  { id: 'half', label: 'About half' },
  { id: 'tenth', label: 'Over 10× smaller' },
];
const WIDTH_OPTIONS: ReadonlyArray<{ id: WidthPrediction; label: string }> = [
  { id: 'less', label: 'Fall' },
  { id: 'same', label: 'Stay about the same' },
  { id: 'more', label: 'Rise' },
];
const SKEW_OPTIONS: ReadonlyArray<{ id: SkewPrediction; label: string }> = [
  { id: 'same', label: 'Stay the same' },
  { id: 'half', label: 'Fall by about half' },
  { id: 'gone', label: 'Nearly vanish' },
];
const LOAD_OPTIONS: ReadonlyArray<{ id: LoadPrediction; label: string }> = [
  { id: 'hides', label: 'Much smaller (current smooths it)' },
  { id: 'same', label: 'About the same as at 0 A' },
  { id: 'adds', label: 'Much bigger' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Cogging torque', definition: 'The torque a motor makes with no current, as its magnets are pulled toward the stator’s teeth. It pushes back, then forward, as the rotor turns.' },
  { term: 'Notch', definition: 'One back-and-forth of the cogging torque. The rotor wants to rest at the bottom of each notch.' },
  { term: 'Notches in a turn', definition: 'How many times the cogging repeats in one turn of the shaft: the smallest number that both the slot count and the pole count divide into.' },
  { term: 'Peak to peak', definition: 'The full swing of a torque, from its lowest value to its highest, in N·m.' },
  { term: 'Magnet width', definition: 'How much of its share of the rotor’s circle each magnet covers, in percent. With 8 poles each magnet gets one eighth of the circle; the rest is the gap before the next magnet.' },
  { term: 'Skew', definition: 'A twist of the magnets, or of the stator’s teeth, along the motor’s length, so one end reaches a slot before the other.' },
  { term: 'Torque ripple', definition: 'The peak-to-peak swing in a motor’s torque while it is driven, in N·m or as a share of the average.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'cause',
    prompt: 'What makes cogging torque?',
    options: [
      'The current in the coils.',
      'The magnets’ pull on the stator’s teeth.',
      'Friction in the bearings.',
    ],
    correctIndex: 1,
    explanation: 'Cogging is there with no current at all. Each magnet is pulled toward the nearest tooth and resists being dragged across a slot.',
  },
  {
    id: 'which-cogs-less',
    prompt: 'One motor has 9 slots and 6 poles. Another has 9 slots and 8 poles. Which is likely to cog less?',
    options: ['9 slots and 6 poles.', '9 slots and 8 poles.', 'They cog the same: both have 9 slots.'],
    correctIndex: 1,
    explanation: 'Count the notches in a turn: 18 for 9 and 6, 72 for 9 and 8. More notches means the magnets reach the slots at staggered moments and their pulls cancel.',
  },
  {
    id: 'gearbox',
    prompt: 'A robot arm is taught by moving it by hand, through a 20:1 gearbox. Why does the motor’s cogging matter so much?',
    options: [
      'The gearbox multiplies it by 20 at the joint.',
      'The gearbox removes it.',
      'It only matters at high speed.',
    ],
    correctIndex: 0,
    explanation: 'A gearbox multiplies every torque the motor makes, wanted or not. 0.1 N·m of cogging at the motor is 2 N·m of notchiness at the joint.',
  },
];

/** A torque swing. Below what the curve can resolve it is given as a bound, not as a false zero. */
const fmtSwing = (value: number) => (
  value < 0.005 ? 'under 0.01 N·m' : `${value.toFixed(value >= 10 ? 1 : value < 0.1 ? 3 : 2)} N·m`
);
const rotorName = (rotor: CoggingRotor) => (
  rotor.arc === EIGHT.arc ? `${rotor.poles} poles` : `${rotor.poles} poles · ${rotor.arc}% magnets`
);

interface CurveSeries {
  label: string;
  alt?: boolean;
  /** One notch of torque at equal steps, without the repeated end point. */
  values: readonly number[];
  notchDeg: number;
  /** The swing to quote, when it was measured over more than the notch drawn. */
  swing?: number;
}

/** Torque against rotor angle with no current: each series repeats its own notch. */
function CoggingChart({ series, zeroLabel = '0 N·m', label = 'Torque against rotor angle with no current' }: {
  series: readonly CurveSeries[];
  zeroLabel?: string;
  label?: string;
}) {
  const W = 600;
  const H = 300;
  const left = 58;
  const right = W - 20;
  const top = 44;
  const bottom = H - 34;
  const yMax = Math.max(0.05, ...series.flatMap((item) => item.values.map(Math.abs))) * 1.15;
  const x = (angle: number) => left + (angle / CHART_SPAN_DEG) * (right - left);
  const y = (torque: number) => (top + bottom) / 2 - (torque / yMax) * ((bottom - top) / 2);
  return (
    <svg className="bemf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <line x1={left} y1={top} x2={left} y2={bottom} className="bemf-chart-grid" />
      <line x1={left} y1={y(0)} x2={right} y2={y(0)} className="bemf-chart-grid" />
      {[10, 20, 30].map((angle) => (
        <g key={angle}>
          <line x1={x(angle)} y1={top} x2={x(angle)} y2={bottom} className="bemf-chart-grid is-muted" />
          <text x={x(angle)} y={H - 12} textAnchor="middle" className="bemf-chart-axis">{angle}°</text>
        </g>
      ))}
      {series.map((item, seriesIndex) => {
        const count = item.values.length;
        if (count === 0) return null;
        const step = item.notchDeg / count;
        const points = Math.floor(CHART_SPAN_DEG / step) + 1;
        const path = Array.from({ length: points }, (_, index) => (
          `${index === 0 ? 'M' : 'L'} ${x(index * step).toFixed(1)} ${y(item.values[index % count]).toFixed(1)}`
        )).join(' ');
        return (
          <g key={item.label}>
            <path d={path} fill="none" className={`mc-chart-slope${item.alt ? ' is-alt' : ''}`} />
            <circle cx={left + 16} cy={12 + seriesIndex * 18} r="5" className={`mc-chart-point${item.alt ? ' is-alt' : ''}`} />
            <text x={left + 28} y={16 + seriesIndex * 18} className="bemf-chart-label is-live">
              {item.label}: swings {fmtSwing(item.swing ?? peakToPeak(item.values))}
            </text>
          </g>
        );
      })}
      <text x={left} y={H - 12} className="bemf-chart-axis">0° of rotor turn</text>
      <text x={left - 8} y={y(yMax / 1.15) + 4} textAnchor="end" className="bemf-chart-axis">+{(yMax / 1.15).toFixed(2)}</text>
      <text x={left - 8} y={y(-yMax / 1.15) + 4} textAnchor="end" className="bemf-chart-axis">−{(yMax / 1.15).toFixed(2)}</text>
      <text x={left - 8} y={y(0) + 4} textAnchor="end" className="bemf-chart-axis">{zeroLabel}</text>
    </svg>
  );
}

/**
 * The rotor seen from the side, unrolled flat: the angle round the rotor runs
 * across, and the motor's length runs up.
 */
function SkewSideView({ skewFraction, steps, notchDeg, poles, arcPct }: {
  skewFraction: number;
  steps: number;
  notchDeg: number;
  poles: number;
  arcPct: number;
}) {
  const W = 600;
  const H = 210;
  const left = 96;
  const right = W - 24;
  const top = 34;
  const bottom = H - 46;
  const spanDeg = 105;
  const x = (angle: number) => left + (angle / spanDeg) * (right - left);
  const polePitch = 360 / poles;
  const magnetDeg = polePitch * (arcPct / 100);
  const slotPitch = 360 / SLOTS;
  const twistDeg = skewFraction * notchDeg;
  const magnets = Array.from({ length: Math.ceil(spanDeg / polePitch) + 1 }, (_, index) => index - 1);
  const slots = Array.from({ length: Math.floor(spanDeg / slotPitch) + 1 }, (_, index) => index * slotPitch + 7.5);
  return (
    <svg className="bemf-chart mc-side-view" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label="The rotor seen from the side, with its magnets straight or twisted">
      <defs>
        <clipPath id="mc-side-clip"><rect x={left} y={top} width={right - left} height={bottom - top} /></clipPath>
      </defs>
      <rect x={left} y={top} width={right - left} height={bottom - top} className="mc-side-rotor" />
      <g clipPath="url(#mc-side-clip)">
        {magnets.map((index) => {
          const start = index * polePitch + (polePitch - magnetDeg) / 2;
          const className = `mc-side-magnet${index % 2 === 0 ? ' is-north' : ' is-south'}`;
          if (steps > 0 && twistDeg > 0) {
            const pieceHeight = (bottom - top) / steps;
            return (
              <g key={index}>
                {Array.from({ length: steps }, (_, piece) => (
                  <rect key={piece} className={className}
                    x={x(start + (twistDeg * piece) / steps)} y={bottom - (piece + 1) * pieceHeight}
                    width={x(magnetDeg) - x(0)} height={pieceHeight - 1} />
                ))}
              </g>
            );
          }
          const points = [
            [x(start), bottom], [x(start + magnetDeg), bottom],
            [x(start + magnetDeg + twistDeg), top], [x(start + twistDeg), top],
          ].map(([px, py]) => `${px.toFixed(1)},${py}`).join(' ');
          return <polygon key={index} points={points} className={className} />;
        })}
        {slots.map((angle) => (
          <line key={angle} x1={x(angle)} y1={top} x2={x(angle)} y2={bottom} className="mc-side-slot" />
        ))}
      </g>
      <rect x={left} y={top} width={right - left} height={bottom - top} fill="none" className="bemf-chart-grid" />
      <text x={left - 8} y={top + 10} textAnchor="end" className="bemf-chart-axis">far end</text>
      <text x={left - 8} y={bottom - 2} textAnchor="end" className="bemf-chart-axis">near end</text>
      <text x={left - 8} y={(top + bottom) / 2 + 4} textAnchor="end" className="bemf-chart-axis">40 mm long</text>
      <text x={left} y={18} className="bemf-chart-label">
        {skewFraction === 0 ? 'Straight magnets: every slice meets a slot at the same moment'
          : steps > 0 ? `Each magnet in ${steps} straight pieces, ${(twistDeg / steps).toFixed(1)}° apart`
            : `Magnets slanted ${twistDeg.toFixed(1)}° from one end to the other`}
      </text>
      <text x={left} y={H - 26} className="bemf-chart-axis">magnets: red N, blue S · thin lines: the stator’s slots · round the rotor →</text>
      <line x1={x(7.5)} y1={H - 12} x2={x(7.5 + notchDeg)} y2={H - 12} className="mc-side-notch" />
      <text x={x(7.5 + notchDeg) + 8} y={H - 8} className="bemf-chart-axis">one notch = {notchDeg.toFixed(0)}°</text>
    </svg>
  );
}

const PANEL_ROTORS: Record<Exclude<Panel, 'check'>, readonly CoggingRotor[]> = {
  design: [EIGHT],
  mesh: [EIGHT, TEN, FOURTEEN],
  solve: [TUNED, EIGHT, WIDE],
  skew: [EIGHT],
  load: [EIGHT, FOURTEEN],
};

export const LearningLessonNineteenCogging: React.FC<LearningLessonNineteenCoggingProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const onRestart = React.useContext(LessonRestartContext);
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(coggingLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedCoggingLabProgress()
      : readStoredCoggingProgress(readLessonSession(LESSON_ID).labProgress) ?? createCoggingLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const storedAfterRef = React.useRef(readStoredAfterWidth(readLessonSession(LESSON_ID).afterWidth));

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterWidth, setAfterWidth] = React.useState<AfterWidth | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterWidth', afterWidth); }, [afterWidth]);
  const [designs, setDesigns] = React.useState<Record<string, MotorConstantsGeometryData>>({});
  const [curves, setCurves] = React.useState<Record<string, CoggingLessonData>>({});
  const [loads, setLoads] = React.useState<Record<string, SlotsPolesLessonData>>({});
  const [skewLoads, setSkewLoads] = React.useState<Record<string, SkewLoadLessonData>>({});
  const [loadSkew, setLoadSkew] = React.useState<SkewLoad>('full');
  const [queue, setQueue] = React.useState<string[]>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<CoggingRotor>(EIGHT);
  const [skewMode, setSkewMode] = React.useState<SkewMode>(SKEW_MODES[0]);
  const [camera, setCamera] = React.useState<{ preset: SkewCameraPreset; nonce: number }>({ preset: 'angle', nonce: 0 });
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

  const feelDone = feelComplete(progress);
  const polesDone = polesComplete(progress);
  const widthDone = widthComplete(progress);
  const skewDone = skewComplete(progress);
  const labDone = loadComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !feelDone ? 'design'
    : !polesDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterWidth === null || !widthDone ? lessonStage
    : afterWidth === 'check' && labDone ? 'check'
      : afterWidth !== 'skew' && skewDone ? 'load' : 'skew';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  const curveOf = (rotor: CoggingRotor): CoggingLessonData | null => (
    hasSolved(progress, rotorKey(rotor)) ? curves[rotorKey(rotor)] ?? null : null
  );
  const loadOf = (poles: number): SlotsPolesLessonData | null => (
    hasSolved(progress, loadedKey(poles)) ? loads[loadedKey(poles)] ?? null : null
  );
  const eight = curveOf(EIGHT);
  const ten = curveOf(TEN);
  const fourteen = curveOf(FOURTEEN);
  const wide = curveOf(WIDE);
  const tuned = curveOf(TUNED);
  const loadEight = loadOf(8);
  const loadFourteen = loadOf(14);
  const notch = (data: CoggingLessonData | null) => (data ? data.torque_Nm.slice(0, -1) : []);

  const inHand = (key: string) => Boolean(
    key.startsWith('skewload:') ? skewLoads[key] : key.startsWith('load:') ? loads[key] : curves[key],
  );
  const pendingKey = [...queue, ...progress.solved].find((key) => !inHand(key)) ?? null;
  React.useEffect(() => {
    if (pendingKey === null || solving !== null || solveError !== null || inFlightRef.current) return;
    const key = pendingKey;
    inFlightRef.current = true;
    setSolving(key);
    const rotor = ALL_ROTORS.find((item) => rotorKey(item) === key);
    const skewLoad = SKEW_LOADS.find((item) => skewLoadKey(item) === key);
    const request = rotor
      ? solveClient.fetchCoggingSolve(rotor).then((data) => {
        if (mountedRef.current) setCurves((current) => ({ ...current, [key]: data }));
      })
      : skewLoad ? solveClient.fetchCoggingSkewLoad(skewLoad).then((data) => {
        if (mountedRef.current) setSkewLoads((current) => ({ ...current, [key]: data }));
      })
      : solveClient.fetchSlotsPolesSolve({ slots: SLOTS, poles: Number(key.slice('load:'.length)), iron: 4 }).then((data) => {
        if (mountedRef.current) setLoads((current) => ({ ...current, [key]: data }));
      });
    request.catch((error: unknown) => {
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The solve did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, solveClient, solveError, solving]);

  React.useEffect(() => {
    queue.forEach((key) => {
      if (key.startsWith('skewload:') ? skewLoads[key] : key.startsWith('load:') ? loads[key] : curves[key]) {
        dispatch({ type: 'solved', key });
      }
    });
  }, [curves, loads, queue, skewLoads]);
  const asked = (keys: readonly string[]) => keys.every((key) => queue.includes(key));
  const ask = (keys: readonly string[], show?: CoggingRotor, view?: CanvasView) => {
    setSolveError(null);
    setQueue((current) => [...current, ...keys]);
    if (show) setShown(show);
    setCanvasView(view ?? (show ? 'curve' : 'results'));
  };
  const waiting = queue.some((key) => !hasSolved(progress, key));

  const shownKey = rotorKey(shown);
  const design = designs[shownKey] ?? null;
  React.useEffect(() => {
    if (design) return undefined;
    let cancelled = false;
    solveClient.fetchCoggingGeometry(shown).then((data) => {
      if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [shownKey]: data }));
    }).catch(() => { /* The picture then stays blank; the solves still work. */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, shownKey, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'skew' || nextPanel === 'load' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterWidth(after);
    setShown(EIGHT);
    setSkewMode(SKEW_MODES[0]);
    setCanvasView(nextPanel === 'design' ? 'motor' : nextPanel === 'load' ? 'results' : nextPanel === 'skew' ? 'side' : 'curve');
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
  }, [labDone, knowledgePassed, setLessonComplete]);

  const selectSkew = (id: string) => {
    const mode = SKEW_MODES.find((item) => item.id === id) ?? SKEW_MODES[0];
    setSkewMode(mode);
    setCanvasView((view) => (view === '3d' ? view : 'side'));
    if (mode.id === 'full') dispatch({ type: 'skew-tried' });
  };
  const resetLab = () => {
    dispatch({ type: 'reset' });
    setKnowledgePassed(false);
    setQueue([]);
    setSolveError(null);
    openPanel('design');
  };

  const panelComplete: Record<Panel, boolean> = {
    design: feelDone, mesh: polesDone, solve: widthDone, skew: skewDone, load: labDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [feelDone, polesDone, widthDone, skewDone, labDone, labDone && knowledgePassed];
    const available = [true, feelDone, polesDone, widthDone, skewDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [feelDone, polesDone, widthDone, skewDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 5 · Lesson 18',
    lessonNumber: 18, lessonCount: 22, title: 'Cogging: Why Motors Feel Notchy',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const busy = solving !== null || waiting;
  const solvingNote = solving?.startsWith('skewload:')
    ? 'Driving each slice of the skewed rotor…'
    : solving?.startsWith('load:') ? 'Driving the motor…' : 'Turning the rotor through one notch…';
  const skewLoadOf = (skew: SkewLoad): SkewLoadLessonData | null => (
    hasSolved(progress, skewLoadKey(skew)) ? skewLoads[skewLoadKey(skew)] ?? null : null
  );
  const skewLoadKeys = SKEW_LOADS.map(skewLoadKey);
  const skewLoadDone = SKEW_LOADS.every((skew) => skewLoadOf(skew) !== null);
  const skewLoadSwing = (skew: SkewLoad) => {
    const data = skewLoadOf(skew);
    return data ? fmtSwing(data.peak_to_peak_Nm) : '…';
  };
  const skewLoadTorque = (skew: SkewLoad) => {
    const data = skewLoadOf(skew);
    return data ? fmtTorque(data.avg_torque_Nm) : '…';
  };
  const verdictTag = (correct: boolean) => (correct ? 'Predicted' : 'Surprise');
  const swing = (data: CoggingLessonData | null) => (data ? fmtSwing(data.peak_to_peak_Nm) : '…');
  const timesSmaller = (from: CoggingLessonData | null, to: CoggingLessonData | null) => (
    from && to ? Math.round(from.peak_to_peak_Nm / to.peak_to_peak_Nm).toString() : '…'
  );
  const timesBigger = (from: CoggingLessonData | null, to: CoggingLessonData | null) => (
    from && to ? (to.peak_to_peak_Nm / from.peak_to_peak_Nm).toFixed(1) : '…'
  );
  const percentOf = (from: CoggingLessonData | null, to: CoggingLessonData | null) => (
    from && to ? `${Math.round((to.peak_to_peak_Nm / from.peak_to_peak_Nm) * 100)}%` : '…'
  );
  const feelShare = eight ? `${Math.round((eight.peak_to_peak_Nm / DRIVEN_NM) * 100)}%` : '…';
  const skewed = (fraction: number, steps = 0) => (
    steps > 0 ? steppedSkewCurve(notch(eight), fraction, steps) : skewedCurve(notch(eight), fraction)
  );
  const skewSwing = (fraction: number, steps = 0) => (eight ? fmtSwing(peakToPeak(skewed(fraction, steps))) : '…');
  const skewKept = (mode: SkewMode) => (!eight ? null : mode.steps > 0
    ? steppedSkewTorqueFactor(mode.fraction, eight.notch_elec_deg, mode.steps)
    : skewTorqueFactor(mode.fraction, eight.notch_elec_deg));
  const skewLossPct = eight ? ((1 - skewTorqueFactor(1, eight.notch_elec_deg)) * 100).toFixed(1) : '…';
  const loadSwing = (data: SlotsPolesLessonData | null) => (
    data && data.torque_ripple_ratio !== null ? data.torque_ripple_ratio * data.avg_torque_Nm : null
  );
  const loadSwingText = (data: SlotsPolesLessonData | null) => {
    const value = loadSwing(data);
    return value === null ? '…' : fmtSwing(value);
  };
  const rippleShare = (data: SlotsPolesLessonData | null) => {
    const value = loadSwing(data);
    return value === null || !data ? '…' : `${Math.round((value / data.avg_torque_Nm) * 100)}%`;
  };
  const atJoint = (value: number | null | undefined) => (
    value === null || value === undefined ? '…' : fmtSwing(value * EXAMPLE_GEAR_RATIO)
  );

  const footerHint: string | undefined = solveError
    ? `Solve failed: ${solveError}`
    : busy ? solvingNote : undefined;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const solveButton = (label: string, keys: readonly string[], show?: CoggingRotor, view?: CanvasView) => (
    <button type="button" className="learning-primary-button" disabled={(asked(keys) && !solveError) || busy}
      onClick={() => ask(keys, show, view)}>
      {asked(keys) && !solveError ? 'Solving…' : label}
    </button>
  );

  const coggingRecap = (
    <Ch3RecapBridge
      kicker="Recap · Lessons 16–17 → Cogging"
      items={[
        {
          badge: 'L16',
          title: '8p vs. 14p on 12 slots',
          tone: 'cyan',
          body: (
            <>
              Putting poles close beside slots boosted <code>Km</code>, and also slashed torque ripple.
            </>
          ),
        },
        {
          badge: 'L17',
          title: 'Gearbox magnifies feel',
          tone: 'amber',
          body: (
            <>
              Through a gearbox, every motor torque (wanted or unwanted) scales up at the joint.
            </>
          ),
        },
        {
          badge: 'Now',
          title: 'Zero-current cogging',
          tone: 'emerald',
          highlight: true,
          body: (
            <>
              Switch power off completely, turn the 8-pole shaft by hand, then tame the notches with <strong>poles</strong>, <strong>magnet width</strong>, and <strong>3D skew</strong>.
            </>
          ),
        },
      ]}
    />
  );

  const optionLabel = <Id extends string>(
    options: ReadonlyArray<{ id: Id; label: string }>,
    id: Id | null,
  ): string | null => options.find((item) => item.id === id)?.label ?? null;

  const wideDone = hasSolved(progress, rotorKey(WIDE));

  const feelSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: '8p / 12s · power OFF (0 A)',
      status: progress.feelPrediction !== null ? 'done' : 'active',
      summary: progress.feelPrediction
        ? optionLabel(FEEL_OPTIONS, progress.feelPrediction) ?? undefined
        : undefined,
      content: (
        <>
          <p className="lesson-lab-note">
            At {HEAT_W} W this motor made <strong>{fmtTorque(DRIVEN_NM)}</strong>. Now cut power and turn by hand.
          </p>
          <LessonQuestion>With 0 A, the torque swing is about…</LessonQuestion>
          <LessonChoices
            label="Hand-turn prediction"
            options={FEEL_OPTIONS}
            value={progress.feelPrediction}
            correctId={feelDone ? CORRECT_FEEL_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-feel', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Turn shaft with no current',
      status: feelDone ? 'done' : progress.feelPrediction !== null ? 'active' : 'locked',
      summary: feelDone
        ? `${swing(eight)} · ${eight?.notches_per_turn ?? '…'} notches/turn`
        : undefined,
      content: !feelDone ? (
        <>
          <p className="lesson-lab-note">Sweep one notch at 0 A to measure the torque curve.</p>
          {solveButton('Turn shaft (0 A)', [rotorKey(EIGHT)], EIGHT)}
        </>
      ) : (
        <p className="lesson-lab-note">
          8p at 0 A swings <strong>{swing(eight)}</strong> every {eight ? eight.notch_mech_deg.toFixed(0) : '…'}° ({eight?.notches_per_turn ?? '…'} notches/turn).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: feelDone ? 'done' : 'locked',
      summary: feelDone ? `${swing(eight)} (${feelShare} of driven)` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.feelPrediction === CORRECT_FEEL_PREDICTION ? 'good' : 'bad'}
            title={`0 A swing: ${swing(eight)} (${feelShare} of driven!)`}
            tag={verdictTag(progress.feelPrediction === CORRECT_FEEL_PREDICTION)}
          >
            <ul className="ch3-verdict-list">
              <li>Swings +{eight ? fmtTorque(eight.max_Nm) : '…'} to −{eight ? fmtTorque(Math.abs(eight.min_Nm)) : '…'} every <strong>{eight ? eight.notch_mech_deg.toFixed(0) : '…'}°</strong> ({eight?.notches_per_turn ?? '…'}/turn).</li>
              <li>Magnets pull toward stator teeth, creating physical detents with zero current.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Cogging origin"
            equation="0 A · Magnets pulling on teeth"
            note="Comes from geometry, not current."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const polesSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Sync vs. staggered arrivals',
      status: progress.polesPrediction !== null ? 'done' : 'active',
      summary: progress.polesPrediction
        ? optionLabel(POLES_OPTIONS, progress.polesPrediction) ?? undefined
        : undefined,
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li><strong>8p / 12s:</strong> {eight?.magnets_in_step ?? 4} magnets hit slots together.</li>
            <li><strong>14p / 12s:</strong> only 2 align; the rest cancel.</li>
          </ul>
          <LessonQuestion>Vs. 8p’s {swing(eight)}, 14p cogging will be…</LessonQuestion>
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
      label: 'Turn 10p & 14p rotors',
      status: polesDone ? 'done' : progress.polesPrediction !== null ? 'active' : 'locked',
      summary: polesDone
        ? `14p: ${swing(fourteen)} (${timesSmaller(eight, fourteen)}× less)`
        : undefined,
      content: !polesDone ? (
        <>
          <p className="lesson-lab-note">Sweep <strong>10-pole</strong> and <strong>14-pole</strong> rotors in the 12-slot stator.</p>
          {solveButton('Turn 10p & 14p rotors', [rotorKey(TEN), rotorKey(FOURTEEN)], FOURTEEN)}
        </>
      ) : (
        <p className="lesson-lab-note">
          10p: {swing(ten)} · 14p: <strong>{swing(fourteen)}</strong> in the same stator.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'Notch count rule',
      status: polesDone ? 'done' : 'locked',
      summary: polesDone ? `LCM(12, p) · ${fourteen?.notches_per_turn ?? '…'}/turn` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.polesPrediction === CORRECT_POLES_PREDICTION ? 'good' : 'bad'}
            title={`14p cogs ${timesSmaller(eight, fourteen)}× less (${swing(fourteen)})`}
            tag={verdictTag(progress.polesPrediction === CORRECT_POLES_PREDICTION)}
          >
            <ul className="ch3-verdict-list">
              <li>8p: {swing(eight)} ({eight?.notches_per_turn}) → 10p: {swing(ten)} ({ten?.notches_per_turn}) → 14p: <strong>{swing(fourteen)}</strong> ({fourteen?.notches_per_turn}).</li>
              <li>Higher LCM staggers slot crossings so pulls cancel.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Notch count"
            equation="Notches / turn = LCM(slots, poles)"
            note="Higher LCM = fewer magnets in step = smoother."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const widthSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Magnet width (${EIGHT.arc}% → ${WIDE.arc}%)`,
      status: progress.widthPrediction !== null ? 'done' : 'active',
      summary: progress.widthPrediction
        ? optionLabel(WIDTH_OPTIONS, progress.widthPrediction) ?? undefined
        : undefined,
      content: (
        <>
          <p className="lesson-lab-note">Back to 8p: each magnet covers <strong>{EIGHT.arc}%</strong> of its pole.</p>
          <LessonQuestion>Widen magnets to {WIDE.arc}%. Cogging will…</LessonQuestion>
          <LessonChoices
            label="Magnet width prediction"
            options={WIDTH_OPTIONS}
            value={progress.widthPrediction}
            correctId={widthDone ? CORRECT_WIDTH_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-width', prediction })}
          />
        </>
      ),
    },
    {
      id: 'wide',
      label: `Turn with ${WIDE.arc}% magnets`,
      status: wideDone ? 'done' : progress.widthPrediction !== null ? 'active' : 'locked',
      summary: wideDone
        ? `${swing(wide)} (${timesBigger(eight, wide)}× bigger)`
        : undefined,
      content: !wideDone ? (
        <>
          <p className="lesson-lab-note">Sweep the 8-pole rotor with <strong>{WIDE.arc}%</strong> magnets.</p>
          {solveButton(`Turn ${WIDE.arc}% rotor`, [rotorKey(WIDE)], WIDE)}
        </>
      ) : (
        <p className="lesson-lab-note">
          {WIDE.arc}% jumped cogging from {swing(eight)} to <strong>{swing(wide)}</strong> ({timesBigger(eight, wide)}×).
        </p>
      ),
    },
    {
      id: 'tuned',
      label: `Hunt sweet spot (${TUNED.arc}%)`,
      status: widthDone ? 'done' : wideDone ? 'active' : 'locked',
      summary: widthDone
        ? `${swing(tuned)} (${percentOf(eight, tuned)} of ${EIGHT.arc}%)`
        : undefined,
      content: !widthDone ? (
        <>
          <Ch3Verdict tone="info" title={`${WIDE.arc}% got worse: ${swing(eight)} → ${swing(wide)}`} tag={`${timesBigger(eight, wide)}×`}>
            <p className="ch3-verdict-body">Try <strong>{TUNED.arc}%</strong> magnets for edge cancellation.</p>
          </Ch3Verdict>
          {solveButton(`Turn ${TUNED.arc}% rotor`, [rotorKey(TUNED)], TUNED)}
        </>
      ) : (
        <p className="lesson-lab-note">
          {TUNED.arc}% dropped cogging to <strong>{swing(tuned)}</strong> ({percentOf(eight, tuned)} of {EIGHT.arc}%).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'Edge cancellation sweet spot',
      status: widthDone ? 'done' : 'locked',
      summary: widthDone ? `${TUNED.arc}% → ${swing(tuned)}` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.widthPrediction === CORRECT_WIDTH_PREDICTION ? 'good' : 'bad'}
          title={`Sweet spot at ${TUNED.arc}%: ${swing(tuned)} (${percentOf(eight, tuned)})`}
          tag={verdictTag(progress.widthPrediction === CORRECT_WIDTH_PREDICTION)}
        >
          <ul className="ch3-verdict-list">
            <li>{WIDE.arc}% jumped to <strong>{swing(wide)}</strong> ({timesBigger(eight, wide)}×); {TUNED.arc}% fell to <strong>{swing(tuned)}</strong>.</li>
            <li>At {TUNED.arc}%, leading and trailing edges oppose each other. Just +4% ({EIGHT.arc}%) jumps cogging {timesBigger(tuned, eight)}×.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const skewSelector = (
    <div className="back-emf-field">
      <span>Magnet twist (end to end)</span>
      <LessonSegmented
        stretch
        label="Skew in notches"
        value={skewMode.id}
        onChange={selectSkew}
        options={SKEW_MODES.map((mode) => ({ id: mode.id, label: mode.label }))}
      />
    </div>
  );

  const skewSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Slant magnets 1 notch (${eight ? eight.notch_mech_deg.toFixed(0) : '15'}°)`,
      status: progress.skewPrediction !== null ? 'done' : 'active',
      summary: progress.skewPrediction
        ? optionLabel(SKEW_OPTIONS, progress.skewPrediction) ?? undefined
        : undefined,
      content: (
        <>
          <p className="lesson-lab-note">
            Twisting 1 notch (<strong>{eight ? eight.notch_mech_deg.toFixed(0) : '…'}°</strong>) spreads slices across the notch.
          </p>
          <LessonQuestion>Cogging of the {EIGHT.arc}% rotor will…</LessonQuestion>
          <LessonChoices
            label="Skew prediction"
            options={SKEW_OPTIONS}
            value={progress.skewPrediction}
            correctId={skewDone ? CORRECT_SKEW_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-skew', prediction })}
          />
        </>
      ),
    },
    {
      id: 'twist',
      label: 'Twist the magnets',
      status: skewDone ? 'done' : progress.skewPrediction !== null ? 'active' : 'locked',
      summary: skewDone
        ? `${skewMode.label} · ${skewSwing(skewMode.fraction, skewMode.steps)}`
        : undefined,
      content: (
        <>
          <p className="lesson-lab-note">
            Try <strong>½ notch</strong>, then <strong>1 notch</strong>. Check Side &amp; 3D skew views.
          </p>
          {skewSelector}
        </>
      ),
    },
    {
      id: 'result',
      label: '1-notch skew tradeoff',
      status: skewDone ? 'done' : 'locked',
      summary: skewDone ? `${swing(eight)} → ${skewSwing(1)} (−${skewLossPct}% τ)` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.skewPrediction === CORRECT_SKEW_PREDICTION ? 'good' : 'bad'}
            title={`1 notch: ${swing(eight)} → ${skewSwing(1)} (−${skewLossPct}% τ)`}
            tag={verdictTag(progress.skewPrediction === CORRECT_SKEW_PREDICTION)}
          >
            <ul className="ch3-verdict-list">
              <li>½ notch leaves <strong>{skewSwing(0.5)}</strong>; full cancel needs 1 notch.</li>
              <li><strong>{SKEW_PIECES} straight steps</strong> leave {skewSwing(1, SKEW_PIECES)} without curved magnets.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Skew tradeoff"
            equation="1 notch → ~0 cogging · τ = sin(x)/x"
            tone="cyan"
          />
          {skewSelector}
        </>
      ),
    },
  ];

  const loadSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Switch current ON (${HEAT_W} W)`,
      status: progress.loadPrediction !== null ? 'done' : 'active',
      summary: progress.loadPrediction
        ? optionLabel(LOAD_OPTIONS, progress.loadPrediction) ?? undefined
        : undefined,
      content: (
        <>
          <p className="lesson-lab-note">
            Drive the 8p motor at <strong>{HEAT_W} W</strong> ({fmtTorque(DRIVEN_NM)} avg).
          </p>
          <LessonQuestion>Under load, torque swing will be…</LessonQuestion>
          <LessonChoices
            label="Load prediction"
            options={LOAD_OPTIONS}
            value={progress.loadPrediction}
            correctId={labDone ? CORRECT_LOAD_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-load', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Drive 8p & 14p at ${HEAT_W} W`,
      status: labDone ? 'done' : progress.loadPrediction !== null ? 'active' : 'locked',
      summary: labDone
        ? `8p: ${loadSwingText(loadEight)} · 14p: ${loadSwingText(loadFourteen)}`
        : undefined,
      content: !labDone ? (
        <>
          <p className="lesson-lab-note">Drive both <strong>8p</strong> and <strong>14p</strong> motors at {HEAT_W} W.</p>
          {solveButton(`Drive both at ${HEAT_W} W`, LOADED_POLES.map(loadedKey))}
        </>
      ) : (
        <p className="lesson-lab-note">
          At {HEAT_W} W: 8p swings <strong>{loadSwingText(loadEight)}</strong>, 14p swings <strong>{loadSwingText(loadFourteen)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'Under load & gearbox feel',
      status: labDone ? 'done' : 'locked',
      summary: labDone ? `8p: ${loadSwingText(loadEight)} · 14p: ${loadSwingText(loadFourteen)}` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.loadPrediction === CORRECT_LOAD_PREDICTION ? 'good' : 'bad'}
          title={`Current doesn’t erase notches: 8p swings ${loadSwingText(loadEight)}`}
          tag={verdictTag(progress.loadPrediction === CORRECT_LOAD_PREDICTION)}
        >
          <ul className="ch3-verdict-list">
            <li>8p: <strong>{loadSwingText(loadEight)}</strong> ({rippleShare(loadEight)} ripple) vs. 14p: <strong>{loadSwingText(loadFourteen)}</strong> ({rippleShare(loadFourteen)}).</li>
            <li>Through a {EXAMPLE_GEAR_RATIO}:1 gearbox: <strong>{atJoint(loadSwing(loadEight))}</strong> (8p) vs. <strong>{atJoint(loadSwing(loadFourteen))}</strong> (14p).</li>
          </ul>
        </Ch3Verdict>
      ),
    },
    {
      id: 'bonus',
      label: `Bonus: skew under load (${HEAT_W} W)`,
      status: skewLoadDone ? 'done' : labDone ? 'pending' : 'locked',
      summary: skewLoadDone
        ? `1 notch: ${skewLoadSwing('full')} swing`
        : labDone ? 'Optional · multi-slice FEA' : undefined,
      content: (
        <>
          {skewLoadDone ? (
            <ol className="mc-derivation">
              <li>1 notch cuts loaded swing {skewLoadSwing('none')} → <strong>{skewLoadSwing('full')}</strong> (3 steps: {skewLoadSwing('stepped')}).</li>
              <li>Avg torque: {skewLoadTorque('none')} → {skewLoadTorque('full')}.</li>
            </ol>
          ) : (
            <>
              <p className="lesson-lab-note">Solve 8p at {HEAT_W} W across all skew modes (~1 min).</p>
              {solveButton('Drive skewed rotors', skewLoadKeys, undefined, 'load')}
            </>
          )}
          {skewLoadOf('none') ? (
            <div className="back-emf-field">
              <span>Skew under load</span>
              <LessonSegmented
                stretch
                label="Skew under load"
                value={loadSkew}
                onChange={(id) => { setLoadSkew(id as SkewLoad); setCanvasView('load'); }}
                options={SKEW_MODES.map((mode) => ({
                  id: mode.id, label: mode.label, disabled: skewLoadOf(mode.id) === null,
                }))}
              />
            </div>
          ) : null}
        </>
      ),
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <>
      <Ch3Disclosure title="Recap: L16–17 → Cogging" badge="L16–18">
        {coggingRecap}
      </Ch3Disclosure>
      <LessonAccordion
        label="Turn the shaft steps"
        resetKey={panel}
        recommendedId={progress.feelPrediction === null ? 'predict' : !feelDone ? 'run' : 'result'}
        items={feelSections}
      />
    </>
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="More poles steps"
      resetKey={panel}
      recommendedId={progress.polesPrediction === null ? 'predict' : !polesDone ? 'run' : 'result'}
      items={polesSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Magnet width steps"
      resetKey={panel}
      recommendedId={progress.widthPrediction === null ? 'predict' : !wideDone ? 'wide' : !widthDone ? 'tuned' : 'result'}
      items={widthSections}
    />
  ) : panel === 'skew' ? (
    <LessonAccordion
      label="Skew steps"
      resetKey={panel}
      recommendedId={progress.skewPrediction === null ? 'predict' : !skewDone ? 'twist' : 'result'}
      items={skewSections}
    />
  ) : (
    <LessonAccordion
      label="Under load steps"
      resetKey={panel}
      recommendedId={progress.loadPrediction === null ? 'predict' : !labDone ? 'run' : 'result'}
      items={loadSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'load' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const rotors = panel === 'check' ? PANEL_ROTORS.load : PANEL_ROTORS[panel];
  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = [
    ...(panel === 'skew'
      ? [{ id: 'side' as const, label: 'Side view' }, { id: '3d' as const, label: '3D skew' }]
      : []),
    { id: 'motor', label: 'End view' },
    ...(panel !== 'skew' ? [{ id: 'motor3d' as const, label: '3D motor', disabled: !design }] : []),
    { id: 'curve', label: 'Cogging curve', disabled: progress.feelPrediction === null },
    ...(panel === 'load' && skewLoadOf('none') ? [{ id: 'load' as const, label: 'Torque under load' }] : []),
    { id: 'results', label: 'Results', disabled: !feelDone },
  ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView
    : canvasView === 'load' && feelDone ? 'results' : views[0].id;
  const shownCurve = curveOf(shown);
  const cell = (value: string | null) => value ?? PENDING;

  const chartSeries: CurveSeries[] = [];
  if (panel === 'skew' && eight) {
    chartSeries.push({ label: 'Straight magnets', values: notch(eight), notchDeg: eight.notch_mech_deg });
    if (skewMode.fraction > 0) {
      chartSeries.push({
        label: skewMode.readout, alt: true,
        values: skewed(skewMode.fraction, skewMode.steps), notchDeg: eight.notch_mech_deg,
      });
    }
  } else {
    if (eight && shownKey !== rotorKey(EIGHT)) {
      chartSeries.push({ label: rotorName(EIGHT), values: notch(eight), notchDeg: eight.notch_mech_deg });
    }
    if (shownCurve) {
      chartSeries.push({
        label: rotorName(shown), alt: shownKey !== rotorKey(EIGHT),
        values: notch(shownCurve), notchDeg: shownCurve.notch_mech_deg,
      });
    }
  }
  const measured = ALL_ROTORS.filter((rotor) => curveOf(rotor) !== null);
  const aboutAverage = (data: SkewLoadLessonData) => data.torque_Nm.slice(0, -1).map((value) => value - data.avg_torque_Nm);
  const straightLoad = skewLoadOf('none');
  const shownSkewLoad = skewLoadOf(loadSkew);
  const shownSkewMode = SKEW_MODES.find((mode) => mode.id === loadSkew) ?? SKEW_MODES[0];
  const loadSeries: CurveSeries[] = [];
  if (straightLoad) {
    loadSeries.push({
      label: 'Straight magnets', values: aboutAverage(straightLoad), notchDeg: eight?.notch_mech_deg ?? 15,
      swing: straightLoad.peak_to_peak_Nm,
    });
  }
  if (shownSkewLoad && loadSkew !== 'none') {
    loadSeries.push({
      label: shownSkewMode.readout, alt: true, values: aboutAverage(shownSkewLoad), notchDeg: eight?.notch_mech_deg ?? 15,
      swing: shownSkewLoad.peak_to_peak_Nm,
    });
  }
  const skewCaption = skewMode.id === 'none'
    ? 'Each magnet’s edge is straight, so its whole length reaches a slot together, and the whole length is tugged at once.'
    : skewMode.id === 'full'
      ? 'Each magnet’s edge now crosses one whole notch. At any moment some of its length is being pushed back and an equal part pulled forward.'
      : skewMode.id === 'stepped'
        ? `Each magnet is ${SKEW_PIECES} straight pieces, each a third of a notch further round. The pieces pull at different moments, so most of the tug cancels.`
        : 'Each magnet’s edge crosses half a notch. Part of the tug cancels, but not all of it.';

  const skewTwistDeg = skewMode.fraction * (eight?.notch_mech_deg ?? 15);
  const skewAngleLabel = skewMode.fraction === 0
    ? '0.0° (straight)'
    : skewMode.steps > 0
      ? `${SKEW_PIECES} × ${(skewTwistDeg / SKEW_PIECES).toFixed(1)}°`
      : `${skewTwistDeg.toFixed(1)}°`;
  const skewCoggingLeft = progress.skewPrediction === null
    ? PENDING
    : skewMode.fraction === 1 && !progress.skewTried
      ? PENDING
      : skewSwing(skewMode.fraction, skewMode.steps);
  const skewKeptVal = skewKept(skewMode);
  const skewKeptLabel = progress.skewPrediction !== null && skewKeptVal !== null
    ? `${(skewKeptVal * 100).toFixed(1)}%`
    : PENDING;

  const stageHud = (
    <div className="ch3-stage-hud" aria-label="Active rotor cogging summary">
      <span className="ch3-hud-chip is-amber">
        <span>Rotor</span>
        <strong>{shown.poles}p · {shown.arc}% arc</strong>
      </span>
      {shownCurve ? (
        <span className={`ch3-hud-chip${shownCurve.peak_to_peak_Nm < 0.08 ? ' is-emerald' : ' is-rose'}`}>
          <span>Cogging</span>
          <strong>{fmtSwing(shownCurve.peak_to_peak_Nm)}</strong>
        </span>
      ) : null}
      {panel === 'skew' ? (
        <span className="ch3-hud-chip is-cyan">
          <span>Skew</span>
          <strong>{skewMode.label} ({skewAngleLabel})</strong>
        </span>
      ) : shownCurve ? (
        <span className="ch3-hud-chip is-cyan">
          <span>Notches</span>
          <strong>{shownCurve.notches_per_turn}/turn</strong>
        </span>
      ) : null}
    </div>
  );

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport label={`${SLOTS} slots · ${shown.poles} poles · magnets cover ${shown.arc}% · no current`} className="mc-field-viewport">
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
  ) : shownView === 'motor3d' ? (
    <LessonLabViewport label={`3D motor · ${SLOTS} slots · ${rotorName(shown)} · drag to orbit`} className="mc-field-viewport">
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
  ) : shownView === 'side' ? (
    <LessonLabViewport label="The rotor from the side, unrolled flat · and its cogging" className="is-centered">
      <div className="ch4-heat-board">
        {progress.skewPrediction !== null ? (
          <SkewSummaryStrip
            angleLabel={skewAngleLabel}
            coggingLeftLabel={skewCoggingLeft}
            torqueKeptLabel={skewKeptLabel}
            isFullCancel={skewMode.id === 'full' || skewMode.id === 'stepped'}
          />
        ) : null}
        <div className="ch3-visual-board">
          <SkewSideView skewFraction={skewMode.fraction} steps={skewMode.steps}
            notchDeg={eight?.notch_mech_deg ?? 15} poles={EIGHT.poles} arcPct={EIGHT.arc} />
          {chartSeries.length > 0 ? <CoggingChart series={chartSeries} /> : null}
          <p className="mc-caption">{skewCaption}{chartSeries.length > 0 ? ` ${REPEAT_NOTE}` : ''}</p>
        </div>
      </div>
    </LessonLabViewport>
  ) : shownView === '3d' ? (
    <LessonLabViewport label="The rotor inside a see-through stator · drag to turn it" className="mc-field-viewport">
      {stageHud}
      <div className="mc-skew-3d-stack">
        <React.Suspense fallback={<p className="mc-empty">Drawing the rotor…</p>}>
          <LessonSkewRotor3D
            slots={SLOTS} poles={EIGHT.poles} arcPct={EIGHT.arc}
            skewDeg={skewTwistDeg} steps={skewMode.steps}
            camera={camera.preset} cameraNonce={camera.nonce}
            label="The rotor in three dimensions, with its magnets straight, slanted or stepped"
          />
        </React.Suspense>
        <p className="mc-caption">{skewCaption} Magnets: red N, blue S. Outlined tips show stator slots.</p>
      </div>
    </LessonLabViewport>
  ) : shownView === 'load' ? (
    <LessonLabViewport label={`8 poles at ${HEAT_W} W · torque about its average · ${CHART_SPAN_DEG}° of rotor turn`} className="is-centered">
      <div className="ch3-visual-board">
        <div className="ch3-board-head">
          <div>
            <h3 className="ch3-board-title">Loaded torque ripple (mean subtracted)</h3>
            <p className="ch3-board-sub">8 poles @ {HEAT_W} W: straight magnets vs. skewed rotor slices.</p>
          </div>
          <span className="ch3-badge is-cyan">{shownSkewMode.label}</span>
        </div>
        <CoggingChart series={loadSeries} zeroLabel="average" label="Torque under load against rotor angle, about its average" />
        <p className="mc-caption">
          {REPEAT_NOTE}
          {shownSkewLoad ? ` ${shownSkewMode.readout}: averages ${fmtTorque(shownSkewLoad.avg_torque_Nm)} and swings ${fmtSwing(shownSkewLoad.peak_to_peak_Nm)}.` : ' The skewed rotor is still being solved.'}
        </p>
      </div>
    </LessonLabViewport>
  ) : shownView === 'curve' ? (
    <LessonLabViewport label={`Torque with no current · ${CHART_SPAN_DEG}° of rotor turn`} className="is-centered">
      {chartSeries.length > 0 ? (
        <div className="ch3-visual-board">
          <div className="ch3-board-head">
            <div>
              <h3 className="ch3-board-title">Zero-current cogging waveform</h3>
              <p className="ch3-board-sub">{REPEAT_NOTE}</p>
            </div>
            <span className="ch3-badge is-amber">{rotorName(shown)}</span>
          </div>
          <CoggingChart series={chartSeries} />
        </div>
      ) : <p className="mc-empty">{busy ? solvingNote : 'Turn the shaft to read its torque.'}</p>}
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label={`${SLOTS}-slot stator · cogging of each rotor`} className="is-centered">
      <div className="ch4-heat-board">
        <CoggingScoreBoard
          slots={SLOTS}
          items={measured.map((rotor) => {
            const data = curveOf(rotor)!;
            const loaded = rotor.arc === EIGHT.arc ? loadOf(rotor.poles) : null;
            const lSwing = loadSwing(loaded);
            const isBase = rotorKey(rotor) === rotorKey(EIGHT);
            return {
              key: rotorKey(rotor),
              label: rotorName(rotor),
              swingNm: data.peak_to_peak_Nm,
              shareOfEightLabel: isBase ? 'reference' : eight ? `${Math.round((data.peak_to_peak_Nm / eight.peak_to_peak_Nm) * 100)}% of 8p` : PENDING,
              notches: data.notches_per_turn,
              loadSwingLabel: lSwing !== null ? fmtSwing(lSwing) : null,
              active: rotorKey(rotor) === shownKey,
              onSelect: () => setShown(rotor),
            };
          })}
        />
        <div className="mc-board">
          <table className="mc-table is-plain">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">Cogging swing</th>
                <th scope="col">Against 8 poles</th>
                <th scope="col">Notches a turn</th>
                <th scope="col">Swing under load</th>
              </tr>
            </thead>
            <tbody>
              {measured.map((rotor) => {
                const data = curveOf(rotor);
                const loaded = rotor.arc === EIGHT.arc ? loadOf(rotor.poles) : null;
                const isBase = rotorKey(rotor) === rotorKey(EIGHT);
                return (
                  <tr key={rotorKey(rotor)} className={rotorKey(rotor) === shownKey ? 'is-shown' : undefined}>
                    <th scope="row">{rotorName(rotor)}</th>
                    <td>{cell(data ? fmtSwing(data.peak_to_peak_Nm) : null)}</td>
                    <td>{cell(isBase ? 'reference' : data && eight ? `${Math.round((data.peak_to_peak_Nm / eight.peak_to_peak_Nm) * 100)}%` : null)}</td>
                    <td>{cell(data ? String(data.notches_per_turn) : null)}</td>
                    <td>{cell(loadSwing(loaded) === null ? null : fmtSwing(loadSwing(loaded) ?? 0))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mc-caption">
            Swing is peak to peak (min to max). Under load is at {HEAT_W} W of copper heat.
          </p>
        </div>
      </div>
    </LessonLabViewport>
  );

  const shownLoaded = shown.arc === EIGHT.arc ? loadOf(shown.poles) : null;
  const fourthKpi = panel === 'skew'
    ? {
      label: 'Torque kept',
      value: skewKeptLabel,
      sub: skewMode.label,
      tone: 'cyan' as const,
      pending: skewKeptLabel === PENDING,
    }
    : panel === 'load'
      ? {
        label: 'Load swing',
        value: loadSwing(shownLoaded) !== null ? fmtSwing(loadSwing(shownLoaded) ?? 0) : PENDING,
        sub: shownLoaded ? `${rippleShare(shownLoaded)} of avg` : `@ ${HEAT_W} W`,
        tone: 'amber' as const,
        pending: loadSwing(shownLoaded) === null,
      }
      : {
        label: 'Vs. 10 W torque',
        value: shownCurve ? `${Math.round((shownCurve.peak_to_peak_Nm / DRIVEN_NM) * 100)}%` : PENDING,
        sub: `of ${fmtTorque(DRIVEN_NM)} ref`,
        tone: shownCurve && shownCurve.peak_to_peak_Nm < 0.08 ? ('emerald' as const) : ('rose' as const),
        pending: !shownCurve,
      };

  const heroKpis = [
    {
      label: 'Cogging swing',
      value: shownCurve ? fmtSwing(shownCurve.peak_to_peak_Nm) : PENDING,
      sub: '0 A peak-to-peak',
      tone: shownCurve && shownCurve.peak_to_peak_Nm < 0.08 ? ('emerald' as const) : ('amber' as const),
      pending: !shownCurve,
    },
    {
      label: 'Notches / turn',
      value: shownCurve ? String(shownCurve.notches_per_turn) : PENDING,
      sub: `LCM(${SLOTS}, ${shown.poles})`,
      tone: 'cyan' as const,
      pending: !shownCurve,
    },
    {
      label: 'One notch',
      value: shownCurve ? `${shownCurve.notch_mech_deg.toFixed(1)}°` : PENDING,
      sub: 'mechanical angle',
      tone: 'cyan' as const,
      pending: !shownCurve,
    },
    fourthKpi,
  ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary="Zero-current cogging swing, notch count, and loaded ripple (12-slot stator)."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      <NotchStaggerGaugeSvg
        slots={SLOTS}
        poles={shown.poles}
        arcPct={shown.arc}
        coggingSwingNm={shownCurve?.peak_to_peak_Nm ?? null}
        drivenRefNm={DRIVEN_NM}
        notchesPerTurn={shownCurve?.notches_per_turn ?? null}
        notchDeg={shownCurve?.notch_mech_deg ?? null}
        magnetsInStep={shownCurve?.magnets_in_step ?? null}
        showStagger={polesDone}
      />
      <section className="lesson-lab-card" aria-label="Rotor on show">
        <h3>{rotorName(shown)}</h3>
        <dl className="back-emf-readout">
          <Readout label="Peak-to-peak range" value={shownCurve ? `${shownCurve.min_Nm.toFixed(2)} to +${shownCurve.max_Nm.toFixed(2)} N·m` : null} />
          <Readout label="Magnets in step" value={shownCurve && polesDone ? String(shownCurve.magnets_in_step) : null}
            formula="hitting slots at the same instant" />
          {panel === 'skew' && progress.skewPrediction !== null ? (
            <Readout label={skewMode.readout}
              value={skewMode.fraction === 1 && !progress.skewTried ? null : skewSwing(skewMode.fraction, skewMode.steps)}
              formula={eight ? `torque kept: ${((skewKept(skewMode) ?? 1) * 100).toFixed(1)}%` : null} />
          ) : null}
          {panel === 'load' && straightLoad ? (
            <Readout label={`Loaded · ${shownSkewMode.readout.toLowerCase()}`}
              value={shownSkewLoad ? fmtSwing(shownSkewLoad.peak_to_peak_Nm) : null}
              formula={shownSkewLoad ? `avg ${fmtTorque(shownSkewLoad.avg_torque_Nm)} (${((shownSkewLoad.avg_torque_Nm / straightLoad.avg_torque_Nm) * 100).toFixed(1)}%)` : null} />
          ) : null}
        </dl>
      </section>
      <Ch3Disclosure title="Cogging laws" badge="5 rules">
        <ol className="mc-derivation">
          <li><strong>Zero-current pull:</strong> cogging comes from magnets pulling on stator teeth, not coil current.</li>
          <li><strong>Stagger notches:</strong> higher LCM(slots, poles) puts fewer magnets in step and cancels pulls.</li>
          <li><strong>Magnet width:</strong> has a narrow sweet spot (70% here) where leading and trailing edges cancel.</li>
          <li><strong>Skew:</strong> 1 full notch of twist (or 3 straight steps) averages cogging away for a few % torque.</li>
          <li><strong>Under load &amp; gears:</strong> plain sine current does not erase cogging, and gearboxes multiply it by N.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge="24 pos/notch">
        <p className="lesson-lab-note">Each cogging curve solves 24 remeshed rotor angles across one notch at 0 A using Lesson 16’s 12-slot stator. Very small values (14-pole) sit near the mesh-noise floor.</p>
        <p className="lesson-lab-note">No-load skew averages the straight curve over the twist span (kept torque = sin(x)/x, or sin(N·d/2)/(N·sin(d/2)) for {SKEW_PIECES} steps: {eight ? `${(steppedSkewTorqueFactor(1, eight.notch_elec_deg, SKEW_PIECES) * 100).toFixed(1)}%` : '~96%'}).</p>
        <p className="lesson-lab-note">Loaded skew solves multi-slice FEA (5 slices smooth, 3 slices stepped) at {HEAT_W} W copper heat, ignoring end effects.</p>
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
              {shownView === '3d' ? (
                <LessonDockGroup label="Look from">
                  <LessonSegmented
                    label="Look from"
                    value={camera.preset}
                    onChange={(preset) => setCamera((current) => ({ preset: preset as SkewCameraPreset, nonce: current.nonce + 1 }))}
                    options={CAMERA_PRESETS}
                  />
                </LessonDockGroup>
              ) : null}
              {shownView === 'motor3d' ? (
                <>
                  <span ref={setThreeDockSlot} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} />
                  <LessonDockGroup label="Camera">
                    <LessonDockToggle pressed={false} onChange={() => setThreeResetSignal((n) => n + 1)}
                      title="Reset 3D camera view">Reset view</LessonDockToggle>
                  </LessonDockGroup>
                </>
              ) : null}
              {shownView !== 'results' && shownView !== 'load' && rotors.length > 1 ? (
                <LessonDockGroup label="Rotor">
                  <LessonSegmented
                    label="Rotor on show"
                    value={shownKey}
                    onChange={(key) => setShown(rotors.find((rotor) => rotorKey(rotor) === key) ?? EIGHT)}
                    options={rotors.map((rotor) => ({
                      id: rotorKey(rotor),
                      label: panel === 'solve' ? `${rotor.arc}% magnets` : `${rotor.poles} poles`,
                    }))}
                  />
                </LessonDockGroup>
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
              restart={false}
              tone={knowledgePassed ? 'good' : undefined}
              hint={knowledgePassed
                ? 'Lesson complete. Next: Lesson 19 torque–speed envelope.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 18.`}
            >
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('load')}>← Review</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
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
          title="Cogging lab"
          label="Current exercise"
          footer={(
            <LessonNextStep restart={false} hint={footerHint} tone={solveError ? 'warn' : undefined}>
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
                {onRestart ? <LessonLink onClick={onRestart}>Restart</LessonLink> : null}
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
