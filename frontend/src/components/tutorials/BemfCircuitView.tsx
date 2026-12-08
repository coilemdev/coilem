import React from 'react';

export interface BemfCircuitViewProps {
  dcBusV: number;
  inverterLineLineRmsV: number;
  reservedLineLineRmsV: number;
  bemfV: number;
  headroomV: number;
  rpm: number;
  turnsPerCoil: number;
  status: string;
}

const fmtV = (v: number) => `${v.toFixed(1)} V`;

/**
 * Interactive equivalent-circuit diagram for Lesson 9 (Back-EMF and Voltage Headroom):
 * Battery (DC bus source) -> 3-phase Inverter (V_inv = V_dc / sqrt(2)) -> R & L -> opposing Back-EMF (E_bemf).
 * Visually shows why forward torque current stops when E_bemf >= V_inv and how a higher DC bus restores it.
 */
export const BemfCircuitView: React.FC<BemfCircuitViewProps> = ({
  dcBusV,
  inverterLineLineRmsV,
  reservedLineLineRmsV,
  bemfV,
  headroomV,
  rpm,
  turnsPerCoil,
  status,
}) => {
  const netDriveV = inverterLineLineRmsV - bemfV;
  const isBlocked = status === 'inverter-exceeded' || netDriveV <= 0.05;
  const isReserveLow = !isBlocked && (status === 'reserve-exhausted' || headroomV <= 0);
  const tone = isBlocked ? 'is-danger' : isReserveLow ? 'is-warning' : 'is-ok';

  // Relative forward current strength (0 when blocked, 1 at max headroom) for arrow opacity/speed.
  const driveFraction = isBlocked
    ? 0
    : Math.max(0.18, Math.min(1, netDriveV / Math.max(inverterLineLineRmsV, 1)));
  const animDurationSec = isBlocked ? 0 : (2.6 - driveFraction * 1.65);

  // Horizontal bar comparison scale (grows smoothly with bus voltage or BEMF).
  const barScaleV = Math.max(inverterLineLineRmsV, bemfV, 35) * 1.08;
  const vInvPct = Math.min(100, (inverterLineLineRmsV / barScaleV) * 100);
  const reservePctOfBar = Math.min(100, (reservedLineLineRmsV / barScaleV) * 100);
  const bemfPct = Math.min(100, (bemfV / barScaleV) * 100);

  const summary = isBlocked
    ? `Back-EMF (${fmtV(bemfV)}) now exceeds the ${dcBusV} V battery’s inverter ceiling (${fmtV(inverterLineLineRmsV)}). Because E_bemf opposes V_inv, net driving voltage is ≤ 0 V and forward current stops (I = 0 A), so the motor cannot accelerate faster.`
    : isReserveLow
      ? `Back-EMF (${fmtV(bemfV)}) leaves only ${fmtV(netDriveV)} below ${fmtV(inverterLineLineRmsV)}, barely enough to push current through R and L, so torque drops off sharply.`
      : dcBusV > 48
        ? `Raising the battery to ${dcBusV} V DC lifts the inverter supply to ${fmtV(inverterLineLineRmsV)}, putting V_inv back above Back-EMF (${fmtV(bemfV)}) so forward torque current flows again at ${Math.round(rpm).toLocaleString()} rpm.`
        : `The ${dcBusV} V battery powers the inverter (${fmtV(inverterLineLineRmsV)} AC). Since V_inv pushes harder than the spinning rotor’s opposing Back-EMF (${fmtV(bemfV)}), current flows forward into R and L to produce torque.`;

  return (
    <div className={`bemf-circuit-view ${tone}`}>
      <svg
        className="bemf-circuit-svg"
        viewBox="0 0 820 314"
        role="img"
        aria-label={`Motor voltage circuit: ${dcBusV} V DC battery feeds ${fmtV(inverterLineLineRmsV)} inverter output against ${fmtV(bemfV)} opposing Back-EMF`}
      >
        <defs>
          <marker id="bemf-arrow-ok" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill="#34d399" />
          </marker>
          <marker id="bemf-arrow-warn" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill="#fbbf24" />
          </marker>
          <marker id="bemf-arrow-cyan" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill="#22d3ee" />
          </marker>
          <marker id="bemf-arrow-danger" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill="#f87171" />
          </marker>
        </defs>

        {/* Section captions along top */}
        <text x="88" y="25" textAnchor="middle" className="bemf-ckt-kicker">1 · DC POWER SOURCE</text>
        <text x="279" y="25" textAnchor="middle" className="bemf-ckt-kicker">2 · INVERTER</text>
        <text x="589" y="25" textAnchor="middle" className="bemf-ckt-kicker">3 · MOTOR WINDING LOOP</text>

        {/* ── 1. Battery / DC Bus Source ─────────────────────────────────── */}
        <rect x="20" y="40" width="136" height="202" rx="12" className="bemf-ckt-box is-source" />
        {/* Battery plate symbol */}
        <line x1="88" y1="62" x2="88" y2="86" className="bemf-ckt-wire is-dc" />
        <line x1="60" y1="86" x2="116" y2="86" className="bemf-ckt-plate is-long" />
        <line x1="72" y1="98" x2="104" y2="98" className="bemf-ckt-plate is-short" />
        <line x1="60" y1="110" x2="116" y2="110" className="bemf-ckt-plate is-long" />
        <line x1="72" y1="122" x2="104" y2="122" className="bemf-ckt-plate is-short" />
        <line x1="88" y1="122" x2="88" y2="146" className="bemf-ckt-wire is-return" />
        <text x="122" y="83" className="bemf-ckt-sign is-pos">+</text>
        <text x="122" y="130" className="bemf-ckt-sign is-neg">−</text>

        <text x="88" y="178" textAnchor="middle" className="bemf-ckt-val is-cyan">{dcBusV} V DC</text>
        <text x="88" y="198" textAnchor="middle" className="bemf-ckt-sub">Battery / DC bus</text>
        <text x="88" y="216" textAnchor="middle" className="bemf-ckt-sub is-dim">Supplies energy</text>

        {/* DC bus rails from Battery -> Inverter */}
        <path d="M 156 84 H 218" className="bemf-ckt-wire is-dc" />
        <text x="187" y="75" textAnchor="middle" className="bemf-ckt-rail-lbl is-cyan">+V_dc</text>
        <path d="M 156 202 H 218" className="bemf-ckt-wire is-return" />
        <text x="187" y="220" textAnchor="middle" className="bemf-ckt-rail-lbl">0 V</text>

        {/* ── 2. Inverter (DC -> AC) ─────────────────────────────────────── */}
        <rect x="218" y="40" width="122" height="202" rx="12" className="bemf-ckt-box is-inverter" />
        {/* Minimal DC -> AC converter symbol */}
        <rect x="251" y="64" width="56" height="46" rx="7" className="bemf-ckt-inner" />
        <line x1="259" y1="102" x2="299" y2="72" className="bemf-ckt-diag" />
        <text x="264" y="80" className="bemf-ckt-tiny">DC</text>
        <text x="283" y="102" className="bemf-ckt-tiny is-cyan">AC</text>

        <text x="279" y="144" textAnchor="middle" className="bemf-ckt-label">V_inv ceiling</text>
        <text x="279" y="168" textAnchor="middle" className="bemf-ckt-val is-cyan">{fmtV(inverterLineLineRmsV)}</text>
        <text x="279" y="188" textAnchor="middle" className="bemf-ckt-sub">{dcBusV} V ÷ √2 RMS</text>
        <text x="279" y="214" textAnchor="middle" className="bemf-ckt-sub is-dim">Reserve {fmtV(reservedLineLineRmsV)}</text>

        {/* ── 3. Motor Loop: V_inv -> R -> L -> Opposing E_bemf ──────────── */}
        {/* Outer loop container */}
        <rect x="378" y="40" width="422" height="202" rx="12" className="bemf-ckt-box is-motor" />

        {/* Inverter + output rail -> R */}
        <line x1="340" y1="84" x2="444" y2="84" className="bemf-ckt-wire is-ac" />
        <text x="359" y="75" textAnchor="middle" className="bemf-ckt-sign is-pos">+</text>

        {/* Resistor R (zigzag) */}
        <path
          d="M 444 84 L 452 72 L 462 96 L 472 72 L 482 96 L 492 72 L 500 84"
          className="bemf-ckt-component"
        />
        <text x="472" y="62" textAnchor="middle" className="bemf-ckt-comp-lbl">R</text>
        <text x="472" y="114" textAnchor="middle" className="bemf-ckt-sub is-dim">I·R</text>

        {/* Wire R -> L */}
        <line x1="500" y1="84" x2="526" y2="84" className="bemf-ckt-wire is-ac" />

        {/* Inductor L (4 coil loops) */}
        <path
          d="M 526 84 C 526 67, 542 67, 542 84 C 542 67, 558 67, 558 84 C 558 67, 574 67, 574 84 C 574 67, 590 67, 590 84"
          className="bemf-ckt-component"
        />
        <text x="558" y="62" textAnchor="middle" className="bemf-ckt-comp-lbl">L</text>
        <text x="558" y="114" textAnchor="middle" className="bemf-ckt-sub is-dim">ω·L·I</text>

        {/* Wire L -> E_bemf (+) top node */}
        <path d="M 590 84 H 714 V 108" className="bemf-ckt-wire is-ac" />

        {/* Return wire E_bemf (-) -> Inverter (-) */}
        <path d="M 714 176 V 202 H 340" className="bemf-ckt-wire is-return" />
        <text x="359" y="220" textAnchor="middle" className="bemf-ckt-sign is-neg">−</text>

        {/* Animated current flow dashes along loop when net driving voltage > 0 */}
        {!isBlocked ? (
          <>
            <path
              d="M 348 84 H 440 M 594 84 H 714 V 106"
              className={`bemf-ckt-flow ${tone}`}
              style={{
                opacity: 0.45 + driveFraction * 0.55,
                animationDuration: `${animDurationSec.toFixed(2)}s`,
              }}
            />
            <path
              d="M 714 178 V 202 H 348"
              className={`bemf-ckt-flow ${tone}`}
              style={{
                opacity: 0.35 + driveFraction * 0.45,
                animationDuration: `${animDurationSec.toFixed(2)}s`,
              }}
            />
          </>
        ) : null}

        {/* Back-EMF opposing voltage source (rotating magnet generator) */}
        <circle cx="714" cy="142" r="34" className={`bemf-ckt-bemf-circle ${tone}`} />
        {/* Sine wave inside generator */}
        <path
          d="M 694 142 Q 704 124, 714 142 T 734 142"
          className={`bemf-ckt-bemf-wave ${tone}`}
        />
        {/* Opposing polarity signs (+ on top opposing V_inv +!) */}
        <text x="760" y="114" className={`bemf-ckt-sign ${isBlocked ? 'is-danger' : 'is-warn'}`}>+</text>
        <text x="760" y="178" className="bemf-ckt-sign is-neg">−</text>

        {/* E_bemf live readout tucked cleanly inside loop with generous separation */}
        <text x="664" y="140" textAnchor="end" className="bemf-ckt-label">Back-EMF</text>
        <text x="664" y="162" textAnchor="end" className={`bemf-ckt-val ${isBlocked ? 'is-danger' : 'is-amber'}`}>
          {fmtV(bemfV)}
        </text>
        <text x="664" y="182" textAnchor="end" className="bemf-ckt-sub is-dim">
          {Math.round(rpm).toLocaleString()} rpm · {turnsPerCoil}t
        </text>

        {/* Left-of-center push-vs-pushback indicator inside the motor loop */}
        {isBlocked ? (
          <g className="bemf-ckt-clash">
            <line x1="402" y1="146" x2="454" y2="146" stroke="#22d3ee" strokeWidth="2.2" markerEnd="url(#bemf-arrow-cyan)" />
            <line x1="532" y1="146" x2="476" y2="146" stroke="#f87171" strokeWidth="2.6" markerEnd="url(#bemf-arrow-danger)" />
            <rect x="394" y="164" width="146" height="24" rx="6" className="bemf-ckt-pill is-danger" />
            <text x="467" y="180" textAnchor="middle" className="bemf-ckt-pill-txt is-danger">
              I = 0 A · blocked
            </text>
          </g>
        ) : (
          <g className="bemf-ckt-drive">
            <line
              x1="404"
              y1="146"
              x2={404 + Math.round(56 + driveFraction * 52)}
              y2="146"
              stroke={isReserveLow ? '#fbbf24' : '#34d399'}
              strokeWidth={isReserveLow ? 2 : 2.6}
              markerEnd={isReserveLow ? 'url(#bemf-arrow-warn)' : 'url(#bemf-arrow-ok)'}
            />
            <rect x="394" y="164" width="150" height="24" rx="6" className={`bemf-ckt-pill ${tone}`} />
            <text x="469" y="180" textAnchor="middle" className={`bemf-ckt-pill-txt ${tone}`}>
              {isReserveLow ? `Low push (+${fmtV(netDriveV)})` : `Forward I (+${fmtV(netDriveV)})`}
            </text>
          </g>
        )}

        {/* Bottom Kirchhoff voltage loop equation */}
        <rect x="20" y="258" width="780" height="40" rx="9" className="bemf-ckt-eq-bar" />
        <text x="410" y="282" textAnchor="middle" className="bemf-ckt-eq-txt">
          I = (V_inv − E_bemf) / Z  =  ({fmtV(inverterLineLineRmsV)} − {fmtV(bemfV)}) / Z  →  {isBlocked ? '0 A (E_bemf opposes & blocks V_inv)' : `+${fmtV(netDriveV)} driving torque current`}
        </text>
      </svg>

      {/* Clean live voltage bar comparison + 1-line takeaway */}
      <div className="bemf-circuit-compare">
        <div className="bemf-circuit-bar-row">
          <span className="bemf-circuit-bar-label">
            Supply V<sub>inv</sub> <small>({dcBusV} V battery ÷ √2)</small>
          </span>
          <div className="bemf-circuit-bar-track">
            <div className="bemf-circuit-bar-fill is-cyan" style={{ width: `${vInvPct}%` }} />
            <span
              className="bemf-circuit-bar-tick"
              style={{ left: `${reservePctOfBar}%` }}
              title={`Reserved ceiling (${fmtV(reservedLineLineRmsV)})`}
            />
          </div>
          <strong className="is-cyan">{fmtV(inverterLineLineRmsV)}</strong>
        </div>

        <div className="bemf-circuit-bar-row">
          <span className="bemf-circuit-bar-label">
            Opposing E<sub>bemf</sub> <small>({Math.round(rpm).toLocaleString()} rpm · {turnsPerCoil}t)</small>
          </span>
          <div className="bemf-circuit-bar-track">
            <div
              className={`bemf-circuit-bar-fill ${isBlocked ? 'is-danger' : 'is-amber'}`}
              style={{ width: `${bemfPct}%` }}
            />
          </div>
          <strong className={isBlocked ? 'is-danger' : 'is-amber'}>{fmtV(bemfV)}</strong>
        </div>

        <p className="bemf-circuit-takeaway">{summary}</p>
      </div>
    </div>
  );
};
