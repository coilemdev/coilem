import type { GeometryPreview, MotorConfig } from '../../public/model';

/**
 * Solve/field payload shapes shared by the tutorial lessons and the private
 * workspace.
 *
 * These declarations were moved out of src/api/client.ts so the tutorial tree
 * owns them and can stay inside the public boundary. api/client.ts re-exports
 * every name below, so its other consumers import from exactly the same place
 * they always did.
 */

/** Solve progress event from SSE */
export interface SolveProgressDetail {
  parent_stage?: string;
  solve_kind?: string;
  timing_key?: string;
  timing_label?: string;
  timing_elapsed_ms?: number;
  position_index?: number;
  total_positions?: number;
  completed_positions?: number;
  elec_deg?: number;
  mtpa_gamma_deg?: number;
  mtpa_avg_torque_Nm?: number;
  mtpa_status?: string;
  message?: string;
  iteration?: number;
  max_iterations?: number;
  residual?: number;
  tol?: number;
  assembly_ms?: number;
  linear_solve_ms?: number;
  worst_element?: number | null;
  converged?: boolean;
  /** Gmsh remesh-per-step pipeline: solve meshes ready so far (base
   * builds + congruence-rotated derivations). Rides on `*_mesh` stage
   * ticks so the UI can show a live "Meshing N/M" step. */
  mesh_completed?: number;
  /** Gmsh remesh-per-step pipeline: total solve meshes the sweep needs. */
  mesh_total?: number;
}

export interface SolveProgress {
  position: number;
  total: number;
  torque_Nm?: number;
  angle_deg?: number;
  phase_a_V?: number;
  phase_b_V?: number;
  phase_c_V?: number;
  field_line_frame?: LiveFieldLineFrameData;
  solver_detail?: SolveProgressDetail;
  elapsed_s: number;
  stage?: string;
}

export interface TutorialLessonOneDesignOptions {
  airgapMm?: number;
  magnetArcPct?: number;
  magnetThicknessMm?: number;
  meshDensity?: 'coarse' | 'normal' | 'fine';
}

/**
 * Mesh preview data from magneto2d --mesh-only mode.
 */
export interface MeshRenderDataBase {
  config_summary: {
    topology: string;
    slots: number;
    poles: number;
    stator_od_mm: number;
    rotor_od_mm: number;
    magnet_thickness_mm: number;
    stack_length_mm: number;
  };
  mesh_info: {
    num_nodes: number;
    num_triangles: number;
    pole_pitch_deg: number;
    n_pole_pitches: number;
    total_span_deg: number;
    mesh_source_detail?: string;
    mesh_source?: string;
    mesh_density?: string;
    corner_refinement?: boolean;
    refinement_features?: string[];
    geometry_ir_version?: string;
    gmsh_base_lc_mm?: number;
    gmsh_far_lc_mm?: number;
  };
  nodes_mm: [number, number][];
  triangles: [number, number, number][];
  regions: string[];
  n_pole_pitches: number;
  total_span_deg: number;
}

export interface MeshPreviewData extends MeshRenderDataBase {
  generation_time_ms: number;
  solve_mesh_key?: string | null;
}

export interface FieldLineContourLevel {
  level: number;
  segments_mm: [number, number, number, number][];
  segment_b_mag_t?: number[];
  segment_bx_t?: number[];
  segment_by_t?: number[];
}

export interface AirgapBrBtBin {
  mech_angle_deg: number;
  b_magnitude_t?: number;
  br_t: number;
  bt_t: number;
  br_bt_t2: number;
  samples: number;
}

export interface AirgapBrBtProfile {
  span_deg: number;
  bin_count: number;
  sample_count: number;
  bins: AirgapBrBtBin[];
}

export interface AirgapFieldRecords {
  centroid_x_mm?: number[];
  centroid_y_mm?: number[];
  b_magnitude_t?: number[];
  b_radial_t?: number[];
  b_tangential_t?: number[];
}

export interface AirgapFieldStats {
  count: number;
  mean_t: number;
  p95_t: number;
  max_t: number;
}

