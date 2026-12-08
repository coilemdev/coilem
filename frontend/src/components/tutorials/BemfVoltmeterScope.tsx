import React from 'react';
import { PUBLIC_PHASE_COLORS } from '../../public/motorPalette';
import {
  samplePeriodicWaveformLinear,
  type FeaBackEmfReference,
} from './lessonTenBackEmf';

export interface BemfVoltmeterScopeProps {
  /** Ref to the parent stage container spanning both the 2D motor pane and the oscilloscope panel. */
  stageRef: React.RefObject<HTMLDivElement | null>;
  /** Ref to the 2D motor pane whose auto-fit MotorCanvas renders the 120 mm OD 2p/6s SPM stator. */
  motorPaneRef: React.RefObject<HTMLDivElement | null>;
  /** Solved open-circuit Magneto2D FEA back-EMF reference for the 2p/6s SPM motor. */
  feaRef: FeaBackEmfReference | null;
  feaLoading?: boolean;
  feaError?: string | null;
  onRetryFea?: () => void;
  electricalAngleDeg: number;
  rpm: number;
  turnsPerCoil: number;
  /** True RMS line-to-line BEMF (V) from the FEA waveform at the active RPM & turns. */
  bemfV: number;
  /** DC bus voltage (V), equal to ideal linear SVPWM line-to-line peak voltage ceiling. */
  dcBusV: number;
  reservePct: number;
  status: string;
}

interface LayoutMetrics {
  stageW: number;
  stageH: number;
  motorLeft: number;
  motorTop: number;
  motorW: number;
  motorH: number;
  ch1X: number;
  ch1Y: number;
  comX: number;
  comY: number;
}

const SCOPE_WINDOW_S = 0.05; // 50 ms full sweep
const TRACE_SAMPLES = 240;

