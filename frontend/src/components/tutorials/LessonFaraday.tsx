import React from 'react';
import { FARADAY_AREA_M2, FaradayPicture, MetricBar, MetricGrid, PresetRow } from './foundationsShared';
import { oneOf, useLessonSessionState } from './lessonSession';
import { LessonChoices, LessonQuestion, LessonSegmented } from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import { StepLessonFrame, predictionHint, restartable } from './lab/StepLesson';
import type { LessonStep, StepLessonProps } from './lab/StepLesson';
import { loopEmfV } from './maxwellLab';
import { formatFlux } from './unitsLab';

/**
 * Chapter 0.3 — A Changing Field Makes Current (Faraday's Law)
 * 4 tactile steps:
 *   1. Still vs. Dragging: predict stationary magnet = 0 mV, then GRAB & DRAG the
 *      magnet directly on the canvas (or click Push/Pull pulses) with live 60fps scope!
 *   2. Faster & Turns: auto-swinging rotor magnet; live V = N · dΦ/dt formula bars
 *   3. Nothing Moves: transformer mode — stationary copper loop in rising/falling B
 *   4. Quick Check + Law 3 card (∮ E · dl = −dΦ_B / dt) → Motor Back-EMF
 */

const LESSON_ID = 'faraday-law';
const STEP_IDS = ['move', 'speed', 'field', 'check'] as const;
type StepId = typeof STEP_IDS[number];

const PEAK_FLUX_WB = 0.5e-3;
const FLUX_REACH_CM = 5;
const FAR_CM = 20;
const DEFAULT_TURNS = 200;
const TRACE_SECONDS = 6;

/** Flux through each turn of the coil with the magnet's center `distanceCm` away. */
export const coilFluxWb = (distanceCm: number): number => PEAK_FLUX_WB / (1 + (distanceCm / FLUX_REACH_CM) ** 2) ** 1.5;

const swingCm = (seconds: number, hertz: number): number => (FAR_CM / 2) * (1 + Math.cos(2 * Math.PI * hertz * seconds));

function swingPeakV(turns: number, hertz: number): number {
  let peak = 0;
  const steps = 720;
  for (let index = 0; index < steps; index += 1) {
    const t0 = index / steps / hertz;
    const t1 = (index + 1) / steps / hertz;
    peak = Math.max(peak, Math.abs((turns * (coilFluxWb(swingCm(t1, hertz)) - coilFluxWb(swingCm(t0, hertz)))) / (t1 - t0)));
  }
  return peak;
}

interface Sample { t: number; fluxWb: number; volts: number }