export interface AirgapFieldArtifactRef {
  artifact_id: string;
  format: string;
  media_type: string;
  schema_version: string;
  record_count: number;
  byte_count?: number | null;
  relative_path?: string | null;
}

export interface FieldLineFrameArtifactRef {
  artifact_id: string;
  format: string;
  media_type: string;
  schema_version: string;
  record_count: number;
  byte_count?: number | null;
  relative_path?: string | null;
}

export interface FieldLinePlotData extends MeshRenderDataBase {
  /** Rotor/electrical sweep angle baked into this solved frame's geometry. */
  angle_deg?: number;
  element_b_mag_t?: number[];
  element_bx_t?: number[];
  element_by_t?: number[];
  airgap_brbt?: AirgapBrBtProfile | null;
  airgap_b_records?: AirgapFieldRecords | null;
  airgap_b_stats?: AirgapFieldStats | null;
  airgap_b_artifact?: AirgapFieldArtifactRef | null;
  field_frame_artifact?: FieldLineFrameArtifactRef | null;
  full_field_frame_artifact?: FieldLineFrameArtifactRef | null;
  contour_levels: FieldLineContourLevel[];
  az_min: number;
  az_max: number;
  /** Nodal vector potential in Wb/m, on teaching-fixture solves: field lines are its contours. */
  az_nodal?: number[];
}

export interface FollowFluxMetrics {
  working_gap_mean_b_t: number;
  outside_field_mean_b_t: number;
  return_path_mean_b_t?: number | null;
  peak_b_t: number;
  teaching_depth_mm?: number;
  north_face_area_mm2?: number;
  north_face_mean_bn_t?: number;
  north_face_flux_wb?: number;
  south_face_flux_wb?: number;
  probe_tangential_b_t?: number | null;
  probe_radius_mm?: number | null;
  iron_mean_b_t?: number | null;
  iron_mean_h_a_per_m?: number | null;
  iron_effective_mu_rel?: number | null;
  iron_saturated_fraction?: number | null;
  iron_saturation_threshold_t?: number | null;
  nonlinear_iterations?: number | null;
  tooth_mean_b_t?: number | null;
  tooth_tip_mean_b_t?: number | null;
  tooth_saturated_fraction?: number | null;
  airgap_mean_b_t?: number | null;
  airgap_flux_per_depth_wb_per_m?: number | null;
  wire_mean_bx_t?: number | null;
  wire_mean_by_t?: number | null;
  wire_force_x_n?: number | null;
  wire_force_y_n?: number | null;
  wire_force_magnitude_n?: number | null;
  wire_force_bil_n?: number | null;
  center_bx_t?: number | null;
  center_by_t?: number | null;
  center_b_t?: number | null;
  center_field_angle_deg?: number | null;
}

export interface TeachingBhPoint {
  b_t: number;
  h_a_per_m: number;
}

export interface FollowFluxFieldData extends FieldLinePlotData {
  schema_version: string;
  fixture: 'follow_flux';
  steel_return: boolean;
  steel_shape: 'bar' | 'plate' | 'puck';
  steel_center_x_mm: number;
  steel_center_y_mm: number;
  magnet_center_x_mm: number;
  magnet_center_y_mm: number;
  magnet_angle_deg: number;
  /** Lesson 1's optional second magnet. Absent on the fixtures that never
   * offer one, so every reader has to treat it as optional. */
  magnet2_enabled?: boolean;
  magnet2_center_x_mm?: number;
  magnet2_center_y_mm?: number;
  magnet2_angle_deg?: number;
  steel_angle_deg: number;
  solved: boolean;
  generation_time_ms: number;
  metrics?: FollowFluxMetrics | null;
  bh_curve?: TeachingBhPoint[] | null;
}

export interface AirgapTaxFieldData extends Omit<FollowFluxFieldData, 'fixture' | 'steel_shape'> {
  fixture: 'magnetic_circuit';
  steel_shape: 'circuit';
  airgap_mm: number;
}

export interface CurrentFieldData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'current_wire';
  current_a: number;
  wire_current_a: number;
  wire_radius_mm: number;
}

