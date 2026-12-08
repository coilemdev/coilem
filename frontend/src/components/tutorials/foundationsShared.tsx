import React from 'react';
import { createFieldSpatialIndex, gateFlux, sampleBIndexed } from './fieldProbe';
import type { FieldMesh } from './fieldProbe';
import type { FieldProbeReading } from './FieldTools';
import { LessonDock, LessonDockGroup, LessonDockToggle } from './lab/LessonLab';
import {
  formatDuration, formatFrequency, formatLength, formatSlowdown, lightSpeedMPerS, loopEmfV, periodS, wavelengthM,
} from './maxwellLab';
import './units-primer.css';
import './maxwell.css';

/**
 * Shared live instrumentation, cached FEA hooks, and diagrams for Chapter 0
 * (Maxwell's Equations). Matched to the main coilEM motor app's Charcoal + Amber
 * design system.
 */

export const MAGNET_DEPTH_MM = 10;
const LOOP_SAMPLES = 96;
export const FARADAY_AREA_M2 = 0.01;

export const microTm = (value: number) => (Math.abs(value * 1e6) < 0.005 ? '0.00' : (value * 1e6).toFixed(2).replace('-', '−'));

export function wavelengthsAcross(sizeM: number, wavelength: number): string {
  const twoFigures = (value: number) => Number(value.toPrecision(2)).toLocaleString('en-US');
  const ratio = sizeM / wavelength;
  return ratio < 0.5 ? `1/${twoFigures(1 / ratio)}` : twoFigures(ratio);
}

export const signed = (value: number, format: (size: number) => string) => (
  Math.abs(value) < 5e-7 ? format(0) : `${value < 0 ? '−' : '+'}${format(Math.abs(value))}`
);

// ── Cached & deduplicated FEA solve hook (0ms instant step/value switching!) ──
const solveDataCache = new Map<string, unknown>();
const solveInFlight = new Map<string, Promise<unknown>>();

type SolveState<T> = { data: T | null; error: string | null; loading: boolean };

