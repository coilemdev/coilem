import React from 'react';
import { ClosedSurface3D } from './ClosedSurface3D';
import type { SurfaceBody } from './ClosedSurface3D';
import { countCrossings, magnetLoops, surfaceCrossings } from './fieldLines';
import type { CountingSurface } from './fieldLines';
import type { FieldMesh } from './fieldProbe';
import { FieldTools } from './FieldTools';
import type { FieldProbeReading } from './FieldTools';
import { FieldFrame, MetricBar, MetricGrid, PresetRow, ProbeReadoutCard, boxSideFluxes, signed, useSolve } from './foundationsShared';
import type { BoxSides } from './foundationsShared';
import { oneOf, useLessonSessionState } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type { FollowFluxFieldData } from './lessonSolveTypes';
import { LessonChoices, LessonQuestion } from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import { StepLessonFrame, predictionHint, restartable } from './lab/StepLesson';
import type { LessonStep, StepLessonProps } from './lab/StepLesson';
import { MeshViewer } from './MeshViewer';
import { formatFlux } from './unitsLab';

/**
 * Chapter 0.2 — No Magnetic Charge (Gauss's Law for Magnetism)
 * 4 concise steps with live 3D Gaussian surface + real 2D Magneto2D FEA + 60fps hover probe:
 *   1. Closed loops (follow a line through the magnet)
 *   2. Trap a pole (emerald box over N pole → 4-side FEA flux cancels to exact 0.0 µWb)
 *   3. Cut the magnet (saw in half → two complete N/S magnets, still 0.0 µWb everywhere)
 *   4. Quick check (rotor magnet + Law 1 vs Law 2 side by side)
 */

const LESSON_ID = 'magnetic-gauss-law';
const STEP_IDS = ['loops', 'surface', 'cut', 'check'] as const;
type StepId = typeof STEP_IDS[number];

const B_COLOR = 0xe2e8f0;
const MAGNET_LENGTH_MM = 36;
const MAGNET_RADIUS_MM = 6;
const EXTENT_MM = 46;
const MAGNET_BODY: readonly SurfaceBody[] = [{ kind: 'magnet', length: MAGNET_LENGTH_MM, radius: MAGNET_RADIUS_MM }];
const PAIR_CENTER_MM = 20;
const PAIR_EXTENT_MM = 74;
const PAIR_BODIES: readonly SurfaceBody[] = [
  { kind: 'magnet', length: MAGNET_LENGTH_MM, radius: MAGNET_RADIUS_MM, centerX: -PAIR_CENTER_MM },
  { kind: 'magnet', length: MAGNET_LENGTH_MM, radius: MAGNET_RADIUS_MM, centerX: PAIR_CENTER_MM },
];

const meshOf = (data: FollowFluxFieldData | null): FieldMesh | null => (
  data?.az_nodal ? { nodes: data.nodes_mm, triangles: data.triangles, az: data.az_nodal } : null
);

const NOOP_GATE: readonly [[number, number], [number, number]] = [[0, 0], [0, 0]];

function BoxOnSolve({
  data, error, poles, boxX, half, sides, view, onProbeChange,
}: {
  data: FollowFluxFieldData | null;
  error: string | null;
  poles: ReadonlyArray<{ xMm: number; pole: 'N' | 'S' }>;
  boxX: number;
  half: number;
  sides: BoxSides | null;
  view: { showFluxDensity: boolean; showMesh: boolean; zoomSlot: HTMLDivElement | null };
  onProbeChange: (reading: FieldProbeReading | null) => void;
}) {
  const mesh = React.useMemo(() => meshOf(data), [data]);

  if (!data) return <p className="coil-field-view-empty">{error ?? 'Solving real 2D FEA…'}</p>;
  return (
    <MeshViewer
      meshData={data}
      embedded
      compactEmbedded
      toolbarMode="zoom-only"
      zoomControlsSlot={view.zoomSlot}
      showMeshEdges={view.showMesh}
      showFieldIntensity={view.showFluxDensity}
      smoothFieldIntensity
      fieldLinesVisible
      animateFieldArrows
      viewportPanEnabled={false}
      pointLabels={[
        ...poles.map((pole) => ({ xMm: pole.xMm, yMm: 0, label: pole.pole, tone: pole.pole === 'N' ? 'north' as const : 'south' as const })),
        ...(sides ? [
          { xMm: boxX + half + 9, yMm: 7, label: signed(sides.right, formatFlux), tone: 'neutral' as const },
          { xMm: boxX - half - 9, yMm: 7, label: signed(sides.left, formatFlux), tone: 'neutral' as const },
          { xMm: boxX, yMm: half + 4, label: signed(sides.top, formatFlux), tone: 'neutral' as const },
          { xMm: boxX, yMm: -half - 4, label: signed(sides.bottom, formatFlux), tone: 'neutral' as const },
        ] : []),
      ]}
      modelOverlay={(
        <>
          {sides ? <rect className="maxwell-overlay-box" x={boxX - half} y={-half} width={half * 2} height={half * 2} /> : null}
          {mesh ? (
            <FieldTools
              tool="probe"
              mesh={mesh}
              bounds={{ xMin: -48, xMax: 48, yMin: -32, yMax: 32 }}
              lines={[]}
              onTrace={() => undefined}
              gate={NOOP_GATE}
              onGateChange={() => undefined}
              onProbeChange={onProbeChange}
            />
          ) : null}
        </>
      )}
    />
  );
}