/** The units primer's straight coil in air, solved at its ampere-turns. */
export interface CoilFieldData extends FieldLinePlotData {
  schema_version: string;
  fixture: 'coil_field';
  solved: boolean;
  ampere_turns: number;
  coil_length_mm: number;
  coil_opening_mm: number;
  coil_winding_thickness_mm: number;
  /** Flux density along the axis at the coil's center, in tesla. */
  centre_b_t: number;
  peak_b_t: number;
  /** Flux between neighboring field lines, per meter of depth. */
  field_line_step_wb_per_m: number;
}

export interface IronSaturationFieldData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'iron_saturation';
  current_a: number;
  wire_current_a: number;
  wire_radius_mm: number;
  iron_ring_inner_radius_mm: number;
  iron_ring_outer_radius_mm: number;
  bh_curve: TeachingBhPoint[];
}

export interface IronSaturationToothFieldData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'iron_saturation_tooth';
  current_a: number;
  wire_current_a: number;
  coil_turns: number;
  airgap_mm: number;
  tooth_width_mm: number;
  bh_curve: TeachingBhPoint[];
}

export interface IronSaturationSpmToothFieldData
  extends Omit<IronSaturationToothFieldData, 'fixture'> {
  fixture: 'iron_saturation_spm_tooth';
  surface_magnet: true;
  magnet_grade: 'N42';
  magnet_thickness_mm: number;
  magnet_width_mm: number;
}

export interface FieldForceData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'current_force';
  current_a: number;
  wire_current_a: number;
  wire_radius_mm: number;
  teaching_depth_mm: number;
  pole_gap_mm: number;
  magnet_inner_x_mm: number;
  magnet_outer_x_mm: number;
  magnet_half_height_mm: number;
}

export interface FieldForceMotorData extends Omit<FieldForceData, 'fixture'> {
  fixture: 'current_force_motor';
  motor_effect_solve: true;
  loop_angle_deg: number;
  fem_reference_angle_deg: 90;
  loop_radius_mm?: number;
  side1_x_mm?: number;
  side1_y_mm?: number;
  side2_x_mm?: number;
  side2_y_mm?: number;
  side1_force_x_n?: number;
  side1_force_y_n?: number;
  side2_force_x_n?: number;
  side2_force_y_n?: number;
  active_side_force_y_n: number;
  opposite_side_force_y_n: number;
  side_force_magnitude_n: number;
  side_force_bil_n: number;
  net_force_y_n: number;
  loop_active_side_spacing_mm: number;
  torque_max_nm: number;
  torque_nm: number;
  projection_method: 'fresh_2d_fem_side_force_plus_3d_lever_arm' | 'two_conductor_2d_fem_loop';
}

export interface FieldForceWireData extends Omit<FieldForceData, 'fixture'> {
  fixture: 'current_force_wire';
  wire_only: true;
  contour_reference_current_a: number;
  contour_interval_is_fixed: true;
}

export interface FieldForceMagnetData extends FieldForceData {
  magnet_only: true;
}

export interface LinearMotorCapstoneFieldData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'linear_motor_capstone';
  current_a: number;
  airgap_mm: number;
  magnet_orientations: [number, number, number, number];
  winding_signs: [1, -1, 1, -1];
  winding_spacing_mm: number;
  winding_turns: number;
  wire_radius_mm: number;
  wire_center_y_mm: number;
  teaching_depth_mm: number;
  net_force_x_n: number | null;
  net_force_y_n: number | null;
  net_force_magnitude_n: number | null;
  force_method: 'volume_lorentz_j_cross_b';
}

export type RotorChaseFieldSource = 'stator' | 'rotor' | 'combined';

export type RotorChaseSourceKind = 'pm' | 'electromagnet';

export interface RotorChaseFieldData extends Omit<FieldForceData, 'fixture'> {
  fixture:
    | 'rotor_chase_stator'
    | 'rotor_chase_rotor'
    | 'rotor_chase_combined'
    | 'rotor_chase_coil_stator'
    | 'rotor_chase_coil_rotor'
    | 'rotor_chase_coil_combined';
  field_source: RotorChaseFieldSource;
  magnet_only: boolean;
  source_kind: RotorChaseSourceKind;
  source_current_a: number;
  rotor_angle_deg: number;
  rotor_length_mm: number;
  rotor_thickness_mm: number;
  stator_magnet_width_mm: number;
  stator_magnet_half_height_mm: number;
  coil_radius_mm: number;
  coil_y_mm: number;
  coil_turns: number;
  coil_turn_offsets_mm?: number[];
}

