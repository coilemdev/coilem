import React from 'react';
import { Ch3LimitBar } from './motorConstantsVisuals';
import { PENDING, fmtTorque } from './motorConstantsParts';

const fmtTesla = (value: number) => `${value.toFixed(2)} T`;
const fmtPct = (ratio: number) => `${Math.round(ratio * 100)}%`;
const fmtArea = (mm2: number) => `${Math.round(mm2).toLocaleString()} mm²`;
const fmtSwing = (value: number) => (
  value < 0.005 ? 'under 0.01 N·m' : `${value.toFixed(value >= 10 ? 1 : value < 0.1 ? 3 : 2)} N·m`
);

/**
 * Lesson 16 (Slots and Poles): Compact flux-return arc schematic for the Inspect rail.
 * Shows why 2 big poles force huge flux a long way through the back iron, while 14 or 28
 * small poles carry tiny flux only to the neighbor next door.
 */
export function FluxReturnArcSvg({
  poles,
  slots,
  ironMm,
  coilCatchRatio,
  backIronT,
}: {
  poles: number;
  slots: number;
  ironMm: number;
  coilCatchRatio: number;
  backIronT: number | null;
}) {
  const fluxShare = 2 / poles; // 1.0 for 2p, 1/7 for 14p, 1/14 for 28p
  const isChoked = backIronT !== null && backIronT >= 1.75;
  const isBusy = backIronT !== null && backIronT >= 1.55 && !isChoked;
  const ironStroke = backIronT === null
    ? '#64748b'
    : isChoked ? '#f87171' : isBusy ? '#fbbf24' : '#34d399';
  const ironTag = backIronT === null
    ? 'solve to read'
    : isChoked ? 'CHOKED (>1.75 T)' : isBusy ? 'busy (near knee)' : 'plenty of room';

  // Draw a visual arc of poles along the bottom and flux hops through the yoke strip above.
  const shownPoles = poles <= 2 ? 2 : poles <= 10 ? 4 : poles <= 14 ? 6 : 8;
  const stripLeft = 20;
  const stripW = 260;
  const poleW = stripW / shownPoles;
  const yokeH = Math.max(8, Math.min(24, Math.round(ironMm * 1.9)));
  const yokeY = 30 - yokeH / 2;

  return (
    <section className="lesson-lab-card ch3-visual-card" aria-label="Flux return path in back iron">
      <div className="ch3-card-head">
        <h3>Flux return · {poles}p / {slots}s</h3>
        <span className={`ch3-badge ${isChoked ? 'is-rose' : isBusy ? 'is-amber' : backIronT !== null ? 'is-emerald' : 'is-cyan'}`}>
          {backIronT !== null ? fmtTesla(backIronT) : `${ironMm} mm yoke`}
        </span>
      </div>
      <svg
        className="ch3-inspect-svg"
        viewBox="0 0 300 108"
        role="img"
        aria-label={`Flux return schematic for ${poles} poles, ${slots} slots, and ${ironMm} mm back iron`}
      >
        {/* Back iron band */}
        <rect
          x={stripLeft}
          y={yokeY}
          width={stripW}
          height={yokeH}
          rx="4"
          fill="rgba(148,163,184,0.16)"
          stroke={ironStroke}
          strokeWidth="1.4"
        />
        <text x={stripLeft + stripW / 2} y={yokeY - 5} textAnchor="middle" fill={ironStroke} fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
          BACK IRON · {ironMm} mm · {ironTag}
        </text>

        {/* Neighbor-to-neighbor flux return arches rising straight through the back iron band */}
        {Array.from({ length: shownPoles - 1 }, (_, i) => {
          const x1 = stripLeft + (i + 0.5) * poleW;
          const x2 = stripLeft + (i + 1.5) * poleW;
          const yokeMid = yokeY + yokeH / 2;
          const r = Math.min(8, (x2 - x1) * 0.25);
          return (
            <path
              key={i}
              d={`M ${x1.toFixed(1)} 64 L ${x1.toFixed(1)} ${(yokeMid + r).toFixed(1)} Q ${x1.toFixed(1)} ${yokeMid.toFixed(1)} ${(x1 + r).toFixed(1)} ${yokeMid.toFixed(1)} L ${(x2 - r).toFixed(1)} ${yokeMid.toFixed(1)} Q ${x2.toFixed(1)} ${yokeMid.toFixed(1)} ${x2.toFixed(1)} ${(yokeMid + r).toFixed(1)} L ${x2.toFixed(1)} 64`}
              fill="none"
              stroke={isChoked ? '#f87171' : '#22d3ee'}
              strokeWidth={poles <= 2 ? 2.4 : poles <= 10 ? 1.8 : 1.3}
              strokeDasharray="4 3"
              opacity="0.92"
            />
          );
        })}

        {/* Magnet poles along bottom */}
        {Array.from({ length: shownPoles }, (_, i) => {
          const x = stripLeft + i * poleW + 2;
          const w = poleW - 4;
          const isNorth = i % 2 === 0;
          return (
            <g key={i}>
              <rect
                x={x}
                y="64"
                width={w}
                height="18"
                rx="3"
                fill={isNorth ? 'rgba(239,68,68,0.28)' : 'rgba(59,130,246,0.28)'}
                stroke={isNorth ? 'rgba(248,113,113,0.72)' : 'rgba(96,165,250,0.72)'}
              />
              <text
                x={x + w / 2}
                y="76"
                textAnchor="middle"
                fill={isNorth ? '#fca5a5' : '#93c5fd'}
                fontSize="8.5"
                fontWeight="700"
                fontFamily="var(--font-mono)"
              >
                {isNorth ? 'N' : 'S'}
              </text>
            </g>
          );
        })}

        {/* Summary footer line */}
        <text x="20" y="99" fill="#94a3b8" fontSize="8.5" fontFamily="var(--font-mono)">
          Flux/pole: {poles === 2 ? '100% (2p ref)' : `${Math.round(fluxShare * 100)}% of 2p`}
        </text>
        <text x="280" y="99" textAnchor="end" fill="#67e8f9" fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
          Coil catch: {fmtPct(coilCatchRatio)}
        </text>
      </svg>
    </section>
  );
}

