import React from 'react';
import type {
  ArmJointDesignData,
  ArmJointMotorsData,
  AirgapTaxFieldData,
  CoilFieldData,
  CurrentFieldData,
  FieldForceData,
  FieldForceMagnetData,
  FieldForceMotorData,
  FieldForceWireData,
  FieldLineFrameArtifactPayload,
  FollowFluxFieldData,
  FollowFluxOptions,
  IronSaturationFieldData,
  IronSaturationSpmToothFieldData,
  IronSaturationToothFieldData,
  LessonOneFieldCompositionResult,
  LessonOneFieldCompositionSource,
  LessonPhaseSequence,
  LinearMotorCapstoneFieldData,
  MeshPreviewData,
  MotorConstantsGeometryData,
  MotorConstantsLessonData,
  MotorConstantsPlaybackData,
  MotorConstantsMotor,
  RotatingFieldMotorFieldComponent,
  RotatingFieldMotorFrameData,
  RotatingFieldMotorSweepData,
  RotatingFieldSweepData,
  RotorChaseFieldData,
  RotorChaseFieldSource,
  RotorChaseSourceKind,
  SolveProgress,
  ThreePhaseMotorFieldComponent,
  ThreePhaseMotorFrameData,
  ThreePhaseMotorSweepData,
  TutorialLessonOneDesignOptions,
  TutorialLessonOneSolveOptions,
  TutorialLessonOneSolveResult,
  CoggingLessonData,
  CoggingRequest,
  SkewLoadLessonData,
  SkewLoadName,
  SpeedGearLessonData,
  HeatPathLessonData,
  HeatPathRequest,
  LayoutLessonData,
  LayoutRequest,
  LossesLessonData,
  MagnetCircuitLessonData,
  MagnetCircuitRequest,
  SlotsPolesLessonData,
  SlotsPolesRequest,
} from './lessonSolveTypes';

/**
 * Every solver call the tutorial lessons make, as an injected port.
 *
 * The lessons are shared between the private workspace and the public app, so
 * they cannot reach into a concrete API module. The host application supplies
 * an implementation through `LessonSolveClientContext`; the signatures below
 * mirror the host's functions exactly (optional params stand in for the
 * defaults those functions already apply).
 */
/** One continuous input stepped on a grid: min, max and step, as a range slider takes them. */
export interface LessonGridRange {
  min: number;
  max: number;
  step: number;
}

/**
 * The inputs a host can answer, for lessons whose inputs are continuous in
 * the app. coilem.com answers from precomputed solves, so its client narrows
 * these to the grid it precomputed (webLessonGrid.json); the app's client
 * leaves `inputGrid` unset and the lessons keep their full ranges.
 */
export interface LessonInputGrid {
  /** Lesson 1: steel drops snap to this spacing and angle step; the magnets stay where the lesson puts them. */
  followFlux?: { steelStepMm: number; angleStepDeg: number; magnetsFixed: boolean };
  /** Lesson 5: the pole gap, and the motor loop's angle step. */
  fieldForce?: { poleGapMm: LessonGridRange; motorLoopAngleStepDeg: number };
  /** Chapter 1 capstone: the airgap and the drive current. */
  linearCapstone?: { gapMm: LessonGridRange; currentA: LessonGridRange };
  /** Lesson 9: the design settings and phase current; with oneAtATime, one design value differs from the baseline at a time. */
  magneticCircuit?: {
    airgapMm: LessonGridRange;
    magnetThicknessMm: LessonGridRange;
    magnetArcPct: LessonGridRange;
    phaseCurrentA: LessonGridRange;
    oneAtATime: boolean;
  };
}

/** `value` moved onto `range`'s grid. */
export function snapToGrid(value: number, range: LessonGridRange): number {
  const clamped = Math.min(range.max, Math.max(range.min, value));
  const steps = Math.round((clamped - range.min) / range.step);
  // Rounded so 0.5 + 3 * 0.5 reads 2, not 1.9999999999999998.
  return Number((range.min + steps * range.step).toFixed(6));
}

export interface LessonSolveClient {
  /** Narrowed inputs for hosts that serve precomputed solves; unset in the app. */
  inputGrid?: LessonInputGrid;

  /** Chapter 1 capstone — a four-pole moving-coil linear actuator. */
  fetchLinearMotorCapstoneSolve(
    currentA: number,
    airgapMm: number,
    magnetOrientations: readonly number[],
    windingSpacingMm: number,
  ): Promise<LinearMotorCapstoneFieldData>;

