import React from 'react';
import { Ch3LimitBar } from './motorConstantsVisuals';
import { PENDING, fmtAmps, fmtKt, fmtTorque } from './motorConstantsParts';

const fmtTesla = (value: number) => `${(value + 1e-9).toFixed(2)} T`;
const fmtHeatCompact = (w: number) => `${w >= 100 ? Math.round(w).toLocaleString() : w.toFixed(w < 10 ? 2 : 1)} W`;
const fmtTemp = (c: number) => `${Math.round(c)} °C`;

/**
 * Lesson 13 (Magnets, Gap & Steel): Compact closed-loop magnetic circuit budget SVG for the Inspect rail.
 * Highlights where flux faces reluctance (magnet + gap) and where steel is approaching saturation (>1.6 T).
 */
export function FluxLoopBudgetSvg({
  grade,
  magnetMm,
  gapMm,
  ironMm,
  bRemT,
  bGapT,
  bYokeT,
}: {
  grade: string;
  magnetMm: number;
  gapMm: number;
  ironMm: number;
  bRemT: number;
  bGapT: number | null;
  bYokeT: number | null;
}) {
  const yokeTone = bYokeT === null
    ? '#64748b'
    : bYokeT >= 1.75
      ? '#f87171'
      : bYokeT >= 1.55
        ? '#fbbf24'
        : '#34d399';
  const yokeStroke = bYokeT === null
    ? 'rgba(148,163,184,0.28)'
    : bYokeT >= 1.75
      ? 'rgba(248,113,113,0.55)'
      : bYokeT >= 1.55
        ? 'rgba(251,191,36,0.45)'
        : 'rgba(52,211,153,0.45)';
  const gapPct = bGapT !== null ? `${Math.round((bGapT / bRemT) * 100)}% of B_r` : 'solve to read';
  const yokeLabel = bYokeT === null
    ? 'solve to read'
    : bYokeT >= 1.75
      ? 'FULL (>1.75 T)'
      : bYokeT >= 1.55
        ? 'near full'
        : 'room left';

  return (
    <svg
      className="ch3-inspect-svg"
      viewBox="0 0 300 124"
      role="img"
      aria-label={`Closed flux loop schematic for ${magnetMm} mm ${grade} magnet, ${gapMm} mm airgap, and ${ironMm} mm back iron`}
    >
      {/* Bottom return path through rotor steel — no lines pass behind node boxes */}
      <path
        d="M 250 72 L 250 88 Q 250 96 242 96 L 58 96 Q 50 96 50 88 L 50 78"
        fill="none"
        stroke="rgba(34,211,238,0.45)"
        strokeWidth="2"
        strokeDasharray="5 4"
      />
      {/* Directional arrowheads on the return path */}
      <polygon points="154,92 144,96 154,100" fill="#22d3ee" />
      <polygon points="46,79 50,72 54,79" fill="#22d3ee" />
      <text x="150" y="115" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontFamily="var(--font-mono)">
        Return through rotor steel (closed loop)
      </text>

      {/* Node 1: Magnet */}
      <rect x="8" y="10" width="84" height="62" rx="8" fill="rgba(239,68,68,0.12)" stroke="rgba(248,113,113,0.48)" />
      <text x="50" y="25" textAnchor="middle" fill="#fca5a5" fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
        MAGNET · {grade}
      </text>
      <text x="50" y="44" textAnchor="middle" fill="#f8fafc" fontSize="12.5" fontWeight="700" fontFamily="var(--font-mono)">
        {fmtTesla(bRemT)}
      </text>
      <text x="50" y="61" textAnchor="middle" fill="#cbd5e1" fontSize="8.5" fontFamily="var(--font-mono)">
        {magnetMm} mm thick
      </text>

      {/* Arrow 1→2 */}
      <polygon points="103,41 96,37 96,45" fill="#22d3ee" />

      {/* Node 2: Airgap */}
      <rect x="108" y="10" width="84" height="62" rx="8" fill="rgba(34,211,238,0.1)" stroke="rgba(34,211,238,0.45)" />
      <text x="150" y="25" textAnchor="middle" fill="#67e8f9" fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
        GAP · {gapMm} mm
      </text>
      <text x="150" y="44" textAnchor="middle" fill={bGapT === null ? '#64748b' : '#f8fafc'} fontSize="12.5" fontWeight="700" fontFamily="var(--font-mono)">
        {bGapT === null ? PENDING : fmtTesla(bGapT)}
      </text>
      <text x="150" y="61" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontFamily="var(--font-mono)">
        {gapPct}
      </text>

      {/* Arrow 2→3 */}
      <polygon points="203,41 196,37 196,45" fill="#22d3ee" />

      {/* Node 3: Back iron */}
      <rect x="208" y="10" width="84" height="62" rx="8" fill="rgba(15,19,28,0.82)" stroke={yokeStroke} strokeWidth="1.2" />
      <text x="250" y="25" textAnchor="middle" fill={yokeTone} fontSize="8.5" fontWeight="700" fontFamily="var(--font-mono)">
        YOKE · {ironMm} mm
      </text>
      <text x="250" y="44" textAnchor="middle" fill={yokeTone} fontSize="12.5" fontWeight="700" fontFamily="var(--font-mono)">
        {bYokeT === null ? PENDING : fmtTesla(bYokeT)}
      </text>
      <text x="250" y="61" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontFamily="var(--font-mono)">
        {yokeLabel}
      </text>
    </svg>
  );
}

