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
} from '../../components/tutorials/lessonSolveTypes';
import type { LessonSolveClient } from '../../components/tutorials/lessonSolveClient';
import { offerCrashReport } from '../crashReport';

/**
 * The tutorial solver port over HTTP.
 *
 * The public app builds it on PUBLIC_API_BASE and `fetch`
 * (publicLessonSolveClient.ts), which resolvePublicApiBase() has already
 * constrained to a loopback host — the public build never talks to a remote
 * solver. coilem.com builds it on a request function that answers from
 * precomputed responses, so both send exactly the same requests.
 *
 * Query parameter names and defaults are deliberately identical to the private
 * client (src/api/client.ts) because both hit the same backend routes; the public
 * ones are served by backend/public_routes/tutorials.py. If a default changes on
 * one side the lesson silently solves a different geometry, so
 * scripts/test-public-lesson-api.mjs pins the two sets against each other.
 */

/** Query of the motor-constants routes: the motor, its winding when rewound, the current. */
function motorConstantsParams(motor: MotorConstantsMotor, turnsPerCoil?: number, phaseCurrentRmsA?: number): URLSearchParams {
  const params = new URLSearchParams({ motor });
  if (turnsPerCoil !== undefined) params.set('turns_per_coil', String(turnsPerCoil));
  if (phaseCurrentRmsA !== undefined) params.set('phase_current_a_rms', String(phaseCurrentRmsA));
  return params;
}

/** Query of the Lesson 14 and 15 routes: one build of the 2p/6s motor and its current. */
function magnetCircuitParams(build: MagnetCircuitRequest): URLSearchParams {
  const params = new URLSearchParams({
    airgap_mm: String(build.gap),
    magnet_thickness_mm: String(build.magnet),
    magnet_grade: build.grade,
    back_iron_mm: String(build.iron),
  });
  if (build.amps !== undefined) params.set('phase_current_a_rms', String(build.amps));
  return params;
}

/** Query of the Lesson 17 routes: one slot and pole build. */
function slotsPolesParams(build: SlotsPolesRequest): URLSearchParams {
  return new URLSearchParams({
    slots: String(build.slots), poles: String(build.poles), back_iron_mm: String(build.iron),
  });
}

const SWEEP_FRAME_LISTS = ['frames', 'phase_a_frames', 'phase_b_frames'] as const;

/**
 * A sweep sends the mesh its frames share once, as `shared_frame_data`. Put it
 * back on every frame: the frames then hold the same arrays, so the viewer can
 * tell the mesh did not change between them.
 */
async function getSweepJson<T>(request: LessonRequest, url: string, what: string): Promise<T> {
  const sweep = await getJson<Record<string, unknown>>(request, url, what);
  const shared = sweep.shared_frame_data;
  if (shared && typeof shared === 'object') {
    SWEEP_FRAME_LISTS.forEach((key) => {
      const frames = sweep[key];
      if (!Array.isArray(frames)) return;
      sweep[key] = frames.map((frame) => ({ ...(shared as object), ...(frame as object) }));
    });
    delete sweep.shared_frame_data;
  }
  return sweep as T;
}