export interface RotatingFieldFrameData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'rotating_field';
  field_component: 'combined' | 'phase_a' | 'phase_b';
  electrical_angle_deg: number;
  peak_current_a: number;
  phase_a_current_a: number;
  phase_b_current_a: number;
  coil_radius_mm: number;
  coil_offset_mm: number;
}

export interface RotatingFieldSweepData {
  schema_version: string;
  fixture: 'rotating_field';
  peak_current_a: number;
  mesh_density: 'normal';
  frame_count: number;
  frames: RotatingFieldFrameData[];
  phase_a_frames: RotatingFieldFrameData[];
  phase_b_frames: RotatingFieldFrameData[];
}

/**
 * Which way the phase currents are ordered in a lesson 7 or 8 motor sweep.
 * 'forward' is A then B (then C): the field turns counterclockwise.
 * 'reverse' is the opposite order: the field turns clockwise.
 */
export type LessonPhaseSequence = 'forward' | 'reverse';

export type RotatingFieldMotorFieldComponent =
  | 'combined'
  | 'stator'
  | 'rotor'
  | 'phase_a'
  | 'phase_b';

export interface RotatingFieldMotorFrameData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'rotating_field_motor';
  field_component: RotatingFieldMotorFieldComponent;
  electrical_angle_deg: number;
  field_target_angle_deg: number;
  rotor_angle_deg: number;
  torque_angle_deg: number;
  peak_current_a: number;
  phase_a_peak_a?: number;
  phase_b_peak_a?: number;
  phase_a_current_a: number;
  phase_b_current_a: number;
  rotor_radius_mm: number;
  core_inner_mm: number;
  core_outer_mm: number;
  yoke_inner_mm?: number;
  yoke_outer_mm?: number;
  core_half_width_mm: number;
  coil_radius_mm: number;
  coil_radii_mm?: number[];
  coil_center_mm: number;
  coil_side_mm: number;
  coil_turns: number;
}

export interface RotatingFieldMotorSweepData {
  schema_version: string;
  fixture: 'rotating_field_motor';
  field_component: RotatingFieldMotorFieldComponent;
  phase_sequence?: LessonPhaseSequence;
  peak_current_a: number;
  phase_a_peak_a?: number;
  phase_b_peak_a?: number;
  frame_count: number;
  electrical_angles_deg: number[];
  rotor_motion_default: boolean;
  rotor_lag_deg: number;
  frames: RotatingFieldMotorFrameData[];
}

export type ThreePhaseMotorFieldComponent =
  | 'combined'
  | 'stator'
  | 'rotor'
  | 'phase_a'
  | 'phase_b'
  | 'phase_c'
  | 'open_c';

export interface ThreePhaseMotorFrameData extends Omit<FollowFluxFieldData, 'fixture'> {
  fixture: 'three_phase_motor';
  field_component: ThreePhaseMotorFieldComponent;
  electrical_angle_deg: number;
  field_target_angle_deg: number;
  rotor_angle_deg: number;
  torque_angle_deg: number;
  peak_current_a: number;
  phase_a_current_a: number;
  phase_b_current_a: number;
  phase_c_current_a: number;
  phase_current_sum_a: number;
  phase_c_open: boolean;
  rotor_radius_mm: number;
  core_inner_mm: number;
  core_outer_mm: number;
  yoke_inner_mm?: number;
  yoke_outer_mm?: number;
  core_half_width_mm: number;
  coil_radius_mm: number;
  coil_radii_mm?: number[];
  coil_center_mm: number;
  coil_side_mm: number;
  coil_turns: number;
}

export interface ThreePhaseMotorSweepData {
  schema_version: string;
  fixture: 'three_phase_motor';
  field_component: ThreePhaseMotorFieldComponent;
  phase_sequence?: LessonPhaseSequence;
  peak_current_a: number;
  frame_count: number;
  electrical_angles_deg: number[];
  rotor_motion_default: true;
  rotor_lag_deg: number;
  frames: ThreePhaseMotorFrameData[];
}

