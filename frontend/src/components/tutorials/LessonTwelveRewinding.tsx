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
import {
  PENDING, Readout, fmtAmps, fmtKt, fmtKv, fmtRpm, fmtTorque,
} from './motorConstantsParts';
import {
  Ch3Disclosure,
  Ch3FormulaCard,
  Ch3KpiGrid,
  Ch3Verdict,
  FairFightBoard,
  SlotWireZoomSvg,
  SupplyWindowBoard,
} from './motorConstantsVisuals';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { useLearningProgress } from './useLearningProgress';
import { readLessonSession, useLessonResume, writeLessonSessionValue } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type {
  MotorConstantsGeometryData, MotorConstantsLessonData, MotorConstantsPlaybackData,
} from './lessonSolveTypes';
import {
  BASE_TURNS, CORRECT_BACK_EMF_PREDICTION, CORRECT_HEAT_PREDICTION, CORRECT_RESISTANCE_PREDICTION,
  CORRECT_TORQUE_PREDICTION,
  JOB, JOB_TURNS, LAB_TURNS, LOW_CURRENT_A, MATCHED_CURRENT_A, REWOUND_TURNS,
  completedRewindingLabProgress, copperLossW, createRewindingLabProgress, jobComplete,
  readStoredRewindingProgress, rewindComplete, rewindingLabReducer, sameAmpsComplete,
  sameHeatComplete, windingJob,
} from './rewindingLab';
import type { BackEmfPrediction, HeatPrediction, ResistancePrediction, TorquePrediction } from './rewindingLab';
import { KT_KV_PRODUCT } from './motorConstantsLab';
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
import { formatResistance, readWindingResistance } from '../../public/windingResistance';
import './learning.css';
import './lesson-three-bemf.css';
import './motor-constants.css';
import './chapter-three-revamp.css';

interface LearningLessonTwelveRewindingProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

/** The three routed exercises, then two more that follow the last one. */
type AfterHeat = 'job' | 'check';
type Panel = LearningLessonStage | AfterHeat;
type CanvasView = 'winding' | '3d' | 'field' | 'compare' | 'heat' | 'job';

const LESSON_ID = 'rewinding';
const DEFAULT_PLAYBACK_RPM = 20;

const PANELS: ReadonlyArray<{ id: Panel; label: string; title: string; summary: string }> = [
  { id: 'design', label: 'Rewind', title: 'Same copper, cut differently', summary: 'Wind the same slot with half the turns of wire with twice the copper area.' },
  { id: 'mesh', label: 'Same amps', title: 'Compare at the same amps', summary: 'Spin both windings, then drive both at 5 A. This is the comparison a datasheet invites.' },
  { id: 'solve', label: 'Same heat', title: 'Is amp for amp a fair fight?', summary: 'Amps do not limit a motor. Heat does. Let the cooler winding carry more current and compare again.' },
  { id: 'job', label: 'Pick turns', title: 'So what is a rewind for?', summary: `A ${JOB.batteryV} V battery and a ${JOB.controllerLimitA} A rms controller have to give ${JOB.torqueNm} N·m at ${JOB.rpm.toLocaleString()} rpm.` },
  { id: 'check', label: 'Check', title: 'Check your understanding', summary: 'All four lab exercises are complete.' },
];

const RESISTANCE_OPTIONS: ReadonlyArray<{ id: ResistancePrediction; label: string }> = [
  { id: 'half', label: 'Half' },
  { id: 'quarter', label: 'A quarter' },
  { id: 'same', label: 'The same' },
];
const BACK_EMF_OPTIONS: ReadonlyArray<{ id: BackEmfPrediction; label: string }> = [
  { id: 'half', label: 'Half' },
  { id: 'same', label: 'The same' },
  { id: 'double', label: 'Double' },
];
const TORQUE_OPTIONS: ReadonlyArray<{ id: TorquePrediction; label: string }> = [
  { id: 'half', label: 'About half the torque' },
  { id: 'same', label: 'About the same torque' },
  { id: 'double', label: 'About double the torque' },
];
const HEAT_OPTIONS: ReadonlyArray<{ id: HeatPrediction; label: string }> = [
  { id: 'more-heat', label: 'The same torque, but more heat' },
  { id: 'same-both', label: 'The same torque and the same heat' },
  { id: 'more-torque', label: 'More torque for the same heat' },
];

const TERMS: readonly LessonTerm[] = [
  { term: 'Turns per coil', definition: 'How many wires of a coil pass through each slot. The lesson’s motor has 36: 36 wires pass through each slot. The rewind has 18.' },
  { term: 'Copper fill', definition: 'How much of the slot is actually copper, here 45%. Fewer turns leave room for thicker wire, so the fill stays the same.' },
  { term: 'Phase resistance', definition: 'The resistance of one of the three windings, in ohms (Ω) or thousandths of an ohm (mΩ). A longer wire has more; a thicker wire has less.' },
  { term: 'Ampere-turns', definition: 'Turns × amps (A·t). It is what the magnets feel from the winding: 5 A in 36 turns and 10 A in 18 turns are the same 180 A·t, and make the same torque.' },
  { term: 'Copper heat', definition: 'The heat made by current flowing through the copper wire, in watts (W): 3 × current × current × phase resistance. It is what limits how hard a motor can be pushed.' },
  { term: 'Kv and Kt', definition: `From Lesson 10. Kv: how fast the motor spins per volt. Kt: how much torque it makes per amp. Kt = ${KT_KV_PRODUCT.toFixed(1)} ÷ Kv, whatever the winding.` },
  { term: 'Back-EMF', definition: 'The voltage a spinning motor makes in its own windings, in volts (V). Every wire in a slot adds its own share as the magnets pass.' },
  { term: 'Top speed', definition: 'Kv × battery volts, in rpm: the speed where the motor’s back-EMF has climbed to meet the battery.' },
  { term: 'Controller current limit', definition: 'The most current the controller can put into each motor wire, here in rms amps. Datasheets may quote it as peak amps (√2 ≈ 1.41 times larger) or as battery amps.' },
];

const KNOWLEDGE_CHECK: KnowledgeCheckQuestion[] = [
  {
    id: 'lower-kv-more-torque',
    prompt: 'Two versions of one motor differ only in winding, and both fill the slot with the same amount of copper: 200 rpm/V and 400 rpm/V. Which can hold more torque without overheating?',
    options: [
      'The 200 rpm/V one, since low Kv means more torque.',
      'Neither: at the same copper heat they make the same torque.',
      'The 400 rpm/V one, since it carries more current.',
    ],
    correctIndex: 1,
    explanation: 'The 200 rpm/V winding makes twice the torque for each amp. The 400 rpm/V winding can carry twice the amps for the same heat. The two cancel. How much torque a motor can hold is set by its size, copper and magnets, not by its Kv.',
  },
  {
    id: 'resistance-turns-squared',
    prompt: 'You rewind a motor with a third of the turns, filling the slot as before. What happens to its phase resistance?',
    options: ['It falls to a ninth.', 'It falls to a third.', 'It stays the same.'],
    correctIndex: 0,
    explanation: 'The wire is a third as long: a third of the resistance. Each turn has three times the copper area: a third again. A third of a third is a ninth.',
  },
  {
    id: 'why-rewind',
    prompt: 'So what is a rewind for?',
    options: [
      'To get more torque from the same motor.',
      'To make the motor more efficient.',
      'To match the motor to the voltage and current its supply can give.',
    ],
    correctIndex: 2,
    explanation: 'Turns trade volts for amps. Fewer turns need fewer volts for a speed and more amps for a torque. More turns are the reverse. The motor’s power, torque and heat stay the same, but more amps heat the controller and the cables more.',
  },
];