/**
 * Lesson 13 Step 5: Side-by-side Kt vs. Km balance board across all 4 back-iron builds.
 */
export function IronCopperTradeoffBoard({
  entries,
  kmRevealed,
  winnerIronMm,
  driveCurrentA,
}: {
  entries: ReadonlyArray<{
    ironMm: number;
    kt: number | null;
    km: number | null;
    slotAreaMm2: number | null;
    resistanceMohm: number | null;
  }>;
  kmRevealed: boolean;
  winnerIronMm: number | null;
  driveCurrentA: number;
}) {
  const maxKt = Math.max(...entries.map((e) => e.kt ?? 0), 0.15) * 1.08;
  const maxKm = Math.max(...entries.map((e) => e.km ?? 0), 0.4) * 1.08;
  const allSolved = entries.every((e) => e.km !== null) && kmRevealed;

  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Steel vs. copper at fixed 120 mm outer diameter ({driveCurrentA} A)</h3>
          <p className="ch3-board-sub">
            {allSolved && winnerIronMm !== null
              ? `Kt rises with every millimeter of steel, but Km peaks at ${winnerIronMm} mm. Past that, thicker iron steals too much copper.`
              : 'Thicker back iron eases steel saturation (raising Kt) while shrinking the slots (raising resistance).'}
          </p>
        </div>
        <span className={`ch3-badge ${allSolved ? 'is-ok' : 'is-amber'}`}>
          {allSolved && winnerIronMm !== null ? `Best Km: ${winnerIronMm} mm` : 'Fixed 120 mm OD'}
        </span>
      </div>

      <div className="ch4-iron-grid" aria-label="Kt and Km comparison by back iron thickness">
        {entries.map((entry) => {
          const isWinner = allSolved && winnerIronMm === entry.ironMm;
          return (
            <div key={entry.ironMm} className={`ch4-iron-card${isWinner ? ' is-winner' : ''}`}>
              <div className="ch4-iron-head">
                <h4>{entry.ironMm} mm back iron</h4>
                {isWinner ? (
                  <span className="ch3-badge is-ok">Best Km</span>
                ) : entry.slotAreaMm2 !== null && entry.resistanceMohm !== null ? (
                  <span className="ch4-iron-meta">
                    {Math.round(entry.slotAreaMm2)} mm² · {entry.resistanceMohm.toFixed(1)} mΩ
                  </span>
                ) : (
                  <span className="ch4-iron-meta">Not solved yet</span>
                )}
              </div>
              <Ch3LimitBar
                label="Kt · torque / amp"
                valueLabel={entry.kt === null ? 'Not solved yet' : fmtKt(entry.kt)}
                fraction={entry.kt === null ? 0 : entry.kt / maxKt}
                tone="amber"
              />
              <Ch3LimitBar
                label="Km · torque / √W"
                valueLabel={
                  !kmRevealed
                    ? entry.kt === null ? 'Not solved yet' : 'After prediction'
                    : entry.km === null
                      ? 'Not solved yet'
                      : `${entry.km.toFixed(3)} N·m/√W`
                }
                fraction={kmRevealed && entry.km !== null ? entry.km / maxKm : 0}
                tone="ok"
                valueTone={isWinner ? 'ok' : undefined}
              />
            </div>
          );
        })}
      </div>

      <div className="ch3-invariant-strip">
        <strong>Design by Km, not Kt alone</strong>
        <span>
          {allSolved && winnerIronMm !== null
            ? `${winnerIronMm} mm leaves the yoke slightly saturated: a little saturation is the price of room for copper.`
            : 'Predict the 18 mm motor’s Km, then solve the 9 mm and 15 mm builds to locate the peak.'}
        </span>
      </div>
    </div>
  );
}