async function getJson<T>(request: LessonRequest, url: string, what: string, signal?: AbortSignal): Promise<T> {
  // With a signal, aborting it closes the request, which stops a long lesson solve on the backend.
  const response = await (signal ? request(url, { signal }) : request(url));
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detailBody = body && typeof body === 'object'
      ? (body as { message?: string; detail?: string | { message?: string } })
      : null;
    const detail = detailBody?.message
      ?? (typeof detailBody?.detail === 'string'
        ? detailBody.detail
        : detailBody?.detail?.message);
    // An error the backend did not expect names the report it kept: offer it, as the rest of the app does.
    offerCrashReport(detailBody?.detail);
    throw new Error(detail || `${what} failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

function followFluxQuery(options: FollowFluxOptions = {}): string {
  const params = new URLSearchParams({
    steel_return: String(options.steelReturn ?? false),
    steel_shape: options.steelShape ?? 'bar',
    steel_center_x_mm: String(options.steelCenterXMm ?? 28),
    steel_center_y_mm: String(options.steelCenterYMm ?? 0),
    magnet_center_x_mm: String(options.magnetCenterXMm ?? 0),
    magnet_center_y_mm: String(options.magnetCenterYMm ?? 0),
    magnet_angle_deg: String(options.magnetAngleDeg ?? 0),
    magnet2_enabled: String(options.magnet2Enabled ?? false),
    magnet2_center_x_mm: String(options.magnet2CenterXMm ?? 44),
    magnet2_center_y_mm: String(options.magnet2CenterYMm ?? 0),
    magnet2_angle_deg: String(options.magnet2AngleDeg ?? 0),
    steel_angle_deg: String(options.steelAngleDeg ?? 0),
    mesh_density: options.meshDensity ?? 'normal',
  });
  return params.toString();
}

function lessonOneQuery(
  options?: TutorialLessonOneSolveOptions | TutorialLessonOneDesignOptions,
): string {
  const params = new URLSearchParams();
  if (options && 'phaseCurrentA' in options && options.phaseCurrentA !== undefined) {
    params.set('phase_current_a', String(options.phaseCurrentA));
  }
  if (options && 'currentAngleDeg' in options && options.currentAngleDeg !== undefined) {
    params.set('current_angle_deg', String(options.currentAngleDeg));
  }
  if (options?.airgapMm !== undefined) params.set('airgap_mm', String(options.airgapMm));
  if (options?.magnetArcPct !== undefined) params.set('magnet_arc_pct', String(options.magnetArcPct));
  if (options?.magnetThicknessMm !== undefined) {
    params.set('magnet_thickness_mm', String(options.magnetThicknessMm));
  }
  if (options?.meshDensity !== undefined) params.set('mesh_density', options.meshDensity);
  return params.toString();
}

/** Sends one lesson request: `fetch`, or a stand-in with the same contract. */
export type LessonRequest = (url: string, init?: RequestInit) => Promise<Response>;

/** The lesson solver port on `base` (no trailing slash), sending every request through `send`. */
export function createLessonSolveHttpClient(
  base: string,
  send: LessonRequest = (url, init) => fetch(url, init),
): LessonSolveClient {
  return {
    fetchLinearMotorCapstoneSolve(currentA, airgapMm, magnetOrientations, windingSpacingMm) {
      if (magnetOrientations.length !== 4) {
        return Promise.reject(new Error('Linear-capstone solve requires four magnet orientations.'));
      }
      const params = new URLSearchParams({
        current_a: String(currentA),
        airgap_mm: String(airgapMm),
        winding_spacing_mm: String(windingSpacingMm),
      });
      magnetOrientations.forEach((orientation, index) => {
        params.set(`magnet_${index + 1}`, String(orientation));
      });
      return getJson<LinearMotorCapstoneFieldData>(send, 
        `${base}/tutorials/chapter-1-capstone/solve?${params.toString()}`,
        'Linear-capstone solve',
      );
    },

    fetchFollowFluxSolve(options: FollowFluxOptions = {}) {
      return getJson<FollowFluxFieldData>(send, 
        `${base}/tutorials/follow-the-flux/solve?${followFluxQuery(options)}`,
        'Follow-the-flux solve',
      );
    },

    fetchAirgapTaxSolve(airgapMm: number) {
      const params = new URLSearchParams({ airgap_mm: String(airgapMm) });
      return getJson<AirgapTaxFieldData>(send, 
        `${base}/tutorials/airgap-tax/solve?${params.toString()}`,
        'Airgap-tax solve',
      );
    },

    async cancelSolve() {
      await send(`${base}/solve/cancel`, { method: 'POST' });
    },

    fetchSolveFieldFrameArtifact(artifactId: string) {
      return getJson<FieldLineFrameArtifactPayload>(send, 
        `${base}/solve/field-frame/${encodeURIComponent(artifactId)}`,
        'Field frame fetch',
      );
    },

    fetchTutorialLessonOneMeshPreview(options?: TutorialLessonOneDesignOptions) {
      const query = lessonOneQuery(options);
      return getJson<MeshPreviewData>(send, 
        `${base}/tutorials/lesson-1/mesh-preview${query ? `?${query}` : ''}`,
        'Lesson mesh preview',
      );
    },

    fetchLessonOneFieldComposition(
      source: LessonOneFieldCompositionSource,
      options?: TutorialLessonOneSolveOptions,
    ) {
      const query = lessonOneQuery(options);
      return getJson<LessonOneFieldCompositionResult>(send, 
        `${base}/tutorials/lesson-1/field-composition/${source}${query ? `?${query}` : ''}`,
        source === 'armature' ? 'Lesson stator-only field solve' : 'Lesson rotor-only field solve',
      );
    },

    solveTutorialLessonOneStream(
      options: TutorialLessonOneSolveOptions,
      onProgress: (progress: SolveProgress) => void,
      onComplete: (result: TutorialLessonOneSolveResult) => void,
      onError: (error: { error_code: string; message: string; suggestion?: string }) => void,
    ) {
      const controller = new AbortController();
      const query = lessonOneQuery(options);
      const url = `${base}/tutorials/lesson-1/solve/stream${query ? `?${query}` : ''}`;

      (async () => {
        try {
          const response = await send(url, { signal: controller.signal });
          if (!response.ok || !response.body) {
            throw new Error(`Lesson solve failed: ${response.status}`);
          }
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let eventType = '';

          // The backend emits "event: <type>\ndata: <json>\n\n" — the type is on the
          // `event:` line and is NOT a field of the JSON payload
          // (backend/public_routes/solve.py:239). Dispatching on a `type` key inside
          // the payload therefore matches nothing, and the lesson hangs with the solve
          // running server-side. Line-oriented parse, same shape as the private client
          // in src/api/client.ts:2349, so the two stay comparable.
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            // Keep the trailing fragment: a chunk boundary can split a line.
            buffer = lines.pop() || '';
            for (const rawLine of lines) {
              const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
              if (line.startsWith('event: ')) {
                eventType = line.slice(7).trim();
              } else if (line.startsWith('data: ') && eventType) {
                const payload = line.slice(6);
                try {
                  const data = JSON.parse(payload) as Record<string, unknown>;
                  if (eventType === 'progress') {
                    onProgress(data as unknown as SolveProgress);
                  } else if (eventType === 'complete') {
                    onComplete(data as unknown as TutorialLessonOneSolveResult);
                  } else if (eventType === 'error') {
                    offerCrashReport(data);
                    onError({
                      error_code: String(data.error_code ?? 'SOLVER_ERROR'),
                      message: String(data.message ?? 'Lesson solve failed'),
                      suggestion: data.suggestion ? String(data.suggestion) : undefined,
                    });
                  }
                } catch (parseError) {
                  // A truncated progress frame is survivable; a truncated terminal
                  // event is not — surface it rather than hanging.
                  if (eventType === 'complete' || eventType === 'error') {
                    onError({
                      error_code: 'STREAM_PARSE_ERROR',
                      message: parseError instanceof Error
                        ? `Could not parse lesson ${eventType} event: ${parseError.message}`
                        : `Could not parse lesson ${eventType} event.`,
                    });
                  }
                }
                eventType = '';
              }
            }
          }
        } catch (caught) {
          if (controller.signal.aborted) return;
          onError({
            error_code: 'SOLVER_ERROR',
            message: caught instanceof Error ? caught.message : 'Lesson solve failed',
          });
        }
      })();

      return controller;
    },

    fetchCoilFieldSolve(ampereTurns: number) {
      const params = new URLSearchParams({ ampere_turns: String(ampereTurns) });
      return getJson<CoilFieldData>(send,
        `${base}/tutorials/coil-field/solve?${params.toString()}`,
        'Coil-field solve',
      );
    },

    fetchCurrentFieldSolve(currentA: number) {
      const params = new URLSearchParams({ current_a: String(currentA) });
      return getJson<CurrentFieldData>(send, 
        `${base}/tutorials/current-field/solve?${params.toString()}`,
        'Current-field solve',
      );
    },

    fetchIronSaturationSolve(currentA: number) {
      const params = new URLSearchParams({ current_a: String(currentA) });
      return getJson<IronSaturationFieldData>(send, 
        `${base}/tutorials/iron-saturation/solve?${params.toString()}`,
        'Iron-saturation solve',
      );
    },

    fetchIronSaturationToothSolve(currentA: number) {
      const params = new URLSearchParams({ current_a: String(currentA) });
      return getJson<IronSaturationToothFieldData>(send, 
        `${base}/tutorials/iron-saturation/tooth/solve?${params.toString()}`,
        'Iron-tooth solve',
      );
    },

    fetchIronSaturationSpmToothSolve(currentA: number) {
      const params = new URLSearchParams({ current_a: String(currentA) });
      return getJson<IronSaturationSpmToothFieldData>(send, 
        `${base}/tutorials/iron-saturation/spm-tooth/solve?${params.toString()}`,
        'SPM-tooth solve',
      );
    },

    fetchFieldForceSolve(currentA: number, poleGapMm = 8) {
      const params = new URLSearchParams({
        current_a: String(currentA),
        pole_gap_mm: String(poleGapMm),
      });
      return getJson<FieldForceData>(send, 
        `${base}/tutorials/field-force/solve?${params.toString()}`,
        'Field-force solve',
      );
    },

    fetchFieldForceMotorSolve(currentA: number, loopAngleDeg: number, poleGapMm = 8) {
      const params = new URLSearchParams({
        current_a: String(currentA),
        loop_angle_deg: String(loopAngleDeg),
        pole_gap_mm: String(poleGapMm),
      });
      return getJson<FieldForceMotorData>(send, 
        `${base}/tutorials/field-force/motor/solve?${params.toString()}`,
        'Motor-effect FEA solve',
      );
    },

    fetchFieldForceWireSolve(currentA: number, poleGapMm = 8) {
      const params = new URLSearchParams({
        current_a: String(currentA),
        pole_gap_mm: String(poleGapMm),
      });
      return getJson<FieldForceWireData>(send, 
        `${base}/tutorials/field-force/wire-only/solve?${params.toString()}`,
        'Field-force wire solve',
      );
    },

    fetchFieldForceMagnetSolve(poleGapMm = 8) {
      const params = new URLSearchParams({ pole_gap_mm: String(poleGapMm) });
      return getJson<FieldForceMagnetData>(send, 
        `${base}/tutorials/field-force/magnet-only/solve?${params.toString()}`,
        'Field-force magnet solve',
      );
    },

    fetchRotorChaseSolve(
      fieldSource: RotorChaseFieldSource,
      rotorAngleDeg: number,
      poleGapMm = 8,
      sourceKind: RotorChaseSourceKind = 'pm',
      sourceCurrentA = 0,
    ) {
      const params = new URLSearchParams({
        field_source: fieldSource,
        rotor_angle_deg: String(rotorAngleDeg),
        pole_gap_mm: String(poleGapMm),
        source_kind: sourceKind,
        source_current_a: String(sourceCurrentA),
      });
      return getJson<RotorChaseFieldData>(send, 
        `${base}/tutorials/rotor-chase/solve?${params.toString()}`,
        'Rotor-chase solve',
      );
    },

    fetchRotatingFieldSweep(peakCurrentA = 8) {
      const params = new URLSearchParams({ peak_current_a: String(peakCurrentA) });
      return getSweepJson<RotatingFieldSweepData>(send, 
        `${base}/tutorials/rotating-field/sweep?${params.toString()}`,
        'Rotating-field sweep',
      );
    },

    fetchRotatingFieldMotorSweep(
      peakCurrentA = 8,
      fieldComponent: RotatingFieldMotorFieldComponent = 'combined',
      phaseSequence: LessonPhaseSequence = 'forward',
      phaseAPeakA?: number,
      phaseBPeakA?: number,
    ) {
      const effectivePeakA = Math.max(0.1, peakCurrentA);
      const params = new URLSearchParams({
        peak_current_a: String(effectivePeakA),
        field_component: fieldComponent,
        phase_sequence: phaseSequence,
      });
      if (phaseAPeakA !== undefined) params.set('phase_a_peak_a', String(phaseAPeakA));
      if (phaseBPeakA !== undefined) params.set('phase_b_peak_a', String(phaseBPeakA));
      return getSweepJson<RotatingFieldMotorSweepData>(send, 
        `${base}/tutorials/rotating-field/motor-sweep?${params.toString()}`,
        'Rotating-field motor sweep',
      );
    },

    fetchRotatingFieldMotorGeometry() {
      return getJson<RotatingFieldMotorFrameData>(send, 
        `${base}/tutorials/rotating-field/motor-geometry`,
        'Rotating-field motor geometry',
      );
    },

    fetchThreePhaseMotorSweep(
      peakCurrentA = 8,
      fieldComponent: ThreePhaseMotorFieldComponent = 'combined',
      phaseSequence: LessonPhaseSequence = 'forward',
    ) {
      const params = new URLSearchParams({
        peak_current_a: String(peakCurrentA),
        field_component: fieldComponent,
        phase_sequence: phaseSequence,
      });
      return getSweepJson<ThreePhaseMotorSweepData>(send, 
        `${base}/tutorials/three-phase-motor/sweep?${params.toString()}`,
        'Three-phase motor sweep',
      );
    },

    fetchThreePhaseMotorGeometry() {
      return getJson<ThreePhaseMotorFrameData>(send, 
        `${base}/tutorials/three-phase-motor/geometry`,
        'Three-phase motor geometry',
      );
    },

    fetchMotorConstantsGeometry(motor: MotorConstantsMotor = 'inrunner', turnsPerCoil?: number, copperFill?: number) {
      const params = motorConstantsParams(motor, turnsPerCoil);
      if (copperFill !== undefined) params.set('copper_fill', String(copperFill));
      return getJson<MotorConstantsGeometryData>(send, 
        `${base}/tutorials/motor-constants/geometry?${params.toString()}`,
        'Motor constants geometry',
      );
    },

    fetchMotorConstantsPlayback(phaseCurrentRmsA: number, motor: MotorConstantsMotor = 'inrunner', turnsPerCoil?: number) {
      const params = motorConstantsParams(motor, turnsPerCoil, phaseCurrentRmsA);
      return getJson<MotorConstantsPlaybackData>(send, 
        `${base}/tutorials/motor-constants/playback?${params.toString()}`,
        'Motor constants playback',
      );
    },

    async fetchPlaybackImage(artifactId: string, signal?: AbortSignal) {
      const response = await send(
        `${base}/solve/playback-frame/${encodeURIComponent(artifactId)}`,
        { signal },
      );
      if (!response.ok) throw new Error(`Playback image failed (${response.status})`);
      return response.blob();
    },

    fetchMotorConstantsSolve(phaseCurrentRmsA: number, motor: MotorConstantsMotor = 'inrunner', turnsPerCoil?: number) {
      const params = motorConstantsParams(motor, turnsPerCoil, phaseCurrentRmsA);
      return getJson<MotorConstantsLessonData>(send, 
        `${base}/tutorials/motor-constants/solve?${params.toString()}`,
        'Motor constants solve',
      );
    },
    fetchMagnetCircuitSolve(build: MagnetCircuitRequest) {
      return getJson<MagnetCircuitLessonData>(send, 
        `${base}/tutorials/magnet-circuit/solve?${magnetCircuitParams(build).toString()}`,
        'Magnet circuit solve',
      );
    },

    fetchMagnetCircuitGeometry(build: MagnetCircuitRequest) {
      return getJson<MotorConstantsGeometryData>(send, 
        `${base}/tutorials/magnet-circuit/geometry?${magnetCircuitParams(build).toString()}`,
        'Magnet circuit geometry',
      );
    },

    fetchMagnetCircuitPlayback(build: MagnetCircuitRequest) {
      return getJson<MotorConstantsPlaybackData>(send, 
        `${base}/tutorials/magnet-circuit/playback?${magnetCircuitParams(build).toString()}`,
        'Magnet circuit playback',
      );
    },

    fetchHeatPathSolve(request: HeatPathRequest) {
      const params = new URLSearchParams({ cooling: request.cooling, potted: String(request.potted) });
      if (request.amps !== undefined) params.set('phase_current_a_rms', String(request.amps));
      return getJson<HeatPathLessonData>(send, 
        `${base}/tutorials/heat-path/solve?${params.toString()}`,
        'Heat path solve',
      );
    },

    fetchSlotsPolesSolve(build: SlotsPolesRequest) {
      return getJson<SlotsPolesLessonData>(send, 
        `${base}/tutorials/slots-poles/solve?${slotsPolesParams(build).toString()}`,
        'Slots and poles solve',
      );
    },

    fetchSlotsPolesGeometry(build: SlotsPolesRequest) {
      return getJson<MotorConstantsGeometryData>(send, 
        `${base}/tutorials/slots-poles/geometry?${slotsPolesParams(build).toString()}`,
        'Slots and poles geometry',
      );
    },

    fetchSlotsPolesPlayback(build: SlotsPolesRequest) {
      return getJson<MotorConstantsPlaybackData>(send, 
        `${base}/tutorials/slots-poles/playback?${slotsPolesParams(build).toString()}`,
        'Slots and poles playback',
      );
    },

    fetchLayoutSolve(request: LayoutRequest) {
      const params = new URLSearchParams({ layout: request.layout, drive: request.drive });
      return getJson<LayoutLessonData>(send, `${base}/tutorials/layouts/solve?${params.toString()}`, 'Layout solve');
    },

    fetchLayoutGeometry(layout: LayoutRequest['layout']) {
      const params = new URLSearchParams({ layout });
      return getJson<MotorConstantsGeometryData>(send, 
        `${base}/tutorials/layouts/geometry?${params.toString()}`,
        'Layout geometry',
      );
    },

    fetchLayoutPlayback(request: LayoutRequest) {
      const params = new URLSearchParams({ layout: request.layout, drive: request.drive });
      return getJson<MotorConstantsPlaybackData>(send, 
        `${base}/tutorials/layouts/playback?${params.toString()}`,
        'Layout playback',
      );
    },

    fetchCoggingSolve(rotor: CoggingRequest) {
      const params = new URLSearchParams({ poles: String(rotor.poles), magnet_arc_pct: String(rotor.arc) });
      return getJson<CoggingLessonData>(send, `${base}/tutorials/cogging/solve?${params.toString()}`, 'Cogging solve');
    },

    fetchCoggingGeometry(rotor: CoggingRequest) {
      const params = new URLSearchParams({ poles: String(rotor.poles), magnet_arc_pct: String(rotor.arc) });
      return getJson<MotorConstantsGeometryData>(send, 
        `${base}/tutorials/cogging/geometry?${params.toString()}`,
        'Cogging geometry',
      );
    },

    fetchCoggingSkewLoad(skew: SkewLoadName) {
      const params = new URLSearchParams({ skew });
      return getJson<SkewLoadLessonData>(send, 
        `${base}/tutorials/cogging/skew-load?${params.toString()}`,
        'Skew under load solve',
      );
    },

    fetchSpeedGearSolve(busV: number, signal?: AbortSignal) {
      const params = new URLSearchParams({ bus_v: String(busV) });
      return getJson<SpeedGearLessonData>(send, 
        `${base}/tutorials/speed-gear/solve?${params.toString()}`,
        'Torque-speed solve',
        signal,
      );
    },

    fetchSpeedGearGeometry() {
      return getJson<MotorConstantsGeometryData>(send, `${base}/tutorials/speed-gear/geometry`, 'Speed and gear geometry');
    },

    fetchLossesSolve(signal?: AbortSignal) {
      return getJson<LossesLessonData>(send, `${base}/tutorials/losses/solve`, 'Losses solve', signal);
    },

    fetchArmJointMotors(signal?: AbortSignal) {
      return getJson<ArmJointMotorsData>(send, `${base}/tutorials/arm-joint/motors`, 'Candidate motors solve', signal);
    },

    fetchArmJointSolve(stackMm: number, turns: number, signal?: AbortSignal) {
      const params = new URLSearchParams({ stack_mm: String(stackMm), turns: String(turns) });
      return getJson<ArmJointDesignData>(send, 
        `${base}/tutorials/arm-joint/solve?${params.toString()}`,
        'Design solve',
        signal,
      );
    },
  };
}
