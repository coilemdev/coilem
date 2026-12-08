import React from 'react';
import { CoilFieldView } from './CoilFieldView';
import type { FieldProbeReading } from './FieldTools';
import { FluxWindow3D } from './FluxWindow3D';
import { MetricBar, MetricGrid, PresetRow, ProbeReadoutCard } from './foundationsShared';
import { LessonChoices, LessonDock, LessonQuestion, LessonSegmented } from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import { StepLessonFrame, predictionHint, restartable } from './lab/StepLesson';
import type { LessonStep, StepLessonProps } from './lab/StepLesson';
import { oneOf, useLessonSessionState } from './lessonSession';
import type { CoilFieldData } from './lessonSolveTypes';
import {
  APPLE_MASS_G,
  APPLE_WEIGHT_N,
  CORRECT_AREA_PREDICTION,
  CORRECT_CORE_PREDICTION,
  CORRECT_EARTH_PREDICTION,
  CORRECT_FORCE_PREDICTION,
  CORRECT_MMF_PREDICTION,
  CORRECT_TOOTH_PREDICTION,
  CORRECT_VOLT_PREDICTION,
  FIELD_SCALE,
  MU_0,
  STEEL_SATURATION_T,
  coreFluxDensityT,
  fieldScalePosition,
  fieldStrengthAPerM,
  formatField,
  formatFlux,
  inducedVolts,
  magnetomotiveForceAt,
  windowFluxWb,
  wireForceN,
  type AreaPrediction,
  type CoreMaterial,
  type CorePrediction,
  type EarthPrediction,
  type ForcePrediction,
  type MmfPrediction,
  type ToothPrediction,
  type VoltPrediction,
} from './unitsLab';
import './learning.css';
import './maxwell.css';
import './units-primer.css';

/**
 * Chapter 0 · Lesson 0.5 — What is a Tesla?
 *
 * 7 crisp interactive steps in the shared LessonLab Charcoal + Amber shell:
 *   1. Tesla   — Wire push F = B·I·L (1 T · 1 A · 1 m = 1 N ≈ 1 apple)
 *   2. Scale   — Interactive log field scale (10 µT Earth → 3 T MRI)
 *   3. MMF     — Real 2D FEA straight solenoid (10×4 A vs 40×1 A = identical)
 *   4. H & B   — Wound ring + live B-H curve (Air vs Steel & saturation)
 *   5. Weber   — Flux Φ = B·A·cos(θ) on real 2D airgap FEA + 3D lattice window
 *   6. Volts   — 1 Wb pulled in 1 s = 1 V animated voltmeter bench
 *   7. Check   — Motor tooth flux check + interactive 6-link unit chain diagram
 */

const LESSON_ID = 'field-units';
type StepId = 'force' | 'scale' | 'mmf' | 'drive' | 'flux' | 'volts' | 'check';
const STEP_ORDER: readonly StepId[] = ['force', 'scale', 'mmf', 'drive', 'flux', 'volts', 'check'];

const MMF_PRESETS = { a: { turns: 10, currentA: 4 }, b: { turns: 40, currentA: 1 } } as const;

type ChainLinkId = 'mmf' | 'h' | 'b' | 'flux' | 'path' | 'volts';
const CHAIN_LINKS: ReadonlyArray<{ id: ChainLinkId; title: string; detail: string; formula: string; where: string }> = [
  { id: 'mmf', title: 'MMF', detail: 'Current × turns threading the path.', formula: 'MMF = N · I  (A·turns)', where: 'In the drive coil' },
  { id: 'h', title: 'Drive H', detail: 'MMF spread per meter along the loop.', formula: 'H = MMF / ℓ  (A/m)', where: 'Along the dashed path' },
  { id: 'b', title: 'Flux Density B', detail: 'Material response: steel amplifies H by ~4,000× until saturation.', formula: 'B = μ · H  (T)', where: 'Inside the steel core' },
  { id: 'flux', title: 'Flux Φ', detail: 'Total field piercing a cross-section.', formula: 'Φ = B · A  (Wb = T·m²)', where: 'Across the emerald cut' },
  { id: 'path', title: 'Circuit ℛ', detail: 'Magnetic Ohm’s law: push divided by reluctance.', formula: 'Φ = MMF / ℛ  (A/Wb)', where: 'Around the full ring' },
  { id: 'volts', title: 'Volts V', detail: 'Changing flux through a winding induces EMF.', formula: 'V = N · ΔΦ / Δt  (Wb/s)', where: 'On the pickup coil meter' },
];

/** Step 1: Wire across B-field (Charcoal + Copper + Amber force vector + apples). */
function ForcePicture({ fieldT, currentA, lengthM, revealed }: { fieldT: number; currentA: number; lengthM: number; revealed: boolean }) {
  const force = wireForceN(fieldT, currentA, lengthM);
  const wireHalf = 66 + lengthM * 68;
  const arrow = revealed && force > 0 ? Math.min(138, 28 + force * 16) : 0;
  const apples = Math.min(12, Math.round(force / APPLE_WEIGHT_N));
  const crosses: Array<[number, number]> = [];
  const spacing = fieldT > 0 ? Math.max(30, 68 - fieldT * 18) : 0;
  if (spacing > 0) {
    for (let x = 68; x <= 532; x += spacing) {
      for (let y = 54; y <= 278; y += spacing) crosses.push([x, y]);
    }
  }

  return (
    <svg
      className="units-primer-svg"
      viewBox="0 0 600 364"
      role="img"
      aria-label={`A wire ${lengthM.toFixed(1)} meters long carrying ${currentA.toFixed(1)} amperes across a ${fieldT.toFixed(1)} tesla field`}
    >
      <text className="units-primer-caption" x="300" y="24" textAnchor="middle">
        Magnetic field B points into screen (×) · {formatField(fieldT)}
      </text>
      {crosses.map(([x, y]) => (
        <g key={`${x}-${y}`} className="units-primer-field-mark" transform={`translate(${x} ${y})`}>
          <line x1="-4" y1="-4" x2="4" y2="4" />
          <line x1="-4" y1="4" x2="4" y2="-4" />
        </g>
      ))}

      {/* Copper conductor */}
      <line className="units-primer-wire-glow" x1={300 - wireHalf} y1="204" x2={300 + wireHalf} y2="204" />
      <line className="units-primer-wire" x1={300 - wireHalf} y1="204" x2={300 + wireHalf} y2="204" />
      <text className="units-primer-wire-label" x="300" y="232" textAnchor="middle">
        Copper wire · L = {lengthM.toFixed(1)} m · I = {currentA.toFixed(1)} A →
      </text>

      {/* Lorentz Force Arrow */}
      {arrow > 0 ? (
        <g className="units-primer-force">
          <line x1="300" y1="194" x2="300" y2={194 - arrow} />
          <path d={`M 300 ${180 - arrow} l -9 16 h 18 Z`} />
          <text x="318" y={196 - arrow / 2}>F = {force.toFixed(2)} N</text>
        </g>
      ) : null}

      {/* Tactile Weight Reference (Apples) */}
      {revealed ? (
        <g className="units-primer-apples">
          <line className="units-primer-rule" x1="54" y1="266" x2="546" y2="266" />
          {Array.from({ length: apples }, (_, index) => {
            const totalW = Math.max(0, (apples - 1) * 34);
            const x = 300 - totalW / 2 + index * 34;
            return (
              <g key={index} transform={`translate(${x} 302)`}>
                <circle r="12" />
                <path d="M 0 -12 q 4 -8 9 -7" />
              </g>
            );
          })}
          <text x="300" y="344" textAnchor="middle">
            {force < 0.05
              ? 'Less than a grape (< 0.05 N)'
              : Math.abs(force - APPLE_WEIGHT_N) < 0.05
                ? `Weight of 1 small apple (${APPLE_MASS_G} g = 1 N)`
                : `Weight of ${force / APPLE_WEIGHT_N < 10 ? (force / APPLE_WEIGHT_N).toFixed(1) : Math.round(force / APPLE_WEIGHT_N)} small apples (${APPLE_MASS_G} g each)`}
          </text>
        </g>
      ) : (
        <text className="units-primer-caption" x="300" y="316" textAnchor="middle">
          Predict the push, then switch the 1 A current on.
        </text>
      )}
    </svg>
  );
}

