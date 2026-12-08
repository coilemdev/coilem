import React from 'react';
import { ClosedSurface3D } from './ClosedSurface3D';
import type { SurfaceBody } from './ClosedSurface3D';
import { countCrossings, planeDirections, sphereDirections, surfaceCrossings, traceChargeLines } from './fieldLines';
import type { CountingSurface, PointCharge } from './fieldLines';
import { FieldFrame, MetricBar, MetricGrid, PresetRow } from './foundationsShared';
import { oneOf, useLessonSessionState } from './lessonSession';
import { LessonChoices, LessonQuestion } from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import { StepLessonFrame, predictionHint, restartable } from './lab/StepLesson';
import type { LessonStep, StepLessonProps } from './lab/StepLesson';
import { EPSILON_0, enclosedFluxVm, pointChargeFieldVPerM } from './maxwellLab';

/**
 * Chapter 0.1 — Gauss's Law (Electric)
 * 4 concise steps:
 *   1. Open window & 1/r² thinning (Flux)
 *   2. Closed sphere invariance (E drops 1/r², Area grows r², Φ stays constant)
 *   3. Outside & Dipole sandbox (amber OUT vs blue IN balance = net Q_inside)
 *   4. Quick check + Law 1 card (∮ E · dA = Q / ε₀)
 */

const LESSON_ID = 'gauss-law';
const STEP_IDS = ['window', 'closed', 'net', 'check'] as const;
type StepId = typeof STEP_IDS[number];

const CHARGE_C = 1e-9;
const E_COLOR = 0xfbbf24;
const EXTENT_CM = 13;
const WINDOW_RADIUS_CM = 2;
const NEGATIVE_X_CM = 6;
const LINES_3D = 60;
const LINES_2D = 16;

const SINGLE: readonly PointCharge[] = [{ position: [0, 0, 0], charge: 1 }];
const PAIR: readonly PointCharge[] = [
  { position: [0, 0, 0], charge: 1 },
  { position: [NEGATIVE_X_CM, 0, 0], charge: -1 },
];

const bodiesFor = (charges: readonly PointCharge[]): SurfaceBody[] => charges.map((charge) => ({
  kind: 'charge', position: charge.position, sign: charge.charge > 0 ? 1 : -1, radius: 0.52,
}));

/** 2D cross-section of the same 3D field & Gaussian surface. */
function FieldSlice({ lines, charges, surface }: {
  lines: readonly Float32Array[];
  charges: readonly PointCharge[];
  surface: Extract<CountingSurface, { kind: 'sphere' }>;
}) {
  const scale = 15;
  const toX = (x: number) => 255 + x * scale;
  const toY = (y: number) => 180 - y * scale;
  const counts = countCrossings(surfaceCrossings(lines, surface));
  return (
    <svg
      className="units-primer-svg mx-svg-stage"
      viewBox="0 0 600 360"
      role="img"
      aria-label={`2D slice: ${counts.out} lines leave and ${counts.in} enter`}
    >
      {lines.map((line, index) => {
        const points: string[] = [];
        for (let at = 0; at < line.length; at += 3) {
          if (Math.abs(line[at]) > 40 || Math.abs(line[at + 1]) > 30) break;
          points.push(`${toX(line[at]).toFixed(1)},${toY(line[at + 1]).toFixed(1)}`);
        }
        const mid = Math.min(Math.floor(line.length / 3) - 1, 14) * 3;
        const angle = (Math.atan2(-(line[mid + 1] - line[mid - 2]), line[mid] - line[mid - 3]) * 180) / Math.PI;
        return (
          <g key={index}>
            <polyline className="maxwell-e-line is-through" fill="none" points={points.join(' ')} />
            <path
              className="maxwell-e-head is-through"
              transform={`translate(${toX(line[mid]).toFixed(1)} ${toY(line[mid + 1]).toFixed(1)}) rotate(${angle.toFixed(0)})`}
              d="M -5 -4 L 5 0 L -5 4 Z"
            />
          </g>
        );
      })}
      <circle className="maxwell-box" cx={toX(surface.center[0])} cy={toY(surface.center[1])} r={surface.radius * scale} />
      {charges.map((charge) => (
        <g key={charge.position.join()}>
          <circle
            className={charge.charge > 0 ? 'maxwell-charge' : 'maxwell-charge is-negative'}
            cx={toX(charge.position[0])}
            cy={toY(charge.position[1])}
            r="13"
          />
          <text className="maxwell-charge-sign" x={toX(charge.position[0])} y={toY(charge.position[1]) + 6} textAnchor="middle">
            {charge.charge > 0 ? '+' : '−'}
          </text>
        </g>
      ))}
      <text className="maxwell-count" x="300" y="344" textAnchor="middle">
        2D slice · {counts.out} out · {counts.in} in · net {counts.net}
      </text>
    </svg>
  );
}