export interface LiveFieldLinePlotSnapshot {
  config_summary?: MeshRenderDataBase['config_summary'];
  mesh_info?: MeshRenderDataBase['mesh_info'];
  nodes_mm?: MeshRenderDataBase['nodes_mm'];
  triangles?: MeshRenderDataBase['triangles'];
  regions?: string[];
  n_pole_pitches?: number;
  total_span_deg?: number;
  element_b_mag_t?: number[];
  element_bx_t?: number[];
  element_by_t?: number[];
  airgap_brbt?: AirgapBrBtProfile | null;
  airgap_b_records?: AirgapFieldRecords | null;
  airgap_b_stats?: AirgapFieldStats | null;
  airgap_b_artifact?: AirgapFieldArtifactRef | null;
  field_frame_artifact?: FieldLineFrameArtifactRef | null;
  full_field_frame_artifact?: FieldLineFrameArtifactRef | null;
  contour_levels: FieldLineContourLevel[];
  az_min: number;
  az_max: number;
}

export interface LiveFieldLineFrameData extends LiveFieldLinePlotSnapshot {
  angle_deg: number;
  noload_plot?: LiveFieldLinePlotSnapshot | null;
}

export interface TorqueWaveformData {
  electrical_angle_deg: number[];
  torque_Nm: number[];
  torque_energy_fd_Nm?: number[] | null;
  torque_coenergy_fd_Nm?: number[] | null;
}

export interface TutorialLessonOneSolveResult {
  summary?: Record<string, unknown>;
  torque_waveform?: TorqueWaveformData | null;
  solve_metadata?: Record<string, unknown>;
  field_line_frames?: LiveFieldLineFrameData[];
  live_field_line_frames?: LiveFieldLineFrameData[];
  slot_excitation_frames?: Array<{ angle_deg: number; phase_current_a: number[] }> | null;
  tutorial_solve?: {
    mode: string;
    sweep_range_deg: number;
    rotor_step_deg: number;
    positions: number;
    field_frame_count: number;
  };
}

export interface TutorialLessonOneSolveOptions extends TutorialLessonOneDesignOptions {
  phaseCurrentA?: number;
  currentAngleDeg?: number;
}

export type LessonOneFieldCompositionSource = 'pm' | 'armature';

/** Exact source-separated Lesson 9 field sweep, aligned to the balanced solve grid. */
export interface LessonOneFieldCompositionResult {
  schema_version: string;
  cache_key?: string;
  cache_hit: boolean;
  source: 'magneto2d_exact_zero_current' | 'magneto2d_exact_br_zero';
  magnet_remanence_scale?: number;
  current_amplitude_A?: number;
  current_angle_deg?: number;
  frame_count: number;
  elapsed_s?: number;
  frames: LiveFieldLineFrameData[];
}

export interface FollowFluxOptions {
  steelReturn?: boolean;
  steelShape?: 'bar' | 'plate' | 'puck';
  steelCenterXMm?: number;
  steelCenterYMm?: number;
  magnetCenterXMm?: number;
  magnetCenterYMm?: number;
  magnetAngleDeg?: number;
  /** Lesson 1's second magnet, off unless the lesson reaches the pair stage.
   * When false the backend keeps the exact single-magnet geometry. */
  magnet2Enabled?: boolean;
  magnet2CenterXMm?: number;
  magnet2CenterYMm?: number;
  magnet2AngleDeg?: number;
  steelAngleDeg?: number;
  meshDensity?: 'coarse' | 'normal' | 'fine';
}

export interface FieldLineFrameArtifactPayload {
  schema_version: string;
  position_index: number;
  electrical_angle_deg: number;
  record_count: number;
  field_line_frame: LiveFieldLineFrameData;
}

/**
 * Lesson 11 — one solve of the 2p/6s teaching motor or the 12s/14p outrunner. At zero current it holds
 * the no-load back-EMF (at `reference_speed_rpm`), Ke and Kv; at any other
 * current it holds the average torque and Kt. Voltages are line-to-line rms and
 * currents rms, except the phase waveforms, which are instantaneous phase volts.
 */