/**
 * Lesson 14 (Peak Torque): Visual steel saturation meters for teeth & back iron in the Inspect rail.
 */
export function SaturationGaugeCard({
  label,
  teethT,
  yokeT,
}: {
  label: string;
  teethT: number | null;
  yokeT: number | null;
}) {
  const scaleMax = 2.4;
  const kneeFraction = 1.7 / scaleMax;
  const toneFor = (b: number | null): 'cyan' | 'amber' | 'bad' => (
    b === null ? 'cyan' : b >= 1.85 ? 'bad' : b >= 1.55 ? 'amber' : 'cyan'
  );
  const valToneFor = (b: number | null): 'warn' | 'bad' | undefined => (
    b === null ? undefined : b >= 1.85 ? 'bad' : b >= 1.55 ? 'warn' : undefined
  );

  return (
    <section className="lesson-lab-card" aria-label="Steel saturation meters">
      <div className="bemf-card-head">
        <h3>Steel saturation · {label}</h3>
        <span className="bemf-card-pill">Knee ~1.7 T</span>
      </div>
      <div className="ch4-sat-stack">
        <Ch3LimitBar
          label="Stator teeth (top 10%)"
          valueLabel={teethT === null ? PENDING : fmtTesla(teethT)}
          fraction={teethT === null ? 0 : teethT / scaleMax}
          markerFraction={kneeFraction}
          tone={toneFor(teethT)}
          valueTone={valToneFor(teethT)}
        />
        <Ch3LimitBar
          label="Back iron / yoke (top 10%)"
          valueLabel={yokeT === null ? PENDING : fmtTesla(yokeT)}
          fraction={yokeT === null ? 0 : yokeT / scaleMax}
          markerFraction={kneeFraction}
          tone={toneFor(yokeT)}
          valueTone={valToneFor(yokeT)}
          note="White tick marks ~1.7 T steel knee; magenta in Field marks >2.0 T."
        />
      </div>
    </section>
  );
}

/**
 * Lesson 14 Step 3 (Heat and time): Visual copper thermal-soak bucket banner.
 */