const GaussElectricLab: React.FC<StepLessonProps & { onRestart: () => void }> = ({
  onBackToCatalog, onHeaderProgressChange, onRestart,
}) => {
  const [stepId, setStepId] = useLessonSessionState<StepId>(LESSON_ID, 'step', 'window', oneOf<StepId>(STEP_IDS));
  const [windowPrediction, setWindowPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'window', null, oneOf(['half', 'quarter', 'same']));
  const [windowMoved, setWindowMoved] = useLessonSessionState(LESSON_ID, 'windowMoved', false);
  const [closedPrediction, setClosedPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'closed', null, oneOf(['less', 'same', 'more']));
  const [closedResized, setClosedResized] = useLessonSessionState(LESSON_ID, 'closedResized', false);
  const [netPrediction, setNetPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'net', null, oneOf(['double', 'same', 'zero']));
  const [exploredNet, setExploredNet] = useLessonSessionState(LESSON_ID, 'exploredNet', false);
  const [checkAnswer, setCheckAnswer] = useLessonSessionState<string | null>(LESSON_ID, 'check', null, oneOf(['one', 'two', 'four']));

  const [windowDistanceCm, setWindowDistanceCm] = React.useState(3);
  const [radiusCm, setRadiusCm] = React.useState(3);
  const [netScene, setNetScene] = React.useState<'single' | 'dipole'>('dipole');
  const [netCenterCm, setNetCenterCm] = React.useState(3);
  const [netRadiusCm, setNetRadiusCm] = React.useState(6);
  const [unavailable, setUnavailable] = React.useState(false);

  const windowLines = React.useMemo(() => traceChargeLines(SINGLE, sphereDirections(150), { maxRadius: 30 }), []);
  const singleLines = React.useMemo(() => traceChargeLines(SINGLE, sphereDirections(LINES_3D), { maxRadius: 40 }), []);
  const singleSlice = React.useMemo(() => traceChargeLines(SINGLE, planeDirections(LINES_2D), { maxRadius: 40 }), []);
  const pairLines = React.useMemo(() => traceChargeLines(PAIR, sphereDirections(LINES_3D)), []);
  const pairSlice = React.useMemo(() => traceChargeLines(PAIR, planeDirections(LINES_2D)), []);

  const windowSurface = React.useMemo<CountingSurface>(() => ({ kind: 'disc', x: windowDistanceCm, radius: WINDOW_RADIUS_CM }), [windowDistanceCm]);
  const windowCrossings = React.useMemo(() => surfaceCrossings(windowLines, windowSurface), [windowLines, windowSurface]);
  const windowShare = (1 - windowDistanceCm / Math.hypot(windowDistanceCm, WINDOW_RADIUS_CM)) / 2;
  const baseShare = (1 - 3 / Math.hypot(3, WINDOW_RADIUS_CM)) / 2;
  const eAtWindow = pointChargeFieldVPerM(CHARGE_C, windowDistanceCm / 100);
  const eAtBase = pointChargeFieldVPerM(CHARGE_C, 0.03);

  const onNet = stepId === 'net';
  const ball = React.useMemo(() => ({
    kind: 'sphere' as const,
    center: [onNet ? netCenterCm : 0, 0, 0] as [number, number, number],
    radius: onNet ? netRadiusCm : radiusCm,
  }), [onNet, netCenterCm, netRadiusCm, radiusCm]);

  const charges = onNet && netScene === 'dipole' ? PAIR : SINGLE;
  const lines = onNet && netScene === 'dipole' ? pairLines : singleLines;
  const sliceLines = onNet && netScene === 'dipole' ? pairSlice : singleSlice;
  const crossings = React.useMemo(() => surfaceCrossings(lines, ball), [lines, ball]);
  const counts = countCrossings(crossings);
  const inside = charges.filter((charge) => Math.hypot(charge.position[0] - ball.center[0]) < ball.radius);
  const chargeInside = inside.reduce((sum, charge) => sum + charge.charge, 0);
  const chargeLabel = chargeInside === 0 ? '0 nC' : `${chargeInside > 0 ? '+' : '−'}${Math.abs(chargeInside)} nC`;
  const fluxVm = enclosedFluxVm(chargeInside * CHARGE_C);

  const eAtSphere = pointChargeFieldVPerM(CHARGE_C, radiusCm / 100);
  const eAtMinSphere = pointChargeFieldVPerM(CHARGE_C, 0.02);
  const sphereAreaM2 = 4 * Math.PI * (radiusCm / 100) ** 2;
  const maxAreaM2 = 4 * Math.PI * 0.1 ** 2;

  const surfaceView = (revealed: boolean, title: string) => (
    <FieldFrame
      title={title}
      layers={false}
      defaultView="3d"
      status={revealed ? `Enclosed: ${chargeLabel} · Net ${counts.net} lines` : 'Pick a prediction to count'}
      note="2D cross-section of the same field and emerald counting boundary"
      threeDNote="Amber dots leave · Blue dots enter · Drag to orbit"
      threeD={unavailable ? undefined : (
        <ClosedSurface3D
          lines={lines}
          lineColor={E_COLOR}
          bodies={bodiesFor(charges)}
          surface={ball}
          crossings={revealed ? crossings : []}
          extent={EXTENT_CM}
          label={`Electric field lines and emerald closed surface: ${counts.out} leave, ${counts.in} enter`}
          onUnavailable={() => setUnavailable(true)}
        />
      )}
    >
      {() => <FieldSlice lines={sliceLines} charges={charges} surface={ball} />}
    </FieldFrame>
  );

  const steps: LessonStep[] = [
    {
      id: 'window',
      label: 'Flux',
      shortLabel: 'Flux',
      title: 'Count field through a window',
      detail: 'Flux is how many field lines pierce a surface. Move the window away and watch them spread.',
      question: 'Move the window twice as far from the charge. The lines through it become…',
      done: windowPrediction !== null && windowMoved,
      hint: predictionHint(windowPrediction, 'quarter', windowMoved, {
        predict: 'Pick 1–3 above, then slide the window away.',
        tryIt: 'Move the window to 6 cm (2× distance) to verify.',
        explain: 'Area on a sphere grows as r², so field lines thin out by 1/r². Twice as far catches ¼ the flux.',
      }),
      verdict: windowPrediction !== null && windowMoved ? {
        title: windowPrediction === 'quarter' ? 'Predicted ✓: inverse-square law' : '¼ as many at 2× distance',
        detail: 'Same lines spread over 4× the spherical area, so E and window flux both drop by 4×.',
        tone: windowPrediction === 'quarter' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['half', 'quarter', 'same'] as const;
        if (ids[idx]) setWindowPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: windowPrediction === null ? 'predict' : !windowMoved ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: window at 2× distance',
            status: windowPrediction !== null ? 'done' : 'active',
            summary: windowPrediction === 'quarter' ? 'Quarter (1/4) ✓' : windowPrediction === 'half' ? 'Half (1/2)' : windowPrediction === 'same' ? 'The same' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Move the window twice as far from the charge. The lines through it become…</LessonQuestion>
                <LessonChoices
                  label="Window prediction"
                  value={windowPrediction}
                  onChange={setWindowPrediction}
                  correctId={windowMoved ? 'quarter' : undefined}
                  options={[
                    { id: 'half', label: 'Half as many' },
                    { id: 'quarter', label: 'A quarter as many' },
                    { id: 'same', label: 'The same' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Slide the window away',
            status: windowMoved ? 'done' : windowPrediction !== null ? 'active' : 'locked',
            summary: `r = ${windowDistanceCm} cm · ${windowCrossings.length} lines`,
            content: (
              <section className="mx-controls-card" aria-label="Window controls">
                <div className="mx-controls-head">
                  <span>Window distance</span>
                  <strong>{windowDistanceCm} cm</strong>
                </div>
                <PresetRow
                  label="Distance presets"
                  options={[
                    { id: '3', label: '3 cm (1×)', active: windowDistanceCm === 3, onClick: () => { setWindowDistanceCm(3); setWindowMoved(true); } },
                    { id: '6', label: '6 cm (2×)', active: windowDistanceCm === 6, onClick: () => { setWindowDistanceCm(6); setWindowMoved(true); } },
                    { id: '12', label: '12 cm (4×)', active: windowDistanceCm === 12, onClick: () => { setWindowDistanceCm(12); setWindowMoved(true); } },
                  ]}
                />
                <Slider
                  label="Distance r"
                  unit="cm"
                  digits={0}
                  value={windowDistanceCm}
                  min={3}
                  max={12}
                  step={1}
                  onChange={(v) => { setWindowDistanceCm(v); setWindowMoved(true); }}
                />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Why flux falls as 1/r²',
            status: windowPrediction !== null && windowMoved ? 'done' : 'locked',
            summary: windowMoved ? '2× distance → 4× sphere → ¼ lines' : undefined,
            content: (
              <div className={`mx-verdict is-${windowPrediction === 'quarter' ? 'good' : 'warn'}`} role="status">
                <strong>{windowPrediction === 'quarter' ? 'Predicted ✓: lines drop to 1/4 at 2× distance' : 'Lines drop to 1/4 at 2× distance'}</strong>
                <span>The same lines spread over 4× the sphere area (4πr²), so a fixed window catches a quarter as much flux.</span>
              </div>
            ),
          },
        ],
      },
      stageLabel: 'Point Charge (+1 nC) · Open Window',
      stageHint: 'Amber dots = field lines piercing window',
      stage: unavailable ? (
        <p className="lesson-lab-note">WebGL is off. Readouts on the right stay live.</p>
      ) : (
        <ClosedSurface3D
          lines={windowLines}
          lineColor={E_COLOR}
          fine
          bodies={bodiesFor(SINGLE)}
          surface={windowSurface}
          crossings={windowPrediction === null ? [] : windowCrossings}
          extent={EXTENT_CM}
          label={`Charge and window ${windowDistanceCm} cm away with ${windowCrossings.length} lines through it`}
          onUnavailable={() => setUnavailable(true)}
        />
      ),
      inspectTitle: 'Open Window Flux',
      inspectSummary: 'Lines thin out over a growing sphere.',
      inspect: (
        <MetricGrid
          title="Live Window Readout"
          badge={`r = ${windowDistanceCm} cm`}
          items={[
            { label: 'Lines hit', value: String(windowCrossings.length), tone: 'amber' },
            { label: 'Field |E|', value: `${eAtWindow.toFixed(0)} V/m` },
            { label: 'Flux Φ', value: `${(enclosedFluxVm(CHARGE_C) * windowShare).toFixed(1)} V·m`, tone: 'emerald' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Field strength |E|" sublabel={windowPrediction !== null ? '∝ 1/r²' : undefined} valueText={`${Math.round((eAtWindow / eAtBase) * 100)}%`} fraction={eAtWindow / eAtBase} tone="amber" />
            <MetricBar label="Flux caught Φ" valueText={`${Math.round((windowShare / baseShare) * 100)}%`} fraction={windowShare / baseShare} tone="emerald" />
          </div>
        </MetricGrid>
      ),
      equation: {
        label: 'Flux definition',
        formula: 'Φ_E = E · A',
        note: 'Dense lines mean stronger E; flux counts total lines crossing area A.',
      },
    },
    {
      id: 'closed',
      label: 'Closed surface',
      shortLabel: 'Closed',
      title: 'Wrap the whole charge',
      detail: 'Close the window into a full 3D sphere. Every line leaving the charge must now pierce it.',
      question: 'Make the closed sphere 3× wider. Total flux leaving it is…',
      done: closedPrediction !== null && closedResized,
      hint: predictionHint(closedPrediction, 'same', closedResized, {
        predict: 'Pick 1–3 above, then resize the sphere.',
        tryIt: 'Resize the sphere to 6 cm or 9 cm and watch E × Area.',
        explain: 'E falls as 1/r² while sphere area grows as r², so the two cancel identically. Flux = Q / ε₀.',
      }),
      verdict: closedPrediction !== null && closedResized ? {
        title: closedPrediction === 'same' ? 'Predicted ✓: size cancels out' : 'Exact same flux at every radius',
        detail: '1/r² field thinning × r² surface growth = constant 113 V·m.',
        tone: closedPrediction === 'same' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['less', 'same', 'more'] as const;
        if (ids[idx]) setClosedPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: closedPrediction === null ? 'predict' : !closedResized ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: 3× wider closed sphere',
            status: closedPrediction !== null ? 'done' : 'active',
            summary: closedPrediction === 'same' ? 'The exact same ✓' : closedPrediction === 'less' ? 'Less flux' : closedPrediction === 'more' ? 'More flux' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Make the closed sphere 3× wider. Total flux leaving it is…</LessonQuestion>
                <LessonChoices
                  label="Closed surface prediction"
                  value={closedPrediction}
                  onChange={setClosedPrediction}
                  correctId={closedResized ? 'same' : undefined}
                  options={[
                    { id: 'less', label: 'Less: the field is weaker out there' },
                    { id: 'same', label: 'The exact same' },
                    { id: 'more', label: 'More: the surface is much bigger' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Resize the closed sphere',
            status: closedResized ? 'done' : closedPrediction !== null ? 'active' : 'locked',
            summary: `r = ${radiusCm} cm · Φ = ${enclosedFluxVm(CHARGE_C).toFixed(0)} V·m`,
            content: (
              <section className="mx-controls-card" aria-label="Sphere radius controls">
                <div className="mx-controls-head">
                  <span>Sphere radius</span>
                  <strong>{radiusCm} cm</strong>
                </div>
                <PresetRow
                  label="Radius presets"
                  options={[
                    { id: '3', label: '3 cm (1×)', active: radiusCm === 3, onClick: () => { setRadiusCm(3); setClosedResized(true); } },
                    { id: '6', label: '6 cm (2×)', active: radiusCm === 6, onClick: () => { setRadiusCm(6); setClosedResized(true); } },
                    { id: '9', label: '9 cm (3×)', active: radiusCm === 9, onClick: () => { setRadiusCm(9); setClosedResized(true); } },
                  ]}
                />
                <Slider
                  label="Radius r"
                  unit="cm"
                  digits={0}
                  value={radiusCm}
                  min={2}
                  max={10}
                  step={1}
                  onChange={(v) => { setRadiusCm(v); setClosedResized(true); }}
                />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Why radius cancels out',
            status: closedPrediction !== null && closedResized ? 'done' : 'locked',
            summary: closedResized ? '1/r² × r² = constant 113 V·m' : undefined,
            content: (
              <div className={`mx-verdict is-${closedPrediction === 'same' ? 'good' : 'warn'}`} role="status">
                <strong>{closedPrediction === 'same' ? 'Predicted ✓: size cancels out' : 'Exact same flux at every radius'}</strong>
                <span>1/r² field thinning × r² surface growth = constant 113 V·m (Q / ε₀).</span>
              </div>
            ),
          },
        ],
      },
      stage: surfaceView(closedPrediction !== null, 'Closed Sphere · +1 nC Inside'),
      inspectTitle: closedPrediction !== null ? 'Exact Cancellation' : 'Closed Sphere Readout',
      inspectSummary: closedPrediction !== null
        ? 'Weaker field × bigger area = constant flux.'
        : 'Predict how total flux changes when the sphere grows 3×.',
      inspect: (
        <MetricGrid
          title="Surface Balance"
          badge={closedPrediction !== null ? `r = ${radiusCm} cm` : 'Predict first'}
          items={[
            { label: 'Lines out', value: closedPrediction !== null ? String(counts.out) : '?', tone: 'amber' },
            { label: 'Flux Φ = E·A', value: closedPrediction !== null ? `${enclosedFluxVm(CHARGE_C).toFixed(0)} V·m` : '?', tone: 'emerald' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Field |E| at wall" sublabel={closedPrediction !== null ? '∝ 1/r²' : undefined} valueText={closedPrediction !== null ? `${eAtSphere.toFixed(0)} V/m` : '?'} fraction={closedPrediction !== null ? eAtSphere / eAtMinSphere : 0} tone="amber" />
            <MetricBar label="Wall area 4πr²" sublabel={closedPrediction !== null ? '∝ r²' : undefined} valueText={closedPrediction !== null ? `${(sphereAreaM2 * 1e4).toFixed(0)} cm²` : '?'} fraction={closedPrediction !== null ? sphereAreaM2 / maxAreaM2 : 0} tone="blue" />
            <MetricBar label="Product E × Area" sublabel={closedPrediction !== null ? 'Invariant!' : undefined} valueText={closedPrediction !== null ? '113 V·m' : '?'} fraction={closedPrediction !== null ? 1 : 0} tone="emerald" />
          </div>
        </MetricGrid>
      ),
      equation: closedPrediction !== null ? {
        label: 'Gauss’s Law (Electric)',
        formula: '∮ E · dA = Q_in / ε₀',
        note: 'Radius cancels out completely, so any closed shape gives the exact same flux.',
      } : undefined,
    },
    {
      id: 'net',
      label: 'Net charge',
      shortLabel: 'Net Q',
      title: 'Outside charges & dipoles',
      detail: 'Lines start on + and end on −. Move the surface off a charge, or wrap both.',
      question: 'A closed surface wraps both +1 nC and −1 nC. Its net outward flux is…',
      done: netPrediction !== null && exploredNet,
      hint: predictionHint(netPrediction, 'zero', exploredNet, {
        predict: 'Pick 1–3 above, then test each preset.',
        tryIt: 'Click “Outside” or “Wrap both” to watch amber OUT and blue IN dots cancel.',
        explain: 'Every line leaving + ends on − (or exits after entering). Net flux counts only net charge inside: +1 − 1 = 0.',
      }),
      verdict: netPrediction !== null && exploredNet ? {
        title: netPrediction === 'zero' ? 'Predicted ✓: net flux = 0' : 'Amber out = blue in → net 0',
        detail: 'A closed surface ignores outside charges and cancels equal + / − pairs inside.',
        tone: netPrediction === 'zero' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['double', 'same', 'zero'] as const;
        if (ids[idx]) setNetPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: netPrediction === null ? 'predict' : !exploredNet ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: +1 nC & −1 nC inside',
            status: netPrediction !== null ? 'done' : 'active',
            summary: netPrediction === 'zero' ? 'Zero (cancels) ✓' : netPrediction === 'double' ? 'Double' : netPrediction === 'same' ? 'Same as one' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">A closed surface wraps both +1 nC and −1 nC. Its net outward flux is…</LessonQuestion>
                <LessonChoices
                  label="Net charge prediction"
                  value={netPrediction}
                  onChange={setNetPrediction}
                  correctId={exploredNet ? 'zero' : undefined}
                  options={[
                    { id: 'double', label: 'Double: two charges inside' },
                    { id: 'same', label: 'Same as one charge' },
                    { id: 'zero', label: 'Zero: out and in cancel' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Test charge & surface presets',
            status: exploredNet ? 'done' : netPrediction !== null ? 'active' : 'locked',
            summary: `${chargeLabel} inside · ${fluxVm < 0 ? '−' : ''}${Math.abs(fluxVm).toFixed(0)} V·m`,
            content: (
              <section className="mx-controls-card" aria-label="Surface placement presets">
                <div className="mx-controls-head">
                  <span>Test configurations</span>
                  <strong>{chargeLabel} inside</strong>
                </div>
                <PresetRow
                  label="Charge configurations"
                  options={[
                    {
                      id: 'both',
                      label: 'Wrap + & −',
                      active: netScene === 'dipole' && inside.length === 2,
                      onClick: () => { setNetScene('dipole'); setNetCenterCm(3); setNetRadiusCm(6); setExploredNet(true); },
                    },
                    {
                      id: 'outside',
                      label: 'Beside + (0)',
                      active: netScene === 'single' && inside.length === 0,
                      onClick: () => { setNetScene('single'); setNetCenterCm(7); setNetRadiusCm(3); setExploredNet(true); },
                    },
                    {
                      id: 'only-pos',
                      label: 'Only +',
                      active: netScene === 'dipole' && chargeInside === 1,
                      onClick: () => { setNetScene('dipole'); setNetCenterCm(0); setNetRadiusCm(3); setExploredNet(true); },
                    },
                    {
                      id: 'only-neg',
                      label: 'Only −',
                      active: netScene === 'dipole' && chargeInside === -1,
                      onClick: () => { setNetScene('dipole'); setNetCenterCm(6); setNetRadiusCm(3); setExploredNet(true); },
                    },
                  ]}
                />
                <Slider label="Surface center X" unit="cm" digits={0} value={netCenterCm} min={-2} max={9} step={1} onChange={(v) => { setNetCenterCm(v); setExploredNet(true); }} />
                <Slider label="Surface radius" unit="cm" digits={0} value={netRadiusCm} min={2} max={8} step={1} onChange={(v) => { setNetRadiusCm(v); setExploredNet(true); }} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Out vs. in balance',
            status: netPrediction !== null && exploredNet ? 'done' : 'locked',
            summary: exploredNet ? 'Net flux = net charge inside' : undefined,
            content: (
              <div className={`mx-verdict is-${netPrediction === 'zero' ? 'good' : 'warn'}`} role="status">
                <strong>{netPrediction === 'zero' ? 'Predicted ✓: net flux = 0' : 'Amber out = blue in → net 0'}</strong>
                <span>Closed surfaces ignore outside charges and cancel equal + / − pairs inside.</span>
              </div>
            ),
          },
        ],
      },
      stage: surfaceView(netPrediction !== null, netScene === 'dipole' ? 'Electric Dipole (+1 nC, −1 nC)' : 'Single Charge (+1 nC) · Offset Surface'),
      inspectTitle: netPrediction !== null ? 'Out vs. In Balance' : 'Dipole Surface Readout',
      inspectSummary: netPrediction !== null
        ? 'Closed surfaces count only net sources inside.'
        : 'Predict the net outward flux when +1 nC and −1 nC sit inside.',
      inspect: (
        <MetricGrid
          title="Crossing Counter"
          badge={netPrediction !== null ? chargeLabel : 'Predict first'}
          items={[
            { label: 'Out (amber)', value: netPrediction !== null ? `+${counts.out}` : '?', tone: 'amber' },
            { label: 'In (blue)', value: netPrediction !== null ? `−${counts.in}` : '?', tone: 'blue' },
            { label: 'Net flux', value: netPrediction !== null ? `${fluxVm < 0 ? '−' : ''}${Math.abs(fluxVm).toFixed(0)} V·m` : '?', tone: chargeInside === 0 ? 'emerald' : 'amber' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Leaving (amber dots)" valueText={netPrediction !== null ? String(counts.out) : '?'} fraction={netPrediction !== null ? counts.out / LINES_3D : 0} tone="amber" />
            <MetricBar label="Entering (blue dots)" valueText={netPrediction !== null ? String(counts.in) : '?'} fraction={netPrediction !== null ? counts.in / LINES_3D : 0} tone="blue" />
          </div>
        </MetricGrid>
      ),
      equation: netPrediction !== null ? {
        label: 'Net Enclosed Charge',
        formula: `Q_in = ${chargeLabel} → Φ = ${fluxVm < 0 ? '−' : ''}${Math.abs(fluxVm).toFixed(0)} V·m`,
        note: 'Outside lines enter once and exit once (+1 − 1 = 0).',
      } : undefined,
    },
    {
      id: 'check',
      label: 'Check',
      shortLabel: 'Check',
      title: 'Lock in Gauss’s Law',
      detail: 'Electric flux out of any closed surface equals net enclosed charge divided by ε₀.',
      question: 'A box holds +3 nC and −1 nC. If 1 nC gives 113 V·m, total flux out is…',
      done: checkAnswer === 'two',
      hint: checkAnswer === null
        ? { text: 'Find the net charge inside first (+3 − 1).' }
        : checkAnswer === 'two'
          ? { text: 'Spot on! Net charge is +2 nC → 2 × 113 = 226 V·m, regardless of box shape.', tone: 'good' }
          : { text: 'Only net charge counts: +3 nC − 1 nC = +2 nC.', tone: 'bad' },
      onQuickKey: (idx) => {
        const ids = ['one', 'two', 'four'] as const;
        if (ids[idx]) setCheckAnswer(ids[idx]);
      },
      accordion: {
        recommendedId: checkAnswer === 'two' ? 'result' : 'check',
        items: [
          {
            id: 'check',
            label: 'Check: net flux from +3 & −1 nC',
            status: checkAnswer === 'two' ? 'done' : 'active',
            summary: checkAnswer === 'two' ? '226 V·m (+2 nC) ✓' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Check">A box holds +3 nC and −1 nC. If 1 nC gives 113 V·m, total flux out is…</LessonQuestion>
                <LessonChoices
                  label="Flux answer"
                  value={checkAnswer}
                  onChange={setCheckAnswer}
                  correctId="two"
                  options={[
                    { id: 'one', label: '113 V·m' },
                    { id: 'two', label: '226 V·m' },
                    { id: 'four', label: '452 V·m' },
                  ]}
                />
                {checkAnswer && checkAnswer !== 'two' ? (
                  <div className="mx-verdict is-warn" role="status">
                    <strong>Find net charge inside first</strong>
                    <span>+3 nC − 1 nC = +2 nC → multiply 113 V·m by 2.</span>
                  </div>
                ) : null}
              </>
            ),
          },
          {
            id: 'result',
            label: 'Law 1 takeaway',
            status: checkAnswer === 'two' ? 'done' : 'locked',
            summary: checkAnswer === 'two' ? '∮ E · dA = Q_net / ε₀' : undefined,
            content: (
              <div className="mx-verdict is-good" role="status">
                <strong>Spot on ✓: 226 V·m</strong>
                <span>Net charge is +2 nC → 2 × 113 = 226 V·m, regardless of box shape.</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Law 1 of 4 · Gauss’s Law (Electric)',
      stage: (
        <ol className="maxwell-laws is-single" aria-label="Gauss's law">
          <li className="is-kept">
            <strong>1. Gauss’s Law (Electric)</strong>
            <span>Electric flux out of any closed surface counts the net charge inside. Electric field lines begin on + and end on −.</span>
            <em>∮ E · dA = Q ÷ ε₀</em>
            <small>ε₀ = {EPSILON_0.toExponential(2)} F/m · permittivity of free space</small>
          </li>
          <li className="is-note">
            <span>Next up: wrap the exact same closed surface around a magnet. Spoiler: it will always read zero.</span>
          </li>
        </ol>
      ),
      inspectTitle: 'Law 1 Mastered',
      inspectSummary: 'Flux = lines piercing a surface; closed flux counts net charge.',
      inspect: (
        <MetricGrid
          title="Worked Check"
          badge="Q_net = +2 nC"
          items={[
            { label: '+3 nC', value: '+339 V·m', tone: 'red' },
            { label: '−1 nC', value: '−113 V·m', tone: 'blue' },
            { label: 'Net Φ', value: checkAnswer === 'two' ? '226 V·m ✓' : '?', tone: 'emerald' },
          ]}
        />
      ),
    },
  ];

  return (
    <StepLessonFrame
      lessonId={LESSON_ID}
      eyebrow="Chapter 0 · 0.1"
      title="Gauss's Law"
      steps={steps}
      stepId={stepId}
      onStep={(id) => setStepId(id as StepId)}
      inspectTitle="Charge makes E"
      inspectSummary="Closed-surface flux counts net charge inside."
      motorTakeaway="Flux (field × area) is the currency of electric motors. In Chapter 1 we count magnetic flux Φ across every stator tooth."
      terms={[
        { term: 'Electric field, E', definition: 'Force per unit charge (V/m). Dense lines mean stronger field.' },
        { term: 'Flux, Φ', definition: 'Total field piercing a surface (E × area, in V·m).' },
        { term: 'Closed surface', definition: 'Any sealed 3D boundary (like a balloon) with no holes.' },
        { term: 'ε₀', definition: 'Permittivity of free space, 8.85 × 10⁻¹² F/m.' },
      ]}
      next={{ href: '/tutorials/magnetic-gauss-law', label: 'No Magnetic Charge' }}
      onBackToCatalog={onBackToCatalog}
      onRestart={onRestart}
      onHeaderProgressChange={onHeaderProgressChange}
    />
  );
};

export const LearningLessonGaussElectric = restartable(LESSON_ID, GaussElectricLab);
