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
import { PENDING, Readout, fmtAmps, fmtTorque } from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3RecapBridge,
  Ch3Verdict,
} from './motorConstantsVisuals';
import { CoolingCompareBoard, ThermalChainBannerSvg } from './chapterFourVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  HeatPathLessonData, HeatPathPoint, MotorConstantsGeometryData,
} from './lessonSolveTypes';
import {
  ALL_CASES, CORRECT_AIR_PREDICTION, CORRECT_LIMIT_PREDICTION, CORRECT_PATH_PREDICTION,
  CORRECT_RULE_PREDICTION, CORRECT_SLOT_PREDICTION, FORCED, LIQUID, POTTED_FORCED, POTTED_LIQUID,
  REFERENCE_A, STILL,
  airComplete, biggestStep, caseKey, caseName, coldKm, completedHeatPathLabProgress,
  createHeatPathLabProgress, hasSolved, heatPathLabReducer, heatSteps, hotKm, limitComplete,
  pathComplete, readStoredHeatPathProgress, ruleComplete, slotComplete, slotWinner, squareRuleCurrentA,
} from './heatPathLab';
import type {
  AirPrediction, HeatCase, LimitPrediction, PathPrediction, RulePrediction, SlotPrediction,
} from './heatPathLab';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { MotorCanvas, NO_CANVAS_OVERLAYS } from '../../public/MotorCanvas';
import { PublicMotor3D } from '../../public/PublicMotor3D';
import { formatResistance } from '../../public/windingResistance';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonSixteenHeatPathProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then three more that follow the last one. */
type AfterAir = 'slot' | 'rule' | 'check';
type Panel = LearningLessonStage | AfterAir;
type CanvasView = 'motor' | '3d' | 'path' | 'cases';
const AFTER_AIR: readonly AfterAir[] = ['slot', 'rule', 'check'];
const isAfterAir = (value: unknown): value is AfterAir => AFTER_AIR.includes(value as AfterAir);

const LESSON_ID = 'heat-path';

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Path', title: 'Follow the heat out', summary: 'Every watt the copper makes has to reach the air. Follow the route it takes.' },
  { id: 'mesh', label: 'Limit', title: 'Find the all-day current', summary: 'The wire’s insulation sets a temperature the copper must stay under.' },
  { id: 'solve', label: 'Air', title: 'Blow air across it', summary: 'A fan lets the housing shed heat five times as easily. See what that buys.' },
  { id: 'slot', label: 'Slot', title: 'Two upgrades, one budget', summary: 'Two upgrades are on offer. Pick the one that helps more.' },
  { id: 'rule', label: 'Rule', title: 'What cooling buys', summary: 'Lesson 12 gave the rule for torque and heat. Use it on cooling.' },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All five lab exercises are complete.' },
];

