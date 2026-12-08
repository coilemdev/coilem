import React from 'react';
import { KnowledgeCheck } from './KnowledgeCheck';
import { useLessonSolveAbort } from './useLessonSolveAbort';
import {
  LessonAccordion,
  LessonChoices,
  LessonDock,
  LessonDockGroup,
  LessonGoal,
  LessonLab,
  LessonLabCanvas,
  LessonLabPanel,
  LessonLabStage,
  LessonLabViewport,
  LessonLink,
  LessonNextStep,
  LessonOpenWorkspaceContext,
  LessonSegmented,
  LessonTerms,
  LessonQuestion,
} from './lab/LessonLab';
import type { LessonAccordionItem, LessonTerm } from './lab/LessonLab';
import { PENDING, Readout, fmtAmps, fmtRpm, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3RecapBridge,
  Ch3Verdict,
} from './motorConstantsVisuals';
import {
  CapstoneCompareBoard,
  CapstoneScoreBoard,
  CapstoneSpecGaugeSvg,
  InteractiveEfficiencyMap,
  InteractiveTorqueSpeedChart,
} from './chapterSixVisuals';
import type {
  CapstoneCandidateRow,
  CapstoneSpecLineView,
  EfficiencyMapMarker,
  EnvelopeChartMarker,
  EnvelopeChartSeries,
} from './chapterSixVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  ArmJointDesignData, ArmJointMotor, ArmJointMotorsData, MotorConstantsGeometryData,
} from './lessonSolveTypes';
import {
  ARM, ARM_INERTIA_KG_M2, BASE_TURNS, CORRECT_FEEL_PREDICTION, CORRECT_HEAT_PREDICTION, CORRECT_POSE_PREDICTION,
  CORRECT_SIZE_PREDICTION, MOTORS_KEY, POSES, RATIOS, SPEC, STACKS_MM, TURNS,
  armJointLabReducer, checkDesign, completedArmJointLabProgress, createArmJointLabProgress, currentSolveKey,
  gearComplete, gearFits, gravityTorqueNm, handEstimate, hasSolved, readStoredArmJointProgress, sizeComplete,
  specComplete, verifyComplete, windComplete, windingFits,
} from './armJointLab';
import type {
  DesignCheck, FeelPrediction, HandEstimate, HeatPrediction, PoseId, PosePrediction, ScoreId, SizePrediction,
} from './armJointLab';
import type { PowerSplit } from './lossesLab';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { LessonDriveTrain } from './LessonDriveTrain';
import { GEARBOX_SLOWDOWN, GEARBOX_STAGES } from './gearboxStages';
import type { GearboxCameraPreset } from './LessonGearbox3D';
import { MotorCanvas, NO_CANVAS_OVERLAYS } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import type { MotorConfig } from '../../public/model';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonTwentyTwoArmJointProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type AfterGear = 'wind' | 'verify' | 'check';
type Panel = LearningLessonStage | AfterGear;
type CanvasView =
  | 'arm' | 'spec' | 'motors' | 'motor' | '3d' | 'fit' | 'winding'
  | 'score' | 'curve' | 'map' | 'train' | 'gear3d' | 'compare';
type PointId = 'hold' | 'lift' | 'burst';

const LessonGearbox3D = React.lazy(() => (
  import('./LessonGearbox3D').then((module) => ({ default: module.LessonGearbox3D }))
));

const LESSON_ID = 'arm-joint';

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Spec', title: 'Turn the arm into numbers', summary: 'A motor is designed for a job. First turn the bench-top arm into a quantitative shoulder spec.' },
  { id: 'mesh', label: 'Size', title: 'Size the stack length', summary: 'Lesson 19’s 120 mm motor comes in 10, 20, and 40 mm stacks. Compare all three in still air.' },
  { id: 'solve', label: 'Gear', title: 'Pick a motor & gearbox', summary: 'Pair a stack length with a gear ratio that holds 10 N·m all day while keeping reflected rotor feel under 25%.' },
  { id: 'wind', label: 'Wind', title: 'Fit the winding to 24 V / 15 A', summary: 'Turns never change Km or heat; they trade volts for amps so burst and lift both fit the drive.' },
  { id: 'verify', label: 'Solve', title: 'Verify on coilEM’s maps', summary: 'Solve your exact motor and check Hold, Lift, Burst, and Feel on the Torque–speed & Efficiency maps.' },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five capstone exercises are complete.' },
];

const POSE_OPTIONS: ReadonlyArray<{ id: PosePrediction; label: string }> = [
  { id: 'down', label: 'Hanging straight down' },
  { id: 'out', label: 'Straight out, level' },
  { id: 'up', label: 'Pointing straight up' },
];
const SIZE_OPTIONS: ReadonlyArray<{ id: SizePrediction; label: string }> = [
  { id: 'same', label: 'About the same as the 40 mm motor’s' },
  { id: 'half', label: 'About half of it' },
  { id: 'quarter', label: 'About a quarter of it' },
];
const FEEL_OPTIONS: ReadonlyArray<{ id: FeelPrediction; label: string }> = [
  { id: 'short', label: 'Design A: the short motor, 20:1' },
  { id: 'long', label: 'Design B: the long motor, 5:1' },
  { id: 'same', label: 'About the same' },
];
const HEAT_OPTIONS: ReadonlyArray<{ id: HeatPrediction; label: string }> = [
  { id: 'half', label: 'Half' },
  { id: 'same', label: 'The same' },
  { id: 'double', label: 'Double' },
];
const POINT_OPTIONS: ReadonlyArray<{ id: PointId; label: string }> = [
  { id: 'hold', label: 'Hold' },
  { id: 'lift', label: 'Lift' },
  { id: 'burst', label: 'Burst' },
];
const SCORE_LABELS: Record<ScoreId, string> = { hold: 'Hold', lift: 'Lift', burst: 'Burst', feel: 'Feel' };

const TERMS: readonly LessonTerm[] = [
  { term: 'Spec', definition: 'Quantitative requirements for a joint: continuous hold torque, lifting speed, peak burst torque, reflected inertia feel limit, DC bus voltage, and inverter current limit.' },
  { term: 'Gravity torque', definition: 'Weight times horizontal lever distance from the joint. Largest when the arm is horizontal (0°).' },
  { term: 'All-day torque', definition: 'Torque a motor holds continuously in still air without exceeding its winding temperature limit (Lesson 15).' },
  { term: 'Burst torque', definition: 'Short peak push above continuous torque to accelerate the arm, bounded by inverter current and steel saturation (Lesson 14).' },
  { term: 'Reflected inertia', definition: 'How heavy the rotor feels at the joint: J_rotor × N² (Lessons 17 & 21).' },
  { term: 'No-load speed', definition: 'Speed where motor back-EMF matches the DC bus (Lesson 9); sets an upper speed bound before field weakening.' },
  { term: 'Hand estimate', definition: 'First-pass sizing using scaling laws before full nonlinear FEM verification on coilEM’s torque–speed & efficiency maps.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'worst-pose',
    prompt: 'The payload doubles to 2 kg. The arm still weighs 2 kg. What does the shoulder now have to hold, straight out?',
    options: ['About 10 N·m, as before.', 'About 15 N·m.', 'About 20 N·m.'],
    correctIndex: 1,
    explanation: 'The load’s share doubles from 4.9 to 9.8 N·m while the arm’s own 4.9 N·m stays constant. Together that is 14.7 N·m, because the arm’s own mass is always part of the spec.',
  },
  {
    id: 'small-motor',
    prompt: 'You swap a motor for one half as long and double the gear ratio so the joint holds the same torque. How does the rotor now feel at the joint?',
    options: ['Half as heavy.', 'The same.', 'Twice as heavy.'],
    correctIndex: 2,
    explanation: 'Half the length gives half the rotor inertia, but doubling the gear ratio multiplies reflected inertia by 2² = 4: (1/2) × 4 = 2× heavier.',
  },
  {
    id: 'burst-current',
    prompt: 'A design holds and lifts, but its burst needs more current than the controller gives. The motor and gearbox must stay. What do you change?',
    options: ['Wind it with more turns.', 'Wind it with fewer turns.', 'Nothing can be done.'],
    correctIndex: 0,
    explanation: 'More turns increase Kt (N·m/A), lowering burst current at the cost of lowering base/no-load speed on the same DC bus.',
  },
];

