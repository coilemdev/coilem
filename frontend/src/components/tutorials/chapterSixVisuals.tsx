import React from 'react';
import { Ch3LimitBar } from './motorConstantsVisuals';
import { PENDING, fmtRpm, fmtTorque, fmtWatts } from './motorConstantsParts';
import type { SpeedGearCurve } from './lessonSolveTypes';
import type { LossMap, PowerSplit } from './lossesLab';
import { powerSplit } from './lossesLab';
import { efficiencyBands, efficiencyColor } from '../../public/performanceView';

const RAD_PER_S_PER_RPM = (2 * Math.PI) / 60;
const fmtHeat = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString()} W`;
const fmtPct = (value: number) => `${value < 10 ? value.toFixed(0) : value.toFixed(1)}%`;
const fmtInertiaShort = (value: number) => `${Number(value.toPrecision(2))} kg·m²`;
const fmtShare = (share: number) => `${share < 0.1 ? (share * 100).toFixed(1) : Math.round(share * 100)}%`;

/** Electrical frequency in Hz for shaft speed and pole count: f_e = rpm * poles / 120. */
export const electricalFreqHz = (speedRpm: number, poles: number): number => (speedRpm * poles) / 120;

export type CurveRegion = 'mtpa' | 'field_weakening' | 'exhausted';

export interface CurveSample {
  speedRpm: number;
  torqueNm: number;
  powerW: number;
  region: CurveRegion;
  /** Approximate field-weakening advance angle γ (0° in MTPA, rising toward 90° near max speed). */
  approxGammaDeg: number;
}

/** Linearly interpolate a solved SpeedGearCurve at any speed, tagging MTPA vs. field weakening. */
export function sampleSpeedGearCurve(curve: SpeedGearCurve, speedRpm: number): CurveSample {
  const speeds = curve.speed_rpm;
  const torques = curve.torque_Nm;
  const powers = curve.power_W;
  if (speeds.length === 0 || speedRpm < 0) {
    return { speedRpm: Math.max(0, speedRpm), torqueNm: 0, powerW: 0, region: 'exhausted', approxGammaDeg: 0 };
  }
  const lastSpeed = speeds[speeds.length - 1];
  if (speedRpm > lastSpeed) {
    return { speedRpm, torqueNm: 0, powerW: 0, region: 'exhausted', approxGammaDeg: 90 };
  }
  let torqueNm = torques[0] ?? 0;
  let powerW = powers[0] ?? 0;
  if (speedRpm > speeds[0]) {
    const upper = speeds.findIndex((item) => item >= speedRpm);
    if (upper > 0) {
      const lower = upper - 1;
      const span = Math.max(speeds[upper] - speeds[lower], 1e-9);
      const t = (speedRpm - speeds[lower]) / span;
      torqueNm = Math.max(0, torques[lower] * (1 - t) + torques[upper] * t);
      powerW = Math.max(0, powers[lower] * (1 - t) + powers[upper] * t);
    }
  }
  const region: CurveRegion = torqueNm <= 0.005
    ? 'exhausted'
    : speedRpm <= curve.base_speed_rpm * 1.01
      ? 'mtpa'
      : 'field_weakening';
  const fwSpan = Math.max(curve.max_speed_rpm - curve.base_speed_rpm, 1);
  const fwFrac = region === 'mtpa'
    ? 0
    : Math.min(1, Math.max(0, (speedRpm - curve.base_speed_rpm) / fwSpan));
  const approxGammaDeg = region === 'mtpa' ? 0 : Math.round(fwFrac * 78);
  return { speedRpm, torqueNm, powerW, region, approxGammaDeg };
}

/**
 * Derive the solver's hysteresis (∝ f) vs. lamination eddy (∝ f²) crossover speed
 * from two sub-corner speeds at the same light torque. Below base speed the flux
 * density is constant, so P_fe(f) = k_h·f + k_e·f² determines the exact ratio.
 */
export function estimateIronCrossoverRpm(map: LossMap | null): number {
  if (!map) return 1530;
  const s1 = powerSplit(map, 1, 500);
  const s2 = powerSplit(map, 1, 1000);
  if (!s1 || !s2 || s1.ironW <= 0 || s2.ironW <= 2 * s1.ironW) return 1530;
  const eddy500 = (s2.ironW - 2 * s1.ironW) / 2;
  const hyst500 = s1.ironW - eddy500;
  if (eddy500 <= 0 || hyst500 <= 0) return 1530;
  // At crossover rpm, hyst == eddy => (rpm / 500) = hyst500 / eddy500.
  return Math.max(250, Math.min(6000, 500 * (hyst500 / eddy500)));
}

export function splitIronLoss(ironW: number, speedRpm: number, crossoverRpm: number): {
  hystW: number;
  eddyW: number;
  eddyShare: number;
} {
  if (ironW <= 0 || speedRpm <= 0) return { hystW: 0, eddyW: 0, eddyShare: 0 };
  const ratio = speedRpm / Math.max(crossoverRpm, 1);
  const eddyShare = ratio / (1 + ratio);
  const eddyW = ironW * eddyShare;
  return { hystW: Math.max(0, ironW - eddyW), eddyW, eddyShare };
}

// =============================================================================
// LESSON 19 (Speed, Voltage & Torque-Speed Curve) VISUALS
// =============================================================================

/**
 * Compact Inspect rail visual for Lesson 19: shows how battery DC bus sets
 * phase voltage headroom (V_dc / √3) and where MTPA hands off to field weakening.
 */
export function EnvelopeBudgetSvg({
  busV,
  continuous,
  peak,
  showDetails,
}: {
  busV: number;
  continuous: SpeedGearCurve | null;
  peak: SpeedGearCurve | null;
  showDetails: boolean;
}) {
  const phaseLimitV = busV / Math.sqrt(3);
  const maxRefRpm = 3600;
  const baseFrac = continuous ? Math.min(0.88, Math.max(0.08, continuous.base_speed_rpm / maxRefRpm)) : 0.3;
  const maxFrac = continuous ? Math.min(0.98, Math.max(baseFrac + 0.08, continuous.max_speed_rpm / maxRefRpm)) : 0.9;
  const barX = 16;
  const barW = 268;
  const cornerX = barX + barW * baseFrac;
  const endX = barX + barW * maxFrac;

  return (
    <section className="lesson-lab-card ch3-visual-card" aria-label="Voltage headroom and control regimes">
      <div className="ch3-card-head">
        <h3>Drive envelope · {busV} V bus</h3>
        <span className={`ch3-badge ${busV >= 48 ? 'is-cyan' : 'is-amber'}`}>
          {phaseLimitV.toFixed(1)} V / ph max
        </span>
      </div>
      <svg
        className="ch3-inspect-svg"
        viewBox="0 0 300 96"
        role="img"
        aria-label={`Speed regions on ${busV} V battery: constant torque MTPA up to base speed, then field weakening`}
      >
        <text x={barX} y="15" fill="#94a3b8" fontSize="8.5" fontFamily="var(--font-mono)">
          SVPWM PHASE LIMIT: {busV} V ÷ √3 = {phaseLimitV.toFixed(1)} V PEAK
        </text>

        {/* Full track */}
        <rect x={barX} y="24" width={barW} height="22" rx="5" fill="rgba(148,163,184,0.12)" stroke="rgba(148,163,184,0.22)" />

        {showDetails && continuous ? (
          <>
            {/* MTPA Constant-torque band */}
            <rect
              x={barX}
              y="24"
              width={Math.max(8, cornerX - barX)}
              height="22"
              rx="5"
              fill="rgba(245,158,11,0.26)"
              stroke="rgba(251,191,36,0.65)"
              strokeWidth="1.2"
            />
            {/* Field weakening band */}
            <rect
              x={cornerX}
              y="24"
              width={Math.max(8, endX - cornerX)}
              height="22"
              fill="rgba(34,211,238,0.18)"
              stroke="rgba(34,211,238,0.55)"
              strokeWidth="1.1"
            />
            {/* Corner vertical marker */}
            <line x1={cornerX} y1="20" x2={cornerX} y2="52" stroke="#f8fafc" strokeWidth="1.8" strokeDasharray="3 2" />
            <text x={barX + (cornerX - barX) / 2} y="38" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
              MTPA
            </text>
            <text x={cornerX + (endX - cornerX) / 2} y="38" textAnchor="middle" fill="#a5f3fc" fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
              FIELD WEAKENING (γ&gt;0°)
            </text>
            <text x={barX} y="64" fill="#cbd5e1" fontSize="8.5" fontFamily="var(--font-mono)">
              0 rpm
            </text>
            <text x={Math.min(barX + barW - 55, Math.max(barX + 40, cornerX))} y="64" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
              Base {Math.round(continuous.base_speed_rpm).toLocaleString()}
            </text>
            <text x={barX + barW} y="64" textAnchor="end" fill="#67e8f9" fontSize="8.5" fontFamily="var(--font-mono)">
              0 N·m @ {Math.round(continuous.max_speed_rpm).toLocaleString()}
            </text>
            <text x={barX} y="84" fill="#94a3b8" fontSize="8.5" fontFamily="var(--font-mono)">
              All-day: {fmtTorque(continuous.stall_torque_Nm)} · {fmtWatts(continuous.peak_power_W)} pk
            </text>
            {peak ? (
              <text x={barX + barW} y="84" textAnchor="end" fill="#a5f3fc" fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
                Burst: {fmtTorque(peak.stall_torque_Nm)}
              </text>
            ) : null}
          </>
        ) : (
          <text x={barX + barW / 2} y="39" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="var(--font-mono)">
            Solve curve to reveal base speed &amp; regions
          </text>
        )}
      </svg>
    </section>
  );
}

export interface EnvelopeChartSeries {
  id: string;
  label: string;
  curve: SpeedGearCurve;
  tone: 'amber' | 'cyan' | 'emerald';
  dashed?: boolean;
}

export interface EnvelopeChartMarker {
  id: string;
  speedRpm: number;
  torqueNm: number;
  label: string;
  fits: boolean;
  active?: boolean;
}

const SERIES_STROKE: Record<EnvelopeChartSeries['tone'], string> = {
  amber: '#f59e0b',
  cyan: '#38bdf8',
  emerald: '#34d399',
};

/**
 * Interactive coilEM-style Torque–Speed & Power–Speed Envelope chart.
 * Mirrors PerformancePanel.tsx: Torque/Power toggle, live speed crosshair scrub,
 * MTPA vs. Field Weakening region callouts, constant-power line, and demand points.
 */
export function InteractiveTorqueSpeedChart({
  title,
  subtitle,
  series,
  xMax,
  yMaxTorque,
  markers = [],
  powerLineW = null,
  showRegions = true,
  allowPowerToggle = true,
  defaultQuantity = 'torque',
}: {
  title?: string;
  subtitle?: string;
  series: readonly EnvelopeChartSeries[];
  xMax: number;
  yMaxTorque: number;
  markers?: readonly EnvelopeChartMarker[];
  powerLineW?: number | null;
  showRegions?: boolean;
  allowPowerToggle?: boolean;
  defaultQuantity?: 'torque' | 'power';
}) {
  const [quantity, setQuantity] = React.useState<'torque' | 'power'>(defaultQuantity);
  React.useEffect(() => { setQuantity(defaultQuantity); }, [defaultQuantity]);
  const [hoverRpm, setHoverRpm] = React.useState<number | null>(null);
  const activeQuantity = allowPowerToggle ? quantity : 'torque';

  const W = 640;
  const H = 348;
  const left = 58;
  const right = W - 20;
  const top = 34;
  const bottom = H - 52;
  const plotW = right - left;
  const plotH = bottom - top;

  const yMaxPower = React.useMemo(() => {
    const peakW = Math.max(
      100,
      ...series.map((item) => item.curve.peak_power_W),
      powerLineW ?? 0,
      ...markers.map((m) => m.torqueNm * m.speedRpm * RAD_PER_S_PER_RPM),
    );
    const step = peakW > 2000 ? 500 : peakW > 800 ? 250 : peakW > 300 ? 100 : 50;
    return Math.ceil((peakW * 1.15) / step) * step;
  }, [markers, powerLineW, series]);

  const yMax = activeQuantity === 'torque' ? yMaxTorque : yMaxPower;
  const x = (rpm: number) => left + (Math.min(Math.max(rpm, 0), xMax) / xMax) * plotW;
  const y = (val: number) => bottom - (Math.min(Math.max(val, 0), yMax) / yMax) * plotH;

  const xStep = xMax > 2500 ? 1000 : xMax > 1200 ? 500 : xMax > 500 ? 200 : 100;
  const xTicks = Array.from({ length: Math.floor(xMax / xStep) }, (_, i) => (i + 1) * xStep);
  const yStep = activeQuantity === 'torque'
    ? (yMax > 18 ? 5 : yMax > 7 ? 2 : yMax > 3 ? 1 : 0.5)
    : (yMax > 2000 ? 500 : yMax > 800 ? 250 : yMax > 300 ? 100 : 50);
  const yTicks = Array.from({ length: Math.floor(yMax / yStep) }, (_, i) => Number(((i + 1) * yStep).toPrecision(4)));

  const primary = series[0]?.curve ?? null;
  const baseRpm = primary ? primary.base_speed_rpm : 0;
  const showBaseLine = showRegions && primary !== null && baseRpm > 0 && baseRpm < xMax * 0.96;

  // Constant-power curve in torque mode, or flat horizontal line in power mode.
  const powerGuidePath = React.useMemo(() => {
    if (!powerLineW || powerLineW <= 0) return null;
    if (activeQuantity === 'power') {
      if (powerLineW > yMax) return null;
      return `M ${left} ${y(powerLineW).toFixed(1)} L ${right} ${y(powerLineW).toFixed(1)}`;
    }
    return Array.from({ length: 84 }, (_, idx) => (xMax * (idx + 1)) / 84)
      .map((rpm) => ({ rpm, torque: powerLineW / (rpm * RAD_PER_S_PER_RPM) }))
      .filter((pt) => pt.torque <= yMax)
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${x(pt.rpm).toFixed(1)} ${y(pt.torque).toFixed(1)}`)
      .join(' ');
  }, [activeQuantity, powerLineW, xMax, yMax]);

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const svgX = ((event.clientX - rect.left) / rect.width) * W;
    const frac = (svgX - left) / plotW;
    if (frac >= 0 && frac <= 1) setHoverRpm(frac * xMax);
    else setHoverRpm(null);
  };

  const hoverSamples = hoverRpm === null
    ? null
    : series.map((item) => ({ item, sample: sampleSpeedGearCurve(item.curve, hoverRpm) }));

  return (
    <div className="ch3-visual-board">
      {title || subtitle || allowPowerToggle ? (
        <div className="ch3-board-head">
          {title || subtitle ? (
            <div>
              {title ? <h3 className="ch3-board-title">{title}</h3> : null}
              {subtitle ? <p className="ch3-board-sub">{subtitle}</p> : null}
            </div>
          ) : null}
          {allowPowerToggle ? (
            <div className="ch6-pill-toggle" role="group" aria-label="Envelope quantity">
              <button type="button" aria-pressed={activeQuantity === 'torque'} onClick={() => setQuantity('torque')}>
                Torque (N·m)
              </button>
              <button type="button" aria-pressed={activeQuantity === 'power'} onClick={() => setQuantity('power')}>
                Power (W)
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Live legend + scrub readout strip (mirrors PerformancePanel) */}
      <div className="ch6-chart-readout" aria-live="polite">
        {hoverRpm !== null && hoverSamples ? (
          <div className="ch6-readout-live">
            <strong className="ch6-readout-rpm">{Math.round(hoverRpm).toLocaleString()} rpm</strong>
            {hoverSamples.map(({ item, sample }) => (
              <span key={item.id} className="ch6-readout-item">
                <i style={{ background: SERIES_STROKE[item.tone] }} />
                <span>{item.label}:</span>
                <strong>
                  {activeQuantity === 'torque' ? fmtTorque(sample.torqueNm) : fmtWatts(sample.powerW)}
                </strong>
                <small>
                  ({activeQuantity === 'torque' ? fmtWatts(sample.powerW) : fmtTorque(sample.torqueNm)} ·{' '}
                  {sample.region === 'mtpa'
                    ? 'MTPA, γ ≈ 0°'
                    : sample.region === 'field_weakening'
                      ? `Field weakening, γ ≈ ${sample.approxGammaDeg}°`
                      : 'Voltage limit reached'})
                </small>
              </span>
            ))}
          </div>
        ) : (
          <div className="ch6-readout-legend">
            {series.map((item) => (
              <span key={item.id} className="ch6-readout-item">
                <i style={{ background: SERIES_STROKE[item.tone] }} />
                <strong>{item.label}</strong>
                <small>
                  {fmtTorque(item.curve.stall_torque_Nm)} → base {fmtRpm(item.curve.base_speed_rpm)} · pk {fmtWatts(item.curve.peak_power_W)}
                </small>
              </span>
            ))}
            <span className="ch6-scrub-hint">Hover chart to inspect speed &amp; control regime</span>
          </div>
        )}
      </div>

      <svg
        className="ch3-svg-frame ch6-interactive-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${activeQuantity === 'torque' ? 'Torque' : 'Power'} against speed curve`}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHoverRpm(null)}
      >
        {/* Shaded MTPA vs Field Weakening bands */}
        {showBaseLine ? (
          <>
            <rect
              x={left}
              y={top}
              width={Math.max(0, x(baseRpm) - left)}
              height={plotH}
              fill="rgba(245, 158, 11, 0.06)"
            />
            <rect
              x={x(baseRpm)}
              y={top}
              width={Math.max(0, right - x(baseRpm))}
              height={plotH}
              fill="rgba(34, 211, 238, 0.05)"
            />
            <text
              x={left + Math.max(24, (x(baseRpm) - left) / 2)}
              y={top + 14}
              textAnchor="middle"
              fill="#fbbf24"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="var(--font-mono)"
              opacity="0.88"
            >
              MTPA · CONSTANT TORQUE
            </text>
            <text
              x={x(baseRpm) + Math.max(60, (right - x(baseRpm)) / 2)}
              y={top + 14}
              textAnchor="middle"
              fill="#67e8f9"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="var(--font-mono)"
              opacity="0.88"
            >
              FIELD WEAKENING (VOLTAGE LIMITED · γ &gt; 0°)
            </text>
          </>
        ) : null}

        {/* Grid lines & axes */}
        {xTicks.map((rpm) => (
          <g key={`x-${rpm}`}>
            <line x1={x(rpm)} y1={top} x2={x(rpm)} y2={bottom} stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
            <text x={x(rpm)} y={bottom + 18} textAnchor="middle" fill="#94a3b8" fontSize="10.5" fontFamily="var(--font-mono)">
              {rpm.toLocaleString()}
            </text>
          </g>
        ))}
        {yTicks.map((val) => (
          <g key={`y-${val}`}>
            <line x1={left} y1={y(val)} x2={right} y2={y(val)} stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
            <text x={left - 8} y={y(val) + 4} textAnchor="end" fill="#94a3b8" fontSize="10.5" fontFamily="var(--font-mono)">
              {val.toLocaleString()}
            </text>
          </g>
        ))}
        <line x1={left} y1={top} x2={left} y2={bottom} stroke="rgba(148,163,184,0.35)" strokeWidth="1.2" />
        <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="rgba(148,163,184,0.35)" strokeWidth="1.2" />
        <text x={left - 8} y={bottom + 4} textAnchor="end" fill="#94a3b8" fontSize="10.5" fontFamily="var(--font-mono)">0</text>
        <text x={(left + right) / 2} y={H - 10} textAnchor="middle" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">speed, rpm →</text>
        <text x={left} y={top - 10} fill="#cbd5e1" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">
          {activeQuantity === 'torque' ? 'Torque (N·m)' : 'Mechanical Power (W)'}
        </text>

        {/* Base speed dashed hairline */}
        {showBaseLine ? (
          <g>
            <line
              x1={x(baseRpm)}
              y1={top}
              x2={x(baseRpm)}
              y2={bottom}
              stroke="rgba(248,250,252,0.48)"
              strokeWidth="1.3"
              strokeDasharray="4 4"
            />
            <text
              x={x(baseRpm) + 5}
              y={bottom - 8}
              fill="#e2e8f0"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="var(--font-mono)"
            >
              base {Math.round(baseRpm).toLocaleString()} rpm
            </text>
          </g>
        ) : null}

        {/* Constant-power hyperbola / line */}
        {powerGuidePath ? (
          <g>
            <path
              d={powerGuidePath}
              fill="none"
              stroke="rgba(248, 250, 252, 0.42)"
              strokeWidth="1.4"
              strokeDasharray="5 4"
            />
            <text
              x={right - 6}
              y={activeQuantity === 'power' ? Math.max(top + 28, y(powerLineW ?? 0) - 6) : top + 30}
              textAnchor="end"
              fill="#cbd5e1"
              fontSize="9.5"
              fontFamily="var(--font-mono)"
            >
              - - - constant {fmtWatts(powerLineW ?? 0)}
            </text>
          </g>
        ) : null}

        {/* Envelope curves */}
        {series.map((item) => {
          const stroke = SERIES_STROKE[item.tone];
          const pts = item.curve.speed_rpm
            .map((rpm, i) => ({
              rpm,
              val: activeQuantity === 'torque' ? item.curve.torque_Nm[i] : item.curve.power_W[i],
            }))
            .filter((pt) => pt.rpm <= xMax);
          const d = pts
            .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${x(pt.rpm).toFixed(1)} ${y(pt.val).toFixed(1)}`)
            .join(' ');
          const cornerVal = activeQuantity === 'torque'
            ? item.curve.stall_torque_Nm
            : sampleSpeedGearCurve(item.curve, item.curve.base_speed_rpm).powerW;
          const peakPowerIdx = item.curve.power_W.indexOf(Math.max(...item.curve.power_W));
          const peakPowerRpm = item.curve.speed_rpm[peakPowerIdx] ?? item.curve.base_speed_rpm;
          return (
            <g key={item.id}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeDasharray={item.dashed ? '6 4' : undefined}
              />
              {item.curve.base_speed_rpm <= xMax ? (
                <circle
                  cx={x(item.curve.base_speed_rpm)}
                  cy={y(cornerVal)}
                  r="4.5"
                  fill="#0b0f17"
                  stroke={stroke}
                  strokeWidth="2.2"
                />
              ) : null}
              {activeQuantity === 'power' && peakPowerRpm <= xMax ? (
                <g>
                  <circle
                    cx={x(peakPowerRpm)}
                    cy={y(item.curve.peak_power_W)}
                    r="5"
                    fill={stroke}
                    stroke="#0b0f17"
                    strokeWidth="1.5"
                  />
                </g>
              ) : null}
            </g>
          );
        })}

        {/* Operating point / joint demand markers */}
        {markers.map((marker) => {
          const val = activeQuantity === 'torque'
            ? marker.torqueNm
            : marker.torqueNm * marker.speedRpm * RAD_PER_S_PER_RPM;
          const cx = x(marker.speedRpm);
          const cy = y(val);
          const anchorEnd = marker.speedRpm > xMax * 0.68;
          const color = marker.fits ? '#34d399' : '#f87171';
          return (
            <g key={marker.id}>
              <circle
                cx={cx}
                cy={cy}
                r={marker.active ? 8.5 : 6.5}
                fill="rgba(11,15,23,0.9)"
                stroke={color}
                strokeWidth={marker.active ? 2.8 : 2.2}
              />
              <circle cx={cx} cy={cy} r="2.6" fill={color} />
              <text
                x={cx + (anchorEnd ? -12 : 12)}
                y={cy + (cy < top + 28 ? 16 : -10)}
                textAnchor={anchorEnd ? 'end' : 'start'}
                fill="#f8fafc"
                fontSize="11"
                fontWeight="700"
                fontFamily="var(--font-mono)"
              >
                {marker.label}
              </text>
            </g>
          );
        })}

        {/* Hover crosshair & snapped dots */}
        {hoverRpm !== null && hoverSamples ? (
          <g pointerEvents="none">
            <line
              x1={x(hoverRpm)}
              y1={top}
              x2={x(hoverRpm)}
              y2={bottom}
              stroke="rgba(248,250,252,0.55)"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            {hoverSamples.map(({ item, sample }) => {
              const val = activeQuantity === 'torque' ? sample.torqueNm : sample.powerW;
              return (
                <circle
                  key={`h-${item.id}`}
                  cx={x(hoverRpm)}
                  cy={y(val)}
                  r="5.5"
                  fill={SERIES_STROKE[item.tone]}
                  stroke="#0b0f17"
                  strokeWidth="2"
                />
              );
            })}
          </g>
        ) : null}
      </svg>
    </div>
  );
}

/**
 * Lesson 19: Visual reflected-inertia comparison board (Feel tab).
 */
export function InertiaFeelBoard({
  linkInertiaKgM2,
  reflected10,
  reflected20,
  coggingNm,
  activeRatio,
  onSelectRatio,
}: {
  linkInertiaKgM2: number;
  reflected10: number | null;
  reflected20: number | null;
  coggingNm: number;
  activeRatio: number;
  onSelectRatio: (ratio: number) => void;
}) {
  const maxVal = Math.max(linkInertiaKgM2 * 1.5, (reflected20 ?? 0.3) * 1.05);
  const legMarker = linkInertiaKgM2 / maxVal;
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Reflected inertia at the knee · J_reflected = J_rotor × N²</h3>
          <p className="ch3-board-sub">White line marks the heavy lower leg ({fmtInertiaShort(linkInertiaKgM2)}). Doubling ratio quadruples rotor feel.</p>
        </div>
        <span className="ch3-badge is-amber">Scales as N²</span>
      </div>
      <div className="ch3-limit-bars">
        <Ch3LimitBar
          label="Heavy lower leg (physical link)"
          valueLabel={`${fmtInertiaShort(linkInertiaKgM2)} (1.0× leg)`}
          fraction={legMarker}
          markerFraction={legMarker}
          tone="cyan"
        />
        <Ch3LimitBar
          label="Rotor felt through 10:1 (100 × J_rotor)"
          valueLabel={reflected10 !== null ? `${fmtInertiaShort(reflected10)} (${(reflected10 / linkInertiaKgM2).toFixed(1)}× leg)` : PENDING}
          fraction={reflected10 !== null ? reflected10 / maxVal : 0}
          markerFraction={legMarker}
          tone="ok"
          selected={activeRatio === 10}
        />
        <Ch3LimitBar
          label="Rotor felt through 20:1 (400 × J_rotor)"
          valueLabel={reflected20 !== null ? `${fmtInertiaShort(reflected20)} (${(reflected20 / linkInertiaKgM2).toFixed(1)}× leg)` : PENDING}
          fraction={reflected20 !== null ? reflected20 / maxVal : 0}
          markerFraction={legMarker}
          tone="bad"
          selected={activeRatio === 20}
        />
      </div>
      <div className="ch3-compare-grid">
        {[10, 20].map((r) => {
          const refl = r === 10 ? reflected10 : reflected20;
          const isLow = r === 10;
          return (
            <button
              key={r}
              type="button"
              className={`ch3-compare-card${activeRatio === r ? ' is-active' : ''}${isLow ? ' is-ok' : ''}`}
              onClick={() => onSelectRatio(r)}
              style={{ textAlign: 'left', cursor: 'pointer' }}
            >
              <div className="ch3-compare-head">
                <h4 className="ch3-compare-name">{r}:1 gearbox</h4>
                <span className={`ch3-badge ${isLow ? 'is-ok' : 'is-bad'}`}>
                  {isLow ? 'Backdrivable' : '4× stiffer feel'}
                </span>
              </div>
              <dl className="ch3-metric-rows">
                <div><dt>Inertia multiplier</dt><dd className={isLow ? 'is-ok' : 'is-bad'}>× {r * r}</dd></div>
                <div><dt>Rotor felt at knee</dt><dd>{refl !== null ? fmtInertiaShort(refl) : PENDING}</dd></div>
                <div><dt>Cogging at knee</dt><dd>{(coggingNm * r).toFixed(1)} N·m</dd></div>
              </dl>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface GearboxBoardItem {
  ratio: number;
  tried: boolean;
  motorTorqueNm: number;
  motorSpeedRpm: number;
  availableNm: number;
  verdict: 'torque' | 'fits' | 'speed';
  reflectedText: string | null;
  active: boolean;
  onSelect: () => void;
}

/**
 * Lesson 19: Clickable Gearbox Results board (replaces plain HTML table on Gear/Choose steps).
 */
export function GearboxCompareBoard({
  items,
  jointTorqueNm,
  jointSpeedRpm,
  jointPowerW,
}: {
  items: readonly GearboxBoardItem[];
  jointTorqueNm: number;
  jointSpeedRpm: number;
  jointPowerW: number;
}) {
  const maxTorque = Math.max(12, ...items.map((item) => Math.max(item.motorTorqueNm, item.availableNm)));
  const VERDICT_BADGE: Record<GearboxBoardItem['verdict'], { text: string; cls: string }> = {
    fits: { text: 'FITS', cls: 'is-ok' },
    torque: { text: 'TOO LITTLE TORQUE', cls: 'is-bad' },
    speed: { text: 'TOO FAST', cls: 'is-bad' },
  };
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Knee demand ({jointTorqueNm} N·m @ {jointSpeedRpm} rpm = {fmtWatts(jointPowerW)})</h3>
          <p className="ch3-board-sub">Click any ratio to move the operating point along the {fmtWatts(jointPowerW)} constant-power hyperbola.</p>
        </div>
        <span className="ch3-badge is-cyan">48 V all-day</span>
      </div>
      <div className="ch4-cooling-list">
        {items.map((item) => {
          const badge = VERDICT_BADGE[item.verdict];
          return (
            <button
              key={item.ratio}
              type="button"
              className={`ch4-cooling-row${item.active ? ' is-active' : ''}`}
              onClick={item.onSelect}
              style={{ textAlign: 'left', width: '100%' }}
            >
              <div className="ch4-cooling-row-head">
                <div>
                  <strong>{item.ratio}:1 gearbox</strong>
                  <span style={{ marginLeft: 8, color: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                    {item.tried ? `${fmtTorque(item.motorTorqueNm)} @ ${fmtRpm(item.motorSpeedRpm)}` : 'Not tried yet'}
                  </span>
                </div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {item.reflectedText ? (
                    <span className="ch4-cooling-meta">Felt: {item.reflectedText}</span>
                  ) : null}
                  <span className={`ch3-badge ${item.tried ? badge.cls : ''}`}>
                    {item.tried ? badge.text : 'CLICK TO TRY'}
                  </span>
                </span>
              </div>
              {item.tried ? (
                <Ch3LimitBar
                  label={`Motor asks ${fmtTorque(item.motorTorqueNm)} vs. ${item.availableNm < 0.005 ? '0 N·m' : fmtTorque(item.availableNm)} available at ${fmtRpm(item.motorSpeedRpm)}`}
                  valueLabel={item.availableNm < 0.005 ? '0 N·m left' : fmtTorque(item.availableNm)}
                  fraction={Math.min(1, item.availableNm / maxTorque)}
                  markerFraction={Math.min(1, item.motorTorqueNm / maxTorque)}
                  tone={item.verdict === 'fits' ? 'ok' : 'bad'}
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// LESSON 20 (Losses, Efficiency & Reading the Map) VISUALS
// =============================================================================

/**
 * Compact Inspect rail visual for Lesson 20: live Work / Copper / Hysteresis / Eddy
 * split gauge + electrical frequency readout.
 */
export function LossSplitGaugeSvg({
  label,
  split,
  poles,
  crossoverRpm,
  showIronSplit,
}: {
  label: string;
  split: PowerSplit | null;
  poles: number;
  crossoverRpm: number;
  showIronSplit: boolean;
}) {
  const freqHz = split ? electricalFreqHz(split.speedRpm, poles) : 0;
  const ironParts = split ? splitIronLoss(split.ironW, split.speedRpm, crossoverRpm) : { hystW: 0, eddyW: 0, eddyShare: 0 };
  const total = split ? Math.max(split.inW, 0.001) : 1;
  const workFrac = split ? split.outW / total : 0;
  const cuFrac = split ? split.copperW / total : 0;
  const hystFrac = split ? (showIronSplit ? ironParts.hystW : split.ironW) / total : 0;
  const eddyFrac = split && showIronSplit ? ironParts.eddyW / total : 0;

  const badge = !split
    ? { text: 'Not solved', cls: '' }
    : split.speedRpm === 0
      ? { text: '0% · STALL HEATER', cls: 'is-bad' }
      : split.efficiencyPct >= 88
        ? { text: `${fmtPct(split.efficiencyPct)} · SWEET SPOT`, cls: 'is-ok' }
        : split.ironW > split.copperW
          ? { text: `${fmtPct(split.efficiencyPct)} · IRON HEAVY`, cls: 'is-cyan' }
          : { text: `${fmtPct(split.efficiencyPct)} · COPPER HEAVY`, cls: 'is-amber' };

  const barX = 14;
  const barW = 272;
  const wWork = barW * workFrac;
  const wCu = barW * cuFrac;
  const wHyst = barW * hystFrac;
  const wEddy = barW * eddyFrac;

  return (
    <section className="lesson-lab-card ch3-visual-card" aria-label="Power flow and loss split">
      <div className="ch3-card-head">
        <h3>{label}</h3>
        <span className={`ch3-badge ${badge.cls}`}>{badge.text}</span>
      </div>
      <svg
        className="ch3-inspect-svg"
        viewBox="0 0 300 94"
        role="img"
        aria-label="Power input split into shaft work, copper heat, hysteresis and eddy iron heat"
      >
        <text x={barX} y="15" fill="#94a3b8" fontSize="8.5" fontFamily="var(--font-mono)">
          INPUT: {split ? fmtHeat(split.inW) : PENDING} · f_e = {split ? `${Math.round(freqHz)} Hz` : PENDING}
        </text>
        <rect x={barX} y="23" width={barW} height="18" rx="4" fill="rgba(148,163,184,0.12)" />
        {split ? (
          <>
            {wWork > 0.5 ? <rect x={barX} y="23" width={wWork} height="18" rx="3" fill="#10b981" /> : null}
            {wCu > 0.5 ? <rect x={barX + wWork} y="23" width={wCu} height="18" fill="#f59e0b" /> : null}
            {wHyst > 0.5 ? <rect x={barX + wWork + wCu} y="23" width={wHyst} height="18" fill="#38bdf8" /> : null}
            {wEddy > 0.5 ? <rect x={barX + wWork + wCu + wHyst} y="23" width={wEddy} height="18" rx="2" fill="#818cf8" /> : null}
          </>
        ) : null}

        <g fontFamily="var(--font-mono)" fontSize="8.5">
          <rect x={barX} y="52" width="8" height="8" rx="2" fill="#10b981" />
          <text x={barX + 12} y="59" fill="#cbd5e1">Work {split ? fmtHeat(split.outW) : PENDING}</text>

          <rect x="154" y="52" width="8" height="8" rx="2" fill="#f59e0b" />
          <text x="166" y="59" fill="#fde68a">Cu {split ? fmtHeat(split.copperW) : PENDING}</text>

          <rect x={barX} y="70" width="8" height="8" rx="2" fill="#38bdf8" />
          <text x={barX + 12} y="77" fill="#a5f3fc">
            {showIronSplit ? `Hyst (∝f) ${split ? fmtHeat(ironParts.hystW) : PENDING}` : `Iron ${split ? fmtHeat(split.ironW) : PENDING}`}
          </text>

          {showIronSplit ? (
            <>
              <rect x="154" y="70" width="8" height="8" rx="2" fill="#818cf8" />
              <text x="166" y="77" fill="#c7d2fe">Eddy (∝f²) {split ? fmtHeat(ironParts.eddyW) : PENDING}</text>
            </>
          ) : null}
        </g>
      </svg>
    </section>
  );
}

export interface LossAnatomyRow {
  id: string;
  label: string;
  split: PowerSplit | null;
}

/**
 * Lesson 20: Visual power-flow & loss-anatomy board (mirrors coilEM LossesCard).
 */
export function LossAnatomyBoard({
  title,
  subtitle,
  rows,
  shownId,
  onSelectRow,
  poles,
  crossoverRpm,
  showIronSplit,
  showSubtotalNote,
}: {
  title: string;
  subtitle: string;
  rows: readonly LossAnatomyRow[];
  shownId: string | null;
  onSelectRow: (id: string) => void;
  poles: number;
  crossoverRpm: number;
  showIronSplit: boolean;
  showSubtotalNote: boolean;
}) {
  const maxIn = Math.max(1, ...rows.map((row) => row.split?.inW ?? 0));
  const activeRow = rows.find((row) => row.id === shownId) ?? rows[rows.length - 1] ?? null;
  const activeSplit = activeRow?.split ?? null;
  const activeIron = activeSplit ? splitIronLoss(activeSplit.ironW, activeSplit.speedRpm, crossoverRpm) : null;

  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">{title}</h3>
          <p className="ch3-board-sub">{subtitle}</p>
        </div>
        <span className="ch3-badge is-amber">P_in = Work + Cu + Fe</span>
      </div>

      <div className="ch6-flow-list" role="list" aria-label="Power flow by working point">
        {rows.map((row) => {
          const sp = row.split;
          const isShown = row.id === (activeRow?.id ?? null) && rows.length > 1;
          const ironParts = sp ? splitIronLoss(sp.ironW, sp.speedRpm, crossoverRpm) : null;
          const pctW = (watts: number) => `${(watts / maxIn) * 100}%`;
          return (
            <button
              key={row.id}
              type="button"
              className={`ch6-flow-row${isShown ? ' is-active' : ''}`}
              onClick={() => onSelectRow(row.id)}
            >
              <div className="ch6-flow-row-head">
                <strong>{row.label}</strong>
                <span className="ch6-flow-meta">
                  {sp
                    ? `${fmtHeat(sp.inW)} in · ${fmtHeat(sp.copperW + sp.ironW)} loss · ${fmtPct(sp.efficiencyPct)}`
                    : 'out of reach'}
                </span>
              </div>
              <div className="ch6-flow-track">
                {sp ? (
                  <>
                    {sp.outW > 0.05 ? <i className="is-work" style={{ width: pctW(sp.outW) }} /> : null}
                    {sp.copperW > 0.05 ? <i className="is-copper" style={{ width: pctW(sp.copperW) }} /> : null}
                    {showIronSplit && ironParts ? (
                      <>
                        {ironParts.hystW > 0.05 ? <i className="is-hyst" style={{ width: pctW(ironParts.hystW) }} /> : null}
                        {ironParts.eddyW > 0.05 ? <i className="is-eddy" style={{ width: pctW(ironParts.eddyW) }} /> : null}
                      </>
                    ) : (
                      sp.ironW > 0.05 ? <i className="is-hyst" style={{ width: pctW(sp.ironW) }} /> : null
                    )}
                  </>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>

      <div className="ch6-flow-legend">
        <span><i className="is-work" /> Shaft work (τ·ω)</span>
        <span><i className="is-copper" /> Copper loss (3·I²·R)</span>
        {showIronSplit ? (
          <>
            <span><i className="is-hyst" /> Iron hysteresis (∝ f)</span>
            <span><i className="is-eddy" /> Lamination eddy (∝ f²)</span>
          </>
        ) : (
          <span><i className="is-hyst" /> Stator iron loss</span>
        )}
      </div>

      {activeSplit ? (
        <div className="ch6-loss-cards">
          <div className="ch6-loss-card is-work">
            <span>Shaft work</span>
            <strong>{fmtHeat(activeSplit.outW)}</strong>
            <small>{fmtTorque(activeSplit.torqueNm)} × {fmtRpm(activeSplit.speedRpm)}</small>
          </div>
          <div className="ch6-loss-card is-copper">
            <span>Copper heat</span>
            <strong>{fmtHeat(activeSplit.copperW)}</strong>
            <small>Stack + end turns · ∝ I²</small>
          </div>
          <div className="ch6-loss-card is-iron">
            <span>Stator iron heat</span>
            <strong>{fmtHeat(activeSplit.ironW)}</strong>
            <small>
              {showIronSplit && activeIron
                ? `Hyst ${fmtHeat(activeIron.hystW)} + Eddy ${fmtHeat(activeIron.eddyW)} @ ${Math.round(electricalFreqHz(activeSplit.speedRpm, poles))} Hz`
                : `Electrical ${Math.round(electricalFreqHz(activeSplit.speedRpm, poles))} Hz`}
            </small>
          </div>
        </div>
      ) : null}

      {showSubtotalNote ? (
        <div className="ch6-subtotal-note">
          <strong>Reading coilEM’s “known loss subtotal”:</strong> coilEM sums DC copper (stack + end turns) and stator iron (hysteresis + lamination eddy). Magnet eddy, AC copper skin/proximity, windage/bearing drag, and inverter losses are flagged as <em>not modelled</em>, so real hardware efficiency sits a few points lower.
        </div>
      ) : null}
    </div>
  );
}

type LossZoneMode = 'iron' | 'hysteresis' | 'eddy' | 'copper';

/**
 * Lesson 20: Interactive spatial Loss Map Explorer — mirrors coilEM's LossesCard `LossMap`.
 * Lets the learner toggle Iron / Hysteresis / Lamination Eddy / Copper modes and see where
 * heat actually concentrates inside the 12s/14p cross-section (tooth tips vs. yoke vs. slots).
 */
export function MotorLossZonesBoard({
  split,
  poles,
  crossoverRpm,
  label,
  defaultMode = 'iron',
}: {
  split: PowerSplit | null;
  poles: number;
  crossoverRpm: number;
  label: string;
  defaultMode?: LossZoneMode;
}) {
  const [mode, setMode] = React.useState<LossZoneMode>(defaultMode);
  React.useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);
  const freqHz = split ? electricalFreqHz(split.speedRpm, poles) : 0;
  const ironParts = split ? splitIronLoss(split.ironW, split.speedRpm, crossoverRpm) : { hystW: 0, eddyW: 0, eddyShare: 0 };
  // Typical 40 mm stack 12s/14p tooth-coil active fraction (~62% in stack, ~38% in end turns).
  const copperStackW = split ? split.copperW * 0.62 : 0;
  const copperEndW = split ? split.copperW * 0.38 : 0;

  const modes: ReadonlyArray<{ id: LossZoneMode; short: string; title: string; summary: string; formula: string }> = [
    {
      id: 'iron',
      short: 'Iron',
      title: 'Stator iron · total W/kg',
      summary: 'Combines hysteresis (∝ f) and lamination eddy (∝ f²). Always hottest right at the tooth tips facing the spinning magnets, cooler in the back iron.',
      formula: split ? `${fmtHeat(split.ironW)} total @ ${Math.round(freqHz)} Hz` : 'Solve to read',
    },
    {
      id: 'hysteresis',
      short: 'Hyst.',
      title: 'Stator iron · hysteresis (∝ f)',
      summary: 'Energy spent flipping magnetic domains back and forth once per electrical cycle. Spreads broadly across the stator teeth and yoke; doubles when speed doubles.',
      formula: split ? `${fmtHeat(ironParts.hystW)} (${split.ironW > 0 ? Math.round((1 - ironParts.eddyShare) * 100) : 0}% of iron)` : '∝ f · B^α',
    },
    {
      id: 'eddy',
      short: 'Eddy',
      title: 'Stator iron · lamination eddy (∝ f²)',
      summary: 'Circulating currents induced inside each steel lamination by fast dB/dt swings. Spikes sharply at tooth tips and grows with frequency squared (4× at 2× speed) and lamination thickness squared.',
      formula: split ? `${fmtHeat(ironParts.eddyW)} (${split.ironW > 0 ? Math.round(ironParts.eddyShare * 100) : 0}% of iron)` : '∝ f² · t² · B²',
    },
    {
      id: 'copper',
      short: 'Copper',
      title: 'Copper · stack + end turns (3·I²·R)',
      summary: 'Uniform DC heat density across every coil side in the slots, PLUS end-turn heat overhanging both ends of the stator that makes zero torque.',
      formula: split ? `${fmtHeat(copperStackW)} stack + ${fmtHeat(copperEndW)} end turns` : '3 · I² · R(T)',
    },
  ];
  const activeMeta = modes.find((item) => item.id === mode) ?? modes[0];

  // Visual heat intensity for each cross-section zone in the active mode.
  const isCopper = mode === 'copper';
  const ironIntensity = split ? Math.min(1, Math.max(0.18, split.ironW / 24)) : 0.45;
  const copperIntensity = split ? Math.min(1, Math.max(0.2, split.copperW / 45)) : 0.55;
  const yokeFill = isCopper
    ? '#262b36'
    : mode === 'eddy'
      ? `rgba(129, 140, 248, ${(0.22 + 0.35 * ironIntensity).toFixed(2)})`
      : mode === 'hysteresis'
        ? `rgba(56, 189, 248, ${(0.3 + 0.45 * ironIntensity).toFixed(2)})`
        : `rgba(217, 119, 6, ${(0.28 + 0.42 * ironIntensity).toFixed(2)})`;
  const toothFill = isCopper
    ? '#262b36'
    : mode === 'eddy'
      ? `rgba(165, 180, 252, ${(0.35 + 0.45 * ironIntensity).toFixed(2)})`
      : mode === 'hysteresis'
        ? `rgba(103, 232, 249, ${(0.42 + 0.45 * ironIntensity).toFixed(2)})`
        : `rgba(245, 158, 11, ${(0.42 + 0.45 * ironIntensity).toFixed(2)})`;
  const tipFill = isCopper
    ? '#2d3340'
    : mode === 'eddy'
      ? '#f8fafc'
      : mode === 'hysteresis'
        ? '#bae6fd'
        : '#fef08a';
  const slotFill = isCopper
    ? `rgba(249, 115, 22, ${(0.45 + 0.5 * copperIntensity).toFixed(2)})`
    : '#1d222c';

  const cx = 148;
  const cy = 128;
  const outerR = 104;
  const yokeInnerR = 86;
  const toothInnerR = 57;
  const rotorOuterR = 52;
  const magnetInnerR = 45;
  const rotorInnerR = 30;
  const slots = 12;

  const arcSector = (rIn: number, rOut: number, a1Deg: number, a2Deg: number) => {
    const rad = (deg: number) => (deg * Math.PI) / 180;
    const p = (r: number, deg: number) => `${(cx + r * Math.cos(rad(deg))).toFixed(1)} ${(cy + r * Math.sin(rad(deg))).toFixed(1)}`;
    return `M ${p(rOut, a1Deg)} A ${rOut} ${rOut} 0 0 1 ${p(rOut, a2Deg)} L ${p(rIn, a2Deg)} A ${rIn} ${rIn} 0 0 0 ${p(rIn, a1Deg)} Z`;
  };

  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Where the loss lives · coilEM Loss Map guide</h3>
          <p className="ch3-board-sub">Point: {label} ({split ? `${fmtTorque(split.torqueNm)} @ ${fmtRpm(split.speedRpm)}` : 'not solved'}). Toggle modes just like coilEM’s Losses card.</p>
        </div>
        <div className="ch6-pill-toggle" role="group" aria-label="Loss map mode">
          {modes.map((item) => (
            <button key={item.id} type="button" aria-pressed={mode === item.id} onClick={() => setMode(item.id)}>
              {item.short}
            </button>
          ))}
        </div>
      </div>

      <div className="ch6-zones-layout">
        <svg
          className="ch3-svg-frame"
          viewBox="0 0 300 256"
          role="img"
          aria-label={`Spatial loss distribution for ${activeMeta.title}`}
        >
          <defs>
            <pattern id="ch6-rotor-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="#181c24" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#3a4252" strokeWidth="1.6" />
            </pattern>
          </defs>

          {/* Stator outer yoke ring */}
          <circle cx={cx} cy={cy} r={outerR} fill={yokeFill} stroke="rgba(148,163,184,0.35)" strokeWidth="1.2" />
          <circle cx={cx} cy={cy} r={yokeInnerR} fill="#0b0f17" />

          {/* 12 stator teeth + slots + hot tooth tips */}
          {Array.from({ length: slots }, (_, i) => {
            const centerDeg = i * (360 / slots);
            return (
              <g key={i}>
                {/* Slot copper coil sides */}
                <path
                  d={arcSector(toothInnerR + 3, yokeInnerR - 1, centerDeg + 8, centerDeg + 22)}
                  fill={slotFill}
                  stroke={isCopper ? '#fdba74' : 'rgba(148,163,184,0.2)'}
                  strokeWidth="0.9"
                />
                {/* Stator tooth stem */}
                <path
                  d={arcSector(toothInnerR + 5, yokeInnerR + 1, centerDeg - 7.5, centerDeg + 7.5)}
                  fill={toothFill}
                />
                {/* Stator tooth tip (highest dB/dt hotspot in Iron & Eddy modes) */}
                <path
                  d={arcSector(toothInnerR, toothInnerR + 6, centerDeg - 10, centerDeg + 10)}
                  fill={tipFill}
                  opacity={isCopper ? 0.8 : 0.95}
                />
              </g>
            );
          })}

          {/* 14 surface magnets ("loss not calculated" in coilEM's LossMap) */}
          {Array.from({ length: poles }, (_, i) => {
            const pitch = 360 / poles;
            const a1 = i * pitch + 2.2;
            const a2 = (i + 1) * pitch - 2.2;
            return (
              <path
                key={`mag-${i}`}
                d={arcSector(magnetInnerR, rotorOuterR, a1, a2)}
                fill="#334155"
                stroke="#64748b"
                strokeWidth="0.8"
              />
            );
          })}

          {/* Hatched rotor core ("not on this map") */}
          <circle cx={cx} cy={cy} r={magnetInnerR} fill="url(#ch6-rotor-hatch)" stroke="#475569" strokeWidth="1.2" />
          <circle cx={cx} cy={cy} r={rotorInnerR} fill="#0b0f17" stroke="rgba(148,163,184,0.3)" strokeWidth="1" />

          {/* Callout leader lines */}
          <g fontFamily="var(--font-mono)" fontSize="8.5">
            {isCopper ? (
              <>
                <line x1={cx + 68} y1={cy - 26} x2="274" y2="34" stroke="#fdba74" strokeWidth="1.2" />
                <text x="278" y="31" textAnchor="end" fill="#fdba74" fontWeight="700">COIL SIDES</text>
                <text x="278" y="42" textAnchor="end" fill="#cbd5e1">uniform W/kg</text>
              </>
            ) : (
              <>
                <line x1={cx + 57} y1={cy - 14} x2="282" y2="32" stroke="#fef08a" strokeWidth="1.2" />
                <text x="284" y="28" textAnchor="end" fill="#fef08a" fontWeight="700">TOOTH TIPS</text>
                <text x="284" y="39" textAnchor="end" fill="#cbd5e1">{mode === 'eddy' ? 'peak f² hotspot' : 'highest W/kg'}</text>
              </>
            )}
            <text x="148" y="247" textAnchor="middle" fill="#94a3b8" fontSize="8.5">
              ■ Magnets: unmodeled   ▒ Rotor core: hatched (not on stator density map)
            </text>
          </g>
        </svg>

        <div className="ch6-zones-detail">
          <div className="ch3-compare-card is-active">
            <div className="ch3-compare-head">
              <h4 className="ch3-compare-name">{activeMeta.title}</h4>
              <span className={`ch3-badge ${mode === 'copper' ? 'is-amber' : mode === 'eddy' ? 'is-cyan' : 'is-ok'}`}>
                {activeMeta.short}
              </span>
            </div>
            <p className="ch3-verdict-body">{activeMeta.summary}</p>
            <div className="ch3-formula-box is-cyan">
              <span className="ch3-formula-kicker">At this operating point</span>
              <code className="ch3-formula-eq">{activeMeta.formula}</code>
              <p className="ch3-formula-note">
                {mode === 'copper'
                  ? 'Copper loss stays flat with speed for a fixed torque, until field weakening past base speed demands extra current.'
                  : mode === 'eddy'
                    ? `Electrical frequency f_e = rpm × ${poles} ÷ 120 = ${Math.round(freqHz)} Hz. Above ~${Math.round(crossoverRpm).toLocaleString()} rpm, f² eddy overtakes hysteresis.`
                    : mode === 'hysteresis'
                      ? `Flips per second grow linearly with speed (${Math.round(freqHz)} Hz). Better silicon steel (lower Kh) shrinks this directly.`
                      : 'coilEM clips the Loss Map color scale at the 98th percentile so a few ultra-hot tooth-tip triangles do not wash out the yoke and teeth.'}
              </p>
            </div>
          </div>
          <div className="ch6-subtotal-note">
            <strong>In coilEM’s workspace:</strong> Open <em>Results → Losses</em> to zoom into individual tooth tips, toggle <em>Iron / Hyst. / Eddy / Copper</em>, and inspect exact W/kg per mesh triangle.
          </div>
        </div>
      </div>
    </div>
  );
}

export interface EfficiencyMapMarker {
  id?: string;
  torqueNm: number;
  speedRpm: number;
  label: string;
  active?: boolean;
}

export interface EfficiencyMapDataLike extends LossMap {
  efficiency_pct: ReadonlyArray<ReadonlyArray<number | null>>;
  continuous: SpeedGearCurve;
  peak?: SpeedGearCurve;
}

/**
 * Interactive coilEM-style 2D Efficiency Map (reused in Lesson 20 and Lesson 21 Capstone).
 * Mirrors PerformancePanel.tsx EfficiencyMapChart: sequential blue bands, white envelope line,
 * live cell hover probe showing η%, work, copper loss, iron loss, and toggleable 4-zone reading guide.
 */
export function InteractiveEfficiencyMap({
  title,
  subtitle,
  data,
  markers,
  best = null,
  showReadingGuideToggle = true,
  defaultGuideOpen = false,
  showControlNote = true,
}: {
  title: string;
  subtitle?: string;
  data: EfficiencyMapDataLike;
  markers: readonly EfficiencyMapMarker[];
  best?: EfficiencyMapMarker | null;
  showReadingGuideToggle?: boolean;
  defaultGuideOpen?: boolean;
  showControlNote?: boolean;
}) {
  const [hover, setHover] = React.useState<{ row: number; col: number } | null>(null);
  const [showGuide, setShowGuide] = React.useState(defaultGuideOpen);

  const W = 640;
  const H = 358;
  const left = 58;
  const right = W - 20;
  const top = 38;
  const bottom = H - 50;
  const plotW = right - left;
  const plotH = bottom - top;

  const speeds = data.speed_rpm;
  const torques = data.torque_Nm;
  const xMax = speeds[speeds.length - 1];
  const yMax = torques[torques.length - 1];
  const speedStep = speeds[1] - speeds[0];
  const torqueStep = torques[1] - torques[0];
  const x = (rpm: number) => left + (Math.min(Math.max(rpm, 0), xMax) / xMax) * plotW;
  const y = (torque: number) => bottom - (Math.min(Math.max(torque, 0), yMax) / yMax) * plotH;
  const cellW = (speedStep / xMax) * plotW;
  const cellH = (torqueStep / yMax) * plotH;

  const bands = React.useMemo(
    () => efficiencyBands({ efficiency_pct: data.efficiency_pct } as Parameters<typeof efficiencyBands>[0]),
    [data.efficiency_pct],
  );
  const legendStops: number[] = [];
  for (let v = bands.floor; v < bands.top; v += bands.step) legendStops.push(v);

  const xStep = xMax > 2400 ? 1000 : 500;
  const xTicks = Array.from({ length: Math.floor(xMax / xStep) }, (_, i) => (i + 1) * xStep);
  const yStep = yMax > 15 ? 5 : yMax > 6 ? 2 : yMax > 3 ? 1 : 0.5;
  const yTicks = Array.from({ length: Math.floor(yMax / yStep) }, (_, i) => Number(((i + 1) * yStep).toPrecision(4)));

  const continuousPath = data.continuous.speed_rpm
    .map((rpm, i) => ({ rpm, torque: data.continuous.torque_Nm[i] }))
    .filter((pt) => pt.rpm <= xMax)
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${x(pt.rpm).toFixed(1)} ${y(pt.torque).toFixed(1)}`)
    .join(' ');

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const svgX = ((event.clientX - rect.left) / rect.width) * W;
    const svgY = ((event.clientY - rect.top) / rect.height) * H;
    const rpm = ((svgX - left) / plotW) * xMax;
    const torque = (1 - (svgY - top) / plotH) * yMax;
    const col = Math.round((rpm - speeds[0]) / speedStep);
    const row = Math.round((torque - torques[0]) / torqueStep);
    if (
      row >= 0 && row < torques.length && col >= 0 && col < speeds.length
      && data.efficiency_pct[row]?.[col] !== null && data.efficiency_pct[row]?.[col] !== undefined
    ) {
      setHover({ row, col });
    } else {
      setHover(null);
    }
  };

  const hoveredCell = hover ? (() => {
    const eta = data.efficiency_pct[hover.row][hover.col];
    const cu = data.copper_loss_W[hover.row][hover.col] ?? 0;
    const fe = data.iron_loss_W[hover.row][hover.col] ?? 0;
    const rpm = speeds[hover.col];
    const torque = torques[hover.row];
    if (eta === null) return null;
    const outW = torque * rpm * RAD_PER_S_PER_RPM;
    const zone = rpm < data.continuous.base_speed_rpm * 0.28
      ? 'Low-speed copper zone'
      : rpm > data.continuous.base_speed_rpm * 1.15
        ? 'Field weakening + f² iron zone'
        : fe > cu
          ? 'Light-load iron drag'
          : eta >= bands.top - 4
            ? 'Peak efficiency island'
            : 'Balanced operating zone';
    return { eta, cu, fe, rpm, torque, outW, zone };
  })() : null;

  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">{title}</h3>
          {subtitle ? <p className="ch3-board-sub">{subtitle}</p> : null}
        </div>
        {showReadingGuideToggle ? (
          <div className="ch6-pill-toggle" role="group" aria-label="Efficiency map reading guide">
            <button type="button" aria-pressed={!showGuide} onClick={() => setShowGuide(false)}>Clean map</button>
            <button type="button" aria-pressed={showGuide} onClick={() => setShowGuide(true)}>Reading guide</button>
          </div>
        ) : null}
      </div>

      {/* Live hover probe bar (mirrors PerformancePanel.tsx) */}
      <div className="ch6-chart-readout" aria-live="polite">
        {hoveredCell ? (
          <div className="ch6-readout-live">
            <strong className="ch6-readout-rpm">{hoveredCell.eta.toFixed(1)}%</strong>
            <span className="ch6-readout-item">
              <strong>{Math.round(hoveredCell.rpm).toLocaleString()} rpm</strong> · <strong>{fmtTorque(hoveredCell.torque)}</strong>
            </span>
            <span className="ch6-readout-item">
              <i style={{ background: '#10b981' }} /> Work {fmtHeat(hoveredCell.outW)}
            </span>
            <span className="ch6-readout-item">
              <i style={{ background: '#f59e0b' }} /> Cu {fmtHeat(hoveredCell.cu)}
            </span>
            <span className="ch6-readout-item">
              <i style={{ background: '#38bdf8' }} /> Fe {fmtHeat(hoveredCell.fe)}
            </span>
            <span className="ch3-badge is-cyan">{hoveredCell.zone}</span>
          </div>
        ) : (
          <div className="ch6-readout-legend">
            <span className="ch6-band-legend">
              <small>≤{bands.floor}%</small>
              <span className="ch6-band-swatches">
                {legendStops.map((v) => <i key={v} style={{ background: efficiencyColor(v, bands) }} />)}
              </span>
              <small>{bands.top}%</small>
            </span>
            <span className="ch6-scrub-hint">Hover any cell to read efficiency, copper heat &amp; iron heat · blank = above envelope</span>
          </div>
        )}
      </div>

      <svg
        className="ch3-svg-frame ch6-interactive-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Motor efficiency map across speed and torque"
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHover(null)}
      >
        {torques.map((torque, row) => speeds.map((rpm, col) => {
          const pct = data.efficiency_pct[row][col];
          return pct === null ? null : (
            <rect
              key={`${row}:${col}`}
              x={x(rpm) - cellW / 2}
              y={y(torque) - cellH / 2}
              width={cellW + 0.7}
              height={cellH + 0.7}
              fill={efficiencyColor(pct, bands)}
            />
          );
        }))}

        <line x1={left} y1={top} x2={left} y2={bottom} stroke="rgba(226,232,240,0.45)" strokeWidth="1.2" />
        <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="rgba(226,232,240,0.45)" strokeWidth="1.2" />
        {xTicks.map((rpm) => (
          <text key={`mx-${rpm}`} x={x(rpm)} y={bottom + 18} textAnchor="middle" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">
            {rpm.toLocaleString()}
          </text>
        ))}
        {yTicks.map((torque) => (
          <text key={`my-${torque}`} x={left - 8} y={y(torque) + 4} textAnchor="end" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">
            {torque}
          </text>
        ))}
        <text x={(left + right) / 2} y={H - 10} textAnchor="middle" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">speed, rpm →</text>
        <text x={left - 8} y={top - 10} textAnchor="end" fill="#cbd5e1" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">N·m</text>

        {/* All-day continuous envelope boundary */}
        <path d={continuousPath} fill="none" stroke="rgba(11,15,23,0.75)" strokeWidth="4.2" />
        <path d={continuousPath} fill="none" stroke="#f8fafc" strokeWidth="2" />

        {/* Hovered cell crisp reticle */}
        {hover ? (
          <rect
            x={x(speeds[hover.col]) - cellW / 2}
            y={y(torques[hover.row]) - cellH / 2}
            width={cellW}
            height={cellH}
            fill="none"
            stroke="#f8fafc"
            strokeWidth="2"
            pointerEvents="none"
          />
        ) : null}

        {/* Best efficiency crosshair */}
        {best ? (
          <g pointerEvents="none">
            <path
              d={`M ${x(best.speedRpm) - 7} ${y(best.torqueNm)} h 14 M ${x(best.speedRpm)} ${y(best.torqueNm) - 7} v 14`}
              stroke="#0b0f17"
              strokeWidth="4"
            />
            <path
              d={`M ${x(best.speedRpm) - 7} ${y(best.torqueNm)} h 14 M ${x(best.speedRpm)} ${y(best.torqueNm) - 7} v 14`}
              stroke="#fde68a"
              strokeWidth="2"
            />
            <text
              x={x(best.speedRpm) + 11}
              y={y(best.torqueNm) - 9}
              fill="#fef08a"
              stroke="#0b0f17"
              strokeWidth="3"
              paintOrder="stroke"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="var(--font-mono)"
            >
              {best.label}
            </text>
          </g>
        ) : null}

        {/* Working point markers */}
        {markers.map((marker) => {
          const mx = x(Math.max(marker.speedRpm, speedStep / 3));
          const my = y(marker.torqueNm);
          const anchorEnd = marker.speedRpm > xMax * 0.72;
          return (
            <g key={marker.id ?? marker.label} pointerEvents="none">
              <circle
                cx={mx}
                cy={my}
                r={marker.active ? 7.5 : 5.8}
                fill="#f59e0b"
                stroke="#0b0f17"
                strokeWidth="2.2"
              />
              <text
                x={mx + (anchorEnd ? -10 : 10)}
                y={my + (my < top + 28 ? 16 : -9)}
                textAnchor={anchorEnd ? 'end' : 'start'}
                fill="#f8fafc"
                stroke="#0b0f17"
                strokeWidth="3.2"
                paintOrder="stroke"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="var(--font-mono)"
              >
                {marker.label}
              </text>
            </g>
          );
        })}

        {/* Optional 4-zone reading guide overlay */}
        {showGuide ? (
          <g pointerEvents="none" fontFamily="var(--font-mono)" fontSize="9.2" fontWeight="700">
            {/* Left edge: stall / low speed */}
            <rect x={left + 6} y={top + 72} width="122" height="30" rx="5" fill="rgba(11,15,23,0.86)" stroke="#f59e0b" strokeWidth="1" />
            <text x={left + 12} y={top + 85} fill="#fde68a">1 · LEFT EDGE (0%)</text>
            <text x={left + 12} y={top + 97} fill="#cbd5e1" fontWeight="500">Copper heat, low work</text>

            {/* Bottom edge: light load */}
            <rect x={left + 150} y={bottom - 38} width="144" height="30" rx="5" fill="rgba(11,15,23,0.86)" stroke="#38bdf8" strokeWidth="1" />
            <text x={left + 156} y={bottom - 25} fill="#a5f3fc">2 · BOTTOM EDGE</text>
            <text x={left + 156} y={bottom - 13} fill="#cbd5e1" fontWeight="500">No-load iron drag</text>

            {/* Top right: blank above envelope + field weakening */}
            <rect x={right - 166} y={top + 12} width="160" height="30" rx="5" fill="rgba(11,15,23,0.88)" stroke="#f87171" strokeWidth="1" />
            <text x={right - 160} y={top + 25} fill="#fca5a5">3 · BLANK ABOVE LINE</text>
            <text x={right - 160} y={top + 37} fill="#cbd5e1" fontWeight="500">Out of battery volts</text>

            <rect x={right - 178} y={bottom - 94} width="172" height="30" rx="5" fill="rgba(11,15,23,0.86)" stroke="#818cf8" strokeWidth="1" />
            <text x={right - 172} y={bottom - 81} fill="#c7d2fe">4 · RIGHT (FIELD WEAK.)</text>
            <text x={right - 172} y={bottom - 69} fill="#cbd5e1" fontWeight="500">Extra I_d + f² eddy drop η</text>
          </g>
        ) : null}
      </svg>

      {showControlNote ? (
        <div className="ch6-subtotal-note">
          <strong>MTPA vs. Least-loss in coilEM:</strong> This map uses <em>MTPA</em> (minimum current for each torque, standard for most drives). In coilEM’s Performance panel you can also switch to <em>Least loss</em>, which trades a little extra current angle γ at high speed to lower stator flux and cut f² iron loss.
        </div>
      ) : null}
    </div>
  );
}

// =============================================================================
// LESSON 21 (Capstone: A Motor for a Robot Arm) VISUALS
// =============================================================================

export interface CapstoneSpecLineView {
  id: 'hold' | 'lift' | 'burst' | 'feel';
  label: string;
  targetText: string;
  valueText: string;
  fraction: number;
  targetFraction: number;
  passes: boolean | null;
}

/**
 * Compact Inspect rail 4-line spec gauge for Lesson 21 Capstone.
 */
export function CapstoneSpecGaugeSvg({
  sourceLabel,
  lines,
  overallPasses,
}: {
  sourceLabel: string;
  lines: readonly CapstoneSpecLineView[];
  overallPasses: boolean | null;
}) {
  return (
    <section className="lesson-lab-card ch3-visual-card" aria-label="Arm shoulder spec compliance">
      <div className="ch3-card-head">
        <h3>Spec check · {sourceLabel}</h3>
        <span className={`ch3-badge ${overallPasses === true ? 'is-ok' : overallPasses === false ? 'is-bad' : 'is-cyan'}`}>
          {overallPasses === true ? 'PASSES ALL 4' : overallPasses === false ? 'CHECK GAPS' : 'IN PROGRESS'}
        </span>
      </div>
      <div className="ch4-sat-stack">
        {lines.map((line) => (
          <Ch3LimitBar
            key={line.id}
            label={`${line.label} (${line.targetText})`}
            valueLabel={line.valueText}
            fraction={line.fraction}
            markerFraction={line.targetFraction}
            tone={line.passes === null ? 'cyan' : line.passes ? 'ok' : 'bad'}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * Lesson 21: Visual Scorecard Board (Solve step).
 */
export function CapstoneScoreBoard({
  designLabel,
  ratio,
  lines,
  splits,
  activePoint,
  onSelectPoint,
}: {
  designLabel: string;
  ratio: number;
  lines: readonly CapstoneSpecLineView[];
  splits: ReadonlyArray<{ id: 'hold' | 'lift' | 'burst'; label: string; split: PowerSplit | null }>;
  activePoint: 'hold' | 'lift' | 'burst';
  onSelectPoint: (id: 'hold' | 'lift' | 'burst') => void;
}) {
  const allPass = lines.every((item) => item.passes === true);
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">{designLabel} · Solver Verdict</h3>
          <p className="ch3-board-sub">Read directly from the solved 24 V / 15 A torque–speed envelope through the {ratio}:1 gearbox.</p>
        </div>
        <span className={`ch3-badge ${allPass ? 'is-ok' : 'is-bad'}`}>
          {allPass ? '✓ SPEC PASSED' : '✗ ADJUST DESIGN'}
        </span>
      </div>
      <div className="ch3-limit-bars">
        {lines.map((line) => (
          <Ch3LimitBar
            key={line.id}
            label={`${line.label} · needs ${line.targetText}`}
            valueLabel={`${line.passes ? '✓' : '✗'} ${line.valueText}`}
            fraction={line.fraction}
            markerFraction={line.targetFraction}
            tone={line.passes ? 'ok' : 'bad'}
          />
        ))}
      </div>
      <div className="ch6-loss-cards">
        {splits.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`ch6-loss-card${activePoint === item.id ? ' is-selected' : ''}`}
            onClick={() => onSelectPoint(item.id)}
            style={{ textAlign: 'left', cursor: 'pointer' }}
          >
            <span>{item.label}</span>
            <strong>{item.split ? `${fmtHeat(item.split.copperW + item.split.ironW)} heat` : 'Unreachable'}</strong>
            <small>
              {item.split
                ? `Work ${fmtHeat(item.split.outW)} · η ${fmtPct(item.split.efficiencyPct)}`
                : 'Outside envelope'}
            </small>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface CapstoneCandidateRow {
  stackMm: number;
  ratio: number;
  windingsText: string;
  holdHeatW: number | null;
  feelShare: number;
  materialScale: number;
  isCurrent: boolean;
}

/**
 * Lesson 21: Visual Candidate Trade-Off Board (Compare tab).
 */
export function CapstoneCompareBoard({
  candidates,
  feelLimitShare,
}: {
  candidates: readonly CapstoneCandidateRow[];
  feelLimitShare: number;
}) {
  const maxHeat = Math.max(10, ...candidates.map((item) => item.holdHeatW ?? 0));
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Every passing motor + gearbox trade-off</h3>
          <p className="ch3-board-sub">No single row wins everything: longer stacks hold cooler with more mass; higher ratios hold cooler but feel heavier.</p>
        </div>
        <span className="ch3-badge is-cyan">{candidates.length} passing pairs</span>
      </div>
      <div className="ch4-cooling-list">
        {candidates.map((item) => (
          <div key={`${item.stackMm}:${item.ratio}`} className={`ch4-cooling-row is-disabled${item.isCurrent ? ' is-active' : ''}`} style={{ opacity: 1 }}>
            <div className="ch4-cooling-row-head">
              <div>
                <strong>{item.stackMm} mm motor · {item.ratio}:1</strong>
                <span style={{ marginLeft: 8, color: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                  {item.windingsText}
                </span>
              </div>
              <span className="ch4-cooling-meta">
                ×{item.materialScale} material{item.isCurrent ? ' · YOUR DESIGN' : ''}
              </span>
            </div>
            <div className="ch4-cooling-bars">
              <Ch3LimitBar
                label="Holding heat (copper)"
                valueLabel={item.holdHeatW !== null ? fmtHeat(item.holdHeatW) : PENDING}
                fraction={item.holdHeatW !== null ? Math.min(1, item.holdHeatW / maxHeat) : 0}
                tone={item.holdHeatW !== null && item.holdHeatW <= maxHeat * 0.45 ? 'ok' : 'amber'}
              />
              <Ch3LimitBar
                label={`Rotor feel (limit ${fmtShare(feelLimitShare)})`}
                valueLabel={`${fmtShare(item.feelShare)} of arm`}
                fraction={Math.min(1, item.feelShare / Math.max(feelLimitShare * 1.15, 0.25))}
                markerFraction={feelLimitShare / Math.max(feelLimitShare * 1.15, 0.25)}
                tone={item.feelShare <= feelLimitShare * 0.6 ? 'ok' : 'cyan'}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Lesson 19: Pure bare-motor comparison of 48 V Continuous, 48 V Peak (3×),
 * and 24 V Continuous envelopes (no gearbox).
 */
export function EnvelopeCompareBoard({
  rows,
}: {
  rows: ReadonlyArray<{
    id: string;
    label: string;
    tag: string;
    tone: 'amber' | 'cyan' | 'emerald';
    stallNm: number;
    baseRpm: number;
    maxRpm: number;
    peakPowerW: number;
    currentA: number;
  }>;
}) {
  const maxStall = Math.max(10, ...rows.map((r) => r.stallNm));
  const maxRpm = Math.max(1000, ...rows.map((r) => r.maxRpm));
  const maxPower = Math.max(500, ...rows.map((r) => r.peakPowerW));
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Bare-motor envelopes side by side</h3>
          <p className="ch3-board-sub">Current sets stall torque; DC bus voltage scales base speed, top speed, and peak mechanical power.</p>
        </div>
        <span className="ch3-badge is-cyan">12s/14p inrunner</span>
      </div>
      <div className="ch4-cooling-list">
        {rows.map((row) => (
          <div key={row.id} className="ch4-cooling-row is-disabled" style={{ opacity: 1 }}>
            <div className="ch4-cooling-row-head">
              <div>
                <strong>{row.label}</strong>
                <span style={{ marginLeft: 8, color: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                  {row.currentA.toFixed(1)} A rms · {row.tag}
                </span>
              </div>
              <span className="ch4-cooling-meta">
                Base {Math.round(row.baseRpm).toLocaleString()} rpm · Max {Math.round(row.maxRpm).toLocaleString()} rpm
              </span>
            </div>
            <div className="ch4-cooling-bars">
              <Ch3LimitBar
                label="Stall torque"
                valueLabel={fmtTorque(row.stallNm)}
                fraction={Math.min(1, row.stallNm / maxStall)}
                tone={row.tone === 'cyan' ? 'cyan' : 'amber'}
              />
              <Ch3LimitBar
                label="Base speed / top speed"
                valueLabel={`${Math.round(row.baseRpm).toLocaleString()} / ${Math.round(row.maxRpm).toLocaleString()} rpm`}
                fraction={Math.min(1, row.baseRpm / maxRpm)}
                markerFraction={Math.min(1, row.maxRpm / maxRpm)}
                tone="cyan"
              />
              <Ch3LimitBar
                label="Peak mechanical power"
                valueLabel={fmtHeat(row.peakPowerW)}
                fraction={Math.min(1, row.peakPowerW / maxPower)}
                tone="ok"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Lesson 21 (Actuators): Dedicated static holding heat board (0 rpm, 1/N² scaling).
 * Clearly shows why doubling gear ratio cuts holding copper heat to a quarter.
 */
export function HoldingHeatBoard({
  jointTorqueNm,
  km,
  rows,
  activeRatio,
  onSelectRatio,
}: {
  jointTorqueNm: number;
  km: number;
  rows: ReadonlyArray<{
    ratio: number;
    motorTorqueNm: number;
    holdingHeatW: number;
    fits: boolean;
  }>;
  activeRatio: number;
  onSelectRatio?: (ratio: number) => void;
}) {
  const maxHeat = Math.max(10, ...rows.map((r) => r.holdingHeatW));
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Holding {jointTorqueNm} N·m still (0 rpm) · heat scales as 1 ÷ N²</h3>
          <p className="ch3-board-sub">
            Zero motion means 0 W shaft work, so 100% of electrical power becomes copper heat P_Cu = (τ_motor ÷ Km)² (Km = {km.toFixed(2)} N·m/√W).
          </p>
        </div>
        <span className="ch3-badge is-amber">0 rpm · 1/N² law</span>
      </div>
      <div className="ch6-hold-list">
        {rows.map((row, idx) => {
          const prev = idx > 0 ? rows[idx - 1] : null;
          const drop = prev ? Math.round(prev.holdingHeatW / Math.max(0.01, row.holdingHeatW)) : null;
          const tone = row.holdingHeatW <= 12 ? 'ok' : row.holdingHeatW <= 40 ? 'amber' : 'bad';
          return (
            <button
              key={row.ratio}
              type="button"
              className={`ch6-hold-row${row.ratio === activeRatio ? ' is-active' : ''}`}
              onClick={() => onSelectRatio?.(row.ratio)}
            >
              <div className="ch6-hold-row-top">
                <div className="ch6-hold-row-id">
                  <strong>{row.ratio}:1</strong>
                  <span>Motor holds {fmtTorque(row.motorTorqueNm)}</span>
                  {drop && drop >= 2 ? <em className="ch6-hold-drop">÷{drop} heat</em> : null}
                </div>
                <strong className={`ch6-hold-watts is-${tone}`}>{fmtHeat(row.holdingHeatW)}</strong>
              </div>
              <div className="ch3-limit-track">
                <div
                  className={`ch3-limit-fill is-${tone}`}
                  style={{ width: `${Math.max(3, Math.min(100, (row.holdingHeatW / maxHeat) * 100))}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Lesson 21 (Actuators): Compact 4-row trade-off matrix fitting all planetary ratios
 * on screen simultaneously without scrolling.
 */
export function ActuatorTradeoffBoard({
  rows,
  chosenRatio,
  showFeel,
  showHeat,
  onSelectRatio,
}: {
  rows: ReadonlyArray<{
    ratio: number;
    motorTorqueNm: number;
    motorSpeedRpm: number;
    fits: boolean;
    verdictText: string;
    reflectedKgM2: number;
    feelMultiple: number;
    movingEtaPct: number | null;
    movingHeatW: number | null;
    holdingHeatW: number;
  }>;
  chosenRatio: number;
  showFeel: boolean;
  showHeat: boolean;
  onSelectRatio?: (ratio: number) => void;
}) {
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">All four ratios side by side</h3>
          <p className="ch3-board-sub">
            Click any row to highlight it. Only 10:1 and 20:1 clear the 48 V envelope, trading agile feel (N²) against cool holding (1/N²).
          </p>
        </div>
        <span className="ch3-badge is-amber">60 N·m @ 90 rpm · 565 W</span>
      </div>
      <div
        className="ch6-tradeoff-table"
        data-cols={3 + (showFeel ? 1 : 0) + (showHeat ? 2 : 0)}
        role="table"
        aria-label="Planetary ratio comparison"
      >
        <div className="ch6-tradeoff-head" role="row">
          <span role="columnheader">Ratio</span>
          <span role="columnheader">Motor point</span>
          <span role="columnheader">48 V Fit</span>
          {showFeel ? <span role="columnheader">Feel (N²)</span> : null}
          {showHeat ? <span role="columnheader">Hold (0 rpm)</span> : null}
          {showHeat ? <span role="columnheader">Moving <span style={{ textTransform: 'none' }}>η</span></span> : null}
        </div>
        {rows.map((row) => {
          const feelTone = row.feelMultiple <= 2 ? 'ok' : row.feelMultiple <= 6 ? 'amber' : 'bad';
          const holdTone = row.holdingHeatW <= 12 ? 'ok' : row.holdingHeatW <= 40 ? 'amber' : 'bad';
          const etaTone = (row.movingEtaPct ?? 0) >= 91 ? 'ok' : 'cyan';
          return (
            <button
              key={row.ratio}
              type="button"
              role="row"
              className={`ch6-tradeoff-row${row.ratio === chosenRatio ? ' is-active' : ''}${row.fits ? '' : ' is-fail'}`}
              onClick={() => onSelectRatio?.(row.ratio)}
            >
              <strong className="ch6-tr-ratio" role="cell">{row.ratio}:1</strong>
              <span className="ch6-tr-motor" role="cell">
                {fmtTorque(row.motorTorqueNm)} · {Math.round(row.motorSpeedRpm).toLocaleString()} rpm
              </span>
              <span role="cell">
                <span className={`ch3-badge ${row.fits ? 'is-emerald' : 'is-rose'}`}>
                  {row.fits ? 'Fits' : row.verdictText.startsWith('Overheats') ? 'Overheats' : 'Out of V'}
                </span>
              </span>
              {showFeel ? (
                <span className={`ch6-tr-num is-${feelTone}`} role="cell">
                  {row.feelMultiple < 1 ? row.feelMultiple.toFixed(2) : row.feelMultiple.toFixed(1)}× leg
                </span>
              ) : null}
              {showHeat ? (
                <span className={`ch6-tr-num is-${holdTone}`} role="cell">
                  {fmtHeat(row.holdingHeatW)}
                </span>
              ) : null}
              {showHeat ? (
                <span className={`ch6-tr-num is-${etaTone}`} role="cell">
                  {row.movingEtaPct !== null ? `${row.movingEtaPct.toFixed(1)}%` : '—'}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
