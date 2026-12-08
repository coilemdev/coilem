import React from 'react';
import { MetricBar, MetricGrid, PresetRow } from './foundationsShared';
import { LessonDriveTrain } from './LessonDriveTrain';
import { LessonChoices, LessonDock, LessonDockGroup, LessonQuestion, LessonSegmented } from './lab/LessonLab';
import type { LessonTerm } from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import { StepLessonFrame, predictionHint, restartable } from './lab/StepLesson';
import type { LessonStep, StepLessonProps } from './lab/StepLesson';
import { oneOf, useLessonSessionState } from './lessonSession';
import type { GearboxCameraPreset } from './LessonGearbox3D';
import {
  BENCH_ARM_INERTIA_KG_M2,
  BENCH_ROTOR_INERTIA_KG_M2,
  CHECK_MOTOR_RPM,
  CHECK_MOTOR_TORQUE_NM,
  CHECK_ROTOR_INERTIA_KG_M2,
  CORRECT_CHECK_PREDICTION,
  CORRECT_INERTIA_PREDICTION,
  CORRECT_MESH_PREDICTION,
  CORRECT_PLANETARY_PREDICTION,
  CORRECT_POWER_PREDICTION,
  INERTIA_RATIOS,
  PLANETARY_PRESETS,
  POWER_INPUT_POWER_W,
  POWER_INPUT_RPM,
  POWER_INPUT_TORQUE_NM,
  REAL_GEARBOX_EFFICIENCY,
  SPUR_INPUT_TEETH,
  SPUR_OUTPUT_OPTIONS,
  backdrivabilityBand,
  gearRatio,
  gearboxLossW,
  mechanicalPowerW,
  outputSpeedRpm,
  outputTorqueNm,
  reflectedInertiaKgM2,
  type CheckPrediction,
  type InertiaPrediction,
  type MeshPrediction,
  type PlanetaryPrediction,
  type PowerPrediction,
} from './gearPrimerLab';
import './learning.css';
import './maxwell.css';
import './motor-constants.css';
import './gear-primer.css';

/**
 * Primer (Chapter 7, right before Lesson 21) — Gear Ratios & Transmissions.
 *
 * 5 focused, zero-solver-wait interactive steps in the shared StepLessonFrame shell:
 *   1. Mesh      — Interlocking spur gears: N = Z_out / Z_in trades speed for torque
 *   2. Power     — Area diagram (Torque × Speed = Watts) + ideal vs. real efficiency
 *   3. Planetary — Live 2D planetary cutaway + 3D gearbox stages (N_total = N1 × N2)
 *   4. Inertia   — Why reflected rotor inertia scales as J × N² & backdrivability
 *   5. Check     — Interactive transmission workbench + quick check before Lesson 21
 */

const LESSON_ID = 'gear-primer';
type StepId = 'mesh' | 'power' | 'planetary' | 'inertia' | 'check';
const STEP_ORDER: readonly StepId[] = ['mesh', 'power', 'planetary', 'inertia', 'check'];

const LessonGearbox3D = React.lazy(() => (
  import('./LessonGearbox3D').then((module) => ({ default: module.LessonGearbox3D }))
));

const TERMS: readonly LessonTerm[] = [
  { term: 'Gear ratio (N:1)', definition: 'Ratio of output teeth to input teeth (Z_out ÷ Z_in). Speed divides by N; torque multiplies by N (times efficiency η).' },
  { term: 'Pitch circle', definition: 'The effective rolling circle of a gear. Two meshing gears roll along their pitch circles at the same tooth speed.' },
  { term: 'Mechanical power (P = τ · ω)', definition: 'Torque times angular speed (in rad/s). An ideal transmission preserves power; it cannot create Watts.' },
  { term: 'Transmission efficiency (η)', definition: 'Fraction of input power reaching the output shaft (typically ~90–96% per planetary stage); the rest becomes gear friction heat.' },
  { term: 'Planetary stage', definition: 'Coaxial gearset with a central sun (input), orbiting planets on a carrier (output), and a fixed outer ring: N = 1 + Z_ring ÷ Z_sun.' },
  { term: 'Reflected inertia (J × N²)', definition: 'How heavy the motor rotor feels when accelerated from the output side. Scales with gear ratio squared.' },
  { term: 'Backdrivability', definition: 'How easily an external push on the output joint turns the motor backward. Low N stays transparent; high N feels locked.' },
];

const useReducedMotion = (): boolean => {
  const [reduced, setReduced] = React.useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
};

/** Build a clean SVG path for an external spur gear with trapezoidal teeth. */
function externalGearPath(teeth: number, pitchR: number, addendum: number, dedendum: number, offsetRad = 0): string {
  const step = (2 * Math.PI) / teeth;
  const rOut = pitchR + addendum;
  const rIn = Math.max(6, pitchR - dedendum);
  const pts: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const c = offsetRad + i * step;
    const angles: ReadonlyArray<[number, number]> = [
      [c - 0.32 * step, rIn],
      [c - 0.16 * step, rOut],
      [c + 0.16 * step, rOut],
      [c + 0.32 * step, rIn],
    ];
    for (const [a, r] of angles) {
      pts.push(`${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`);
    }
  }
  return `M ${pts[0]} L ${pts.slice(1).join(' L ')} Z`;
}

/** Build an internal ring gear SVG path (outer solid ring with inward teeth). */
function internalRingPath(teeth: number, pitchR: number, outerR: number, addendum: number, dedendum: number): string {
  const step = (2 * Math.PI) / teeth;
  const rTip = pitchR - addendum;
  const rRoot = pitchR + dedendum;
  const inner: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const c = i * step + step / 2;
    const angles: ReadonlyArray<[number, number]> = [
      [c - 0.30 * step, rRoot],
      [c - 0.14 * step, rTip],
      [c + 0.14 * step, rTip],
      [c + 0.30 * step, rRoot],
    ];
    for (const [a, r] of angles) {
      inner.push(`${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`);
    }
  }
  const outer = `M ${outerR},0 A ${outerR},${outerR} 0 1,0 ${-outerR},0 A ${outerR},${outerR} 0 1,0 ${outerR},0 Z`;
  const hole = `M ${inner[0]} L ${inner.slice(1).join(' L ')} Z`;
  return `${outer} ${hole}`;
}

