/**
 * Shared 2p/6s surface permanent-magnet (SPM) tutorial machine builder.
 *
 * Matches backend `_lesson_one_tutorial_config()` millimeter for millimeter so
 * both Lesson 8 (Design & Solve) and Lesson 9 (BEMF & Voltage Headroom) render
 * the exact same real 2D `MotorCanvas` and 3D `PublicMotor3D` machine at 60 fps
 * with zero network latency.
 */
import { deriveStatorSectionWidths } from '../../public/dimensionAnnotations';
import { DEFAULT_CONFIG } from '../../public/model';
import type {
  GeometryPreview,
  MotorConfig,
  PreviewRegion,
  PublicWindingCoil,
  PublicWindingSlot,
} from '../../public/model';
import type { PublicCanvasOverlays } from '../../public/MotorCanvas';
import { shoeShoulderFraction } from '../../public/stator3dRadii';
import {
  LESSON_TWO_SHAFT_RADIUS_MM,
  type MagneticCircuitDesignSettings,
} from './magneticCircuit';

export const LESSON_EIGHT_TOOTH_SHOE = { heightMm: 2.5, overhangMm: 1.5 } as const;

/** The solver winds this motor full-pitch, one phase per slot, 36 turns a coil, as Design does. */
export const LESSON_NINE_WINDING = { layers: 1, turnsPerCoil: 36 } as const;

export const LESSON_NINE_WINDING_LAYOUT: PublicWindingSlot[] = [
  { slot_index: 0, phase: 'A', direction: 'in', layer: 1 },
  { slot_index: 1, phase: 'C', direction: 'out', layer: 1 },
  { slot_index: 2, phase: 'B', direction: 'in', layer: 1 },
  { slot_index: 3, phase: 'A', direction: 'out', layer: 1 },
  { slot_index: 4, phase: 'C', direction: 'in', layer: 1 },
  { slot_index: 5, phase: 'B', direction: 'out', layer: 1 },
];

export const LESSON_NINE_WINDING_COILS: PublicWindingCoil[] = [
  { coil_index: 0, phase: 'A', polarity: 1, slot_in: 0, slot_out: 1, tooth_wound: true, layer: 1 },
  { coil_index: 1, phase: 'C', polarity: -1, slot_in: 1, slot_out: 2, tooth_wound: true, layer: 1 },
  { coil_index: 2, phase: 'B', polarity: 1, slot_in: 2, slot_out: 3, tooth_wound: true, layer: 1 },
  { coil_index: 3, phase: 'A', polarity: -1, slot_in: 3, slot_out: 4, tooth_wound: true, layer: 1 },
  { coil_index: 4, phase: 'C', polarity: 1, slot_in: 4, slot_out: 5, tooth_wound: true, layer: 1 },
  { coil_index: 5, phase: 'B', polarity: -1, slot_in: 5, slot_out: 0, tooth_wound: true, layer: 1 },
];

const LESSON_NINE_SLOT_FILL: Record<'A' | 'B' | 'C', { in: string; out: string }> = {
  A: { in: '#F0A030', out: '#A87020' },
  B: { in: '#34D399', out: '#24956B' },
  C: { in: '#A78BFA', out: '#7A60C4' },
};

export const MOTOR_OVERLAY_OPTIONS: Array<[keyof PublicCanvasOverlays, string, string]> = [
  ['dimensions', 'Dims', 'dimensions'],
  ['slots', 'Slots', 'slot numbers'],
  ['teeth', 'Tooth', 'tooth numbers'],
  ['windings', 'Winding', 'winding labels (A+, A-)'],
];

function polarPt(radius: number, angleRad: number): [number, number] {
  return [radius * Math.cos(angleRad), radius * Math.sin(angleRad)];
}

function arcPts(
  radius: number,
  startRad: number,
  endRad: number,
  segments: number,
  includeStart = true,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = includeStart ? 0 : 1; i <= segments; i += 1) {
    const t = i / segments;
    pts.push(polarPt(radius, startRad + (endRad - startRad) * t));
  }
  return pts;
}