const fmtHeat = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString()} W`;
const fmtPct = (value: number) => `${value < 10 ? value.toFixed(0) : value.toFixed(1)}%`;
const fmtShare = (share: number) => `${share < 0.1 ? (share * 100).toFixed(1) : Math.round(share * 100)}%`;
const fmtInertia = (value: number) => `${value.toFixed(value < 0.01 ? 5 : 3)} kg·m²`;
const fmtKt = (value: number) => `${value.toFixed(3)} N·m/A`;
const mark = (ok: boolean) => (ok ? '✓' : '✗');
const tone = (ok: boolean) => (ok ? 'is-ok' : 'is-bad');
const motorName = (stackMm: number) => `${stackMm} mm motor`;

/** The arm on its bench, from the side, with gravity's pull on the load and on the arm itself. */
function ArmPicture({ angleDeg, showNumbers }: { angleDeg: number; showNumbers: boolean }) {
  const shoulder = { x: 170, y: 220 };
  const length = 180;
  const radians = (angleDeg * Math.PI) / 180;
  const tip = { x: shoulder.x + length * Math.cos(radians), y: shoulder.y - length * Math.sin(radians) };
  const middle = { x: (shoulder.x + tip.x) / 2, y: (shoulder.y + tip.y) / 2 };
  const levelM = ARM.reachM * Math.cos(radians);
  const torque = gravityTorqueNm(angleDeg);
  const arrow = (x: number, y: number, size: number) => `M ${x} ${y} v ${size} m -5 -8 l 5 8 l 5 -8`;
  return (
    <svg className="mc-arm ch3-svg-frame" viewBox="0 0 600 420" role="img"
      aria-label={`A robot arm on a bench, ${Math.abs(angleDeg)} degrees ${angleDeg < 0 ? 'below' : 'above'} level, with a load in its hand`}>
      <line x1={40} y1={396} x2={560} y2={396} className="mc-arm-bench" />
      <text x={548} y={414} textAnchor="end" className="mc-train-name">Bench</text>
      <rect x={156} y={shoulder.y} width={28} height={396 - shoulder.y} className="mc-arm-column" />
      {showNumbers && Math.abs(levelM) > 0.01 ? (
        <g>
          <line x1={shoulder.x} y1={shoulder.y} x2={tip.x} y2={shoulder.y} className="mc-arm-level" />
          <line x1={tip.x} y1={shoulder.y} x2={tip.x} y2={tip.y} className="mc-arm-level" />
          <text x={(shoulder.x + tip.x) / 2} y={shoulder.y + (angleDeg > 0 ? 20 : -14)} textAnchor="middle" className="mc-train-speed">
            {levelM.toFixed(2)} m horizontal lever
          </text>
        </g>
      ) : null}
      <line x1={shoulder.x} y1={shoulder.y} x2={tip.x} y2={tip.y} className="mc-arm-link" />
      <circle cx={shoulder.x} cy={shoulder.y} r={17} className="mc-arm-joint" />
      <rect x={tip.x - 13} y={tip.y - 13} width={26} height={26} rx={4} className="mc-arm-load" />
      <path d={arrow(middle.x, middle.y + 6, 48)} className="mc-arm-force" />
      <path d={arrow(tip.x, tip.y + 16, 28)} className="mc-arm-force" />
      <text x={shoulder.x - 26} y={shoulder.y - 24} textAnchor="end" className="mc-train-name">Shoulder</text>
      <g>
        <text x={400} y={66} className="mc-train-name">Payload</text>
        <text x={400} y={86} className="mc-train-value">{ARM.payloadKg} kg at {ARM.reachM} m</text>
        <text x={400} y={120} className="mc-train-name">Arm link</text>
        <text x={400} y={140} className="mc-train-value">{ARM.armKg} kg at midpoint</text>
        <text x={400} y={174} className="mc-train-name">Gravity torque</text>
        <text x={400} y={198} className="mc-arm-torque">{showNumbers ? fmtTorque(torque) : '?'}</text>
      </g>
    </svg>
  );
}

/** The three candidate motors from the side, drawn to the same scale. */
function MotorLengths({ picked }: { picked: number | null }) {
  const scale = 2.2;
  const top = 44;
  const height = 116;
  let x = 78;
  return (
    <svg className="mc-arm ch3-svg-frame" viewBox="0 0 600 226" role="img"
      aria-label="Side view of three motors of the same 120 millimeter diameter: 10, 20 and 40 millimeters long. The 40 millimeter one is Lesson 19's.">
      <text x={300} y={20} textAnchor="middle" className="mc-train-name">Side view · identical 120 mm OD · shaft points right</text>
      <path d={`M 40 ${top} V ${top + height} M 34 ${top} h 12 M 34 ${top + height} h 12`} className="mc-train-leader" />
      <text x={30} y={top + height / 2} textAnchor="middle" className="mc-train-speed" transform={`rotate(-90 30 ${top + height / 2})`}>120 mm OD</text>
      {STACKS_MM.map((stackMm) => {
        const width = stackMm * scale;
        const left = x;
        const known = stackMm === STACKS_MM[STACKS_MM.length - 1];
        x += width + 120;
        return (
          <g key={stackMm}>
            <rect x={left - 5} y={top + 6} width={5} height={height - 12} className="mc-train-copper" />
            <rect x={left + width} y={top + 6} width={5} height={height - 12} className="mc-train-copper" />
            <rect x={left} y={top} width={width} height={height} rx={3}
              className={`mc-train-motor${stackMm === picked ? ' is-picked' : ''}`} />
            <rect x={left + width + 5} y={top + height / 2 - 4} width={30} height={8} className="mc-train-shaft" />
            <text x={left + width + 22} y={top + height / 2 - 12} textAnchor="middle" className="mc-train-name">Shaft</text>
            <text x={left + width / 2} y={top + height + 24} textAnchor="middle" className="mc-train-value">{stackMm} mm stack</text>
            <text x={left + width / 2} y={top + height + 42} textAnchor="middle" className="mc-train-speed">
              {known ? 'Lesson 19’s motor' : 'shorter stack'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export const LearningLessonTwentyTwoArmJoint: React.FC<LearningLessonTwentyTwoArmJointProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(armJointLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedArmJointLabProgress()
      : readStoredArmJointProgress(readLessonSession(LESSON_ID).labProgress) ?? createArmJointLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const storedAfterRef = React.useRef<AfterGear | null>((() => {
    const value = readLessonSession(LESSON_ID).afterGear;
    return value === 'wind' || value === 'verify' || value === 'check' ? value : null;
  })());
  const [afterGear, setAfterGear] = React.useState<AfterGear | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterGear', afterGear); }, [afterGear]);
  const [geometry, setGeometry] = React.useState<MotorConstantsGeometryData | null>(null);
  const [motorsData, setMotorsData] = React.useState<ArmJointMotorsData | null>(null);
  const [designs, setDesigns] = React.useState<Record<string, ArmJointDesignData>>({});
  const [asked, setAsked] = React.useState<string | null>(null);
  const [solving, setSolving] = React.useState(false);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<{ stackMm: number | null; ratio: number | null }>(() => ({
    stackMm: progress.stackMm, ratio: progress.ratio,
  }));
  const [pose, setPose] = React.useState<PoseId>('low');
  const [point, setPoint] = React.useState<PointId>('hold');
  const [canvasView, setCanvasView] = React.useState<CanvasView>('arm');
  const [camera, setCamera] = React.useState<{ preset: GearboxCameraPreset; nonce: number }>({ preset: 'angle', nonce: 0 });
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeDockSlot, setThreeDockSlot] = React.useState<HTMLSpanElement | null>(null);
  const [gearDockSlot, setGearDockSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeResetSignal, setThreeResetSignal] = React.useState(0);
  const [knowledgePassed, setKnowledgePassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const openInWorkspace = React.useContext(LessonOpenWorkspaceContext);
  const capstoneMotorConfig = React.useMemo<MotorConfig | null>(() => {
    if (!geometry) return null;
    return {
      ...geometry.config,
      stator: {
        ...geometry.config.stator,
        stack_length_mm: progress.stackMm ?? geometry.config.stator.stack_length_mm,
      },
      winding: {
        ...geometry.config.winding,
        turns_per_coil: progress.turns ?? geometry.config.winding.turns_per_coil,
      },
    };
  }, [geometry, progress.stackMm, progress.turns]);
  const checkRef = React.useRef<HTMLDivElement | null>(null);
  const mountedRef = React.useRef(true);
  const inFlightRef = React.useRef(false);
  const solveAbort = useLessonSolveAbort();
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const specDone = specComplete(progress);
  const sizeDone = sizeComplete(progress);
  const gearDone = gearComplete(progress);
  const windDone = windComplete(progress);
  const labDone = verifyComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !specDone ? 'design'
    : !sizeDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterGear === null || !gearDone ? lessonStage
    : afterGear === 'check' && labDone ? 'check'
      : afterGear !== 'wind' && windDone ? 'verify' : 'wind';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  const motors = hasSolved(progress, MOTORS_KEY) ? motorsData?.motors ?? null : null;
  const designSolveKey = currentSolveKey(progress);
  const design = designSolveKey && hasSolved(progress, designSolveKey) ? designs[designSolveKey] ?? null : null;

  const wantMotors = (asked === MOTORS_KEY || hasSolved(progress, MOTORS_KEY)) && motorsData === null;
  const wantDesign = designSolveKey !== null && !designs[designSolveKey]
    && (asked === designSolveKey || hasSolved(progress, designSolveKey));
  const wantedKey = wantMotors ? MOTORS_KEY : wantDesign ? designSolveKey : null;
  const wantedStack = progress.stackMm;
  const wantedTurns = progress.turns;
  React.useEffect(() => {
    if (wantedKey === null || solving || solveError !== null || inFlightRef.current) return;
    inFlightRef.current = true;
    setSolving(true);
    const signal = solveAbort.start();
    const run = wantedKey === MOTORS_KEY
      ? solveClient.fetchArmJointMotors(signal).then((result) => {
        if (mountedRef.current) setMotorsData(result);
      })
      : solveClient.fetchArmJointSolve(wantedStack as number, wantedTurns as number, signal).then((result) => {
        if (mountedRef.current) setDesigns((current) => ({ ...current, [wantedKey]: result }));
      });
    run.catch((error: unknown) => {
      if (signal.aborted) return; // The learner left the lesson: not a failure.
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The solve did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(false);
    });
  }, [solveAbort, solveClient, solveError, solving, wantedKey, wantedStack, wantedTurns]);
  React.useEffect(() => {
    if (asked === MOTORS_KEY && motorsData) dispatch({ type: 'solved', key: MOTORS_KEY });
    else if (asked !== null && asked !== MOTORS_KEY && designs[asked]) dispatch({ type: 'solved', key: asked });
  }, [asked, designs, motorsData]);
  const ask = (key: string) => {
    setSolveError(null);
    setAsked(key);
  };
  const waiting = asked !== null && !hasSolved(progress, asked) && (asked === MOTORS_KEY || asked === designSolveKey);
  const busy = solving || waiting;

  React.useEffect(() => {
    if (geometry) return undefined;
    let cancelled = false;
    solveClient.fetchSpeedGearGeometry().then((result) => {
      if (!cancelled && mountedRef.current) setGeometry(result);
    }).catch(() => { /* The picture then stays blank; the solves still work. */ });
    return () => { cancelled = true; };
  }, [geometry, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'wind' || nextPanel === 'verify' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterGear(after);
    setPoint('hold');
    setCanvasView(nextPanel === 'design' ? 'arm' : nextPanel === 'mesh' ? 'motors' : nextPanel === 'solve' ? 'fit'
      : nextPanel === 'wind' ? 'winding' : 'score');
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

  const motorFor = (stackMm: number | null): ArmJointMotor | null => (
    motors?.find((motor) => motor.stack_mm === stackMm) ?? null
  );
  const estimate = (stackMm: number | null, turns: number, ratio: number | null): HandEstimate | null => {
    const motor = motorFor(stackMm);
    return motor && ratio !== null ? handEstimate(motor, turns, ratio) : null;
  };
  const shortMotor = motorFor(STACKS_MM[0]);
  const longMotor = motorFor(STACKS_MM[STACKS_MM.length - 1]);
  const designA = estimate(STACKS_MM[0], BASE_TURNS, 20);
  const designB = estimate(STACKS_MM[STACKS_MM.length - 1], BASE_TURNS, 5);
  const feelLimit = SPEC.feelShare * ARM_INERTIA_KG_M2;
  const gearEstimate = estimate(progress.stackMm, BASE_TURNS, progress.ratio);
  const windEstimates = TURNS.map((turns) => estimate(progress.stackMm, turns, progress.ratio));
  const chosenEstimate = progress.turns !== null ? estimate(progress.stackMm, progress.turns, progress.ratio) : null;

  const chooseGear = (stackMm: number | null, ratio: number | null) => {
    setDraft({ stackMm, ratio });
    const picked = estimate(stackMm, BASE_TURNS, ratio);
    if (picked && stackMm !== null && ratio !== null) {
      dispatch({ type: 'choose-gear', stackMm, ratio, fits: gearFits(picked) });
    }
  };
  const chooseTurns = (turns: number) => {
    const picked = estimate(progress.stackMm, turns, progress.ratio);
    if (picked) dispatch({ type: 'choose-turns', turns, fits: windingFits(picked) });
  };

  const check: DesignCheck | null = React.useMemo(() => (
    design && progress.ratio !== null ? checkDesign(design, progress.ratio) : null
  ), [design, progress.ratio]);
  React.useEffect(() => {
    if (check?.passes && progress.verified === null && progress.stackMm !== null && progress.turns !== null && progress.ratio !== null) {
      dispatch({ type: 'verified', stackMm: progress.stackMm, turns: progress.turns, ratio: progress.ratio });
    }
  }, [check, progress.ratio, progress.stackMm, progress.turns, progress.verified]);
  const scoreLine = (id: ScoreId) => check?.lines.find((line) => line.id === id) ?? null;
  const failing = check ? check.lines.filter((line) => !line.passes).map((line) => SCORE_LABELS[line.id]) : [];

  const panelComplete: Record<Panel, boolean> = {
    design: specDone, mesh: sizeDone, solve: gearDone, wind: windDone, verify: labDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [specDone, sizeDone, gearDone, windDone, labDone, labDone && knowledgePassed];
    const available = [true, specDone, sizeDone, gearDone, windDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [specDone, sizeDone, gearDone, windDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 7 · Lesson 22',
    lessonNumber: 22, lessonCount: 22, title: 'Capstone: A Motor for a Robot Arm',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const solvingNote = wantedKey === MOTORS_KEY || asked === MOTORS_KEY
    ? 'Solving the three motor stack lengths…'
    : 'Solving your design’s torque–speed & efficiency maps…';
  const designText = progress.stackMm !== null && progress.ratio !== null
    ? `${motorName(progress.stackMm)}, ${progress.ratio}:1${progress.turns !== null ? `, ${progress.turns} turns` : ''}`
    : null;
  const outTorque = gravityTorqueNm(0);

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
  const split = (value: PowerSplit | null, pick: (item: PowerSplit) => number) => (value ? fmtHeat(pick(value)) : '…');

  const capstoneRecap = (
    <Ch3Disclosure title="Capstone recap" badge="Ch 1–7" defaultOpen={false}>
      <Ch3RecapBridge
        kicker="Capstone · Putting Chapters 1–7 together"
        items={[
          {
            badge: 'Ch 3–6',
            title: 'Turns, Km & coilEM’s maps',
            tone: 'amber',
            body: <>Rewinding fits V &amp; A (L11); cooling sets continuous torque (L15); maps verify envelope &amp; losses (L19–20).</>,
          },
          {
            badge: 'L21',
            title: 'Actuator gearbox trade-offs',
            tone: 'cyan',
            body: <>Gear ratio trades N² reflected rotor feel against 1/N² holding copper heat.</>,
          },
          {
            badge: 'L22 · Capstone',
            title: `${ARM.reachM} m bench arm (${ARM.payloadKg} kg load)`,
            tone: 'emerald',
            highlight: true,
            body: <>Size stack length, gearbox ratio, and coil turns for its shoulder on 24 V / 15 A.</>,
          },
        ]}
      />
    </Ch3Disclosure>
  );

  const designSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict hardest arm pose',
      status: progress.posePrediction !== null ? 'done' : 'active',
      summary: optionLabel(POSE_OPTIONS, progress.posePrediction),
      content: (
        <>
          <LessonQuestion>Gravity pulls both the {ARM.armKg} kg arm and its {ARM.payloadKg} kg payload down. In which pose must the shoulder push hardest?</LessonQuestion>
          <LessonChoices
            label="Hardest pose prediction"
            options={POSE_OPTIONS}
            value={progress.posePrediction}
            correctId={specDone ? CORRECT_POSE_PREDICTION : undefined}
            onChange={(prediction) => { dispatch({ type: 'predict-pose', prediction }); setPose('out'); }}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: specDone ? 'done' : 'locked',
      summary: specDone ? `Straight out: ${fmtTorque(outTorque)}` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.posePrediction === CORRECT_POSE_PREDICTION ? 'good' : 'bad'}
            title={`Worst pose: straight out (${fmtTorque(outTorque)} gravity torque)`}
            tag="Spec: 10 N·m"
          >
            <ul className="ch3-verdict-list">
              <li><strong>Payload ({ARM.payloadKg} kg @ {ARM.reachM} m):</strong> {(9.81 * ARM.payloadKg * ARM.reachM).toFixed(1)} N·m + <strong>arm ({ARM.armKg} kg @ {ARM.reachM / 2} m):</strong> {(9.81 * ARM.armKg * ARM.reachM / 2).toFixed(1)} N·m.</li>
              <li><strong>Straight up/down:</strong> 0 m lever → 0 N·m; halfway (−45°): {fmtTorque(gravityTorqueNm(-45))}.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Shoulder specification"
            equation={`Hold ${SPEC.holdNm} N·m · Lift @ ${SPEC.liftRpm} rpm · Burst ${SPEC.burstNm} N·m`}
            note={`Supply ${SPEC.busV} V, ≤ ${SPEC.controllerA} A, reflected rotor ≤ ${fmtShare(SPEC.feelShare)} of arm.`}
            tone="amber"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict 10 mm vs 40 mm Kt',
      status: progress.sizePrediction !== null ? 'done' : 'active',
      summary: optionLabel(SIZE_OPTIONS, progress.sizePrediction),
      content: (
        <>
          <p className="lesson-lab-note">Same 120 mm diameter, magnets, and {BASE_TURNS} turns in still air. Compare 10, 20, and 40 mm stacks.</p>
          <LessonQuestion>Next to the 40 mm motor’s torque per amp, the 10 mm motor’s will be…</LessonQuestion>
          <LessonChoices
            label="Short motor torque prediction"
            options={SIZE_OPTIONS}
            value={progress.sizePrediction}
            correctId={sizeDone ? CORRECT_SIZE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-size', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Solve 10, 20 & 40 mm stacks',
      status: sizeDone ? 'done' : progress.sizePrediction !== null ? 'active' : 'locked',
      summary: sizeDone && shortMotor && longMotor ? `${fmtTorque(shortMotor.all_day_torque_Nm)} / ${fmtTorque(longMotor.all_day_torque_Nm)}` : undefined,
      content: !sizeDone ? (
        <>
          <p className="lesson-lab-note">Solve all three motor lengths at their still-air continuous thermal currents (~30 s if uncached).</p>
          <button
            type="button"
            className="learning-primary-button"
            disabled={busy || (asked === MOTORS_KEY && !solveError)}
            onClick={() => { ask(MOTORS_KEY); setCanvasView('motors'); }}
          >
            {busy ? 'Solving…' : 'Solve the three motors'}
          </button>
        </>
      ) : (
        <p className="lesson-lab-note">
          Still-air hold: 10 mm <strong>{shortMotor ? fmtTorque(shortMotor.all_day_torque_Nm) : '…'}</strong> · 40 mm <strong>{longMotor ? fmtTorque(longMotor.all_day_torque_Nm) : '…'}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: sizeDone ? 'done' : 'locked',
      summary: sizeDone ? 'Kt ∝ stack L · short stacks pay end-turn tax' : undefined,
      content: (
        <Ch3Verdict
          tone={progress.sizePrediction === CORRECT_SIZE_PREDICTION ? 'good' : 'bad'}
          title={`10 mm gives ¼ of 40 mm’s Kt (${shortMotor ? shortMotor.Kt_Nm_per_A_rms.toFixed(3) : '…'} vs. ${longMotor ? longMotor.Kt_Nm_per_A_rms.toFixed(3) : '…'})`}
          tag="∝ Stack L"
        >
          <ul className="ch3-verdict-list">
            <li><strong>Torque &amp; inertia scale linearly with L:</strong> 40 mm holds {longMotor ? fmtTorque(longMotor.all_day_torque_Nm) : '…'} vs. 10 mm {shortMotor ? fmtTorque(shortMotor.all_day_torque_Nm) : '…'} (and 4× rotor J).</li>
            <li><strong>End-turn tax:</strong> 10 mm Km drops to {shortMotor?.Km_Nm_per_sqrt_W && longMotor?.Km_Nm_per_sqrt_W ? fmtShare(shortMotor.Km_Nm_per_sqrt_W / longMotor.Km_Nm_per_sqrt_W) : '…'} because end turns stay fixed as stack shrinks.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const gearStatusNote = !gearEstimate
    ? `Target: hold ≥ ${SPEC.holdNm} N·m all day & reflected rotor ≤ ${fmtShare(SPEC.feelShare)} of arm (${fmtInertia(feelLimit)}).`
    : gearFits(gearEstimate)
      ? `Passes both: holds ${fmtTorque(gearEstimate.jointHoldNm)} and feels like ${fmtShare(gearEstimate.feelShare)} of arm.`
      : `${!gearEstimate.holdOk ? `Holds only ${fmtTorque(gearEstimate.jointHoldNm)} (< ${SPEC.holdNm} N·m). ` : ''}${!gearEstimate.feelOk ? `Rotor feels like ${fmtShare(gearEstimate.feelShare)} (> ${fmtShare(SPEC.feelShare)}). ` : ''}Try another pair.`;

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict rotor feel (A vs B)',
      status: progress.feelPrediction !== null ? 'done' : 'active',
      summary: optionLabel(FEEL_OPTIONS, progress.feelPrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li><strong>Design A:</strong> 10 mm × 20:1 → {designA ? fmtTorque(designA.jointHoldNm) : '…'} (¼ bare rotor J).</li>
            <li><strong>Design B:</strong> 40 mm × 5:1 → {designB ? fmtTorque(designB.jointHoldNm) : '…'} (1× bare rotor J).</li>
          </ul>
            <LessonQuestion>Push the arm by hand: which design’s rotor feels heavier?</LessonQuestion>
          <LessonChoices
            label="Rotor feel prediction"
            options={FEEL_OPTIONS}
            value={progress.feelPrediction}
            correctId={progress.feelPrediction !== null ? CORRECT_FEEL_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-feel', prediction })}
          />
        </>
      ),
    },
    {
      id: 'pick',
      label: 'Pick passing stack & gearbox',
      status: gearDone ? 'done' : progress.feelPrediction !== null ? 'active' : 'locked',
      summary: draft.stackMm !== null && draft.ratio !== null ? `${draft.stackMm} mm · ${draft.ratio}:1${gearDone ? ' ✓' : ''}` : undefined,
      content: (
        <>
          <p className="lesson-lab-note">
                <strong>Design A feels {designA && designB ? (designA.reflectedKgM2 / designB.reflectedKgM2).toFixed(0) : '4'}× heavier (N² wins!).</strong> {gearStatusNote}
          </p>
          <div className="back-emf-field">
            <span>Motor stack</span>
            <LessonSegmented
              stretch
              label="Motor length"
              value={draft.stackMm === null ? null : String(draft.stackMm)}
              onChange={(id) => chooseGear(Number(id), draft.ratio)}
              options={STACKS_MM.map((stackMm) => ({ id: String(stackMm), label: `${stackMm} mm` }))}
            />
          </div>
          <div className="back-emf-field mc-point-picker">
            <span>Gearbox ratio</span>
            <LessonSegmented
              stretch
              label="Gear ratio"
              value={draft.ratio === null ? null : String(draft.ratio)}
              onChange={(id) => chooseGear(draft.stackMm, Number(id))}
              options={RATIOS.map((ratio) => ({ id: String(ratio), label: `${ratio}:1` }))}
            />
          </div>
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: gearDone ? 'done' : 'locked',
      summary: gearDone && gearEstimate ? `Holds ${fmtTorque(gearEstimate.jointHoldNm)} · ${fmtShare(gearEstimate.feelShare)} feel` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.feelPrediction === CORRECT_FEEL_PREDICTION ? 'good' : 'bad'}
          title={`Design A feels ${designA && designB ? (designA.reflectedKgM2 / designB.reflectedKgM2).toFixed(0) : '…'}× heavier: ratio² wins!`}
          tag="Pair fits"
        >
          <ul className="ch3-verdict-list">
            <li><strong>Design A (10 mm, 20:1):</strong> ¼ rotor × 20² = {designA ? fmtInertia(designA.reflectedKgM2) : '…'} vs. <strong>B (40 mm, 5:1):</strong> {designB ? fmtInertia(designB.reflectedKgM2) : '…'}.</li>
            {gearEstimate ? (
              <li><strong>Your pick ({draft.stackMm} mm · {draft.ratio}:1):</strong> holds <strong>{fmtTorque(gearEstimate.jointHoldNm)}</strong> and feels like <strong>{fmtShare(gearEstimate.feelShare)}</strong> of the arm (≤ {fmtShare(SPEC.feelShare)}).</li>
            ) : null}
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const windStatusNote = !chosenEstimate
    ? `Fit burst (≤ ${SPEC.controllerA} A) and lift (${progress.ratio ? fmtRpm(SPEC.liftRpm * progress.ratio) : '…'} inside ${SPEC.busV} V).`
    : windingFits(chosenEstimate)
      ? `${progress.turns}t fits: burst ${fmtAmps(chosenEstimate.burstA)} (≤ ${SPEC.controllerA} A) · lift ${fmtRpm(chosenEstimate.neededRpm)} / ${fmtRpm(chosenEstimate.noLoadRpm)}.`
      : `${!chosenEstimate.holdOk ? `Cannot hold load on ${SPEC.controllerA} A. ` : ''}${!chosenEstimate.currentOk ? `Burst needs ${fmtAmps(chosenEstimate.burstA)} (> ${SPEC.controllerA} A). ` : ''}${!chosenEstimate.speedOk ? `Lift needs ${fmtRpm(chosenEstimate.neededRpm)} (> ${fmtRpm(chosenEstimate.noLoadRpm)}). ` : ''}Try another winding.`;

  const windSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict holding heat at 2× turns',
      status: progress.heatPrediction !== null ? 'done' : 'active',
      summary: optionLabel(HEAT_OPTIONS, progress.heatPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Rewinding <strong>{designText}</strong> for {SPEC.busV} V / {SPEC.controllerA} A: doubling turns doubles Kt using wire half as thick and 2× as long.</p>
          <LessonQuestion>Double the turns while holding the exact same {SPEC.holdNm} N·m. Copper holding heat will be…</LessonQuestion>
          <LessonChoices
            label="Heat after a rewind prediction"
            options={HEAT_OPTIONS}
            value={progress.heatPrediction}
            correctId={progress.heatPrediction !== null ? CORRECT_HEAT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-heat', prediction })}
          />
        </>
      ),
    },
    {
      id: 'pick',
      label: `Pick turns for ${SPEC.busV} V / ${SPEC.controllerA} A`,
      status: windDone ? 'done' : progress.heatPrediction !== null ? 'active' : 'locked',
      summary: progress.turns !== null ? `${progress.turns} turns${windDone ? ' ✓' : ''}` : undefined,
      content: (
        <>
          <p className="lesson-lab-note">
            <strong>Km invariant ({windEstimates[1]?.holdHeatW ? fmtHeat(windEstimates[1].holdHeatW) : '…'} across every winding):</strong> {windStatusNote}
          </p>
          <div className="back-emf-field">
            <span>Turns per coil</span>
            <LessonSegmented
              stretch
              label="Turns in each coil"
              value={progress.turns === null ? null : String(progress.turns)}
              onChange={(id) => chooseTurns(Number(id))}
              options={TURNS.map((turns) => ({ id: String(turns), label: `${turns} turns` }))}
            />
          </div>
          {windEstimates.every((item) => item && !windingFits(item)) ? (
            <p className="lesson-lab-note">No winding fits this pair on 24 V / 15 A. Go back to Gear and pick another pair.</p>
          ) : null}
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: windDone ? 'done' : 'locked',
      summary: windDone ? `Same heat · ${progress.turns}t fits V & A` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.heatPrediction === CORRECT_HEAT_PREDICTION ? 'good' : 'bad'}
          title={`Same ${windEstimates[1]?.holdHeatW ? fmtHeat(windEstimates[1].holdHeatW) : '…'} across every winding: turns trade V ↔ A`}
          tag="Km invariant"
        >
          <ul className="ch3-verdict-list">
            <li><strong>I²·R cancels:</strong> (I/2)² × (4R) = I²·R; turns never change thermal efficiency.</li>
            <li><strong>Burst ({SPEC.controllerA} A):</strong> {windEstimates.map((item) => (item ? fmtAmps(item.burstA) : '…')).join(' / ')} at {TURNS.join(' / ')}t.</li>
            <li><strong>Bus ({SPEC.busV} V):</strong> no-load speeds {windEstimates.map((item) => (item ? fmtRpm(item.noLoadRpm) : '…')).join(' / ')} vs. {progress.ratio ? fmtRpm(SPEC.liftRpm * progress.ratio) : '…'} lift.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const verifySections: readonly LessonAccordionItem[] = [
    {
      id: 'run',
      label: 'Solve full FEM maps',
      status: check ? 'done' : windDone ? 'active' : 'locked',
      summary: check ? (check.passes ? `${designText} · PASS` : `${designText} · Revise`) : (designText ?? undefined),
      content: !windDone ? (
        <p className="lesson-lab-note">Finish Gear and Wind first so your motor, ratio, and turns pass the hand checks.</p>
      ) : !check ? (
        <>
          <p className="lesson-lab-note">Hand estimates ignored saturation, R drop, and inductance. Solve <strong>{designText}</strong> on {SPEC.busV} V / {SPEC.controllerA} A to verify all 4 lines.</p>
          <button
            type="button"
            className="learning-primary-button"
            disabled={busy || designSolveKey === null || (asked === designSolveKey && !solveError)}
            onClick={() => { if (designSolveKey) { ask(designSolveKey); setCanvasView('score'); } }}
          >
            {busy ? 'Solving…' : 'Solve my design'}
          </button>
        </>
      ) : (
        <p className="lesson-lab-note">
          Verified <strong>{designText}</strong> on coilEM’s full {SPEC.busV} V / {SPEC.controllerA} A Torque–speed &amp; Efficiency maps.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'Verification scorecard',
      status: check ? 'done' : 'locked',
      summary: check ? (check.passes ? 'All 4 spec lines pass ✓' : `Fails: ${failing.join(', ')}`) : undefined,
      content: check ? (
        check.passes ? (
          <>
            <Ch3Verdict tone="good" title={`Verified: ${designText} passes all 4 spec lines!`} tag="PASS">
              <ul className="ch3-verdict-list">
                <li><strong>Hold:</strong> {fmtTorque(scoreLine('hold')?.value ?? 0)} ({split(check.holdSplit, (item) => item.copperW)} heat) · <strong>Burst:</strong> {fmtTorque(scoreLine('burst')?.value ?? 0)} (≥ {SPEC.burstNm} N·m).</li>
                <li><strong>Lift @ {SPEC.liftRpm} rpm:</strong> {fmtTorque(scoreLine('lift')?.value ?? 0)} @ {check.liftSplit ? fmtPct(check.liftSplit.efficiencyPct) : '…'} η · <strong>Feel:</strong> {fmtShare(scoreLine('feel')?.value ?? 0)} (≤ {fmtShare(SPEC.feelShare)}).</li>
              </ul>
            </Ch3Verdict>
            <Ch3FormulaCard
              kicker="Complete design workflow"
              equation="Hand-size with rules → verify on coilEM’s maps"
              note="Inspect Torque–speed, Efficiency map, and Compare tabs to check margins."
              tone="emerald"
            />
          </>
        ) : (
          <Ch3Verdict tone="bad" title={`Solver fails on: ${failing.join(', ')}`} tag="Revise">
            <ul className="ch3-verdict-list">
              {scoreLine('hold')?.passes === false ? <li><strong>Hold ({fmtTorque(scoreLine('hold')?.value ?? 0)}):</strong> use higher ratio or longer stack.</li> : null}
              {scoreLine('lift')?.passes === false ? <li><strong>Lift ({fmtTorque(scoreLine('lift')?.value ?? 0)} @ {fmtRpm(check.motorLiftRpm)}):</strong> fewer turns or lower ratio.</li> : null}
              {scoreLine('burst')?.passes === false ? <li><strong>Burst ({fmtTorque(scoreLine('burst')?.value ?? 0)}):</strong> current-limited → more turns; voltage-limited → fewer turns.</li> : null}
              {scoreLine('feel')?.passes === false ? <li><strong>Feel ({fmtShare(scoreLine('feel')?.value ?? 0)}):</strong> reflected inertia too high → lower ratio.</li> : null}
            </ul>
          </Ch3Verdict>
        )
      ) : null,
    },
  ];

  const activeSections = panel === 'design' ? designSections
    : panel === 'mesh' ? meshSections
      : panel === 'solve' ? solveSections
        : panel === 'wind' ? windSections
          : verifySections;
  const activeRecommendedId = panel === 'design'
    ? (progress.posePrediction === null ? 'predict' : 'result')
    : panel === 'mesh'
      ? (progress.sizePrediction === null ? 'predict' : !sizeDone ? 'run' : 'result')
      : panel === 'solve'
        ? (progress.feelPrediction === null ? 'predict' : !gearDone ? 'pick' : 'result')
        : panel === 'wind'
          ? (progress.heatPrediction === null ? 'predict' : !windDone ? 'pick' : 'result')
          : (!check ? 'run' : 'result');

  const exerciseControls = (
    <>
      {panel === 'design' ? capstoneRecap : null}
      <LessonAccordion
        label={`${panelItem.label} steps`}
        resetKey={panel}
        recommendedId={activeRecommendedId}
        items={activeSections}
      />
    </>
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'verify' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const chartMarkers: EnvelopeChartMarker[] = check ? [
    { id: 'hold', label: 'Hold', speedRpm: 0, torqueNm: check.motorHoldNm, fits: Boolean(scoreLine('hold')?.passes), active: point === 'hold' },
    { id: 'lift', label: 'Lift', speedRpm: check.motorLiftRpm, torqueNm: check.motorHoldNm, fits: Boolean(scoreLine('lift')?.passes), active: point === 'lift' },
    { id: 'burst', label: 'Burst', speedRpm: check.motorLiftRpm, torqueNm: check.motorBurstNm, fits: Boolean(scoreLine('burst')?.passes), active: point === 'burst' },
  ] : [];
  const mapMarkers: EfficiencyMapMarker[] = chartMarkers.map((m) => ({
    id: m.id, torqueNm: m.torqueNm, speedRpm: m.speedRpm, label: m.label, active: m.active,
  }));

  const pointSplit = check ? (point === 'hold' ? check.holdSplit : point === 'lift' ? check.liftSplit : check.burstSplit) : null;
  const pointHeat = (value: PowerSplit | null) => (value ? value.copperW + value.ironW : 0);
  const heatMax = check ? Math.max(1, pointHeat(check.holdSplit), pointHeat(check.liftSplit), pointHeat(check.burstSplit)) : 1;
  const trainRatio = progress.ratio ?? 10;
  const trainPoint: PointId = check ? point : 'lift';
  const trainMotorNm = (trainPoint === 'burst' ? SPEC.burstNm : SPEC.holdNm) / trainRatio;
  const trainMotorRpm = trainPoint === 'hold' ? 0 : SPEC.liftRpm * trainRatio;
  const pairChosen = progress.stackMm !== null && progress.ratio !== null;

  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = panel === 'design'
    ? [{ id: 'arm', label: 'The arm' }, { id: 'spec', label: 'Spec', disabled: !specDone }]
    : panel === 'mesh'
      ? [{ id: 'motors', label: 'Three stacks' }, { id: 'motor', label: '2D section' }, { id: '3d', label: '3D motor' }, { id: 'spec', label: 'Spec' }]
      : panel === 'solve'
        ? [
          { id: 'fit', label: 'Fit matrix' },
          { id: 'train', label: 'Drive train', disabled: !pairChosen },
          { id: 'gear3d', label: '3D gearbox', disabled: !pairChosen },
          { id: 'spec', label: 'Spec' },
        ]
        : panel === 'wind'
          ? [
            { id: 'winding', label: 'Windings' },
            { id: 'train', label: 'Drive train' },
            { id: 'gear3d', label: '3D gearbox' },
            { id: 'spec', label: 'Spec' },
          ]
          : [
            { id: 'score', label: 'Scorecard' },
            { id: 'curve', label: 'Torque–speed map', disabled: !check },
            { id: 'map', label: 'Efficiency map', disabled: !check },
            { id: 'train', label: 'Drive train', disabled: !pairChosen },
            { id: 'gear3d', label: '3D gearbox', disabled: !pairChosen },
            { id: 'compare', label: 'Compare' },
          ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled)
    ? canvasView : views.find((view) => !view.disabled)?.id ?? 'arm';

  const candidates: CapstoneCandidateRow[] = motors ? STACKS_MM.flatMap((stackMm) => RATIOS.map((ratio): CapstoneCandidateRow | null => {
    const base = estimate(stackMm, BASE_TURNS, ratio);
    const fitting = TURNS.filter((turns) => {
      const item = estimate(stackMm, turns, ratio);
      return item !== null && windingFits(item);
    });
    return base && gearFits(base) && fitting.length > 0 ? {
      stackMm,
      ratio,
      windingsText: `${fitting.join(', ')} turns`,
      holdHeatW: base.holdHeatW,
      feelShare: base.feelShare,
      materialScale: stackMm / STACKS_MM[0],
      isCurrent: stackMm === progress.stackMm && ratio === progress.ratio,
    } : null;
  })).filter((item): item is CapstoneCandidateRow => item !== null) : [];

  // Build normalized spec gauge lines (from solver check if available, else hand estimate).
  const specGaugeLines: CapstoneSpecLineView[] = (() => {
    if (check) {
      const h = scoreLine('hold')!;
      const l = scoreLine('lift')!;
      const b = scoreLine('burst')!;
      const f = scoreLine('feel')!;
      return [
        { id: 'hold', label: 'Hold', targetText: `≥ ${SPEC.holdNm} N·m`, valueText: fmtTorque(h.value), fraction: Math.min(1, h.value / 25), targetFraction: SPEC.holdNm / 25, passes: h.passes },
        { id: 'lift', label: 'Lift', targetText: `≥ ${SPEC.holdNm} N·m`, valueText: fmtTorque(l.value), fraction: Math.min(1, l.value / 25), targetFraction: SPEC.holdNm / 25, passes: l.passes },
        { id: 'burst', label: 'Burst', targetText: `≥ ${SPEC.burstNm} N·m`, valueText: fmtTorque(b.value), fraction: Math.min(1, b.value / 40), targetFraction: SPEC.burstNm / 40, passes: b.passes },
        { id: 'feel', label: 'Feel', targetText: `≤ ${fmtShare(SPEC.feelShare)}`, valueText: fmtShare(f.value), fraction: Math.min(1, f.value / 0.4), targetFraction: SPEC.feelShare / 0.4, passes: f.passes },
      ];
    }
    const est = chosenEstimate ?? gearEstimate;
    return [
      { id: 'hold', label: 'Hold', targetText: `≥ ${SPEC.holdNm} N·m`, valueText: est ? fmtTorque(est.jointHoldNm) : PENDING, fraction: est ? Math.min(1, est.jointHoldNm / 25) : 0, targetFraction: SPEC.holdNm / 25, passes: est ? est.holdOk : null },
      { id: 'lift', label: 'Lift speed', targetText: `≤ no-load`, valueText: chosenEstimate ? `${fmtRpm(chosenEstimate.neededRpm)} / ${fmtRpm(chosenEstimate.noLoadRpm)}` : PENDING, fraction: chosenEstimate ? Math.min(1, chosenEstimate.neededRpm / Math.max(chosenEstimate.noLoadRpm, 1)) : 0, targetFraction: 1, passes: chosenEstimate ? chosenEstimate.speedOk : null },
      { id: 'burst', label: 'Burst amps', targetText: `≤ ${SPEC.controllerA} A`, valueText: chosenEstimate ? fmtAmps(chosenEstimate.burstA) : PENDING, fraction: chosenEstimate ? Math.min(1, chosenEstimate.burstA / 25) : 0, targetFraction: SPEC.controllerA / 25, passes: chosenEstimate ? chosenEstimate.currentOk : null },
      { id: 'feel', label: 'Feel', targetText: `≤ ${fmtShare(SPEC.feelShare)}`, valueText: est && progress.feelPrediction !== null ? fmtShare(est.feelShare) : PENDING, fraction: est && progress.feelPrediction !== null ? Math.min(1, est.feelShare / 0.4) : 0, targetFraction: SPEC.feelShare / 0.4, passes: est && progress.feelPrediction !== null ? est.feelOk : null },
    ];
  })();

  const designChartSeries: EnvelopeChartSeries[] = design ? [
    { id: 'cont', label: 'All day (still air)', curve: design.continuous, tone: 'amber' },
    { id: 'peak', label: `Burst (${SPEC.controllerA} A limit)`, curve: design.peak, tone: 'cyan' },
  ] : [];
  const designXMax = React.useMemo(() => {
    if (!design) return 1500;
    const lastTurning = (curve: ArmJointDesignData['continuous']) => (
      curve.speed_rpm.reduce((far, speed, at) => (curve.torque_Nm[at] > 0 ? speed : far), 0)
    );
    const wanted = Math.max(...chartMarkers.map((pt) => pt.speedRpm), 100) * 1.6;
    const raw = Math.min(
      Math.max(lastTurning(design.peak), lastTurning(design.continuous)),
      Math.max(wanted, design.continuous.base_speed_rpm * 1.45),
    );
    return Math.max(200, Math.ceil(raw / 100) * 100);
  }, [chartMarkers, design]);
  const designYMax = design
    ? Math.max(design.peak.stall_torque_Nm, ...chartMarkers.map((pt) => pt.torqueNm)) * 1.15
    : 10;

  const specTable = (
    <table className="mc-table is-plain mc-spec">
      <tbody>
        <tr><th scope="row">Hold</th><td>{SPEC.holdNm} N·m, still, all day, in still air (no fan)</td></tr>
        <tr><th scope="row">Lift</th><td>{SPEC.holdNm} N·m at {SPEC.liftRpm} rpm, all day</td></tr>
        <tr><th scope="row">Burst</th><td>{SPEC.burstNm} N·m up to {SPEC.liftRpm} rpm, briefly</td></tr>
        <tr><th scope="row">Feel</th><td>Reflected rotor ≤ {fmtShare(SPEC.feelShare)} of arm ({fmtInertia(feelLimit)})</td></tr>
        <tr><th scope="row">Supply</th><td>{SPEC.busV} V DC</td></tr>
        <tr><th scope="row">Controller</th><td>{SPEC.controllerA} A rms peak</td></tr>
      </tbody>
    </table>
  );

  const canvasBody = shownView === 'arm' ? (
    <LessonLabViewport label={`Bench-top arm · ${ARM.reachM} m reach · ${ARM.payloadKg} kg payload`} className="is-centered">
      <div className="ch3-visual-board">
        <ArmPicture angleDeg={POSES.find((item) => item.id === pose)?.angleDeg ?? 0} showNumbers={specDone} />
        <p className="mc-caption">
          {specDone
            ? 'Each downward arrow is a weight; torque is each weight × horizontal lever distance from the shoulder.'
            : 'Use the Pose buttons in the dock to inspect the arm, then predict which pose asks most of the shoulder.'}
        </p>
      </div>
    </LessonLabViewport>
  ) : shownView === 'spec' ? (
    <LessonLabViewport label="Robot-arm shoulder specification" className="is-centered">
      <div className="ch3-visual-board">
        <div className="ch3-board-head">
          <div>
            <h3 className="ch3-board-title">Target shoulder specification</h3>
            <p className="ch3-board-sub">Six numbers turn the mechanical arm into a testable motor design problem.</p>
          </div>
          <span className="ch3-badge is-amber">24 V · 15 A</span>
        </div>
        {specTable}
        <p className="mc-caption">
          Hold rounds gravity’s {fmtTorque(outTorque)} straight out up to {SPEC.holdNm} N·m. Lift is half a turn in 0.5 s; Burst accelerates from rest to lift speed in ~0.25 s; Feel keeps the arm transparent to a human hand.
        </p>
      </div>
    </LessonLabViewport>
  ) : shownView === 'motors' ? (
    <LessonLabViewport label="Three candidate stack lengths · 120 mm OD · still air" className="is-centered">
      <div className="ch3-visual-board">
        <MotorLengths picked={progress.stackMm} />
        {motors ? (
          <>
            <table className="mc-table is-plain">
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">Kt (N·m/A)</th>
                  <th scope="col">All-day torque</th>
                  <th scope="col">Km (20 °C)</th>
                  <th scope="col">Rotor inertia</th>
                </tr>
              </thead>
              <tbody>
                {motors.map((motor) => (
                  <tr key={motor.stack_mm} className={motor.stack_mm === progress.stackMm ? 'is-shown' : ''}>
                    <th scope="row">{motor.stack_mm} mm</th>
                    <td>{fmtKt(motor.Kt_Nm_per_A_rms)}</td>
                    <td>{fmtTorque(motor.all_day_torque_Nm)}</td>
                    <td>{motor.Km_Nm_per_sqrt_W ? motor.Km_Nm_per_sqrt_W.toFixed(2) : PENDING}</td>
                    <td>{fmtInertia(motor.rotor_inertia_kg_m2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mc-caption">
              Each motor is solved at its still-air continuous thermal limit ({fmtAmps(Math.min(...motors.map((m) => m.all_day_current_rms_A)))}–{fmtAmps(Math.max(...motors.map((m) => m.all_day_current_rms_A)))}).
            </p>
          </>
        ) : (
          <p className="mc-caption">
            {busy ? solvingNote : 'Identical 120 mm cross-section in 10, 20, and 40 mm stacks. Orange ends are overhanging copper end turns. Solve to read each motor’s thermal limit.'}
          </p>
        )}
      </div>
    </LessonLabViewport>
  ) : shownView === 'motor' ? (
    <LessonLabViewport label="12 slots · 14 poles · 120 mm OD · shared cross-section" className="mc-field-viewport">
      <div className="mc-field-stack">
        <div className="mc-field-view">
          {geometry ? (
            <MotorCanvas
              geometry={geometry.geometry}
              mesh={null}
              mode="geometry"
              layer="none"
              overlays={NO_CANVAS_OVERLAYS}
              windingType={geometry.config.winding.type}
              config={geometry.config}
              plainWinding
              navigationSlot={zoomSlot}
            />
          ) : <p className="mc-empty">Drawing the motor…</p>}
        </div>
      </div>
    </LessonLabViewport>
  ) : shownView === '3d' ? (
    <LessonLabViewport label="3D view · 12s/14p shoulder motor · drag to orbit" className="mc-field-viewport">
      <div className="ch3-three-stage">
        {geometry ? (
          <PublicMotor3D
            config={geometry.config}
            geometry={geometry.geometry}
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
  ) : shownView === 'fit' ? (
    <LessonLabViewport label={`Motor × gearbox hand-sizing matrix · ${BASE_TURNS} turns`} className="is-centered">
      {motors ? (
        <div className="ch3-visual-board">
          <div className="ch3-board-head">
            <div>
              <h3 className="ch3-board-title">Hold vs. Feel matrix · click any cell or use the pickers</h3>
              <p className="ch3-board-sub">Must hold ≥ {SPEC.holdNm} N·m all day AND keep reflected rotor ≤ {fmtShare(SPEC.feelShare)} of the arm.</p>
            </div>
            <span className="ch3-badge is-cyan">Hand sizing</span>
          </div>
          <table className="mc-table is-plain mc-fit">
            <thead>
              <tr>
                <th scope="col" />
                {RATIOS.map((ratio) => <th key={ratio} scope="col">{ratio}:1</th>)}
              </tr>
            </thead>
            <tbody>
              {STACKS_MM.map((stackMm) => (
                <tr key={stackMm}>
                  <th scope="row">{stackMm} mm</th>
                  {RATIOS.map((ratio) => {
                    const item = estimate(stackMm, BASE_TURNS, ratio);
                    const picked = stackMm === progress.stackMm && ratio === progress.ratio;
                    return (
                      <td
                        key={ratio}
                        className={picked ? 'is-picked' : ''}
                        style={{ cursor: progress.feelPrediction !== null ? 'pointer' : undefined }}
                        onClick={() => { if (progress.feelPrediction !== null) chooseGear(stackMm, ratio); }}
                      >
                        {item ? (
                          <>
                            <span className={tone(item.holdOk)}>{mark(item.holdOk)} holds {fmtTorque(item.jointHoldNm)}</span>
                            {progress.feelPrediction !== null ? (
                              <span className={tone(item.feelOk)}>{mark(item.feelOk)} feels {fmtShare(item.feelShare)}</span>
                            ) : <span className="is-muted">feels ?</span>}
                          </>
                        ) : PENDING}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="mc-empty">{busy ? solvingNote : 'Solve the three motors first.'}</p>}
    </LessonLabViewport>
  ) : shownView === 'winding' ? (
    <LessonLabViewport label={`${designText ?? 'Your design'} · three windings · by hand`} className="is-centered">
      {windEstimates[0] ? (
        <div className="ch3-visual-board">
          <div className="ch3-board-head">
            <div>
              <h3 className="ch3-board-title">Fit turns to {SPEC.busV} V supply &amp; {SPEC.controllerA} A controller</h3>
              <p className="ch3-board-sub">Click a row or use the Turns selector. Burst ≤ {SPEC.controllerA} A and no-load speed ≥ {progress.ratio ? fmtRpm(SPEC.liftRpm * progress.ratio) : '…'}.</p>
            </div>
            <span className="ch3-badge is-amber">Turns trade V ↔ A</span>
          </div>
          <table className="mc-table is-plain">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">Kt</th>
                <th scope="col">Burst amps</th>
                <th scope="col">No-load speed</th>
                <th scope="col">Holding heat</th>
              </tr>
            </thead>
            <tbody>
              {windEstimates.map((item) => (item ? (
                <tr
                  key={item.turns}
                  className={item.turns === progress.turns ? 'is-shown' : ''}
                  style={{ cursor: progress.heatPrediction !== null ? 'pointer' : undefined }}
                  onClick={() => { if (progress.heatPrediction !== null) chooseTurns(item.turns); }}
                >
                  <th scope="row">{item.turns} turns</th>
                  <td>{fmtKt(item.ktNmPerA)}</td>
                  <td className={tone(item.currentOk)}>{mark(item.currentOk)} {fmtAmps(item.burstA)}</td>
                  <td className={tone(item.speedOk)}>{mark(item.speedOk)} {fmtRpm(item.noLoadRpm)}</td>
                  <td>{progress.heatPrediction !== null && item.holdHeatW !== null ? fmtHeat(item.holdHeatW) : '?'}</td>
                </tr>
              ) : null))}
            </tbody>
          </table>
          {windEstimates.some((item) => item && !item.holdOk) ? (
            <p className="mc-caption">
              {windEstimates.filter((item) => item && !item.holdOk).map((item) => `${item?.turns} turns cannot hold the load: ${SPEC.controllerA} A only delivers ${item ? fmtTorque(item.jointHoldNm) : ''} at the shoulder.`).join(' ')}
            </p>
          ) : null}
        </div>
      ) : <p className="mc-empty">Pick a motor and gearbox first.</p>}
    </LessonLabViewport>
  ) : shownView === 'score' ? (
    <LessonLabViewport label={`${designText ?? 'Your design'} · solver verdict`} className="is-centered">
      {check ? (
        <CapstoneScoreBoard
          designLabel={designText ?? 'Your design'}
          ratio={progress.ratio ?? 10}
          lines={specGaugeLines}
          splits={[
            { id: 'hold', label: 'Holding (0 rpm)', split: check.holdSplit },
            { id: 'lift', label: `Lifting (${SPEC.liftRpm} rpm)`, split: check.liftSplit },
            { id: 'burst', label: `Burst (${SPEC.burstNm} N·m)`, split: check.burstSplit },
          ]}
          activePoint={point}
          onSelectPoint={setPoint}
        />
      ) : <p className="mc-empty">{busy ? solvingNote : windDone ? 'Click “Solve my design” to verify every line on coilEM’s maps.' : 'Finish Gear and Wind first.'}</p>}
    </LessonLabViewport>
  ) : shownView === 'curve' ? (
    <LessonLabViewport label={`${designText ?? ''} · Torque–speed envelope · ${SPEC.busV} V`} className="is-centered">
      {design && check ? (
        <InteractiveTorqueSpeedChart
          title={`${designText} · Solved 24 V Torque–Speed Envelope`}
          subtitle={`Hold & Lift (${fmtTorque(check.motorHoldNm)}) must clear the Continuous curve; Burst (${fmtTorque(check.motorBurstNm)}) must clear the Peak ${SPEC.controllerA} A curve.`}
          series={designChartSeries}
          xMax={designXMax}
          yMaxTorque={designYMax}
          markers={chartMarkers}
          showRegions
        />
      ) : <p className="mc-empty">{solvingNote}</p>}
    </LessonLabViewport>
  ) : shownView === 'map' ? (
    <LessonLabViewport label={`${designText ?? ''} · 2D Efficiency Map · ${SPEC.busV} V`} className="is-centered">
      {design ? (
        <InteractiveEfficiencyMap
        title={`${designText} · 2D Efficiency Map (24 V)`}
        subtitle="Hover any cell to read efficiency & losses. Notice Hold sits at 0% on the left edge, which is why shoulder specs care about Km and heat."
          data={design}
          markers={mapMarkers}
          defaultGuideOpen={false}
        />
      ) : <p className="mc-empty">{solvingNote}</p>}
    </LessonLabViewport>
  ) : shownView === 'train' ? (
    <LessonLabViewport label={`Supply, motor, ${trainRatio}:1 gearbox and shoulder`} className="is-centered">
      <div className="ch3-visual-board">
        <LessonDriveTrain
          ratio={trainRatio}
          batteryText={`${SPEC.busV} V`}
          jointName="Shoulder"
          motor={{ speedRpm: trainMotorRpm, torqueText: fmtTorque(trainMotorNm), speedText: trainMotorRpm > 0 ? fmtRpm(trainMotorRpm) : 'held still' }}
          joint={{
            speedRpm: trainMotorRpm / trainRatio,
            torqueText: `${trainPoint === 'burst' ? SPEC.burstNm : SPEC.holdNm} N·m`,
            speedText: trainMotorRpm > 0 ? fmtRpm(SPEC.liftRpm) : 'held still',
          }}
          heat={check && pointSplit ? { share: pointHeat(pointSplit) / heatMax, text: `${fmtHeat(pointHeat(pointSplit))} heat` } : null}
          status={check ? { tone: scoreLine(trainPoint)?.passes ? 'ok' : 'danger', text: scoreLine(trainPoint)?.passes ? 'Passes spec' : 'Fails spec' } : null}
        />
        <p className="mc-caption">
          {check
            ? 'Switch Hold / Lift / Burst in the dock to watch motor speed and thermal glow across the shoulder’s duty cycle.'
            : `Lifting ${SPEC.holdNm} N·m at ${SPEC.liftRpm} rpm asks the motor for 1/${trainRatio} the torque at ${trainRatio}× speed.`}
        </p>
      </div>
    </LessonLabViewport>
  ) : shownView === 'gear3d' ? (
    <LessonLabViewport label={`${motorName(progress.stackMm ?? 40)} + ${trainRatio}:1 planetary gearbox · drag to orbit`}>
      <div className="mc-skew-3d-stack">
        <React.Suspense fallback={<p className="mc-empty">Loading 3D gearbox…</p>}>
          <LessonGearbox3D
            ratio={trainRatio}
            motorSpeedRpm={trainMotorRpm}
            motorLengthMm={progress.stackMm ?? 40}
            heatShare={check && pointSplit ? pointHeat(pointSplit) / heatMax : null}
            camera={camera.preset} cameraNonce={camera.nonce}
            label="Your motor with a planetary gearbox on its shaft, in three dimensions"
            dockSlot={gearDockSlot}
          />
        </React.Suspense>
        <p className="mc-caption">
          Drawn to your exact {progress.stackMm ?? 40} mm stack length. {(GEARBOX_STAGES[trainRatio] ?? []).length > 1 ? `${trainRatio}:1 splits into ${(GEARBOX_STAGES[trainRatio] ?? []).map((s) => `${s}:1`).join(' → ')}.` : `${trainRatio}:1 fits in one stage.`} {trainMotorRpm > 0 ? `Speeds slowed ${GEARBOX_SLOWDOWN}×.` : 'Held still.'}
        </p>
      </div>
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label="Every design that passes hand checks" className="is-centered">
      {candidates.length > 0 ? (
        <CapstoneCompareBoard candidates={candidates} feelLimitShare={SPEC.feelShare} />
      ) : <p className="mc-empty">Solve the three motors first.</p>}
    </LessonLabViewport>
  );

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Capstone scorecard"
      summary="Live spec targets, your design choices, and solver verification."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid
        items={[
          {
            label: 'Motor + ratio',
            value: progress.stackMm !== null && progress.ratio !== null ? `${progress.stackMm} mm · ${progress.ratio}:1` : PENDING,
            sub: progress.turns !== null ? `${progress.turns} turns / coil` : 'Pick in Gear',
            tone: 'amber',
            pending: progress.stackMm === null || progress.ratio === null,
          },
          {
            label: 'Hold torque',
            value: check ? fmtTorque(scoreLine('hold')?.value ?? 0) : gearEstimate ? fmtTorque(gearEstimate.jointHoldNm) : PENDING,
            sub: `Target ≥ ${SPEC.holdNm} N·m`,
            tone: (check ? scoreLine('hold')?.passes : gearEstimate?.holdOk) ? 'emerald' : 'neutral',
            pending: !check && !gearEstimate,
          },
          {
            label: 'Rotor feel',
            value: check
              ? fmtShare(scoreLine('feel')?.value ?? 0)
              : gearEstimate && progress.feelPrediction !== null ? fmtShare(gearEstimate.feelShare) : PENDING,
            sub: `Limit ≤ ${fmtShare(SPEC.feelShare)} arm`,
            tone: (check ? scoreLine('feel')?.passes : gearEstimate?.feelOk) ? 'cyan' : 'neutral',
            pending: !check && !(gearEstimate && progress.feelPrediction !== null),
          },
          {
            label: 'Verdict',
            value: check ? (check.passes ? 'PASS' : 'FAIL') : windDone ? 'Ready' : PENDING,
            sub: check ? (check.passes ? 'All 4 lines clear' : `Fix ${failing.join(', ')}`) : `${SPEC.busV} V · ${SPEC.controllerA} A`,
            tone: check ? (check.passes ? 'emerald' : 'rose') : 'cyan',
            pending: !check && !windDone,
          },
        ]}
      />

      <CapstoneSpecGaugeSvg
        sourceLabel={check ? 'FEM solved' : chosenEstimate ? 'Hand estimate' : 'Spec targets'}
        lines={specGaugeLines}
        overallPasses={check ? check.passes : chosenEstimate ? windingFits(chosenEstimate) : null}
      />


      <Ch3Disclosure title="Spec & design details" badge={designText ?? 'Draft'}>
        <dl className="back-emf-readout">
          <Readout label="Hold & lift" value={specDone ? `${SPEC.holdNm} N·m @ ${SPEC.liftRpm} rpm` : null} formula={`gravity ${fmtTorque(outTorque)} straight out`} />
          <Readout label="Burst & supply" value={specDone ? `${SPEC.burstNm} N·m · ${SPEC.busV} V / ${SPEC.controllerA} A` : null} />
          <Readout label="Winding Kt" value={chosenEstimate ? fmtKt(chosenEstimate.ktNmPerA) : null} formula={chosenEstimate ? `${fmtAmps(chosenEstimate.allDayA)} all-day` : null} />
          <Readout label="Holding heat" value={gearEstimate?.holdHeatW != null && progress.heatPrediction !== null ? fmtHeat(gearEstimate.holdHeatW) : null} formula="(motor τ ÷ Km)²" />
        </dl>
      </Ch3Disclosure>

      <Ch3Disclosure title="Design workflow learned" badge={`${[specDone, sizeDone, gearDone, windDone, labDone].filter(Boolean).length}/5`}>
        <ol className="mc-derivation">
          <li>Turn the mechanical job into quantitative numbers first.</li>
          {specDone ? <li>Size for the worst pose (straight out, including the arm’s own weight).</li> : null}
          {sizeDone ? <li>Stack length scales torque linearly; shorter stacks pay a higher end-turn tax.</li> : null}
          {gearDone ? <li>Small motors need high ratios, and N² comes back as reflected feel.</li> : null}
          {windDone ? <li>Turns trade volts for amps without changing Km or holding heat.</li> : null}
          {labDone ? <li>Hand-size fast, then verify every point on coilEM’s Torque–speed &amp; Efficiency maps.</li> : null}
        </ol>
      </Ch3Disclosure>

      <Ch3Disclosure title="Key terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>

      <Ch3Disclosure title="Explain this model">
        <p className="lesson-lab-note">The three candidate motors share Lesson 19’s 12s/14p 120 mm cross-section with 10, 20, and 40 mm stacks. All-day current uses Lesson 15’s still-air thermal model.</p>
        <p className="lesson-lab-note">Final verification solves a 35-point flux-linkage map on {SPEC.busV} V with {SPEC.controllerA} A burst limit and computes copper (20 °C) + stator iron losses exactly as in Lesson 20. Gearbox friction and backlash are idealized.</p>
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
              {shownView === '3d' ? (
                <span ref={setThreeDockSlot} className="ch3-3d-dock-slot" />
              ) : null}
              {shownView === 'arm' ? (
                <LessonDockGroup label="Pose">
                  <LessonSegmented
                    label="The arm’s pose"
                    value={pose}
                    onChange={(id) => setPose(id as PoseId)}
                    options={POSES.map((item) => ({ id: item.id, label: item.label }))}
                  />
                </LessonDockGroup>
              ) : null}
              {shownView === 'gear3d' ? (
                <>
                  <LessonDockGroup label="View">
                    <LessonSegmented
                      label="Where to look from"
                      value={camera.preset}
                      onChange={(preset) => setCamera((current) => ({ preset: preset as GearboxCameraPreset, nonce: current.nonce + 1 }))}
                      options={[{ id: 'angle', label: 'Angle' }, { id: 'side', label: 'Side' }, { id: 'end', label: 'End' }]}
                    />
                  </LessonDockGroup>
                  <span ref={setGearDockSlot} className="gb3d-dock-slot" />
                </>
              ) : null}
              {check && (shownView === 'train' || shownView === 'gear3d' || shownView === 'curve' || shownView === 'map') ? (
                <LessonDockGroup label="Point">
                  <LessonSegmented
                    label="Working point on show"
                    value={point}
                    onChange={(id) => setPoint(id as PointId)}
                    options={POINT_OPTIONS}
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
              tone={knowledgePassed ? 'good' : undefined}
              hint={knowledgePassed
                ? 'Course complete! You sized a motor, gearbox, and winding for a real robot arm and verified it on coilEM’s Torque–speed & Efficiency maps.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 22.`}
            >
              {knowledgePassed && openInWorkspace && capstoneMotorConfig ? (
                <button
                  type="button"
                  className="learning-primary-button"
                  onClick={() => openInWorkspace(
                    capstoneMotorConfig,
                    `Capstone Arm Motor (${capstoneMotorConfig.stator.stack_length_mm} mm · ${capstoneMotorConfig.winding.turns_per_coil}t)`,
                  )}
                >
                  Open your motor in coilEM →
                </button>
              ) : null}
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('verify')}>← Review experiment</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
              </div>
            </LessonNextStep>
          )}
        >
          <p className="lesson-lab-note">Answer the questions in the center stage to complete the Capstone.</p>
        </LessonLabPanel>
      ) : (
        <LessonLabPanel
          goal={goalCard}
          side="do"
          kicker={`Experiment · ${panelItem.label}`}
          title="Joint design lab"
          label="Current exercise"
          scrollTopKey={panel}
          footer={(
            <LessonNextStep hint={footerHint} tone={hintTone}>
              <button type="button" className="learning-primary-button" disabled={!panelComplete[panel] || nextPanel === null}
                onClick={() => { if (nextPanel) openPanel(nextPanel); }}>
                {primaryLabel}
              </button>
              {panel === 'verify' && labDone && openInWorkspace && capstoneMotorConfig ? (
                <button
                  type="button"
                  className="learning-ghost-button"
                  onClick={() => openInWorkspace(
                    capstoneMotorConfig,
                    `Capstone Arm Motor (${capstoneMotorConfig.stator.stack_length_mm} mm · ${capstoneMotorConfig.winding.turns_per_coil}t)`,
                  )}
                >
                  Open this motor in coilEM →
                </button>
              ) : null}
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