const fmtHeat = (watts: number) => `${watts.toFixed(watts < 10 ? 2 : 1)} W`;
const solveKey = (turns: number, amps: number) => `${turns}:${amps}`;

export const LearningLessonTwelveRewinding: React.FC<LearningLessonTwelveRewindingProps> = ({
  onBackToCatalog, onBackHome, stage, onStageChange, onHeaderProgressChange,
}) => {
  const solveClient = useLessonSolveClient();
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const [progress, dispatch] = React.useReducer(rewindingLabReducer, undefined, () => (
    isLessonComplete(LESSON_ID)
      ? completedRewindingLabProgress()
      : readStoredRewindingProgress(readLessonSession(LESSON_ID).labProgress) ?? createRewindingLabProgress()
  ));
  React.useEffect(() => { writeLessonSessionValue(LESSON_ID, 'labProgress', progress); }, [progress]);
  const storedStageRef = React.useRef(readLessonSession(LESSON_ID).stage);

  const [internalStage, setInternalStage] = React.useState<LearningLessonStage>('design');
  const [afterHeat, setAfterHeat] = React.useState<AfterHeat | null>(null);
  const [designs, setDesigns] = React.useState<Record<number, MotorConstantsGeometryData>>({});
  const [solves, setSolves] = React.useState<Record<string, MotorConstantsLessonData>>({});
  const [playbacks, setPlaybacks] = React.useState<Record<string, MotorConstantsPlaybackData | 'failed'>>({});
  /** Solves a button has asked for, in order; one runs at a time. */
  const [queue, setQueue] = React.useState<Array<[number, number]>>([]);
  const [solving, setSolving] = React.useState<string | null>(null);
  const [solveError, setSolveError] = React.useState<string | null>(null);
  const [shownTurns, setShownTurns] = React.useState<number>(BASE_TURNS);
  const [jobTurns, setJobTurns] = React.useState<number | null>(null);
  const [canvasView, setCanvasView] = React.useState<CanvasView>('winding');
  const [playing, setPlaying] = React.useState(true);
  const [playbackRpm, setPlaybackRpm] = React.useState(DEFAULT_PLAYBACK_RPM);
  // The field is easiest to follow as connected lines; the arrows are there to switch on.
  const [showFluxLines, setShowFluxLines] = React.useState(true);
  const [showFieldLines, setShowFieldLines] = React.useState(false);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeDockSlot, setThreeDockSlot] = React.useState<HTMLSpanElement | null>(null);
  const [threeResetSignal, setThreeResetSignal] = React.useState(0);
  const [knowledgePassed, setKnowledgePassed] = React.useState(() => isLessonComplete(LESSON_ID));
  const checkRef = React.useRef<HTMLDivElement | null>(null);
  const mountedRef = React.useRef(true);
  const inFlightRef = React.useRef(false);
  /** Drawn fields already asked for a second time, so a lasting failure is not retried for ever. */
  const redrawnRef = React.useRef(new Set<string>());
  // The pictures of a field can leave the disk once the solver has made newer
  // runs. Forgetting the drawing asks for it again; a second loss is shown as a failure.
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

  const rewindDone = rewindComplete(progress);
  const ampsDone = sameAmpsComplete(progress);
  const heatDone = sameHeatComplete(progress);
  const labDone = jobComplete(progress);

  const requestedStage = stage ?? internalStage;
  const lessonStage: LearningLessonStage = !rewindDone ? 'design'
    : !ampsDone && requestedStage === 'solve' ? 'mesh' : requestedStage;
  const panel: Panel = lessonStage !== 'solve' || afterHeat === null || !heatDone ? lessonStage
    : afterHeat === 'check' && labDone ? 'check' : 'job';
  const panelIndex = PANELS.findIndex((item) => item.id === panel);
  const panelItem = PANELS[panelIndex];
  const checkOpen = panel === 'check';

  // Both windings' designs: the drawing, the derived wire and the phase resistance.
  React.useEffect(() => {
    let cancelled = false;
    LAB_TURNS.forEach((turns) => {
      solveClient.fetchMotorConstantsGeometry('inrunner', turns).then((data) => {
        if (!cancelled && mountedRef.current) setDesigns((current) => ({ ...current, [turns]: data }));
      }).catch(() => { /* The readings below then stay blank; the solves still work. */ });
    });
    return () => { cancelled = true; };
  }, [solveClient]);
  const winding = (turns: number) => readWindingResistance(designs[turns]?.geometry.metadata.winding_resistance);
  const baseWinding = winding(BASE_TURNS);
  const rewoundWinding = winding(REWOUND_TURNS);
  const resistanceShown = progress.resistancePrediction !== null;
  const baseR = baseWinding?.phase_resistance_ohm ?? null;
  const rewoundR = rewoundWinding?.phase_resistance_ohm ?? null;

  // Readings follow the checkpoints, not the solves in hand (Reset lab keeps the solves).
  const solved = (turns: number, amps: number) => solves[solveKey(turns, amps)] ?? null;
  const kvBase = progress.spunBoth ? solved(BASE_TURNS, 0)?.Kv_rpm_per_V ?? null : null;
  const kvRewound = progress.spunBoth ? solved(REWOUND_TURNS, 0)?.Kv_rpm_per_V ?? null : null;
  const torqueBase = progress.drivenBoth ? solved(BASE_TURNS, LOW_CURRENT_A)?.avg_torque_Nm ?? null : null;
  const torqueRewound = progress.drivenBoth ? solved(REWOUND_TURNS, LOW_CURRENT_A)?.avg_torque_Nm ?? null : null;
  const torqueMatched = progress.matched ? solved(REWOUND_TURNS, MATCHED_CURRENT_A)?.avg_torque_Nm ?? null : null;
  const ktBase = torqueBase === null ? null : torqueBase / LOW_CURRENT_A;
  const ktRewound = torqueRewound === null ? null : torqueRewound / LOW_CURRENT_A;
  const heatBase = baseR === null ? null : copperLossW(LOW_CURRENT_A, baseR);
  const heatRewound = rewoundR === null ? null : copperLossW(LOW_CURRENT_A, rewoundR);
  const heatMatched = rewoundR === null ? null : copperLossW(MATCHED_CURRENT_A, rewoundR);

  // The solves the checkpoints already earned are measured again when the lesson reopens.
  const needed: Array<[number, number]> = [
    ...(progress.spunBoth ? [[BASE_TURNS, 0], [REWOUND_TURNS, 0]] as Array<[number, number]> : []),
    ...(progress.drivenBoth ? [[BASE_TURNS, LOW_CURRENT_A], [REWOUND_TURNS, LOW_CURRENT_A]] as Array<[number, number]> : []),
    ...(progress.matched ? [[REWOUND_TURNS, MATCHED_CURRENT_A]] as Array<[number, number]> : []),
  ];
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

  // A button's checkpoint is earned when every solve it asked for is in.
  const queued = (pairs: Array<[number, number]>) => pairs.every(([turns, amps]) => (
    queue.some(([queuedTurns, queuedAmps]) => queuedTurns === turns && queuedAmps === amps)
  ));
  const inHand = (pairs: Array<[number, number]>) => pairs.every(([turns, amps]) => Boolean(solves[solveKey(turns, amps)]));
  const SPIN: Array<[number, number]> = [[BASE_TURNS, 0], [REWOUND_TURNS, 0]];
  const DRIVE: Array<[number, number]> = [[BASE_TURNS, LOW_CURRENT_A], [REWOUND_TURNS, LOW_CURRENT_A]];
  const MATCH: Array<[number, number]> = [[REWOUND_TURNS, MATCHED_CURRENT_A]];
  const spinAsked = queued(SPIN);
  const driveAsked = queued(DRIVE);
  const matchAsked = queued(MATCH);
  const spinIn = spinAsked && inHand(SPIN);
  const driveIn = driveAsked && inHand(DRIVE);
  const matchIn = matchAsked && inHand(MATCH);
  React.useEffect(() => {
    if (spinIn) dispatch({ type: 'spun-both' });
    if (driveIn) dispatch({ type: 'driven-both' });
    if (matchIn) dispatch({ type: 'matched' });
  }, [driveIn, matchIn, spinIn]);
  const ask = (pairs: Array<[number, number]>) => {
    setSolveError(null);
    setQueue((current) => [...current, ...pairs]);
  };
  const waiting = (spinAsked && !progress.spunBoth) || (driveAsked && !progress.drivenBoth) || (matchAsked && !progress.matched);

  // The solve whose field is on show: the shown winding at its highest current so far.
  const fieldAmps = shownTurns === REWOUND_TURNS
    ? (progress.matched ? MATCHED_CURRENT_A : progress.drivenBoth ? LOW_CURRENT_A : 0)
    : (progress.drivenBoth ? LOW_CURRENT_A : 0);
  const fieldSolve = progress.spunBoth ? solved(shownTurns, fieldAmps) : null;
  const fieldKey = fieldSolve ? solveKey(shownTurns, fieldAmps) : null;
  const playbackEntry = fieldKey ? playbacks[fieldKey] : undefined;
  const playback = playbackEntry && playbackEntry !== 'failed' ? playbackEntry : null;
  const fieldShown = canvasView === 'field' && panel !== 'check' && panel !== 'job';
  React.useEffect(() => {
    if (!fieldShown || !fieldSolve || !fieldKey || playbackEntry !== undefined) return undefined;
    let cancelled = false;
    solveClient.fetchMotorConstantsPlayback(fieldAmps, 'inrunner', shownTurns).then((data) => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [fieldKey]: data }));
    }).catch(() => {
      if (!cancelled && mountedRef.current) setPlaybacks((current) => ({ ...current, [fieldKey]: 'failed' }));
    });
    return () => { cancelled = true; };
  }, [fieldAmps, fieldKey, fieldShown, fieldSolve, playbackEntry, shownTurns, solveClient]);

  const openPanel = React.useCallback((nextPanel: Panel) => {
    const after = nextPanel === 'job' || nextPanel === 'check' ? nextPanel : null;
    const nextStage: LearningLessonStage = after ? 'solve' : nextPanel as LearningLessonStage;
    setInternalStage(nextStage);
    onStageChange?.(nextStage);
    setAfterHeat(after);
    setCanvasView(nextPanel === 'design' ? 'winding' : nextPanel === 'mesh' ? 'compare'
      : nextPanel === 'job' ? 'job' : 'heat');
  }, [onStageChange]);

  useLessonResume(LESSON_ID, lessonStage, () => {
    const storedStage = storedStageRef.current;
    if (storedStage === 'mesh' || storedStage === 'solve') openPanel(storedStage);
  });
  React.useEffect(() => {
    if (checkOpen) checkRef.current?.focus({ preventScroll: true });
  }, [checkOpen]);
  React.useEffect(() => {
    if (labDone && knowledgePassed) setLessonComplete(LESSON_ID, true);
  }, [labDone, knowledgePassed, setLessonComplete]);

  const selectWinding = (turns: number) => {
    setShownTurns(turns);
    if (turns === REWOUND_TURNS) dispatch({ type: 'rewound' });
  };
  const selectJobTurns = (turns: number) => {
    setJobTurns(turns);
    dispatch({ type: 'try-turns', turns });
  };
  const resetLab = () => {
    dispatch({ type: 'reset' });
    setKnowledgePassed(false);
    setQueue([]);
    setSolveError(null);
    setShownTurns(BASE_TURNS);
    setJobTurns(null);
    setPlaying(true);
    openPanel('design');
  };

  const panelComplete: Record<Panel, boolean> = {
    design: rewindDone, mesh: ampsDone, solve: heatDone, job: labDone, check: labDone && knowledgePassed,
  };
  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const complete = [rewindDone, ampsDone, heatDone, labDone, labDone && knowledgePassed];
    const available = [true, rewindDone, ampsDone, heatDone, labDone];
    return PANELS.map((item, index) => ({
      id: item.id, label: item.label, complete: complete[index], available: available[index],
    }));
  }, [rewindDone, ampsDone, heatDone, labDone, knowledgePassed]);
  const headerProgress = React.useMemo<LearningLessonHeaderProgress>(() => ({
    eyebrow: 'Chapter 3 · Lesson 11',
    lessonNumber: 11, lessonCount: 22, title: 'Turns Trade Volts for Amps',
    currentStepId: panel,
    steps: progressSteps,
    onStepSelect: (stepId) => {
      if (progressSteps.find((item) => item.id === stepId)?.available) openPanel(stepId as Panel);
    },
  }), [openPanel, panel, progressSteps]);
  React.useEffect(() => { onHeaderProgressChange?.(headerProgress); }, [headerProgress, onHeaderProgressChange]);

  const jobs = kvBase !== null && ktBase !== null && baseR !== null
    ? JOB_TURNS.map((turns) => windingJob({
      turns, baseKv: kvBase, baseKt: ktBase, baseResistanceOhm: baseR,
      torqueNm: JOB.torqueNm, rpm: JOB.rpm, batteryV: JOB.batteryV, controllerLimitA: JOB.controllerLimitA,
    })) : [];
  const fewestJob = jobs.length > 0 ? jobs.reduce((low, item) => (item.turns < low.turns ? item : low)) : null;
  const fitJob = jobs.find((item) => item.fits) ?? null;
  const timesText = (ratio: number) => {
    const rounded = Math.round(ratio * 10) / 10;
    return rounded === 2 ? 'twice' : rounded === 4 ? 'four times' : `${rounded} times`;
  };

  // After a failed solve nothing is running: the buttons can ask again.
  const busy = solveError === null && (solving !== null || waiting);
  const solvingNote = 'Solving the field at 96 rotor positions…';
  const verdict = (correct: boolean) => (correct ? 'You predicted it.' : 'Not what you predicted.');
  const feedback: string = solveError ? `The solve did not finish: ${solveError}`
    : busy ? solvingNote
      : panel === 'design'
        ? !progress.rewound ? 'Rewind the motor and look at the new winding.'
          : progress.resistancePrediction === null ? 'Before you read it, predict the new winding’s resistance.'
            : `Half as long and twice the copper area: a quarter of the resistance. ${verdict(progress.resistancePrediction === CORRECT_RESISTANCE_PREDICTION)}`
        : panel === 'mesh'
          ? progress.backEmfPrediction === null ? 'Before you spin them, predict the rewound winding’s back-EMF.'
            : !progress.spunBoth ? 'Spin both windings and read their Kv.'
              : progress.torquePrediction === null ? `Half the volts at each speed: twice the Kv. ${verdict(progress.backEmfPrediction === CORRECT_BACK_EMF_PREDICTION)} Now predict the torque at the same ${LOW_CURRENT_A} A.`
              : !progress.drivenBoth ? `Now drive both windings at ${LOW_CURRENT_A} A.`
                : `Half the turns: twice the Kv, half the torque per amp. ${verdict(progress.torquePrediction === CORRECT_TORQUE_PREDICTION)}`
          : panel === 'solve'
            ? progress.heatPrediction === null ? `Predict what happens when the ${REWOUND_TURNS}-turn winding is driven at ${MATCHED_CURRENT_A} A.`
              : !progress.matched ? `Now drive the ${REWOUND_TURNS}-turn winding at ${MATCHED_CURRENT_A} A.`
                : `The same torque for the same heat. ${verdict(progress.heatPrediction === CORRECT_HEAT_PREDICTION)}`
            : !labDone ? `Try each winding against the supply (${progress.turnsTried.length}/${JOB_TURNS.length}).`
              : 'Too many turns run out of volts. Too few run out of amps. The turns fit the motor to its supply.';

  // A finished step whose prediction missed reads red, not green.
  const predictionWrong = panel === 'design' ? progress.resistancePrediction !== CORRECT_RESISTANCE_PREDICTION
    : panel === 'mesh' ? progress.torquePrediction !== CORRECT_TORQUE_PREDICTION
      || (progress.backEmfPrediction !== null && progress.backEmfPrediction !== CORRECT_BACK_EMF_PREDICTION)
      : panel === 'solve' ? progress.heatPrediction !== CORRECT_HEAT_PREDICTION : false;

  const goalCard = (
    <LessonGoal step={panelIndex + 1} total={PANELS.length} title={panelItem.title} detail={panelItem.summary} />
  );
  const actionButton = (label: string, asked: boolean, pairs: Array<[number, number]>) => (
    <button type="button" className="learning-primary-button" disabled={busy}
      onClick={() => (asked ? setSolveError(null) : ask(pairs))}>
      {solveError ? `Retry: ${label}` : asked ? 'Solving…' : label}
    </button>
  );

  const optionLabel = <Id extends string>(options: readonly { id: Id; label: string }[], id: Id | null) =>
    options.find((option) => option.id === id)?.label ?? undefined;

  const productText = (kt: number | null, kv: number | null) => (kt === null || kv === null ? '…' : (kt * kv).toFixed(1));
  const heatText = (watts: number | null) => (watts === null ? '…' : fmtHeat(watts));
  const ohmsText = (ohms: number | null) => (ohms === null ? '…' : formatResistance(ohms));

  const designSections: readonly LessonAccordionItem[] = [
    {
      id: 'rewind',
      label: `Rewind ${BASE_TURNS}t → ${REWOUND_TURNS}t`,
      status: progress.rewound ? 'done' : 'active',
      summary: progress.rewound ? `${REWOUND_TURNS}t · 2× copper area/wire` : undefined,
      content: !progress.rewound ? (
        <>
          <p className="lesson-lab-note">Each coil currently has <strong>{BASE_TURNS} turns</strong> filling 45% of the slot. Unwind it and rewind with <strong>{REWOUND_TURNS} turns</strong> of thicker wire: same copper volume, cut into half as many turns.</p>
          <button type="button" className="learning-primary-button" onClick={() => selectWinding(REWOUND_TURNS)}>
            Rewind to {REWOUND_TURNS} turns
          </button>
        </>
      ) : (
        <Ch3Verdict tone="info" title={`${REWOUND_TURNS} turns · 2× copper area per wire`} tag="45% slot fill">
          <ul className="ch3-verdict-list">
            <li>Half the turns → <strong>½ wire length</strong> (½ resistance).</li>
            <li>Same 45% fill → <strong>2× wire area</strong> (½ resistance again).</li>
          </ul>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict',
      label: `Predict ${REWOUND_TURNS}-turn resistance`,
      status: progress.resistancePrediction !== null ? 'done' : progress.rewound ? 'active' : 'locked',
      summary: optionLabel(RESISTANCE_OPTIONS, progress.resistancePrediction),
      content: (
        <>
          <LessonQuestion>Compared with the {BASE_TURNS}-turn winding, the {REWOUND_TURNS}-turn resistance is…</LessonQuestion>
          <LessonChoices
            label="Resistance prediction"
            options={RESISTANCE_OPTIONS}
            value={progress.resistancePrediction}
            correctId={rewindDone ? CORRECT_RESISTANCE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-resistance', prediction })}
          />
        </>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: rewindDone ? 'done' : 'locked',
      summary: rewindDone ? `¼ R (${ohmsText(baseR)} → ${ohmsText(rewoundR)})` : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.resistancePrediction === CORRECT_RESISTANCE_PREDICTION ? 'good' : 'bad'}
            title={`Resistance drops to ¼ (${ohmsText(baseR)} → ${ohmsText(rewoundR)})`}
            tag={progress.resistancePrediction === CORRECT_RESISTANCE_PREDICTION ? 'Predicted' : 'Check result'}
          >
            <ul className="ch3-verdict-list">
              <li>½ length × ½ (from 2× area) = <strong>¼ phase resistance</strong>.</li>
              <li>Inspect the magnified slot cross-section in the right rail or toggle <strong>36t / 18t</strong> in the dock.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Turns-squared resistance law"
            equation="R_phase ∝ N²  (at fixed slot fill)"
            note="Halving turns quarters resistance, which decides the heat check in Step 3."
            tone="amber"
          />
        </>
      ),
    },
  ];

  const meshSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict-bemf',
      label: 'Predict back-EMF at ½ turns',
      status: progress.backEmfPrediction !== null ? 'done' : 'active',
      summary: optionLabel(BACK_EMF_OPTIONS, progress.backEmfPrediction),
      content: (
        <>
          <p className="lesson-lab-note">Every wire in a slot adds back-EMF as magnets sweep past.</p>
          <LessonQuestion>Half the turns at the same speed → back-EMF is…</LessonQuestion>
          <LessonChoices
            label="Back-EMF prediction"
            options={BACK_EMF_OPTIONS}
            value={progress.backEmfPrediction}
            correctId={progress.spunBoth ? CORRECT_BACK_EMF_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-back-emf', prediction })}
          />
        </>
      ),
    },
    {
      id: 'spin',
      label: 'Spin both windings (0 A)',
      status: progress.spunBoth ? 'done' : progress.backEmfPrediction !== null ? 'active' : 'locked',
      summary: progress.spunBoth
        ? `Kv ${kvBase === null ? '…' : fmtKv(kvBase)} → ${kvRewound === null ? '…' : fmtKv(kvRewound)}`
        : undefined,
      content: !progress.spunBoth ? (
        <>
          <p className="lesson-lab-note">Spin both windings open-circuit to measure their FEA back-EMF and Kv.</p>
          {actionButton('Spin both windings', spinAsked, SPIN)}
        </>
      ) : (
        <Ch3Verdict tone="info" title={`Kv doubled: ${kvBase === null ? '…' : fmtKv(kvBase)} → ${kvRewound === null ? '…' : fmtKv(kvRewound)}`} tag="½ turns → ½ V">
          <p className="ch3-verdict-body">Every turn carrying current pushes sideways on the rotor magnets.</p>
        </Ch3Verdict>
      ),
    },
    {
      id: 'predict-torque',
      label: `Predict torque at ${LOW_CURRENT_A} A`,
      status: progress.torquePrediction !== null ? 'done' : progress.spunBoth ? 'active' : 'locked',
      summary: optionLabel(TORQUE_OPTIONS, progress.torquePrediction),
      content: (
        <>
          <LessonQuestion>Drive {LOW_CURRENT_A} A through each. Against the {BASE_TURNS}-turn winding, the {REWOUND_TURNS}-turn winding will make…</LessonQuestion>
          <LessonChoices
            label="Torque prediction"
            options={TORQUE_OPTIONS}
            value={progress.torquePrediction}
            correctId={progress.drivenBoth ? CORRECT_TORQUE_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-torque', prediction })}
          />
        </>
      ),
    },
    {
      id: 'drive',
      label: `Drive both at ${LOW_CURRENT_A} A`,
      status: progress.drivenBoth ? 'done' : progress.torquePrediction !== null ? 'active' : 'locked',
      summary: progress.drivenBoth
        ? `${fmtTorque(torqueBase ?? 0)} vs ${fmtTorque(torqueRewound ?? 0)}`
        : undefined,
      content: !progress.drivenBoth ? (
        <>
          <p className="lesson-lab-note">Drive both windings at <strong>{LOW_CURRENT_A} A</strong> and compare their FEA torque.</p>
          {actionButton(`Drive both at ${LOW_CURRENT_A} A`, driveAsked, DRIVE)}
        </>
      ) : (
        <p className="lesson-lab-note">
          At {LOW_CURRENT_A} A: {BASE_TURNS}t makes <strong>{fmtTorque(torqueBase ?? 0)}</strong> vs {REWOUND_TURNS}t at <strong>{fmtTorque(torqueRewound ?? 0)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: ampsDone ? 'done' : 'locked',
      summary: ampsDone ? '2× Kv · ½ Kt · ¼ heat' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.torquePrediction === CORRECT_TORQUE_PREDICTION ? 'good' : 'bad'}
            title={`Half the turns → 2× Kv, ½ Kt (${fmtTorque(torqueBase ?? 0)} vs ${fmtTorque(torqueRewound ?? 0)})`}
            tag={progress.torquePrediction === CORRECT_TORQUE_PREDICTION ? 'Predicted' : 'Check result'}
          >
            <ul className="ch3-verdict-list">
              <li><strong>Kt × Kv stays {productText(ktRewound, kvRewound)}</strong>, matching Lesson 10.</li>
              <li>Amp for amp, low Kv makes more torque, <strong>but 18t is making ¼ the heat!</strong> Test a fair fight next.</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Winding scaling"
            equation="Kv ∝ 1/N  ·  Kt ∝ N"
            note="Comparing windings at equal amps hides the 4× difference in resistance."
            tone="cyan"
          />
        </>
      ),
    },
  ];

  const solveSections: readonly LessonAccordionItem[] = [
    {
      id: 'predict',
      label: `Predict heat at ${MATCHED_CURRENT_A} A`,
      status: progress.heatPrediction !== null ? 'done' : 'active',
      summary: optionLabel(HEAT_OPTIONS, progress.heatPrediction),
      content: (
        <>
          <p className="lesson-lab-note">At {LOW_CURRENT_A} A: <strong>{heatText(heatBase)}</strong> ({BASE_TURNS}t) vs. <strong>{heatText(heatRewound)}</strong> ({REWOUND_TURNS}t, ¼ R).</p>
          <LessonQuestion>Give {REWOUND_TURNS}t {MATCHED_CURRENT_A} A instead. Against {BASE_TURNS}t at {LOW_CURRENT_A} A, heat is…</LessonQuestion>
          <LessonChoices
            label="Heat prediction"
            options={HEAT_OPTIONS}
            value={progress.heatPrediction}
            correctId={progress.matched ? CORRECT_HEAT_PREDICTION : undefined}
            onChange={(prediction) => dispatch({ type: 'predict-heat', prediction })}
          />
        </>
      ),
    },
    {
      id: 'match',
      label: `Drive ${REWOUND_TURNS}t at ${MATCHED_CURRENT_A} A`,
      status: progress.matched ? 'done' : progress.heatPrediction !== null ? 'active' : 'locked',
      summary: progress.matched
        ? `${fmtTorque(torqueMatched ?? 0)} · ${heatText(heatMatched)}`
        : undefined,
      content: !progress.matched ? (
        <>
          <p className="lesson-lab-note">Drive the {REWOUND_TURNS}-turn winding at <strong>{MATCHED_CURRENT_A} A</strong> and compare both torque and copper heat.</p>
          {actionButton(`Drive ${REWOUND_TURNS} turns at ${MATCHED_CURRENT_A} A`, matchAsked, MATCH)}
        </>
      ) : (
        <p className="lesson-lab-note">
          Solved {REWOUND_TURNS}t at {MATCHED_CURRENT_A} A: <strong>{fmtTorque(torqueMatched ?? 0)}</strong> at <strong>{heatText(heatMatched)}</strong>.
        </p>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: progress.matched ? 'done' : 'locked',
      summary: progress.matched ? 'Same torque & same heat' : undefined,
      content: (
        <>
          <Ch3Verdict
            tone={progress.heatPrediction === CORRECT_HEAT_PREDICTION ? 'good' : 'bad'}
            title={`Exact same torque (${fmtTorque(torqueMatched ?? 0)}) & heat (${heatText(heatMatched)})`}
            tag={progress.heatPrediction === CORRECT_HEAT_PREDICTION ? 'Predicted' : '4 × ¼ = 1'}
          >
            <ul className="ch3-verdict-list">
              <li><strong>Ampere-turns:</strong> {REWOUND_TURNS} × {MATCHED_CURRENT_A} A = {BASE_TURNS} × {LOW_CURRENT_A} A = <strong>{LOW_CURRENT_A * BASE_TURNS} A·t</strong>.</li>
              <li><strong>Copper heat:</strong> (2I)² × (¼R) = <strong>1× I²R</strong>.</li>
              <li>Open <strong>Field</strong> and toggle 36t / 18t: the magnets see the exact same magnetic field!</li>
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Fair-fight takeaway"
            equation="Rewinding trades Volts ⇄ Amps (not Torque)"
            note={`The ${REWOUND_TURNS}-turn motor wants 2× amps and ½ volts for identical shaft power and heat.`}
            tone="emerald"
          />
        </>
      ),
    },
  ];

  const jobSections: readonly LessonAccordionItem[] = [
    {
      id: 'controls',
      label: 'Test winding turns',
      status: labDone ? 'done' : 'active',
      summary: jobTurns !== null ? `Testing ${jobTurns}t` : `${JOB.batteryV} V · ${JOB.controllerLimitA} A limit`,
      content: (
        <div className="back-emf-controls">
          <p className="lesson-lab-note">Supply: <strong>{JOB.batteryV} V battery</strong> & <strong>{JOB.controllerLimitA} A rms controller</strong>. Job: <strong>{JOB.torqueNm} N·m at {JOB.rpm.toLocaleString()} rpm</strong>. Pick the turns that clear both speed and current ceilings.</p>
          <div className="back-emf-field">
            <span>Test winding (turns per coil)</span>
            <LessonSegmented
              stretch
              label="Turns per coil"
              value={jobTurns === null ? null : String(jobTurns)}
              onChange={(value) => selectJobTurns(Number(value))}
              options={JOB_TURNS.map((turns) => ({ id: String(turns), label: `${turns}t` }))}
            />
          </div>
        </div>
      ),
    },
    {
      id: 'result',
      label: 'What you found',
      status: labDone && jobs.length > 0 ? 'done' : 'locked',
      summary: labDone ? 'Only 18t fits both limits' : 'Test windings to unlock',
      content: jobs.length > 0 ? (
        <>
          <Ch3Verdict
            tone="good"
            title="Only 18 turns fits both voltage and controller limits"
            tag="Supply match"
          >
            <ul className="ch3-verdict-list">
              {jobs.map((item) => (
                <li key={item.turns}>
                  <strong>{item.turns}t:</strong>{' '}
                  {item.fits
                    ? `${fmtRpm(item.ceilingRpm)} & ${fmtAmps(item.currentA)}: fits both.`
                    : !item.speedOk
                      ? `tops out at ${fmtRpm(item.ceilingRpm)} (out of volts).`
                      : `needs ${fmtAmps(item.currentA)} (over ${JOB.controllerLimitA} A limit).`}
                </li>
              ))}
              {fewestJob && fitJob ? (
                <li>All three make <strong>{fmtHeat(jobs[0].heatW)}</strong> motor heat, but {fewestJob.turns}t puts <strong>{timesText((fewestJob.currentA / fitJob.currentA) ** 2)}</strong> the I² heat into cables & controller!</li>
              ) : null}
            </ul>
          </Ch3Verdict>
          <Ch3FormulaCard
            kicker="Why engineers rewind"
            equation="More turns → high V / low A · Fewer turns → low V / high A"
            note="Match turns to battery voltage and ESC current rating, not for “extra torque”."
            tone="emerald"
          />
        </>
      ) : null,
    },
  ];

  const exerciseControls = panel === 'design' ? (
    <LessonAccordion
      label="Rewind resistance steps"
      resetKey={panel}
      recommendedId={!progress.rewound ? 'rewind' : progress.resistancePrediction === null ? 'predict' : 'result'}
      items={designSections}
    />
  ) : panel === 'mesh' ? (
    <LessonAccordion
      label="Same current steps"
      resetKey={panel}
      recommendedId={
        progress.backEmfPrediction === null ? 'predict-bemf'
          : !progress.spunBoth ? 'spin'
            : progress.torquePrediction === null ? 'predict-torque'
              : !progress.drivenBoth ? 'drive'
                : 'result'
      }
      items={meshSections}
    />
  ) : panel === 'solve' ? (
    <LessonAccordion
      label="Same heat steps"
      resetKey={panel}
      recommendedId={progress.heatPrediction === null ? 'predict' : !progress.matched ? 'match' : 'result'}
      items={solveSections}
    />
  ) : (
    <LessonAccordion
      label="Pick the turns steps"
      resetKey={panel}
      recommendedId={labDone && jobs.length > 0 ? 'result' : 'controls'}
      items={jobSections}
    />
  );

  const nextPanel = PANELS[panelIndex + 1]?.id ?? null;
  const primaryLabel = panel === 'job' ? 'Next: Check →' : `Next: ${PANELS[panelIndex + 1]?.label ?? ''} →`;

  const views: ReadonlyArray<{ id: CanvasView; label: string; disabled?: boolean }> = panel === 'job'
    ? [{ id: 'job', label: 'Supply and job' }, { id: '3d', label: '3D motor', disabled: !designs[BASE_TURNS] }]
    : [
      { id: 'winding', label: 'Winding' },
      { id: '3d', label: '3D motor', disabled: !designs[shownTurns] },
      { id: 'field', label: 'Field', disabled: !progress.spunBoth },
      { id: 'compare', label: 'Side by side', disabled: !rewindDone },
      { id: 'heat', label: 'Torque and heat', disabled: !ampsDone },
    ];
  const shownView: CanvasView = views.some((view) => view.id === canvasView && !view.disabled) ? canvasView : views[0].id;
  const design = designs[shownTurns] ?? null;
  const shownRecord = winding(shownTurns);
  const shownR = shownRecord?.phase_resistance_ohm ?? null;
  const cell = (value: string | null) => value ?? PENDING;

  const stageHud = (
    <div className="ch3-stage-hud" aria-hidden="true">
      <span className="ch3-hud-chip tone-amber"><span>Winding</span> {shownTurns}t · 45% fill</span>
      {shownRecord ? (
        <span className="ch3-hud-chip"><span>Wire</span> Ø {shownRecord.strand_diameter_mm.toFixed(2)} mm</span>
      ) : null}
      {resistanceShown && shownR !== null ? (
        <span className="ch3-hud-chip tone-cyan"><span>R</span> {formatResistance(shownR)}</span>
      ) : null}
      {fieldAmps > 0 ? (
        <span className="ch3-hud-chip tone-emerald"><span>MMF</span> {shownTurns * fieldAmps} A·t</span>
      ) : null}
    </div>
  );

  const canvasBody = shownView === 'winding' ? (
    <LessonLabViewport
      label={`2p/6s motor · ${shownTurns} turns per coil${shownRecord ? ` · ${shownRecord.strand_diameter_mm.toFixed(2)} mm wire` : ''}`}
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
    <LessonLabViewport label={`2p/6s motor · ${shownTurns} turns · 3D cutaway`} className="mc-field-viewport">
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
            previewRpm={Math.max(1, Math.round(playbackRpm))}
            controlsInDock
            dockSlot={threeDockSlot}
          />
        ) : <p className="mc-empty">Loading 3D motor…</p>}
      </div>
    </LessonLabViewport>
  ) : shownView === 'field' ? (
    <LessonLabViewport
      label={`${shownTurns} turns · ${fieldAmps > 0 ? `${fieldAmps} A · ${shownTurns * fieldAmps} ampere-turns` : 'no current'} · solved field`}
      className="mc-field-viewport"
    >
      {stageHud}
      <div className="mc-field-stack">
        <div className="mc-field-view">
          {fieldSolve && playback ? (
            <LessonFieldPlayback
              playback={playback}
              showFluxDensity={showFluxDensity}
              showFieldLines={showFieldLines}
              showFluxLines={showFluxLines}
              showMesh={false}
              playing={playing}
              cyclesPerSecond={playbackRpm / 60}
              onFrame={() => undefined}
              onLost={() => { if (fieldKey) playbackLost(fieldKey); }}
              label={`Solved field of the ${shownTurns}-turn winding`}
            />
          ) : (
            <p
              className={`mc-empty mc-field-wait${playbackEntry !== 'failed' ? ' is-working' : ''}`}
              role="status"
              aria-live="polite"
            >
              {playbackEntry === 'failed' ? 'The solved field could not be drawn.' : fieldSolve ? 'Drawing the solved field…' : solvingNote}
              {fieldKey && playbackEntry === 'failed' ? (
                <>
                  <br />
                  {/* Forgetting the failure asks for the drawing again. */}
                  <button type="button" className="learning-ghost-button"
                    onClick={() => { redrawnRef.current.delete(fieldKey ?? ''); setPlaybacks(({ [fieldKey]: _failed, ...rest }) => rest); }}>
                    Draw it again
                  </button>
                </>
              ) : null}
            </p>
          )}
        </div>
      </div>
    </LessonLabViewport>
  ) : shownView === 'compare' ? (
    <LessonLabViewport label="Two windings · same 45% copper fill" className="is-centered">
      <div className="ch3-visual-board">
        <div className="ch3-board-head">
          <div>
            <h3 className="ch3-board-title">36 thin turns vs. 18 fat turns in the exact same slot</h3>
            <p className="ch3-board-sub">Same stator, same magnets, same 45% copper fill, cut into half as many turns.</p>
          </div>
          {resistanceShown ? <span className="ch3-badge is-amber">R drops to ¼×</span> : null}
        </div>
        {baseWinding && rewoundWinding && baseR !== null && rewoundR !== null ? (
          <SlotWireZoomSvg
            activeTurns={shownTurns}
            wire36Mm={baseWinding.strand_diameter_mm}
            wire18Mm={rewoundWinding.strand_diameter_mm}
            r36Ohm={baseR}
            r18Ohm={rewoundR}
          />
        ) : null}
        <div className="ch3-compare-grid">
          <div className={`ch3-compare-card${shownTurns === BASE_TURNS ? ' is-active' : ''}`}>
            <div className="ch3-compare-head">
              <h4 className="ch3-compare-name">{BASE_TURNS} turns · original</h4>
              <span className="ch3-badge is-amber">Higher V · Lower A</span>
            </div>
            <dl className="ch3-metric-rows">
              <div><dt>Wire diameter</dt><dd>{cell(baseWinding ? `${baseWinding.strand_diameter_mm.toFixed(2)} mm` : null)}</dd></div>
              <div><dt>Phase resistance</dt><dd>{cell(resistanceShown && baseR !== null ? formatResistance(baseR) : null)}</dd></div>
              <div><dt>Speed constant (Kv)</dt><dd className="is-cyan">{cell(kvBase === null ? null : fmtKv(kvBase))}</dd></div>
              <div><dt>Torque @ {LOW_CURRENT_A} A</dt><dd className="is-amber">{cell(torqueBase === null ? null : fmtTorque(torqueBase))}</dd></div>
              <div><dt>Torque constant (Kt)</dt><dd>{cell(ktBase === null ? null : fmtKt(ktBase))}</dd></div>
            </dl>
          </div>
          <div className={`ch3-compare-card${shownTurns === REWOUND_TURNS ? ' is-active' : ''}`}>
            <div className="ch3-compare-head">
              <h4 className="ch3-compare-name">{REWOUND_TURNS} turns · rewound</h4>
              <span className="ch3-badge is-cyan">Lower V · Higher A</span>
            </div>
            <dl className="ch3-metric-rows">
              <div><dt>Wire diameter</dt><dd>{cell(rewoundWinding ? `${rewoundWinding.strand_diameter_mm.toFixed(2)} mm` : null)}</dd></div>
              <div><dt>Phase resistance</dt><dd className="is-ok">{cell(resistanceShown && rewoundR !== null ? formatResistance(rewoundR) : null)}</dd></div>
              <div><dt>Speed constant (Kv)</dt><dd className="is-cyan">{cell(kvRewound === null ? null : fmtKv(kvRewound))}</dd></div>
              <div><dt>Torque @ {LOW_CURRENT_A} A</dt><dd className="is-amber">{cell(torqueRewound === null ? null : fmtTorque(torqueRewound))}</dd></div>
              <div><dt>Torque constant (Kt)</dt><dd>{cell(ktRewound === null ? null : fmtKt(ktRewound))}</dd></div>
            </dl>
          </div>
        </div>
        <div className="ch3-invariant-strip">
          <strong>Kt × Kv = {productText(ktBase, kvBase)} (36t) vs {productText(ktRewound, kvRewound)} (18t)</strong>
            <span>{progress.drivenBoth ? 'Halving turns doubles Kv and halves Kt, matching Lesson 10.' : 'Spin and drive both windings to reveal Kv and Kt.'}</span>
        </div>
      </div>
    </LessonLabViewport>
  ) : shownView === 'heat' ? (
    <LessonLabViewport label="Torque and copper heat · fair-fight check" className="is-centered">
      {progress.matched && torqueBase !== null && torqueRewound !== null && torqueMatched !== null
        && heatBase !== null && heatRewound !== null && heatMatched !== null && baseR !== null && rewoundR !== null ? (
        <FairFightBoard
          refTurns={BASE_TURNS}
          rewTurns={REWOUND_TURNS}
          refI={LOW_CURRENT_A}
          rewSameI={LOW_CURRENT_A}
          rewFairI={MATCHED_CURRENT_A}
          refTorque={torqueBase}
          rewSameTorque={torqueRewound}
          rewFairTorque={torqueMatched}
          refHeat={heatBase}
          rewSameHeat={heatRewound}
          rewFairHeat={heatMatched}
          refR={baseR}
          rewR={rewoundR}
        />
      ) : (
        <div className="ch3-visual-board">
          <div className="ch3-board-head">
            <div>
              <h3 className="ch3-board-title">Is amp-for-amp a fair thermal comparison?</h3>
              <p className="ch3-board-sub">At {LOW_CURRENT_A} A, the 18-turn winding makes half the torque and only a quarter of the heat.</p>
            </div>
            <span className="ch3-badge is-amber">Drive 18t @ {MATCHED_CURRENT_A} A next</span>
          </div>
          <div className="ch3-compare-grid">
            <div className="ch3-compare-card">
              <div className="ch3-compare-head">
                <h4 className="ch3-compare-name">{BASE_TURNS}t @ {LOW_CURRENT_A} A</h4>
                <span className="ch3-badge is-amber">180 A·t</span>
              </div>
              <dl className="ch3-metric-rows">
                <div><dt>Shaft torque</dt><dd className="is-amber">{torqueBase === null ? PENDING : fmtTorque(torqueBase)}</dd></div>
                <div><dt>Copper heat (3·I²·R)</dt><dd className="is-bad">{heatBase === null ? PENDING : fmtHeat(heatBase)}</dd></div>
              </dl>
            </div>
            <div className="ch3-compare-card">
              <div className="ch3-compare-head">
                <h4 className="ch3-compare-name">{REWOUND_TURNS}t @ {LOW_CURRENT_A} A</h4>
                <span className="ch3-badge is-cyan">90 A·t · ¼ heat</span>
              </div>
              <dl className="ch3-metric-rows">
                <div><dt>Shaft torque</dt><dd className="is-amber">{torqueRewound === null ? PENDING : fmtTorque(torqueRewound)}</dd></div>
                <div><dt>Copper heat (3·I²·R)</dt><dd className="is-ok">{heatRewound === null ? PENDING : fmtHeat(heatRewound)}</dd></div>
              </dl>
            </div>
          </div>
        </div>
      )}
    </LessonLabViewport>
  ) : (
    <LessonLabViewport label={`Supply window · ${JOB.batteryV} V battery, ${JOB.controllerLimitA} A controller`} className="is-centered">
      {jobs.length > 0 ? (
        <SupplyWindowBoard
          rows={jobs.map((item) => ({
            turns: item.turns,
            ceilingRpm: item.ceilingRpm,
            amps: item.currentA,
            motorHeatW: item.heatW,
            driveLossFactor: fitJob ? (item.currentA / fitJob.currentA) ** 2 : 1,
            fastEnough: item.speedOk,
            withinDrive: item.currentOk,
            fits: item.fits,
          }))}
          selectedTurns={jobTurns}
          triedTurns={progress.turnsTried}
          supplyV={JOB.batteryV}
          targetRpm={JOB.rpm}
          driveMaxA={JOB.controllerLimitA}
          onSelectTurns={selectJobTurns}
        />
      ) : <p className="mc-empty">Complete the earlier steps first to evaluate the windings against the supply.</p>}
    </LessonLabViewport>
  );

  const activeKv = shownTurns === REWOUND_TURNS ? kvRewound : kvBase;
  const activeHeat = shownTurns === REWOUND_TURNS
    ? (progress.matched ? heatMatched : ampsDone ? heatRewound : null)
    : (ampsDone ? heatBase : null);
  const heroKpis = [
    {
      label: 'Active turns',
      value: `${shownTurns}t`,
      sub: shownRecord ? `Ø ${shownRecord.strand_diameter_mm.toFixed(2)} mm · 45% fill` : 'per coil',
      tone: 'amber' as const,
    },
    {
      label: 'Phase resistance',
      value: resistanceShown && shownR !== null ? formatResistance(shownR) : PENDING,
      sub: shownTurns === REWOUND_TURNS && resistanceShown && baseR !== null ? '¼× of 36t' : 'at 20 °C',
      tone: shownTurns === REWOUND_TURNS ? 'emerald' as const : 'neutral' as const,
      pending: !resistanceShown || shownR === null,
    },
    {
      label: 'Speed constant Kv',
      value: activeKv === null ? PENDING : fmtKv(activeKv),
      sub: shownTurns === REWOUND_TURNS && kvRewound !== null ? '2× of 36t' : 'open-circuit FEA',
      tone: 'cyan' as const,
      pending: activeKv === null,
    },
    {
      label: 'Copper heat',
      value: activeHeat === null ? PENDING : fmtHeat(activeHeat),
      sub: shownTurns === REWOUND_TURNS && progress.matched ? `at ${MATCHED_CURRENT_A} A (matched!)` : `at ${LOW_CURRENT_A} A`,
      tone: activeHeat !== null ? 'rose' as const : 'neutral' as const,
      pending: activeHeat === null,
    },
  ];

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Inspect"
      title="Measurements"
      summary="Live winding geometry, FEA constants, and thermal balance (rms amps, 20 °C)."
      label="Lesson measurements and terms"
      scrollTopKey={panel}
    >
      <Ch3KpiGrid items={heroKpis} />
      {baseWinding && rewoundWinding && baseR !== null && rewoundR !== null ? (
        <section className="lesson-lab-card" aria-label="Magnified slot cross-section">
          <div className="bemf-card-head">
            <h3>Slot copper zoom (45% fill)</h3>
            <span className="bemf-card-pill">{resistanceShown ? '½ length × 2× area = ¼ R' : 'same copper area'}</span>
          </div>
          <SlotWireZoomSvg
            compact
            activeTurns={shownTurns}
            wire36Mm={baseWinding.strand_diameter_mm}
            wire18Mm={rewoundWinding.strand_diameter_mm}
            r36Ohm={baseR}
            r18Ohm={rewoundR}
            showResistance={resistanceShown}
          />
        </section>
      ) : null}
      <section className="lesson-lab-card" aria-label="Winding comparison readouts">
        <h3>{BASE_TURNS}t vs. {REWOUND_TURNS}t measurements</h3>
        <dl className="back-emf-readout">
          <Readout label="Wire diameter (36t / 18t)"
            value={baseWinding && rewoundWinding
              ? `${baseWinding.strand_diameter_mm.toFixed(2)} / ${progress.rewound ? rewoundWinding.strand_diameter_mm.toFixed(2) : PENDING} mm`
              : null}
            formula={baseWinding ? `18t wire = √2 × ${baseWinding.strand_diameter_mm.toFixed(2)} mm` : null} />
          <Readout label="Phase R (36t / 18t)"
            value={resistanceShown && baseR !== null && rewoundR !== null ? `${formatResistance(baseR)} / ${formatResistance(rewoundR)}` : null}
            formula={baseR !== null ? `(18 ÷ 36)² = ¼ × ${(baseR * 1000).toFixed(1)} mΩ` : null} />
          <Readout label="Kv (36t / 18t)"
            value={kvBase !== null && kvRewound !== null ? `${Math.round(kvBase)} / ${Math.round(kvRewound)} rpm/V` : null}
            formula={kvBase !== null ? `half turns → 2× Kv` : null} />
          <Readout label={`Torque @ ${LOW_CURRENT_A} A (36t / 18t)`}
            value={torqueBase !== null && torqueRewound !== null ? `${fmtTorque(torqueBase)} / ${fmtTorque(torqueRewound)}` : null} />
          <Readout label={`Heat @ ${LOW_CURRENT_A} A (36t / 18t)`}
            value={ampsDone && heatBase !== null && heatRewound !== null ? `${fmtHeat(heatBase)} / ${fmtHeat(heatRewound)}` : null}
            formula={baseR !== null && rewoundR !== null ? `3 × ${LOW_CURRENT_A}² × R` : null} />
          <Readout label={`18t @ ${MATCHED_CURRENT_A} A (fair fight)`}
            value={progress.matched && torqueMatched !== null && heatMatched !== null ? `${fmtTorque(torqueMatched)} · ${fmtHeat(heatMatched)}` : null}
            formula={rewoundR !== null ? `18t × 10 A = 180 A·t · 4× I² × ¼ R = 1× heat` : null} />
        </dl>
      </section>
      <Ch3Disclosure title="Why copper heat stays identical" badge="4 × ¼ = 1">
        <ol className="mc-derivation">
          <li>Torque follows ampere-turns: <code>N × I</code>.</li>
          <li>Half the turns needs <code>2× I</code> for the same torque.</li>
          <li>Half turns at fixed fill gives <code>¼× R</code>.</li>
          <li>Copper loss <code>P_cu = 3 · I² · R → (2I)²(¼R) = 1× P_cu</code>.</li>
        </ol>
      </Ch3Disclosure>
      <Ch3Disclosure title="Reference · Terms" badge={`${TERMS.length}`}>
        <LessonTerms terms={TERMS} />
      </Ch3Disclosure>
      <Ch3Disclosure title="Explain this FEA model" badge="45% fill">
        <p className="lesson-lab-note">Each winding packs 45% of the slot area with copper; wire diameter and end-turn resistance (20 °C) scale directly from turns.</p>
        <p className="lesson-lab-note">Magneto2D FEA excites every slot with its ampere-turns (<code>N × I</code>), so 36t @ 5 A and 18t @ 10 A produce the exact same magnetic field and torque.</p>
        <p className="lesson-lab-note">Top speed is <code>Kv × V_battery</code> as in Lesson 10 (ideal no-load ceiling before resistive voltage drop).</p>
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
              end={shownView === 'winding' ? <span ref={setZoomSlot} /> : undefined}>
              {shownView === 'winding' || shownView === 'field' || shownView === '3d' ? (
                <LessonDockGroup label="Winding">
                  <LessonSegmented
                    label="Winding on show"
                    value={String(shownTurns)}
                    onChange={(value) => selectWinding(Number(value))}
                    options={LAB_TURNS.map((turns) => ({
                      id: String(turns),
                      label: `${turns} turns`,
                      disabled: turns === REWOUND_TURNS && !progress.rewound,
                    }))}
                  />
                </LessonDockGroup>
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
                      title="Visual slow-motion playback speed (not operating speed). Type 0.1 to 100 or use the arrows."
                      onChange={setPlaybackRpm}
                    />
                  </LessonDockGroup>
                </>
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
                ? 'Lesson complete. Next, discover the motor constant Km that stays invariant under rewinding in Lesson 12.'
                : `Answer all ${KNOWLEDGE_CHECK.length} questions to complete Lesson 11.`}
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
          title="Rewinding lab"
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
            // The queue still holds the failed solve: clearing the error asks for it again.
            <button type="button" className="learning-primary-button" onClick={() => setSolveError(null)}>
              Try the solve again
            </button>
          ) : null}
        </LessonLabPanel>
      )}
    </LessonLab>
  );
};