function annularLoopRegion(
  regionType: string,
  label: string,
  fill: string,
  innerRadius: number,
  outerRadius: number,
  segments = 96,
): PreviewRegion {
  const outer = arcPts(outerRadius, 0, Math.PI * 2, segments, true);
  const inner = arcPts(innerRadius, Math.PI * 2, 0, segments, true);
  return {
    region_type: regionType,
    label,
    fill,
    points: [...outer, ...inner],
    loops: [outer, inner],
  };
}

function annularSectorLoop(
  innerRadius: number,
  outerRadius: number,
  startRad: number,
  endRad: number,
  segments = 36,
): Array<[number, number]> {
  const outer = arcPts(outerRadius, startRad, endRad, segments, true);
  const inner = arcPts(innerRadius, endRad, startRad, segments, true);
  return [...outer, ...inner, outer[0]];
}

/**
 * Exact client-side GeometryPreview for the 2p/6s tutorial machine matching
 * backend `generate_preview(_lesson_one_tutorial_config())` millimeter for
 * millimeter so both 2D `MotorCanvas` and 3D `PublicMotor3D` render live at
 * 60 fps as geometry sliders move, with zero network latency.
 */
export function buildLessonNineGeometryPreview(config: MotorConfig): GeometryPreview {
  const statorOuterR = config.stator.OD_mm / 2;
  const statorInnerR = config.stator.ID_mm / 2;
  const yokeInnerR = statorOuterR - config.stator.yoke_thickness_mm;
  const slotCount = config.stator.slot_count;
  const slotPitch = (Math.PI * 2) / slotCount;
  const statorWidths = deriveStatorSectionWidths(config);

  const toothTipHalf = Math.min(slotPitch * 0.499, statorWidths.boreToothWidthMm / statorInnerR / 2);
  const toothYokeHalf = Math.min(slotPitch * 0.499, statorWidths.toothWidthAtYokeMm / yokeInnerR / 2);
  const shoeHeight = config.stator.tooth_shoe_enabled
    ? Math.max(0.5, config.stator.tooth_shoe_height_mm ?? LESSON_EIGHT_TOOTH_SHOE.heightMm)
    : 0;
  const shoulderR = Math.min(statorInnerR + shoeHeight, yokeInnerR - 0.1);
  const shoeOverhang = config.stator.tooth_shoe_enabled
    ? Math.max(0, config.stator.tooth_shoe_overhang_mm ?? LESSON_EIGHT_TOOTH_SHOE.overhangMm)
    : 0;
  const bodyToothWidthAtBore = Math.max(0, statorWidths.boreToothWidthMm - 2 * shoeOverhang);
  const bodyHalfInner = Math.min(slotPitch * 0.499, bodyToothWidthAtBore / statorInnerR / 2);
  const shoulderFraction = shoeShoulderFraction(statorInnerR, shoulderR, yokeInnerR);
  const toothShoulderHalf = bodyHalfInner + (toothYokeHalf - bodyHalfInner) * shoulderFraction;

  const slotMouthHalf = slotPitch / 2 - toothTipHalf;
  const slotShoulderHalf = slotPitch / 2 - toothShoulderHalf;
  const slotYokeHalf = slotPitch / 2 - toothYokeHalf;

  const rotorInnerR = (config.rotor.ID_mm ?? LESSON_TWO_SHAFT_RADIUS_MM * 2) / 2;
  const rotorCoreOuterR = config.rotor.OD_mm / 2;
  const magnetOuterR = rotorCoreOuterR + config.rotor.magnet_thickness_mm;
  const airgapMm = Math.max(0.1, statorInnerR - magnetOuterR);
  const embrace = config.rotor.magnet_embrace ?? 0.74;
  const magnetHalfAngle = (Math.PI / 2) * embrace;
  const interPoleHalfAngle = Math.max(0.02, Math.PI / 2 - magnetHalfAngle);

  const regions: PreviewRegion[] = [];

  // Stator yoke ring
  regions.push(annularLoopRegion('stator_yoke', 'Stator Yoke', '#8A9BAD', yokeInnerR, statorOuterR));

  // 6 shoed stator teeth centered at (i + 0.5) * slotPitch
  for (let i = 0; i < slotCount; i += 1) {
    const center = (i + 0.5) * slotPitch;
    const boreArc = arcPts(statorInnerR, center - toothTipHalf, center + toothTipHalf, 16, true);
    const yokeArc = arcPts(yokeInnerR, center + toothYokeHalf, center - toothYokeHalf, 16, true);
    const pts: Array<[number, number]> = [
      ...boreArc,
      polarPt(shoulderR, center + toothTipHalf),
      polarPt(shoulderR, center + toothShoulderHalf),
      ...yokeArc,
      polarPt(shoulderR, center - toothShoulderHalf),
      polarPt(shoulderR, center - toothTipHalf),
      boreArc[0],
    ];
    regions.push({
      region_type: 'stator_tooth',
      label: `Tooth ${i}`,
      fill: '#7B8C9D',
      points: pts,
      loops: [pts],
    });
  }

  // 6 slot windings tucked behind the semi-closed tooth shoes
  for (const side of LESSON_NINE_WINDING_LAYOUT) {
    const center = side.slot_index * slotPitch;
    const sign = side.direction === 'in' ? '+' : '−';
    const boreArc = arcPts(statorInnerR, center - slotMouthHalf, center + slotMouthHalf, 12, true);
    const yokeArc = arcPts(yokeInnerR, center + slotYokeHalf, center - slotYokeHalf, 16, true);
    const pts: Array<[number, number]> = [
      ...boreArc,
      polarPt(shoulderR, center + slotMouthHalf),
      polarPt(shoulderR, center + slotShoulderHalf),
      ...yokeArc,
      polarPt(shoulderR, center - slotShoulderHalf),
      polarPt(shoulderR, center - slotMouthHalf),
      boreArc[0],
    ];
    regions.push({
      region_type: `slot_${side.slot_index + 1}_(${side.phase.toLowerCase()}${sign})`,
      label: `Slot ${side.slot_index + 1} (${side.phase}${sign})`,
      fill: LESSON_NINE_SLOT_FILL[side.phase][side.direction],
      points: pts,
      loops: [pts],
    });
  }

  // Glowing airgap clearance ring
  regions.push(annularLoopRegion('airgap', 'Airgap', 'none', magnetOuterR, statorInnerR));

  // Rotor core + shaft
  regions.push(annularLoopRegion('rotor_core', 'Rotor Core', '#4A5568', rotorInnerR, rotorCoreOuterR));
  const shaftPts = arcPts(rotorInnerR, 0, Math.PI * 2, 64, true);
  regions.push({
    region_type: 'shaft',
    label: 'Shaft',
    fill: '#2D3748',
    points: shaftPts,
    loops: [shaftPts],
  });

  // Inter-pole air wedges between N and S magnets
  for (let idx = 0; idx < 2; idx += 1) {
    const center = Math.PI / 2 + idx * Math.PI;
    const pts = annularSectorLoop(rotorCoreOuterR, magnetOuterR, center - interPoleHalfAngle, center + interPoleHalfAngle, 18);
    regions.push({
      region_type: `spm_inter_pole_air_${idx}`,
      label: `Inter-pole air ${idx}`,
      fill: '#111827',
      points: pts,
      loops: [pts],
    });
  }

  // N (0°) and S (180°) surface permanent magnets
  const northPts = annularSectorLoop(rotorCoreOuterR, magnetOuterR, -magnetHalfAngle, magnetHalfAngle, 48);
  regions.push({
    region_type: 'magnet_n_0',
    label: 'Magnet N 0',
    fill: '#E53E3E',
    points: northPts,
    loops: [northPts],
  });
  const southPts = annularSectorLoop(rotorCoreOuterR, magnetOuterR, Math.PI - magnetHalfAngle, Math.PI + magnetHalfAngle, 48);
  regions.push({
    region_type: 'magnet_s_1',
    label: 'Magnet S 1',
    fill: '#3182CE',
    points: southPts,
    loops: [southPts],
  });

  // Winding direction symbols (⊙ / ⊗) snapped into each slot by MotorCanvas
  const symbolCenterR = (shoulderR + yokeInnerR) / 2;
  const symbolRadius = 3.2;
  for (const side of LESSON_NINE_WINDING_LAYOUT) {
    const angle = side.slot_index * slotPitch;
    const [cx, cy] = polarPt(symbolCenterR, angle);
    const sign = side.direction === 'in' ? '+' : '−';
    const symbolPts: Array<[number, number]> = [];
    for (let k = 0; k <= 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      symbolPts.push([cx + Math.cos(a) * symbolRadius, cy + Math.sin(a) * symbolRadius]);
    }
    regions.push({
      region_type: 'winding_symbol',
      label: `${side.phase}${sign} (${side.direction})`,
      fill: '#FFFFFF',
      points: symbolPts,
    });
  }

  return {
    regions,
    winding_layout: LESSON_NINE_WINDING_LAYOUT,
    winding_coils: LESSON_NINE_WINDING_COILS,
    metadata: {
      topology: 'SPM',
      pole_count: 2,
      slot_count: slotCount,
      stator_od_mm: config.stator.OD_mm,
      stator_id_mm: config.stator.ID_mm,
      rotor_od_mm: config.rotor.OD_mm,
      rotor_id_mm: config.rotor.ID_mm ?? LESSON_TWO_SHAFT_RADIUS_MM * 2,
      airgap_mm: airgapMm,
      bore_tooth_width_mm: statorWidths.boreToothWidthMm,
      tooth_width_at_yoke_mm: statorWidths.toothWidthAtYokeMm,
      phase_axis_offset_elec_deg: 0,
      phase_current_convention: 'q_axis',
    },
    validation_errors: [],
    generation_time_ms: 0,
  };
}