  /** Lesson 1 — follow the flux. */
  fetchFollowFluxSolve(options?: FollowFluxOptions): Promise<FollowFluxFieldData>;

  /** Lesson 2 — the airgap tax. */
  fetchAirgapTaxSolve(airgapMm: number): Promise<AirgapTaxFieldData>;

  /** Lesson 2 — the magnetic circuit (reuses the lesson-1 solve pipeline). */
  cancelSolve(): Promise<void>;
  fetchSolveFieldFrameArtifact(artifactId: string): Promise<FieldLineFrameArtifactPayload>;
  fetchTutorialLessonOneMeshPreview(options?: TutorialLessonOneDesignOptions): Promise<MeshPreviewData>;
  fetchLessonOneFieldComposition(
    source: LessonOneFieldCompositionSource,
    options?: TutorialLessonOneSolveOptions,
  ): Promise<LessonOneFieldCompositionResult>;
  solveTutorialLessonOneStream(
    options: TutorialLessonOneSolveOptions,
    onProgress: (progress: SolveProgress) => void,
    onComplete: (result: TutorialLessonOneSolveResult) => void,
    onError: (error: { error_code: string; message: string; suggestion?: string }) => void,
  ): AbortController;

  /** Lesson 3 — current makes a field. */
  fetchCurrentFieldSolve(currentA: number): Promise<CurrentFieldData>;

  /** Units primer — a straight coil in air, solved at its ampere-turns. */
  fetchCoilFieldSolve(ampereTurns: number): Promise<CoilFieldData>;

  /** Lesson 4 — iron saturation. */
  fetchIronSaturationSolve(currentA: number): Promise<IronSaturationFieldData>;
  fetchIronSaturationToothSolve(currentA: number): Promise<IronSaturationToothFieldData>;
  fetchIronSaturationSpmToothSolve(currentA: number): Promise<IronSaturationSpmToothFieldData>;

  /** Lesson 5 — field + current = force. */
  fetchFieldForceSolve(currentA: number, poleGapMm?: number): Promise<FieldForceData>;
  fetchFieldForceMotorSolve(
    currentA: number,
    loopAngleDeg: number,
    poleGapMm?: number,
  ): Promise<FieldForceMotorData>;
  fetchFieldForceWireSolve(currentA: number, poleGapMm?: number): Promise<FieldForceWireData>;
  fetchFieldForceMagnetSolve(poleGapMm?: number): Promise<FieldForceMagnetData>;

  /** Lesson 6 — the rotor chases the field. */
  fetchRotorChaseSolve(
    fieldSource: RotorChaseFieldSource,
    rotorAngleDeg: number,
    poleGapMm?: number,
    sourceKind?: RotorChaseSourceKind,
    sourceCurrentA?: number,
  ): Promise<RotorChaseFieldData>;

  /** Lesson 7 — the rotating field. */
  fetchRotatingFieldSweep(peakCurrentA?: number): Promise<RotatingFieldSweepData>;
  fetchRotatingFieldMotorSweep(
    peakCurrentA?: number,
    fieldComponent?: RotatingFieldMotorFieldComponent,
    /** 'reverse' makes Phase B lead Phase A: the field and rotor turn clockwise. */
    phaseSequence?: LessonPhaseSequence,
    phaseAPeakA?: number,
    phaseBPeakA?: number,
  ): Promise<RotatingFieldMotorSweepData>;
  fetchRotatingFieldMotorGeometry(): Promise<RotatingFieldMotorFrameData>;

  /** Lesson 8 — the three-phase motor. */
  fetchThreePhaseMotorSweep(
    peakCurrentA?: number,
    fieldComponent?: ThreePhaseMotorFieldComponent,
    /** 'reverse' swaps the currents of Phases B and C (A-C-B, clockwise). */
    phaseSequence?: LessonPhaseSequence,
  ): Promise<ThreePhaseMotorSweepData>;
  fetchThreePhaseMotorGeometry(): Promise<ThreePhaseMotorFrameData>;