export type MotorConstantsMotor = 'inrunner' | 'outrunner';

/** Lesson 11 — the drawn field of one solve: image ids per layer, per rotor position. */
export interface MotorConstantsPlaybackData {
  schema_version: string;
  width_px: number;
  flux_scale_max_T: number;
  frames: Array<{
    angle_deg: number;
    /** `field_lines` draws the field as arrows; `flux_lines`, where present, as connected lines. */
    layers: Partial<Record<'geometry' | 'flux_density' | 'field_lines' | 'flux_lines' | 'mesh', string>>;
  }>;
}

/** Lesson 11 — a motor's design and geometry preview, as the Design view takes them. */
export interface MotorConstantsGeometryData {
  schema_version: string;
  motor: MotorConstantsMotor;
  config: MotorConfig;
  geometry: GeometryPreview;
}

/** Lesson 14 — one build of the 2p/6s motor: gap, magnet and back iron in mm, and the magnet grade. */
export interface MagnetCircuitRequest {
  gap: number;
  magnet: number;
  grade: string;
  iron: number;
  /** Lesson 15 — the rms phase current (5, 20, 40, 60 or 80 A); 5 A when left out. */
  amps?: number;
}

/** Lessons 14-15 — a build's torque at the asked current, its gap and steel fields and its winding. */
export interface MagnetCircuitLessonData {
  schema_version: string;
  airgap_mm: number;
  magnet_thickness_mm: number;
  magnet_grade: string;
  back_iron_mm: number;
  magnet_remanence_T: number;
  /** Cross-section of all the magnets, in mm². */
  magnet_area_mm2: number;
  pole_count: number;
  phase_current_rms_A: number;
  avg_torque_Nm: number;
  Kt_Nm_per_A_rms: number;
  /** Mean radial flux density at mid-gap under a magnet, in tesla. */
  gap_field_T: number | null;
  /** The flux density the busiest tenth of the back iron exceeds, in tesla. */
  back_iron_field_T: number | null;
  /** The flux density the busiest tenth of the teeth exceeds, in tesla. */
  tooth_field_T: number | null;
  phase_resistance_ohm: number | null;
  /** Copper in all three windings, end turns included, in kg. */
  copper_mass_kg: number | null;
  slot_area_mm2: number | null;
  field_line_frames: Array<{
    angle_deg: number;
    field_frame_artifact: { artifact_id: string };
  }>;
}

/** Lesson 16 — how the housing is cooled and whether the slot is potted. */
export interface HeatPathRequest {
  cooling: 'still_air' | 'forced_air' | 'liquid_jacket';
  potted: boolean;
  /** The rms phase current of the point asked for; 10 A when left out. */
  amps?: number;
}

/** Lesson 16 — one operating point of a held load: its heat and the temperatures along the way out. */
export interface HeatPathPoint {
  phase_current_rms_A: number;
  torque_Nm: number;
  copper_heat_W: number;
  /** At the temperature the winding settles at. */
  phase_resistance_ohm: number | null;
  phase_resistance_20C_ohm: number | null;
  temperatures_C: Record<string, number>;
}

export interface HeatPathLessonData {
  schema_version: string;
  cooling: HeatPathRequest['cooling'];
  potted: boolean;
  ambient_C: number;
  winding_limit_C: number;
  housing_h_W_m2K: number;
  slot_fill_k_W_mK: number;
  /** The parts the heat crosses, hottest first, ending at the air. */
  path: string[];
  /** The asked point, or null when it is too hot for the estimate to settle. */
  point: HeatPathPoint | null;
  /** The point that brings the winding to its limit. */
  continuous: HeatPathPoint;
}

/** Lesson 17 — one build: slot count, pole count and back iron in mm. */
export interface SlotsPolesRequest {
  slots: number;
  poles: number;
  iron: number;
}