/** Step 1: Animated interlocking spur gears demonstrating N = Z_out / Z_in. */
function SpurMeshPicture({ outputTeeth, playing, revealed }: { outputTeeth: number; playing: boolean; revealed: boolean }) {
  const reduced = useReducedMotion();
  const ratio = gearRatio(outputTeeth, SPUR_INPUT_TEETH);
  const [angleDeg, setAngleDeg] = React.useState(0);

  React.useEffect(() => {
    if (!playing || reduced) return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setAngleDeg((prev) => prev + dt * 78); // ~13 rpm visual input speed
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [playing, reduced]);

  // Keep both gears comfortably inside viewBox 600×360 regardless of ratio.
  const modulePx = outputTeeth >= 48 ? 4.4 : outputTeeth >= 36 ? 5.2 : 6.4;
  const rIn = (SPUR_INPUT_TEETH * modulePx) / 2;
  const rOut = (outputTeeth * modulePx) / 2;
  const addendum = modulePx * 0.9;
  const dedendum = modulePx * 1.1;

  const totalSpan = rIn + rOut;
  const centerOffset = (rOut - rIn) * 0.45;
  const cxIn = 300 - totalSpan / 2 - centerOffset * 0.35;
  const cxOut = cxIn + rIn + rOut;
  const cy = 186;

  // Exact tooth phase alignment at contact point (angle 0 on input meets angle PI on output)
  const outOffsetRad = Math.PI / outputTeeth;
  const inPath = React.useMemo(
    () => externalGearPath(SPUR_INPUT_TEETH, rIn, addendum, dedendum, 0),
    [addendum, dedendum, rIn],
  );
  const outPath = React.useMemo(
    () => externalGearPath(outputTeeth, rOut, addendum, dedendum, outOffsetRad),
    [addendum, dedendum, outOffsetRad, outputTeeth, rOut],
  );

  const outAngleDeg = -angleDeg / ratio;
  const inTurns = (angleDeg / 360) % 10;
  const outTurns = Math.abs(outAngleDeg / 360) % 10;
  const meshX = cxIn + rIn;

  return (
    <svg
      className="gear-primer-svg"
      viewBox="0 0 600 364"
      role="img"
      aria-label={`Meshing gears: ${SPUR_INPUT_TEETH}-tooth input pinion driving ${outputTeeth}-tooth output gear (${ratio}:1 ratio)`}
    >
      <text className="gear-primer-caption" x="300" y="24" textAnchor="middle">
        Teeth lock 1-for-1 at the contact point · same rim speed, {ratio}× longer lever arm
      </text>

      {/* Input pinion (amber) */}
      <g transform={`translate(${cxIn.toFixed(1)} ${cy})`}>
        <g transform={`rotate(${angleDeg.toFixed(2)})`}>
          <path className="gear-primer-gear-in" d={inPath} />
          <line className="gear-primer-spoke" x1="0" y1="0" x2={rIn * 0.72} y2="0" />
          <circle className="gear-primer-marker-in" cx={rIn * 0.62} cy="0" r="4.5" />
        </g>
        <circle className="gear-primer-pitch" r={rIn} />
        <circle className="gear-primer-hub" r="9" />
      </g>

      {/* Output gear (cyan) */}
      <g transform={`translate(${cxOut.toFixed(1)} ${cy})`}>
        <g transform={`rotate(${outAngleDeg.toFixed(2)})`}>
          <path className="gear-primer-gear-out" d={outPath} />
          <line className="gear-primer-spoke" x1="0" y1="0" x2={-rOut * 0.78} y2="0" />
          <line className="gear-primer-spoke" x1="0" y1={-rOut * 0.78} x2="0" y2={rOut * 0.78} opacity="0.45" />
          <circle className="gear-primer-marker-out" cx={-rOut * 0.68} cy="0" r="5" />
        </g>
        <circle className="gear-primer-pitch" r={rOut} />
        <circle className="gear-primer-hub" r="11" />
      </g>

      {/* Contact force arrow at pitch point */}
      <g transform={`translate(${meshX.toFixed(1)} ${cy})`}>
        <line x1="0" y1="-26" x2="0" y2="26" stroke="#fbbf24" strokeWidth="2.2" />
        <path d="M 0 32 L -6 20 L 6 20 Z" fill="#fbbf24" />
        <line x1="0" y1="-56" x2="0" y2="-30" stroke="rgba(251, 191, 36, 0.45)" strokeWidth="1" strokeDasharray="2 2" />
        <rect x="-30" y="-76" width="60" height="20" rx="6" fill="rgba(11, 14, 22, 0.92)" stroke="rgba(251, 191, 36, 0.45)" />
        <text className="gear-primer-mono is-amber" x="0" y="-62" textAnchor="middle">F_tooth</text>
      </g>

      {/* Live readout cards at bottom */}
      <rect className="gear-primer-card is-amber" x="18" y="302" width="272" height="50" rx="10" />
      <text className="gear-primer-label" x="32" y="322">Input pinion · {SPUR_INPUT_TEETH} teeth</text>
      <text className="gear-primer-mono is-amber" x="32" y="341">
        Turns: {inTurns.toFixed(2)} · 1.0× speed · 1× τ
      </text>

      <rect className="gear-primer-card is-cyan" x="310" y="302" width="272" height="50" rx="10" />
      <text className="gear-primer-label" x="324" y="322">Output gear · {outputTeeth} teeth ({ratio}:1)</text>
      <text className="gear-primer-mono is-cyan" x="324" y="341">
        {revealed
          ? `Turns: ${outTurns.toFixed(2)} · 1/${ratio} speed · ${ratio}× τ`
          : 'Predict turns, then press Spin'}
      </text>
    </svg>
  );
}

/** Step 2: Conservation of Power area diagram (Torque × Speed = Area = Watts). */
function PowerAreaPicture({ ratio, realEfficiency, revealed }: { ratio: number; realEfficiency: boolean; revealed: boolean }) {
  const eta = realEfficiency ? REAL_GEARBOX_EFFICIENCY : 1;
  const outTorque = outputTorqueNm(POWER_INPUT_TORQUE_NM, ratio, eta);
  const outRpm = outputSpeedRpm(POWER_INPUT_RPM, ratio);
  const outPower = mechanicalPowerW(outTorque, outRpm);
  const lossW = gearboxLossW(POWER_INPUT_POWER_W, eta);

  // Plot region: x = speed (0..1100 rpm), y = torque (0..11 N·m)
  const plot = { x: 74, y: 54, w: 486, h: 222 };
  const xMax = 1100;
  const yMax = 11;
  const px = (rpm: number) => plot.x + (Math.min(rpm, xMax) / xMax) * plot.w;
  const py = (nm: number) => plot.y + plot.h - (Math.min(nm, yMax) / yMax) * plot.h;

  // Constant 100 W hyperbola: τ = 100 / (rpm * 2π/60)
  const hyperbolaPts: string[] = [];
  for (let rpm = 90; rpm <= 1080; rpm += 14) {
    const nm = POWER_INPUT_POWER_W / (rpm * ((2 * Math.PI) / 60));
    if (nm <= yMax) hyperbolaPts.push(`${px(rpm).toFixed(1)},${py(nm).toFixed(1)}`);
  }

  const inRectX = plot.x;
  const inRectY = py(POWER_INPUT_TORQUE_NM);
  const inRectW = px(POWER_INPUT_RPM) - plot.x;
  const inRectH = plot.y + plot.h - inRectY;

  const idealOutTorque = outputTorqueNm(POWER_INPUT_TORQUE_NM, ratio, 1);
  const outRectY = py(outTorque);
  const idealRectY = py(idealOutTorque);
  const outRectW = Math.max(8, px(outRpm) - plot.x);
  const outRectH = plot.y + plot.h - outRectY;
  const lossRectH = Math.max(0, outRectY - idealRectY);

  return (
    <svg
      className="gear-primer-svg"
      viewBox="0 0 600 364"
      role="img"
      aria-label={`Power area diagram: motor 1.0 N·m at 955 rpm (100 W) versus ${ratio}:1 output ${outTorque.toFixed(1)} N·m at ${Math.round(outRpm)} rpm (${Math.round(outPower)} W)`}
    >
      <text className="gear-primer-caption" x="300" y="24" textAnchor="middle">
        Rectangle area = Torque × Speed = Power (W) · every ratio lands on the 100 W hyperbola
      </text>

      {/* Grid lines */}
      {[2, 4, 6, 8, 10].map((t) => (
        <g key={`y-${t}`}>
          <line className="gear-primer-grid" x1={plot.x} y1={py(t)} x2={plot.x + plot.w} y2={py(t)} />
          <text className="gear-primer-caption" x={plot.x - 10} y={py(t) + 4} textAnchor="end">{t}</text>
        </g>
      ))}
      {[200, 400, 600, 800, 1000].map((r) => (
        <g key={`x-${r}`}>
          <line className="gear-primer-grid" x1={px(r)} y1={plot.y} x2={px(r)} y2={plot.y + plot.h} />
          <text className="gear-primer-caption" x={px(r)} y={plot.y + plot.h + 18} textAnchor="middle">{r}</text>
        </g>
      ))}

      {/* Axes */}
      <line className="gear-primer-axis" x1={plot.x} y1={plot.y + plot.h} x2={plot.x + plot.w} y2={plot.y + plot.h} />
      <line className="gear-primer-axis" x1={plot.x} y1={plot.y} x2={plot.x} y2={plot.y + plot.h} />
      <text className="gear-primer-caption" x={plot.x} y={plot.y - 10}>Torque τ (N·m) ↑</text>
      <text className="gear-primer-caption" x={plot.x + plot.w} y={plot.y + plot.h + 34} textAnchor="end">Speed ω (rpm) →</text>

      {/* Constant 100 W hyperbola */}
      {revealed ? (
        <>
          <polyline
            fill="none"
            stroke="rgba(226, 232, 240, 0.45)"
            strokeWidth="1.8"
            strokeDasharray="5 4"
            points={hyperbolaPts.join(' ')}
          />
          <text className="gear-primer-caption" x={px(410)} y={py(3.4)} textAnchor="start">
            constant 100 W hyperbola
          </text>
        </>
      ) : null}

      {/* Motor input rectangle (amber) */}
      <rect className="gear-primer-rect-in" x={inRectX} y={inRectY} width={inRectW} height={inRectH} rx="3" />
      <circle cx={px(POWER_INPUT_RPM)} cy={py(POWER_INPUT_TORQUE_NM)} r="5" fill="#fbbf24" />
      <text className="gear-primer-mono is-amber" x={px(POWER_INPUT_RPM) - 6} y={inRectY - 8} textAnchor="end">
        Motor in: 1.0 N·m × 955 rpm = 100 W
      </text>

      {/* Gearbox output rectangle (cyan) */}
      {revealed ? (
        <>
          {realEfficiency && lossRectH > 1 ? (
            <rect className="gear-primer-rect-loss" x={plot.x} y={idealRectY} width={outRectW} height={lossRectH} rx="2" />
          ) : null}
          <rect className="gear-primer-rect-out" x={plot.x} y={outRectY} width={outRectW} height={outRectH} rx="3" />
          <circle cx={px(outRpm)} cy={outRectY} r="5.5" fill="#38bdf8" />
          <text
            className="gear-primer-mono is-cyan"
            x={Math.min(plot.x + plot.w - 10, px(outRpm) + 12)}
            y={Math.max(plot.y + 18, outRectY + 4)}
            textAnchor="start"
          >
            {ratio}:1 out: {outTorque.toFixed(1)} N·m × {Math.round(outRpm)} rpm = {Math.round(outPower)} W
          </text>
          {realEfficiency ? (
            <text
              className="gear-primer-mono is-rose"
              x={Math.min(plot.x + plot.w - 10, px(outRpm) + 12)}
              y={Math.max(plot.y + 34, outRectY + 20)}
              textAnchor="start"
            >
              Friction heat lost: {lossW.toFixed(0)} W ({Math.round(eta * 100)}% η)
            </text>
          ) : null}
        </>
      ) : (
        <text className="gear-primer-caption" x={plot.x + plot.w / 2} y={plot.y + 92} textAnchor="middle">
          Predict output power on the left to reveal the {ratio}:1 output rectangle.
        </text>
      )}

      {/* Bottom summary cards */}
      <rect className="gear-primer-card is-amber" x="34" y="316" width="252" height="40" rx="9" />
      <text className="gear-primer-mono is-amber" x="160" y="341" textAnchor="middle">
        Input: 100 W  (fast, light torque)
      </text>
      <rect className="gear-primer-card is-cyan" x="314" y="316" width="252" height="40" rx="9" />
      <text className="gear-primer-mono is-cyan" x="440" y="341" textAnchor="middle">
        {revealed
          ? `Output: ${Math.round(outPower)} W  (${ratio}× τ, 1/${ratio} rpm)`
          : 'Output: ? W'}
      </text>
    </svg>
  );
}

/** Step 3: Live 2D planetary stage cutaway (Sun → 3 Planets on Carrier inside fixed Ring). */
function PlanetaryCutawayPicture({ presetIndex, playing }: { presetIndex: number; playing: boolean }) {
  const reduced = useReducedMotion();
  const preset = PLANETARY_PRESETS[presetIndex] ?? PLANETARY_PRESETS[1];
  const [sunDeg, setSunDeg] = React.useState(0);

  React.useEffect(() => {
    if (!playing || reduced) return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setSunDeg((prev) => prev + dt * 110);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [playing, reduced]);

  // Visual stage uses the preset's sun/planet/ring tooth counts (for 20:1, shows stage 2 = 5:1 + stage badge)
  const stageRatio = 1 + preset.ringTeeth / preset.sunTeeth;
  const cx = 210;
  const cy = 186;
  const ringPitchR = 114;
  const modulePx = (2 * ringPitchR) / preset.ringTeeth;
  const sunR = (preset.sunTeeth * modulePx) / 2;
  const planetR = (preset.planetTeeth * modulePx) / 2;
  const carrierR = sunR + planetR;
  const addendum = Math.min(5.5, modulePx * 0.85);
  const dedendum = Math.min(6.5, modulePx * 1.05);

  const sunPath = React.useMemo(
    () => externalGearPath(preset.sunTeeth, sunR, addendum, dedendum, 0),
    [addendum, dedendum, preset.sunTeeth, sunR],
  );
  const planetPath = React.useMemo(
    () => externalGearPath(preset.planetTeeth, planetR, addendum, dedendum, Math.PI / preset.planetTeeth),
    [addendum, dedendum, planetR, preset.planetTeeth],
  );
  const ringPath = React.useMemo(
    () => internalRingPath(preset.ringTeeth, ringPitchR, ringPitchR + 18, addendum, dedendum),
    [addendum, dedendum, preset.ringTeeth],
  );

  // Exact planetary kinematics: carrier rotates at ω_sun / N; planet spins backwards in carrier frame.
  const carrierDeg = sunDeg / stageRatio;
  const planetSpinDeg = -((sunDeg - carrierDeg) * (preset.sunTeeth / preset.planetTeeth));

  return (
    <svg
      className="gear-primer-svg"
      viewBox="0 0 600 364"
      role="img"
      aria-label={`Planetary gear stage cutaway: ${preset.label} ratio with central sun, three orbiting planets on a carrier, and fixed outer ring`}
    >
      <text className="gear-primer-caption" x="300" y="22" textAnchor="middle">
        Coaxial planetary stage · Sun spins fast (in), 3 planets share the load, Carrier turns slow (out)
      </text>

      <g transform={`translate(${cx} ${cy})`}>
        {/* Fixed outer ring */}
        <path className="gear-primer-gear-ring" fillRule="evenodd" d={ringPath} />

        {/* Carrier orbit circle */}
        <circle className="gear-primer-carrier" r={carrierR} />

        {/* Rotating carrier + 3 orbiting planets */}
        <g transform={`rotate(${carrierDeg.toFixed(2)})`}>
          {[0, 120, 240].map((a) => {
            const rad = (a * Math.PI) / 180;
            const px = carrierR * Math.cos(rad);
            const py = carrierR * Math.sin(rad);
            return (
              <g key={a}>
                <line x1="0" y1="0" x2={px} y2={py} stroke="rgba(52, 211, 153, 0.45)" strokeWidth="3.5" />
                <g transform={`translate(${px.toFixed(2)} ${py.toFixed(2)}) rotate(${planetSpinDeg.toFixed(2)})`}>
                  <path className="gear-primer-gear-planet" d={planetPath} />
                  <circle className="gear-primer-marker-planet" cx={planetR * 0.56} cy="0" r="3.4" />
                  <circle className="gear-primer-hub" r="5" />
                </g>
              </g>
            );
          })}
          {/* Carrier output pointer */}
          <circle cx={carrierR} cy="0" r="4.5" fill="#34d399" />
        </g>

        {/* Central sun input */}
        <g transform={`rotate(${sunDeg.toFixed(2)})`}>
          <path className="gear-primer-gear-in" d={sunPath} />
          <circle className="gear-primer-marker-in" cx={sunR * 0.52} cy="0" r="3.5" />
          <circle className="gear-primer-hub" r="6" />
        </g>
      </g>

      {/* Right-hand legend & stage stack */}
      <g transform="translate(364 56)">
        <rect className="gear-primer-card is-amber" x="0" y="0" width="212" height="58" rx="10" />
        <text className="gear-primer-label" x="14" y="22">Sun gear (Input)</text>
        <text className="gear-primer-mono is-amber" x="14" y="42">
          {preset.sunTeeth} teeth · motor shaft
        </text>

        <rect className="gear-primer-card is-emerald" x="0" y="70" width="212" height="58" rx="10" />
        <text className="gear-primer-label" x="14" y="92">3 Planets + Carrier (Out)</text>
        <text className="gear-primer-mono is-emerald" x="14" y="112">
          {preset.planetTeeth}t each · 1/{stageRatio} speed
        </text>

        <rect className="gear-primer-card" x="0" y="140" width="212" height="58" rx="10" />
        <text className="gear-primer-label" x="14" y="162">Outer Ring (Fixed)</text>
        <text className="gear-primer-mono is-muted" x="14" y="182">
          {preset.ringTeeth} inward teeth · bolted
        </text>

        <rect className="gear-primer-card is-cyan" x="0" y="212" width="212" height="72" rx="10" />
        <text className="gear-primer-label" x="14" y="234">
          {preset.stages.length > 1 ? 'Stacked 2-stage ratio' : 'Single-stage formula'}
        </text>
        <text className="gear-primer-mono is-cyan" x="14" y="254">
          {preset.stages.length > 1
            ? `${preset.stages.join(' × ')} = ${preset.ratio}:1`
            : `1 + ${preset.ringTeeth} ÷ ${preset.sunTeeth} = ${preset.ratio}:1`}
        </text>
        <text className="gear-primer-caption" x="14" y="274">
          {preset.stages.length > 1 ? 'Stages multiply inline!' : 'Fits inside motor OD'}
        </text>
      </g>
    </svg>
  );
}

/** Step 4: Reflected rotor inertia (J × N²) — pushing the output arm backward. */
function ReflectedInertiaPicture({ ratio, nudgeNonce, revealed }: { ratio: number; nudgeNonce: number; revealed: boolean }) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = React.useState(0); // 0 → 1 impulse pulse

  React.useEffect(() => {
    if (nudgeNonce === 0) return undefined;
    if (reduced) { setPhase(1); return undefined; }
    let raf = 0;
    const start = performance.now();
    const durMs = 950;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durMs);
      // Smooth back-and-forth swing of the output arm
      const ease = Math.sin(t * Math.PI);
      setPhase(ease);
      if (t < 1) raf = window.requestAnimationFrame(tick);
      else setPhase(0);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [nudgeNonce, reduced]);

  const armSwingDeg = 12 * phase;
  const rotorSwingDeg = armSwingDeg * ratio;
  const refJ = reflectedInertiaKgM2(BENCH_ROTOR_INERTIA_KG_M2, ratio);
  const multipleOfArm = refJ / BENCH_ARM_INERTIA_KG_M2;
  const feel = backdrivabilityBand(ratio);

  const toneClass = feel.tone === 'emerald' ? 'is-emerald' : feel.tone === 'amber' ? 'is-amber' : 'is-rose';
  const barFrac = Math.min(1, Math.log10(1 + multipleOfArm * 9) / Math.log10(1 + 16 * 9));

  return (
    <svg
      className="gear-primer-svg"
      viewBox="0 0 600 364"
      role="img"
      aria-label={`Reflected inertia at ${ratio}:1: nudging the output arm by 12 degrees whips the rotor by ${12 * ratio} degrees, multiplying felt inertia by ${ratio * ratio}`}
    >
      <text className="gear-primer-caption" x="300" y="24" textAnchor="middle">
        Push the output arm by 12° → rotor must whip {12 * ratio}° ({ratio}× faster) AND push back {ratio}× harder
      </text>

      {/* Left: Output arm */}
      <g transform="translate(110 156)">
        <circle cx="0" cy="0" r="62" fill="rgba(56, 189, 248, 0.06)" stroke="rgba(56, 189, 248, 0.25)" strokeDasharray="4 4" />
        <g transform={`rotate(${(-30 + armSwingDeg).toFixed(2)})`}>
          <rect x="-8" y="-8" width="84" height="16" rx="8" fill="rgba(56, 189, 248, 0.24)" stroke="#38bdf8" strokeWidth="2" />
          <circle cx="68" cy="0" r="7" fill="#38bdf8" />
        </g>
        <circle className="gear-primer-hub" r="10" />
        <text className="gear-primer-label" x="0" y="86" textAnchor="middle">Output arm</text>
        <text className="gear-primer-mono is-cyan" x="0" y="104" textAnchor="middle">Δθ = 12°</text>
      </g>

      {/* Middle: Gearbox showing N × N = N² */}
      <g transform="translate(222 92)">
        <rect className="gear-primer-card is-amber" x="0" y="0" width="156" height="128" rx="12" />
        <text className="gear-primer-mono is-amber" x="78" y="28" textAnchor="middle" fontSize="16">{ratio}:1 Gearbox</text>
        <text className="gear-primer-caption" x="78" y="54" textAnchor="middle">1. Rotor α = {ratio}× faster</text>
        <text className="gear-primer-caption" x="78" y="74" textAnchor="middle">2. Torque × {ratio} back</text>
        <line x1="20" y1="88" x2="136" y2="88" stroke="rgba(245, 158, 11, 0.35)" />
        <text className="gear-primer-mono is-amber" x="78" y="112" textAnchor="middle">
          {revealed ? `Total = ${ratio}² = ${(ratio * ratio).toLocaleString()}×` : 'Total = ?×'}
        </text>
      </g>

      {/* Right: Fast spinning motor rotor */}
      <g transform="translate(490 156)">
        <circle cx="0" cy="0" r="56" fill="rgba(245, 158, 11, 0.08)" stroke="rgba(245, 158, 11, 0.35)" strokeWidth="2" />
        <g transform={`rotate(${rotorSwingDeg.toFixed(1)})`}>
          <circle cx="0" cy="0" r="40" fill="rgba(245, 158, 11, 0.2)" stroke="#fbbf24" strokeWidth="2.2" />
          <line x1="-38" y1="0" x2="38" y2="0" stroke="#fbbf24" strokeWidth="2.5" />
          <line x1="0" y1="-38" x2="0" y2="38" stroke="rgba(251, 191, 36, 0.5)" strokeWidth="2" />
          <circle cx="30" cy="0" r="4.5" fill="#fbbf24" />
        </g>
        <circle className="gear-primer-hub" r="8" />
        <text className="gear-primer-label" x="0" y="86" textAnchor="middle">Motor rotor</text>
        <text className="gear-primer-mono is-amber" x="0" y="104" textAnchor="middle">
          Δθ = {(12 * ratio).toLocaleString()}° ({(ratio / 30).toFixed(1)} turns)
        </text>
      </g>

      {/* Bottom Backdrivability & Feel bar */}
      <rect className={`gear-primer-card ${toneClass}`} x="34" y="280" width="532" height="72" rx="12" />
      <text className="gear-primer-label" x="52" y="304">
        Reflected inertia at output: {revealed ? `${refJ.toFixed(refJ < 0.01 ? 4 : 3)} kg·m² (${multipleOfArm < 1 ? multipleOfArm.toFixed(2) : multipleOfArm.toFixed(1)}× arm)` : 'Predict on the left'}
      </text>
      <text className={`gear-primer-mono ${toneClass}`} x="548" y="304" textAnchor="end">
        {revealed ? feel.label : '—'}
      </text>
      <rect x="52" y="318" width="496" height="8" rx="4" fill="rgba(148, 163, 184, 0.16)" />
      {revealed ? (
        <rect
          x="52"
          y="318"
          width={Math.max(12, 496 * barFrac)}
          height="8"
          rx="4"
          fill={feel.tone === 'emerald' ? '#34d399' : feel.tone === 'amber' ? '#fbbf24' : '#f87171'}
        />
      ) : null}
      <text className="gear-primer-caption" x="52" y="342">
        {revealed ? feel.note : 'Click "Nudge arm 12°" or pick a prediction to compare ratios.'}
      </text>
    </svg>
  );
}

/** Step 5: Interactive Transmission Workbench tying all 4 laws together. */
function TransmissionWorkbench({ ratio }: { ratio: number }) {
  const outTorque = outputTorqueNm(CHECK_MOTOR_TORQUE_NM, ratio, 1);
  const outRpm = outputSpeedRpm(CHECK_MOTOR_RPM, ratio);
  const powerW = mechanicalPowerW(CHECK_MOTOR_TORQUE_NM, CHECK_MOTOR_RPM);
  const refJ = reflectedInertiaKgM2(CHECK_ROTOR_INERTIA_KG_M2, ratio);
  const feel = backdrivabilityBand(ratio);

  return (
    <div className="gear-primer-workbench motor-constants-lab">
      <LessonDriveTrain
        ratio={ratio}
        batteryText="48 V"
        jointName="Joint"
        motor={{
          speedRpm: CHECK_MOTOR_RPM,
          torqueText: `${CHECK_MOTOR_TORQUE_NM.toFixed(1)} N·m`,
          speedText: `${CHECK_MOTOR_RPM.toLocaleString()} rpm`,
        }}
        joint={{
          speedRpm: outRpm,
          torqueText: `${outTorque.toFixed(1)} N·m`,
          speedText: `${Math.round(outRpm).toLocaleString()} rpm`,
        }}
        gearNote={`Reflected J × ${ratio * ratio}`}
      />
      <div className="gear-primer-wb-grid">
        <div className="gear-primer-wb-card">
          <span>Output torque (× N)</span>
          <strong className="is-cyan">{outTorque.toFixed(1)} N·m</strong>
          <small>{CHECK_MOTOR_TORQUE_NM.toFixed(1)} N·m × {ratio}</small>
        </div>
        <div className="gear-primer-wb-card">
          <span>Output speed (÷ N)</span>
          <strong className="is-amber">{Math.round(outRpm).toLocaleString()} rpm</strong>
          <small>{CHECK_MOTOR_RPM.toLocaleString()} rpm ÷ {ratio}</small>
        </div>
        <div className="gear-primer-wb-card">
          <span>Mechanical power (unchanged)</span>
          <strong className="is-emerald">{Math.round(powerW)} W</strong>
          <small>τ · ω stays identical across N</small>
        </div>
        <div className="gear-primer-wb-card">
          <span>Reflected rotor inertia (× N²)</span>
          <strong className={feel.tone === 'emerald' ? 'is-emerald' : feel.tone === 'amber' ? 'is-amber' : 'is-rose'}>
            {refJ.toFixed(refJ < 0.01 ? 4 : 3)} kg·m²
          </strong>
          <small>{feel.label} ({(ratio * ratio).toLocaleString()}× bare rotor)</small>
        </div>
      </div>
    </div>
  );
}

const GearPrimerLab: React.FC<StepLessonProps & { onRestart: () => void }> = ({
  onBackToCatalog,
  onHeaderProgressChange,
  onRestart,
}) => {
  const [stepId, setStepId] = useLessonSessionState<StepId>(LESSON_ID, 'step', 'mesh', oneOf(STEP_ORDER));

  // Step 1: Spur mesh
  const [meshPrediction, setMeshPrediction] = useLessonSessionState<MeshPrediction | null>(
    LESSON_ID, 'meshPrediction', null, (v): v is MeshPrediction | null => v === null || v === 'third' || v === 'same' || v === 'triple',
  );
  const [meshSpun, setMeshSpun] = useLessonSessionState<boolean>(LESSON_ID, 'meshSpun', false, (v): v is boolean => typeof v === 'boolean');
  const [outputTeeth, setOutputTeeth] = React.useState<number>(36);
  const [meshPlaying, setMeshPlaying] = React.useState(true);

  // Step 2: Conservation of power
  const [powerPrediction, setPowerPrediction] = useLessonSessionState<PowerPrediction | null>(
    LESSON_ID, 'powerPrediction', null, (v): v is PowerPrediction | null => v === null || v === 'fifth' || v === 'same' || v === 'five-x',
  );
  const [powerRatio, setPowerRatio] = React.useState<number>(5);
  const [realEff, setRealEff] = React.useState<boolean>(false);

  // Step 3: Planetary stages
  const [planetaryPrediction, setPlanetaryPrediction] = useLessonSessionState<PlanetaryPrediction | null>(
    LESSON_ID, 'planetaryPrediction', null, (v): v is PlanetaryPrediction | null => v === null || v === 'multiply' || v === 'add' || v === 'cap',
  );
  const [planetaryPresetIndex, setPlanetaryPresetIndex] = React.useState<number>(1); // 5:1
  const [planetaryView, setPlanetaryView] = React.useState<'2d' | '3d'>('2d');
  const [camera, setCamera] = React.useState<{ preset: GearboxCameraPreset; nonce: number }>({ preset: 'angle', nonce: 0 });
  const [gearDockSlot, setGearDockSlot] = React.useState<HTMLSpanElement | null>(null);

  // Step 4: Reflected inertia
  const [inertiaPrediction, setInertiaPrediction] = useLessonSessionState<InertiaPrediction | null>(
    LESSON_ID, 'inertiaPrediction', null, (v): v is InertiaPrediction | null => v === null || v === 'double' || v === 'quadruple' || v === 'same',
  );
  const [inertiaRatio, setInertiaRatio] = React.useState<number>(10);
  const [nudgeNonce, setNudgeNonce] = React.useState<number>(0);

  // Step 5: Check & workbench
  const [checkPrediction, setCheckPrediction] = useLessonSessionState<CheckPrediction | null>(
    LESSON_ID, 'checkPrediction', null, (v): v is CheckPrediction | null => v === null || v === 'half-torque' || v === 'six-x' || v === 'more-power',
  );
  const [workbenchRatio, setWorkbenchRatio] = React.useState<number>(6);

  const meshDone = meshPrediction !== null && meshSpun;
  const powerDone = powerPrediction !== null;
  const planetaryDone = planetaryPrediction !== null;
  const inertiaDone = inertiaPrediction !== null;
  const checkDone = checkPrediction === CORRECT_CHECK_PREDICTION;

  const spurRatio = gearRatio(outputTeeth, SPUR_INPUT_TEETH);
  const activePlanetary = PLANETARY_PRESETS[planetaryPresetIndex] ?? PLANETARY_PRESETS[1];
  const powerEta = realEff ? REAL_GEARBOX_EFFICIENCY : 1;
  const powerOutTorque = outputTorqueNm(POWER_INPUT_TORQUE_NM, powerRatio, powerEta);
  const powerOutRpm = outputSpeedRpm(POWER_INPUT_RPM, powerRatio);
  const powerOutW = mechanicalPowerW(powerOutTorque, powerOutRpm);
  const inertiaRefJ = reflectedInertiaKgM2(BENCH_ROTOR_INERTIA_KG_M2, inertiaRatio);
  const inertiaBand = backdrivabilityBand(inertiaRatio);

  const steps: LessonStep[] = [
    // ── Step 1: Meshing Spur Gears ──
    {
      id: 'mesh',
      label: 'Gear ratio',
      shortLabel: 'Ratio',
      title: 'Teeth, radius & gear ratio',
      detail: 'Two meshing gears move tooth-for-tooth. Counting teeth tells you both the speed drop and the torque boost.',
      question: 'A 12-tooth motor gear drives a 36-tooth output gear (3:1). When the motor spins 1 full turn, the output gear turns…',
      done: meshDone,
      hint: predictionHint(meshPrediction, CORRECT_MESH_PREDICTION, meshSpun, {
        predict: 'Pick your prediction (keys 1–3).',
        tryIt: 'Press "Spin & measure" below to watch the teeth count out one turn.',
        explain: '12 teeth advance on both gears: 12 ÷ 36 = 1/3 turn, while the 3× longer radius multiplies torque by 3×.',
      }),
      verdict: meshDone ? {
        title: meshPrediction === CORRECT_MESH_PREDICTION ? 'Exact: 1/3 turn, 3× torque' : '1/3 turn (3× slower, 3× stronger)',
        detail: 'Same tooth force F acts on a 3× longer lever arm (r_out = 3 · r_in), trading speed for torque.',
        tone: meshPrediction === CORRECT_MESH_PREDICTION ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const opts: MeshPrediction[] = ['third', 'same', 'triple'];
        if (opts[idx]) setMeshPrediction(opts[idx]);
      },
      accordion: {
        recommendedId: meshPrediction === null ? 'predict' : 'controls',
        items: [
          {
            id: 'predict',
            label: 'Predict: 12t → 36t output turns',
            status: meshPrediction !== null ? 'done' : 'active',
            summary: meshPrediction === 'third' ? '1/3 turn (3× torque)' : meshPrediction === 'same' ? '1 full turn' : meshPrediction === 'triple' ? '3 full turns' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">A 12-tooth motor gear drives a 36-tooth output gear (3:1). When the motor spins 1 full turn, the output gear turns…</LessonQuestion>
                <LessonChoices
                  label="Output turns prediction"
                  value={meshPrediction}
                  correctId={meshDone ? CORRECT_MESH_PREDICTION : undefined}
                  onChange={setMeshPrediction}
                  options={[
                    { id: 'third', label: '1/3 of a turn (3× slower, 3× torque)' },
                    { id: 'same', label: '1 full turn (same speed)' },
                    { id: 'triple', label: '3 full turns (3× faster)' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: meshDone ? 'Swap output gear teeth' : 'Spin & measure 3:1 mesh',
            status: meshDone ? 'done' : meshPrediction !== null ? 'active' : 'locked',
            summary: meshDone ? `${spurRatio}:1 (${outputTeeth}t)` : undefined,
            content: !meshSpun ? (
              <>
                <p className="lesson-lab-note">Watch 12 teeth advance on both gears as the input pinion makes one full turn.</p>
                <button
                  type="button"
                  className="learning-primary-button"
                  onClick={() => { setMeshSpun(true); setMeshPlaying(true); }}
                >
                  Spin &amp; measure 3:1 mesh
                </button>
              </>
            ) : (
              <>
                <div className={`mx-verdict is-${meshPrediction === CORRECT_MESH_PREDICTION ? 'good' : 'warn'}`} role="status">
                  <strong>{meshPrediction === CORRECT_MESH_PREDICTION ? 'Exact: 1/3 turn, 3× torque' : '1/3 turn (3× slower, 3× stronger)'}</strong>
                  <span>Same tooth force F acts on a 3× longer lever arm (r_out = 3·r_in), trading speed for torque.</span>
                </div>
                <PresetRow
                  label="Output gear teeth"
                  options={SPUR_OUTPUT_OPTIONS.map((z) => ({
                    id: String(z),
                    label: `${z / SPUR_INPUT_TEETH}:1 (${z}t)`,
                    active: outputTeeth === z,
                    onClick: () => setOutputTeeth(z),
                  }))}
                />
              </>
            ),
          },
        ],
      },
      stage: <SpurMeshPicture outputTeeth={outputTeeth} playing={meshDone ? meshPlaying : false} revealed={meshDone} />,
      stageLabel: `Meshing spur gears · ${SPUR_INPUT_TEETH}t → ${outputTeeth}t (${spurRatio}:1)`,
      centered: true,
      dock: meshDone ? (
        <LessonDock
          tabs={[{ id: 'mesh', label: 'Spur mesh' }]}
          tab="mesh"
          onTab={() => {}}
        >
          <LessonDockGroup label="Motion">
            <LessonSegmented
              label="Gear animation"
              value={meshPlaying ? 'play' : 'pause'}
              onChange={(v) => setMeshPlaying(v === 'play')}
              options={[{ id: 'play', label: 'Spinning' }, { id: 'pause', label: 'Paused' }]}
            />
          </LessonDockGroup>
        </LessonDock>
      ) : undefined,
      inspect: (
        <MetricGrid
          title="Gear Pair"
          badge={meshDone ? `${spurRatio}:1` : 'Predict first'}
          items={[
            { label: 'Tooth ratio N', value: `${spurRatio}:1`, tone: 'amber' },
            { label: 'Output speed', value: meshDone ? `1/${spurRatio}× ω_in` : '?', tone: 'blue' },
            { label: 'Output torque', value: meshDone ? `${spurRatio}× τ_in` : '?', tone: 'emerald' },
            { label: 'Direction', value: meshDone ? 'Reversed' : '?', tone: 'blue' },
          ]}
        />
      ),
      equation: meshDone ? {
        label: 'Basic gear ratio law',
        formula: 'N = Z_out ÷ Z_in = ω_in ÷ ω_out = τ_out ÷ τ_in',
        note: 'More teeth on the output gear gives a longer lever arm: slower shaft, proportionally stronger torque.',
      } : undefined,
    },

    // ── Step 2: Conservation of Power ──
    {
      id: 'power',
      label: 'Power',
      shortLabel: 'Power',
        title: 'A gearbox trades speed for torque, never creates power',
      detail: 'Mechanical power is torque times speed (P = τ · ω). Watch how gear ratio reshapes the torque–speed rectangle while keeping its area fixed.',
      question: 'A motor outputs 100 W (1.0 N·m at 955 rpm). Put an ideal 5:1 gearbox on its shaft. What mechanical power comes out?',
      done: powerDone,
      hint: predictionHint(powerPrediction, CORRECT_POWER_PREDICTION, powerDone, {
        predict: 'Pick your prediction (keys 1–3).',
        tryIt: '',
        explain: 'Torque multiplies by 5× (5.0 N·m) while speed divides by 5× (191 rpm): 5 × (1/5) = 1 → still 100 W!',
      }),
      verdict: powerDone ? {
        title: powerPrediction === CORRECT_POWER_PREDICTION ? 'Exact: still 100 W' : 'Still 100 W (real gears lose ~5–10% to heat)',
        detail: 'A gearbox is a mechanical transformer: just like coil turns trade volts for amps, gear teeth trade speed for torque.',
        tone: powerPrediction === CORRECT_POWER_PREDICTION ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const opts: PowerPrediction[] = ['fifth', 'same', 'five-x'];
        if (opts[idx]) setPowerPrediction(opts[idx]);
      },
      accordion: {
        recommendedId: powerPrediction === null ? 'predict' : 'controls',
        items: [
          {
            id: 'predict',
            label: 'Predict: 100 W through 5:1',
            status: powerPrediction !== null ? 'done' : 'active',
            summary: powerPrediction === 'same' ? 'Same 100 W' : powerPrediction === 'fifth' ? '20 W (1/5)' : powerPrediction === 'five-x' ? '500 W (5×)' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">A motor outputs 100 W (1.0 N·m at 955 rpm). Put an ideal 5:1 gearbox on its shaft. What mechanical power comes out?</LessonQuestion>
                <LessonChoices
                  label="Output power prediction"
                  value={powerPrediction}
                  correctId={powerDone ? CORRECT_POWER_PREDICTION : undefined}
                  onChange={setPowerPrediction}
                  options={[
                    { id: 'fifth', label: '20 W (1/5 the power)' },
                    { id: 'same', label: 'The exact same 100 W' },
                    { id: 'five-x', label: '500 W (5× the power)' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Reshape torque × speed area',
            status: powerDone ? 'done' : 'locked',
            summary: powerDone ? `${powerRatio}:1 · ${Math.round(powerOutW)} W${realEff ? ' (92% η)' : ''}` : undefined,
            content: (
              <>
                <div className={`mx-verdict is-${powerPrediction === CORRECT_POWER_PREDICTION ? 'good' : 'warn'}`} role="status">
                  <strong>{powerPrediction === CORRECT_POWER_PREDICTION ? 'Exact: still 100 W' : 'Still 100 W (real gears lose ~5–10%)'}</strong>
                  <span>A gearbox is a mechanical transformer: gear teeth trade speed for torque, keeping area τ·ω fixed.</span>
                </div>
                <Slider
                  label="Gear ratio N"
                  value={powerRatio}
                  unit=":1"
                  min={1}
                  max={10}
                  step={1}
                  digits={0}
                  onChange={setPowerRatio}
                />
                <label className="gear-primer-toggle">
                  <input type="checkbox" checked={realEff} onChange={(e) => setRealEff(e.target.checked)} />
                  <span>Include real gear friction (92% efficiency)</span>
                </label>
              </>
            ),
          },
        ],
      },
      stage: <PowerAreaPicture ratio={powerRatio} realEfficiency={realEff} revealed={powerDone} />,
      stageLabel: `Power = Torque × Speed · ${powerRatio}:1 ${realEff ? '(92% η)' : '(ideal)'}`,
      centered: true,
      inspect: (
        <MetricGrid
          title="Power Balance"
          badge={powerDone ? (realEff ? '92% η' : 'Ideal') : 'Predict first'}
          items={[
            { label: 'Input power', value: '100 W', tone: 'amber' },
            { label: 'Output power', value: powerDone ? `${Math.round(powerOutW)} W` : '?', tone: 'emerald' },
            { label: 'Output torque', value: powerDone ? `${powerOutTorque.toFixed(1)} N·m` : '?', tone: 'blue' },
            { label: 'Output speed', value: powerDone ? `${Math.round(powerOutRpm)} rpm` : '?', tone: 'blue' },
          ]}
        >
          <MetricBar
            label="Delivered shaft work"
            valueText={powerDone ? `${Math.round(powerEta * 100)}%` : '?'}
            fraction={powerDone ? powerEta : 0}
            tone="emerald"
          />
        </MetricGrid>
      ),
      equation: powerDone ? {
        label: 'Constant-power hyperbola',
        formula: 'P_out = η · P_in   ·   τ_out · ω_out = η · τ_in · ω_in',
        note: 'That dashed curve is the constant-power hyperbola you’ll see on coilEM’s torque–speed map in Lesson 21.',
      } : undefined,
    },

    // ── Step 3: Planetary Stages ──
    {
      id: 'planetary',
      label: 'Planetary',
      shortLabel: 'Planetary',
      title: 'Planetary gearboxes & stacking stages',
      detail: 'Real robot actuators use coaxial planetary gears so input and output share one centerline and 3 planets split the tooth load.',
      question: 'To fit a 20:1 reduction inside a round motor housing, engineers stack a 4:1 planetary stage into a 5:1 stage because…',
      done: planetaryDone,
      hint: predictionHint(planetaryPrediction, CORRECT_PLANETARY_PREDICTION, planetaryDone, {
        predict: 'Pick your prediction (keys 1–3).',
        tryIt: '',
        explain: 'Series stages multiply: 4 × 5 = 20:1 without needing a giant outer gear or a fragile 4-tooth sun.',
      }),
      verdict: planetaryDone ? {
        title: planetaryPrediction === CORRECT_PLANETARY_PREDICTION ? 'Exact: stages multiply (4 × 5 = 20:1)' : 'Stages multiply: 4 × 5 = 20:1',
        detail: 'Single planetary stages top out around ~10:1; stacking a second stage multiplies ratios cleanly, adding length, weight, and some friction.',
        tone: planetaryPrediction === CORRECT_PLANETARY_PREDICTION ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const opts: PlanetaryPrediction[] = ['multiply', 'add', 'cap'];
        if (opts[idx]) setPlanetaryPrediction(opts[idx]);
      },
      accordion: {
        recommendedId: planetaryPrediction === null ? 'predict' : 'controls',
        items: [
          {
            id: 'predict',
            label: 'Predict: stacking planetary stages',
            status: planetaryPrediction !== null ? 'done' : 'active',
            summary: planetaryPrediction === 'multiply' ? 'Stages multiply (4×5=20)' : planetaryPrediction === 'add' ? 'Stages add' : planetaryPrediction === 'cap' ? '100 rpm cap' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">To fit a 20:1 reduction inside a round motor housing, engineers stack a 4:1 planetary stage into a 5:1 stage because…</LessonQuestion>
                <LessonChoices
                  label="Planetary staging prediction"
                  value={planetaryPrediction}
                  correctId={planetaryDone ? CORRECT_PLANETARY_PREDICTION : undefined}
                  onChange={setPlanetaryPrediction}
                  options={[
                    { id: 'multiply', label: 'Stacked stages multiply ratios (4 × 5 = 20) inside the motor diameter' },
                    { id: 'add', label: 'Stacked stages add ratios (10 + 10 = 20)' },
                    { id: 'cap', label: 'A single stage cannot turn slower than 100 rpm' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Inspect 2D & 3D planetary presets',
            status: planetaryDone ? 'done' : 'locked',
            summary: planetaryDone ? `${activePlanetary.label} (${activePlanetary.stages.length} stage${activePlanetary.stages.length > 1 ? 's' : ''})` : undefined,
            content: (
              <>
                <div className={`mx-verdict is-${planetaryPrediction === CORRECT_PLANETARY_PREDICTION ? 'good' : 'warn'}`} role="status">
                  <strong>{planetaryPrediction === CORRECT_PLANETARY_PREDICTION ? 'Exact: stages multiply (4 × 5 = 20:1)' : 'Stages multiply: 4 × 5 = 20:1'}</strong>
                  <span>Single stages top out around ~10:1; stacking multiplies ratios cleanly inside one diameter.</span>
                </div>
                <PresetRow
                  label="Planetary gearbox preset"
                  options={PLANETARY_PRESETS.map((p, idx) => ({
                    id: p.id,
                    label: p.label,
                    active: planetaryPresetIndex === idx,
                    onClick: () => setPlanetaryPresetIndex(idx),
                  }))}
                />
              </>
            ),
          },
        ],
      },
      stage: planetaryView === '2d' ? (
        <PlanetaryCutawayPicture presetIndex={planetaryPresetIndex} playing={planetaryDone} />
      ) : (
        <div className="gear-primer-3d-wrap">
          <React.Suspense fallback={<p className="mc-empty">Loading 3D planetary gearbox…</p>}>
            <LessonGearbox3D
              ratio={activePlanetary.ratio}
              motorSpeedRpm={900}
              motorLengthMm={40}
              heatShare={null}
              camera={camera.preset}
              cameraNonce={camera.nonce}
              label={`3D robotic actuator with ${activePlanetary.label} planetary gearbox`}
              dockSlot={gearDockSlot}
            />
          </React.Suspense>
          <p className="gear-primer-3d-note">
            Drag to orbit · Coaxial QDD robotic actuator cutaway ({activePlanetary.stages.length > 1 ? `${activePlanetary.stages.join(' × ')} stacked planetary stages` : 'single compact planetary stage'}).
          </p>
        </div>
      ),
      stageLabel: planetaryView === '2d'
        ? `Planetary cutaway · ${activePlanetary.label}`
        : `3D Robotic Actuator · ${activePlanetary.label} planetary · drag to orbit`,
      centered: planetaryView === '2d',
      dock: (
        <LessonDock
          tabs={[
            { id: '2d', label: '2D cutaway' },
            { id: '3d', label: '3D gearbox' },
          ]}
          tab={planetaryView}
          onTab={(t) => setPlanetaryView(t as '2d' | '3d')}
        >
          {planetaryView === '3d' ? (
            <>
              <LessonDockGroup label="View">
                <LessonSegmented
                  label="3D gearbox camera"
                  value={camera.preset}
                  onChange={(preset) => setCamera((c) => ({ preset: preset as GearboxCameraPreset, nonce: c.nonce + 1 }))}
                  options={[{ id: 'angle', label: 'Angle' }, { id: 'side', label: 'Side' }, { id: 'end', label: 'End' }]}
                />
              </LessonDockGroup>
              <span ref={setGearDockSlot} className="gb3d-dock-slot" />
            </>
          ) : null}
        </LessonDock>
      ),
      inspect: (
        <MetricGrid
          title="Planetary Geometry"
          badge={planetaryDone ? activePlanetary.label : 'Predict first'}
          items={[
            { label: 'Total ratio', value: planetaryDone ? `${activePlanetary.ratio}:1` : '?', tone: 'amber' },
            { label: 'Stages', value: planetaryDone ? `${activePlanetary.stages.length} (${activePlanetary.stages.join('×')})` : '?', tone: 'blue' },
            { label: 'Sun / Ring', value: `${activePlanetary.sunTeeth}t / ${activePlanetary.ringTeeth}t`, tone: 'emerald' },
            { label: 'Est. η', value: planetaryDone ? (activePlanetary.stages.length > 1 ? '~88%' : '~94%') : '?', tone: 'emerald' },
          ]}
        >
          {planetaryDone ? <p className="mx-micro-note">{activePlanetary.note}</p> : null}
        </MetricGrid>
      ),
      equation: planetaryDone ? {
        label: 'Planetary ratio law',
        formula: 'N_stage = 1 + Z_ring ÷ Z_sun   ·   N_total = N₁ × N₂',
        note: 'Holding the ring fixed makes the sun and carrier spin in the same direction, sharing torque across 3 planets.',
      } : undefined,
    },

    // ── Step 4: Reflected Rotor Inertia (N²) ──
    {
      id: 'inertia',
      label: 'Inertia (N²)',
      shortLabel: 'Inertia',
      title: 'Why high ratios feel heavy: reflected inertia (N²)',
      detail: 'Even a tiny motor rotor feels massive when you push an actuator from the output side. Discover where the N² comes from.',
      question: 'Double a gearbox ratio from 5:1 to 10:1 on the exact same motor. Pushing the output arm accelerates the rotor…',
      done: inertiaDone,
      hint: predictionHint(inertiaPrediction, CORRECT_INERTIA_PREDICTION, inertiaDone, {
        predict: 'Pick your prediction (keys 1–3).',
        tryIt: '',
        explain: 'The rotor must accelerate 2× faster (2× motor torque) AND pushes back through a 2× larger gear lever → 2 × 2 = 4× harder!',
      }),
      verdict: inertiaDone ? {
        title: inertiaPrediction === CORRECT_INERTIA_PREDICTION ? 'Exact: 4× heavier (scales as N²)' : '4× heavier: inertia scales as N²!',
        detail: 'First N from speeding the rotor up N× faster; second N from reflecting that motor torque back across the gear teeth.',
        tone: inertiaPrediction === CORRECT_INERTIA_PREDICTION ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const opts: InertiaPrediction[] = ['double', 'quadruple', 'same'];
        if (opts[idx]) setInertiaPrediction(opts[idx]);
      },
      accordion: {
        recommendedId: inertiaPrediction === null ? 'predict' : 'controls',
        items: [
          {
            id: 'predict',
            label: 'Predict: doubling ratio (5:1 → 10:1)',
            status: inertiaPrediction !== null ? 'done' : 'active',
            summary: inertiaPrediction === 'quadruple' ? '4× harder (N²)' : inertiaPrediction === 'double' ? '2× harder' : inertiaPrediction === 'same' ? 'About the same' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Double a gearbox ratio from 5:1 to 10:1 on the exact same motor. Pushing the output arm accelerates the rotor…</LessonQuestion>
                <LessonChoices
                  label="Reflected inertia scaling prediction"
                  value={inertiaPrediction}
                  correctId={inertiaDone ? CORRECT_INERTIA_PREDICTION : undefined}
                  onChange={(value) => {
                    setInertiaPrediction(value);
                    setNudgeNonce((n) => n + 1);
                  }}
                  options={[
                    { id: 'double', label: 'Twice as hard to push (2×)' },
                    { id: 'quadruple', label: 'Four times as hard to push (4×)' },
                    { id: 'same', label: 'About the same: the rotor mass didn’t change' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Test gear ratio & nudge arm',
            status: inertiaDone ? 'done' : 'locked',
            summary: inertiaDone ? `${inertiaRatio}:1 → ${(inertiaRatio * inertiaRatio).toLocaleString()}× rotor J` : undefined,
            content: (
              <>
                <div className={`mx-verdict is-${inertiaPrediction === CORRECT_INERTIA_PREDICTION ? 'good' : 'warn'}`} role="status">
                  <strong>{inertiaPrediction === CORRECT_INERTIA_PREDICTION ? 'Exact: 4× heavier (scales as N²)' : '4× heavier: inertia scales as N²!'}</strong>
                  <span>Rotor accelerates N× faster AND reflects back across the N:1 lever → N × N = N².</span>
                </div>
                <PresetRow
                  label="Test gear ratio"
                  options={INERTIA_RATIOS.map((r) => ({
                    id: String(r),
                    label: `${r}:1`,
                    active: inertiaRatio === r,
                    onClick: () => { setInertiaRatio(r); setNudgeNonce((n) => n + 1); },
                  }))}
                />
                <button
                  type="button"
                  className="learning-ghost-button"
                  onClick={() => setNudgeNonce((n) => n + 1)}
                >
                  Nudge output arm 12° →
                </button>
              </>
            ),
          },
        ],
      },
      stage: <ReflectedInertiaPicture ratio={inertiaRatio} nudgeNonce={nudgeNonce} revealed={inertiaDone} />,
      stageLabel: inertiaDone
        ? `Reflected rotor inertia · J × ${inertiaRatio}² = ${(inertiaRatio * inertiaRatio).toLocaleString()}×`
        : 'Reflected rotor inertia · predict scaling first',
      centered: true,
      inspect: (
        <MetricGrid
          title="Output Feel"
          badge={inertiaDone ? `${inertiaRatio}:1` : 'Predict first'}
          items={[
            { label: 'Bare rotor J', value: `${BENCH_ROTOR_INERTIA_KG_M2.toFixed(4)} kg·m²`, tone: 'amber' },
            { label: 'Multiplier N²', value: inertiaDone ? `${(inertiaRatio * inertiaRatio).toLocaleString()}×` : '?', tone: inertiaBand.tone },
            { label: 'Reflected J', value: inertiaDone ? `${inertiaRefJ.toFixed(inertiaRefJ < 0.01 ? 4 : 3)} kg·m²` : '?', tone: inertiaBand.tone },
            { label: 'vs. 0.05 arm', value: inertiaDone ? `${(inertiaRefJ / BENCH_ARM_INERTIA_KG_M2).toFixed(inertiaRefJ < BENCH_ARM_INERTIA_KG_M2 ? 2 : 1)}×` : '?', tone: inertiaBand.tone },
          ]}
        />
      ),
      equation: inertiaDone ? {
        label: 'Reflected inertia law',
        formula: 'J_reflected = J_rotor × N²',
        note: 'Low ratios (5:1–12:1) keep joints backdrivable for walking & impacts. High ratios (30:1+) feel rigid.',
      } : undefined,
    },

    // ── Step 5: Workbench & Check ──
    {
      id: 'check',
      label: 'Check',
      shortLabel: 'Check',
      title: 'Quick check: read any transmission at a glance',
      detail: 'Use the live workbench to test ratios on a 2.0 N·m @ 1,800 rpm motor, then answer one check question to unlock Lesson 21.',
      question: 'You pair a 2.0 N·m @ 1,800 rpm motor with an ideal 6:1 planetary gearbox. What appears at the output shaft?',
      done: checkDone,
      hint: checkPrediction === null
        ? { text: 'Set the workbench to 6:1 or work it out directly, then pick an answer.' }
        : checkDone
          ? { text: 'Spot on! You’re ready to combine gearboxes with coilEM’s motor maps in Lesson 21.', tone: 'good' }
          : { text: 'Check the three laws: τ × 6, rpm ÷ 6, power unchanged (and reflected inertia × 36). Try again!', tone: 'bad' },
      verdict: checkDone ? {
        title: 'Primer complete: transmission laws locked in!',
        detail: 'τ × N, ω ÷ N, P unchanged, and J_reflected × N². Next up: pair these laws with a real 48 V motor envelope in Lesson 21.',
        tone: 'good',
      } : undefined,
      onQuickKey: (idx) => {
        const opts: CheckPrediction[] = ['half-torque', 'six-x', 'more-power'];
        if (opts[idx]) setCheckPrediction(opts[idx]);
      },
      accordion: {
        recommendedId: checkDone ? 'result' : 'check',
        items: [
          {
            id: 'workbench',
            label: 'Test on live workbench',
            status: 'done',
            summary: `${workbenchRatio}:1`,
            content: (
              <Slider
                label="Workbench ratio N"
                value={workbenchRatio}
                unit=":1"
                min={1}
                max={20}
                step={1}
                digits={0}
                onChange={setWorkbenchRatio}
              />
            ),
          },
          {
            id: 'check',
            label: 'Check: 2.0 N·m @ 1,800 rpm × 6:1',
            status: checkDone ? 'done' : 'active',
            summary: checkDone ? '12.0 N·m @ 300 rpm ✓' : checkPrediction !== null ? 'Try again' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Check">You pair a 2.0 N·m @ 1,800 rpm motor with an ideal 6:1 planetary gearbox. What appears at the output shaft?</LessonQuestion>
                <LessonChoices
                  label="Transmission primer check"
                  value={checkPrediction}
                  correctId={checkDone ? CORRECT_CHECK_PREDICTION : undefined}
                  onChange={(value) => setCheckPrediction(value)}
                  options={[
                    { id: 'half-torque', label: '0.33 N·m at 10,800 rpm (same power)' },
                    { id: 'six-x', label: '12.0 N·m at 300 rpm (same 377 W, 36× rotor inertia)' },
                    { id: 'more-power', label: '12.0 N·m at 1,800 rpm (6× the mechanical power)' },
                  ]}
                />
                {checkPrediction !== null && !checkDone ? (
                  <p className="lesson-lab-note">Check the laws: τ × 6, rpm ÷ 6, power unchanged (and reflected J × 36). Try again!</p>
                ) : null}
              </>
            ),
          },
          {
            id: 'result',
            label: 'Primer complete',
            status: checkDone ? 'done' : 'locked',
            summary: checkDone ? '4 transmission laws locked in' : undefined,
            content: (
              <div className="mx-verdict is-good" role="status">
                <strong>Primer complete: transmission laws locked in!</strong>
                <span>τ × N, ω ÷ N, P unchanged, and J_reflected × N². Next: apply them to a real 48 V motor envelope in Lesson 21.</span>
              </div>
            ),
          },
        ],
      },
      stage: <TransmissionWorkbench ratio={workbenchRatio} />,
      stageLabel: `Transmission workbench · 2.0 N·m @ 1,800 rpm → ${workbenchRatio}:1`,
      centered: true,
      inspect: (
        <MetricGrid
          title="Four Laws Summary"
          badge={`${workbenchRatio}:1`}
          items={[
            { label: 'Torque', value: `× ${workbenchRatio}`, tone: 'blue' },
            { label: 'Speed', value: `÷ ${workbenchRatio}`, tone: 'amber' },
            { label: 'Power (ideal)', value: '× 1 (same)', tone: 'emerald' },
            { label: 'Reflected J', value: `× ${workbenchRatio * workbenchRatio}`, tone: workbenchRatio <= 10 ? 'emerald' : 'red' },
          ]}
        />
      ),
      equation: {
        label: 'Your actuator cheat sheet',
        formula: 'τ_out = N·τ_m  ·  ω_out = ω_m/N  ·  P = const  ·  J_ref = N²·J_r',
        note: 'Lesson 21 puts these four rules straight onto our solved 48 V motor’s torque–speed and efficiency maps.',
      },
    },
  ];

  return (
    <StepLessonFrame
      lessonId={LESSON_ID}
      eyebrow="Primer · Mechanics"
      title="Gear Ratios & Transmissions"
      steps={steps}
      stepId={stepId}
      onStep={(id) => setStepId(id as StepId)}
      inspectTitle="Transmission Readout"
      inspectSummary="Live speed, torque, power, and reflected inertia across gear ratio N."
      motorTakeaway="Electric motors love spinning fast with light torque; gearboxes match them to slow, high-torque robot joints."
      terms={TERMS}
      next={{ href: '/tutorials/actuator', label: 'Lesson 21 · Actuators' }}
      onBackToCatalog={onBackToCatalog}
      onRestart={onRestart}
      onHeaderProgressChange={onHeaderProgressChange}
    />
  );
};

export const LearningLessonGearPrimer = restartable(LESSON_ID, GearPrimerLab);