/** Step 2: Interactive logarithmic field scale from 10 µT to 10 T. */
function ScalePicture({
  revealed,
  selectedId,
  onSelect,
}: {
  revealed: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const x = (fieldT: number) => 56 + fieldScalePosition(fieldT) * 488;
  return (
    <svg className="units-primer-svg" viewBox="0 0 600 364" role="img" aria-label="Logarithmic magnetic field scale from 10 µT to 10 T">
      <text className="units-primer-caption" x="300" y="24" textAnchor="middle">
        {revealed ? 'Click any benchmark to compare its field strength' : 'Each tick to the right is 10× stronger'}
      </text>
      <line className="units-primer-axis" x1="56" y1="302" x2="544" y2="302" />
      {[1e-5, 1e-4, 1e-3, 1e-2, 0.1, 1, 10].map((tick) => (
        <g key={tick}>
          <line className="units-primer-axis" x1={x(tick)} y1="296" x2={x(tick)} y2="308" />
          <text className="units-primer-tick" x={x(tick)} y="328" textAnchor="middle">
            {formatField(tick).replace('.00', '').replace('.0', '')}
          </text>
        </g>
      ))}
      <text className="units-primer-tick" x="300" y="352" textAnchor="middle">Logarithmic scale · 6 orders of magnitude (10 µT → 10 T)</text>

      {FIELD_SCALE.map((item, index) => {
        const shown = revealed || item.id === 'lesson-magnet';
        const active = revealed && item.id === selectedId;
        const y = 262 - index * 40;
        const alignEnd = index >= 2;
        return (
          <g
            key={item.id}
            className={`units-primer-scale-item${item.id === 'lesson-magnet' ? ' is-lesson' : ''}${active ? ' is-active' : ''}${shown ? '' : ' is-hidden'}`}
            role={shown ? 'button' : undefined}
            tabIndex={shown ? 0 : undefined}
            onClick={shown ? () => onSelect(item.id) : undefined}
            onKeyDown={shown ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(item.id); } } : undefined}
            style={{ cursor: shown ? 'pointer' : 'default' }}
          >
            <line x1={x(item.fieldT)} y1={y + 8} x2={x(item.fieldT)} y2="302" />
            {active ? <circle className="is-halo" cx={x(item.fieldT)} cy={y} r="12" /> : null}
            <circle cx={x(item.fieldT)} cy={y} r={active ? 7.5 : 5.5} />
            <text x={x(item.fieldT) + (alignEnd ? -14 : 14)} y={y + 4} textAnchor={alignEnd ? 'end' : 'start'}>
              {shown ? `${item.label} · ${formatField(item.fieldT)}` : '?'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Step 4: Wound toroid ring + live B-H curve (Air vs Steel saturation). */
function DrivePicture({ ampereTurns, pathM, core, revealed }: { ampereTurns: number; pathM: number; core: CoreMaterial; revealed: boolean }) {
  const h = fieldStrengthAPerM(ampereTurns, pathM);
  const b = coreFluxDensityT(h, core);
  const rings = revealed ? Math.max(b > 0 ? 1 : 0, Math.min(7, Math.round(1 + b * 3.6))) : 0;
  const RING_CX = 166;
  const RING_CY = 172;
  const TURN_REACH = 19;
  const ringRadius = 36 + ((pathM - 0.1) / 0.4) * 72;
  const turnAngles = Array.from({ length: 9 }, (_, index) => 180 + ((index - 4) * 11 * 180) / (Math.PI * ringRadius));
  const H_MAX = 2_000;
  const chart = { x: 350, y: 66, w: 220, h: 214 };
  const cx = (value: number) => chart.x + (Math.min(value, H_MAX) / H_MAX) * chart.w;
  const cy = (value: number) => chart.y + chart.h - (Math.min(value, 2) / 2) * chart.h;
  const curve = (material: CoreMaterial) => Array.from({ length: 61 }, (_, index) => {
    const value = (index / 60) * H_MAX;
    return `${index === 0 ? 'M' : 'L'} ${cx(value).toFixed(1)} ${cy(coreFluxDensityT(value, material)).toFixed(1)}`;
  }).join(' ');

  return (
    <svg className="units-primer-svg" viewBox="0 0 600 364" role="img" aria-label={`A ${core} ring with drive H = ${h.toFixed(0)} A/m`}>
      {turnAngles.map((angle) => (
        <path
          key={`back-${angle}`}
          className="units-primer-turn is-back"
          transform={`translate(${RING_CX} ${RING_CY}) rotate(${angle})`}
          d={`M ${ringRadius - TURN_REACH} 0 A ${TURN_REACH} 5 0 0 0 ${ringRadius + TURN_REACH} 0`}
        />
      ))}
      <circle className={`units-primer-core is-${core}`} cx={RING_CX} cy={RING_CY} r={ringRadius} />
      {Array.from({ length: rings }, (_, index) => (
        <circle
          key={index}
          className="units-primer-core-flux"
          cx={RING_CX}
          cy={RING_CY}
          r={ringRadius - 9 + index * 3}
          style={{ opacity: Math.min(1, 0.35 + b * 0.4) }}
        />
      ))}
      {turnAngles.map((angle) => (
        <path
          key={`front-${angle}`}
          className="units-primer-turn"
          transform={`translate(${RING_CX} ${RING_CY}) rotate(${angle})`}
          d={`M ${ringRadius - TURN_REACH} 0 A ${TURN_REACH} 5 0 0 1 ${ringRadius + TURN_REACH} 0`}
        />
      ))}
      <text className="units-primer-caption" x={RING_CX} y="24" textAnchor="middle">
        {core === 'steel' ? 'Electrical steel core' : 'Air core (empty ring)'} · ℓ = {(pathM * 100).toFixed(0)} cm
      </text>
      <text className="units-primer-tick" x={RING_CX} y="320" textAnchor="middle">Coil MMF = {ampereTurns.toFixed(0)} A·turns</text>
      <text className="units-primer-drive-h" x={RING_CX - 68} y="346" textAnchor="middle">H = {h.toFixed(0)} A/m</text>
      <text className="units-primer-drive-b" x={RING_CX + 68} y="346" textAnchor="middle">{revealed ? `B = ${formatField(b)}` : 'B = ?'}</text>

      {/* B-H curve plot */}
      <line className="units-primer-axis" x1={chart.x} y1={chart.y + chart.h} x2={chart.x + chart.w} y2={chart.y + chart.h} />
      <line className="units-primer-axis" x1={chart.x} y1={chart.y} x2={chart.x} y2={chart.y + chart.h} />
      <line className="units-primer-rule" x1={chart.x} y1={cy(STEEL_SATURATION_T)} x2={chart.x + chart.w} y2={cy(STEEL_SATURATION_T)} strokeDasharray="4 4" />
      <text className="units-primer-tick" x={chart.x + chart.w} y={chart.y + chart.h + 18} textAnchor="end">Drive H (A/m) → 2,000</text>
      <text className="units-primer-tick" x={chart.x + 6} y={chart.y - 10}>Flux density B (T) ↑ 2.0</text>

      {revealed ? (
        <>
          <path className="units-primer-bh is-steel" d={curve('steel')} />
          <path className="units-primer-bh is-air" d={curve('air')} />
          <text className="units-primer-bh-label is-steel" x={chart.x + chart.w - 4} y={cy(STEEL_SATURATION_T) - 8} textAnchor="end">Steel (~1.6 T knee)</text>
          <text className="units-primer-bh-label is-air" x={chart.x + chart.w - 4} y={cy(coreFluxDensityT(H_MAX, 'air')) - 8} textAnchor="end">Air (μ₀ H)</text>
          <line className="units-primer-bh-guide" x1={cx(h)} y1={chart.y + chart.h} x2={cx(h)} y2={cy(b)} />
          <circle className={`units-primer-bh-point is-${core}`} cx={cx(h)} cy={cy(b)} r="6" />
        </>
      ) : (
        <text className="units-primer-caption" x={chart.x + chart.w / 2} y={chart.y + chart.h / 2} textAnchor="middle">
          Predict, then swap steel in.
        </text>
      )}
    </svg>
  );
}

/** Step 5 (2D slice): Top-down orthographic slice of the exact same 3D uniform-field window. */
function FluxWindow2D({ fieldT, widthM, heightM, tiltDeg }: { fieldT: number; widthM: number; heightM: number; tiltDeg: number }) {
  const cx = 310;
  const cy = 182;
  const pxPerM = 96; // 2.5 m lattice spans 240 px vertically
  const tiltRad = (tiltDeg * Math.PI) / 180;
  const halfLenPx = (widthM / 2) * pxPerM;
  const dx = halfLenPx * Math.sin(tiltRad);
  const dy = halfLenPx * Math.cos(tiltRad);
  const x1 = cx - dx;
  const y1 = cy - dy;
  const x2 = cx + dx;
  const y2 = cy + dy;

  // Match FluxWindow3D's exact 0.25 m lattice (10 rows from -1.125 m to +1.125 m)
  const halfShadowM = (widthM / 2) * Math.abs(Math.cos(tiltRad));
  const effWidthM = widthM * Math.abs(Math.cos(tiltRad));
  const rows: number[] = [];
  for (let z = -1.125; z <= 1.126; z += 0.25) rows.push(z);
  const hitCount = fieldT > 0 ? rows.filter((z) => Math.abs(z) <= halfShadowM + 1e-6).length : 0;
  const fluxWb = windowFluxWb(fieldT, widthM * heightM, tiltDeg);

  // Normal vector n̂ pointing along (cos θ, -sin θ)
  const nx = Math.cos(tiltRad) * 44;
  const ny = -Math.sin(tiltRad) * 44;
  const arcR = 30;
  const arcEndX = cx + arcR * Math.cos(tiltRad);
  const arcEndY = cy - arcR * Math.sin(tiltRad);

  return (
    <svg
      className="units-primer-svg"
      viewBox="0 0 620 368"
      role="img"
      aria-label={`Top-down 2D slice of a ${widthM.toFixed(2)} m wide window tilted ${tiltDeg} degrees in a ${fieldT.toFixed(1)} T uniform field, catching ${fluxWb.toFixed(2)} Wb`}
    >
      <text className="units-primer-caption" x="310" y="24" textAnchor="middle">
        Top-down 2D slice · Uniform field B = {formatField(fieldT)} → · Depth into screen = {heightM.toFixed(2)} m
      </text>

      {/* Effective projected capture band W·cos(θ) */}
      {effWidthM > 0.02 && fieldT > 0 ? (
        <rect
          className="units-primer-shadow-band"
          x="74"
          y={cy - halfShadowM * pxPerM}
          width="472"
          height={effWidthM * pxPerM}
          rx="4"
        />
      ) : null}

      {/* Uniform parallel field arrows (exact 1:1 with 3D lattice rows) */}
      {rows.map((zM, idx) => {
        const y = cy + zM * pxPerM;
        const through = fieldT > 0 && Math.abs(zM) <= halfShadowM + 1e-6;
        return (
          <g key={idx} className={`units-primer-2d-arrow${through ? ' is-hit' : ''}`} style={{ opacity: fieldT <= 0 ? 0.12 : through ? Math.min(1, 0.55 + fieldT * 0.35) : 0.25 }}>
            <line x1="74" y1={y} x2="538" y2={y} />
            <path d={`M 546 ${y} l -10 -4.2 v 8.4 Z`} />
          </g>
        );
      })}

      {/* Effective shadow projection bracket on the left */}
      <g className="units-primer-shadow-measure">
        {effWidthM > 0.04 ? (
          <>
            <line x1="56" y1={cy - halfShadowM * pxPerM} x2="56" y2={cy + halfShadowM * pxPerM} />
            <line x1="50" y1={cy - halfShadowM * pxPerM} x2="62" y2={cy - halfShadowM * pxPerM} />
            <line x1="50" y1={cy + halfShadowM * pxPerM} x2="62" y2={cy + halfShadowM * pxPerM} />
            <text x="46" y={cy + 4} textAnchor="end">{effWidthM.toFixed(2)} m</text>
          </>
        ) : (
          <text x="56" y={cy + 4} textAnchor="end">0.00 m</text>
        )}
      </g>

      {/* Reference horizontal + Window normal n̂ + tilt angle arc */}
      {tiltDeg > 0 ? (
        <g className="units-primer-normal">
          <line className="is-ref" x1={cx} y1={cy} x2={cx + 50} y2={cy} />
          <line className="is-vec" x1={cx} y1={cy} x2={cx + nx} y2={cy + ny} />
          <path className="is-arc" d={`M ${cx + arcR} ${cy} A ${arcR} ${arcR} 0 0 0 ${arcEndX.toFixed(1)} ${arcEndY.toFixed(1)}`} />
          <text x={cx + 38} y={cy - 12}>θ = {tiltDeg}°</text>
          <text x={cx + nx - 8} y={cy + ny - 6}>n̂</text>
        </g>
      ) : null}

      {/* Emerald measurement window cross-section */}
      <line className="units-primer-window-glow" x1={x1} y1={y1} x2={x2} y2={y2} />
      <line className="units-primer-window-bar" x1={x1} y1={y1} x2={x2} y2={y2} />
      <circle className="units-primer-window-cap" cx={x1} cy={y1} r="4.5" />
      <circle className="units-primer-window-cap" cx={x2} cy={y2} r="4.5" />

      {/* Amber piercing dots drawn on top of the emerald window */}
      {rows.map((zM, idx) => {
        const through = fieldT > 0 && Math.abs(zM) <= halfShadowM + 1e-6;
        if (!through) return null;
        const y = cy + zM * pxPerM;
        const hitX = Math.abs(Math.cos(tiltRad)) > 1e-4 ? cx + zM * pxPerM * Math.tan(tiltRad) : cx;
        return <circle key={`dot-${idx}`} className="units-primer-2d-dot" cx={hitX} cy={y} r="4.5" />;
      })}

      <text className="units-primer-tick" x="310" y="330" textAnchor="middle">
        Window width W = {widthM.toFixed(2)} m · Effective face W·cos({tiltDeg}°) = {effWidthM.toFixed(2)} m · {hitCount} of {rows.length} rows pierce window
      </text>
      <text className="units-primer-drive-b" x="310" y="354" textAnchor="middle">
        Φ = {fieldT.toFixed(1)} T × ({widthM.toFixed(2)} × {heightM.toFixed(2)} m²) × cos({tiltDeg}°) = {fluxWb.toFixed(2)} Wb
      </text>
    </svg>
  );
}

/** Step 6: Loop + flux dots + animated analog voltmeter. */
function VoltsPicture({ fluxWb, remaining, volts, turns }: { fluxWb: number; remaining: number; volts: number; turns: number }) {
  const dots: Array<[number, number]> = [];
  const count = Math.round(remaining * 24);
  for (let index = 0; index < count; index += 1) {
    const angle = index * 2.399963;
    const radius = 14 + 78 * Math.sqrt((index + 0.5) / Math.max(1, Math.round(fluxWb * 24)));
    dots.push([200 + radius * Math.cos(angle), 184 + radius * Math.sin(angle)]);
  }
  const needle = Math.max(-62, Math.min(62, -62 + (volts / 10) * 124));
  return (
    <svg className="units-primer-svg" viewBox="0 0 600 364" role="img" aria-label={`Loop of ${turns} turns holding ${formatFlux(remaining)}; voltmeter reads ${volts.toFixed(2)} volts`}>
      <text className="units-primer-caption" x="300" y="26" textAnchor="middle">
        {turns}-turn copper loop wired to a voltmeter · 1 Wb / 1 s = 1 V
      </text>
      {Array.from({ length: turns }, (_, index) => (
        <circle key={index} className="units-primer-loop" cx="200" cy="184" r={100 + index * 5.5} />
      ))}
      {dots.map(([cx, cy], index) => <circle key={index} className="units-primer-flux-dot" cx={cx} cy={cy} r="3.4" />)}
      <text className="units-primer-tick" x="200" y="330" textAnchor="middle">
        Flux inside loop · {formatFlux(remaining)}
      </text>
      <path className="units-primer-lead" d={`M ${300 + (turns - 1) * 5.5} 174 H 396 V 134`} />
      <path className="units-primer-lead" d={`M ${300 + (turns - 1) * 5.5} 194 H 516 V 134`} />
      <g transform="translate(456 108)">
        <rect className="units-primer-meter" x="-78" y="-62" width="156" height="104" rx="12" />
        <path className="units-primer-meter-arc" d="M -52 6 A 60 60 0 0 1 52 6" />
        <line
          className="units-primer-needle"
          x1="0"
          y1="14"
          x2={54 * Math.sin((needle * Math.PI) / 180)}
          y2={14 - 54 * Math.cos((needle * Math.PI) / 180)}
        />
        <circle cx="0" cy="14" r="4" fill="#fbbf24" />
        <text className="units-primer-meter-value" x="0" y="34" textAnchor="middle">{volts.toFixed(2)} V</text>
      </g>
    </svg>
  );
}

/** Step 7: Interactive 6-link unit chain on one wound steel ring. */
function ChainPicture({ focus, onFocus }: { focus: ChainLinkId | null; onFocus: (id: ChainLinkId | null) => void }) {
  const cx = 248;
  const cy = 180;
  const radius = 102;
  const reach = 23;
  const lit = (id: ChainLinkId) => (focus === null || focus === id ? '' : ' is-dim');
  const turn = (angle: number, front: boolean, className: string) => (
    <path
      key={`${className}-${angle}-${front}`}
      className={`${className}${front ? '' : ' is-back'}`}
      transform={`translate(${cx} ${cy}) rotate(${angle})`}
      d={`M ${radius - reach} 0 A ${reach} 5 0 0 ${front ? 1 : 0} ${radius + reach} 0`}
    />
  );
  const driveAngles = Array.from({ length: 7 }, (_, index) => 180 + (index - 3) * 7);
  const pickupAngles = Array.from({ length: 4 }, (_, index) => (index - 1.5) * 7);
  const cutAngle = (-62 * Math.PI) / 180;
  const cut = (r: number) => [cx + r * Math.cos(cutAngle), cy + r * Math.sin(cutAngle)] as const;
  const [cutX1, cutY1] = cut(radius - 22);
  const [cutX2, cutY2] = cut(radius + 22);

  const badge = (id: ChainLinkId, x: number, y: number, label: string, anchor: 'start' | 'middle' | 'end' = 'start') => {
    const number = CHAIN_LINKS.findIndex((link) => link.id === id) + 1;
    const active = focus === id;
    return (
      <g
        className={`units-primer-chain-badge${active ? ' is-active' : ''}${lit(id)}`}
        role="button"
        tabIndex={0}
        aria-label={`${number}. ${CHAIN_LINKS[number - 1].title}`}
        aria-pressed={active}
        onClick={() => onFocus(active ? null : id)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFocus(active ? null : id); } }}
      >
        <circle cx={x} cy={y} r="12" />
        <text className="is-number" x={x} y={y + 4} textAnchor="middle">{number}</text>
        <text x={anchor === 'end' ? x - 18 : anchor === 'middle' ? x : x + 18} y={anchor === 'middle' ? y + 28 : y + 4} textAnchor={anchor}>
          {label}
        </text>
      </g>
    );
  };

  const focused = CHAIN_LINKS.find((link) => link.id === focus) ?? null;

  return (
    <div className="units-primer-chain-picture">
      <svg className="units-primer-svg" viewBox="0 0 600 358" role="img" aria-label="Steel ring with drive coil, pickup coil, and 6 magnetic units">
        <g className={lit('mmf')}>{driveAngles.map((a) => turn(a, false, 'units-primer-turn'))}</g>
        <g className={lit('volts')}>{pickupAngles.map((a) => turn(a, false, 'units-primer-pickup'))}</g>
        <circle className={`units-primer-core is-steel${focus === null || focus === 'b' || focus === 'path' ? '' : ' is-dim'}`} cx={cx} cy={cy} r={radius} style={{ strokeWidth: 32 }} />
        <g className={lit('b')}>
          {[-9, -3, 3, 9].map((offset) => <circle key={offset} className="units-primer-core-flux" cx={cx} cy={cy} r={radius + offset} style={{ opacity: 0.85 }} />)}
        </g>
        <circle className={`units-primer-chain-path${lit('h')}`} cx={cx} cy={cy} r={radius} />
        <line className={`units-primer-chain-cut${lit('flux')}`} x1={cutX1} y1={cutY1} x2={cutX2} y2={cutY2} />
        <g className={lit('mmf')}>{driveAngles.map((a) => turn(a, true, 'units-primer-turn'))}</g>
        <g className={lit('volts')}>
          {pickupAngles.map((a) => turn(a, true, 'units-primer-pickup'))}
          <path className="units-primer-chain-lead" d={`M ${cx + radius + reach} ${cy - 12} H 466 V ${cy - 14} M ${cx + radius + reach} ${cy + 12} H 466 V ${cy + 14}`} />
          <circle className="units-primer-chain-meter" cx="488" cy={cy} r="25" />
          <text className="units-primer-drive-b" x="488" y={cy + 6} textAnchor="middle">V</text>
        </g>
        <g className={`units-primer-chain-loop${lit('path')}`}>
          <path d={`M ${cx - 32} ${cy - 8} A 34 34 0 1 1 ${cx - 28} ${cy + 20}`} />
          <path d={`M ${cx - 28} ${cy + 20} l -2 -11 m 2 11 l 11 -3`} />
        </g>
        {badge('mmf', 92, cy, 'MMF', 'end')}
        {badge('h', cx, 36, 'H · along path', 'start')}
        {badge('b', cx, cy + radius + 40, 'B · in steel', 'start')}
        {badge('flux', 370, 62, 'Φ · through cut')}
        {badge('path', cx, cy, 'Φ = MMF / ℛ', 'middle')}
        {badge('volts', 488, cy - 48, 'Volts', 'start')}
      </svg>

      <div className="units-primer-chain-chips" role="group" aria-label="Links of the unit chain">
        {CHAIN_LINKS.map((link, index) => (
          <button
            key={link.id}
            type="button"
            className={focus === link.id ? 'is-active' : ''}
            aria-pressed={focus === link.id}
            onClick={() => onFocus(focus === link.id ? null : link.id)}
          >
            <b>{index + 1}</b> {link.title}
          </button>
        ))}
      </div>

      <div className="units-primer-chain-detail" aria-live="polite">
        {focused ? (
          <>
            <strong>{focused.title} · {focused.where}</strong>
            <span>{focused.detail}</span>
            <em>{focused.formula}</em>
          </>
        ) : (
          <span>Click any numbered badge (1–6) above to highlight how MMF → H → B → Φ → ℛ → Volts connect on one steel ring.</span>
        )}
      </div>
    </div>
  );
}

const UnitsPrimerLab: React.FC<StepLessonProps & { onRestart: () => void }> = ({
  onBackToCatalog,
  onHeaderProgressChange,
  onRestart,
}) => {
  const [stepId, setStepId] = useLessonSessionState<StepId>(LESSON_ID, 'step', 'force', oneOf<StepId>(STEP_ORDER));
  const [forcePrediction, setForcePrediction] = useLessonSessionState<ForcePrediction | null>(LESSON_ID, 'force', null, oneOf<ForcePrediction>(['feather', 'apple', 'sugar']));
  const [forceShown, setForceShown] = useLessonSessionState(LESSON_ID, 'forceShown', false);
  const [earthPrediction, setEarthPrediction] = useLessonSessionState<EarthPrediction | null>(LESSON_ID, 'earth', null, oneOf<EarthPrediction>(['same', 'hundred', 'ten-thousand']));
  const [mmfPrediction, setMmfPrediction] = useLessonSessionState<MmfPrediction | null>(LESSON_ID, 'mmf', null, oneOf<MmfPrediction>(['more-current', 'more-turns', 'same']));
  const [mmfTried, setMmfTried] = useLessonSessionState(LESSON_ID, 'mmfTried', false);
  const [corePrediction, setCorePrediction] = useLessonSessionState<CorePrediction | null>(LESSON_ID, 'core', null, oneOf<CorePrediction>(['b-rises', 'h-rises', 'nothing']));
  const [coreSwapped, setCoreSwapped] = useLessonSessionState(LESSON_ID, 'coreSwapped', false);
  const [areaPrediction, setAreaPrediction] = useLessonSessionState<AreaPrediction | null>(LESSON_ID, 'area', null, oneOf<AreaPrediction>(['flux-doubles', 'field-doubles', 'both']));
  const [voltPrediction, setVoltPrediction] = useLessonSessionState<VoltPrediction | null>(LESSON_ID, 'volt', null, oneOf<VoltPrediction>(['one-volt', 'millivolt', 'depends']));
  const [pulled, setPulled] = useLessonSessionState(LESSON_ID, 'pulled', false);
  const [toothAnswer, setToothAnswer] = useLessonSessionState<ToothPrediction | null>(LESSON_ID, 'tooth', null, oneOf<ToothPrediction>(['point-four-mwb', 'four-hundred-mwb', 'kiloweber']));

  // Interactive bench controls
  const [fieldT, setFieldT] = React.useState(1);
  const [currentA, setCurrentA] = React.useState(1);
  const [lengthM, setLengthM] = React.useState(1);
  const [selectedScaleId, setSelectedScaleId] = React.useState('lesson-magnet');
  const [mmfTurns, setMmfTurns] = React.useState<number>(MMF_PRESETS.a.turns);
  const [mmfCurrentA, setMmfCurrentA] = React.useState<number>(MMF_PRESETS.a.currentA);
  const [coilData, setCoilData] = React.useState<CoilFieldData | null>(null);
  const [coilProbe, setCoilProbe] = React.useState<FieldProbeReading | null>(null);
  const [driveAmpereTurns, setDriveAmpereTurns] = React.useState(40);
  const [drivePathM, setDrivePathM] = React.useState(0.2);
  const [core, setCore] = React.useState<CoreMaterial>('air');
  const [windowView, setWindowView] = React.useState<'3d' | '2d'>('3d');
  const [windowField, setWindowField] = React.useState(1);
  const [windowWidth, setWindowWidth] = React.useState(1);
  const [windowHeight, setWindowHeight] = React.useState(1);
  const [windowTilt, setWindowTilt] = React.useState(0);
  const [window3DUnavailable, setWindow3DUnavailable] = React.useState(false);
  const [loopFlux, setLoopFlux] = React.useState(1);
  const [loopSeconds, setLoopSeconds] = React.useState(1);
  const [loopTurns, setLoopTurns] = React.useState(1);
  const [pull, setPull] = React.useState<{ fraction: number; running: boolean }>({ fraction: 0, running: false });
  const pullFrame = React.useRef(0);
  const [chainFocus, setChainFocus] = React.useState<ChainLinkId | null>(null);

  React.useEffect(() => () => window.cancelAnimationFrame(pullFrame.current), []);

  const startPull = React.useCallback((flux = loopFlux, seconds = loopSeconds, turns = loopTurns) => {
    window.cancelAnimationFrame(pullFrame.current);
    setLoopFlux(flux);
    setLoopSeconds(seconds);
    setLoopTurns(turns);
    const started = performance.now();
    const tick = (now: number) => {
      const fraction = Math.min(1, (now - started) / (seconds * 1000));
      setPull({ fraction, running: fraction < 1 });
      if (fraction < 1) pullFrame.current = window.requestAnimationFrame(tick);
      else setPulled(true);
    };
    setPull({ fraction: 0, running: true });
    pullFrame.current = window.requestAnimationFrame(tick);
  }, [loopFlux, loopSeconds, loopTurns, setPulled]);

  const force = wireForceN(fieldT, currentA, lengthM);
  const driveH = fieldStrengthAPerM(driveAmpereTurns, drivePathM);
  const driveB = coreFluxDensityT(driveH, core);
  const airB = MU_0 * driveH;
  const steelGain = airB > 1e-9 ? driveB / airB : 1;
  const windowArea = windowWidth * windowHeight;
  const windowFlux = windowFluxWb(windowField, windowArea, windowTilt);
  const volts = inducedVolts(loopFlux, loopSeconds, loopTurns);
  const selectedScale = FIELD_SCALE.find((item) => item.id === selectedScaleId) ?? FIELD_SCALE[2];
  const earthT = FIELD_SCALE[0].fieldT;
  const mmfNow = magnetomotiveForceAt(mmfTurns, mmfCurrentA);

  const steps: LessonStep[] = [
    {
      id: 'force',
      label: 'Tesla',
      shortLabel: 'Tesla',
      title: 'Define 1 tesla by a push',
      detail: '1 m of 1 A wire across a 1 T field defines 1 tesla.',
      question: '1 tesla pushes 1 m of 1 A wire with a force about…',
      done: forcePrediction !== null && forceShown,
      hint: predictionHint(forcePrediction, CORRECT_FORCE_PREDICTION, forceShown, {
        predict: 'Pick 1–3 above.',
        tryIt: 'Switch 1 A current on.',
        explain: '1 T × 1 A × 1 m = 1 N, the weight of a small apple.',
      }),
      onQuickKey: (idx) => {
        const ids: readonly ForcePrediction[] = ['feather', 'apple', 'sugar'];
        if (ids[idx]) setForcePrediction(ids[idx]);
      },
      accordion: {
        recommendedId: forcePrediction === null ? 'predict' : 'bench',
        items: [
          {
            id: 'predict',
            label: 'Predict: force on 1 m · 1 A wire',
            status: forcePrediction !== null ? 'done' : 'active',
            summary: forcePrediction === 'feather' ? 'Feather (~0.01 N)' : forcePrediction === 'apple' ? 'Small apple (~1 N)' : forcePrediction === 'sugar' ? 'Bag of sugar (~10 N)' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">1 tesla pushes 1 m of 1 A wire with a force about…</LessonQuestion>
                <LessonChoices
                  label="Force prediction"
                  value={forcePrediction}
                  onChange={setForcePrediction}
                  correctId={forceShown ? CORRECT_FORCE_PREDICTION : undefined}
                  options={[
                    { id: 'feather', label: 'Like a feather (~0.01 N)' },
                    { id: 'apple', label: 'Like a small apple (~1 N)' },
                    { id: 'sugar', label: 'Like a bag of sugar (~10 N)' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'bench',
            label: 'Wire test bench (F = B·I·L)',
            status: forceShown ? 'done' : forcePrediction !== null ? 'active' : 'locked',
            summary: forceShown ? `${force.toFixed(2)} N · ${formatField(fieldT)}` : undefined,
            content: (
              <>
                {forceShown ? (
                  <div className={`mx-verdict is-${forcePrediction === CORRECT_FORCE_PREDICTION ? 'good' : 'warn'}`} role="status">
                    <strong>{forcePrediction === CORRECT_FORCE_PREDICTION ? 'Predicted ✓: 1 T gives 1 N (1 apple)' : '1 T × 1 A × 1 m = 1 N (1 apple)'}</strong>
                    <span>Motor torque comes from this push on hundreds of gap wires.</span>
                  </div>
                ) : null}
                <section className="mx-controls-card" aria-label="Wire force controls">
                  <div className="mx-controls-head">
                    <span>Wire test bench</span>
                    <strong>{forceShown ? `${force.toFixed(2)} N` : 'Current OFF'}</strong>
                  </div>
                  {!forceShown ? (
                    <button type="button" className="learning-primary-button" onClick={() => setForceShown(true)}>
                      ⚡ Switch 1 A current ON
                    </button>
                  ) : (
                    <>
                      <PresetRow
                        label="Force presets"
                        options={[
                          { id: 'def', label: '1 T (1 N)', active: fieldT === 1 && currentA === 1 && lengthM === 1, onClick: () => { setFieldT(1); setCurrentA(1); setLengthM(1); } },
                          { id: 'motor', label: '0.9 T · 6 A', active: fieldT === 0.9 && currentA === 6, onClick: () => { setFieldT(0.9); setCurrentA(6); setLengthM(1); } },
                          { id: 'peak', label: '2 T · 5 A', active: fieldT === 2 && currentA === 5, onClick: () => { setFieldT(2); setCurrentA(5); setLengthM(1); } },
                        ]}
                      />
                      <Slider label="Field B" unit="T" value={fieldT} min={0} max={2} step={0.1} onChange={setFieldT} />
                      <Slider label="Current I" unit="A" value={currentA} min={0} max={10} step={0.5} onChange={setCurrentA} />
                      <Slider label="Wire length L" unit="m" value={lengthM} min={0.1} max={2} step={0.1} onChange={setLengthM} />
                    </>
                  )}
                </section>
              </>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: forcePrediction !== null ? 'Lorentz Wire Push · F = B · I · L' : 'Lorentz Wire Push · 1 T · 1 A · 1 m',
      stageHint: forceShown ? `Force = ${force.toFixed(2)} N (${(force / APPLE_WEIGHT_N).toFixed(1)} apples)` : 'Current off',
      stage: <ForcePicture fieldT={fieldT} currentA={currentA} lengthM={lengthM} revealed={forceShown} />,
      inspectTitle: 'Definition of 1 Tesla',
      inspectSummary: forcePrediction !== null ? 'Force per ampere-meter on a wire.' : 'Predict the sideways push before switching current on.',
      inspect: (
        <MetricGrid
          title="Live Wire Force"
          badge={forceShown ? 'Current ON' : 'Standby'}
          items={[
            { label: 'Field B', value: formatField(fieldT), tone: 'blue' },
            { label: 'Force F', value: forceShown ? `${force.toFixed(2)} N` : '—', tone: 'amber' },
            { label: 'Apples', value: forceShown ? `${(force / APPLE_WEIGHT_N).toFixed(1)}` : '—', tone: 'emerald' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Field B" valueText={formatField(fieldT)} fraction={fieldT / 2} tone="blue" />
            <MetricBar label={forcePrediction !== null ? 'Force F = B·I·L' : 'Force F'} valueText={forceShown ? `${force.toFixed(2)} N` : 'OFF'} fraction={forceShown ? Math.min(1, force / 10) : 0} tone="amber" />
          </div>
        </MetricGrid>
      ),
      equation: forcePrediction !== null ? {
        label: 'Lorentz Force Law',
        formula: 'F = B · I · L   →   1 T = 1 N / (A·m)',
        note: 'Double B, I, or wire length L and the sideways force doubles.',
      } : undefined,
    },
    {
      id: 'scale',
      label: 'Scale',
      shortLabel: 'Scale',
      title: 'Real fields on one log scale',
      detail: 'Compare Earth, magnets, motors, and MRI on one scale.',
      question: 'Vs. a 0.45 T neodymium magnet, Earth’s field is…',
      done: earthPrediction !== null,
      hint: predictionHint(earthPrediction, CORRECT_EARTH_PREDICTION, true, {
        predict: 'Pick 1–3 above.',
        tryIt: 'Click any benchmark.',
        explain: 'Earth’s field is ~50 µT, nearly 10,000× weaker!',
      }),
      onQuickKey: (idx) => {
        const ids: readonly EarthPrediction[] = ['same', 'hundred', 'ten-thousand'];
        if (ids[idx]) setEarthPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: earthPrediction === null ? 'predict' : 'benchmarks',
        items: [
          {
            id: 'predict',
            label: 'Predict: Earth vs. N42 magnet',
            status: earthPrediction !== null ? 'done' : 'active',
            summary: earthPrediction === 'same' ? 'About the same' : earthPrediction === 'hundred' ? '~100× weaker' : earthPrediction === 'ten-thousand' ? '~10,000× weaker' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Vs. a 0.45 T neodymium magnet, Earth’s field is…</LessonQuestion>
                <LessonChoices
                  label="Earth field prediction"
                  value={earthPrediction}
                  onChange={setEarthPrediction}
                  correctId={earthPrediction !== null ? CORRECT_EARTH_PREDICTION : undefined}
                  options={[
                    { id: 'same', label: 'About the same' },
                    { id: 'hundred', label: 'About 100× weaker' },
                    { id: 'ten-thousand', label: 'About 10,000× weaker' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'benchmarks',
            label: 'Explore real-world fields',
            status: earthPrediction !== null ? 'done' : 'locked',
            summary: earthPrediction !== null ? `${selectedScale.label} · ${formatField(selectedScale.fieldT)}` : undefined,
            content: (
              <>
                <div className={`mx-verdict is-${earthPrediction === CORRECT_EARTH_PREDICTION ? 'good' : 'warn'}`} role="status">
                  <strong>{earthPrediction === CORRECT_EARTH_PREDICTION ? 'Predicted ✓: ~10,000× weaker!' : 'Earth is ~9,000× weaker (50 µT)'}</strong>
                  <span>Motors live near 0.9 T airgaps and 1.7 T steel saturation.</span>
                </div>
                <section className="mx-controls-card" aria-label="Field benchmarks">
                  <div className="mx-controls-head">
                    <span>Compare benchmarks</span>
                    <strong>{formatField(selectedScale.fieldT)}</strong>
                  </div>
                  <PresetRow
                    label="Select benchmark"
                    options={FIELD_SCALE.map((item) => ({
                      id: item.id,
                      label: item.label.replace(/^The |^A |^An /, ''),
                      active: selectedScaleId === item.id,
                      onClick: () => setSelectedScaleId(item.id),
                    }))}
                  />
                </section>
              </>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Magnetic Field Log Scale · 10 µT to 10 T',
      stageHint: earthPrediction !== null ? 'Click any dot on the chart' : 'Reveals after prediction',
      stage: <ScalePicture revealed={earthPrediction !== null} selectedId={selectedScaleId} onSelect={setSelectedScaleId} />,
      inspectTitle: 'Orders of Magnitude',
      inspectSummary: earthPrediction !== null ? 'Motors live between 0.5 T and 1.8 T.' : 'Pick your estimate on the left to reveal real-world benchmarks.',
      inspect: (
        <MetricGrid
          title={earthPrediction !== null ? selectedScale.label : 'Field Benchmark'}
          badge={earthPrediction !== null ? formatField(selectedScale.fieldT) : 'Predict first'}
          items={[
            { label: 'Flux density', value: earthPrediction !== null ? formatField(selectedScale.fieldT) : '?', tone: 'amber' },
            { label: 'vs. Earth', value: earthPrediction !== null ? `${Math.round(selectedScale.fieldT / earthT).toLocaleString()}×` : '?', tone: 'emerald' },
          ]}
        >
          {earthPrediction !== null ? (
            <>
              <p className="mx-micro-note">{selectedScale.note}</p>
              <div className="mx-bar-stack">
                <MetricBar
                  label="Log position (10 µT → 10 T)"
                  valueText={formatField(selectedScale.fieldT)}
                  fraction={fieldScalePosition(selectedScale.fieldT)}
                  tone="amber"
                />
              </div>
            </>
          ) : null}
        </MetricGrid>
      ),
      equation: earthPrediction !== null ? {
        label: 'Motor Sweet Spot',
        formula: 'Airgap ≈ 0.8–1.1 T  ·  Steel knee ≈ 1.7 T',
        note: 'Electrical steel saturates near 1.7 T, capping how hard any motor tooth can be pushed.',
      } : undefined,
    },
    {
      id: 'mmf',
      label: 'Ampere-turns',
      shortLabel: 'MMF',
      title: 'Count the current in a coil',
      detail: 'Coil A: 10 turns × 4 A. Coil B: 40 turns × 1 A.',
      question: 'Which coil makes the stronger field in 2D FEA?',
      done: mmfPrediction !== null && mmfTried,
      hint: predictionHint(mmfPrediction, CORRECT_MMF_PREDICTION, mmfTried, {
        predict: 'Pick 1–3 above.',
        tryIt: 'Compare Coil A and Coil B.',
        explain: 'Both equal 40 A·turns (MMF = N·I).',
      }),
      onQuickKey: (idx) => {
        const ids: readonly MmfPrediction[] = ['more-current', 'more-turns', 'same'];
        if (ids[idx]) setMmfPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: mmfPrediction === null ? 'predict' : 'solenoid',
        items: [
          {
            id: 'predict',
            label: 'Predict: 10×4 A vs. 40×1 A',
            status: mmfPrediction !== null ? 'done' : 'active',
            summary: mmfPrediction === 'more-current' ? 'Coil A (more A)' : mmfPrediction === 'more-turns' ? 'Coil B (more T)' : mmfPrediction === 'same' ? 'Exact same field' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Which coil makes the stronger field in 2D FEA?</LessonQuestion>
                <LessonChoices
                  label="MMF prediction"
                  value={mmfPrediction}
                  onChange={setMmfPrediction}
                  correctId={mmfTried ? CORRECT_MMF_PREDICTION : undefined}
                  options={[
                    { id: 'more-current', label: 'Coil A (10 turns × 4 A)' },
                    { id: 'more-turns', label: 'Coil B (40 turns × 1 A)' },
                    { id: 'same', label: 'Exact same magnetic field' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'solenoid',
            label: 'Compare coils on live FEA',
            status: mmfTried ? 'done' : mmfPrediction !== null ? 'active' : 'locked',
            summary: mmfTried ? `${mmfTurns} T × ${mmfCurrentA.toFixed(1)} A = ${mmfNow.toFixed(0)} A·t` : undefined,
            content: (
              <>
                {mmfTried ? (
                  <div className={`mx-verdict is-${mmfPrediction === CORRECT_MMF_PREDICTION ? 'good' : 'warn'}`} role="status">
                    <strong>{mmfPrediction === CORRECT_MMF_PREDICTION ? 'Predicted ✓: identical 40 A·t!' : 'Identical field: both = 40 A·t'}</strong>
                    <span>FEA only sees total ampere-turns (N × I) in the slot.</span>
                  </div>
                ) : null}
                <section className="mx-controls-card" aria-label="Solenoid controls">
                  <div className="mx-controls-head">
                    <span>Solenoid winding</span>
                    <strong>{mmfNow.toFixed(0)} A·turns</strong>
                  </div>
                  <PresetRow
                    label="Compare coils"
                    options={[
                      {
                        id: 'a',
                        label: 'A: 10×4 A',
                        active: mmfTurns === MMF_PRESETS.a.turns && mmfCurrentA === MMF_PRESETS.a.currentA,
                        onClick: () => { setMmfTurns(MMF_PRESETS.a.turns); setMmfCurrentA(MMF_PRESETS.a.currentA); },
                      },
                      {
                        id: 'b',
                        label: 'B: 40×1 A',
                        active: mmfTurns === MMF_PRESETS.b.turns && mmfCurrentA === MMF_PRESETS.b.currentA,
                        onClick: () => { setMmfTurns(MMF_PRESETS.b.turns); setMmfCurrentA(MMF_PRESETS.b.currentA); setMmfTried(true); },
                      },
                      {
                        id: 'boost',
                        label: '80 A·t (2×)',
                        active: mmfNow === 80,
                        onClick: () => { setMmfTurns(40); setMmfCurrentA(2); setMmfTried(true); },
                      },
                    ]}
                  />
                  {mmfTried ? (
                    <>
                      <Slider label="Turns N" unit="T" value={mmfTurns} min={10} max={60} step={10} onChange={setMmfTurns} digits={0} />
                      <Slider label="Current I" unit="A" value={mmfCurrentA} min={0.5} max={4} step={0.5} onChange={setMmfCurrentA} />
                    </>
                  ) : null}
                </section>
              </>
            ),
          },
        ],
      },
      rawStage: true,
      stage: (
        <CoilFieldView
          turns={mmfTurns}
          currentA={mmfCurrentA}
          active={mmfPrediction !== null}
          onSolved={setCoilData}
          onProbeChange={setCoilProbe}
        />
      ),
      inspectTitle: 'Magnetomotive Force',
      inspectSummary: mmfPrediction !== null ? 'Only the product N × I drives magnetic flux.' : 'Predict which coil is stronger, then run the 2D FEA compare.',
      inspect: (
        <>
          <MetricGrid
            title="Solenoid FEA"
            badge={mmfPrediction !== null ? `${mmfTurns} T × ${mmfCurrentA.toFixed(1)} A` : 'Predict first'}
            items={[
              { label: 'MMF (N·I)', value: mmfPrediction !== null ? `${mmfNow.toFixed(0)} A·t` : '?', tone: 'amber' },
              { label: 'Center |B|', value: mmfPrediction !== null && coilData ? formatField(coilData.centre_b_t) : '?', tone: 'emerald' },
            ]}
          >
            {mmfPrediction !== null ? (
              <div className="mx-bar-stack">
                <MetricBar label="MMF = N × I" valueText={`${mmfNow.toFixed(0)} A·turns`} fraction={Math.min(1, mmfNow / 160)} tone="amber" />
                <MetricBar
                  label="Center |B| (FEA)"
                  valueText={coilData ? formatField(coilData.centre_b_t) : 'Solving…'}
                  fraction={coilData ? Math.min(1, coilData.centre_b_t / 4e-3) : 0}
                  tone="emerald"
                />
              </div>
            ) : null}
          </MetricGrid>
          {mmfPrediction !== null ? (
            <ProbeReadoutCard reading={coilProbe} hint="Hover over the 2D solenoid FEA to probe real |B|." />
          ) : null}
        </>
      ),
      equation: mmfPrediction !== null ? {
        label: 'Magnetomotive Force (MMF)',
        formula: 'MMF = N · I   (ampere-turns)',
        note: 'Like voltage in a circuit: the total push driving flux around a magnetic path.',
      } : undefined,
    },
    {
      id: 'drive',
      label: 'H and B',
      shortLabel: 'H & B',
      title: 'Drive H vs. Flux Density B',
      detail: 'Slide an electrical steel core into the same 40 A·t coil.',
      question: 'Same coil & current, now with steel inside. What changes?',
      done: corePrediction !== null && coreSwapped,
      hint: predictionHint(corePrediction, CORRECT_CORE_PREDICTION, coreSwapped, {
        predict: 'Pick 1–3 above.',
        tryIt: 'Swap core to Steel.',
        explain: 'H depends only on the coil; steel multiplies B until saturation.',
      }),
      onQuickKey: (idx) => {
        const ids: readonly CorePrediction[] = ['h-rises', 'b-rises', 'nothing'];
        if (ids[idx]) setCorePrediction(ids[idx]);
      },
      accordion: {
        recommendedId: corePrediction === null ? 'predict' : 'core',
        items: [
          {
            id: 'predict',
            label: 'Predict: add steel core',
            status: corePrediction !== null ? 'done' : 'active',
            summary: corePrediction === 'h-rises' ? 'Drive H rises' : corePrediction === 'b-rises' ? 'H same; B jumps' : corePrediction === 'nothing' ? 'Nothing changes' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Same coil &amp; current, now with steel inside. What changes?</LessonQuestion>
                <LessonChoices
                  label="Core prediction"
                  value={corePrediction}
                  onChange={setCorePrediction}
                  correctId={coreSwapped ? CORRECT_CORE_PREDICTION : undefined}
                  options={[
                    { id: 'h-rises', label: 'Drive H rises: steel boosts the coil' },
                    { id: 'b-rises', label: 'H stays fixed; B jumps enormously' },
                    { id: 'nothing', label: 'Nothing changes' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'core',
            label: 'Swap core & inspect B–H curve',
            status: coreSwapped ? 'done' : corePrediction !== null ? 'active' : 'locked',
            summary: coreSwapped ? `${core === 'steel' ? 'Steel' : 'Air'} · B = ${formatField(driveB)}` : undefined,
            content: (
              <>
                {coreSwapped ? (
                  <div className={`mx-verdict is-${corePrediction === CORRECT_CORE_PREDICTION ? 'good' : 'warn'}`} role="status">
                    <strong>{corePrediction === CORRECT_CORE_PREDICTION ? 'Predicted ✓: H fixed, B leaps!' : 'H stays fixed, steel multiplies B!'}</strong>
                    <span>At H = {driveH.toFixed(0)} A/m, steel makes {steelGain >= 10 ? `${Math.round(steelGain).toLocaleString()}×` : `${steelGain.toFixed(1)}×`} more B than air.</span>
                  </div>
                ) : null}
                <section className="mx-controls-card" aria-label="Core material controls">
                  <div className="mx-controls-head">
                    <span>Core &amp; drive</span>
                    <strong>{core === 'steel' ? 'Electrical Steel' : 'Air Core'}</strong>
                  </div>
                  <LessonSegmented
                    stretch
                    label="Core material"
                    value={core}
                    onChange={(v) => { setCore(v); if (v === 'steel') setCoreSwapped(true); }}
                    options={[
                      { id: 'air' as const, label: 'Air (μᵣ = 1)' },
                      { id: 'steel' as const, label: 'Steel (μᵣ ≈ 4,000)' },
                    ]}
                  />
                  {coreSwapped ? (
                    <>
                      <PresetRow
                        label="Operating points"
                        options={[
                          { id: 'lin', label: 'Linear (40 A·t)', active: core === 'steel' && driveAmpereTurns === 40, onClick: () => { setCore('steel'); setDriveAmpereTurns(40); setDrivePathM(0.2); } },
                          { id: 'sat', label: 'Saturated (360 A·t)', active: core === 'steel' && driveAmpereTurns === 360, onClick: () => { setCore('steel'); setDriveAmpereTurns(360); setDrivePathM(0.2); } },
                        ]}
                      />
                      <Slider label="Coil MMF" unit="A·t" value={driveAmpereTurns} min={0} max={400} step={10} onChange={setDriveAmpereTurns} digits={0} />
                      <Slider label="Path length ℓ" unit="m" value={drivePathM} min={0.1} max={0.5} step={0.05} onChange={setDrivePathM} digits={2} />
                    </>
                  ) : null}
                </section>
              </>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Wound Ring & B-H Curve · Drive H → Response B',
      stageHint: coreSwapped ? `B = ${formatField(driveB)} (${core})` : 'Swap to Steel to reveal B-H curve',
      stage: <DrivePicture ampereTurns={driveAmpereTurns} pathM={drivePathM} core={core} revealed={coreSwapped} />,
      inspectTitle: 'Material Response',
      inspectSummary: corePrediction !== null ? 'Coil sets H; material chooses B.' : 'Predict how a steel core changes H and B.',
      inspect: (
        <MetricGrid
          title="Ring Operating Point"
          badge={corePrediction !== null ? (core === 'steel' ? 'Steel' : 'Air') : 'Predict first'}
          items={[
            { label: 'Drive H', value: corePrediction !== null ? `${driveH.toFixed(0)} A/m` : '?', tone: 'amber' },
            { label: 'B in core', value: coreSwapped ? formatField(driveB) : '?', tone: 'emerald' },
            { label: 'Gain vs air', value: coreSwapped ? `${steelGain >= 10 ? Math.round(steelGain).toLocaleString() : steelGain.toFixed(1)}×` : '?', tone: 'blue' },
          ]}
        >
          {corePrediction !== null ? (
            <div className="mx-bar-stack">
              <MetricBar label="Drive H = MMF / ℓ" valueText={`${driveH.toFixed(0)} A/m`} fraction={Math.min(1, driveH / 2000)} tone="amber" />
              <MetricBar label="Flux density B" sublabel={`Sat ≈ ${STEEL_SATURATION_T} T`} valueText={coreSwapped ? formatField(driveB) : '—'} fraction={coreSwapped ? Math.min(1, driveB / 2) : 0} tone="emerald" />
              <MetricBar label="Air baseline (μ₀ H)" valueText={formatField(airB)} fraction={Math.min(1, airB / 2)} tone="blue" />
            </div>
          ) : null}
        </MetricGrid>
      ),
      equation: corePrediction !== null ? {
        label: 'Constitutive Law',
        formula: 'H = MMF / ℓ   ·   B = μ₀ · μᵣ · H',
        note: 'Past ~1.6 T, steel’s slope flattens (saturation). Covered deeply in Lesson 3.',
      } : undefined,
    },
    {
      id: 'flux',
      label: 'Weber',
      shortLabel: 'Weber',
      title: 'Count flux through a window',
      detail: 'Flux Φ (Wb) = total field; density B (T) = flux per m².',
      question: 'Double window area in a uniform field. What happens?',
      done: areaPrediction !== null,
      hint: predictionHint(areaPrediction, CORRECT_AREA_PREDICTION, true, {
        predict: 'Pick 1–3 above.',
        tryIt: 'Resize or tilt the window.',
        explain: 'Flux Φ doubles; density B stays fixed.',
      }),
      onQuickKey: (idx) => {
        const ids: readonly AreaPrediction[] = ['field-doubles', 'flux-doubles', 'both'];
        if (ids[idx]) setAreaPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: areaPrediction === null ? 'predict' : 'window',
        items: [
          {
            id: 'predict',
            label: 'Predict: double window area',
            status: areaPrediction !== null ? 'done' : 'active',
            summary: areaPrediction === 'field-doubles' ? 'B doubles; Φ same' : areaPrediction === 'flux-doubles' ? 'Φ doubles; B same' : areaPrediction === 'both' ? 'Both double' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Double window area in a uniform field. What happens?</LessonQuestion>
                <LessonChoices
                  label="Window area prediction"
                  value={areaPrediction}
                  onChange={setAreaPrediction}
                  correctId={areaPrediction !== null ? CORRECT_AREA_PREDICTION : undefined}
                  options={[
                    { id: 'field-doubles', label: 'Density B doubles; flux Φ unchanged' },
                    { id: 'flux-doubles', label: 'Flux Φ doubles; density B unchanged' },
                    { id: 'both', label: 'Both B and Φ double' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'window',
            label: 'Resize & tilt flux window',
            status: areaPrediction !== null ? 'done' : 'locked',
            summary: areaPrediction !== null ? `Φ = ${windowFlux.toFixed(2)} Wb · ${windowTilt}°` : undefined,
            content: (
              <>
                <div className={`mx-verdict is-${areaPrediction === CORRECT_AREA_PREDICTION ? 'good' : 'warn'}`} role="status">
                  <strong>{areaPrediction === CORRECT_AREA_PREDICTION ? 'Predicted ✓: Φ doubles, B stays put' : 'Flux Φ doubles · density B stays fixed'}</strong>
                  <span>Tilting shrinks the effective opening by cos(θ).</span>
                </div>
                <section className="mx-controls-card" aria-label="Window geometry controls">
                  <div className="mx-controls-head">
                    <span>Flux window</span>
                    <strong>{windowArea.toFixed(2)} m² · {windowTilt}°</strong>
                  </div>
                  <PresetRow
                    label="Window presets"
                    options={[
                      { id: 'def', label: '1 T · 1 m²', active: windowField === 1 && windowWidth === 1 && windowHeight === 1 && windowTilt === 0, onClick: () => { setWindowField(1); setWindowWidth(1); setWindowHeight(1); setWindowTilt(0); } },
                      { id: '2x', label: '2× Area', active: windowWidth === 2 && windowHeight === 1 && windowTilt === 0, onClick: () => { setWindowWidth(2); setWindowHeight(1); setWindowTilt(0); } },
                      { id: '60', label: '60° (½)', active: windowTilt === 60, onClick: () => setWindowTilt(60) },
                      { id: 'edge', label: '90° (0)', active: windowTilt === 90, onClick: () => setWindowTilt(90) },
                    ]}
                  />
                  <Slider label="Field B" unit="T" value={windowField} min={0} max={2} step={0.1} onChange={setWindowField} />
                  <Slider label="Width W" unit="m" value={windowWidth} min={0.25} max={2} step={0.25} onChange={setWindowWidth} digits={2} />
                  <Slider label="Depth H" unit="m" value={windowHeight} min={0.25} max={2} step={0.25} onChange={setWindowHeight} digits={2} />
                  <Slider label="Tilt θ" unit="°" value={windowTilt} min={0} max={90} step={5} onChange={setWindowTilt} digits={0} />
                </section>
              </>
            ),
          },
        ],
      },
      centered: windowView === '2d' || window3DUnavailable,
      stageLabel: windowView === '3d' && !window3DUnavailable ? 'Uniform Field · 3D Weber Window' : 'Uniform Field · Top-Down 2D Slice',
      stageHint: windowView === '3d' && !window3DUnavailable
        ? 'Amber arrows pierce the emerald window'
        : 'Amber dots = arrows piercing the emerald window',
      stage: windowView === '3d' && !window3DUnavailable ? (
        <FluxWindow3D
          fieldT={windowField}
          widthM={windowWidth}
          heightM={windowHeight}
          tiltDeg={windowTilt}
          onUnavailable={() => setWindow3DUnavailable(true)}
        />
      ) : (
        <FluxWindow2D
          fieldT={windowField}
          widthM={windowWidth}
          heightM={windowHeight}
          tiltDeg={windowTilt}
        />
      ),
      dock: (
        <LessonDock
          tabs={[
            ...(window3DUnavailable ? [] : [{ id: '3d', label: '3D view' }]),
            { id: '2d', label: '2D slice' },
          ]}
          tab={window3DUnavailable ? '2d' : windowView}
          onTab={(id) => setWindowView(id as '3d' | '2d')}
          end={`Φ = ${windowFlux.toFixed(2)} Wb · B = ${windowField.toFixed(1)} T`}
        />
      ),
      inspectTitle: 'Flux vs. Flux Density',
      inspectSummary: areaPrediction !== null ? '1 weber = 1 tesla × 1 m².' : 'Predict how doubling window area changes B and Φ.',
      inspect: (
        <MetricGrid
          title="Weber Window Readout"
          badge={areaPrediction !== null ? `${windowArea.toFixed(2)} m²` : 'Predict first'}
          items={[
            { label: 'Field B', value: formatField(windowField), tone: 'amber' },
            { label: 'Flux Φ', value: areaPrediction !== null ? `${windowFlux.toFixed(2)} Wb` : '?', tone: 'emerald' },
            { label: 'cos(θ)', value: `${Math.cos((windowTilt * Math.PI) / 180).toFixed(2)}`, tone: 'blue' },
          ]}
        >
          {areaPrediction !== null ? (
            <div className="mx-bar-stack">
              <MetricBar label="Field density B" sublabel="independent of area" valueText={formatField(windowField)} fraction={windowField / 2} tone="amber" />
              <MetricBar label="Effective area A·cos(θ)" valueText={`${(windowArea * Math.cos((windowTilt * Math.PI) / 180)).toFixed(2)} m²`} fraction={(windowArea * Math.cos((windowTilt * Math.PI) / 180)) / 4} tone="blue" />
              <MetricBar label="Caught Flux Φ" valueText={`${windowFlux.toFixed(2)} Wb`} fraction={Math.min(1, windowFlux / 4)} tone="emerald" />
            </div>
          ) : null}
        </MetricGrid>
      ),
      equation: areaPrediction !== null ? {
        label: 'Magnetic Flux',
        formula: 'Φ = B · A · cos(θ)   (1 Wb = 1 T·m²)',
        note: 'Motor tooth faces are cm²-sized, so motor fluxes are measured in mWb and µWb.',
      } : undefined,
    },
    {
      id: 'volts',
      label: 'Volts',
      shortLabel: 'Volts',
      title: '1 weber per second = 1 volt',
      detail: 'Pulling flux out of a copper loop generates voltage.',
      question: '1 Wb leaves a 1-turn loop over 1 s. Voltmeter reads…',
      done: voltPrediction !== null && pulled,
      hint: predictionHint(voltPrediction, CORRECT_VOLT_PREDICTION, pulled, {
        predict: 'Pick 1–3 above.',
        tryIt: 'Pull flux out.',
        explain: '1 Wb / 1 s = 1 V (1 Wb = 1 V·s).',
      }),
      onQuickKey: (idx) => {
        const ids: readonly VoltPrediction[] = ['millivolt', 'one-volt', 'depends'];
        if (ids[idx]) setVoltPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: voltPrediction === null ? 'predict' : 'pull',
        items: [
          {
            id: 'predict',
            label: 'Predict: 1 Wb in 1 s',
            status: voltPrediction !== null ? 'done' : 'active',
            summary: voltPrediction === 'millivolt' ? '1 mV' : voltPrediction === 'one-volt' ? '1.00 V' : voltPrediction === 'depends' ? 'Depends on wire' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">1 Wb leaves a 1-turn loop evenly over 1 s. Voltmeter reads…</LessonQuestion>
                <LessonChoices
                  label="Voltage prediction"
                  value={voltPrediction}
                  onChange={setVoltPrediction}
                  correctId={pulled ? CORRECT_VOLT_PREDICTION : undefined}
                  options={[
                    { id: 'millivolt', label: 'One millivolt (0.001 V)' },
                    { id: 'one-volt', label: 'One volt (1.00 V)' },
                    { id: 'depends', label: 'Depends on wire thickness' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'pull',
            label: 'Pull flux & measure EMF',
            status: pulled ? 'done' : voltPrediction !== null ? 'active' : 'locked',
            summary: pulled ? `${volts.toFixed(2)} V peak` : undefined,
            content: (
              <>
                {pulled ? (
                  <div className={`mx-verdict is-${voltPrediction === CORRECT_VOLT_PREDICTION ? 'good' : 'warn'}`} role="status">
                    <strong>{voltPrediction === CORRECT_VOLT_PREDICTION ? 'Predicted ✓: 1 Wb / 1 s = 1 V' : 'Exactly 1.00 V (1 Wb = 1 V·s)'}</strong>
                    <span>Try 4× faster or 5 turns to see why RPM &amp; turns raise EMF.</span>
                  </div>
                ) : null}
                <section className="mx-controls-card" aria-label="Pull flux controls">
                  <div className="mx-controls-head">
                    <span>Flux pull test</span>
                    <strong>{volts.toFixed(2)} V peak</strong>
                  </div>
                  <PresetRow
                    label="Pull presets"
                    options={[
                      { id: 'def', label: pull.running ? 'Pulling…' : '▶ Pull 1 Wb / 1 s', active: loopFlux === 1 && loopSeconds === 1 && loopTurns === 1, onClick: () => startPull(1, 1, 1) },
                      ...(pulled ? [
                        { id: 'fast', label: '4× Faster', active: loopSeconds === 0.25, onClick: () => startPull(1, 0.25, 1) },
                        { id: 'turns', label: '5 Turns (5 V)', active: loopTurns === 5, onClick: () => startPull(1, 1, 5) },
                      ] : []),
                    ]}
                  />
                  {pulled ? (
                    <>
                      <Slider label="Flux Φ" unit="Wb" value={loopFlux} min={0.5} max={2} step={0.5} onChange={setLoopFlux} />
                      <Slider label="Time Δt" unit="s" value={loopSeconds} min={0.25} max={4} step={0.25} onChange={setLoopSeconds} digits={2} />
                      <Slider label="Turns N" unit="T" value={loopTurns} min={1} max={5} step={1} onChange={setLoopTurns} digits={0} />
                    </>
                  ) : null}
                </section>
              </>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: pulled ? 'Faraday Voltmeter · 1 Wb = 1 Volt-Second' : 'Faraday Voltmeter · Flux Pull Test',
      stageHint: pull.running ? `Inducing ${volts.toFixed(2)} V` : 'Click Pull preset to test',
      stage: <VoltsPicture fluxWb={loopFlux} remaining={loopFlux * (1 - pull.fraction)} volts={pull.running ? volts : 0} turns={loopTurns} />,
      inspectTitle: voltPrediction !== null ? 'Weber = Volt-Second' : 'Induced Voltage',
      inspectSummary: voltPrediction !== null ? 'Flux rate sets motor Back-EMF.' : 'Predict what 1 Wb leaving a 1-turn loop over 1 s reads.',
      inspect: (
        <MetricGrid
          title="Induced EMF"
          badge={pull.running ? 'Live Pull' : pulled ? 'Completed' : voltPrediction !== null ? 'Ready' : 'Predict first'}
          items={[
            { label: 'Flux Φ', value: `${loopFlux.toFixed(1)} Wb`, tone: 'blue' },
            { label: 'Turns N', value: `${loopTurns}`, tone: 'emerald' },
            { label: 'EMF V', value: pulled || pull.running ? `${volts.toFixed(2)} V` : '?', tone: 'amber' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Remaining flux" valueText={formatFlux(loopFlux * (1 - pull.fraction))} fraction={1 - pull.fraction} tone="blue" />
            <MetricBar label="Induced voltage" sublabel="N·Φ / Δt" valueText={pulled || pull.running ? `${volts.toFixed(2)} V` : '?'} fraction={pulled || pull.running ? Math.min(1, volts / 10) : 0} tone="amber" />
          </div>
        </MetricGrid>
      ),
      equation: voltPrediction !== null && pulled ? {
        label: 'Volt-Second Identity',
        formula: 'V = N · ΔΦ / Δt   →   1 Wb = 1 V·s',
        note: 'A spinning rotor sweeps flux past stator turns thousands of times per minute, generating Back-EMF.',
      } : undefined,
    },
    {
      id: 'check',
      label: 'Check',
      shortLabel: 'Check',
      title: 'Put the units to work',
      detail: 'One motor tooth check + full 6-unit chain.',
      question: '0.8 T across a 500 mm² tooth face. Total flux Φ is…',
      done: toothAnswer === CORRECT_TOOTH_PREDICTION,
      hint: toothAnswer === null
        ? { text: 'Convert 500 mm² to m² first (÷ 1,000,000).' }
        : toothAnswer === CORRECT_TOOTH_PREDICTION
          ? { text: 'Spot on ✓ 0.8 T × 0.0005 m² = 0.4 mWb.', tone: 'good' }
          : { text: '1 m² = 1,000,000 mm², so 500 mm² = 0.0005 m².', tone: 'bad' },
      onQuickKey: (idx) => {
        const ids: readonly ToothPrediction[] = ['four-hundred-mwb', 'point-four-mwb', 'kiloweber'];
        if (ids[idx]) setToothAnswer(ids[idx]);
      },
      accordion: {
        recommendedId: toothAnswer === CORRECT_TOOTH_PREDICTION ? 'result' : 'calc',
        items: [
          {
            id: 'calc',
            label: 'Motor tooth flux check',
            status: toothAnswer === CORRECT_TOOTH_PREDICTION ? 'done' : 'active',
            summary: toothAnswer === CORRECT_TOOTH_PREDICTION ? '0.4 mWb (400 µWb) ✓' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Check">0.8 T across a 500 mm² tooth face. Total flux Φ is…</LessonQuestion>
                <LessonChoices
                  label="Tooth flux calculation"
                  value={toothAnswer}
                  onChange={setToothAnswer}
                  correctId={CORRECT_TOOTH_PREDICTION}
                  options={[
                    { id: 'four-hundred-mwb', label: '400 mWb' },
                    { id: 'point-four-mwb', label: '0.4 mWb (400 µWb)' },
                    { id: 'kiloweber', label: '1.6 kWb' },
                  ]}
                />
                {toothAnswer !== null && toothAnswer !== CORRECT_TOOTH_PREDICTION ? (
                  <div className="mx-verdict is-warn" role="status">
                    <strong>Check mm² → m²</strong>
                    <span>1 m² = 1,000,000 mm², so 500 mm² = 0.0005 m².</span>
                  </div>
                ) : null}
              </>
            ),
          },
          {
            id: 'result',
            label: 'Unit chain locked in',
            status: toothAnswer === CORRECT_TOOTH_PREDICTION ? 'done' : 'locked',
            summary: toothAnswer === CORRECT_TOOTH_PREDICTION ? '0.8 T × 0.0005 m² = 0.4 mWb' : undefined,
            content: (
              <div className="mx-verdict is-good" role="status">
            <strong>Spot on ✓: 0.4 mWb (400 µWb)</strong>
            <span>0.8 T × 0.0005 m² = 0.0004 Wb = 0.4 mWb. Chapter 0 complete, ready for Lesson 1!</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Complete Magnetic Unit Chain · Click 1–6',
      stageHint: 'MMF → H → B → Φ → ℛ → Volts',
      stage: <ChainPicture focus={chainFocus} onFocus={setChainFocus} />,
      inspectTitle: 'Complete Unit Chain',
      inspectSummary: 'Every unit in motor engineering, linked in order.',
      inspect: (
        <MetricGrid
          title="Tooth Check Math"
          badge="Φ = B · A"
          items={[
            { label: 'Airgap B', value: '0.80 T', tone: 'blue' },
            { label: 'Tooth A', value: '0.0005 m²', tone: 'emerald' },
            { label: 'Flux Φ', value: toothAnswer === CORRECT_TOOTH_PREDICTION ? '0.4 mWb' : '?', tone: 'amber' },
          ]}
        >
          <p className="mx-micro-note">
            Notice why motor datasheets quote mWb and µWb: even a strong 0.8 T gap over a 5 cm² tooth holds only 0.4 mWb.
          </p>
        </MetricGrid>
      ),
    },
  ];

  return (
    <StepLessonFrame
      lessonId={LESSON_ID}
      eyebrow="Chapter 0 · 0.5"
      title="What is a Tesla?"
      steps={steps}
      stepId={stepId}
      onStep={(id) => setStepId(id as StepId)}
      inspectTitle="Magnetic Units"
      inspectSummary="Every unit defined by a real measurement."
      motorTakeaway="In every motor solve ahead, coils supply MMF (A·turns), steel shapes B (tesla), teeth carry Φ (mWb), and spin turns dΦ/dt into Back-EMF (volts)."
      terms={[
        { term: 'Tesla, T', definition: 'Flux density B: 1 T pushes 1 m of wire carrying 1 A with 1 N.' },
        { term: 'MMF (A·turns)', definition: 'Current × turns threading a magnetic loop.' },
        { term: 'Drive H (A/m)', definition: 'MMF per meter of path. Set only by the coil, not the core.' },
        { term: 'Permeability, μ', definition: 'B / H. Steel is ~4,000× air until it saturates near 1.6–1.8 T.' },
        { term: 'Weber, Wb', definition: 'Total flux Φ = B · A = 1 V·s. Motor teeth carry mWb and µWb.' },
        { term: 'Reluctance, ℛ', definition: 'Path resistance to flux: ℓ / (μ · A). Explored ahead in Chapter 1!' },
      ]}
      next={{ href: '/tutorials/follow-the-flux', label: 'Lesson 1 · Follow the Flux' }}
      onBackToCatalog={onBackToCatalog}
      onRestart={onRestart}
      onHeaderProgressChange={onHeaderProgressChange}
    />
  );
};

export const LearningLessonUnitsPrimer = restartable(LESSON_ID, UnitsPrimerLab);