/** Lesson 17 — a build's torque at a fixed copper heat, with its fields and its winding. */
export interface SlotsPolesLessonData {
  schema_version: string;
  slot_count: number;
  pole_count: number;
  back_iron_mm: number;
  copper_heat_W: number;
  phase_current_rms_A: number;
  avg_torque_Nm: number;
  Km_Nm_per_sqrt_W: number;
  /** Peak-to-peak torque swing over a cycle, as a share of the average. */
  torque_ripple_ratio: number | null;
  gap_field_T: number | null;
  back_iron_field_T: number | null;
  tooth_field_T: number | null;
  phase_resistance_ohm: number | null;
  total_slot_area_mm2: number | null;
  mean_turn_length_mm: number | null;
  /** The share of each turn that lies in the stack, where it makes torque. */
  active_fraction: number | null;
  electrical_Hz_per_krpm: number;
  field_line_frames: Array<{
    angle_deg: number;
    field_frame_artifact: { artifact_id: string };
  }>;
}

/** Lesson 18 — one layout and what sets its current. */
export interface LayoutRequest {
  layout: 'inrunner' | 'outrunner' | 'ring_inrunner' | 'ring_outrunner';
  /** 5 A, 10 W of copper heat, or the all-day current with a fan. */
  drive: 'amps' | 'heat' | 'continuous';
}

/** Lesson 18 — a layout's torque, its lever, its rotor's inertia and its copper. */
export interface LayoutLessonData {
  schema_version: string;
  layout: LayoutRequest['layout'];
  drive: LayoutRequest['drive'];
  outer_rotor: boolean;
  slot_count: number;
  pole_count: number;
  /** Radius of the middle of the air gap, in mm. */
  gap_radius_mm: number;
  rotor_inertia_kg_m2: number;
  phase_current_rms_A: number;
  avg_torque_Nm: number;
  Kt_Nm_per_A_rms: number;
  /** Copper heat with the winding at 20 °C. */
  copper_heat_W: number | null;
  Km_Nm_per_sqrt_W: number | null;
  phase_resistance_ohm: number | null;
  total_slot_area_mm2: number | null;
  copper_mass_kg: number | null;
  gap_field_T: number | null;
  back_iron_field_T: number | null;
  /** With a fan, at the winding's limit: the heat the motor sheds. */
  heat_shed_W: number | null;
  /** The temperature of the part the stator's heat leaves through: housing or mount. */
  stator_sink_C: number | null;
  field_line_frames: Array<{
    angle_deg: number;
    field_frame_artifact: { artifact_id: string };
  }>;
}

/** Lesson 19 — one rotor in the 12-slot stator: its pole count and magnet width in percent. */
export interface CoggingRequest {
  poles: number;
  arc: number;
}

/** Lesson 19 — the torque a rotor makes with no current, over one notch. */
export interface CoggingLessonData {
  schema_version: string;
  slot_count: number;
  pole_count: number;
  magnet_arc_pct: number;
  /** The rotor angle after which the curve repeats, in shaft degrees. */
  notch_mech_deg: number;
  notch_elec_deg: number;
  notches_per_turn: number;
  /** Magnets that reach a slot at the same moment. */
  magnets_in_step: number;
  peak_to_peak_Nm: number;
  max_Nm: number;
  min_Nm: number;
  /** The curve over one notch; the last point repeats the first. */
  mech_angle_deg: number[];
  torque_Nm: number[];
}

/** Lesson 19 — how the 8-pole rotor's magnets are skewed when it is driven. */
export type SkewLoadName = 'none' | 'half' | 'full' | 'stepped';

/** Lesson 19 — the 8-pole motor's torque under load with its magnets skewed, over one notch. */
export interface SkewLoadLessonData {
  schema_version: string;
  skew: SkewLoadName;
  pole_count: number;
  copper_heat_W: number;
  /** Straight slices the skewed rotor was solved as, each at its own current angle. */
  slice_count: number;
  slice_offsets_mech_deg: number[];
  avg_torque_Nm: number;
  peak_to_peak_Nm: number;
  /** The torque over one notch; the last point repeats the first of the next notch. */
  mech_angle_deg: number[];
  torque_Nm: number[];
}