const PATH_OPTIONS: ReadonlyArray<{ id: PathPrediction; label: string }> = [
  { id: 'slot', label: 'Inside the slot: from the copper to the steel' },
  { id: 'steel', label: 'Through the steel' },
  { id: 'air', label: 'At the surface: from the housing to the air' },
];
const LIMIT_OPTIONS: ReadonlyArray<{ id: LimitPrediction; label: string }> = [
  { id: 'eleven', label: 'About 11 A' },
  { id: 'thirteen', label: 'About 13 A: a third more room, a third more current' },
  { id: 'twenty', label: 'About 20 A' },
];
const AIR_OPTIONS: ReadonlyArray<{ id: AirPrediction; label: string }> = [
  { id: 'five', label: 'Go up about five times' },
  { id: 'forty', label: 'Go up, but well under twice' },
  { id: 'none', label: 'Hardly change' },
];
const SLOT_OPTIONS: ReadonlyArray<{ id: SlotPrediction; label: string }> = [
  { id: 'jacket', label: 'The liquid jacket' },
  { id: 'potting', label: 'Potting the slot' },
  { id: 'same', label: 'About the same' },
];
const RULE_OPTIONS: ReadonlyArray<{ id: RulePrediction; label: string }> = [
  { id: 'four', label: 'Four times' },
  { id: 'two', label: 'About twice' },
  { id: 'root-two', label: 'About 1.4 times' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Continuous torque', definition: 'The torque a motor can hold indefinitely: the point where heat escapes as fast as copper makes it at the winding temperature limit.' },
  { term: 'Heat path', definition: 'The route heat takes out of a motor: copper, the slot (wires, resin, and liner), steel, housing, air. The same watts cross every part in series.' },
  { term: 'Temperature drop', definition: 'How much cooler one end of a part is than the other while heat flows through it. A part that resists heat has a big drop.' },
  { term: 'Insulation class', definition: 'The temperature a wire’s enamel can survive. Class F is 155 °C; keeping 15 °C margin for hot spots leaves 140 °C.' },
  { term: 'Still air, fan, liquid jacket', definition: 'Three ways to cool the housing. A fan carries heat away ~5× as well as still air; liquid coolant pumped round the housing ~50×.' },
  { term: 'Potting', definition: 'Filling air gaps between slot wires with thermally conductive resin instead of varnish and air pockets.' },
  { term: 'Hot resistance', definition: 'Copper resists ~47% more at 140 °C than at 20 °C, so a hot winding generates more heat from the same current.' },
  { term: 'Km, the motor constant', definition: 'Torque ÷ √(copper heat), in N·m/√W (Lesson 12). It falls as copper warms because hot copper makes more heat per amp.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'biggest-drop',
    prompt: 'A motor in still air has its biggest temperature drop between the housing and the air. Which upgrade helps its continuous torque most?',
    options: ['Potting the slots.', 'A fan or fins on the housing.', 'Thicker magnets.'],
    correctIndex: 1,
    explanation: 'The biggest drop marks the hardest part of the path. Potting the slots improves a part that is not holding the heat back yet.',
  },
  {
    id: 'square-root',
    prompt: 'A cooling upgrade lets a motor shed nine times the heat at the same winding temperature. Its continuous torque becomes about…',
    options: ['Nine times.', 'Three times.', 'One and a half times.'],
    correctIndex: 1,
    explanation: 'Torque = Km × √heat. Nine times the heat is three times the torque, a little less if the steel starts to fill.',
  },
  {
    id: 'hot-copper',
    prompt: 'A winding measured cold seems able to carry 12 A before overheating. In use it reaches its limit at 11 A. Why?',
    options: [
      'Hot copper has more resistance, so the same current makes more heat.',
      'Hot steel carries less flux.',
      'The air around the motor gets thinner.',
    ],
    correctIndex: 0,
    explanation: 'Copper’s resistance rises about 0.4% for each degree. At 140 °C it is almost half as much again as at 20 °C, so the heat is too.',
  },
];

const PART_NAMES: Record<string, string> = {
  winding: 'Copper', teeth: 'Teeth', yoke: 'Back iron', housing: 'Housing', ambient: 'Air',
};
/** What the heat has to cross between two parts. */
const STEP_NAMES: Record<string, string> = {
  'winding:teeth': 'slot (wires & liner)',
  'teeth:yoke': 'steel',
  'yoke:housing': 'the fit',
  'housing:ambient': 'surface to air',
};

const fmtTemp = (value: number) => `${Math.round(value)} °C`;
const fmtHeat = (watts: number) => `${watts >= 100 ? Math.round(watts) : watts.toFixed(1)} W`;

/** Temperature stepping down along the heat's way out, with the biggest step marked. */
function HeatStaircase({ data, point }: { data: HeatPathLessonData; point: HeatPathPoint }) {
  const W = 600;
  const H = 300;
  const left = 56;
  const right = W - 20;
  const top = 26;
  const bottom = H - 44;
  const yMax = Math.max(160, point.temperatures_C[data.path[0]] * 1.08);
  const y = (temperature: number) => bottom - (temperature / yMax) * (bottom - top);
  const slot = (right - left) / data.path.length;
  const x = (index: number) => left + slot * index;
  const steps = heatSteps(data.path, point.temperatures_C);
  const worst = biggestStep(steps);
  return (
    <svg className="bemf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Temperature along the heat’s way out">
      <line x1={left} y1={bottom} x2={right} y2={bottom} className="bemf-chart-grid" />
      <line x1={left} y1={top} x2={left} y2={bottom} className="bemf-chart-grid" />
      <line x1={left} y1={y(data.winding_limit_C)} x2={right} y2={y(data.winding_limit_C)} className="mc-chart-ideal" />
      <text x={right} y={y(data.winding_limit_C) - 6} textAnchor="end" className="bemf-chart-label">
        winding limit {fmtTemp(data.winding_limit_C)}
      </text>
      <line x1={left} y1={y(data.ambient_C)} x2={right} y2={y(data.ambient_C)} className="bemf-chart-grid is-muted" />
      {data.path.map((part, index) => {
        const temperature = point.temperatures_C[part];
        const step = steps[index];
        const isWorst = step !== undefined && step === worst;
        return (
          <g key={part}>
            <line x1={x(index) + 6} y1={y(temperature)} x2={x(index + 1) - 6} y2={y(temperature)} className="mc-chart-slope" />
            <text x={x(index) + slot / 2} y={y(temperature) - 9} textAnchor="middle" className="bemf-chart-label is-live">
              {fmtTemp(temperature)}
            </text>
            <text x={x(index) + slot / 2} y={H - 22} textAnchor="middle" className="bemf-chart-axis">{PART_NAMES[part] ?? part}</text>
            {step ? (
              <>
                <line x1={x(index + 1)} y1={y(temperature)} x2={x(index + 1)} y2={y(point.temperatures_C[step.to])}
                  className={`mc-step-riser${isWorst ? ' is-worst' : ''}`} />
                {step.dropC >= 4 ? (
                  <text x={x(index + 1) - 8} y={(y(temperature) + y(point.temperatures_C[step.to])) / 2 + 4}
                    textAnchor="end" className={`mc-step-label${isWorst ? ' is-worst' : ''}`}>
                    −{Math.round(step.dropC)} °C
                  </text>
                ) : null}
                <text x={x(index + 1)} y={H - 6} textAnchor="middle" className="mc-step-name">
                  {STEP_NAMES[`${step.from}:${step.to}`] ?? ''}
                </text>
              </>
            ) : null}
          </g>
        );
      })}
      <text x={left - 8} y={top + 8} textAnchor="end" className="bemf-chart-axis">{Math.round(yMax)} °C</text>
      <text x={left - 8} y={bottom + 4} textAnchor="end" className="bemf-chart-axis">0</text>
    </svg>
  );
}

export const LearningLessonSixteenHeatPath: React.FC<LearningLessonSixteenHeatPathProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(heatPathLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedHeatPathLabProgress()
      : readStoredHeatPathProgress(readLessonSession(LESSON_ID).labProgress) ?? createHeatPathLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);
  const storedAfterAirRef = React.useRef(readLessonSession(LESSON_ID).afterAir);

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterAir, setAfterAir] = React.useState<AfterAir | null>(null);
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'afterAir', afterAir); }, [afterAir]);
  const [design, setDesign] = React.useState<MotorConstantsGeometryData | null>(null);
  const [solves, setSolves] = React.useState<Record<string, HeatPathLessonData>>({});
  const [queue, setQueue] = React.useState<HeatCase[]>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<HeatCase>(STILL);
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

  const pathDone = pathComplete(progress);
  const limitDone = limitComplete(progress);
  const airDone = airComplete(progress);
  const slotDone = slotComplete(progress);
  const labDone = ruleComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !pathDone ? 'design'
    : !limitDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterAir === null || !airDone ? lessonStage
    : afterAir === 'check' && labDone ? 'check'
      : afterAir !== 'slot' && slotDone ? 'rule' : 'slot';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  React.useEffect(() => {
    let cancelled = false;
    solveClient.fetchMagnetCircuitGeometry({ gap: 1, magnet: 4, grade: 'N42', iron: 12 }).then((data) => {
      if (!cancelled && mountedRef.current) setDesign(data);
    }).catch(() => { /* The picture then stays blank; the lesson still works. */ });
    return () => { cancelled = true; };
  }, [solveClient]);

  const reading = (item: HeatCase): HeatPathLessonData | null => (
    hasSolved(progress, item) ? solves[caseKey(item)] ?? null : null
  );
  const still = reading(STILL);
  const forced = reading(FORCED);
  const liquid = reading(LIQUID);
  const pottedForced = reading(POTTED_FORCED);
  const pottedLiquid = reading(POTTED_LIQUID);
  const stillPoint = still?.point ?? null;
  const stillLimit = progress.limitFound ? still?.continuous ?? null : null;

  const pendingKey = [...queue.map(caseKey), ...progress.solved].find((key) => !solves[key]) ?? null;
  const pendingCase = pendingKey === null ? null : ALL_CASES.find((item) => caseKey(item) === pendingKey) ?? null;
  React.useEffect(() => {
    if (!pendingCase || solving !== null || solveError !== null || inFlightRef.current) return;
    const key = caseKey(pendingCase);
    inFlightRef.current = true;
    setSolving(key);
    solveClient.fetchHeatPathSolve({ ...pendingCase, amps: REFERENCE_A }).then((data) => {
      if (mountedRef.current) setSolves((current) => ({ ...current, [key]: data }));
    }).catch((error: unknown) => {
      if (mountedRef.current) setSolveError(error instanceof Error ? error.message : 'The estimate did not finish.');
    }).finally(() => {
      inFlightRef.current = false;
      if (mountedRef.current) setSolving(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, solveClient, solveError, solving]);

  React.useEffect(() => {
    queue.forEach((item) => {
      if (solves[caseKey(item)]) dispatch({ type: 'solved', item });
    });
  }, [queue, solves]);
  const asked = (items: readonly HeatCase[]) => items.every((item) => (
    queue.some((queued) => caseKey(queued) === caseKey(item))
  ));
  const ask = (items: readonly HeatCase[]) => {
    setSolveError(null);
    setQueue((current) => [...current, ...items]);
    setShown(items[items.length - 1]);
    setCanvasView('path');
  };
  const waiting = queue.some((item) => !hasSolved(progress, item));

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'slot' || nextPanel === 'rule' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterAir(after);
    const want = nextPanel === 'solve' ? FORCED : nextPanel === 'slot' || nextPanel === 'rule' ? POTTED_FORCED : STILL;
    setShown(hasSolved(progress, want) ? want : STILL);
    setCanvasView(nextPanel === 'rule' ? 'cases' : 'path');
  }, [onStageChange, progress]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    const storedAfterAir = storedAfterAirRef.current;
    if (storedStage === 'solve' && isAfterAir(storedAfterAir)) openPanel(storedAfterAir);
    else if (storedStage === 'mesh' || storedStage === 'solve') openPanel(storedStage);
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
    openPanel('design');
    setCanvasView('motor');
  };

  const panelComplete: Record<Panel, boolean> = {
    design: pathDone, mesh: limitDone, solve: airDone, slot: slotDone, rule: labDone,
    check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [pathDone, limitDone, airDone, slotDone, labDone, labDone && knowledgePassed];
    const available = [true, pathDone, limitDone, airDone, slotDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [pathDone, limitDone, airDone, slotDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 4 · Lesson 15',
    lessonNumber: 15, lessonCount: 22, title: 'Continuous Torque: Where the Heat Goes',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const busy = solving !== null || waiting;
  const solvingNote = 'Solving the motor’s torque curve, then where the heat goes… The first time can take a few minutes.';
  const verdict = (correct: boolean) => (correct ? 'You predicted it.' : 'Not what you predicted.');
  const temp = (point: HeatPathPoint | null | undefined, part: string) => (
    point && point.temperatures_C[part] !== undefined ? fmtTemp(point.temperatures_C[part]) : '…'
  );
  const drop = (point: HeatPathPoint | null | undefined, from: string, to: string) => (
    point ? `${Math.round(point.temperatures_C[from] - point.temperatures_C[to])} °C` : '…'
  );
  const amps = (point: HeatPathPoint | null | undefined) => (point ? fmtAmps(point.phase_current_rms_A) : '…');
  const torque = (point: HeatPathPoint | null | undefined) => (point ? fmtTorque(point.torque_Nm) : '…');
  const heat = (point: HeatPathPoint | null | undefined) => (point ? fmtHeat(point.copper_heat_W) : '…');
  const gain = (from: HeatPathPoint | null | undefined, to: HeatPathPoint | null | undefined) => (
    from && to ? `${Math.round((to.torque_Nm / from.torque_Nm - 1) * 100)}%` : '…'
  );
  const ambientC = still?.ambient_C ?? 25;
  const limitC = still?.winding_limit_C ?? 140;
  const riseAtReference = stillPoint ? stillPoint.temperatures_C.winding - ambientC : null;
  const squareRuleA = riseAtReference === null ? null : squareRuleCurrentA(REFERENCE_A, riseAtReference, limitC - ambientC);
  const forcedLimit = forced?.continuous ?? null;
  const liquidLimit = liquid?.continuous ?? null;
  const pottedForcedLimit = pottedForced?.continuous ?? null;
  const pottedLiquidLimit = pottedLiquid?.continuous ?? null;
  const fullStillLimit = still?.continuous ?? null;
  const ruleHeatRatio = fullStillLimit && pottedForcedLimit
    ? (pottedForcedLimit.copper_heat_W / fullStillLimit.copper_heat_W).toFixed(1) : '…';
  const ruleTorqueRatio = fullStillLimit && pottedForcedLimit
    ? (pottedForcedLimit.torque_Nm / fullStillLimit.torque_Nm).toFixed(2) : '…';
  const bestRatio = fullStillLimit && pottedLiquidLimit
    ? (pottedLiquidLimit.torque_Nm / fullStillLimit.torque_Nm).toFixed(1) : '…';
  const fanHeatRatio = fullStillLimit && forcedLimit
    ? (forcedLimit.copper_heat_W / fullStillLimit.copper_heat_W).toFixed(1) : '…';
  const fanCurrentRatio = fullStillLimit && forcedLimit
    ? (forcedLimit.phase_current_rms_A / fullStillLimit.phase_current_rms_A).toFixed(1) : '…';
  const winner = forcedLimit && liquidLimit && pottedForcedLimit
    ? slotWinner(liquidLimit.torque_Nm, pottedForcedLimit.torque_Nm) : null;
  const winnerText = winner === null ? '…' : winner === 'potting' ? 'Potting won.' : 'The jacket won.';
  const hotKmText = fullStillLimit ? `${hotKm(fullStillLimit.torque_Nm, fullStillLimit.copper_heat_W).toFixed(2)} N·m/√W` : '…';
  const coldKmText = fullStillLimit && fullStillLimit.phase_resistance_20C_ohm
    ? `${coldKm(fullStillLimit.torque_Nm, fullStillLimit.phase_current_rms_A, fullStillLimit.phase_resistance_20C_ohm).toFixed(2)} N·m/√W`
    : '…';

  const feedback: string = solveError ? `The estimate did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? progress.pathPrediction === null ? 'Predict where the biggest temperature drop will be.'
          : !pathDone ? `Now hold ${REFERENCE_A} A in still air.`
            : `The biggest drop is at the surface, from housing to air. ${verdict(progress.pathPrediction === CORRECT_PATH_PREDICTION)}`
        : panel === 'mesh'
          ? progress.limitPrediction === null ? 'Predict the current that brings the copper to its limit.'
            : !limitDone ? 'Now find the all-day current.'
              : `${amps(stillLimit)} is the most this motor can hold all day in still air. ${verdict(progress.limitPrediction === CORRECT_LIMIT_PREDICTION)}`
          : panel === 'solve'
            ? progress.airPrediction === null ? 'Predict what a fan does to the continuous torque.'
              : !airDone ? 'Now add the fan.'
                : `The fan bought ${gain(fullStillLimit, forcedLimit)} more continuous torque. ${verdict(progress.airPrediction === CORRECT_AIR_PREDICTION)}`
            : panel === 'slot'
              ? progress.slotPrediction === null ? 'Predict which upgrade helps more.'
                : !hasSolved(progress, POTTED_FORCED) ? 'Now try both upgrades.'
                  : !slotDone ? `${winnerText} Now do both together.`
                    : `Potting bought ${gain(forcedLimit, pottedForcedLimit)}; the jacket bought ${gain(forcedLimit, liquidLimit)}. ${verdict(progress.slotPrediction === CORRECT_SLOT_PREDICTION)}`
              : progress.rulePrediction === null ? 'Predict what four times the heat shed buys.'
                : `${ruleHeatRatio}× heat shed → ${ruleTorqueRatio}× torque. ${verdict(progress.rulePrediction === CORRECT_RULE_PREDICTION)}`;
  const predictionWrong = panel === 'design' ? progress.pathPrediction !== CORRECT_PATH_PREDICTION
    : panel === 'mesh' ? progress.limitPrediction !== CORRECT_LIMIT_PREDICTION
      : panel === 'solve' ? progress.airPrediction !== CORRECT_AIR_PREDICTION
        : panel === 'slot' ? progress.slotPrediction !== CORRECT_SLOT_PREDICTION
          : panel === 'rule' ? progress.rulePrediction !== CORRECT_RULE_PREDICTION : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const solveButton = (label: string, items: readonly HeatCase[]) => (
    <button type="button" className="learning-primary-button" disabled={(asked(items) && !solveError) || busy}
      onClick={() => ask(items)}>
      {asked(items) && !solveError ? 'Working…' : label}
    </button>
  );

  const heatRecapBridge = (
    <Ch3RecapBridge
      kicker="Recap · Lessons 12 & 14 → Heat path"
      items={[
        {
          badge: 'L12',
          title: 'Km & copper heat',
          tone: 'cyan',
          body: (
            <>
              Holding still at 0 rpm turns 100% of electrical input into copper heat: <code>P_cu = (τ ÷ Km)²</code>.
            </>
          ),
        },
        {
          badge: 'L14',
          title: 'Peak burst soak',
          tone: 'amber',
          body: (
            <>
              For a short burst, copper mass soaks up heat (~9 N·m at 80 A for ~30 s) until it hits <code>{fmtTemp(limitC)}</code>.
            </>
          ),
        },
        {
          badge: 'Now',
          title: 'All-day continuous torque',
          tone: 'emerald',
          highlight: true,
          body: (
            <>
              Held all day, heat must escape out through <strong>slot → steel → housing → air</strong>. The biggest ΔT marks the bottleneck.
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
      label: 'Predict biggest temperature drop',
      status: progress.pathPrediction !== null ? 'done' : 'active',
      summary: optionLabel(PATH_OPTIONS, progress.pathPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Every link in the escape route resists heat flow and drops temperature. The harder a link is to cross, the steeper its drop.</p>
          <LessonQuestion>Hold {REFERENCE_A} A in still air. The biggest temperature drop will be…</LessonQuestion>
          <LessonChoices
            label="Heat path prediction"
            options={PATH_OPTIONS}
            value={progress.pathPrediction}
            correctId={pathDone ? CORRECT_PATH_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-path', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Hold ${REFERENCE_A} A in still air`,
      status: pathDone ? 'done' : progress.pathPrediction !== null ? 'active' : 'locked',
      summary: pathDone ? `Copper ${temp(stillPoint, 'winding')} · ${heat(stillPoint)}` : undefined,
      content: !pathDone ? (
        <>
          <p className="lesson-lab-note">Hold <strong>{REFERENCE_A} A</strong> in still air and inspect the settled temperature staircase.</p>
          {solveButton(`Hold ${REFERENCE_A} A in still air`, [STILL])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Copper settled at <strong>{temp(stillPoint, 'winding')}</strong>; housing sits at <strong>{temp(stillPoint, 'housing')}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: pathDone ? 'done' : 'locked',
      summary: pathDone ? `Housing → Air (−${drop(stillPoint, 'housing', 'ambient')})` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.pathPrediction === CORRECT_PATH_PREDICTION ? 'good' : 'bad'}
          title={`Biggest drop: Housing → Air (−${drop(stillPoint, 'housing', 'ambient')})`}
          tag="Surface bottleneck"
        >
          <ul className="ch3-verdict-list">
            <li>Copper settles at <strong>{temp(stillPoint, 'winding')}</strong> ({heat(stillPoint)}): −{drop(stillPoint, 'winding', 'teeth')} across the slot, only −{drop(stillPoint, 'teeth', 'housing')} through steel + housing.</li>
            <li>The whole outer case sits at <strong>{temp(stillPoint, 'housing')}</strong> because still air barely carries heat away.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict all-day current at ${fmtTemp(limitC)}`,
      status: progress.limitPrediction !== null ? 'done' : 'active',
      summary: optionLabel(LIMIT_OPTIONS, progress.limitPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Class F limit: <strong>{fmtTemp(limitC)}</strong> (ΔT = {Math.round(limitC - ambientC)} °C). At {REFERENCE_A} A copper is +{riseAtReference === null ? '…' : `${Math.round(riseAtReference)} °C`}; heat scales as <code>I²</code>.</p>
          <LessonQuestion>The all-day current that brings copper to {fmtTemp(limitC)} is…</LessonQuestion>
          <LessonChoices
            label="All-day current prediction"
            options={LIMIT_OPTIONS}
            value={progress.limitPrediction}
            correctId={limitDone ? CORRECT_LIMIT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-limit', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: `Find steady current at ${fmtTemp(limitC)}`,
      status: limitDone ? 'done' : progress.limitPrediction !== null ? 'active' : 'locked',
      summary: limitDone ? `${amps(stillLimit)} → ${torque(stillLimit)}` : undefined,
      content: !limitDone ? (
        <>
          <p className="lesson-lab-note">Raise the steady current until the hottest copper settles at <strong>{fmtTemp(limitC)}</strong>.</p>
          <button type="button" className="learning-primary-button" onClick={() => { dispatch({ type: 'limit-found' }); setCanvasView('path'); }}>
            Find the all-day current
          </button>
        </>
      ) : (
        <p className="lesson-lab-note">
          Steady current at {fmtTemp(limitC)}: <strong>{amps(stillLimit)}</strong> holding <strong>{torque(stillLimit)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: limitDone ? 'done' : 'locked',
      summary: limitDone ? `${torque(stillLimit)} all day` : undefined,
      content: (
        <Ch3Verdict
          tone={progress.limitPrediction === CORRECT_LIMIT_PREDICTION ? 'good' : 'bad'}
          title={`All-day rating: ${amps(stillLimit)} → ${torque(stillLimit)} (${heat(stillLimit)})`}
          tag="Hot copper penalty"
        >
          <ul className="ch3-verdict-list">
            <li><code>I²</code> scaling alone predicts {squareRuleA === null ? '…' : fmtAmps(squareRuleA)}, but hot copper resists more ({stillLimit?.phase_resistance_20C_ohm ? formatResistance(stillLimit.phase_resistance_20C_ohm) : '…'} → <strong>{stillLimit?.phase_resistance_ohm ? formatResistance(stillLimit.phase_resistance_ohm) : '…'}</strong>).</li>
            <li>Compare Lesson 14’s ~9 N·m burst with <strong>{torque(stillLimit)}</strong> all day, and housing is {temp(stillLimit, 'housing')} (too hot to touch!).</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict fan-cooled torque',
      status: progress.airPrediction !== null ? 'done' : 'active',
      summary: optionLabel(AIR_OPTIONS, progress.airPrediction),
      content: (
        <>
          <p className="lesson-lab-note">The biggest drop was housing → air. A fan carries heat off the housing <strong>~5× faster</strong> than still air.</p>
          <LessonQuestion>In still air the motor holds {torque(fullStillLimit)} all day. With the fan, continuous torque will…</LessonQuestion>
          <LessonChoices
            label="Fan prediction"
            options={AIR_OPTIONS}
            value={progress.airPrediction}
            correctId={airDone ? CORRECT_AIR_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-air', prediction })}
          />
        </>
      ),
    },
    {
      id: 'run',
      label: 'Add the fan & solve',
      status: airDone ? 'done' : progress.airPrediction !== null ? 'active' : 'locked',
      summary: airDone ? `${torque(forcedLimit)} (+${gain(fullStillLimit, forcedLimit)})` : undefined,
      content: !airDone ? (
        <>
          <p className="lesson-lab-note">Turn on the fan and find the new continuous torque at {fmtTemp(limitC)}.</p>
          {solveButton('Add the fan', [FORCED])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Fan-cooled motor holds <strong>{torque(forcedLimit)}</strong> ({heat(forcedLimit)}) at {fmtTemp(limitC)}.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: airDone ? 'done' : 'locked',
      summary: airDone ? 'Bottleneck shifted to slot' : undefined,
      content: (
        <Ch3Verdict
          tone={progress.airPrediction === CORRECT_AIR_PREDICTION ? 'good' : 'bad'}
          title={`Fan lifted torque +${gain(fullStillLimit, forcedLimit)} (${torque(fullStillLimit)} → ${torque(forcedLimit)})`}
          tag="Bottleneck shifted!"
        >
          <ul className="ch3-verdict-list">
            <li>Heat shed rose {fanHeatRatio}× ({heat(fullStillLimit)} → {heat(forcedLimit)}), buying only {fanCurrentRatio}× current (<code>I ∝ √P</code>).</li>
            <li>Housing cooled to {temp(forcedLimit, 'housing')} (−{drop(forcedLimit, 'housing', 'ambient')}), so the bottleneck jumped inside to the <strong>slot (−{drop(forcedLimit, 'winding', 'teeth')})</strong>!</li>
          </ul>
        </Ch3Verdict>
      ),
    },
  ];

  const slotSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: 'Predict jacket vs. potting',
      status: progress.slotPrediction !== null ? 'done' : 'active',
      summary: optionLabel(SLOT_OPTIONS, progress.slotPrediction),
      content: (
        <>
          <ul className="ch3-verdict-list">
            <li><strong>Liquid jacket:</strong> cools the outer housing 10× better than the fan.</li>
            <li><strong>Slot potting:</strong> resin between wires (5× higher conductivity).</li>
          </ul>
          <LessonQuestion>Which single upgrade raises continuous torque more?</LessonQuestion>
          <LessonChoices
            label="Upgrade prediction"
            options={SLOT_OPTIONS}
            value={progress.slotPrediction}
            correctId={hasSolved(progress, POTTED_FORCED) ? CORRECT_SLOT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-slot', prediction })}
          />
        </>
      ),
    },
    {
      id: 'compare',
      label: 'Test liquid jacket vs. potting',
      status: hasSolved(progress, POTTED_FORCED) ? 'done' : progress.slotPrediction !== null ? 'active' : 'locked',
      summary: hasSolved(progress, POTTED_FORCED)
        ? `Potting +${gain(forcedLimit, pottedForcedLimit)} vs jacket +${gain(forcedLimit, liquidLimit)}`
        : undefined,
      content: !hasSolved(progress, POTTED_FORCED) ? (
        <>
          <p className="lesson-lab-note">Test both upgrades on the fan-cooled motor and see which moves the needle.</p>
          {solveButton('Try both upgrades', [LIQUID, POTTED_FORCED])}
        </>
      ) : (
        <Ch3Verdict
          tone={progress.slotPrediction === CORRECT_SLOT_PREDICTION ? 'good' : 'bad'}
          title={`Potting (+${gain(forcedLimit, pottedForcedLimit)}) beat liquid jacket (+${gain(forcedLimit, liquidLimit)})`}
          tag="Fix biggest ΔT"
        >
          <ul className="ch3-verdict-list">
            <li>Surface drop was already down to {drop(forcedLimit, 'housing', 'ambient')}, so the jacket had little left to win.</li>
            <li>Potting attacked the active <strong>{drop(forcedLimit, 'winding', 'teeth')}</strong> slot bottleneck directly.</li>
          </ul>
        </Ch3Verdict>
      ),
    },
    {
      id: 'combine',
      label: 'Combine potting + liquid jacket',
      status: slotDone ? 'done' : hasSolved(progress, POTTED_FORCED) ? 'active' : 'locked',
      summary: slotDone ? `${torque(pottedLiquidLimit)} (${bestRatio}× bare)` : undefined,
      content: !slotDone ? (
        <>
          <p className="lesson-lab-note">Now clear both bottlenecks together: pot the slot AND fit the liquid jacket.</p>
          {solveButton('Pot the slot and fit the jacket', [POTTED_LIQUID])}
        </>
      ) : (
        <p className="lesson-lab-note">
          Combined upgrades reach <strong>{torque(pottedLiquidLimit)}</strong> all day ({bestRatio}× bare still air).
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: slotDone ? 'done' : 'locked',
      summary: slotDone ? `${bestRatio}× continuous torque` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.slotPrediction === CORRECT_SLOT_PREDICTION ? 'good' : 'bad'}
            title={`Potting (+${gain(forcedLimit, pottedForcedLimit)}) beat jacket (+${gain(forcedLimit, liquidLimit)}); both reach ${torque(pottedLiquidLimit)}`}
            tag="Fix biggest ΔT"
          >
            <p className="ch3-verdict-body">Clearing the inner slot drop first unlocked the outer jacket; every bottleneck falls in order.</p>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Both upgrades combined"
            equation={`${torque(pottedLiquidLimit)} all day (${bestRatio}× bare still air)`}
            note="Same magnets, copper, and steel: continuous torque depends as much on cooling as on the motor."
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const ruleSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict torque from ${ruleHeatRatio}× watts`,
      status: progress.rulePrediction !== null ? 'done' : 'active',
      summary: optionLabel(RULE_OPTIONS, progress.rulePrediction),
      content: (
        <>
          <Ch3Verdict tone="info" title={`Potted + fan sheds ${ruleHeatRatio}× the heat (${heat(fullStillLimit)} → ${heat(pottedForcedLimit)})`} tag="Same 140 °C">
            <p className="ch3-verdict-body">Lesson 12’s rule: <code>τ = Km × √P_cu</code>. Cooling doesn’t change Km; it raises the watts the motor can shed.</p>
          </Ch3Verdict>
          <LessonQuestion>With {ruleHeatRatio}× the heat shed, continuous torque compared to bare still air is…</LessonQuestion>
          <LessonChoices
            label="Cooling rule prediction"
            options={RULE_OPTIONS}
            value={progress.rulePrediction}
            correctId={progress.rulePrediction !== null ? CORRECT_RULE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-rule', prediction })}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: progress.rulePrediction !== null ? 'done' : 'locked',
      summary: progress.rulePrediction !== null ? `${ruleHeatRatio}× watts → ${ruleTorqueRatio}× torque` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.rulePrediction === CORRECT_RULE_PREDICTION ? 'good' : 'bad'}
            title={`${ruleHeatRatio}× watts shed → ${ruleTorqueRatio}× torque (square-root law)`}
            tag="√Cooling law"
          >
            <ul className="ch3-verdict-list">
              <li>Slightly under 2× because steel begins saturating at {amps(pottedForcedLimit)} (Lesson 14).</li>
              <li>Use <strong>hot Km</strong> at {fmtTemp(limitC)}: <strong>{hotKmText}</strong> vs. cold {coldKmText} (Lesson 12).</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Continuous torque law"
            equation="τ_cont = Km_hot × √P_shed"
            note="Doubling continuous torque requires 4× cooling, or raising Km with more copper/field (Lessons 12–13)."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <>
      <Ch3Disclosure title="Recap: L12 & L14 → Heat path" badge="L12–15">
        {heatRecapBridge}
      </Ch3Disclosure>
      <LessonAccordion
        label="Heat path steps"
        resetKey={panel}
        recommendedId={progress.pathPrediction === null ? 'predict' : !pathDone ? 'run' : 'result'}
        items={designSections}
      />
    </>
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="All-day current steps"
      resetKey={panel}
      recommendedId={progress.limitPrediction === null ? 'predict' : !limitDone ? 'run' : 'result'}
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Fan cooling steps"
      resetKey={panel}
      recommendedId={progress.airPrediction === null ? 'predict' : !airDone ? 'run' : 'result'}
      items={solveSections}
    />
  ) : panel === 'slot' ? (
    <LessonAccordion
      label="Jacket or potting steps"
      resetKey={panel}
      recommendedId={
        progress.slotPrediction === null ? 'predict'
          : !hasSolved(progress, POTTED_FORCED) ? 'compare'
            : !slotDone ? 'combine'
              : 'result'
      }
      items={slotSections}
    />
  ) : (
    <LessonAccordion
      label="Cooling law steps"
      resetKey={panel}
      recommendedId={progress.rulePrediction === null ? 'predict' : 'result'}
      items={ruleSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'rule' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const solvedCases = ALL_CASES.filter((item) => hasSolved(progress, item));
  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = [
    { id: 'motor', label: 'Motor' },
    { id: '3d', label: '3D motor', disabled: !design },
    { id: 'path', label: 'Heat path', disabled: !pathDone && !asked([STILL]) },
    { id: 'cases', label: 'Cooling compared', disabled: !limitDone },
  ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;
  const shownData = reading(shown);
  const shownAtLimit = caseKey(shown) !== caseKey(STILL) || (progress.limitFound && panel !== 'design');
  const shownPoint = shownData ? (shownAtLimit ? shownData.continuous : shownData.point) : null;

  const activeSteps = shownData && shownPoint ? heatSteps(shownData.path, shownPoint.temperatures_C) : [];
  const activeWorst = activeSteps.length > 0 ? biggestStep(activeSteps) : null;
  const activeWorstIndex = activeWorst ? activeSteps.indexOf(activeWorst) : -1;

  const stageHud = (
    <div className="ch3-stage-hud" aria-label="Active thermal setup">
      <span className="ch3-hud-chip is-amber">
        <span>Cooling</span>
        <strong>{caseName(shown)}</strong>
      </span>
      <span className="ch3-hud-chip is-rose">
        <span>Limit</span>
        <strong>{fmtTemp(limitC)}</strong>
      </span>
      {shownPoint ? (
        <span className="ch3-hud-chip is-cyan">
          <span>Copper</span>
          <strong>{temp(shownPoint, 'winding')}</strong>
        </span>
      ) : null}
    </div>
  );

  const canvasBody = shownView === 'motor' ? (
    <LessonLabViewport label="2p/6s joint motor · 36 turns · 0 rpm static hold" className="mc-field-viewport">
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
    <LessonLabViewport label="3D view · 2p/6s joint motor · drag to orbit" className="mc-field-viewport">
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
  ) : shownView === 'path' ? (
    <LessonLabViewport
      label={shownPoint
        ? `${caseName(shown)} · ${fmtAmps(shownPoint.phase_current_rms_A)} · ${fmtHeat(shownPoint.copper_heat_W)}${shownAtLimit ? ' · at limit' : ''}`
        : `${caseName(shown)} · not solved yet`}
      className="is-centered"
    >
      {shownData && shownPoint ? (
        <div className="ch4-heat-board">
          <ThermalChainBannerSvg
            caseLabel={caseName(shown)}
            currentA={shownPoint.phase_current_rms_A}
            heatW={shownPoint.copper_heat_W}
            limitC={shownData.winding_limit_C}
            nodes={shownData.path.map((part) => ({
              label: PART_NAMES[part] ?? part,
              tempC: shownPoint.temperatures_C[part],
            }))}
            drops={activeSteps.map((step) => ({
              dropC: step.dropC,
              via: STEP_NAMES[`${step.from}:${step.to}`] ?? '',
            }))}
            worstIndex={activeWorstIndex}
          />
          <HeatStaircase data={shownData} point={shownPoint} />
        </div>
      ) : <p className="mc-empty">{busy ? solvingNote : 'Hold a load to trace where its heat goes.'}</p>}
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label={`Cooling compared · each at ${fmtTemp(limitC)} limit`} className="is-centered">
      <CoolingCompareBoard
        activeKey={caseKey(shown)}
        limitC={limitC}
        hotKmText={hotKmText}
        coldKmText={coldKmText}
        showKmNote={labDone}
        onSelect={(key) => {
          const picked = ALL_CASES.find((c) => caseKey(c) === key);
          if (picked) {
            setShown(picked);
            setCanvasView('path');
          }
        }}
        rows={ALL_CASES.map((item) => {
          const data = reading(item);
          const point = data && (caseKey(item) !== caseKey(STILL) || progress.limitFound) ? data.continuous : null;
          return {
            key: caseKey(item),
            name: caseName(item),
            solved: point !== null,
            amps: point?.phase_current_rms_A ?? null,
            torqueNm: point?.torque_Nm ?? null,
            heatW: point?.copper_heat_W ?? null,
            housingC: point ? point.temperatures_C.housing : null,
          };
        })}
      />
    </LessonLabViewport>
  );

  const inspectPoint = shownPoint;
  const heroKpis = [
    {
      label: 'Copper temp',
      value: inspectPoint ? temp(inspectPoint, 'winding') : PENDING,
      sub: `limit ${fmtTemp(limitC)}`,
      tone: 'rose' as const,
      pending: !inspectPoint,
    },
    {
      label: shownAtLimit ? 'Continuous τ' : 'Torque held',
      value: inspectPoint ? torque(inspectPoint) : PENDING,
      sub: inspectPoint ? `${amps(inspectPoint)} rms` : caseName(shown),
      tone: 'emerald' as const,
      pending: !inspectPoint,
    },
    {
      label: 'Heat shed',
      value: inspectPoint ? heat(inspectPoint) : PENDING,
      sub: inspectPoint ? `housing ${temp(inspectPoint, 'housing')}` : 'steady state',
      tone: 'amber' as const,
      pending: !inspectPoint,
    },
    {
      label: 'Biggest drop',
      value: activeWorst ? `−${Math.round(activeWorst.dropC)} °C` : PENDING,
      sub: activeWorst ? (STEP_NAMES[`${activeWorst.from}:${activeWorst.to}`] ?? 'bottleneck') : 'thermal bottleneck',
      tone: 'cyan' as const,
      pending: !activeWorst,
    },
  ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary="Steady-state temperatures, heat shed, and continuous torque (rms amps)."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      <section className="lesson-lab-card" aria-label="Temperatures along the path">
        <h3>{caseName(shown)}{inspectPoint ? ` · ${fmtAmps(inspectPoint.phase_current_rms_A)}` : ''}</h3>
        <dl className="back-emf-readout">
          <Readout label="Copper" value={inspectPoint ? temp(inspectPoint, 'winding') : null}
            formula={shownData ? `limit ${fmtTemp(shownData.winding_limit_C)}` : null} />
          <Readout label="Teeth" value={inspectPoint ? temp(inspectPoint, 'teeth') : null}
            formula={inspectPoint ? `−${drop(inspectPoint, 'winding', 'teeth')} across slot` : null} />
          <Readout label="Housing" value={inspectPoint ? temp(inspectPoint, 'housing') : null}
            formula={inspectPoint ? `−${drop(inspectPoint, 'teeth', 'housing')} through steel + fit` : null} />
          <Readout label="Air" value={inspectPoint ? temp(inspectPoint, 'ambient') : null}
            formula={inspectPoint ? `−${drop(inspectPoint, 'housing', 'ambient')} off housing` : null} />
          <Readout label="Copper heat" value={inspectPoint ? heat(inspectPoint) : null}
            formula={inspectPoint && inspectPoint.phase_resistance_ohm !== null
              ? `3 × ${inspectPoint.phase_current_rms_A.toFixed(1)}² × ${(inspectPoint.phase_resistance_ohm * 1000).toFixed(1)} mΩ` : null} />
          <Readout label="Torque held" value={inspectPoint ? torque(inspectPoint) : null}
            formula="interpolated from Lesson 14 torque curve" />
        </dl>
      </section>
      {limitDone ? (
        <section className="lesson-lab-card" aria-label="Continuous torque of each cooling">
          <h3>Continuous torque</h3>
          <dl className="back-emf-readout">
            {solvedCases.map((item) => {
              const point = reading(item)?.continuous ?? null;
              return (
                <Readout key={caseKey(item)} label={caseName(item)} value={point ? fmtTorque(point.torque_Nm) : null}
                  formula={point ? `${fmtAmps(point.phase_current_rms_A)} · ${fmtHeat(point.copper_heat_W)} shed` : null} />
              );
            })}
          </dl>
        </section>
      ) : null}
      <Ch3Disclosure title="Continuous torque laws" badge="5 rules">
        <ol className="mc-derivation">
            <li><strong>Series path:</strong> all watts cross slot, steel, housing, and air; the biggest ΔT is the bottleneck.</li>
          <li><strong>Hot copper:</strong> +47% resistance at 140 °C lowers hot Km and caps steady current below cold scaling.</li>
          <li><strong>Shifting bottleneck:</strong> fixing housing→air with a fan exposes the internal slot drop.</li>
          <li><strong>Spend on the drop:</strong> upgrade the largest ΔT link first; improving small links buys little.</li>
            <li><strong>Square-root cooling:</strong> <code>τ_cont = Km_hot × √P_shed</code>, so 4× cooling buys ~2× torque.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this thermal model" badge="Lumped">
        <p className="lesson-lab-note">Steady-state lumped thermal network (experimental estimate): housing convection uses h = 10 / 50 / 500 W/m²·K (still / fan / liquid jacket); slot fill k = 0.2 W/m·K bare vs. 1.0 W/m·K potted.</p>
        <p className="lesson-lab-note">0 rpm hold has zero iron/friction loss; copper resistance is evaluated at settled temperature. Torque is interpolated from Lesson 14’s FEA saturation curve.</p>
          <p className="lesson-lab-note">Limit is checked at the hottest copper (including end turns), taking tens of minutes to reach steady state, which explains why short bursts in Lesson 14 go far higher.</p>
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
              {shownView !== 'motor' && shownView !== '3d' && solvedCases.length > 1 ? (
                <LessonDockGroup label="Cooling">
                  <LessonSegmented
                    label="Cooling on show"
                    value={caseKey(shown)}
                    onChange={(key) => setShown(solvedCases.find((item) => caseKey(item) === key) ?? STILL)}
                    options={solvedCases.map((item) => ({ id: caseKey(item), label: caseName(item) }))}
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
                ? 'Lesson complete. That finishes Chapter 4. Next, shape the motor itself: slots and poles, in Lesson 16.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 15.`}
            >
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => openPanel('rule')}>← Review experiment</LessonLink>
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
          title="Heat path lab"
          label="Current exercise"
          footer={(
            <LessonNextStep hint={solveError ? `The estimate did not finish: ${solveError}` : busy ? solvingNote : undefined} tone={solveError ? 'warn' : undefined}>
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
              Try again
            </button>
          ) : null}
        </LessonLabPanel>
      )}
    </LessonLab>
  );
};
