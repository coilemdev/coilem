import React from 'react';
import type { TorqueWaveformData } from './lessonSolveTypes';
import { PENDING, fmtAmps, fmtKt, fmtKv, fmtRpm, fmtTorque, fmtVolts, fmtWatts } from './motorConstantsParts';

const fmtOhmsCompact = (ohms: number) => (ohms < 0.5 ? `${(ohms * 1000).toFixed(1)} mΩ` : `${ohms.toFixed(3)} Ω`);
const fmtHeatCompact = (watts: number) => `${watts.toFixed(watts < 10 ? 2 : 1)} W`;

export type Ch3Tone = 'amber' | 'cyan' | 'emerald' | 'rose' | 'neutral';

export interface Ch3KpiItem {
  label: string;
  value: string;
  sub?: string;
  tone?: Ch3Tone;
  pending?: boolean;
}

export function Ch3KpiGrid({ items, columns = 2 }: { items: Ch3KpiItem[]; columns?: 2 | 3 }) {
  return (
    <div className={`ch3-kpi-grid${columns === 3 ? ' is-three' : ''}`}>
      {items.map((item) => {
        const toneClass = item.tone && item.tone !== 'neutral' ? ` tone-${item.tone}` : '';
        return (
          <div key={item.label} className={`ch3-kpi${toneClass}${item.pending ? ' is-pending' : ''}`}>
            <span className="ch3-kpi-label">{item.label}</span>
            <strong className="ch3-kpi-value">{item.value}</strong>
            {item.sub ? <span className="ch3-kpi-sub">{item.sub}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

export function Ch3Verdict({
  tone,
  title,
  tag,
  children,
}: {
  tone: 'good' | 'bad' | 'info' | 'warn';
  title: string;
  tag?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`ch3-verdict is-${tone}`}>
      <div className="ch3-verdict-head">
        <p className="ch3-verdict-title">{title}</p>
        {tag ? <span className="ch3-verdict-tag">{tag}</span> : null}
      </div>
      {children}
    </div>
  );
}

export function Ch3FormulaCard({
  kicker,
  equation,
  note,
  tone = 'amber',
}: {
  kicker: string;
  equation: string;
  note?: string;
  tone?: 'amber' | 'cyan' | 'emerald';
}) {
  const toneClass = tone === 'cyan' ? ' is-cyan' : tone === 'emerald' ? ' is-emerald' : '';
  return (
    <div className={`ch3-formula-box${toneClass}`}>
      <span className="ch3-formula-kicker">{kicker}</span>
      <code className="ch3-formula-eq">{equation}</code>
      {note ? <p className="ch3-formula-note">{note}</p> : null}
    </div>
  );
}

export interface Ch3RoadmapStep {
  id: string;
  label: string;
  done: boolean;
  active: boolean;
  unlocked: boolean;
  onSelect: () => void;
}

export function Ch3Roadmap({ steps }: { steps: Ch3RoadmapStep[] }) {
  return (
    <div className="ch3-roadmap" role="navigation" aria-label="Lesson steps">
      {steps.map((step, index) => (
        <button
          key={step.id}
          type="button"
          className={`ch3-roadmap-pill${step.active ? ' is-active' : step.done ? ' is-done' : ''}`}
          disabled={!step.unlocked}
          onClick={step.onSelect}
          title={step.label}
        >
          <span className="ch3-roadmap-num">{step.done ? '✓' : index + 1}</span>
          <span className="ch3-roadmap-label">{step.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Ch3Disclosure({
  title,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="ch3-disclosure" open={defaultOpen}>
      <summary>
        <span>{title}</span>
        {badge ? <span className="ch3-disclosure-badge">{badge}</span> : null}
      </summary>
      <div className="ch3-disclosure-body">{children}</div>
    </details>
  );
}

export interface Ch3RecapItem {
  badge: string;
  title: string;
  tone: 'cyan' | 'amber' | 'emerald';
  highlight?: boolean;
  body: React.ReactNode;
}

export function Ch3RecapBridge({
  kicker,
  items,
}: {
  kicker: string;
  items: readonly Ch3RecapItem[];
}) {
  const lead = items.find((item) => item.highlight) ?? items[items.length - 1];
  const priorCount = Math.max(0, items.length - (lead ? 1 : 0));
  return (
    <details className="ch3-recap" aria-label={kicker}>
      <summary className="ch3-recap-summary">
        <span className="ch3-recap-summary-main">
          <span className={`ch3-recap-pill tone-${lead?.tone ?? 'cyan'}`}>Recap</span>
          <span className="ch3-recap-summary-title">{lead ? lead.title : kicker}</span>
        </span>
        <span className="ch3-recap-summary-toggle">
          {priorCount > 0 ? `${priorCount} prior` : 'Show'}
        </span>
      </summary>
      <div className="ch3-recap-body">
        <div className="ch3-recap-head">
          <span className="ch3-recap-kicker">{kicker}</span>
        </div>
        <ul className="ch3-recap-steps">
          {items.map((item) => (
            <li key={`${item.badge}-${item.title}`} className={`ch3-recap-item${item.highlight ? ' is-new' : ''}`}>
              <div className="ch3-recap-row-head">
                <span className={`ch3-recap-pill tone-${item.tone}`}>{item.badge}</span>
                <span className="ch3-recap-title">{item.title}</span>
              </div>
              <p className="ch3-recap-text">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

export function Ch3LimitBar({
  label,
  valueLabel,
  fraction,
  markerFraction,
  tone,
  valueTone,
  note,
  selected = false,
}: {
  label: string;
  valueLabel: string;
  fraction: number;
  markerFraction?: number;
  tone: 'ok' | 'bad' | 'amber' | 'cyan';
  valueTone?: 'ok' | 'bad' | 'warn';
  note?: string;
  selected?: boolean;
}) {
  const widthPct = Math.max(0, Math.min(100, fraction * 100));
  const markerPct = markerFraction !== undefined ? Math.max(0, Math.min(100, markerFraction * 100)) : null;
  return (
    <div className={`ch3-limit-row${selected ? ' is-selected' : ''}`}>
      <div className="ch3-limit-head">
        <span>{label}</span>
        <strong className={valueTone ? `is-${valueTone}` : undefined}>{valueLabel}</strong>
      </div>
      <div className="ch3-limit-track">
        <span className={`ch3-limit-fill is-${tone}`} style={{ width: `${widthPct.toFixed(1)}%` }} />
        {markerPct !== null ? (
          <span className="ch3-limit-marker" style={{ left: `${markerPct.toFixed(1)}%` }} aria-hidden="true" />
        ) : null}
      </div>
      {note ? <span className="ch3-limit-note">{note}</span> : null}
    </div>
  );
}

/**
 * Live 96-angle Magneto2D FEA torque ripple waveform card for the right Inspect rail.
 */
export function TorqueWaveformCard({
  waveform,
  avgTorqueNm,
  currentA,
  frameIndex,
  emptyText = 'Apply load current to plot the solved FEA shaft torque across one electrical cycle.',
}: {
  waveform: TorqueWaveformData | null | undefined;
  avgTorqueNm: number | null;
  currentA: number;
  frameIndex: number;
  emptyText?: string;
}) {
  const angles = waveform?.electrical_angle_deg ?? [];
  const torques = waveform?.torque_Nm ?? [];
  const count = Math.min(angles.length, torques.length);
  const hasWave = count >= 2;
  const cursor = hasWave ? ((frameIndex % count) + count) % count : 0;

  if (!hasWave) {
    return (
      <section className="lesson-lab-card mc-wave-card" aria-label="Solved torque ripple">
        <div className="bemf-card-head">
          <h3>Solved shaft torque</h3>
          <span className="bemf-card-pill">0 A · no load</span>
        </div>
        <p className="mc-wave-card-empty">{emptyText}</p>
      </section>
    );
  }

  const maxAbs = Math.max(0.05, ...torques.map((v) => Math.abs(v)));
  const yMin = Math.min(0, ...torques) * 1.1;
  const yMax = Math.max(maxAbs * 1.18, yMin + 0.1);
  const mean = avgTorqueNm ?? torques.reduce((acc, v) => acc + v, 0) / count;
  const peak = Math.max(...torques);
  const trough = Math.min(...torques);
  const ripplePct = Math.abs(mean) > 1e-4 ? ((peak - trough) / Math.abs(mean)) * 100 : 0;

  const width = 300;
  const height = 104;
  const pad = { left: 36, right: 10, top: 10, bottom: 20 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const xFor = (angleDeg: number) => pad.left + (Math.max(0, Math.min(360, angleDeg)) / 360) * plotW;
  const yFor = (val: number) => pad.top + (1 - (val - yMin) / (yMax - yMin)) * plotH;

  const points = angles
    .slice(0, count)
    .map((deg, idx) => `${xFor(deg).toFixed(1)},${yFor(torques[idx]).toFixed(1)}`)
    .join(' ');
  const avgY = yFor(mean);
  const curX = xFor(angles[cursor]);
  const curY = yFor(torques[cursor]);

  return (
    <section className="lesson-lab-card mc-wave-card" aria-label="Solved torque ripple">
      <div className="bemf-card-head">
        <h3>Solved shaft torque</h3>
        <span className="bemf-card-pill">
          {angles[cursor].toFixed(0)}° · {fmtAmps(currentA)}
        </span>
      </div>
      <svg className="mc-waveform" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Solved torque versus electrical angle">
        <line x1={pad.left} y1={yFor(0)} x2={width - pad.right} y2={yFor(0)} stroke="rgba(148,163,184,0.22)" />
        <line
          x1={pad.left}
          y1={avgY}
          x2={width - pad.right}
          y2={avgY}
          stroke="#fbbf24"
          strokeWidth={1.3}
          strokeDasharray="4 3"
        />
        <line
          x1={curX}
          y1={pad.top}
          x2={curX}
          y2={height - pad.bottom}
          stroke="rgba(248,250,252,0.45)"
          strokeDasharray="3 3"
        />
        <polyline fill="none" stroke="#22d3ee" strokeWidth={2} points={points} />
        <circle cx={curX} cy={curY} r={3.5} fill="#22d3ee" stroke="#0b0b0f" strokeWidth={1.4} />
        <text x={pad.left - 4} y={pad.top + 8} textAnchor="end" fill="#94a3b8" fontSize="9" fontFamily="var(--font-mono)">
          {yMax.toFixed(1)}
        </text>
        <text x={pad.left - 4} y={avgY + 3} textAnchor="end" fill="#fbbf24" fontSize="9" fontFamily="var(--font-mono)">
          avg
        </text>
        <text x={pad.left - 4} y={height - pad.bottom} textAnchor="end" fill="#94a3b8" fontSize="9" fontFamily="var(--font-mono)">
          {yMin.toFixed(1)}
        </text>
        {[0, 90, 180, 270, 360].map((deg) => (
          <text
            key={deg}
            x={xFor(deg)}
            y={height - 5}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="9"
            fontFamily="var(--font-mono)"
          >
            {deg}°
          </text>
        ))}
      </svg>
      <div className="ch3-wave-stats">
        <div className="ch3-wave-stat">
          <span>Avg τ</span>
          <strong>{fmtTorque(mean)}</strong>
        </div>
        <div className="ch3-wave-stat">
          <span>Now</span>
          <strong>{fmtTorque(torques[cursor])}</strong>
        </div>
        <div className="ch3-wave-stat">
          <span>Ripple</span>
          <strong>{ripplePct.toFixed(0)}%</strong>
        </div>
      </div>
    </section>
  );
}

/**
 * Lesson 10 Step 3: Electrical Power In == Mechanical Shaft Power Out flow visual.
 */
export function PowerBalanceDiagram({
  speedRpm,
  currentA,
  voltsRms,
  torqueNm,
  powerInW,
  powerOutW,
  kt,
  kv,
  product,
}: {
  speedRpm: number;
  currentA: number;
  voltsRms: number;
  torqueNm: number;
  powerInW: number;
  powerOutW: number;
  kt: number;
  kv: number;
  product: number;
}) {
  const maxW = Math.max(powerInW, powerOutW, 1);
  const diffPct = Math.abs(powerInW - powerOutW) / maxW * 100;
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Power in equals power out: why Kt and Kv are locked</h3>
          <p className="ch3-board-sub">
            Same magnetic field turns spin into volts (Ke) and amps into twist (Kt).
          </p>
        </div>
        <span className="ch3-badge is-ok">Match within {diffPct.toFixed(1)}%</span>
      </div>

      <svg
        className="ch3-svg-frame"
        viewBox="0 0 640 168"
        role="img"
        aria-label="Electrical power in equals mechanical power out through the magnetic field"
      >
        {/* Left: Electrical Power Box */}
        <rect x="16" y="22" width="194" height="122" rx="12" fill="rgba(34,211,238,0.08)" stroke="rgba(34,211,238,0.45)" strokeWidth="1.5" />
        <text x="30" y="45" fill="#67e8f9" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">ELECTRICAL IN</text>
        <text x="30" y="76" fill="#f8fafc" fontSize="24" fontWeight="700" fontFamily="var(--font-mono)">{fmtWatts(powerInW)}</text>
        <text x="30" y="99" fill="#cbd5e1" fontSize="11.5" fontFamily="var(--font-mono)">√3 × {fmtVolts(voltsRms)} × {fmtAmps(currentA)}</text>
        <text x="30" y="122" fill="#94a3b8" fontSize="10.5" fontFamily="var(--font-ui)">3-phase volts × current</text>

        {/* Flow Arrow Left -> Center */}
        <line x1="214" y1="83" x2="246" y2="83" stroke="#67e8f9" strokeWidth="2.5" strokeDasharray="5 3" />
        <polygon points="246,77 258,83 246,89" fill="#67e8f9" />

        {/* Center: Coupling Hub */}
        <rect x="260" y="16" width="120" height="134" rx="12" fill="rgba(16,185,129,0.1)" stroke="rgba(52,211,153,0.5)" strokeWidth="1.5" />
        <text x="320" y="40" textAnchor="middle" fill="#6ee7b7" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">CONSERVATION</text>
        <text x="320" y="70" textAnchor="middle" fill="#f8fafc" fontSize="14" fontWeight="700" fontFamily="var(--font-mono)">Kt × Kv</text>
        <text x="320" y="96" textAnchor="middle" fill="#6ee7b7" fontSize="22" fontWeight="700" fontFamily="var(--font-mono)">{product.toFixed(1)}</text>
        <text x="320" y="118" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="var(--font-mono)">
          {kt.toFixed(3)} × {kv.toFixed(1)}
        </text>
        <text x="320" y="136" textAnchor="middle" fill="#cbd5e1" fontSize="9.5" fontFamily="var(--font-ui)">fixed for every motor</text>

        {/* Flow Arrow Center -> Right */}
        <line x1="384" y1="83" x2="416" y2="83" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5 3" />
        <polygon points="416,77 428,83 416,89" fill="#f59e0b" />

        {/* Right: Mechanical Power Box */}
        <rect x="430" y="22" width="194" height="122" rx="12" fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.48)" strokeWidth="1.5" />
        <text x="444" y="45" fill="#fbbf24" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">MECHANICAL OUT</text>
        <text x="444" y="76" fill="#f8fafc" fontSize="24" fontWeight="700" fontFamily="var(--font-mono)">{fmtWatts(powerOutW)}</text>
        <text x="444" y="99" fill="#cbd5e1" fontSize="11.5" fontFamily="var(--font-mono)">{fmtTorque(torqueNm)} × {fmtRpm(speedRpm)}</text>
        <text x="444" y="122" fill="#94a3b8" fontSize="10.5" fontFamily="var(--font-ui)">shaft torque × rad/s</text>
      </svg>

      <div className="ch3-limit-bars">
        <Ch3LimitBar
          label="Electrical power in (√3 · V_LL · I_rms)"
          valueLabel={fmtWatts(powerInW)}
          fraction={powerInW / maxW}
          tone="cyan"
        />
        <Ch3LimitBar
          label="Mechanical shaft power out (τ · ω)"
          valueLabel={fmtWatts(powerOutW)}
          fraction={powerOutW / maxW}
          tone="amber"
        />
      </div>
    </div>
  );
}

/**
 * Lesson 10 Step 4: Side-by-side Inrunner vs Outrunner invariant board.
 */
export function TwoMotorsBoard({
  activeMotor,
  inrunner,
  outrunner,
  onSelectMotor,
}: {
  activeMotor: 'inrunner' | 'outrunner';
  inrunner: { kv: number; kt: number; ke: number; product: number } | null;
  outrunner: { kv: number; kt: number; ke: number; product: number } | null;
  onSelectMotor: (id: 'inrunner' | 'outrunner') => void;
}) {
  const kvRatio = inrunner && outrunner && inrunner.kv > 0 ? outrunner.kv / inrunner.kv : null;
  const ktRatio = inrunner && outrunner && outrunner.kt > 0 ? inrunner.kt / outrunner.kt : null;
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Two totally different motors, one exact law</h3>
          <p className="ch3-board-sub">
            Click either motor to inspect its solved 2D/3D field. Notice how Kv and Kt trade inversely while Kt × Kv stays ~11.7.
          </p>
        </div>
        {kvRatio ? <span className="ch3-badge is-cyan">{kvRatio.toFixed(1)}× Kv swap</span> : null}
      </div>

      <div className="ch3-compare-grid">
        <div
          className={`ch3-compare-card${activeMotor === 'inrunner' ? ' is-active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => onSelectMotor('inrunner')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectMotor('inrunner'); } }}
        >
          <div className="ch3-compare-head">
            <h4 className="ch3-compare-name">2p/6s Inrunner</h4>
            <span className="ch3-badge is-amber">120 mm · high torque</span>
          </div>
          <dl className="ch3-metric-rows">
            <div><dt>Back-EMF constant (Ke)</dt><dd>{inrunner ? `${inrunner.ke.toFixed(2)} V/krpm` : PENDING}</dd></div>
            <div><dt>Speed constant (Kv)</dt><dd className="is-cyan">{inrunner ? fmtKv(inrunner.kv) : PENDING}</dd></div>
            <div><dt>Torque constant (Kt)</dt><dd className="is-amber">{inrunner ? fmtKt(inrunner.kt) : PENDING}</dd></div>
            <div><dt>Product Kt × Kv</dt><dd className="is-ok">{inrunner ? inrunner.product.toFixed(1) : PENDING}</dd></div>
          </dl>
        </div>

        <div
          className={`ch3-compare-card${activeMotor === 'outrunner' ? ' is-active' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => onSelectMotor('outrunner')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectMotor('outrunner'); } }}
        >
          <div className="ch3-compare-head">
            <h4 className="ch3-compare-name">14p/12s Outrunner</h4>
            <span className="ch3-badge is-cyan">35 mm · high speed</span>
          </div>
          <dl className="ch3-metric-rows">
            <div><dt>Back-EMF constant (Ke)</dt><dd>{outrunner ? `${outrunner.ke.toFixed(2)} V/krpm` : PENDING}</dd></div>
            <div><dt>Speed constant (Kv)</dt><dd className="is-cyan">{outrunner ? fmtKv(outrunner.kv) : PENDING}</dd></div>
            <div><dt>Torque constant (Kt)</dt><dd className="is-amber">{outrunner ? fmtKt(outrunner.kt) : PENDING}</dd></div>
            <div><dt>Product Kt × Kv</dt><dd className="is-ok">{outrunner ? outrunner.product.toFixed(1) : PENDING}</dd></div>
          </dl>
        </div>
      </div>

      <div className="ch3-invariant-strip">
        <strong>Kt × Kv ≈ 11.7 (rms)</strong>
        <span>
          {kvRatio && ktRatio
            ? `Outrunner Kv is ${kvRatio.toFixed(1)}× higher, and its Kt is ${ktRatio.toFixed(1)}× lower. The ratio locks at 11.7.`
            : 'Spin and load both motors to compare their exact Kt × Kv invariant.'}
        </span>
      </div>
    </div>
  );
}

/**
 * Lesson 10 Step 5: Battery voltage ceiling board with 3,000 rpm target & 15% reserve marker.
 */
export function BatteryCeilingBoard({
  kv,
  kt,
  selectedBatteryV,
  batteries,
  triedBatteries,
  targetRpm,
  targetTorqueNm,
}: {
  kv: number;
  kt: number;
  selectedBatteryV: number | null;
  batteries: readonly number[];
  triedBatteries?: readonly number[];
  targetRpm: number;
  targetTorqueNm: number;
}) {
  const maxCeiling = Math.max(targetRpm * 1.4, ...batteries.map((v) => kv * v));
  const currentNeededA = targetTorqueNm / kt;
  const targetFraction = targetRpm / maxCeiling;
  const reserveRpm = targetRpm / 0.85; // ~3,529 rpm ideal ceiling for 15% headroom

  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Matching battery volts to a {fmtRpm(targetRpm)} · {fmtTorque(targetTorqueNm)} job</h3>
          <p className="ch3-board-sub">
            White line marks the {fmtRpm(targetRpm)} target. A healthy motor needs ~15% extra ceiling ({fmtRpm(reserveRpm)}) so current still enters at speed.
          </p>
        </div>
        <span className="ch3-badge is-amber">Torque needs {fmtAmps(currentNeededA)}</span>
      </div>

      <div className="ch3-limit-bars">
        {batteries.map((v) => {
          const tested = triedBatteries === undefined || triedBatteries.includes(v);
          const ceiling = kv * v;
          const clears = ceiling >= targetRpm;
          const hasReserve = ceiling >= reserveRpm;
          const headroomPct = ((ceiling - targetRpm) / ceiling) * 100;
          return (
            <Ch3LimitBar
              key={v}
              label={`${v} V battery · no-load ceiling = Kv × ${v} V`}
              valueLabel={
                tested
                  ? `${fmtRpm(ceiling)} ${clears ? `(+${headroomPct.toFixed(0)}% margin)` : '(too slow)'}`
                  : 'Not tested yet'
              }
              fraction={tested ? ceiling / maxCeiling : 0}
              markerFraction={targetFraction}
              tone={!tested ? 'cyan' : hasReserve ? 'ok' : clears ? 'amber' : 'bad'}
              valueTone={!tested ? undefined : hasReserve ? 'ok' : clears ? 'warn' : 'bad'}
              selected={v === selectedBatteryV}
              note={
                !tested
                  ? 'Select this battery on the left to test its speed ceiling.'
                  : hasReserve
                    ? `Clears ${fmtRpm(targetRpm)} with healthy Lesson 9 voltage headroom, while still drawing ${fmtAmps(currentNeededA)}.`
                    : clears
                      ? `Just clears ${fmtRpm(targetRpm)}, but tight voltage headroom under load.`
                      : `Back-EMF hits ${v} V at ${fmtRpm(ceiling)}, so the motor stops accelerating short of ${fmtRpm(targetRpm)}.`
              }
            />
          );
        })}
      </div>

      <div className="ch3-invariant-strip">
        <strong>Battery volts set top speed; load sets amps ({fmtAmps(currentNeededA)})</strong>
        <span>Changing 24 V to 48 V doubles speed ceiling, while {fmtTorque(targetTorqueNm)} still asks for τ ÷ Kt = {fmtAmps(currentNeededA)}.</span>
      </div>
    </div>
  );
}

/**
 * Lesson 11: Magnified trapezoid stator slot showing 36 thin wires vs 18 thick wires at 45% fill.
 */
export function SlotWireZoomSvg({
  activeTurns,
  wire36Mm,
  wire18Mm,
  r36Ohm,
  r18Ohm,
  showResistance = true,
  compact = false,
}: {
  activeTurns: number;
  wire36Mm: number;
  wire18Mm: number;
  r36Ohm: number;
  r18Ohm: number;
  showResistance?: boolean;
  compact?: boolean;
}) {
  // Deterministic neat hex-packed wire coordinates inside a trapezoid slot
  const buildWires = (count: number, radius: number, colsByRow: number[], topY: number) => {
    const out: Array<{ cx: number; cy: number }> = [];
    const stepY = radius * 1.98;
    colsByRow.forEach((cols, rIdx) => {
      const cy = topY + rIdx * stepY;
      const spacing = radius * 2.15;
      const startX = 70 - ((cols - 1) * spacing) / 2;
      for (let c = 0; c < cols; c += 1) {
        if (out.length < count) out.push({ cx: startX + c * spacing, cy });
      }
    });
    return out;
  };

  const wires36 = buildWires(36, 4.1, [4, 5, 6, 7, 7, 7], 30);
  const wires18 = buildWires(18, 5.8, [3, 4, 5, 6], 34);

  const drawSlot = (offsetX: number, turns: number, wireMm: number, rOhm: number, wires: Array<{ cx: number; cy: number }>, isSelected: boolean) => (
    <g transform={`translate(${offsetX}, 0)`}>
      <rect
        x="4"
        y="4"
        width="132"
        height="136"
        rx="10"
        fill={isSelected ? 'rgba(245,158,11,0.09)' : 'rgba(15,19,28,0.65)'}
        stroke={isSelected ? '#f59e0b' : 'rgba(148,163,184,0.22)'}
        strokeWidth={isSelected ? 1.8 : 1.1}
      />
      {/* Trapezoid stator slot cavity */}
      <polygon
        points="36,18 104,18 122,108 18,108"
        fill="#090d14"
        stroke="#64748b"
        strokeWidth="1.5"
      />
      {wires.map((w, idx) => (
        <circle
          key={idx}
          cx={w.cx}
          cy={w.cy}
          r={turns === 36 ? 3.9 : 5.5}
          fill="#d97706"
          stroke="#fde68a"
          strokeWidth="0.7"
        />
      ))}
      <text x="70" y="124" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">
        {turns}t · Ø {wireMm.toFixed(2)} mm
      </text>
      <text x="70" y="136" textAnchor="middle" fill={isSelected ? '#fbbf24' : '#94a3b8'} fontSize="9.5" fontWeight="600" fontFamily="var(--font-mono)">
        {showResistance ? `R = ${fmtOhmsCompact(rOhm)}` : '45% copper fill'}
      </text>
    </g>
  );

  return (
    <svg
      className={compact ? 'ch3-inspect-svg' : 'ch3-svg-frame is-slot-hero'}
      viewBox="0 0 292 146"
      role="img"
      aria-label="Stator slot cross-section comparing 36 thin wires and 18 thicker wires at 45 percent copper fill"
    >
      {drawSlot(4, 36, wire36Mm, r36Ohm, wires36, activeTurns === 36)}
      {drawSlot(148, 18, wire18Mm, r18Ohm, wires18, activeTurns !== 36)}
    </svg>
  );
}

/**
 * Lesson 11 Step 3: Fair-Fight MMF (N*I = 180 A*t) & Constant Heat (4x I^2 * 1/4 R = 1x Heat) visual board.
 */
export function FairFightBoard({
  refTurns,
  rewTurns,
  refI,
  rewSameI,
  rewFairI,
  refTorque,
  rewSameTorque,
  rewFairTorque,
  refHeat,
  rewSameHeat,
  rewFairHeat,
  refR,
  rewR,
}: {
  refTurns: number;
  rewTurns: number;
  refI: number;
  rewSameI: number;
  rewFairI: number;
  refTorque: number;
  rewSameTorque: number;
  rewFairTorque: number;
  refHeat: number;
  rewSameHeat: number;
  rewFairHeat: number;
  refR: number;
  rewR: number;
}) {
  const maxHeat = Math.max(refHeat, rewSameHeat, rewFairHeat, 0.1);
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Same slot copper, same torque ➔ exact same heat</h3>
          <p className="ch3-board-sub">
            Halving turns doubles the amps needed for {fmtTorque(refTorque)}, which multiplies I² by 4, while the thicker, shorter wire cuts R to ¼.
          </p>
        </div>
        <span className="ch3-badge is-ok">4 × ¼ = 1× heat</span>
      </div>

      <svg className="ch3-svg-frame" viewBox="0 0 640 132" role="img" aria-label="4 times I squared times 1/4 R equals identical heat">
        <rect x="14" y="16" width="184" height="100" rx="10" fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.4)" />
        <text x="26" y="37" fill="#fbbf24" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">{refTurns} TURNS · ORIGINAL</text>
        <text x="26" y="61" fill="#f8fafc" fontSize="16" fontWeight="700" fontFamily="var(--font-mono)">{fmtAmps(refI)} → {fmtTorque(refTorque)}</text>
        <text x="26" y="83" fill="#cbd5e1" fontSize="11" fontFamily="var(--font-mono)">MMF = {refTurns}×{refI} = {refTurns * refI} A·t</text>
        <text x="26" y="102" fill="#94a3b8" fontSize="10.5" fontFamily="var(--font-mono)">R = {refR.toFixed(3)} Ω · Heat {fmtWatts(refHeat)}</text>

        <text x="220" y="72" textAnchor="middle" fill="#6ee7b7" fontSize="22" fontWeight="700" fontFamily="var(--font-mono)">=</text>

        <rect x="242" y="16" width="184" height="100" rx="10" fill="rgba(34,211,238,0.08)" stroke="rgba(34,211,238,0.45)" />
        <text x="254" y="37" fill="#67e8f9" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">{rewTurns} TURNS · FAIR FIGHT</text>
        <text x="254" y="61" fill="#f8fafc" fontSize="16" fontWeight="700" fontFamily="var(--font-mono)">{fmtAmps(rewFairI)} → {fmtTorque(rewFairTorque)}</text>
        <text x="254" y="83" fill="#cbd5e1" fontSize="11" fontFamily="var(--font-mono)">MMF = {rewTurns}×{rewFairI} = {rewTurns * rewFairI} A·t</text>
        <text x="254" y="102" fill="#94a3b8" fontSize="10.5" fontFamily="var(--font-mono)">R = {rewR.toFixed(3)} Ω (¼×) · {fmtWatts(rewFairHeat)}</text>

        <rect x="444" y="16" width="182" height="100" rx="10" fill="rgba(16,185,129,0.1)" stroke="rgba(52,211,153,0.48)" />
        <text x="535" y="39" textAnchor="middle" fill="#6ee7b7" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">COPPER LOSS RATIO</text>
        <text x="535" y="69" textAnchor="middle" fill="#f8fafc" fontSize="18" fontWeight="700" fontFamily="var(--font-mono)">(2I)² × (¼R)</text>
        <text x="535" y="96" textAnchor="middle" fill="#6ee7b7" fontSize="14" fontWeight="700" fontFamily="var(--font-mono)">= 1.00 × I²R</text>
      </svg>

      <div className="ch3-limit-bars">
        <Ch3LimitBar
          label={`${refTurns}t @ ${fmtAmps(refI)} (${fmtTorque(refTorque)})`}
          valueLabel={fmtWatts(refHeat)}
          fraction={refHeat / maxHeat}
          tone="amber"
        />
        <Ch3LimitBar
          label={`${rewTurns}t @ ${fmtAmps(rewSameI)} (half torque: ${fmtTorque(rewSameTorque)})`}
          valueLabel={`${fmtWatts(rewSameHeat)} (¼ heat, half torque)`}
          fraction={rewSameHeat / maxHeat}
          tone="cyan"
        />
        <Ch3LimitBar
          label={`${rewTurns}t @ ${fmtAmps(rewFairI)} (matched torque: ${fmtTorque(rewFairTorque)})`}
          valueLabel={`${fmtWatts(rewFairHeat)} (identical heat!)`}
          fraction={rewFairHeat / maxHeat}
          tone="ok"
          valueTone="ok"
        />
      </div>
    </div>
  );
}

/**
 * Lesson 11 Step 4: Dual operating-window board (Speed ceiling vs 2,500 rpm AND Current vs 12 A drive limit).
 */
export function SupplyWindowBoard({
  rows,
  selectedTurns,
  triedTurns,
  supplyV,
  targetRpm,
  driveMaxA,
  onSelectTurns,
}: {
  rows: Array<{
    turns: number;
    ceilingRpm: number;
    amps: number;
    motorHeatW: number;
    driveLossFactor: number;
    fastEnough: boolean;
    withinDrive: boolean;
    fits: boolean;
  }>;
  selectedTurns: number | null;
  triedTurns?: readonly number[];
  supplyV: number;
  targetRpm: number;
  driveMaxA: number;
  onSelectTurns: (turns: number) => void;
}) {
  const maxRpm = Math.max(targetRpm * 1.2, ...rows.map((r) => r.ceilingRpm));
  const maxA = Math.max(driveMaxA * 1.2, ...rows.map((r) => r.amps));
  const allTried = triedTurns === undefined || rows.every((r) => triedTurns.includes(r.turns));

  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Picking turns for a {supplyV} V battery & {driveMaxA} A controller</h3>
          <p className="ch3-board-sub">
            The winding must clear {fmtRpm(targetRpm)} AND stay under {fmtAmps(driveMaxA)}. Click each winding to test both ceilings.
          </p>
        </div>
        <span className={`ch3-badge ${allTried ? 'is-ok' : 'is-amber'}`}>
          {allTried ? 'Only 18t fits both limits' : 'Test all 3 windings'}
        </span>
      </div>

      <div className="ch3-limit-bars">
        {rows.map((r) => {
          const tested = triedTurns === undefined || triedTurns.includes(r.turns);
          const badge = !tested ? 'NOT TESTED' : r.fits ? 'FITS BOTH' : !r.fastEnough ? 'TOO SLOW' : 'OVER DRIVE LIMIT';
          return (
            <div
              key={r.turns}
              className={`ch3-limit-row${r.turns === selectedTurns ? ' is-selected' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelectTurns(r.turns)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectTurns(r.turns); } }}
            >
              <div className="ch3-limit-head">
                <span>
                  <strong>{r.turns} turns</strong>
                  {tested ? ` · motor heat ${fmtWatts(r.motorHeatW)} · drive I² loss ${r.driveLossFactor.toFixed(0)}×` : ' · click to test'}
                </span>
                <span className={`ch3-badge ${!tested ? 'is-cyan' : r.fits ? 'is-ok' : 'is-bad'}`}>{badge}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <div style={{ display: 'grid', gap: 4 }}>
                  <div className="ch3-limit-head">
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Top speed (need {fmtRpm(targetRpm)})</span>
                    <strong className={!tested ? undefined : r.fastEnough ? 'is-ok' : 'is-bad'}>
                      {tested ? fmtRpm(r.ceilingRpm) : PENDING}
                    </strong>
                  </div>
                  <div className="ch3-limit-track">
                    <span
                      className={`ch3-limit-fill ${!tested ? 'is-cyan' : r.fastEnough ? 'is-ok' : 'is-bad'}`}
                      style={{ width: `${tested ? Math.min(100, (r.ceilingRpm / maxRpm) * 100).toFixed(1) : '0'}%` }}
                    />
                    <span className="ch3-limit-marker" style={{ left: `${((targetRpm / maxRpm) * 100).toFixed(1)}%` }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gap: 4 }}>
                  <div className="ch3-limit-head">
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Load current (max {fmtAmps(driveMaxA)})</span>
                    <strong className={!tested ? undefined : r.withinDrive ? 'is-ok' : 'is-bad'}>
                      {tested ? fmtAmps(r.amps) : PENDING}
                    </strong>
                  </div>
                  <div className="ch3-limit-track">
                    <span
                      className={`ch3-limit-fill ${!tested ? 'is-cyan' : r.withinDrive ? 'is-cyan' : 'is-bad'}`}
                      style={{ width: `${tested ? Math.min(100, (r.amps / maxA) * 100).toFixed(1) : '0'}%` }}
                    />
                    <span className="ch3-limit-marker" style={{ left: `${((driveMaxA / maxA) * 100).toFixed(1)}%` }} />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Lesson 12 Step 1: Compact robot-arm stall visual showing 0 rpm -> 0 W shaft work, 100% heat.
 */
export function StallArmBanner({
  torqueNm,
  heatW,
  km,
}: {
  torqueNm: number;
  heatW: number;
  km: number | null;
}) {
  const glowOpacity = Math.min(0.85, Math.max(0.15, heatW / 10));
  return (
    <svg className="ch3-svg-frame" viewBox="0 0 640 124" role="img" aria-label="Robot arm holding torque at zero speed turns all electrical power into copper heat">
      {/* Bench + pivot */}
      <line x1="20" y1="102" x2="220" y2="102" stroke="#475569" strokeWidth="2.5" />
      <rect x="48" y="62" width="24" height="40" rx="3" fill="#334155" stroke="#64748b" />
      {/* Arm link */}
      <line x1="60" y1="64" x2="188" y2="64" stroke="#cbd5e1" strokeWidth="9" strokeLinecap="round" />
      {/* Motor hub with thermal glow */}
      <circle cx="60" cy="64" r="18" fill={`rgba(239,68,68,${glowOpacity.toFixed(2)})`} />
      <circle cx="60" cy="64" r="12" fill="#f59e0b" stroke="#0b0b0f" strokeWidth="2" />
      {/* Hanging load + gravity arrow */}
      <rect x="176" y="72" width="24" height="20" rx="4" fill="#1e293b" stroke="#67e8f9" strokeWidth="1.5" />
      <line x1="188" y1="92" x2="188" y2="112" stroke="#f87171" strokeWidth="2" />
      <polygon points="183,108 188,116 193,108" fill="#f87171" />
      <text x="122" y="48" textAnchor="middle" fill="#fde68a" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">
        HOLD {fmtTorque(torqueNm)} · 0 rpm
      </text>

      {/* Right readout cards */}
      <rect x="242" y="18" width="122" height="88" rx="9" fill="rgba(148,163,184,0.08)" stroke="rgba(148,163,184,0.22)" />
      <text x="254" y="40" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">SHAFT WORK</text>
      <text x="254" y="68" fill="#cbd5e1" fontSize="20" fontWeight="700" fontFamily="var(--font-mono)">0.0 W</text>
      <text x="254" y="90" fill="#94a3b8" fontSize="10" fontFamily="var(--font-mono)">ω = 0 rad/s</text>

      <rect x="378" y="18" width="122" height="88" rx="9" fill="rgba(239,68,68,0.1)" stroke="rgba(248,113,113,0.45)" />
      <text x="390" y="40" fill="#fca5a5" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">COPPER HEAT</text>
      <text x="390" y="68" fill="#fca5a5" fontSize="20" fontWeight="700" fontFamily="var(--font-mono)">{fmtHeatCompact(heatW)}</text>
      <text x="390" y="90" fill="#cbd5e1" fontSize="10" fontFamily="var(--font-mono)">3 × I² × R</text>

      <rect x="514" y="18" width="112" height="88" rx="9" fill="rgba(16,185,129,0.1)" stroke="rgba(52,211,153,0.45)" />
      <text x="526" y="40" fill="#6ee7b7" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">MOTOR Km</text>
      <text x="526" y="68" fill={km === null ? '#64748b' : '#6ee7b7'} fontSize="18" fontWeight="700" fontFamily="var(--font-mono)">
        {km === null ? PENDING : km.toFixed(3)}
      </text>
      <text x="526" y="90" fill="#94a3b8" fontSize="10" fontFamily="var(--font-mono)">N·m / √W</text>
    </svg>
  );
}

/**
 * Lesson 12 Step 2: Interactive Wye (Y) vs Delta (Δ) 3-phase wiring schematic.
 */
export function WyeDeltaSchematicSvg({
  selected,
  wyeKv,
  deltaKv,
  wyeRll,
  deltaRll,
  km,
  deltaRevealed = true,
  onSelect,
}: {
  selected: 'wye' | 'delta';
  wyeKv: number;
  deltaKv: number;
  wyeRll: number;
  deltaRll: number;
  km: number;
  deltaRevealed?: boolean;
  onSelect: (id: 'wye' | 'delta') => void;
}) {
  return (
    <svg className="ch3-svg-frame" viewBox="0 0 640 186" role="img" aria-label="Wye and Delta three-phase wiring diagrams showing identical motor constant Km">
      {/* WYE (Y) Panel */}
      <g
        style={{ cursor: 'pointer' }}
        onClick={() => onSelect('wye')}
      >
        <rect
          x="14"
          y="14"
          width="284"
          height="158"
          rx="12"
          fill={selected === 'wye' ? 'rgba(245,158,11,0.1)' : 'rgba(15,19,28,0.65)'}
          stroke={selected === 'wye' ? '#f59e0b' : 'rgba(148,163,184,0.22)'}
          strokeWidth={selected === 'wye' ? 2 : 1.2}
        />
        <text x="30" y="36" fill="#fbbf24" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">WYE (Y) · STAR POINT</text>
        {/* Star coils */}
        <line x1="90" y1="96" x2="90" y2="54" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="90" y1="96" x2="52" y2="128" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="90" y1="96" x2="128" y2="128" stroke="#a78bfa" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="90" cy="96" r="5" fill="#f8fafc" />
        <circle cx="90" cy="54" r="4.5" fill="#f59e0b" />
        <circle cx="52" cy="128" r="4.5" fill="#34d399" />
        <circle cx="128" cy="128" r="4.5" fill="#a78bfa" />
        <text x="90" y="47" textAnchor="middle" fill="#fde68a" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">U</text>
        <text x="40" y="138" textAnchor="middle" fill="#6ee7b7" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">V</text>
        <text x="140" y="138" textAnchor="middle" fill="#c4b5fd" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">W</text>
        <text x="103" y="99" fill="#94a3b8" fontSize="9.5" fontFamily="var(--font-mono)">N*</text>

        {/* Wye readings */}
        <text x="158" y="68" fill="#94a3b8" fontSize="10" fontFamily="var(--font-ui)">Kv</text>
        <text x="284" y="68" textAnchor="end" fill="#f8fafc" fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">{fmtKv(wyeKv)}</text>
        <text x="158" y="92" fill="#94a3b8" fontSize="10" fontFamily="var(--font-ui)">R_LL</text>
        <text x="284" y="92" textAnchor="end" fill="#f8fafc" fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">{fmtOhmsCompact(wyeRll)}</text>
        <text x="158" y="116" fill="#94a3b8" fontSize="10" fontFamily="var(--font-ui)">Scale</text>
        <text x="284" y="116" textAnchor="end" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">1× Kv · 1× R</text>
        <text x="158" y="146" fill="#6ee7b7" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">Km = {km.toFixed(3)}</text>
      </g>

      {/* Center equals badge */}
      <circle cx="320" cy="93" r="18" fill="rgba(16,185,129,0.16)" stroke="#34d399" strokeWidth="1.5" />
      <text x="320" y="97" textAnchor="middle" fill="#6ee7b7" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">=Km</text>

      {/* DELTA (Δ) Panel */}
      <g
        style={{ cursor: 'pointer' }}
        onClick={() => onSelect('delta')}
      >
        <rect
          x="342"
          y="14"
          width="284"
          height="158"
          rx="12"
          fill={selected === 'delta' ? 'rgba(34,211,238,0.1)' : 'rgba(15,19,28,0.65)'}
          stroke={selected === 'delta' ? '#22d3ee' : 'rgba(148,163,184,0.22)'}
          strokeWidth={selected === 'delta' ? 2 : 1.2}
        />
        <text x="358" y="36" fill="#67e8f9" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">DELTA (Δ) · CLOSED RING</text>
        {/* Triangle coils */}
        <line x1="418" y1="54" x2="380" y2="126" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="380" y1="126" x2="456" y2="126" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="456" y1="126" x2="418" y2="54" stroke="#a78bfa" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="418" cy="54" r="4.5" fill="#f8fafc" />
        <circle cx="380" cy="126" r="4.5" fill="#f8fafc" />
        <circle cx="456" cy="126" r="4.5" fill="#f8fafc" />
        <text x="418" y="45" textAnchor="middle" fill="#fde68a" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">U</text>
        <text x="368" y="138" textAnchor="middle" fill="#6ee7b7" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">V</text>
        <text x="468" y="138" textAnchor="middle" fill="#c4b5fd" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">W</text>

        {/* Delta readings */}
        <text x="486" y="68" fill="#94a3b8" fontSize="10" fontFamily="var(--font-ui)">Kv</text>
        <text x="614" y="68" textAnchor="end" fill={deltaRevealed ? '#67e8f9' : '#64748b'} fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">
          {deltaRevealed ? fmtKv(deltaKv) : PENDING}
        </text>
        <text x="486" y="92" fill="#94a3b8" fontSize="10" fontFamily="var(--font-ui)">R_LL</text>
        <text x="614" y="92" textAnchor="end" fill={deltaRevealed ? '#67e8f9' : '#64748b'} fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">
          {deltaRevealed ? fmtOhmsCompact(deltaRll) : PENDING}
        </text>
        <text x="486" y="116" fill="#94a3b8" fontSize="10" fontFamily="var(--font-ui)">Scale</text>
        <text x="614" y="116" textAnchor="end" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">
          {deltaRevealed ? '×√3 Kv · ⅓ R' : 'Switch to Δ'}
        </text>
        <text x="486" y="146" fill={deltaRevealed ? '#6ee7b7' : '#64748b'} fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">
          Km = {deltaRevealed ? km.toFixed(3) : PENDING}
        </text>
      </g>
    </svg>
  );
}

/**
 * Lesson 12 Step 3: Magnified slot packing SVG comparing 30% loose, 45% standard, and 60% packed copper.
 */
export function SlotFillZoomSvg({
  activeFill,
  onSelectFill,
}: {
  activeFill: number;
  onSelectFill?: (fill: number) => void;
}) {
  const fills: Array<{ pct: number; fill: number; label: string; sub: string; r: number }> = [
    { pct: 30, fill: 0.3, label: '30% fill', sub: '36t · thin wire', r: 3.1 },
    { pct: 45, fill: 0.45, label: '45% fill', sub: '36t · standard', r: 3.8 },
    { pct: 60, fill: 0.6, label: '60% fill', sub: '36t · 2× area', r: 4.35 },
  ];
  const colsByRow = [4, 5, 6, 7, 7, 7];

  return (
    <svg className="ch3-inspect-svg" viewBox="0 0 300 128" role="img" aria-label="Stator slot cross-section with 36 turns at 30, 45, and 60 percent copper fill using thicker wire gauge">
      {fills.map((item, panelIdx) => {
        const x0 = 4 + panelIdx * 98;
        const isActive = Math.abs(activeFill - item.fill) < 0.01;
        const wires: Array<{ cx: number; cy: number }> = [];
        colsByRow.forEach((cols, rIdx) => {
          const cy = 22 + rIdx * 10.5;
          const spacing = 9.4;
          const startX = 46 - ((cols - 1) * spacing) / 2;
          for (let c = 0; c < cols; c += 1) {
            wires.push({ cx: startX + c * spacing, cy });
          }
        });
        return (
          <g
            key={item.pct}
            transform={`translate(${x0}, 0)`}
            style={onSelectFill ? { cursor: 'pointer' } : undefined}
            onClick={() => onSelectFill?.(item.fill)}
          >
            <rect
              x="2"
              y="4"
              width="90"
              height="120"
              rx="8"
              fill={isActive ? 'rgba(245,158,11,0.12)' : 'rgba(15,19,28,0.65)'}
              stroke={isActive ? '#f59e0b' : 'rgba(148,163,184,0.2)'}
              strokeWidth={isActive ? 1.8 : 1}
            />
            <polygon points="20,12 72,12 86,84 6,84" fill="#090d14" stroke="#64748b" strokeWidth="1.2" />
            {wires.map((w, idx) => (
              <circle key={idx} cx={w.cx} cy={w.cy} r={item.r} fill="#d97706" stroke="#fde68a" strokeWidth="0.45" />
            ))}
            <text x="47" y="100" textAnchor="middle" fill={isActive ? '#fde68a' : '#cbd5e1'} fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">
              {item.label}
            </text>
            <text x="47" y="114" textAnchor="middle" fill="#94a3b8" fontSize="8" fontFamily="var(--font-mono)">
              {item.sub}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Lesson 12 Step 4: Two-datasheet thermal budget comparison board.
 */
export function DatasheetCompareBoard({
  motors,
  revealed,
  budgetW,
  holdTorqueNm,
}: {
  motors: Array<{
    id: 'A' | 'B';
    title: string;
    subtitle: string;
    kv: number;
    kt: number;
    rll: number;
    km: number;
    heatW: number;
    withinBudget: boolean;
  }>;
  revealed: boolean;
  budgetW: number;
  holdTorqueNm: number;
}) {
  const maxHeat = Math.max(budgetW * 1.4, ...motors.map((m) => m.heatW));
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Two motor datasheets · {fmtTorque(holdTorqueNm)} hold · {budgetW} W thermal limit</h3>
          <p className="ch3-board-sub">
            {revealed
              ? 'Higher Kv is not hotter; higher Km wins. Motor B packs twice the copper into the exact same stator.'
              : 'Ignore the Kv headline alone: compute Km = Kt ÷ √(1.5 × R_LL) to see which motor runs cooler.'}
          </p>
        </div>
        <span className={`ch3-badge ${revealed ? 'is-ok' : 'is-amber'}`}>
          {revealed ? 'Motor B stays under 5 W' : 'Predict first'}
        </span>
      </div>

      <div className="ch3-compare-grid">
        {motors.map((m) => (
          <div
            key={m.id}
            className={`ch3-compare-card${revealed ? (m.withinBudget ? ' is-ok' : ' is-bad') : ''}`}
          >
            <div className="ch3-compare-head">
              <h4 className="ch3-compare-name">{m.title}</h4>
              <span className={`ch3-badge ${revealed ? (m.withinBudget ? 'is-ok' : 'is-bad') : 'is-cyan'}`}>
                {revealed ? (m.withinBudget ? 'COOL · FITS' : 'OVER 5 W') : m.subtitle}
              </span>
            </div>
            <dl className="ch3-metric-rows">
              <div><dt>Speed constant (Kv)</dt><dd className="is-cyan">{fmtKv(m.kv)}</dd></div>
              <div><dt>Torque constant (Kt)</dt><dd>{fmtKt(m.kt)}</dd></div>
              <div><dt>Line-to-line R (R_LL)</dt><dd>{m.rll.toFixed(3)} Ω</dd></div>
              <div>
                <dt>Motor constant (Km)</dt>
                <dd className={revealed ? (m.withinBudget ? 'is-ok' : 'is-bad') : undefined}>
                  {revealed ? `${m.km.toFixed(3)} N·m/√W` : PENDING}
                </dd>
              </div>
              <div>
                <dt>Heat at {fmtTorque(holdTorqueNm)}</dt>
                <dd className={revealed ? (m.withinBudget ? 'is-ok' : 'is-bad') : undefined}>
                  {revealed ? fmtWatts(m.heatW) : PENDING}
                </dd>
              </div>
            </dl>
            {revealed ? (
              <Ch3LimitBar
                label={`Thermal budget (${budgetW} W cap)`}
                valueLabel={fmtWatts(m.heatW)}
                fraction={m.heatW / maxHeat}
                markerFraction={budgetW / maxHeat}
                tone={m.withinBudget ? 'ok' : 'bad'}
                valueTone={m.withinBudget ? 'ok' : 'bad'}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