function SidesBarCard({ sides, counts }: { sides: BoxSides | null; counts: { out: number; in: number; net: number } }) {
  const maxSide = sides
    ? Math.max(1e-7, Math.abs(sides.right), Math.abs(sides.left), Math.abs(sides.top), Math.abs(sides.bottom))
    : 1;
  return (
    <MetricGrid
      title="Closed-Surface Flux Balance"
      badge="10 mm depth"
      items={[
        { label: '3D Out', value: `+${counts.out}`, tone: 'amber' },
        { label: '3D In', value: `−${counts.in}`, tone: 'blue' },
        { label: 'Net Φ', value: '0.0 µWb', tone: 'emerald' },
      ]}
    >
      {sides ? (
        <div className="mx-bar-stack">
          <MetricBar label="Right wall" valueText={signed(sides.right, formatFlux)} fraction={Math.abs(sides.right) / maxSide} tone={sides.right >= 0 ? 'amber' : 'blue'} />
          <MetricBar label="Left wall" valueText={signed(sides.left, formatFlux)} fraction={Math.abs(sides.left) / maxSide} tone={sides.left >= 0 ? 'amber' : 'blue'} />
          <MetricBar label="Top + Bottom" valueText={signed(sides.top + sides.bottom, formatFlux)} fraction={Math.abs(sides.top + sides.bottom) / maxSide} tone={(sides.top + sides.bottom) >= 0 ? 'amber' : 'blue'} />
          <MetricBar label="Total out (sum)" sublabel="exact zero" valueText={formatFlux(Math.abs(sides.net) < 1e-12 ? 0 : sides.net)} fraction={0.02} tone="emerald" />
        </div>
      ) : (
        <p className="mx-micro-note">Loading real 2D FEA side fluxes…</p>
      )}
    </MetricGrid>
  );
}