export function ThermalSoakBanner({
  currentA,
  copperMassKg,
  budgetKj,
  heatW,
  burstLabel,
  startC,
  limitC,
  heatVisible,
}: {
  currentA: number;
  copperMassKg: number | null;
  budgetKj: number | null;
  heatW: number | null;
  burstLabel: string | null;
  startC: number;
  limitC: number;
  heatVisible: boolean;
}) {
  const heatColor = !heatVisible || heatW === null ? '#64748b' : heatW >= 150 ? '#fca5a5' : '#fde68a';
  const fillFraction = !heatVisible || heatW === null ? 0.18 : Math.min(1, Math.max(0.14, Math.log10(Math.max(1, heatW)) / 3.2));

  return (
    <svg
      className="ch3-svg-frame"
      viewBox="0 0 640 116"
      role="img"
      aria-label={`Copper heat soak budget from ${startC} to ${limitC} degrees C at ${currentA} A`}
    >
      {/* Left card: Heat budget */}
      <rect x="14" y="14" width="196" height="88" rx="10" fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.38)" />
      <text x="28" y="34" fill="#fde68a" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">COPPER THERMAL BUCKET</text>
      <text x="28" y="61" fill="#f8fafc" fontSize="20" fontWeight="700" fontFamily="var(--font-mono)">
        {budgetKj === null ? PENDING : `${Math.round(budgetKj)} kJ`}
      </text>
      <text x="28" y="84" fill="#cbd5e1" fontSize="9.5" fontFamily="var(--font-mono)">
        {copperMassKg === null ? `${startC}→${limitC} °C` : `${copperMassKg.toFixed(2)} kg · ${startC}→${limitC} °C`}
      </text>

      {/* Arrow 1 */}
      <line x1="214" y1="58" x2="232" y2="58" stroke="#94a3b8" strokeWidth="2" />
      <text x="223" y="48" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">÷</text>

      {/* Middle card: Copper heat rate */}
      <rect x="236" y="14" width="190" height="88" rx="10" fill="rgba(239,68,68,0.09)" stroke="rgba(248,113,113,0.4)" />
      <text x="250" y="34" fill="#fca5a5" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">HEAT RATE @ {currentA} A</text>
      <text x="250" y="61" fill={heatColor} fontSize="20" fontWeight="700" fontFamily="var(--font-mono)">
        {!heatVisible || heatW === null ? PENDING : fmtHeatCompact(heatW)}
      </text>
      {/* Mini fill bar */}
      <rect x="250" y="76" width="160" height="8" rx="4" fill="rgba(255,255,255,0.08)" />
      <rect x="250" y="76" width={Math.round(160 * fillFraction)} height="8" rx="4" fill="#f87171" />

      {/* Arrow 2 */}
      <text x="438" y="62" textAnchor="middle" fill="#94a3b8" fontSize="13" fontWeight="700" fontFamily="var(--font-mono)">=</text>

      {/* Right card: Burst time */}
      <rect x="450" y="14" width="176" height="88" rx="10" fill="rgba(34,211,238,0.08)" stroke="rgba(34,211,238,0.38)" />
      <text x="464" y="34" fill="#67e8f9" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">BURST TIME</text>
      <text x="464" y="61" fill={burstLabel ? '#67e8f9' : '#64748b'} fontSize="20" fontWeight="700" fontFamily="var(--font-mono)">
        {burstLabel ?? PENDING}
      </text>
      <text x="464" y="84" fill="#94a3b8" fontSize="9.5" fontFamily="var(--font-mono)">
        before {limitC} °C limit
      </text>
    </svg>
  );
}

/**
 * Lesson 14 Step 5 (Jump job): Visual pass/fail comparison of 12 mm vs 18 mm back iron at controller limit.
 */