export function lessonNineMotorConfig(
  designSettings: MagneticCircuitDesignSettings,
  currentMagnitude: number,
  turnsPerCoil: number = LESSON_NINE_WINDING.turnsPerCoil,
  toothShoeEnabled = true,
): MotorConfig {
  // The motor the solver meshes (backend _lesson_one_tutorial_config), so the 3D
  // machine has the same slots, teeth and turns as the 2D one.
  const statorBoreMm = 74;
  const magnetOuterRadiusMm = statorBoreMm / 2 - designSettings.airgapMm;
  const magnetInnerRadiusMm = magnetOuterRadiusMm - designSettings.magnetThicknessMm;
  const embrace = designSettings.magnetArcPct / 100;
  return {
    ...DEFAULT_CONFIG,
    stator: {
      ...DEFAULT_CONFIG.stator,
      OD_mm: 120,
      ID_mm: statorBoreMm,
      stack_length_mm: 40,
      slot_count: 6,
      slot_opening_mm: 12,
      tooth_width_mm: 16,
      yoke_thickness_mm: 12,
      tooth_shoe_enabled: toothShoeEnabled,
      tooth_shoe_height_mm: toothShoeEnabled ? LESSON_EIGHT_TOOTH_SHOE.heightMm : 0,
      tooth_shoe_overhang_mm: toothShoeEnabled ? LESSON_EIGHT_TOOTH_SHOE.overhangMm : 0,
    },
    rotor: {
      ...DEFAULT_CONFIG.rotor,
      OD_mm: magnetInnerRadiusMm * 2,
      ID_mm: 18,
      pole_count: 2,
      magnet_thickness_mm: designSettings.magnetThicknessMm,
      magnet_width_mm: ((magnetInnerRadiusMm + magnetOuterRadiusMm) / 2) * Math.PI * embrace,
      magnet_embrace: embrace,
    },
    winding: {
      ...DEFAULT_CONFIG.winding,
      type: 'concentrated',
      turns_per_coil: Math.max(6, Math.round(turnsPerCoil)),
      layers: 1,
      parallel_paths: 1,
    },
    solve_params: {
      ...DEFAULT_CONFIG.solve_params,
      current_amplitude_A: currentMagnitude,
      current_angle_deg: 0,
    },
  };
}