const GaussMagneticLab: React.FC<StepLessonProps & { onRestart: () => void }> = ({
  onBackToCatalog, onHeaderProgressChange, onRestart,
}) => {
  const solveClient = useLessonSolveClient();
  const [stepId, setStepId] = useLessonSessionState<StepId>(LESSON_ID, 'step', 'loops', oneOf<StepId>(STEP_IDS));
  const [loopPrediction, setLoopPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'loops', null, oneOf(['ends', 'loop', 'forever']));
  const [surfacePrediction, setSurfacePrediction] = useLessonSessionState<string | null>(LESSON_ID, 'surface', null, oneOf(['out', 'zero', 'in']));
  const [surfaceMoved, setSurfaceMoved] = useLessonSessionState(LESSON_ID, 'surfaceMoved', false);
  const [cutPrediction, setCutPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'cut', null, oneOf(['lone', 'two', 'dead']));
  const [cutMoved, setCutMoved] = useLessonSessionState(LESSON_ID, 'cutMoved', false);
  const [checkAnswer, setCheckAnswer] = useLessonSessionState<string | null>(LESSON_ID, 'check', null, oneOf(['pole', 'zero', 'steel']));

  const [centerMm, setCenterMm] = React.useState(18);
  const [radiusMm, setRadiusMm] = React.useState(10);
  const [cutCenterMm, setCutCenterMm] = React.useState(-8);
  const [cutHalfMm, setCutHalfMm] = React.useState(8);
  const [unavailable, setUnavailable] = React.useState(false);
  const [stageView, setStageView] = React.useState<'2d' | '3d'>('3d');
  const [probeReading, setProbeReading] = React.useState<FieldProbeReading | null>(null);
  const isWeb = Boolean(solveClient.inputGrid);

  const loops = React.useMemo(() => magnetLoops({ length: MAGNET_LENGTH_MM, radius: MAGNET_RADIUS_MM, seeds: [0.5, 0.64, 0.76, 0.86], copies: 8 }), []);
  const ball = React.useMemo<CountingSurface>(() => ({ kind: 'sphere', center: [centerMm, 0, 0], radius: radiusMm }), [centerMm, radiusMm]);
  const crossings = React.useMemo(() => surfaceCrossings(loops, ball), [loops, ball]);
  const counts = countCrossings(crossings);

  const pairLoops = React.useMemo(() => magnetLoops({
    length: MAGNET_LENGTH_MM, radius: MAGNET_RADIUS_MM, centers: [-PAIR_CENTER_MM, PAIR_CENTER_MM], seeds: [0.7, 0.8, 0.88, 0.94, 0.97], copies: 8,
  }), []);
  const cutBall = React.useMemo<CountingSurface>(() => ({ kind: 'sphere', center: [cutCenterMm, 0, 0], radius: cutHalfMm }), [cutCenterMm, cutHalfMm]);
  const cutCrossings = React.useMemo(() => surfaceCrossings(pairLoops, cutBall), [pairLoops, cutBall]);
  const cutCounts = countCrossings(cutCrossings);

  // Prefetch single magnet on Step 1 & pair when entering Cut on desktop; on web
  // wait until the learner opens 2D FEA or submits their prediction so background
  // prefetches never consume anonymous solves before interaction.
  const magnet = useSolve<FollowFluxFieldData>(
    !isWeb || stageView === '2d' || (stepId === 'surface' && surfacePrediction !== null),
    'm-single',
    () => solveClient.fetchFollowFluxSolve({}),
  );
  const pair = useSolve<FollowFluxFieldData>(
    (!isWeb && (stepId === 'cut' || stepId === 'surface')) || (stepId === 'cut' && cutPrediction !== null),
    'm-cut-pair',
    () => solveClient.fetchFollowFluxSolve({ magnetCenterXMm: -PAIR_CENTER_MM, magnet2Enabled: true, magnet2CenterXMm: PAIR_CENTER_MM }),
  );
  const magnetMesh = React.useMemo(() => meshOf(magnet.data), [magnet.data]);
  const pairMesh = React.useMemo(() => meshOf(pair.data), [pair.data]);
  const sides = React.useMemo(() => (magnetMesh ? boxSideFluxes(magnetMesh, centerMm, 0, radiusMm) : null), [magnetMesh, centerMm, radiusMm]);
  const cutSides = React.useMemo(() => (pairMesh ? boxSideFluxes(pairMesh, cutCenterMm, 0, cutHalfMm) : null), [pairMesh, cutCenterMm, cutHalfMm]);

  const magnetView = (surfaceShown: boolean) => (
    <FieldFrame
      title="N42 Bar Magnet · Open Air"
      defaultView="3d"
      view={stageView}
      onViewChange={setStageView}
      status={surfaceShown ? 'Net flux out = 0.0 µWb' : 'Switch to 2D FEA to hover-probe |B|'}
      twoDStatus={surfaceShown ? 'Net flux out = 0.0 µWb · Hover to probe |B|' : 'Real 2D FEA · Hover to probe |B|'}
      note="Real 2D FEA · Hover to probe |B|"
      threeDNote="Amber dots leave · Blue dots enter through the magnet"
      threeD={unavailable ? undefined : (
        <ClosedSurface3D
          lines={loops}
          lineColor={B_COLOR}
          bodies={MAGNET_BODY}
          surface={surfaceShown ? ball : null}
          crossings={surfaceShown ? crossings : []}
          extent={EXTENT_MM}
          cameraScale={2.2}
          label={surfaceShown ? `Bar magnet and emerald surface: ${counts.out} out, ${counts.in} in` : 'Bar magnet closed field loops'}
          onUnavailable={() => setUnavailable(true)}
        />
      )}
    >
      {(view) => (
        <BoxOnSolve
          data={magnet.data}
          error={magnet.error}
          view={view}
          boxX={centerMm}
          half={radiusMm}
          sides={surfaceShown ? sides : null}
          poles={[{ xMm: -12, pole: 'S' }, { xMm: 12, pole: 'N' }]}
          onProbeChange={setProbeReading}
        />
      )}
    </FieldFrame>
  );

  const steps: LessonStep[] = [
    {
      id: 'loops',
      label: 'Loops',
      shortLabel: 'Loops',
      title: 'Follow a magnetic line',
      detail: 'Electric lines start on + and stop on −. Follow a magnetic line leaving a north pole.',
        question: 'A field line leaves the N pole of a magnet. Follow it all the way; it…',
      done: loopPrediction !== null,
      hint: predictionHint(loopPrediction, 'loop', true, {
        predict: 'Pick 1–3 above, then orbit or switch to 2D FEA.',
        tryIt: '',
        explain: 'It curves to S and keeps going straight through the magnet back to N. Magnetic lines never start or end.',
      }),
      verdict: loopPrediction !== null ? {
        title: loopPrediction === 'loop' ? 'Predicted ✓: unbroken loops' : 'Lines never stop at S',
        detail: 'Look inside the translucent magnet: every line runs straight back through from S to N.',
        tone: loopPrediction === 'loop' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['ends', 'loop', 'forever'] as const;
        if (ids[idx]) setLoopPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: loopPrediction !== null ? 'result' : 'predict',
        items: [
          {
            id: 'predict',
            label: 'Predict: path of a magnetic line',
            status: loopPrediction !== null ? 'done' : 'active',
            summary: loopPrediction === 'loop' ? 'Loops through magnet ✓' : loopPrediction === 'ends' ? 'Stops at S' : loopPrediction === 'forever' ? 'Heads out forever' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">A field line leaves the N pole of a magnet. Follow it all the way; it…</LessonQuestion>
                <LessonChoices
                  label="Field line prediction"
                  value={loopPrediction}
                  onChange={setLoopPrediction}
                  correctId={loopPrediction !== null ? 'loop' : undefined}
                  options={[
                    { id: 'ends', label: 'Stops at the south pole' },
                    { id: 'loop', label: 'Loops back through the magnet to where it began' },
                    { id: 'forever', label: 'Heads out into space forever' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'result',
            label: 'Unbroken closed loops',
            status: loopPrediction !== null ? 'done' : 'locked',
            summary: loopPrediction !== null ? '∇ · B = 0 · zero starts or ends' : undefined,
            content: (
              <div className={`mx-verdict is-${loopPrediction === 'loop' ? 'good' : 'warn'}`} role="status">
                <strong>{loopPrediction === 'loop' ? 'Predicted ✓: unbroken loops' : 'Lines never stop at S'}</strong>
                <span>Every line runs straight back through the translucent magnet from S to N.</span>
              </div>
            ),
          },
        ],
      },
      stage: magnetView(false),
      inspectTitle: loopPrediction !== null ? 'Unbroken Loops' : 'Bar Magnet Field',
      inspectSummary: loopPrediction !== null
        ? 'No starts, no ends: every magnetic line closes.'
        : 'Predict what magnetic field lines do when they reach the S pole.',
      inspect: (
        <>
          <MetricGrid
            title="Magnet Field"
            badge="36 × 12 mm N42"
            items={[
              { label: 'Starts / ends', value: loopPrediction !== null ? '0' : '?', tone: 'emerald' },
              { label: 'Peak |B|', value: magnet.data?.metrics ? `${magnet.data.metrics.peak_b_t.toFixed(2)} T` : '1.22 T', tone: 'amber' },
            ]}
          />
          <ProbeReadoutCard reading={probeReading} />
        </>
      ),
      equation: loopPrediction !== null ? {
        label: 'Loop Rule',
        formula: '∇ · B = 0',
        note: 'Zero divergence means no magnetic charge exists to start or stop a line.',
      } : undefined,
    },
    {
      id: 'surface',
      label: 'Trap a pole',
      shortLabel: 'Surface',
      title: 'Try to trap a north pole',
      detail: 'Wrap our emerald closed surface around ONLY the north end and try to get net outward flux.',
      question: 'A closed surface wraps only the north end of the magnet. Net flux out is…',
      done: surfacePrediction !== null && surfaceMoved,
      hint: predictionHint(surfacePrediction, 'zero', surfaceMoved, {
        predict: 'Pick 1–3 above, then slide the surface anywhere.',
        tryIt: 'Move the surface (or click a preset) and try to break zero.',
        explain: 'Every amber line leaving into air entered as a blue line through the magnet body. Net flux is identically zero.',
      }),
      verdict: surfacePrediction !== null && surfaceMoved ? {
        title: surfacePrediction === 'zero' ? 'Predicted ✓: always 0.0 µWb' : 'Always 0.0 µWb: look inside the magnet!',
        detail: 'Switch to 2D FEA to see the 4 box walls cancel to the last micro-weber.',
        tone: surfacePrediction === 'zero' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['out', 'zero', 'in'] as const;
        if (ids[idx]) setSurfacePrediction(ids[idx]);
      },
      accordion: {
        recommendedId: surfacePrediction === null ? 'predict' : !surfaceMoved ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: flux around N pole only',
            status: surfacePrediction !== null ? 'done' : 'active',
            summary: surfacePrediction === 'zero' ? 'Zero net flux ✓' : surfacePrediction === 'out' ? 'Positive out' : surfacePrediction === 'in' ? 'Negative in' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">A closed surface wraps only the north end of the magnet. Net flux out is…</LessonQuestion>
                <LessonChoices
                  label="Pole prediction"
                  value={surfacePrediction}
                  onChange={setSurfacePrediction}
                  correctId={surfaceMoved ? 'zero' : undefined}
                  options={[
                { id: 'out', label: 'Positive: flux streams out of N' },
                { id: 'zero', label: 'Zero: everything leaving also entered' },
                { id: 'in', label: 'Negative: flux flows inward' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Move & resize Gaussian surface',
            status: surfaceMoved ? 'done' : surfacePrediction !== null ? 'active' : 'locked',
            summary: `X = ${centerMm} mm · R = ${radiusMm} mm · net 0`,
            content: (
              <section className="mx-controls-card" aria-label="Surface controls">
                <div className="mx-controls-head">
                  <span>Gaussian surface</span>
                  <strong>X = {centerMm} mm · R = {radiusMm} mm</strong>
                </div>
                <PresetRow
                  label="Surface presets"
                  options={[
                    { id: 'n', label: 'N pole', active: centerMm === 18, onClick: () => { setCenterMm(18); setRadiusMm(10); setSurfaceMoved(true); } },
                    { id: 'mid', label: 'Middle', active: centerMm === 0, onClick: () => { setCenterMm(0); setRadiusMm(12); setSurfaceMoved(true); } },
                    { id: 's', label: 'S pole', active: centerMm === -18, onClick: () => { setCenterMm(-18); setRadiusMm(10); setSurfaceMoved(true); } },
                    { id: 'air', label: 'In air', active: centerMm === 28, onClick: () => { setCenterMm(28); setRadiusMm(7); setSurfaceMoved(true); } },
                  ]}
                />
                <Slider label="Center X" unit="mm" digits={0} value={centerMm} min={-30} max={30} step={1} onChange={(v) => { setCenterMm(v); setSurfaceMoved(true); }} />
                <Slider label="Radius" unit="mm" digits={0} value={radiusMm} min={4} max={16} step={1} onChange={(v) => { setRadiusMm(v); setSurfaceMoved(true); }} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Zero net flux everywhere',
            status: surfacePrediction !== null && surfaceMoved ? 'done' : 'locked',
            summary: surfaceMoved ? '∮ B · dA = 0.0 µWb' : undefined,
            content: (
              <div className={`mx-verdict is-${surfacePrediction === 'zero' ? 'good' : 'warn'}`} role="status">
            <strong>{surfacePrediction === 'zero' ? 'Predicted ✓: always 0.0 µWb' : 'Always 0.0 µWb: look inside!'}</strong>
            <span>Every line leaving into air entered through the magnet body. Switch to 2D FEA to check all 4 walls.</span>
              </div>
            ),
          },
        ],
      },
      stage: magnetView(surfacePrediction !== null),
      inspectTitle: surfacePrediction !== null ? 'Zero Net Flux' : 'Closed Surface Readout',
      inspectSummary: surfacePrediction !== null
        ? 'Flux exiting into air equals flux entering through the magnet.'
        : 'Predict the net flux leaving a closed surface around only the N end.',
      inspect: (
        <>
          {surfacePrediction !== null ? (
            <SidesBarCard sides={sides} counts={counts} />
          ) : (
            <MetricGrid
              title="Surface Balance"
              badge="Predict first"
              items={[
                { label: 'Out (air)', value: '?', tone: 'amber' },
                { label: 'In (magnet)', value: '?', tone: 'blue' },
                { label: 'Net flux', value: '?', tone: 'emerald' },
              ]}
            />
          )}
          <ProbeReadoutCard reading={probeReading} />
        </>
      ),
      equation: surfacePrediction !== null ? {
        label: 'Gauss’s Law (Magnetic)',
        formula: '∮ B · dA = 0',
        note: 'True for every closed surface, anywhere in space or inside iron.',
      } : undefined,
    },
    {
      id: 'cut',
      label: 'Cut it',
      shortLabel: 'Cut It',
      title: 'Saw the magnet in half',
      detail: 'If poles were charges, cutting the magnet down the middle would isolate N from S.',
      question: 'Saw the bar magnet across its middle and pull the halves apart. You get…',
      done: cutPrediction !== null && cutMoved,
      hint: predictionHint(cutPrediction, 'two', cutMoved, {
        predict: 'Pick 1–3 above to slice the magnet and solve FEA.',
        tryIt: 'Move the surface across the 4 mm cut and either piece.',
        explain: 'A new S and N appear right at the cut! Each piece is a complete dipole, and net flux stays 0 everywhere.',
      }),
      verdict: cutPrediction !== null && cutMoved ? {
        title: cutPrediction === 'two' ? 'Predicted ✓: two complete magnets' : 'Two complete N/S magnets!',
        detail: 'You can cut down to a single atom and still never isolate a lone pole.',
        tone: cutPrediction === 'two' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['lone', 'two', 'dead'] as const;
        if (ids[idx]) setCutPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: cutPrediction === null ? 'predict' : !cutMoved ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: saw magnet in half',
            status: cutPrediction !== null ? 'done' : 'active',
            summary: cutPrediction === 'two' ? 'Two N/S magnets ✓' : cutPrediction === 'lone' ? 'Lone N & S' : cutPrediction === 'dead' ? 'Demagnetized' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Saw the bar magnet across its middle and pull the halves apart. You get…</LessonQuestion>
                <LessonChoices
                  label="Cut prediction"
                  value={cutPrediction}
                  onChange={setCutPrediction}
                  correctId={cutMoved ? 'two' : undefined}
                  options={[
                    { id: 'lone', label: 'One lone N piece and one lone S piece' },
                    { id: 'two', label: 'Two smaller magnets, each with N and S' },
                    { id: 'dead', label: 'Two demagnetized pieces' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Inspect the 4 mm cut',
            status: cutMoved ? 'done' : cutPrediction !== null ? 'active' : 'locked',
            summary: `X = ${cutCenterMm} mm · net 0.0 µWb`,
            content: (
              <section className="mx-controls-card" aria-label="Cut surface controls">
                <div className="mx-controls-head">
                  <span>Inspect the cut</span>
                  <strong>X = {cutCenterMm} mm</strong>
                </div>
                <PresetRow
                  label="Cut presets"
                  options={[
                    { id: 'gap', label: '4 mm cut', active: cutCenterMm === 0, onClick: () => { setCutCenterMm(0); setCutHalfMm(8); setCutMoved(true); } },
                    { id: 'left-n', label: 'Left N', active: cutCenterMm === -8, onClick: () => { setCutCenterMm(-8); setCutHalfMm(8); setCutMoved(true); } },
                    { id: 'right-s', label: 'Right S', active: cutCenterMm === 8, onClick: () => { setCutCenterMm(8); setCutHalfMm(8); setCutMoved(true); } },
                  ]}
                />
                <Slider label="Center X" unit="mm" digits={0} value={cutCenterMm} min={-36} max={36} step={1} onChange={(v) => { setCutCenterMm(v); setCutMoved(true); }} />
                <Slider label="Radius" unit="mm" digits={0} value={cutHalfMm} min={4} max={12} step={1} onChange={(v) => { setCutHalfMm(v); setCutMoved(true); }} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'No magnetic monopoles',
            status: cutPrediction !== null && cutMoved ? 'done' : 'locked',
            summary: cutMoved ? 'Every piece stays a full dipole' : undefined,
            content: (
              <div className={`mx-verdict is-${cutPrediction === 'two' ? 'good' : 'warn'}`} role="status">
                <strong>{cutPrediction === 'two' ? 'Predicted ✓: two complete magnets' : 'Two complete N/S magnets!'}</strong>
                <span>Cut down to a single atom and you still never isolate a lone pole.</span>
              </div>
            ),
          },
        ],
      },
      stage: (
        <FieldFrame
          title={cutPrediction === null ? 'Whole Magnet · Ready to Cut' : 'Cut Magnet · 4 mm Gap'}
          defaultView="3d"
          view={stageView}
          onViewChange={setStageView}
          status={cutPrediction === null ? 'Pick a prediction to saw it in half' : 'Real 2D FEA + 3D · Net flux = 0'}
          note="Real 2D FEA of cut pair · Hover to probe |B|"
          threeDNote="Each half forms its own N and S · Amber out = Blue in"
          threeD={unavailable ? undefined : cutPrediction === null ? (
            <ClosedSurface3D key="whole" lines={loops} lineColor={B_COLOR} bodies={MAGNET_BODY} surface={null} crossings={[]} extent={EXTENT_MM} cameraScale={2.2} label="Whole magnet before cut" onUnavailable={() => setUnavailable(true)} />
          ) : (
            <ClosedSurface3D key="pair" lines={pairLoops} lineColor={B_COLOR} bodies={PAIR_BODIES} surface={cutBall} crossings={cutCrossings} extent={PAIR_EXTENT_MM} cameraScale={1.18} label="Cut magnet halves with emerald surface" onUnavailable={() => setUnavailable(true)} />
          )}
        >
          {(view) => (cutPrediction === null ? (
            <p className="coil-field-view-empty">Pick your prediction on the left to cut the magnet and run FEA.</p>
          ) : (
            <BoxOnSolve
              data={pair.data}
              error={pair.error}
              view={view}
              boxX={cutCenterMm}
              half={cutHalfMm}
              sides={cutSides}
              poles={[{ xMm: -32, pole: 'S' }, { xMm: -8, pole: 'N' }, { xMm: 8, pole: 'S' }, { xMm: 32, pole: 'N' }]}
              onProbeChange={setProbeReading}
            />
          ))}
        </FieldFrame>
      ),
      inspectTitle: cutPrediction !== null ? 'No Monopoles' : 'Half-Magnet Test',
      inspectSummary: cutPrediction !== null
        ? 'Every cut exposes a new facing N and S pole.'
        : 'Predict what happens to the poles when you saw the magnet in half.',
      inspect: (
        <>
          {cutPrediction !== null ? (
            <SidesBarCard sides={cutSides} counts={cutCounts} />
          ) : (
            <MetricGrid
              title="Cut Experiment"
              badge="Predict first"
              items={[
                { label: 'Left half', value: '?', tone: 'amber' },
                { label: 'Right half', value: '?', tone: 'blue' },
              ]}
            />
          )}
          <ProbeReadoutCard reading={probeReading} />
        </>
      ),
    },
    {
      id: 'check',
      label: 'Check',
      shortLabel: 'Check',
      title: 'Two Gauss laws, side by side',
      detail: 'Same closed surface, two fields. One counts charge; the other always reads zero.',
      question: 'In a motor, wrap a closed surface around one entire rotor magnet. Net magnetic flux leaving is…',
      done: checkAnswer === 'zero',
      hint: checkAnswer === null
        ? { text: 'Does any magnetic flux fail to return?' }
        : checkAnswer === 'zero'
          ? { text: 'Exactly! Every weber leaving N must return to S, which is why motors need stator steel return paths.', tone: 'good' }
          : { text: 'All flux leaving the north face returns to the south face, so net outward flux is always zero.', tone: 'bad' },
      onQuickKey: (idx) => {
        const ids = ['pole', 'zero', 'steel'] as const;
        if (ids[idx]) setCheckAnswer(ids[idx]);
      },
      accordion: {
        recommendedId: checkAnswer === 'zero' ? 'result' : 'check',
        items: [
          {
            id: 'check',
            label: 'Check: net flux around rotor magnet',
            status: checkAnswer === 'zero' ? 'done' : 'active',
            summary: checkAnswer === 'zero' ? 'Zero ✓' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Check">In a motor, wrap a closed surface around one entire rotor magnet. Net magnetic flux leaving is…</LessonQuestion>
                <LessonChoices
                  label="Rotor magnet answer"
                  value={checkAnswer}
                  onChange={setCheckAnswer}
                  correctId="zero"
                  options={[
                    { id: 'pole', label: 'The magnet’s full pole flux' },
                    { id: 'zero', label: 'Zero' },
                    { id: 'steel', label: 'Depends on nearby stator steel' },
                  ]}
                />
                {checkAnswer && checkAnswer !== 'zero' ? (
                  <div className="mx-verdict is-warn" role="status">
                    <strong>Every weber leaving N returns to S</strong>
                    <span>Net outward flux through any closed surface is identically zero.</span>
                  </div>
                ) : null}
              </>
            ),
          },
          {
            id: 'result',
            label: 'Law 2 takeaway',
            status: checkAnswer === 'zero' ? 'done' : 'locked',
            summary: checkAnswer === 'zero' ? '∮ B · dA = 0' : undefined,
            content: (
              <div className="mx-verdict is-good" role="status">
            <strong>Exactly ✓: always zero</strong>
            <span>Every weber leaving N must return to S, which is why motors need stator steel return paths.</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Laws 1 & 2 · Electric vs. Magnetic Flux',
      stage: (
        <ol className="maxwell-laws" aria-label="The two Gauss laws">
          <li>
            <strong>1. Gauss’s Law (Electric)</strong>
            <span>Closed-surface flux counts enclosed charge. Lines start on + and end on −.</span>
            <em>∮ E · dA = Q ÷ ε₀</em>
            <small>Lesson 0.1</small>
          </li>
          <li className="is-kept">
            <strong>2. Gauss’s Law (Magnetic)</strong>
            <span>Closed-surface flux is always zero. Every magnetic field line is an unbroken loop.</span>
            <em>∮ B · dA = 0</em>
            <small>Solved in motor FEA</small>
          </li>
          <li className="is-note">
            <span>Next: what happens when magnetic flux through a coil changes in time?</span>
          </li>
        </ol>
      ),
      inspectTitle: 'Law 2 Mastered',
      inspectSummary: 'Flux must always close its loop.',
      inspect: (
        <MetricGrid
          title="Key Contrast"
          items={[
            { label: 'Electric ∮ E·dA', value: 'Q / ε₀', tone: 'amber' },
            { label: 'Magnetic ∮ B·dA', value: 'Always 0', tone: 'emerald' },
          ]}
        />
      ),
    },
  ];

  return (
    <StepLessonFrame
      lessonId={LESSON_ID}
      eyebrow="Chapter 0 · 0.2"
      title="No Magnetic Charge"
      steps={steps}
      stepId={stepId}
      onStep={(id) => setStepId(id as StepId)}
      inspectTitle="Lines are loops"
      inspectSummary="Every closed surface gains exactly what it loses."
      motorTakeaway="Because flux can never end in mid-air, every motor is a closed magnetic circuit: steel teeth and back-iron carry flux home from N to S."
      terms={[
        { term: 'Magnetic field, B', definition: 'Flux density in tesla (T). Drawn as closed loops.' },
        { term: 'Magnetic flux, Φ', definition: 'B × area in webers (Wb). Total field piercing a surface.' },
        { term: 'Pole (N / S)', definition: 'Where flux exits or enters a magnet, not an isolated charge.' },
        { term: 'Return path', definition: 'Steel back-iron giving closed flux loops a low-reluctance path home.' },
      ]}
      next={{ href: '/tutorials/faraday-law', label: 'A Changing Field Makes Current' }}
      onBackToCatalog={onBackToCatalog}
      onRestart={onRestart}
      onHeaderProgressChange={onHeaderProgressChange}
    />
  );
};

export const LearningLessonGaussMagnetic = restartable(LESSON_ID, GaussMagneticLab);