  /** Lesson 11 — motor constants: no-load back-EMF at 0 A, torque otherwise. */
  fetchMotorConstantsSolve(
    phaseCurrentRmsA: number,
    motor?: MotorConstantsMotor,
    /** Lesson 12 — rewinds the 2p/6s motor at the same copper fill. */
    turnsPerCoil?: number,
  ): Promise<MotorConstantsLessonData>;
  fetchMotorConstantsGeometry(
    motor?: MotorConstantsMotor,
    turnsPerCoil?: number,
    /** Lesson 13 — winds the slot emptier or fuller (0.30, 0.45 or 0.60). */
    copperFill?: number,
  ): Promise<MotorConstantsGeometryData>;
  /** The drawn field of a solve already made; `fetchPlaybackImage` loads one of its images. */
  fetchMotorConstantsPlayback(
    phaseCurrentRmsA: number,
    motor?: MotorConstantsMotor,
    turnsPerCoil?: number,
  ): Promise<MotorConstantsPlaybackData>;
  fetchPlaybackImage(artifactId: string, signal?: AbortSignal): Promise<Blob>;

  /** Lesson 14 — one build of the 2p/6s motor at 5 A rms: torque and the field that makes it. */
  fetchMagnetCircuitSolve(build: MagnetCircuitRequest): Promise<MagnetCircuitLessonData>;
  fetchMagnetCircuitGeometry(build: MagnetCircuitRequest): Promise<MotorConstantsGeometryData>;
  /** The drawn field of a build already solved. */
  fetchMagnetCircuitPlayback(build: MagnetCircuitRequest): Promise<MotorConstantsPlaybackData>;

  /** Lesson 16 — a held load's temperatures and the current the motor can hold all day. */
  fetchHeatPathSolve(request: HeatPathRequest): Promise<HeatPathLessonData>;

  /** Lesson 17 — one slot and pole build at a fixed copper heat. */
  fetchSlotsPolesSolve(build: SlotsPolesRequest): Promise<SlotsPolesLessonData>;
  fetchSlotsPolesGeometry(build: SlotsPolesRequest): Promise<MotorConstantsGeometryData>;
  fetchSlotsPolesPlayback(build: SlotsPolesRequest): Promise<MotorConstantsPlaybackData>;

  /** Lesson 18 — an inrunner or outrunner of the same size, at a chosen drive. */
  fetchLayoutSolve(request: LayoutRequest): Promise<LayoutLessonData>;
  fetchLayoutGeometry(layout: LayoutRequest['layout']): Promise<MotorConstantsGeometryData>;
  fetchLayoutPlayback(request: LayoutRequest): Promise<MotorConstantsPlaybackData>;

  /** Lesson 19 — a rotor's cogging torque, turned through one notch with no current. */
  fetchCoggingSolve(rotor: CoggingRequest): Promise<CoggingLessonData>;
  fetchCoggingGeometry(rotor: CoggingRequest): Promise<MotorConstantsGeometryData>;
  /** Lesson 19 — the 8-pole motor driven with its magnets skewed. */
  fetchCoggingSkewLoad(skew: SkewLoadName): Promise<SkewLoadLessonData>;
  /**
   * Lesson 20 — the motor's torque at every speed on a 48 V or 24 V battery.
   *
   * The solves of Lessons 20 to 22 take minutes on the app's one solve lane.
   * Aborting `signal` closes the request, and the backend then stops the
   * solve (useLessonSolveAbort.ts aborts it when the lesson is left).
   */
  fetchSpeedGearSolve(busV: number, signal?: AbortSignal): Promise<SpeedGearLessonData>;
  fetchSpeedGearGeometry(): Promise<MotorConstantsGeometryData>;
  /** Lesson 21 — the same motor's losses at every torque and speed on 48 V. */
  fetchLossesSolve(signal?: AbortSignal): Promise<LossesLessonData>;
  /** Lesson 22 — the three candidate motors, then one design's curves and losses on 24 V. */
  fetchArmJointMotors(signal?: AbortSignal): Promise<ArmJointMotorsData>;
  fetchArmJointSolve(stackMm: number, turns: number, signal?: AbortSignal): Promise<ArmJointDesignData>;
}

export const LessonSolveClientContext = React.createContext<LessonSolveClient | null>(null);

/** The host's input grid, or an empty one in the app. */
export function useLessonInputGrid(): LessonInputGrid {
  return React.useContext(LessonSolveClientContext)?.inputGrid ?? {};
}

/** Read the host-supplied solver port. Throws when a lesson renders unwrapped. */
export function useLessonSolveClient(): LessonSolveClient {
  const client = React.useContext(LessonSolveClientContext);
  if (!client) {
    throw new Error(
      'Tutorial lessons need a LessonSolveClientContext.Provider supplying a LessonSolveClient.',
    );
  }
  return client;
}