export interface SlotsPolesCompareItem {
  key: string;
  label: string;
  sub: string;
  torqueNm: number;
  changeLabel: string;
  backIronT: number | null;
  gapFieldT: number | null;
  slotAreaMm2: number | null;
  rippleRatio: number | null;
  active: boolean;
  onSelect: () => void;
}

/**
 * Lesson 16 (Slots and Poles): Clickable visual comparison board for all solved builds at 10 W.
 */
export function SlotsPolesCompareBoard({
  items,
  heatW,
}: {
  items: readonly SlotsPolesCompareItem[];
  heatW: number;
}) {
  const maxTorque = Math.max(0.5, ...items.map((item) => item.torqueNm));
  const bestTorque = Math.max(...items.map((item) => item.torqueNm));
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Same 120 mm size, same {heatW} W heat · ranked by torque</h3>
          <p className="ch3-board-sub">Click any build to inspect its geometry, 3D ring, and FEA field. White tick marks ~1.7 T steel knee.</p>
        </div>
        <span className="ch3-badge is-amber">{items.length} solved</span>
      </div>
      <div className="ch4-cooling-list">
        {items.map((item) => {
          const isBest = item.torqueNm === bestTorque && items.length > 1;
          const ironTone: 'ok' | 'cyan' | 'amber' | 'bad' = item.backIronT === null
            ? 'cyan'
            : item.backIronT >= 1.75 ? 'bad' : item.backIronT >= 1.55 ? 'amber' : 'ok';
          return (
            <button
              key={item.key}
              type="button"
              className={`ch4-cooling-row${item.active ? ' is-active' : ''}`}
              onClick={item.onSelect}
              style={{ textAlign: 'left', width: '100%' }}
            >
              <div className="ch4-cooling-row-head">
                <div>
                  <strong>{item.label}</strong>
                  <span style={{ marginLeft: 8, color: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                    {item.sub}
                  </span>
                </div>
                <span className="ch4-cooling-meta">
                  {fmtTorque(item.torqueNm)} · {item.changeLabel}
                  {item.rippleRatio !== null ? ` · ${fmtPct(item.rippleRatio)} ripple` : ''}
                  {isBest ? ' · BEST' : ''}
                </span>
              </div>
              <div className="ch4-cooling-bars">
                <Ch3LimitBar
                  label="Torque @ 10 W"
                  valueLabel={fmtTorque(item.torqueNm)}
                  fraction={item.torqueNm / maxTorque}
                  tone={isBest ? 'ok' : 'amber'}
                />
                <Ch3LimitBar
                  label={`Back iron${item.slotAreaMm2 !== null ? ` · ${fmtArea(item.slotAreaMm2)} Cu` : ''}`}
                  valueLabel={item.backIronT !== null ? fmtTesla(item.backIronT) : PENDING}
                  fraction={item.backIronT !== null ? Math.min(1, item.backIronT / 2.2) : 0}
                  markerFraction={1.7 / 2.2}
                  tone={ironTone}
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
 * Lesson 17 (Inrunner vs. Outrunner): Concentric cross-section schematic for the Inspect rail.
 * Shows where the airgap lever sits, where copper sits (outer housing vs. pinched inner hub),
 * and which part spins.
 */
export function LeverCopperTradeoffSvg({
  layout,
  gapRadiusMm,
  slotAreaMm2,
  isRing,
}: {
  layout: 'inrunner' | 'outrunner' | 'ring_inrunner' | 'ring_outrunner';
  gapRadiusMm: number | null;
  slotAreaMm2: number | null;
  isRing: boolean;
}) {
  const isOutrunner = layout === 'outrunner' || layout === 'ring_outrunner';
  const cx = 62;
  const cy = 58;
  const outerR = 46;
  const gapR = isOutrunner ? 39 : isRing ? 36 : 28;
  const holeR = isRing ? 29 : isOutrunner ? 21 : 8;

  return (
    <section className="lesson-lab-card ch3-visual-card" aria-label="Layout lever and copper geometry">
      <div className="ch3-card-head">
        <h3>{isRing ? 'Thin ring' : 'Full cross-section'} · {isOutrunner ? 'Outrunner' : 'Inrunner'}</h3>
        <span className={`ch3-badge ${isOutrunner ? 'is-amber' : 'is-cyan'}`}>
          {gapRadiusMm !== null ? `R_gap ${gapRadiusMm.toFixed(1)} mm` : isOutrunner ? 'Outer spins' : 'Inner spins'}
        </span>
      </div>
      <svg
        className="ch3-inspect-svg"
        viewBox="0 0 300 116"
        role="img"
        aria-label={`${isOutrunner ? 'Outrunner' : 'Inrunner'} cross-section schematic showing gap radius lever and copper placement`}
      >
        {/* Outer ring (stator for inrunner, spinning rotor bell for outrunner) */}
        <circle
          cx={cx}
          cy={cy}
          r={outerR}
          fill={isOutrunner ? 'rgba(239,68,68,0.16)' : 'rgba(245,158,11,0.16)'}
          stroke={isOutrunner ? 'rgba(248,113,113,0.68)' : 'rgba(245,158,11,0.68)'}
          strokeWidth="1.6"
        />
        {/* Airgap circle */}
        <circle
          cx={cx}
          cy={cy}
          r={gapR}
          fill={isOutrunner ? 'rgba(245,158,11,0.18)' : 'rgba(59,130,246,0.18)'}
          stroke="#22d3ee"
          strokeWidth="1.8"
          strokeDasharray="4 3"
        />
        {/* Inner bore / shaft */}
        <circle
          cx={cx}
          cy={cy}
          r={holeR}
          fill="#0b0f17"
          stroke="rgba(148,163,184,0.45)"
          strokeWidth="1.2"
        />
        {/* Center dot & lever arrow */}
        <circle cx={cx} cy={cy} r="2.5" fill="#22d3ee" />
        <line x1={cx} y1={cy} x2={cx + gapR - 4} y2={cy} stroke="#22d3ee" strokeWidth="2" />
        <polygon points={`${cx + gapR},${cy} ${cx + gapR - 6},${cy - 3.5} ${cx + gapR - 6},${cy + 3.5}`} fill="#22d3ee" />

        {/* Right-side callout annotations */}
        <g fontFamily="var(--font-mono)">
          <text x="124" y="24" fill="#67e8f9" fontSize="9" fontWeight="700">
            LEVER ARM (AIRGAP)
          </text>
          <text x="124" y="38" fill="#f8fafc" fontSize="11" fontWeight="700">
            {gapRadiusMm !== null ? `${gapRadiusMm.toFixed(1)} mm from shaft` : isOutrunner ? '51.5 mm (outer)' : isRing ? '48.5 mm (ring)' : '36.5 mm (inner)'}
          </text>

          <text x="124" y="58" fill="#fcd34d" fontSize="9" fontWeight="700">
            COPPER SLOTS
          </text>
          <text x="124" y="72" fill="#cbd5e1" fontSize="9.5">
            {slotAreaMm2 !== null ? `${fmtArea(slotAreaMm2)} · ` : ''}
            {isOutrunner ? 'pinched inward' : isRing ? 'thin outer ring' : 'wide, against case'}
          </text>

          <text x="124" y="92" fill={isOutrunner ? '#fca5a5' : '#93c5fd'} fontSize="9" fontWeight="700">
            SPINNING PART
          </text>
          <text x="124" y="106" fill="#94a3b8" fontSize="9.5">
            {isOutrunner ? 'Heavy outer rim (high J)' : isRing ? 'Thin inner ring' : 'Compact inner core (low J)'}
          </text>
        </g>
      </svg>
    </section>
  );
}

export interface LayoutShowdownAxis {
  id: string;
  axis: string;
  hint: string;
  inrunnerValue: string;
  outrunnerValue: string;
  winner: 'inrunner' | 'outrunner' | 'tie' | 'locked';
  verdictLabel: string;
}

/**
 * Lesson 17 (Inrunner vs. Outrunner): 5-axis head-to-head scorecard, strictly gated on completed steps.
 */
export function LayoutShowdownBoard({ axes }: { axes: readonly LayoutShowdownAxis[] }) {
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Inrunner vs. Outrunner · 5-axis scorecard</h3>
          <p className="ch3-board-sub">Same 120 × 40 mm envelope. Each row unlocks as you complete its experiment.</p>
        </div>
        <span className="ch3-badge is-cyan">Head to head</span>
      </div>
      <div className="ch5-showdown-grid">
        {axes.map((row) => (
          <div key={row.id} className={`ch5-showdown-row${row.winner === 'locked' ? ' is-locked' : ''}`}>
            <div className="ch5-showdown-axis">
              <strong>{row.axis}</strong>
              <span>{row.hint}</span>
            </div>
            <div className={`ch5-showdown-cell${row.winner === 'inrunner' ? ' is-win' : ''}`}>
              <span>Inrunner</span>
              <strong>{row.inrunnerValue}</strong>
            </div>
            <div className={`ch5-showdown-cell${row.winner === 'outrunner' ? ' is-win' : ''}`}>
              <span>Outrunner</span>
              <strong>{row.outrunnerValue}</strong>
            </div>
            <span className={`ch3-badge ${row.winner === 'inrunner' ? 'is-cyan' : row.winner === 'outrunner' ? 'is-amber' : row.winner === 'tie' ? 'is-emerald' : ''}`}>
              {row.verdictLabel}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Lesson 18 (Cogging): Compact notch & stagger gauge for the Inspect rail.
 * Keeps `magnetsInStep` gated on `showStagger` so Step 2 is never spoiled.
 */
export function NotchStaggerGaugeSvg({
  slots,
  poles,
  arcPct,
  coggingSwingNm,
  drivenRefNm,
  notchesPerTurn,
  notchDeg,
  magnetsInStep,
  showStagger,
}: {
  slots: number;
  poles: number;
  arcPct: number;
  coggingSwingNm: number | null;
  drivenRefNm: number;
  notchesPerTurn: number | null;
  notchDeg: number | null;
  magnetsInStep: number | null;
  showStagger: boolean;
}) {
  const shareRatio = coggingSwingNm !== null ? Math.min(1, coggingSwingNm / drivenRefNm) : 0;
  const badgeTone = coggingSwingNm === null
    ? 'cyan'
    : shareRatio >= 0.3 ? 'rose' : shareRatio >= 0.08 ? 'amber' : 'emerald';
  const barTone: 'ok' | 'cyan' | 'amber' | 'bad' = coggingSwingNm === null
    ? 'cyan'
    : shareRatio >= 0.3 ? 'bad' : shareRatio >= 0.08 ? 'amber' : 'ok';
  const badgeText = coggingSwingNm === null
    ? `${poles}p · ${arcPct}%`
    : coggingSwingNm < 0.05 ? 'SILKY SMOOTH' : shareRatio >= 0.3 ? 'VERY NOTCHY' : 'MODERATE';

  return (
    <section className="lesson-lab-card ch3-visual-card" aria-label="Cogging notch and stagger summary">
      <div className="ch3-card-head">
        <h3>Notch gauge · {poles}p / {slots}s</h3>
        <span className={`ch3-badge is-${badgeTone}`}>{badgeText}</span>
      </div>
      <div className="ch4-sat-stack">
        <Ch3LimitBar
          label={`Cogging vs. ${fmtTorque(drivenRefNm)} driven torque`}
          valueLabel={coggingSwingNm !== null ? `${fmtSwing(coggingSwingNm)} (${Math.round((coggingSwingNm / drivenRefNm) * 100)}%)` : PENDING}
          fraction={shareRatio}
          tone={barTone}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 10px', fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
          <span>Notches/turn: <strong style={{ color: 'var(--text-primary)' }}>{notchesPerTurn ?? PENDING}</strong>{notchDeg !== null ? ` (${notchDeg.toFixed(1)}°)` : ''}</span>
          <span>
            In step: <strong style={{ color: showStagger && magnetsInStep !== null ? (magnetsInStep <= 2 ? '#6ee7b7' : '#fca5a5') : 'var(--text-muted)' }}>
              {showStagger && magnetsInStep !== null ? `${magnetsInStep} magnets` : PENDING}
            </strong>
          </span>
        </div>
      </div>
    </section>
  );
}

/**
 * Lesson 18 (Cogging): 3-pill summary strip above the Skew Side view and 3D view.
 */
export function SkewSummaryStrip({
  angleLabel,
  coggingLeftLabel,
  torqueKeptLabel,
  isFullCancel,
}: {
  angleLabel: string;
  coggingLeftLabel: string;
  torqueKeptLabel: string;
  isFullCancel: boolean;
}) {
  return (
    <div className="ch5-skew-strip" aria-label="Skew summary">
      <div className="ch5-skew-pill is-cyan">
        <span>End-to-end slant</span>
        <strong>{angleLabel}</strong>
      </div>
      <div className={`ch5-skew-pill${isFullCancel ? ' is-emerald' : ' is-amber'}`}>
        <span>Cogging left</span>
        <strong>{coggingLeftLabel}</strong>
      </div>
      <div className="ch5-skew-pill">
        <span>Working torque kept</span>
        <strong>{torqueKeptLabel}</strong>
      </div>
    </div>
  );
}

export interface CoggingScoreItem {
  key: string;
  label: string;
  swingNm: number;
  shareOfEightLabel: string;
  notches: number;
  loadSwingLabel: string | null;
  active: boolean;
  onSelect: () => void;
}

/**
 * Lesson 18 (Cogging): Clickable visual bar comparison board for the Results tab.
 */
export function CoggingScoreBoard({
  items,
  slots,
}: {
  items: readonly CoggingScoreItem[];
  slots: number;
}) {
  const maxSwing = Math.max(0.1, ...items.map((item) => item.swingNm));
  const minSwing = Math.min(...items.map((item) => item.swingNm));
  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">{slots}-slot stator · cogging swing by rotor</h3>
          <p className="ch3-board-sub">Click any rotor to compare its cross-section and cogging waveform. Shorter bar = smoother shaft.</p>
        </div>
        <span className="ch3-badge is-emerald">{items.length} measured</span>
      </div>
      <div className="ch4-cooling-list">
        {items.map((item) => {
          const isSmoothest = item.swingNm === minSwing && items.length > 1;
          const barTone: 'ok' | 'amber' | 'bad' = item.swingNm < 0.08 ? 'ok' : item.swingNm < 0.6 ? 'amber' : 'bad';
          return (
            <button
              key={item.key}
              type="button"
              className={`ch4-cooling-row${item.active ? ' is-active' : ''}`}
              onClick={item.onSelect}
              style={{ textAlign: 'left', width: '100%' }}
            >
              <div className="ch4-cooling-row-head">
                <div>
                  <strong>{item.label}</strong>
                  <span style={{ marginLeft: 8, color: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                    {item.notches} notches/turn
                  </span>
                </div>
                <span className="ch4-cooling-meta">
                  {fmtSwing(item.swingNm)} · {item.shareOfEightLabel}
                  {item.loadSwingLabel ? ` · load ${item.loadSwingLabel}` : ''}
                  {isSmoothest ? ' · SMOOTHEST' : ''}
                </span>
              </div>
              <Ch3LimitBar
                label="Peak-to-peak cogging (no current)"
                valueLabel={fmtSwing(item.swingNm)}
                fraction={Math.max(0.02, item.swingNm / maxSwing)}
                tone={barTone}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