export function useSolve<T>(active: boolean, key: string, fetcher: () => Promise<T>): SolveState<T> {
  const [state, setState] = React.useState<SolveState<T>>(() => ({
    data: solveDataCache.has(key) ? (solveDataCache.get(key) as T) : null,
    error: null,
    loading: false,
  }));
  const fetcherRef = React.useRef(fetcher);
  fetcherRef.current = fetcher;

  React.useEffect(() => {
    if (!active) return undefined;
    if (solveDataCache.has(key)) {
      setState({ data: solveDataCache.get(key) as T, error: null, loading: false });
      return undefined;
    }
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    const timer = window.setTimeout(() => {
      let promise = solveInFlight.get(key) as Promise<T> | undefined;
      if (!promise) {
        promise = fetcherRef.current()
          .then((result) => {
            solveDataCache.set(key, result);
            return result;
          })
          .finally(() => {
            solveInFlight.delete(key);
          });
        solveInFlight.set(key, promise);
      }
      promise
        .then((data) => {
          if (!cancelled) setState({ data, error: null, loading: false });
        })
        .catch((reason: unknown) => {
          if (!cancelled) {
            setState((previous) => ({
              data: previous.data,
              error: reason instanceof Error ? reason.message : 'The field solve failed.',
              loading: false,
            }));
          }
        });
    }, 90);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [active, key]);

  return state;
}

// ── Reusable Right-Panel Readout Widgets (matching Lesson 1) ──

export const MetricGrid: React.FC<{
  title?: string;
  badge?: string;
  items: ReadonlyArray<{ label: string; value: string; tone?: 'amber' | 'emerald' | 'blue' | 'red' }>;
  children?: React.ReactNode;
}> = ({ title, badge, items, children }) => (
  <section className="mx-readout-card">
    {title ? (
      <div className="mx-readout-head">
        <h3>{title}</h3>
        {badge ? <span>{badge}</span> : null}
      </div>
    ) : null}
    <div className={`mx-metric-grid is-cols-${items.length === 4 ? 2 : Math.min(3, Math.max(2, items.length))}`}>
      {items.map((item) => (
        <div key={item.label}>
          <span>{item.label}</span>
          <strong className={item.tone ? `is-${item.tone}` : undefined}>{item.value}</strong>
        </div>
      ))}
    </div>
    {children}
  </section>
);

export const MetricBar: React.FC<{
  label: string;
  valueText: string;
  fraction: number;
  tone?: 'amber' | 'emerald' | 'blue' | 'red' | 'muted';
  sublabel?: string;
}> = ({ label, valueText, fraction, tone = 'amber', sublabel }) => (
  <div className="mx-bar-row">
    <div className="mx-bar-top">
      <span>{label}{sublabel ? <small> · {sublabel}</small> : null}</span>
      <strong className={`is-${tone}`}>{valueText}</strong>
    </div>
    <div className="mx-bar-track">
      <div className={`mx-bar-fill is-${tone}`} style={{ width: `${Math.max(2, Math.min(100, fraction * 100))}%` }} />
    </div>
  </div>
);

export const ProbeReadoutCard: React.FC<{ reading: FieldProbeReading | null; hint?: string }> = ({ reading, hint }) => (
  <section className={`mx-readout-card${reading ? '' : ' is-muted'}`} aria-label="Live hover field probe">
    <div className="mx-readout-head">
      <h3>Live Cursor Probe</h3>
      <span>{reading ? `(${reading.xMm.toFixed(0)}, ${reading.yMm.toFixed(0)}) mm` : 'Hover 2D FEA'}</span>
    </div>
    {reading ? (
      <div className="mx-metric-grid is-cols-2">
        <div>
          <span>Flux density |B|</span>
          <strong className="is-amber">{reading.magnitudeT >= 0.01 ? `${reading.magnitudeT.toFixed(3)} T` : `${(reading.magnitudeT * 1e3).toFixed(2)} mT`}</strong>
        </div>
        <div>
          <span>Direction</span>
          <strong>{Math.round(reading.angleDeg)}°</strong>
        </div>
      </div>
    ) : (
      <p className="mx-micro-note">{hint ?? 'Switch to 2D FEA and hover anywhere to probe real |B|.'}</p>
    )}
  </section>
);

export const PresetRow: React.FC<{
  label: string;
  options: ReadonlyArray<{ id: string; label: string; active: boolean; onClick: () => void }>;
}> = ({ label, options }) => (
  <div className="mx-preset-row" role="group" aria-label={label}>
    {options.map((opt) => (
      <button
        key={opt.id}
        type="button"
        className={opt.active ? 'is-active' : undefined}
        aria-pressed={opt.active}
        onClick={opt.onClick}
      >
        {opt.label}
      </button>
    ))}
  </div>
);

/**
 * Unified 2D/3D stage with LessonDock at the bottom — matches Lesson 1's
 * chrome cleanly without double headers or legacy navy borders.
 */
export function FieldFrame({
  title,
  status,
  twoDStatus,
  note,
  threeD,
  threeDNote,
  defaultView = '2d',
  view: controlledView,
  onViewChange,
  layers = true,
  children,
}: {
  title: string;
  status: string;
  twoDStatus?: string;
  note: string;
  threeD?: React.ReactNode;
  threeDNote?: string;
  defaultView?: '2d' | '3d';
  view?: '2d' | '3d';
  onViewChange?: (next: '2d' | '3d') => void;
  layers?: boolean;
  children: (view: { showFluxDensity: boolean; showMesh: boolean; zoomSlot: HTMLDivElement | null }) => React.ReactNode;
}) {
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [internalView, setInternalView] = React.useState<'2d' | '3d'>(defaultView);
  const view = controlledView ?? internalView;
  const setView = React.useCallback((next: '2d' | '3d') => {
    setInternalView(next);
    onViewChange?.(next);
  }, [onViewChange]);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLDivElement | null>(null);
  const inThreeD = Boolean(threeD) && view === '3d';

  const tabs = threeD
    ? [
        { id: '3d' as const, label: '3D view' },
        { id: '2d' as const, label: layers ? '2D FEA' : '2D slice' },
      ]
    : [{ id: '2d' as const, label: layers ? '2D FEA' : '2D view' }];

  return (
    <div className="mx-field-frame">
      <div className="mx-field-stage">
        <div className="mx-stage-pill" aria-hidden="true">
          <strong>{title}</strong>
          <span>{!inThreeD && twoDStatus ? twoDStatus : status}</span>
        </div>
        {inThreeD ? threeD : children({ showFluxDensity, showMesh, zoomSlot })}
      </div>
      <LessonDock
        tabs={tabs}
        tab={inThreeD ? '3d' : '2d'}
        onTab={(next) => setView(next)}
        end={!inThreeD && layers ? <div ref={setZoomSlot} /> : (
          <span className="mx-dock-note">{inThreeD && threeDNote ? threeDNote : note}</span>
        )}
      >
        {layers ? (
          <LessonDockGroup label="Show">
            <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={inThreeD}>
              Flux density |B|
            </LessonDockToggle>
            <LessonDockToggle pressed={showMesh} onChange={setShowMesh} disabled={inThreeD}>
              Mesh
            </LessonDockToggle>
          </LessonDockGroup>
        ) : null}
      </LessonDock>
    </div>
  );
}

// ── FEA Field Integrals (using O(1) spatial hash index for instant 60fps drags!) ──

export interface BoxSides { right: number; top: number; left: number; bottom: number; net: number }

export function boxSideFluxes(mesh: FieldMesh, centerX: number, centerY: number, half: number): BoxSides | null {
  const bl: [number, number] = [centerX - half, centerY - half];
  const br: [number, number] = [centerX + half, centerY - half];
  const tr: [number, number] = [centerX + half, centerY + half];
  const tl: [number, number] = [centerX - half, centerY + half];
  const bottom = gateFlux(mesh, bl, br, MAGNET_DEPTH_MM);
  const right = gateFlux(mesh, br, tr, MAGNET_DEPTH_MM);
  const top = gateFlux(mesh, tr, tl, MAGNET_DEPTH_MM);
  const left = gateFlux(mesh, tl, bl, MAGNET_DEPTH_MM);
  if (!bottom || !right || !top || !left) return null;
  return {
    right: right.fluxWb, top: top.fluxWb, left: left.fluxWb, bottom: bottom.fluxWb,
    net: right.fluxWb + top.fluxWb + left.fluxWb + bottom.fluxWb,
  };
}

const spatialIndexCache = new WeakMap<FieldMesh, ReturnType<typeof createFieldSpatialIndex>>();

export function loopCirculationTm(mesh: FieldMesh, centerX: number, centerY: number, radiusMm: number): number | null {
  let index = spatialIndexCache.get(mesh);
  if (!index) {
    index = createFieldSpatialIndex(mesh);
    spatialIndexCache.set(mesh, index);
  }
  let total = 0;
  const stepMm = (2 * Math.PI * radiusMm) / LOOP_SAMPLES;
  for (let i = 0; i < LOOP_SAMPLES; i += 1) {
    const angle = ((i + 0.5) * 2 * Math.PI) / LOOP_SAMPLES;
    const b = sampleBIndexed(index, centerX + radiusMm * Math.cos(angle), centerY + radiusMm * Math.sin(angle));
    if (!b) return null;
    total += (-b.bx * Math.sin(angle) + b.by * Math.cos(angle)) * stepMm * 1e-3;
  }
  return total;
}

// ── Animated Physics Pictures (Motor-App Palette) ──

/** Faraday Step 3: stationary copper loop in a controllable rising/falling B-field. */
export function FaradayPicture({ mode, rateTPerS }: { mode: 'steady' | 'rising' | 'falling'; rateTPerS: number }) {
  const [fieldT, setFieldT] = React.useState(1);
  React.useEffect(() => {
    if (mode === 'steady') { setFieldT(1); return undefined; }
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const ramp = (((now - started) / 1000) * rateTPerS) % 1;
      setFieldT(mode === 'rising' ? ramp : 1 - ramp);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [mode, rateTPerS]);

  const emf = mode === 'steady' ? 0 : loopEmfV(FARADAY_AREA_M2, mode === 'rising' ? rateTPerS : -rateTPerS);
  const crosses: Array<[number, number]> = [];
  for (let x = 76; x <= 524; x += 48) for (let y = 66; y <= 296; y += 46) crosses.push([x, y]);
  const turn = emf === 0 ? 0 : emf < 0 ? -1 : 1;

  return (
    <svg
      className="units-primer-svg mx-svg-stage"
      viewBox="0 0 600 360"
      role="img"
      aria-label={`A stationary copper loop in a magnetic field that is ${mode}. Induced voltage: ${(emf * 1000).toFixed(0)} mV`}
    >
      {/* Subtle CAD dot field */}
      {crosses.map(([x, y]) => (
        <g key={`${x}-${y}`} className="mx-b-cross" transform={`translate(${x} ${y})`} opacity={0.14 + 0.86 * fieldT}>
          <line x1="-4.5" y1="-4.5" x2="4.5" y2="4.5" />
          <line x1="-4.5" y1="4.5" x2="4.5" y2="-4.5" />
        </g>
      ))}
      <text className="units-primer-caption" x="300" y="28" textAnchor="middle">
        B into screen (×) · {fieldT.toFixed(2)} T · {mode === 'steady' ? 'steady (dB/dt = 0)' : `${mode} at ${rateTPerS.toFixed(1)} T/s`}
      </text>

      {/* Copper pickup loop */}
      <rect className="maxwell-loop" x="196" y="78" width="208" height="202" rx="12" />
      <rect className="mx-loop-inner" x="200" y="82" width="200" height="194" rx="8" opacity={mode === 'steady' ? 0.05 : 0.12} />

      {/* Circular induced E-field arrows */}
      {turn !== 0 ? [0, 1, 3].map((side) => (
        <path
          key={side}
          className="maxwell-e-turn"
          transform={`rotate(${side * 90} 300 179) translate(300 62) scale(${turn < 0 ? -1 : 1} 1)`}
          d="M -36 0 h 64 m -13 -7 l 13 7 l -13 7"
        />
      )) : null}

      {/* Digital voltmeter on bottom wire */}
      <g className="maxwell-meter" transform="translate(300 280)">
        <rect x="-64" y="-20" width="128" height="40" rx="10" />
        <text x="0" y="6" textAnchor="middle">
          {emf === 0 ? '0 mV' : `${emf < 0 ? '−' : '+'}${Math.abs(emf * 1000).toFixed(0)} mV`}
        </text>
      </g>

      <text className="units-primer-caption" x="300" y="340" textAnchor="middle">
        {turn === 0
          ? 'Steady flux drives 0 mV, no matter how strong B is.'
          : 'Amber arrows: curling E-field induced by changing B (Lenz’s law opposes the change).'}
      </text>
    </svg>
  );
}

/** Ampère-Maxwell Step 2: wire charging capacitor plates with animated current beads & growing E. */
export function GapPicture({ currentA, loopAt, revealed }: { currentA: number; loopAt: 'wire' | 'gap'; revealed: boolean }) {
  const [phase, setPhase] = React.useState(0);
  React.useEffect(() => {
    if (currentA <= 0) return undefined;
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      setPhase((((now - started) / 1000) * (0.16 + currentA * 0.12)) % 1);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [currentA]);

  const loopX = loopAt === 'wire' ? 148 : 300;
  const showLoop = loopAt === 'wire' || revealed;

  return (
    <svg
      className="units-primer-svg mx-svg-stage"
      viewBox="0 0 600 360"
      role="img"
      aria-label={`Current of ${currentA.toFixed(1)} A charging two plates, Amperian loop around the ${loopAt}`}
    >
      <text className="units-primer-caption" x="300" y="26" textAnchor="middle">
          Current charges two metal plates; no electrons cross the air gap
      </text>

      {/* Copper leads */}
      <line className="mx-copper-wire" x1="30" y1="180" x2="248" y2="180" />
      <line className="mx-copper-wire" x1="352" y1="180" x2="570" y2="180" />
      {currentA > 0 ? [0, 1, 2].flatMap((dot) => [
        40 + ((phase + dot / 3) % 1) * 198,
        362 + ((phase + dot / 3) % 1) * 198,
      ]).map((x, index) => (
        <circle key={index} className="maxwell-current-dot" cx={x} cy="180" r="4.5" />
      )) : null}

      {/* Capacitor plates */}
      <rect className="maxwell-plate is-pos" x="244" y="88" width="12" height="184" rx="3" />
      <rect className="maxwell-plate is-neg" x="344" y="88" width="12" height="184" rx="3" />
      <text className="mx-plate-sign is-pos" x="250" y="80" textAnchor="middle">+</text>
      <text className="mx-plate-sign is-neg" x="350" y="80" textAnchor="middle">−</text>

      {/* Growing amber E-field lines across the gap */}
      {[110, 145, 180, 215, 250].map((y) => (
        <line
          key={y}
          className="maxwell-e-line is-through"
          markerEnd="url(#maxwell-gap-arrow)"
          x1="262"
          y1={y}
          x2={262 + 26 + 48 * (currentA > 0 ? phase : 0.4)}
          y2={y}
          opacity={currentA > 0 ? 0.35 + 0.65 * phase : 0.25}
        />
      ))}
      <defs>
        <marker id="maxwell-gap-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 9 5 L 0 9 Z" className="maxwell-e-head is-through" />
        </marker>
      </defs>

      <text className="maxwell-tag is-e" x="300" y="298" textAnchor="middle">
        {currentA > 0 ? 'E growing (dE/dt > 0)' : 'E steady (dE/dt = 0)'}
      </text>
      <text className="maxwell-tag" x="140" y="212" textAnchor="middle">I = {currentA.toFixed(1)} A →</text>

      {/* Amperian B loop */}
      {showLoop ? (
        <g className={`maxwell-b-loop${loopAt === 'gap' ? ' is-gap' : ''}`}>
          <ellipse cx={loopX} cy="180" rx="28" ry="98" />
          <path d={`M ${loopX + 28} 173 l -7 14 h 14 Z`} />
          <text x={loopX} y="66" textAnchor="middle">B loop · {loopAt === 'wire' ? 'wire' : 'gap'}</text>
        </g>
      ) : null}

      <text className="units-primer-caption" x="300" y="340" textAnchor="middle">
        {loopAt === 'gap' && revealed
          ? 'Zero real current crosses the gap, yet growing E creates the exact same circulating B.'
          : 'Switch the loop to the gap to test Maxwell’s displacement current.'}
      </text>
    </svg>
  );
}

/** 2D fallback / flat view for the EM wave. */
export function WavePicture({
  revealed,
  waves = 2,
  hertz = 20e3,
  sourceLabel = '20 kHz Drive',
}: {
  revealed: boolean;
  waves?: number;
  hertz?: number;
  sourceLabel?: string;
}) {
  const [phase, setPhase] = React.useState(0);
  const wavesRef = React.useRef(waves);
  wavesRef.current = waves;
  React.useEffect(() => {
    if (!revealed) return undefined;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const seconds = (now - last) / 1000;
      last = now;
      setPhase((value) => value + seconds * 0.85 * wavesRef.current);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [revealed]);

  const x0 = 70;
  const span = 460;
  const samples = 138;
  const at = (index: number) => {
    const u = index / samples;
    const envelope = revealed ? 1 : Math.exp(-u * 9);
    return { x: x0 + u * span, value: Math.sin(u * waves * 2 * Math.PI - phase) * envelope };
  };
  const points = Array.from({ length: samples + 1 }, (_, index) => at(index));
  const ePath = points.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${(180 - p.value * 84).toFixed(1)}`).join(' ');
  const bPath = points.map((p, i) => `${i ? 'L' : 'M'} ${(p.x - p.value * 40).toFixed(1)} ${(180 + p.value * 30).toFixed(1)}`).join(' ');
  const lambdaM = wavelengthM(hertz);
  const cycleS = periodS(hertz);
  const realPerViewSec = ((0.85 * waves) / (2 * Math.PI)) * cycleS;
  const slowdown = realPerViewSec > 0 ? 1 / realPerViewSec : 1;
  const bracketPx = Math.min(span, span / Math.max(waves, 0.01));
  const bracketLabel = waves >= 1 ? `1 λ = ${formatLength(lambdaM)}` : `${waves} λ = ${formatLength(waves * lambdaM)}`;

  return (
    <svg className="units-primer-svg mx-svg-stage" viewBox="0 0 600 360" role="img" aria-label="Electromagnetic wave with perpendicular E and B fields">
      <text className="units-primer-caption" x="300" y="24" textAnchor="middle">
        {revealed
          ? `${sourceLabel} (${formatFrequency(hertz)}) · 1 cycle T = ${formatDuration(cycleS)} · ${formatSlowdown(slowdown)} slow-mo`
          : 'Oscillating charge disturbs E and B. Predict what happens.'}
      </text>
      <line className="units-primer-axis" x1={x0} y1="180" x2={x0 + span + 20} y2="180" />
      {points.filter((_, index) => index % 3 === 0).map((point) => (
        <React.Fragment key={point.x}>
          <line className="maxwell-wave-e-rib" x1={point.x} y1="180" x2={point.x} y2={180 - point.value * 84} />
          <line className="maxwell-wave-b-rib" x1={point.x} y1="180" x2={point.x - point.value * 40} y2={180 + point.value * 30} />
        </React.Fragment>
      ))}
      <path className="maxwell-wave-e" d={ePath} />
      <path className="maxwell-wave-b" d={bPath} />
      <circle className="maxwell-charge" cx={x0 - 22} cy={180 + (revealed ? Math.sin(phase) * 18 : 0)} r="11" />
      <g className="maxwell-wave-bracket" aria-hidden="true">
        <line x1={x0} y1="296" x2={x0 + bracketPx} y2="296" stroke="#34d399" strokeWidth="2" />
        <line x1={x0} y1="289" x2={x0} y2="303" stroke="#34d399" strokeWidth="2" />
        <line x1={x0 + bracketPx} y1="289" x2={x0 + bracketPx} y2="303" stroke="#34d399" strokeWidth="2" />
        <text x={x0 + bracketPx / 2} y="316" textAnchor="middle" fill="#34d399" fontSize="11" fontWeight="700" fontFamily="var(--font-mono, monospace)">
          {bracketLabel}
        </text>
      </g>
      <text className="maxwell-tag is-e" x="560" y="72" textAnchor="end">E (V/m)</text>
      <text className="maxwell-tag is-b" x="560" y="276" textAnchor="end">B (T)</text>
      {revealed ? (
        <text className="maxwell-count" x="300" y="344" textAnchor="middle">
          1 s view = {formatDuration(realPerViewSec)} real · c = {(lightSpeedMPerS() / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })} km/s
        </text>
      ) : null}
    </svg>
  );
}