/** Direct-drag magnet + copper coil + analog meter + live 60fps dual-trace oscilloscope. */
function MagnetAndCoil({
  distanceCm, turns, swingHz, live, fullScaleV, draggable = false, onDistanceDrag, onInduced, onLiveVoltage,
}: {
  distanceCm: number;
  turns: number;
  fullScaleV: number;
  swingHz: number;
  live: boolean;
  draggable?: boolean;
  onDistanceDrag?: (nextCm: number) => void;
  onInduced?: (direction: 1 | -1) => void;
  onLiveVoltage?: (volts: number) => void;
}) {
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const draggingRef = React.useRef(false);
  const target = React.useRef({ distanceCm, turns, swingHz });
  target.current = { distanceCm, turns, swingHz };
  const onInducedRef = React.useRef(onInduced);
  onInducedRef.current = onInduced;
  const onLiveVoltageRef = React.useRef(onLiveVoltage);
  onLiveVoltageRef.current = onLiveVoltage;
  const [frame, setFrame] = React.useState<{ distanceCm: number; volts: number; samples: Sample[] }>({ distanceCm, volts: 0, samples: [] });

  React.useEffect(() => {
    let frameId = 0;
    const started = performance.now();
    let last = started;
    let lastFlux = coilFluxWb(target.current.distanceCm);
    let volts = 0;
    let samples: Sample[] = [];
    let lastReport = 0;

    const tick = (now: number) => {
      const seconds = (now - started) / 1000;
      const dt = Math.max(1e-3, (now - last) / 1000);
      last = now;
      const { swingHz: hertz, turns: turnCount } = target.current;
      const position = hertz > 0 ? swingCm(seconds, hertz) : target.current.distanceCm;
      const flux = coilFluxWb(position);
      const raw = (-turnCount * (flux - lastFlux)) / dt;
      lastFlux = flux;
      volts += (raw - volts) * Math.min(1, dt / 0.085);
      if (Math.abs(volts) > 0.025) onInducedRef.current?.(volts > 0 ? 1 : -1);
      if (now - lastReport > 90) {
        lastReport = now;
        onLiveVoltageRef.current?.(volts);
      }
      samples = [...samples.filter((sample) => seconds - sample.t < TRACE_SECONDS), { t: seconds, fluxWb: flux, volts }];
      setFrame({ distanceCm: position, volts, samples });
      frameId = window.requestAnimationFrame(tick);
    };
    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  const coilX = 398;
  const magnetX = coilX - frame.distanceCm * 13;

  const clientXToCm = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return distanceCm;
    const rect = svg.getBoundingClientRect();
    const viewX = ((clientX - rect.left) / Math.max(1, rect.width)) * 600;
    return Math.max(0, Math.min(FAR_CM, (coilX - viewX) / 13));
  };

  const onPointerDown = (event: React.PointerEvent<SVGGElement>) => {
    if (!draggable || !live || !onDistanceDrag) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    onDistanceDrag(clientXToCm(event.clientX));
  };
  const onPointerMove = (event: React.PointerEvent<SVGGElement>) => {
    if (!draggingRef.current || !onDistanceDrag) return;
    onDistanceDrag(clientXToCm(event.clientX));
  };
  const onPointerEnd = () => {
    draggingRef.current = false;
  };

  const needle = Math.max(-1, Math.min(1, frame.volts / fullScaleV)) * 55;
  const latest = frame.samples.length > 0 ? frame.samples[frame.samples.length - 1].t : 0;
  const traceX = (t: number) => 560 - ((latest - t) / TRACE_SECONDS) * 520;
  const fluxPath = frame.samples.map((s, i) => `${i ? 'L' : 'M'} ${traceX(s.t).toFixed(1)} ${(338 - (s.fluxWb / PEAK_FLUX_WB) * 30).toFixed(1)}`).join(' ');
  const voltPath = frame.samples.map((s, i) => `${i ? 'L' : 'M'} ${traceX(s.t).toFixed(1)} ${(268 - Math.max(-1, Math.min(1, s.volts / fullScaleV)) * 28).toFixed(1)}`).join(' ');
  const rings = [-35, -21, -7, 7, 21, 35];

  return (
    <svg
      ref={svgRef}
      className="units-primer-svg mx-svg-stage"
      viewBox="0 0 600 360"
      role="img"
      aria-label={`Magnet ${frame.distanceCm.toFixed(0)} cm from a ${turns}-turn coil wired to a voltmeter`}
    >
      <text className="units-primer-caption" x="300" y="22" textAnchor="middle">
        {draggable && live
          ? 'Drag the magnet straight in & out of the copper coil'
          : `${turns}-turn copper coil wired to a center-zero voltmeter`}
      </text>

      {/* Back half of copper turns */}
      {rings.map((dx) => <path key={dx} className="faraday-coil is-back" d={`M ${coilX + dx} 76 a 14 54 0 0 0 0 108`} />)}

      {/* Draggable bar magnet */}
      <g
        transform={`translate(${magnetX.toFixed(1)} 130)`}
        className={draggable && live ? 'faraday-drag-magnet' : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {[-1, 1].map((side) => [18, 34, 52].map((reach) => (
          <path key={`${side}-${reach}`} className="faraday-field" d={`M 56 ${side * 6} C ${70 + reach} ${side * reach}, ${-70 - reach} ${side * reach}, -56 ${side * 6}`} />
        )))}
        {draggable && live ? <rect className="faraday-drag-ring" x="-61" y="-23" width="122" height="46" rx="8" /> : null}
        <rect className="faraday-magnet is-south" x="-56" y="-18" width="56" height="36" rx="4" />
        <rect className="faraday-magnet is-north" x="0" y="-18" width="56" height="36" rx="4" />
        <text className="faraday-pole" x="-28" y="6" textAnchor="middle">S</text>
        <text className="faraday-pole" x="28" y="6" textAnchor="middle">N</text>
      </g>

      {/* Front half of copper turns */}
      {rings.map((dx) => <path key={dx} className="faraday-coil" d={`M ${coilX + dx} 76 a 14 54 0 0 1 0 108`} />)}

      {/* Copper leads to meter */}
      <path className="faraday-lead" d={`M ${coilX - 35} 184 V 206 H 520 V 172 M ${coilX + 35} 76 V 56 H 520 V 96`} />

      {/* Center-zero voltmeter */}
      <g transform="translate(520 134)">
        <circle className="faraday-meter" r="38" />
        <path className="faraday-meter-scale" d="M -27 -14 A 30 30 0 0 1 27 -14" />
        <text className="faraday-meter-mark" x="-30" y="2" textAnchor="middle">−</text>
        <text className="faraday-meter-mark" x="30" y="2" textAnchor="middle">+</text>
        {live ? <line className="faraday-needle" x1="0" y1="14" x2="0" y2="-26" transform={`rotate(${needle.toFixed(1)} 0 14)`} /> : null}
        <text className="faraday-meter-value" x="0" y="31" textAnchor="middle">
          {live ? (Math.abs(frame.volts * 1000) < 0.5 ? '0 mV' : `${frame.volts >= 0 ? '+' : '−'}${Math.abs(frame.volts * 1000).toFixed(0)} mV`) : '?'}
        </text>
      </g>

      {/* Dual-trace oscilloscope */}
      {live ? (
        <g>
          <line className="units-primer-axis" x1="40" y1="268" x2="560" y2="268" />
          <line className="units-primer-axis" x1="40" y1="338" x2="560" y2="338" opacity="0.4" />
          <path className="faraday-trace is-flux" d={fluxPath} />
          <path className="faraday-trace is-volts" d={voltPath} />
          <text className="maxwell-tag is-b" x="40" y="355">Flux Φ through coil</text>
          <text className="maxwell-tag is-e" x="40" y="236">Voltage V (±{fullScaleV} V) = −N · dΦ/dt (slope of Φ)</text>
          <text className="units-primer-tick" x="560" y="355" textAnchor="end">last {TRACE_SECONDS} s →</text>
        </g>
      ) : (
        <text className="units-primer-caption" x="300" y="298" textAnchor="middle">Pick your prediction on the left to power the scope.</text>
      )}
    </svg>
  );
}

const FaradayLab: React.FC<StepLessonProps & { onRestart: () => void }> = ({
  onBackToCatalog, onHeaderProgressChange, onRestart,
}) => {
  const [stepId, setStepId] = useLessonSessionState<StepId>(LESSON_ID, 'step', 'move', oneOf<StepId>(STEP_IDS));
  const [movePrediction, setMovePrediction] = useLessonSessionState<string | null>(LESSON_ID, 'move', null, oneOf(['steady', 'opposite', 'same']));
  const [sawPositive, setSawPositive] = useLessonSessionState(LESSON_ID, 'sawPositive', false);
  const [sawNegative, setSawNegative] = useLessonSessionState(LESSON_ID, 'sawNegative', false);
  const [speedPrediction, setSpeedPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'speed', null, oneOf(['double', 'same', 'half']));
  const [speedChanged, setSpeedChanged] = useLessonSessionState(LESSON_ID, 'speedChanged', false);
  const [fieldPrediction, setFieldPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'field', null, oneOf(['none', 'changing', 'on']));
  const [ramped, setRamped] = useLessonSessionState(LESSON_ID, 'ramped', false);
  const [checkAnswer, setCheckAnswer] = useLessonSessionState<string | null>(LESSON_ID, 'check', null, oneOf(['small', 'two', 'big']));

  const [distanceCm, setDistanceCm] = React.useState(0);
  const [liveVolts, setLiveVolts] = React.useState(0);
  const [peakSeenV, setPeakSeenV] = React.useState(0);
  const [swingHz, setSwingHz] = React.useState(0.5);
  const [turns, setTurns] = React.useState(DEFAULT_TURNS);
  const [fieldMode, setFieldMode] = React.useState<'steady' | 'rising' | 'falling'>('steady');
  const [fieldRate, setFieldRate] = React.useState(1.5);

  // Smooth animated pulse helper for 1-click "Push in" / "Pull out" buttons
  const animRef = React.useRef<number>(0);
  const animateTo = React.useCallback((targetCm: number) => {
    window.cancelAnimationFrame(animRef.current);
    const startCm = distanceCm;
    const startTime = performance.now();
    const duration = 520;
    const step = (now: number) => {
      const u = Math.min(1, (now - startTime) / duration);
      const eased = u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2;
      setDistanceCm(startCm + (targetCm - startCm) * eased);
      if (u < 1) animRef.current = window.requestAnimationFrame(step);
    };
    animRef.current = window.requestAnimationFrame(step);
  }, [distanceCm]);

  React.useEffect(() => () => window.cancelAnimationFrame(animRef.current), []);

  const onInduced = React.useCallback((direction: 1 | -1) => {
    if (direction > 0) setSawPositive(true); else setSawNegative(true);
  }, [setSawPositive, setSawNegative]);

  const handleLiveVoltage = React.useCallback((v: number) => {
    setLiveVolts(v);
    setPeakSeenV((prev) => Math.max(prev, Math.abs(v)));
  }, []);

  const emf = fieldMode === 'steady' ? 0 : loopEmfV(FARADAY_AREA_M2, fieldMode === 'rising' ? fieldRate : -fieldRate);
  const currentSwingPeakV = swingPeakV(turns, swingHz);
  const baseSwingPeakV = swingPeakV(DEFAULT_TURNS, 0.5);

  const steps: LessonStep[] = [
    {
      id: 'move',
      label: 'Move it',
      shortLabel: 'Move It',
      title: 'Still vs. moving magnet',
      detail: 'A stationary magnet sits inside a 200-turn coil. Then pull it out and push it back in.',
      question: 'Pull the magnet out, stop, then push it back in. The voltmeter reads…',
      done: movePrediction !== null && sawPositive && sawNegative,
      hint: predictionHint(movePrediction, 'opposite', sawPositive && sawNegative, {
        predict: 'Pick 1–3 above, then drag the magnet directly on the canvas!',
        tryIt: 'Drag the magnet out AND back in (or click Pull out / Push in) to see both signs.',
        explain: 'At rest: 0 mV. Moving out: one sign; moving in: opposite sign. Voltage tracks how fast flux changes, never steady flux.',
      }),
      verdict: movePrediction !== null && sawPositive && sawNegative ? {
        title: movePrediction === 'opposite' ? 'Predicted ✓: only change induces voltage' : '0 mV still · opposite kicks in/out',
        detail: 'Voltage is the slope of flux (−N dΦ/dt): flat blue line = zero amber line.',
        tone: movePrediction === 'opposite' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['steady', 'opposite', 'same'] as const;
        if (ids[idx]) setMovePrediction(ids[idx]);
      },
      accordion: {
        recommendedId: movePrediction === null ? 'predict' : !(sawPositive && sawNegative) ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: pull out & push back in',
            status: movePrediction !== null ? 'done' : 'active',
            summary: movePrediction === 'opposite' ? 'Zero at rest, opposite kicks ✓' : movePrediction === 'steady' ? 'Steady voltage' : movePrediction === 'same' ? 'Same sign' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Pull the magnet out, stop, then push it back in. The voltmeter reads…</LessonQuestion>
                <LessonChoices
                  label="Motion prediction"
                  value={movePrediction}
                  onChange={setMovePrediction}
                  correctId={sawPositive && sawNegative ? 'opposite' : undefined}
                  options={[
                    { id: 'steady', label: 'A steady voltage whenever the magnet is inside' },
                    { id: 'opposite', label: 'Zero at rest, opposite kicks going out vs. in' },
                    { id: 'same', label: 'Same sign both ways while moving' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Pull out & push in',
            status: sawPositive && sawNegative ? 'done' : movePrediction !== null ? 'active' : 'locked',
            summary: `${distanceCm.toFixed(0)} cm · peak ${(peakSeenV * 1000).toFixed(0)} mV`,
            content: (
              <section className="mx-controls-card" aria-label="Magnet motion controls">
                <div className="mx-controls-head">
                  <span>Move magnet</span>
                  <strong>{distanceCm.toFixed(0)} cm from coil</strong>
                </div>
                <PresetRow
                  label="Quick magnet strokes"
                  options={[
                    { id: 'pull', label: '← Pull out', active: distanceCm > 16, onClick: () => animateTo(FAR_CM) },
                    { id: 'push', label: 'Push in →', active: distanceCm < 3, onClick: () => animateTo(0) },
                  ]}
                />
                <Slider label="Magnet distance" unit="cm" digits={0} value={distanceCm} min={0} max={FAR_CM} step={0.25} onChange={setDistanceCm} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Only change induces voltage',
            status: movePrediction !== null && sawPositive && sawNegative ? 'done' : 'locked',
            summary: sawPositive && sawNegative ? 'V = −N · dΦ/dt' : undefined,
            content: (
              <div className={`mx-verdict is-${movePrediction === 'opposite' ? 'good' : 'warn'}`} role="status">
                <strong>{movePrediction === 'opposite' ? 'Predicted ✓: only change induces voltage' : '0 mV still · opposite kicks in/out'}</strong>
                <span>Voltage is the slope of flux (−N dΦ/dt): flat blue line = zero amber line.</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Faraday Bench · Direct-Drag Magnet & Scope',
      stageHint: movePrediction ? 'Drag the N/S magnet left & right directly' : 'Predict first',
      stage: (
        <MagnetAndCoil
          key="move"
          fullScaleV={0.4}
          distanceCm={distanceCm}
          turns={DEFAULT_TURNS}
          swingHz={0}
          live={movePrediction !== null}
          draggable
          onDistanceDrag={setDistanceCm}
          onInduced={stepId === 'move' ? onInduced : undefined}
          onLiveVoltage={handleLiveVoltage}
        />
      ),
      inspectTitle: 'Flux vs. Voltage',
      inspectSummary: movePrediction !== null
        ? 'Voltage peaks where flux changes steepest.'
        : 'Pick your prediction on the left to power the scope.',
      inspect: (
        <MetricGrid
          title="Live Scope Readout"
          badge={movePrediction !== null ? '200 turns' : 'Predict first'}
          items={[
            { label: 'Flux Φ/turn', value: formatFlux(coilFluxWb(distanceCm)), tone: 'blue' },
            { label: 'Live EMF', value: movePrediction !== null ? `${Math.abs(liveVolts * 1000) < 1 ? '0' : `${liveVolts > 0 ? '+' : '−'}${Math.abs(liveVolts * 1000).toFixed(0)}`} mV` : '?', tone: 'amber' },
            { label: 'Peak seen', value: movePrediction !== null ? `${(peakSeenV * 1000).toFixed(0)} mV` : '?', tone: 'emerald' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Flux inside coil Φ" valueText={`${Math.round((coilFluxWb(distanceCm) / PEAK_FLUX_WB) * 100)}%`} fraction={coilFluxWb(distanceCm) / PEAK_FLUX_WB} tone="blue" />
            <MetricBar label="Induced |V| (rate)" valueText={movePrediction !== null ? `${Math.abs(liveVolts * 1000).toFixed(0)} mV` : '?'} fraction={movePrediction !== null ? Math.min(1, Math.abs(liveVolts) / 0.4) : 0} tone="amber" />
          </div>
        </MetricGrid>
      ),
      equation: movePrediction !== null ? {
        label: 'Faraday’s Law',
        formula: 'V = −N · (dΦ / dt)',
        note: 'No change (dΦ/dt = 0) → zero volts, no matter how strong the magnet.',
      } : undefined,
    },
    {
      id: 'speed',
      label: 'Faster',
      shortLabel: 'Speed',
      title: 'Speed & winding turns',
      detail: 'Now the magnet oscillates automatically, just like a spinning rotor sweeping past stator coils.',
      question: 'Make the magnet swing twice as fast. Peak induced voltage…',
      done: speedPrediction !== null && speedChanged,
      hint: predictionHint(speedPrediction, 'double', speedChanged, {
        predict: 'Pick 1–3 above, then double the speed.',
        tryIt: 'Click 2× Speed or drag Turns to see peak voltage scale linearly.',
        explain: 'Same flux change in half the time = 2× rate = 2× voltage. Each turn adds its own voltage in series.',
      }),
      verdict: speedPrediction !== null && speedChanged ? {
        title: speedPrediction === 'double' ? 'Predicted ✓: V scales with speed × turns' : 'Doubles! V ∝ speed × turns',
        detail: 'This is exactly why motor Back-EMF grows linearly with RPM and winding turns.',
        tone: speedPrediction === 'double' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['double', 'same', 'half'] as const;
        if (ids[idx]) setSpeedPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: speedPrediction === null ? 'predict' : !speedChanged ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: 2× faster swing speed',
            status: speedPrediction !== null ? 'done' : 'active',
            summary: speedPrediction === 'double' ? 'Doubles ✓' : speedPrediction === 'same' ? 'Stays same' : speedPrediction === 'half' ? 'Halves' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Make the magnet swing twice as fast. Peak induced voltage…</LessonQuestion>
                <LessonChoices
                  label="Speed prediction"
                  value={speedPrediction}
                  onChange={setSpeedPrediction}
                  correctId={speedChanged ? 'double' : undefined}
                  options={[
                    { id: 'double', label: 'Doubles' },
                    { id: 'same', label: 'Stays the same: flux swing is unchanged' },
                    { id: 'half', label: 'Halves' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Vary rotor speed & coil turns',
            status: speedChanged ? 'done' : speedPrediction !== null ? 'active' : 'locked',
            summary: `${swingHz.toFixed(2)} Hz · ${turns} T · ${(currentSwingPeakV * 1000).toFixed(0)} mV`,
            content: (
              <section className="mx-controls-card" aria-label="Oscillation controls">
                <div className="mx-controls-head">
                  <span>Rotor speed &amp; turns</span>
                  <strong>{swingHz.toFixed(2)} Hz · {turns} T</strong>
                </div>
                <PresetRow
                  label="Speed presets"
                  options={[
                    { id: '1x', label: '0.5 Hz (1×)', active: swingHz === 0.5 && turns === 200, onClick: () => { setSwingHz(0.5); setTurns(200); setSpeedChanged(true); } },
                    { id: '2x', label: '1.0 Hz (2×)', active: swingHz === 1.0, onClick: () => { setSwingHz(1.0); setSpeedChanged(true); } },
                    { id: '300t', label: '300 turns', active: turns === 300, onClick: () => { setTurns(300); setSpeedChanged(true); } },
                  ]}
                />
                <Slider label="Speed" unit="Hz" digits={2} value={swingHz} min={0.25} max={1.5} step={0.25} onChange={(v) => { setSwingHz(v); setSpeedChanged(true); }} />
                <Slider label="Coil turns N" unit="" digits={0} value={turns} min={50} max={300} step={50} onChange={(v) => { setTurns(v); setSpeedChanged(true); }} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Back-EMF scales with ω × N',
            status: speedPrediction !== null && speedChanged ? 'done' : 'locked',
            summary: speedChanged ? 'E_back = N · ω · Φ_peak' : undefined,
            content: (
              <div className={`mx-verdict is-${speedPrediction === 'double' ? 'good' : 'warn'}`} role="status">
                <strong>{speedPrediction === 'double' ? 'Predicted ✓: V scales with speed × turns' : 'Doubles! V ∝ speed × turns'}</strong>
                <span>This is why motor Back-EMF grows linearly with RPM and winding turns.</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Oscillating Magnet · Generator / Back-EMF Model',
      stage: (
        <MagnetAndCoil
          key="speed"
          fullScaleV={1.8}
          distanceCm={FAR_CM}
          turns={turns}
          swingHz={speedPrediction === null ? 0 : swingHz}
          live={speedPrediction !== null}
        />
      ),
      inspectTitle: 'Generator Scaling',
      inspectSummary: speedPrediction !== null
        ? 'Peak voltage scales directly with both speed and turns.'
        : 'Predict how doubling swing speed changes peak voltage.',
      inspect: (
        <MetricGrid
          title="Peak Output"
          badge={speedPrediction !== null ? `${(currentSwingPeakV / baseSwingPeakV).toFixed(1)}× baseline` : 'Predict first'}
          items={[
            { label: 'Speed', value: `${swingHz.toFixed(2)} Hz` },
            { label: 'Turns N', value: String(turns) },
            { label: 'Peak EMF', value: speedPrediction !== null ? `${(currentSwingPeakV * 1000).toFixed(0)} mV` : '?', tone: 'amber' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Baseline (0.5 Hz · 200 T)" valueText={speedPrediction !== null ? `${(baseSwingPeakV * 1000).toFixed(0)} mV` : '?'} fraction={speedPrediction !== null ? baseSwingPeakV / 1.8 : 0} tone="muted" />
            <MetricBar label="Current Peak Voltage" valueText={speedPrediction !== null ? `${(currentSwingPeakV * 1000).toFixed(0)} mV` : '?'} fraction={speedPrediction !== null ? Math.min(1, currentSwingPeakV / 1.8) : 0} tone="amber" />
          </div>
        </MetricGrid>
      ),
      equation: speedPrediction !== null ? {
        label: 'Motor Back-EMF Preview',
        formula: 'E_back = N · ω · Φ_peak',
        note: 'Faster spin (ω) or more turns (N) directly raises back-EMF.',
      } : undefined,
    },
    {
      id: 'field',
      label: 'Still loop',
      shortLabel: 'Still Loop',
      title: 'Nothing moves at all',
      detail: 'Remove the moving magnet. Ramp an electromagnet’s B-field straight through a stationary loop.',
      question: 'Nothing moves, but B through the loop ramps up steadily. Does a voltage appear?',
      done: fieldPrediction !== null && ramped,
      hint: predictionHint(fieldPrediction, 'changing', ramped, {
        predict: 'Pick 1–3 above, then ramp B up and down.',
        tryIt: 'Switch between Rising, Falling, and Steady to watch the curling E-field.',
        explain: 'Motion wasn’t required: changing B itself creates a curling electric field E around it. That’s how transformers work!',
      }),
      verdict: fieldPrediction !== null && ramped ? {
        title: fieldPrediction === 'changing' ? 'Predicted ✓: changing B creates E' : 'Yes, only while B is changing!',
        detail: 'Hold B steady at 1.0 T and voltage instantly drops back to 0 mV.',
        tone: fieldPrediction === 'changing' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['none', 'changing', 'on'] as const;
        if (ids[idx]) setFieldPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: fieldPrediction === null ? 'predict' : !ramped ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: ramp B with nothing moving',
            status: fieldPrediction !== null ? 'done' : 'active',
            summary: fieldPrediction === 'changing' ? 'Only while ramping ✓' : fieldPrediction === 'none' ? 'No voltage' : fieldPrediction === 'on' ? 'Whenever B is on' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Nothing moves, but B through the loop ramps up steadily. Does a voltage appear?</LessonQuestion>
                <LessonChoices
                  label="Still loop prediction"
                  value={fieldPrediction}
                  onChange={setFieldPrediction}
                  correctId={ramped ? 'changing' : undefined}
                  options={[
                    { id: 'none', label: 'No, nothing is physically moving' },
                    { id: 'changing', label: 'Yes, only while B is ramping up or down' },
                    { id: 'on', label: 'Yes, for as long as B stays turned on' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Ramp B up, down, or steady',
            status: ramped ? 'done' : fieldPrediction !== null ? 'active' : 'locked',
            summary: fieldMode === 'steady' ? 'Steady · 0 mV' : `${fieldMode === 'rising' ? '+' : '−'}${fieldRate.toFixed(1)} T/s`,
            content: (
              <section className="mx-controls-card" aria-label="Field ramp controls">
                <div className="mx-controls-head">
                  <span>Electromagnet B-field</span>
                  <strong>{fieldMode === 'steady' ? '0 T/s' : `${fieldMode === 'rising' ? '+' : '−'}${fieldRate.toFixed(1)} T/s`}</strong>
                </div>
                <LessonSegmented
                  stretch
                  label="Field ramp mode"
                  value={fieldMode}
                  onChange={(v) => { setFieldMode(v); if (v !== 'steady') setRamped(true); }}
                  options={[
                    { id: 'steady' as const, label: 'Steady' },
                    { id: 'rising' as const, label: 'Rising ↑' },
                    { id: 'falling' as const, label: 'Falling ↓' },
                  ]}
                />
                <Slider label="Ramp rate |dB/dt|" unit="T/s" value={fieldRate} min={0.5} max={5} step={0.5} onChange={setFieldRate} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Changing B creates curling E',
            status: fieldPrediction !== null && ramped ? 'done' : 'locked',
            summary: ramped ? '∮ E · dl = −dΦ_B / dt' : undefined,
            content: (
              <div className={`mx-verdict is-${fieldPrediction === 'changing' ? 'good' : 'warn'}`} role="status">
            <strong>{fieldPrediction === 'changing' ? 'Predicted ✓: changing B creates E' : 'Yes, only while B is changing!'}</strong>
            <span>Hold B steady at 1.0 T and voltage drops to 0 mV. That’s how transformers work.</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Stationary Copper Loop · Changing B-Field',
      stage: <FaradayPicture mode={fieldPrediction === null ? 'steady' : fieldMode} rateTPerS={fieldRate} />,
      inspectTitle: fieldPrediction !== null ? 'Transformer Principle' : 'Stationary Loop Readout',
      inspectSummary: fieldPrediction !== null
        ? 'A changing magnetic field induces a curling electric field.'
        : 'Predict whether ramping B through a still loop induces voltage.',
      inspect: (
        <MetricGrid
          title="Induced Loop EMF"
          badge={fieldPrediction !== null ? 'A = 0.01 m²' : 'Predict first'}
          items={[
            { label: 'dΦ/dt', value: fieldPrediction === null ? '?' : fieldMode === 'steady' ? '0 mWb/s' : `${(FARADAY_AREA_M2 * fieldRate * 1000).toFixed(0)} mWb/s`, tone: 'blue' },
            { label: 'Loop EMF', value: fieldPrediction === null ? '?' : emf === 0 ? '0 mV' : `${emf < 0 ? '−' : '+'}${Math.abs(emf * 1000).toFixed(0)} mV`, tone: 'amber' },
          ]}
        >
          <MetricBar label="Induced |EMF|" valueText={fieldPrediction !== null ? `${Math.abs(emf * 1000).toFixed(0)} mV` : '?'} fraction={fieldPrediction !== null ? Math.abs(emf) / 0.05 : 0} tone={emf === 0 || fieldPrediction === null ? 'muted' : 'amber'} />
        </MetricGrid>
      ),
      equation: fieldPrediction !== null ? {
        label: 'Faraday-Lenz Law',
        formula: '∮ E · dl = −dΦ_B / dt',
        note: 'The minus sign (Lenz’s law) means induced current always opposes the flux change.',
      } : undefined,
    },
    {
      id: 'check',
      label: 'Check',
      shortLabel: 'Check',
      title: 'Lock in Faraday’s Law',
      detail: 'One weber per second of flux change makes 1 volt per turn.',
      question: 'A 100-turn coil loses 2 mWb per turn in 0.1 s. Its induced voltage is…',
      done: checkAnswer === 'two',
      hint: checkAnswer === null
        ? { text: 'Compute ΔΦ/Δt per turn, then multiply by 100 turns.' }
        : checkAnswer === 'two'
          ? { text: 'Spot on! 0.002 Wb ÷ 0.1 s = 0.02 V/turn × 100 turns = 2 V.', tone: 'good' }
          : { text: '0.002 Wb ÷ 0.1 s = 0.02 V in each turn. Multiply by 100 turns!', tone: 'bad' },
      onQuickKey: (idx) => {
        const ids = ['small', 'two', 'big'] as const;
        if (ids[idx]) setCheckAnswer(ids[idx]);
      },
      accordion: {
        recommendedId: checkAnswer === 'two' ? 'result' : 'check',
        items: [
          {
            id: 'check',
            label: 'Check: 100 turns · 2 mWb in 0.1 s',
            status: checkAnswer === 'two' ? 'done' : 'active',
            summary: checkAnswer === 'two' ? '2 V ✓' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Check">A 100-turn coil loses 2 mWb per turn in 0.1 s. Its induced voltage is…</LessonQuestion>
                <LessonChoices
                  label="Coil voltage answer"
                  value={checkAnswer}
                  onChange={setCheckAnswer}
                  correctId="two"
                  options={[
                    { id: 'small', label: '0.02 V' },
                    { id: 'two', label: '2 V' },
                    { id: 'big', label: '200 V' },
                  ]}
                />
                {checkAnswer && checkAnswer !== 'two' ? (
                  <div className="mx-verdict is-warn" role="status">
                    <strong>Multiply by all 100 turns</strong>
                    <span>0.002 Wb ÷ 0.1 s = 0.02 V/turn × 100 turns = 2 V.</span>
                  </div>
                ) : null}
              </>
            ),
          },
          {
            id: 'result',
            label: 'Law 3 takeaway',
            status: checkAnswer === 'two' ? 'done' : 'locked',
            summary: checkAnswer === 'two' ? '1 Wb/s = 1 V per turn' : undefined,
            content: (
              <div className="mx-verdict is-good" role="status">
                <strong>Spot on ✓: 2 V</strong>
                <span>0.002 Wb ÷ 0.1 s = 0.02 V/turn × 100 turns = 2 V.</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Law 3 of 4 · Faraday’s Law',
      stage: (
        <ol className="maxwell-laws is-single" aria-label="Faraday's law">
          <li className="is-kept">
            <strong>3. Faraday’s Law of Induction</strong>
            <span>A changing magnetic flux creates a curling electric field, driving voltage in every turn of a coil.</span>
            <em>∮ E · dl = − dΦ_B ÷ dt</em>
            <small>1 Wb/s = 1 V per turn · drives generators &amp; motor Back-EMF</small>
          </li>
          <li className="is-note">
            <span>We now have changing B → E. Next: what creates B in the first place, and can changing E create B too?</span>
          </li>
        </ol>
      ),
      inspectTitle: 'Law 3 Mastered',
      inspectSummary: '1 Wb/s = 1 volt per turn.',
      inspect: (
        <MetricGrid
          title="Worked Check"
          items={[
            { label: 'ΔΦ / Δt', value: '0.02 Wb/s', tone: 'blue' },
            { label: 'Turns N', value: '100' },
            { label: 'Voltage', value: checkAnswer === 'two' ? '2.0 V ✓' : '?', tone: 'emerald' },
          ]}
        />
      ),
    },
  ];

  return (
    <StepLessonFrame
      lessonId={LESSON_ID}
      eyebrow="Chapter 0 · 0.3"
      title="A Changing Field Makes Current"
      steps={steps}
      stepId={stepId}
      onStep={(id) => setStepId(id as StepId)}
      inspectTitle="Change makes voltage"
      inspectSummary="Steady flux does nothing; changing flux drives EMF."
      motorTakeaway="Every spinning motor is also a generator: rotor magnets sweeping past stator coils induce Back-EMF that sets top speed (Lesson 9)."
      terms={[
        { term: 'Induced EMF (V)', definition: 'Voltage driven around a loop by changing flux: 1 V per Wb/s per turn.' },
        { term: 'Lenz’s law', definition: 'The minus sign: induced current opposes the flux change that created it.' },
        { term: 'Back-EMF', definition: 'Faraday voltage generated inside a spinning motor; limits speed for a given battery voltage.' },
      ]}
      next={{ href: '/tutorials/ampere-maxwell-law', label: 'Current, and Maxwell’s Addition' }}
      onBackToCatalog={onBackToCatalog}
      onRestart={onRestart}
      onHeaderProgressChange={onHeaderProgressChange}
    />
  );
};

export const LearningLessonFaraday = restartable(LESSON_ID, FaradayLab);