export function JumpSpecBanner({
  targetTorqueNm,
  targetSeconds,
  controllerA,
  thin,
  thick,
}: {
  targetTorqueNm: number;
  targetSeconds: number;
  controllerA: number;
  thin: { ironMm: number; torqueNm: number; burstLabel: string; fits: boolean };
  thick: { ironMm: number; torqueNm: number; burstLabel: string; fits: boolean };
}) {
  const maxTorque = Math.max(targetTorqueNm * 1.25, thin.torqueNm, thick.torqueNm);
  const markerFrac = targetTorqueNm / maxTorque;

  return (
    <div className="ch3-compare-grid" aria-label={`Jump spec check at ${controllerA} A controller limit`}>
      {[thin, thick].map((m) => (
        <div key={m.ironMm} className={`ch3-compare-card${m.fits ? ' is-ok' : ' is-bad'}`}>
          <div className="ch3-compare-head">
            <h4 className="ch3-compare-name">{m.ironMm} mm back iron @ {controllerA} A</h4>
            <span className={`ch3-badge ${m.fits ? 'is-ok' : 'is-bad'}`}>
              {m.fits ? 'MAKES THE JUMP' : `SHORT OF ${targetTorqueNm} N·m`}
            </span>
          </div>
          <Ch3LimitBar
            label={`Peak torque (need ${targetTorqueNm} N·m)`}
            valueLabel={fmtTorque(m.torqueNm)}
            fraction={m.torqueNm / maxTorque}
            markerFraction={markerFrac}
            tone={m.fits ? 'ok' : 'bad'}
            valueTone={m.fits ? 'ok' : 'bad'}
            note={`Burst lasts ${m.burstLabel} (jump needs ${targetSeconds} s)`}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Lesson 15 (Continuous Torque / Heat Path): 5-node thermal chain banner highlighting the active bottleneck.
 */
export function ThermalChainBannerSvg({
  caseLabel,
  currentA,
  heatW,
  limitC,
  nodes,
  drops,
  worstIndex,
}: {
  caseLabel: string;
  currentA: number;
  heatW: number;
  limitC: number;
  nodes: ReadonlyArray<{ label: string; tempC: number }>;
  drops: ReadonlyArray<{ dropC: number; via: string }>;
  worstIndex: number;
}) {
  const tempColor = (c: number) => (
    c >= limitC - 12 ? '#f87171' : c >= 85 ? '#fbbf24' : c >= 50 ? '#38bdf8' : '#94a3b8'
  );
  const tempFill = (c: number) => (
    c >= limitC - 12
      ? 'rgba(239,68,68,0.14)'
      : c >= 85
        ? 'rgba(245,158,11,0.12)'
        : c >= 50
          ? 'rgba(56,189,248,0.1)'
          : 'rgba(148,163,184,0.08)'
  );
  const nodeW = 92;
  const gapW = 38;
  const startX = 14;

  return (
    <svg
      className="ch3-svg-frame"
      viewBox="0 0 640 124"
      role="img"
      aria-label={`Thermal path chain for ${caseLabel} at ${currentA.toFixed(1)} A`}
    >
      {/* Header summary strip */}
      <text x="16" y="22" fill="#e2e8f0" fontSize="10.5" fontWeight="700" fontFamily="var(--font-mono)">
        {caseLabel.toUpperCase()} · {fmtAmps(currentA)} · {fmtHeatCompact(heatW)} FLOWING OUT
      </text>
      <text x="624" y="22" textAnchor="end" fill="#fca5a5" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono)">
        BIGGEST DROP = BOTTLENECK
      </text>

      {nodes.map((node, index) => {
        const x = startX + index * (nodeW + gapW);
        const drop = drops[index];
        const isWorst = index === worstIndex;
        const stroke = tempColor(node.tempC);
        return (
          <g key={node.label}>
            <rect
              x={x}
              y="34"
              width={nodeW}
              height="60"
              rx="9"
              fill={tempFill(node.tempC)}
              stroke={stroke}
              strokeWidth="1.3"
            />
            <text x={x + nodeW / 2} y="53" textAnchor="middle" fill="#cbd5e1" fontSize="9.5" fontWeight="600" fontFamily="var(--font-ui)">
              {node.label}
            </text>
            <text x={x + nodeW / 2} y="78" textAnchor="middle" fill={stroke} fontSize="15.5" fontWeight="700" fontFamily="var(--font-mono)">
              {fmtTemp(node.tempC)}
            </text>

            {drop ? (
              <g>
                <line
                  x1={x + nodeW + 3}
                  y1="64"
                  x2={x + nodeW + gapW - 7}
                  y2="64"
                  stroke={isWorst ? '#f87171' : '#64748b'}
                  strokeWidth={isWorst ? 3 : 1.6}
                />
                <polygon
                  points={`${x + nodeW + gapW - 2},64 ${x + nodeW + gapW - 9},60 ${x + nodeW + gapW - 9},68`}
                  fill={isWorst ? '#f87171' : '#64748b'}
                />
                <text
                  x={x + nodeW + gapW / 2}
                  y="54"
                  textAnchor="middle"
                  fill={isWorst ? '#fca5a5' : '#94a3b8'}
                  fontSize={isWorst ? '10' : '9'}
                  fontWeight={isWorst ? '700' : '600'}
                  fontFamily="var(--font-mono)"
                >
                  −{Math.round(drop.dropC)}°
                </text>
                {isWorst ? (
                  <text
                    x={x + nodeW + gapW / 2}
                    y="112"
                    textAnchor="middle"
                    fill="#fca5a5"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                  >
                    ▲ BOTTLENECK ({drop.via})
                  </text>
                ) : null}
              </g>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Lesson 15 (Cooling compared): Visual bar comparison across all 5 cooling setups at the winding's temperature limit.
 */
export function CoolingCompareBoard({
  rows,
  activeKey,
  limitC,
  hotKmText,
  coldKmText,
  showKmNote,
  onSelect,
}: {
  rows: ReadonlyArray<{
    key: string;
    name: string;
    solved: boolean;
    amps: number | null;
    torqueNm: number | null;
    heatW: number | null;
    housingC: number | null;
  }>;
  activeKey: string;
  limitC: number;
  hotKmText: string;
  coldKmText: string;
  showKmNote: boolean;
  onSelect: (key: string) => void;
}) {
  const maxTorque = Math.max(...rows.map((r) => r.torqueNm ?? 0), 2.5) * 1.08;
  const maxHeat = Math.max(...rows.map((r) => r.heatW ?? 0), 40) * 1.08;

  return (
    <div className="ch3-visual-board">
      <div className="ch3-board-head">
        <div>
          <h3 className="ch3-board-title">Continuous torque at {fmtTemp(limitC)} winding limit</h3>
          <p className="ch3-board-sub">
            Same magnets, copper, and steel. Click any solved cooling setup to inspect its heat path.
          </p>
        </div>
        <span className="ch3-badge is-cyan">τ_cont = Km_hot × √P_shed</span>
      </div>

      <div className="ch4-cooling-list" aria-label="Cooling options compared">
        {rows.map((row) => {
          const isActive = row.key === activeKey && row.solved;
          return (
            <div
              key={row.key}
              className={`ch4-cooling-row${isActive ? ' is-active' : ''}${row.solved ? '' : ' is-disabled'}`}
              role={row.solved ? 'button' : undefined}
              tabIndex={row.solved ? 0 : undefined}
              onClick={() => { if (row.solved) onSelect(row.key); }}
              onKeyDown={(e) => {
                if (row.solved && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelect(row.key);
                }
              }}
            >
              <div className="ch4-cooling-row-head">
                <strong>{row.name}</strong>
                <span className="ch4-cooling-meta">
                  {row.solved && row.amps !== null && row.housingC !== null
                    ? `${fmtAmps(row.amps)} · housing ${fmtTemp(row.housingC)}`
                    : 'Not tried yet'}
                </span>
              </div>
              <div className="ch4-cooling-bars">
                <Ch3LimitBar
                  label="Continuous torque"
                  valueLabel={row.torqueNm === null ? PENDING : fmtTorque(row.torqueNm)}
                  fraction={row.torqueNm === null ? 0 : row.torqueNm / maxTorque}
                  tone="ok"
                  valueTone={row.solved ? 'ok' : undefined}
                />
                <Ch3LimitBar
                  label="Heat shed"
                  valueLabel={row.heatW === null ? PENDING : fmtHeatCompact(row.heatW)}
                  fraction={row.heatW === null ? 0 : row.heatW / maxHeat}
                  tone="amber"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="ch3-invariant-strip">
        <strong>
          {showKmNote
            ? `4× cooling → 2× continuous torque (hot Km ${hotKmText} vs. cold ${coldKmText})`
            : 'Cooling changes how many watts escape; torque follows the square root'}
        </strong>
        <span>
          {showKmNote
            ? 'Copper at 140 °C resists ~47% more than at 20 °C, lowering hot Km below the cold bench reading.'
            : 'Try each upgrade to see continuous torque climb as each thermal bottleneck is cleared.'}
        </span>
      </div>
    </div>
  );
}