const formatV = (value: number): string => {
  const digits = Math.abs(value) >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} V`;
};

/**
 * Benchtop 1-channel Oscilloscope + Digital Voltmeter (CH1: V_AB line-to-line)
 * driven directly by the 96-position Magneto2D FEA open-circuit back-EMF solve,
 * with live SVG phase leads routed from the 2D 2p/6s stator to a 3-pin terminal block.
 */
export const BemfVoltmeterScope: React.FC<BemfVoltmeterScopeProps> = ({
  stageRef,
  motorPaneRef,
  feaRef,
  feaLoading = false,
  feaError = null,
  onRetryFea,
  electricalAngleDeg,
  rpm,
  turnsPerCoil,
  bemfV,
  dcBusV,
  reservePct,
  status,
}) => {
  const ch1JackRef = React.useRef<HTMLSpanElement | null>(null);
  const comJackRef = React.useRef<HTMLSpanElement | null>(null);
  const [metrics, setMetrics] = React.useState<LayoutMetrics | null>(null);

  React.useLayoutEffect(() => {
    const measure = () => {
      const stage = stageRef.current;
      const motorPane = motorPaneRef.current;
      const ch1Jack = ch1JackRef.current;
      const comJack = comJackRef.current;
      if (!stage || !motorPane || !ch1Jack || !comJack) return;
      const stageRect = stage.getBoundingClientRect();
      const motorRect = motorPane.getBoundingClientRect();
      const ch1Rect = ch1Jack.getBoundingClientRect();
      const comRect = comJack.getBoundingClientRect();
      if (stageRect.width < 10 || motorRect.width < 10) return;
      setMetrics({
        stageW: stageRect.width,
        stageH: stageRect.height,
        motorLeft: motorRect.left - stageRect.left,
        motorTop: motorRect.top - stageRect.top,
        motorW: motorRect.width,
        motorH: motorRect.height,
        ch1X: ch1Rect.left - stageRect.left + ch1Rect.width / 2,
        ch1Y: ch1Rect.top - stageRect.top + ch1Rect.height / 2,
        comX: comRect.left - stageRect.left + comRect.width / 2,
        comY: comRect.top - stageRect.top + comRect.height / 2,
      });
    };

    measure();
    const observer = new ResizeObserver(measure);
    if (stageRef.current) observer.observe(stageRef.current);
    if (motorPaneRef.current) observer.observe(motorPaneRef.current);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [stageRef, motorPaneRef]);

  // Open-circuit FEA scaling: at I = 0, Faraday's law scales the solved Magneto2D
  // dPhi/dtheta waveform strictly linearly with turns (N) and mechanical speed (RPM).
  const turnsScale = feaRef ? turnsPerCoil / feaRef.referenceTurns : 1;
  const waveScale = feaRef ? turnsScale * (rpm / feaRef.referenceRpm) : 0;
  const lineLinePeakV = feaRef
    ? feaRef.lineLinePeakVPerKrpm * turnsScale * (rpm / 1000)
    : 0;
  const reservePeakV = dcBusV * (1 - reservePct / 100);
  const electricalHz = rpm / 60; // 2-pole machine (1 pole pair)
  const instantVab = feaRef && rpm > 0
    ? samplePeriodicWaveformLinear(feaRef.anglesDeg, feaRef.lineLineAB, electricalAngleDeg) * waveScale
    : 0;

  // Scope SVG geometry (clean edge-to-edge 50 ms trace)
  const W = 228;
  const H = 124;
  const left = 28;
  const right = W - 8;
  const top = 10;
  const bottom = H - 10;
  const zeroY = (top + bottom) / 2;
  const yMax = Math.max(dcBusV, lineLinePeakV, 12) * 1.18;
  const yOf = (volts: number) => zeroY - (volts / yMax) * ((bottom - top) / 2);

  // Cap window angle only at extreme sandbox speeds (>12,000 rpm) so FEA harmonics stay crisp.
  const rawWindowDeg = electricalHz * 360 * SCOPE_WINDOW_S;
  const windowDeg = Math.min(rawWindowDeg, 2880);
  const tracePath = React.useMemo(() => {
    if (!feaRef) return '';
    const plotW = right - left;
    const pts: string[] = [];
    for (let i = 0; i <= TRACE_SAMPLES; i += 1) {
      const u = i / TRACE_SAMPLES;
      const theta = electricalAngleDeg - (1 - u) * windowDeg;
      const v = rpm > 0
        ? samplePeriodicWaveformLinear(feaRef.anglesDeg, feaRef.lineLineAB, theta) * waveScale
        : 0;
      const px = left + u * plotW;
      const py = zeroY - (v / yMax) * ((bottom - top) / 2);
      pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [feaRef, electricalAngleDeg, windowDeg, rpm, waveScale, yMax, left, right, zeroY, bottom, top]);

  const headY = yOf(instantVab);
  const busYp = yOf(dcBusV);
  const busYn = yOf(-dcBusV);
  const resYp = yOf(reservePeakV);
  const resYn = yOf(-reservePeakV);

  const toneClass = status === 'inverter-exceeded'
    ? 'is-danger'
    : status === 'headroom-ok'
      ? 'is-ok'
      : 'is-warning';

  // Compute exact 2D motor stator exit points & wire harness geometry when side-by-side.
  const harness = React.useMemo(() => {
    if (!metrics) return null;
    const sideBySide = metrics.ch1X > metrics.motorLeft + metrics.motorW * 0.78;
    if (!sideBySide) return null;

    // Exact match to MotorCanvas fitTransform (120 mm OD stator, 7.5% padding on min dimension).
    const minSide = Math.min(metrics.motorW, metrics.motorH);
    const scale = (minSide * (1 - 2 * 0.075)) / 120;
    const cx = metrics.motorLeft + metrics.motorW / 2;
    const cy = metrics.motorTop + metrics.motorH / 2;
    const statorOuterR = 60 * scale;
    const grommetR = 59.5 * scale;

    // Math angles: A+ = 0 deg (3 o'clock), C- = +60 deg (1 o'clock), B- = -60 deg (5 o'clock).
    const pt = (r: number, deg: number): [number, number] => {
      const rad = (deg * Math.PI) / 180;
      return [cx + Math.cos(rad) * r, cy - Math.sin(rad) * r];
    };

    const slotA = pt(grommetR, 0);
    const slotC = pt(grommetR, 60);
    const outC = pt(statorOuterR + 34, 52);
    const slotB = pt(grommetR, -60);
    const outB = pt(statorOuterR + 34, -52);

    const motorRightEdge = cx + statorOuterR;
    const scopeLeftEdge = Math.min(metrics.ch1X, metrics.comX) - 22;
    const availableGap = scopeLeftEdge - motorRightEdge;
    if (availableGap < 26) return null;

    const termX = motorRightEdge + Math.max(16, Math.min(availableGap * 0.45, 36));
    const termCenterY = cy;
    const termSpacing = 24;
    const termC: [number, number] = [termX, termCenterY - termSpacing];
    const termA: [number, number] = [termX, termCenterY];
    const termB: [number, number] = [termX, termCenterY + termSpacing];

    return {
      stageW: metrics.stageW,
      stageH: metrics.stageH,
      slotA, termA,
      slotB, outB, termB,
      slotC, outC, termC,
      termX,
      termCenterY,
      termSpacing,
      ch1: [metrics.ch1X, metrics.ch1Y] as [number, number],
      com: [metrics.comX, metrics.comY] as [number, number],
    };
  }, [metrics]);

  return (
    <>
      {harness ? (
        <svg
          className="bemf-scope-wires"
          width={harness.stageW}
          height={harness.stageH}
          viewBox={`0 0 ${harness.stageW} ${harness.stageH}`}
          aria-hidden="true"
        >
          {/* Phase C lead (violet) — open / floating */}
          <path
            d={`M ${harness.slotC[0].toFixed(1)} ${harness.slotC[1].toFixed(1)} C ${harness.outC[0].toFixed(1)} ${harness.outC[1].toFixed(1)}, ${(harness.termC[0] - 20).toFixed(1)} ${(harness.termC[1] - 12).toFixed(1)}, ${harness.termC[0].toFixed(1)} ${harness.termC[1].toFixed(1)}`}
            className="bemf-wire-phase is-floating"
            stroke={PUBLIC_PHASE_COLORS.C}
          />
          <circle cx={harness.slotC[0]} cy={harness.slotC[1]} r="4" fill="#0d1119" stroke={PUBLIC_PHASE_COLORS.C} strokeWidth="1.8" />

          {/* Phase A lead (amber) */}
          <path
            d={`M ${harness.slotA[0].toFixed(1)} ${harness.slotA[1].toFixed(1)} L ${harness.termA[0].toFixed(1)} ${harness.termA[1].toFixed(1)}`}
            className="bemf-wire-phase"
            stroke={PUBLIC_PHASE_COLORS.A}
          />
          <circle cx={harness.slotA[0]} cy={harness.slotA[1]} r="4.2" fill="#0d1119" stroke={PUBLIC_PHASE_COLORS.A} strokeWidth="2" />

          {/* Phase B lead (emerald) */}
          <path
            d={`M ${harness.slotB[0].toFixed(1)} ${harness.slotB[1].toFixed(1)} C ${harness.outB[0].toFixed(1)} ${harness.outB[1].toFixed(1)}, ${(harness.termB[0] - 20).toFixed(1)} ${(harness.termB[1] + 12).toFixed(1)}, ${harness.termB[0].toFixed(1)} ${harness.termB[1].toFixed(1)}`}
            className="bemf-wire-phase"
            stroke={PUBLIC_PHASE_COLORS.B}
          />
          <circle cx={harness.slotB[0]} cy={harness.slotB[1]} r="4.2" fill="#0d1119" stroke={PUBLIC_PHASE_COLORS.B} strokeWidth="2" />

          {/* 3-pin motor terminal block (C · A · B) */}
          <rect
            x={harness.termX - 9}
            y={harness.termCenterY - harness.termSpacing - 12}
            width="18"
            height={harness.termSpacing * 2 + 24}
            rx="5"
            className="bemf-terminal-block"
          />
          <text x={harness.termX + 8} y={harness.termC[1] - 18} textAnchor="middle" className="bemf-term-tag is-open">C open</text>
          <circle cx={harness.termC[0]} cy={harness.termC[1]} r="3.6" fill="#1e293b" stroke={PUBLIC_PHASE_COLORS.C} strokeWidth="1.6" />

          <circle cx={harness.termA[0]} cy={harness.termA[1]} r="4.2" fill={PUBLIC_PHASE_COLORS.A} stroke="#070a10" strokeWidth="1.5" />
          <circle cx={harness.termB[0]} cy={harness.termB[1]} r="4.2" fill={PUBLIC_PHASE_COLORS.B} stroke="#070a10" strokeWidth="1.5" />

          {/* CH1 (+) amber probe wire from terminal A to Oscilloscope CH1 jack */}
          <path
            d={`M ${(harness.termA[0] + 6).toFixed(1)} ${harness.termA[1].toFixed(1)} C ${(harness.termA[0] + 30).toFixed(1)} ${harness.termA[1].toFixed(1)}, ${(harness.ch1[0] - 34).toFixed(1)} ${harness.ch1[1].toFixed(1)}, ${harness.ch1[0].toFixed(1)} ${harness.ch1[1].toFixed(1)}`}
            className="bemf-wire-probe is-pos"
          />
          <circle cx={harness.termA[0] + 6} cy={harness.termA[1]} r="3.4" fill="#f59e0b" stroke="#fff7ed" strokeWidth="1.2" />
          <text x={harness.termA[0] + 15} y={harness.termA[1] - 6} className="bemf-term-tag is-pos">A+</text>
          <circle cx={harness.ch1[0]} cy={harness.ch1[1]} r="3.4" fill="#f59e0b" stroke="#070a10" strokeWidth="1.3" />

          {/* COM (-) slate probe wire from terminal B to Oscilloscope COM jack */}
          <path
            d={`M ${(harness.termB[0] + 6).toFixed(1)} ${harness.termB[1].toFixed(1)} C ${(harness.termB[0] + 24).toFixed(1)} ${harness.termB[1].toFixed(1)}, ${(harness.com[0] - 32).toFixed(1)} ${harness.com[1].toFixed(1)}, ${harness.com[0].toFixed(1)} ${harness.com[1].toFixed(1)}`}
            className="bemf-wire-probe is-com"
          />
          <circle cx={harness.termB[0] + 6} cy={harness.termB[1]} r="3.4" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.2" />
          <text x={harness.termB[0] - 1} y={harness.termB[1] + 22} textAnchor="middle" className="bemf-term-tag is-com">B−</text>
          <circle cx={harness.com[0]} cy={harness.com[1]} r="3.4" fill="#94a3b8" stroke="#070a10" strokeWidth="1.3" />
        </svg>
      ) : null}

      <aside className={`bemf-scope-instrument ${toneClass}`} aria-label="Voltmeter and oscilloscope measuring line-to-line BEMF across phases A and B">
        <header className="bemf-scope-bezel-head">
          <span className="bemf-scope-brand">
            <i aria-hidden="true" />
            V<sub>AB</sub>
          </span>
          <span className="bemf-scope-pk">
            {feaRef ? `pk ${formatV(lineLinePeakV)}` : (feaLoading ? 'Solving…' : '—')}
          </span>
        </header>

        <div className="bemf-scope-dvm-main" aria-label="Digital voltmeter RMS readout">
          <output aria-live="off">{feaRef ? formatV(bemfV) : '—'}</output>
          <span>RMS</span>
        </div>

        <div className="bemf-scope-screen-wrap">
          {feaRef ? (
            <svg
              className="bemf-scope-crt"
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`Live oscilloscope waveform of V_AB line-to-line BEMF at ${Math.round(rpm)} rpm`}
            >
              {/* Over-bus danger zones above +Vdc and below -Vdc */}
              <rect x={left} y={top} width={right - left} height={Math.max(0, busYp - top)} className="bemf-crt-danger" />
              <rect x={left} y={busYn} width={right - left} height={Math.max(0, bottom - busYn)} className="bemf-crt-danger" />

              {/* Subtle graticule */}
              {[0.25, 0.5, 0.75].map((f) => (
                <line key={f} x1={left + (right - left) * f} y1={top} x2={left + (right - left) * f} y2={bottom} className="bemf-crt-grid" />
              ))}
              <line x1={left} y1={zeroY} x2={right} y2={zeroY} className="bemf-crt-zero" />

              {/* Reserve & DC Bus ceiling rails */}
              <line x1={left} y1={resYp} x2={right} y2={resYp} className="bemf-crt-reserve" />
              <line x1={left} y1={resYn} x2={right} y2={resYn} className="bemf-crt-reserve" />
              <line x1={left} y1={busYp} x2={right} y2={busYp} className="bemf-crt-limit" />
              <line x1={left} y1={busYn} x2={right} y2={busYn} className="bemf-crt-limit" />

              {/* Live scrolling V_AB trace */}
              <path d={tracePath} className={`bemf-crt-trace-glow ${toneClass}`} />
              <path d={tracePath} className={`bemf-crt-trace ${toneClass}`} />
              <circle cx={right} cy={headY} r="3.2" className={`bemf-crt-head ${toneClass}`} />

              {/* Minimal bus scale labels */}
              <text x={left - 5} y={busYp + 3} textAnchor="end" className="bemf-crt-tick is-limit">+{Math.round(dcBusV)}</text>
              <text x={left - 5} y={zeroY + 3} textAnchor="end" className="bemf-crt-tick">0</text>
              <text x={left - 5} y={busYn + 3} textAnchor="end" className="bemf-crt-tick is-limit">−{Math.round(dcBusV)}</text>
            </svg>
          ) : (
            <div className="bemf-scope-waiting">
              <span>{feaLoading ? 'Solving FEA…' : (feaError ?? 'Waiting for solve')}</span>
              {feaError && onRetryFea ? (
                <button type="button" className="bemf-scope-retry" onClick={onRetryFea}>Retry</button>
              ) : null}
            </div>
          )}
        </div>

        <footer className="bemf-scope-jacks">
          <div className="bemf-scope-jack-row">
            <span className="bemf-bnc-jack is-pos" ref={ch1JackRef} aria-hidden="true" />
            <strong>A (+)</strong>
          </div>
          <div className="bemf-scope-jack-row">
            <span className="bemf-bnc-jack is-com" ref={comJackRef} aria-hidden="true" />
            <strong>B (−)</strong>
          </div>
        </footer>
      </aside>
    </>
  );
};