/** Lesson 20 — one torque-speed curve: the torque the motor can give at each speed, at one current. */
export interface SpeedGearCurve {
  phase_current_rms_A: number;
  speed_rpm: number[];
  torque_Nm: number[];
  power_W: number[];
  /** The speed up to which the full torque is held: the corner. */
  base_speed_rpm: number;
  /** The speed at which the torque is gone, or the end of the sweep. */
  max_speed_rpm: number;
  peak_power_W: number;
  stall_torque_Nm: number;
}

/** Lesson 20 — the motor's all-day and burst torque at every speed, on one battery. */
export interface SpeedGearLessonData {
  schema_version: string;
  bus_V: number;
  slot_count: number;
  pole_count: number;
  continuous: SpeedGearCurve;
  peak: SpeedGearCurve;
  phase_resistance_ohm: number;
  rotor_inertia_kg_m2: number;
}

/** Lesson 21 — the motor's copper heat, iron heat and efficiency at every torque and speed, on 48 V. */
export interface LossesLessonData {
  schema_version: string;
  bus_V: number;
  slot_count: number;
  pole_count: number;
  /** The grid: one row of each matrix for each torque, one column for each speed. */
  speed_rpm: number[];
  torque_Nm: number[];
  /** Null marks a point the motor cannot reach on this battery. */
  efficiency_pct: Array<Array<number | null>>;
  copper_loss_W: Array<Array<number | null>>;
  iron_loss_W: Array<Array<number | null>>;
  continuous: SpeedGearCurve;
  phase_resistance_ohm: number;
  Km_Nm_per_sqrt_W: number | null;
}

/** Lesson 22 — one candidate motor, solved at the current it can take all day in still air. */
export interface ArmJointMotor {
  stack_mm: number;
  turns: number;
  all_day_current_rms_A: number;
  all_day_torque_Nm: number;
  Kt_Nm_per_A_rms: number;
  phase_resistance_ohm: number;
  /** Torque for the heat, with the winding at 20 °C. */
  Km_Nm_per_sqrt_W: number | null;
  /** The heat the motor sheds at its limit, with the winding hot. */
  all_day_heat_W: number | null;
  housing_C: number | null;
  rotor_inertia_kg_m2: number;
}

export interface ArmJointMotorsData {
  schema_version: string;
  slot_count: number;
  pole_count: number;
  outer_diameter_mm: number;
  motors: ArmJointMotor[];
}

/** Lesson 22 — one design's torque-speed curves and losses, on a 24 V supply behind a current-limited controller. */
export interface ArmJointDesignData {
  schema_version: string;
  stack_mm: number;
  turns: number;
  bus_V: number;
  controller_current_rms_A: number;
  /** What the winding can take all day in still air; the controller may allow less. */
  thermal_current_rms_A: number;
  continuous: SpeedGearCurve;
  peak: SpeedGearCurve;
  /** The grid: one row of each matrix for each torque, one column for each speed. */
  speed_rpm: number[];
  torque_Nm: number[];
  /** Null marks a point the motor cannot reach on this supply and controller. */
  efficiency_pct: Array<Array<number | null>>;
  copper_loss_W: Array<Array<number | null>>;
  iron_loss_W: Array<Array<number | null>>;
  phase_resistance_ohm: number;
  Kt_Nm_per_A_rms: number;
  Km_Nm_per_sqrt_W: number | null;
  rotor_inertia_kg_m2: number;
}

export interface MotorConstantsLessonData {
  schema_version: string;
  motor: MotorConstantsMotor;
  turns_per_coil: number | null;
  pole_count: number | null;
  slot_count: number | null;
  /** One entry per rotor position; the field itself is fetched by artifact id. */
  field_line_frames: Array<{
    angle_deg: number;
    field_frame_artifact: { artifact_id: string };
  }>;
  phase_current_rms_A: number;
  reference_speed_rpm: number;
  back_emf: {
    electrical_angle_deg: number[];
    phase_a_V: number[];
    phase_b_V: number[];
    phase_c_V: number[];
  } | null;
  back_emf_line_line_rms_V: number | null;
  Ke_V_per_krpm: number | null;
  Kv_rpm_per_V: number | null;
  avg_torque_Nm: number | null;
  Kt_Nm_per_A_rms: number | null;
  torque_waveform: TorqueWaveformData | null;
}
