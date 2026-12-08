import React from 'react';
import { CurrentConductor3D } from './CurrentConductor3D';
import type { FieldMesh } from './fieldProbe';
import { FieldTools } from './FieldTools';
import type { FieldProbeReading } from './FieldTools';
import {
  FieldFrame, GapPicture, MetricBar, MetricGrid, PresetRow, ProbeReadoutCard, WavePicture, loopCirculationTm, microTm, useSolve, wavelengthsAcross,
} from './foundationsShared';
import { oneOf, useLessonSessionState } from './lessonSession';
import { useLessonSolveClient } from './lessonSolveClient';
import type { CurrentFieldData } from './lessonSolveTypes';
import { LessonChoices, LessonQuestion, LessonSegmented } from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import { StepLessonFrame, predictionHint, restartable } from './lab/StepLesson';
import type { LessonStep, StepLessonProps } from './lab/StepLesson';
import { MaxwellWave3D } from './MaxwellWave3D';
import { MeshViewer } from './MeshViewer';
import {
  EPSILON_0, ampereLoopTm, displacementCurrentA, formatDuration, formatFrequency, formatLength, gapFieldRateVPerMS, lightSpeedMPerS, periodS, wavelengthM, wireFluxDensityT,
} from './maxwellLab';
import { formatField } from './unitsLab';

/**
 * Chapter 0.4 — Current, Maxwell's Addition & Light (Ampère-Maxwell Law)
 * 4 crisp culminating steps:
 *   1. Ampère's Law: real Magneto2D wire FEA + 3D conductor + 60fps hover probe!
 *      Test BOTH loop radius (1/r × 2πr = constant) AND sliding off the wire (= 0).
 *   2. Maxwell's Addition: charging capacitor gap (no electrons cross, yet growing E
 *      creates the exact same circulating B via displacement current ε₀ dΦ_E/dt).
 *   3. Electromagnetic Waves (Light): Faraday + Maxwell self-propel at c = 1/√(μ₀ε₀);
 *      spectrum pills show why a 10 cm motor is 1/150,000 of a wavelength at 20 kHz.
 *   4. All 4 Maxwell Equations: highlight the exact 2 magnetostatic laws motor FEA solves!
 */

const LESSON_ID = 'ampere-maxwell-law';
const STEP_IDS = ['wire', 'gap', 'light', 'check'] as const;
type StepId = typeof STEP_IDS[number];

const PLATE_AREA_M2 = 0.01;
const GAP_LOOP_RADIUS_M = 0.05;
const MOTOR_SIZE_M = 0.1;

const WAVE_SOURCES: ReadonlyArray<{ id: string; label: string; hertz: number; waves: number }> = [
  { id: 'mains', label: '50 Hz', hertz: 50, waves: 0.75 },
  { id: 'drive', label: '20 kHz Drive', hertz: 20e3, waves: 1.25 },
  { id: 'radio', label: 'FM Radio', hertz: 100e6, waves: 2 },
  { id: 'wifi', label: 'Wi-Fi', hertz: 2.4e9, waves: 3 },
  { id: 'light', label: 'Green Light', hertz: 550e12, waves: 4.5 },
];

const LAWS: ReadonlyArray<{ name: string; lesson: string; says: string; formula: string; kept: boolean; keptNote?: string }> = [
  { name: '1. Gauss’s Law (Electric)', lesson: 'Lesson 0.1', says: 'Closed electric flux counts net enclosed charge.', formula: '∮ E · dA = Q ÷ ε₀', kept: false },
  { name: '2. Gauss’s Law (Magnetic)', lesson: 'Lesson 0.2', says: 'Closed magnetic flux is always zero: lines are loops.', formula: '∮ B · dA = 0', kept: true, keptNote: 'Solved in Magneto2D FEA' },
  { name: '3. Faraday’s Law', lesson: 'Lesson 0.3', says: 'Changing magnetic flux induces curling E (Back-EMF).', formula: '∮ E · dl = − dΦ_B ÷ dt', kept: false },
  { name: '4. Ampère-Maxwell Law', lesson: 'This lesson', says: 'Current + changing E create circulating B.', formula: '∮ B · dl = μ₀ (I + ε₀ dΦ_E ÷ dt)', kept: true, keptNote: 'Solved in FEA (steady I term)' },
];

const NOOP_GATE: readonly [[number, number], [number, number]] = [[0, 0], [0, 0]];
const WIRE_AIR_FLUX_RANGE = { low: 0, high: 3e-3 } as const;

function WireViewerWithProbe({
  data, error, offsetMm, loopRadiusMm, circulation, view, onProbeChange,
}: {
  data: CurrentFieldData | null;
  error: string | null;
  offsetMm: number;
  loopRadiusMm: number;
  circulation: number | null;
  view: { showFluxDensity: boolean; showMesh: boolean; zoomSlot: HTMLDivElement | null };
  onProbeChange: (r: FieldProbeReading | null) => void;
}) {
  const mesh = React.useMemo<FieldMesh | null>(() => (
    data?.az_nodal ? { nodes: data.nodes_mm, triangles: data.triangles, az: data.az_nodal } : null
  ), [data]);

  if (!data) return <p className="coil-field-view-empty">{error ?? 'Solving real 2D wire FEA…'}</p>;
  return (
    <MeshViewer
      meshData={data}
      embedded
      compactEmbedded
      toolbarMode="zoom-only"
      zoomControlsSlot={view.zoomSlot}
      showMeshEdges={view.showMesh}
      showFieldIntensity={view.showFluxDensity}
      fieldIntensityRange={WIRE_AIR_FLUX_RANGE}
      smoothFieldIntensity
      fieldLinesVisible
      animateFieldArrows
      viewportPanEnabled={false}
      pointLabels={[{
        xMm: offsetMm,
        yMm: loopRadiusMm + 5,
        label: circulation === null ? 'Loop' : `${microTm(circulation)} µT·m`,
        tone: 'neutral',
      }]}
      modelOverlay={(
        <>
          <circle className="maxwell-overlay-box" cx={offsetMm} cy={0} r={loopRadiusMm} />
          {mesh ? (
            <FieldTools
              tool="probe"
              mesh={mesh}
              bounds={{ xMin: -42, xMax: 42, yMin: -42, yMax: 42 }}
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

const AmpereMaxwellLab: React.FC<StepLessonProps & { onRestart: () => void }> = ({
  onBackToCatalog, onHeaderProgressChange, onRestart,
}) => {
  const solveClient = useLessonSolveClient();
  const [stepId, setStepId] = useLessonSessionState<StepId>(LESSON_ID, 'step', 'wire', oneOf<StepId>(STEP_IDS));
  const [dirPrediction, setDirPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'dir', null, oneOf(['cw', 'ccw', 'radial']));
  const [loopTested, setLoopTested] = useLessonSessionState(LESSON_ID, 'loopTested', false);
  const [gapPrediction, setGapPrediction] = useLessonSessionState<string | null>(LESSON_ID, 'gap', null, oneOf(['none', 'same', 'weaker']));
  const [gapVisited, setGapVisited] = useLessonSessionState(LESSON_ID, 'gapVisited', false);
  const [wavePrediction, setWavePrediction] = useLessonSessionState<string | null>(LESSON_ID, 'wave', null, oneOf(['fade', 'travel', 'stay']));
  const [solverAnswer, setSolverAnswer] = useLessonSessionState<string | null>(LESSON_ID, 'solver', null, oneOf(['ampere-gauss-b', 'faraday-gauss-e', 'all']));

  const [wireView, setWireView] = React.useState<'2d' | '3d'>('3d');
  const [wireCurrentA, setWireCurrentA] = React.useState(8);
  const [loopRadiusMm, setLoopRadiusMm] = React.useState(10);
  const [loopOffsetMm, setLoopOffsetMm] = React.useState(0);
  const [chargingA, setChargingA] = React.useState(2);
  const [gapLoopAt, setGapLoopAt] = React.useState<'wire' | 'gap'>('wire');
  const [waveSource, setWaveSource] = React.useState('drive');
  const [waveView, setWaveView] = React.useState<'3d' | 'flat'>('3d');
  const [wave3DUnavailable, setWave3DUnavailable] = React.useState(false);
  const [probeReading, setProbeReading] = React.useState<FieldProbeReading | null>(null);

  const isWeb = Boolean(solveClient.inputGrid);

  // Prefetch default 8 A wire FEA immediately on desktop; on web wait until the
  // learner submits their prediction so Step 1 doesn't consume a solve on mount.
  const wire = useSolve<CurrentFieldData>(
    stepId === 'wire' && (!isWeb || dirPrediction !== null),
    `am-wire-${wireCurrentA}`,
    () => solveClient.fetchCurrentFieldSolve(wireCurrentA),
  );
  const wireMesh = React.useMemo<FieldMesh | null>(() => (
    wire.data?.az_nodal ? { nodes: wire.data.nodes_mm, triangles: wire.data.triangles, az: wire.data.az_nodal } : null
  ), [wire.data]);

  const circulation = React.useMemo(
    () => (wireMesh ? loopCirculationTm(wireMesh, loopOffsetMm, 0, loopRadiusMm) : null),
    [wireMesh, loopOffsetMm, loopRadiusMm],
  );
  const solvedWireA = wire.data?.wire_current_a ?? wireCurrentA;
  const wireRadiusMm = wire.data?.wire_radius_mm ?? 5;
  const loopEnclosesWire = loopOffsetMm + wireRadiusMm <= loopRadiusMm;
  const loopClearOfWire = loopOffsetMm - wireRadiusMm >= loopRadiusMm;
  const targetCirculation = loopEnclosesWire ? ampereLoopTm(solvedWireA) : 0;

  const bOnLoop = wireFluxDensityT(solvedWireA, loopRadiusMm / 1000);
  const bAtMinLoop = wireFluxDensityT(solvedWireA, 0.008);

  const gapRate = gapFieldRateVPerMS(chargingA, PLATE_AREA_M2);
  const dispA = displacementCurrentA(PLATE_AREA_M2, gapRate);
  const source = WAVE_SOURCES.find((entry) => entry.id === waveSource) ?? WAVE_SOURCES[1];
  const wavelength = wavelengthM(source.hertz);
  const lawsShown = solverAnswer === 'ampere-gauss-b';

  const steps: LessonStep[] = [
    {
      id: 'wire',
      label: 'Ampère',
      shortLabel: 'Ampère',
      title: 'Current makes circling B',
      detail: 'No magnetic charge creates B; moving electric charge (current I) does. Watch the 8 A current flowing out of the copper wire.',
      question: 'Current I flows out of the screen toward you. Which direction does the magnetic field B point?',
      done: dirPrediction !== null && loopTested,
      hint: predictionHint(dirPrediction, 'ccw', loopTested, {
        predict: 'Watch the flowing current I (+8 A out of screen), then pick 1–3 above.',
        tryIt: 'Right-hand rule! Now click “2× Wider” or “Off wire (0)” to test Ampère’s loop ∮ B·dl = μ₀ I on real 2D FEA.',
        explain: 'B circles counterclockwise and drops as 1/r while loop length grows as 2πr, so ∮ B·dl stays μ₀ I (and drops to 0 off-wire)!',
      }),
      verdict: dirPrediction !== null ? {
        title: dirPrediction === 'ccw'
          ? 'Predicted ✓: counterclockwise B (Right-Hand Rule)'
          : 'Counterclockwise B (Right-Hand Rule)',
        detail: loopTested
          ? 'B drops as 1/r while loop length grows as 2πr, so ∮ B·dl always equals μ₀ I inside the loop (and 0 outside).'
          : 'Point your right thumb along +I (out of screen) and your fingers curl counterclockwise. Try the Amperian loop controls below to inspect ∮ B·dl in 2D FEA.',
        tone: dirPrediction === 'ccw' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['cw', 'ccw', 'radial'] as const;
        if (ids[idx]) setDirPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: dirPrediction === null ? 'predict' : !loopTested ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: B wrap around +8 A',
            status: dirPrediction !== null ? 'done' : 'active',
            summary: dirPrediction === 'ccw' ? 'Counterclockwise ✓' : dirPrediction === 'cw' ? 'Clockwise' : dirPrediction === 'radial' ? 'Outward' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Current I flows out of the screen toward you. Which direction does the magnetic field B point?</LessonQuestion>
                <LessonChoices
                  label="Magnetic field direction prediction"
                  value={dirPrediction}
                  onChange={setDirPrediction}
                  correctId={dirPrediction !== null ? 'ccw' : undefined}
                  options={[
                    { id: 'cw', label: 'Circles clockwise around the wire' },
                    { id: 'ccw', label: 'Circles counterclockwise around the wire' },
                    { id: 'radial', label: 'Points straight outward from the wire' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Test Amperian loop (2D FEA)',
            status: loopTested ? 'done' : dirPrediction !== null ? 'active' : 'locked',
            summary: `${wireCurrentA} A · R = ${loopRadiusMm} mm · X = ${loopOffsetMm} mm`,
            content: (
              <section className="mx-controls-card" aria-label="Wire and loop controls">
                <div className="mx-controls-head">
                  <span>Amperian loop (2D FEA)</span>
                  <strong>{wireCurrentA} A · R = {loopRadiusMm} mm</strong>
                </div>
                <PresetRow
                  label="Loop presets"
                  options={[
                    { id: 'close', label: '10 mm', active: wireView === '2d' && loopOffsetMm === 0 && loopRadiusMm === 10, onClick: () => { setWireView('2d'); setLoopOffsetMm(0); setLoopRadiusMm(10); setLoopTested(true); } },
                    { id: 'wide', label: '2× Wider', active: wireView === '2d' && loopOffsetMm === 0 && loopRadiusMm === 20, onClick: () => { setWireView('2d'); setLoopOffsetMm(0); setLoopRadiusMm(20); setLoopTested(true); } },
                    { id: 'off', label: 'Off wire (0)', active: wireView === '2d' && loopClearOfWire, onClick: () => { setWireView('2d'); setLoopOffsetMm(22); setLoopRadiusMm(10); setLoopTested(true); } },
                  ]}
                />
                <Slider label="Current I" unit="A" digits={0} value={wireCurrentA} min={2} max={16} step={2} onChange={(v) => { setWireCurrentA(v); setLoopTested(true); }} />
                <Slider label="Loop radius r" unit="mm" digits={0} value={loopRadiusMm} min={8} max={20} step={1} onChange={(v) => { setWireView('2d'); setLoopRadiusMm(v); setLoopTested(true); }} />
                <Slider label="Offset X" unit="mm" digits={0} value={loopOffsetMm} min={0} max={26} step={1} onChange={(v) => { setWireView('2d'); setLoopOffsetMm(v); setLoopTested(true); }} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Ampère’s loop law',
            status: dirPrediction !== null && loopTested ? 'done' : 'locked',
            summary: loopTested ? '∮ B · dl = μ₀ · I_enclosed' : undefined,
            content: (
              <div className={`mx-verdict is-${dirPrediction === 'ccw' ? 'good' : 'warn'}`} role="status">
            <strong>{dirPrediction === 'ccw' ? 'Predicted ✓: counterclockwise B (Right-Hand Rule)' : 'Counterclockwise B (Right-Hand Rule)'}</strong>
            <span>B drops as 1/r while loop length grows as 2πr, so ∮ B·dl stays μ₀ I inside and 0 off-wire.</span>
              </div>
            ),
          },
        ],
      },
      stage: (
        <FieldFrame
          title={`Copper Wire · +${wireCurrentA} A Out of Screen`}
          defaultView="3d"
          view={wireView}
          onViewChange={setWireView}
          status={dirPrediction !== null ? 'Counterclockwise B · Right-Hand Rule' : 'Current I flowing out · Predict B direction'}
          twoDStatus={dirPrediction !== null ? (wire.loading ? 'Solving FEA…' : 'Real 2D FEA · Hover to probe |B|') : 'Predict B direction first to unlock 2D FEA'}
          note="Real Magneto2D FEA · Hover anywhere to probe |B|"
          threeD={(
            <CurrentConductor3D
              currentA={wireCurrentA}
              previewOnly={dirPrediction === null}
              hideFieldLoops={dirPrediction === null}
              hideLegend
            />
          )}
          threeDNote={dirPrediction !== null ? 'Yellow arrows = counterclockwise B · White arrow & red + = current I (+8 A out)' : 'White arrow & red + inside wire = conventional current I (+8 A out)'}
        >
          {(view) => (dirPrediction !== null ? (
            <WireViewerWithProbe
              data={wire.data}
              error={wire.error}
              offsetMm={loopOffsetMm}
              loopRadiusMm={loopRadiusMm}
              circulation={circulation}
              view={view}
              onProbeChange={setProbeReading}
            />
          ) : (
            <p className="coil-field-view-empty">Pick your prediction on the left (or view the 3D wire) to unlock the solved 2D FEA field.</p>
          ))}
        </FieldFrame>
      ),
      inspectTitle: 'Ampère’s Law',
      inspectSummary: dirPrediction !== null
        ? 'Counterclockwise B · weaker B × longer loop = μ₀ I.'
        : 'Watch +8 A flow along the 3D wire and predict which way B points.',
      inspect: (
        <>
          <MetricGrid
            title="Loop Integral (FEA)"
            badge={dirPrediction === null ? 'Predict first' : loopEnclosesWire ? `${solvedWireA} A inside` : loopClearOfWire ? '0 A inside' : 'partial'}
            items={[
              { label: 'FEA ∮ B·dl', value: dirPrediction === null || circulation === null ? '—' : `${microTm(circulation)} µT·m`, tone: 'amber' },
              { label: 'Theory μ₀ I', value: dirPrediction === null ? '—' : loopEnclosesWire || loopClearOfWire ? `${microTm(targetCirculation)} µT·m` : 'partial', tone: 'emerald' },
            ]}
          >
            <div className="mx-bar-stack">
              <MetricBar label="Field B at radius r" sublabel="∝ 1/r" valueText={dirPrediction === null ? '—' : formatField(bOnLoop)} fraction={dirPrediction === null ? 0 : bOnLoop / bAtMinLoop} tone="blue" />
              <MetricBar label="Loop length 2πr" sublabel="∝ r" valueText={`${(2 * Math.PI * loopRadiusMm).toFixed(0)} mm`} fraction={loopRadiusMm / 20} tone="muted" />
              <MetricBar
                label="Circulation ∮ B·dl"
                valueText={dirPrediction === null || circulation === null ? '—' : `${microTm(circulation)} µT·m`}
                fraction={dirPrediction === null || circulation === null ? 0 : Math.min(1, Math.abs(circulation) / Math.max(1e-9, ampereLoopTm(16)))}
                tone={loopClearOfWire ? 'emerald' : 'amber'}
              />
            </div>
          </MetricGrid>
          <ProbeReadoutCard reading={probeReading} />
        </>
      ),
      equation: dirPrediction !== null ? {
        label: 'Ampère’s Law',
        formula: '∮ B · dl = μ₀ · I_enclosed',
        note: 'Current is the source of circulating magnetic fields (and coils inside motors!).',
      } : undefined,
    },
    {
      id: 'gap',
      label: 'Maxwell’s fix',
      shortLabel: 'Gap',
      title: 'Maxwell’s missing term',
      detail: 'Break the wire with capacitor plates. Current charges the plates, but zero electrons cross the air gap.',
      question: 'Loop around the air gap between charging plates. The magnetic field B is…',
      done: gapPrediction !== null && gapVisited,
      hint: predictionHint(gapPrediction, 'same', gapVisited, {
        predict: 'Pick 1–3 above, then slide the loop to the gap.',
        tryIt: 'Toggle the loop to “Gap” to see displacement current match real current.',
        explain: 'Growing E between the plates acts identically to current: ε₀ A (dE/dt) = I. Changing E makes B!',
      }),
      verdict: gapPrediction !== null && gapVisited ? {
        title: gapPrediction === 'same' ? 'Predicted ✓: changing E makes B' : 'Exact same B around the gap!',
        detail: 'Maxwell closed the symmetry: Faraday (changing B → E) + Maxwell (changing E → B).',
        tone: gapPrediction === 'same' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['none', 'same', 'weaker'] as const;
        if (ids[idx]) setGapPrediction(ids[idx]);
      },
      accordion: {
        recommendedId: gapPrediction === null ? 'predict' : !gapVisited ? 'controls' : 'result',
        items: [
          {
            id: 'predict',
            label: 'Predict: B around capacitor gap',
            status: gapPrediction !== null ? 'done' : 'active',
            summary: gapPrediction === 'same' ? 'Exact same as wire ✓' : gapPrediction === 'none' ? 'Zero' : gapPrediction === 'weaker' ? 'Weaker' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Loop around the air gap between charging plates. The magnetic field B is…</LessonQuestion>
                <LessonChoices
                  label="Gap prediction"
                  value={gapPrediction}
                  onChange={setGapPrediction}
                  correctId={gapVisited ? 'same' : undefined}
                  options={[
                    { id: 'none', label: 'Zero: no electrons cross the gap' },
                    { id: 'same', label: 'The exact same as around the wire' },
                    { id: 'weaker', label: 'Present, but much weaker' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Move loop from wire to gap',
            status: gapVisited ? 'done' : gapPrediction !== null ? 'active' : 'locked',
            summary: `${gapLoopAt === 'wire' ? 'Around wire' : 'Around gap'} · ${chargingA.toFixed(1)} A`,
            content: (
              <section className="mx-controls-card" aria-label="Capacitor controls">
                <div className="mx-controls-head">
                  <span>Amperian loop</span>
                  <strong>{gapLoopAt === 'wire' ? 'Around wire' : 'Around gap'}</strong>
                </div>
                <LessonSegmented
                  stretch
                  label="Loop position"
                  value={gapLoopAt}
                  onChange={(v) => { setGapLoopAt(v); if (v === 'gap') setGapVisited(true); }}
                  options={[
                    { id: 'wire' as const, label: 'Around Wire' },
                    { id: 'gap' as const, label: 'Around Gap' },
                  ]}
                />
                <Slider label="Charging current I" unit="A" value={chargingA} min={0} max={5} step={0.5} onChange={setChargingA} />
              </section>
            ),
          },
          {
            id: 'result',
            label: 'Displacement current = I',
            status: gapPrediction !== null && gapVisited ? 'done' : 'locked',
            summary: gapVisited ? 'ε₀ dΦ_E/dt matches I amp for amp' : undefined,
            content: (
              <div className={`mx-verdict is-${gapPrediction === 'same' ? 'good' : 'warn'}`} role="status">
                <strong>{gapPrediction === 'same' ? 'Predicted ✓: changing E makes B' : 'Exact same B around the gap!'}</strong>
                <span>Maxwell closed the symmetry: Faraday (changing B → E) + Maxwell (changing E → B).</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Charging Capacitor · Wire vs. Air Gap',
      stage: <GapPicture currentA={chargingA} loopAt={gapLoopAt} revealed={gapPrediction !== null} />,
      inspectTitle: gapPrediction !== null ? 'Displacement Current' : 'Capacitor Gap Readout',
      inspectSummary: gapPrediction !== null
        ? 'Changing E matches the charging current amp for amp.'
        : 'Predict the magnetic field around the air gap between charging plates.',
      inspect: (
        <MetricGrid
          title="Current Equivalence"
          badge={gapPrediction === null ? 'Predict first' : gapLoopAt === 'wire' ? 'Wire loop' : 'Gap loop'}
          items={[
            { label: 'Real I', value: gapLoopAt === 'wire' ? `${chargingA.toFixed(1)} A` : '0.0 A', tone: 'amber' },
            { label: 'ε₀ dΦ_E/dt', value: gapPrediction === null ? '?' : gapLoopAt === 'gap' ? `${dispA.toFixed(1)} A` : '0.0 A', tone: 'emerald' },
            { label: 'B (5 cm)', value: gapPrediction === null ? '?' : formatField(wireFluxDensityT(chargingA, GAP_LOOP_RADIUS_M)), tone: 'blue' },
          ]}
        >
          <div className="mx-bar-stack">
            <MetricBar label="Wire current I" valueText={`${chargingA.toFixed(1)} A`} fraction={chargingA / 5} tone="amber" />
            <MetricBar label="Gap ε₀ A (dE/dt)" sublabel={gapPrediction !== null ? `${(gapRate / 1e12).toFixed(1)}×10¹² V/m·s` : undefined} valueText={gapPrediction !== null ? `${dispA.toFixed(1)} A` : '?'} fraction={gapPrediction !== null ? dispA / 5 : 0} tone="emerald" />
          </div>
          {gapPrediction !== null ? (
            <p className="mx-micro-note">ε₀ = {EPSILON_0.toExponential(2)} F/m is tiny: E must change trillions of V/m per second to matter.</p>
          ) : null}
        </MetricGrid>
      ),
      equation: gapPrediction !== null ? {
        label: 'Ampère-Maxwell Law',
        formula: '∮ B · dl = μ₀ (I + ε₀ dΦ_E/dt)',
        note: 'In motors, I dominates by 10¹⁰×, so FEA drops the tiny ε₀ dΦ_E/dt term.',
      } : undefined,
    },
    {
      id: 'light',
      label: 'Light',
      shortLabel: 'Light',
      title: 'Each field makes the other',
      detail: 'Changing B makes E (0.3). Changing E makes B (0.4). Together, a ripple leaps across empty space.',
      question: 'Shake an electric charge. The coupled E and B disturbance…',
      done: wavePrediction !== null,
      hint: predictionHint(wavePrediction, 'travel', true, {
        predict: 'Pick 1–3 above to unleash the 3D electromagnetic wave!',
        tryIt: '',
        explain: 'E and B perpetually regenerate each other at c = 1/√(μ₀ε₀) = 299,792 km/s, the speed of light.',
      }),
      verdict: wavePrediction !== null ? {
        title: wavePrediction === 'travel' ? 'Predicted ✓: light is an EM wave' : 'Travels away at speed c!',
        detail: 'Try “20 kHz Drive”: a 10 cm motor is 1/150,000 of a wavelength, so fields act instantly across it.',
        tone: wavePrediction === 'travel' ? 'good' : 'warn',
      } : undefined,
      onQuickKey: (idx) => {
        const ids = ['fade', 'travel', 'stay'] as const;
        if (ids[idx]) setWavePrediction(ids[idx]);
      },
      accordion: {
        recommendedId: wavePrediction === null ? 'predict' : 'controls',
        items: [
          {
            id: 'predict',
            label: 'Predict: shake an electric charge',
            status: wavePrediction !== null ? 'done' : 'active',
            summary: wavePrediction === 'travel' ? 'Travels at speed c ✓' : wavePrediction === 'fade' ? 'Dies out nearby' : wavePrediction === 'stay' ? 'Stays trapped' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Predict">Shake an electric charge. The coupled E and B disturbance…</LessonQuestion>
                <LessonChoices
                  label="Wave prediction"
                  value={wavePrediction}
                  onChange={setWavePrediction}
                  correctId={wavePrediction !== null ? 'travel' : undefined}
                  options={[
                    { id: 'fade', label: 'Dies out right next to the charge' },
                    { id: 'travel', label: 'Travels away at one fixed speed (c)' },
                    { id: 'stay', label: 'Stays trapped at the charge' },
                  ]}
                />
              </>
            ),
          },
          {
            id: 'controls',
            label: 'Inspect EM spectrum & motor scale',
            status: wavePrediction !== null ? 'done' : 'locked',
            summary: `${source.label} · ${formatFrequency(source.hertz)}`,
            content: (
              <>
                <div className={`mx-verdict is-${wavePrediction === 'travel' ? 'good' : 'warn'}`} role="status">
                  <strong>{wavePrediction === 'travel' ? 'Predicted ✓: light is an EM wave' : 'Travels away at speed c!'}</strong>
                  <span>Try “20 kHz Drive”: a 10 cm motor is 1/150,000 of λ, so fields act instantly.</span>
                </div>
                <section className="mx-controls-card" aria-label="Spectrum controls">
                  <div className="mx-controls-head">
                    <span>Spectrum</span>
                    <strong>{formatFrequency(source.hertz)}</strong>
                  </div>
                  {!wave3DUnavailable ? (
                    <LessonSegmented
                      stretch
                      label="Wave view"
                      value={waveView}
                      onChange={setWaveView}
                      options={[
                        { id: '3d' as const, label: '3D Wave' },
                        { id: 'flat' as const, label: '2D Flat' },
                      ]}
                    />
                  ) : null}
                  <PresetRow
                    label="Wave frequencies"
                    options={WAVE_SOURCES.map((entry) => ({
                      id: entry.id,
                      label: entry.label,
                      active: entry.id === waveSource,
                      onClick: () => setWaveSource(entry.id),
                    }))}
                  />
                </section>
              </>
            ),
          },
        ],
      },
      centered: waveView !== '3d' || wave3DUnavailable,
      stageLabel: 'Electromagnetic Wave · E ⊥ B ⊥ c',
      stage: waveView === '3d' && !wave3DUnavailable ? (
        <div className="maxwell-wave-stage">
          <MaxwellWave3D
            running={wavePrediction !== null}
            waves={source.waves}
            hertz={source.hertz}
            sourceLabel={source.label}
            motorSizeM={MOTOR_SIZE_M}
            onUnavailable={() => setWave3DUnavailable(true)}
          />
          <p className="maxwell-wave-caption">
            {wavePrediction !== null
              ? `c = 1 ÷ √(μ₀ · ε₀) = ${(lightSpeedMPerS() / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })} km/s`
              : 'Pick a prediction to launch the wave'}
          </p>
        </div>
      ) : (
        <WavePicture
          revealed={wavePrediction !== null}
          waves={source.waves}
          hertz={source.hertz}
          sourceLabel={source.label}
        />
      ),
      inspectTitle: 'Motor vs. Wavelength',
      inspectSummary: wavePrediction !== null
        ? 'Why motors don’t radiate like antennas.'
        : 'Predict what happens to a coupled E and B disturbance in empty space.',
      inspect: (
        <MetricGrid
          title="Wave Scale"
          badge={wavePrediction !== null ? source.label : 'Predict first'}
          items={[
            { label: 'Frequency f', value: formatFrequency(source.hertz) },
            { label: 'Period T (1 cycle)', value: formatDuration(periodS(source.hertz)), tone: 'blue' },
            { label: 'Wavelength λ', value: wavePrediction !== null ? formatLength(wavelength) : '?', tone: 'amber' },
            { label: '10 cm motor', value: wavePrediction !== null ? `${wavelengthsAcross(MOTOR_SIZE_M, wavelength)} λ` : '?', tone: 'emerald' },
          ]}
        >
          {wavePrediction !== null ? (
            <p className="mx-micro-note">
              Each frequency band zooms space (λ) and slows time (T) so the wave fits on screen. A 10 cm motor at ≤ 20 kHz is tiny compared to λ, so fields act in sync everywhere!
            </p>
          ) : null}
        </MetricGrid>
      ),
      equation: wavePrediction !== null ? {
        label: 'Speed of Light',
        formula: 'c = 1 / √(μ₀ · ε₀)',
        note: 'Two lab constants from wires & capacitors predict the exact speed of light.',
      } : undefined,
    },
    {
      id: 'check',
      label: 'All 4 laws',
      shortLabel: '4 Laws',
      title: 'What motor FEA solves',
      detail: 'These four equations govern all of electromagnetism. A steady motor snapshot needs only two.',
      question: 'Given steady coil currents and magnets, which two laws does 2D motor FEA solve?',
      done: lawsShown,
      hint: solverAnswer === null
        ? { text: 'Steady currents have no free charges and nothing changing in time.' }
        : lawsShown
          ? { text: 'Yes! Gauss for B (closed loops) + Ampère (current makes B). Next: Lesson 0.5 (What is a Tesla?)!', tone: 'good' }
          : { text: 'Steady fields drop time derivatives (Faraday & Maxwell’s term) and have no net electric charge.', tone: 'bad' },
      onQuickKey: (idx) => {
        const ids = ['faraday-gauss-e', 'ampere-gauss-b', 'all'] as const;
        if (ids[idx]) setSolverAnswer(ids[idx]);
      },
      accordion: {
        recommendedId: lawsShown ? 'result' : 'check',
        items: [
          {
            id: 'check',
            label: 'Check: what 2D motor FEA solves',
            status: lawsShown ? 'done' : 'active',
            summary: lawsShown ? 'Ampère + Gauss B ✓' : undefined,
            content: (
              <>
                <LessonQuestion kicker="Check">Given steady coil currents and magnets, which two laws does 2D motor FEA solve?</LessonQuestion>
                <LessonChoices
                  label="Which laws FEA solves"
                  value={solverAnswer}
                  onChange={setSolverAnswer}
                  correctId="ampere-gauss-b"
                  options={[
                    { id: 'faraday-gauss-e', label: 'Faraday’s law + Gauss’s law for E' },
                    { id: 'ampere-gauss-b', label: 'Ampère’s law + Gauss’s law for B' },
                    { id: 'all', label: 'All four with displacement current' },
                  ]}
                />
                {solverAnswer && !lawsShown ? (
                  <div className="mx-verdict is-warn" role="status">
                    <strong>Steady snapshots drop d/dt terms</strong>
                    <span>Zero net electric charge and steady currents leave Gauss B + Ampère.</span>
                  </div>
                ) : null}
              </>
            ),
          },
          {
            id: 'result',
            label: 'All 4 laws mapped',
            status: lawsShown ? 'done' : 'locked',
            summary: lawsShown ? 'Magnetostatics ready → 0.5 Units' : undefined,
            content: (
              <div className="mx-verdict is-good" role="status">
                <strong>Yes ✓: Gauss for B + Ampère</strong>
                <span>Next in 0.5: put real numbers on tesla, weber, and ampere-turns (Faraday returns when the rotor spins!).</span>
              </div>
            ),
          },
        ],
      },
      centered: true,
      stageLabel: 'Maxwell’s Four Equations · Complete Map',
      stage: (
        <ol className="maxwell-laws" aria-label="Maxwell's four equations">
          {LAWS.map((law) => (
            <li key={law.name} className={lawsShown && law.kept ? 'is-kept' : lawsShown ? 'is-dropped' : ''}>
              <strong>{law.name}</strong>
              <span>{law.says}</span>
              <em>{law.formula}</em>
              <small>{lawsShown ? (law.kept ? law.keptNote ?? 'Solved in FEA' : 'Inactive at steady snapshot') : law.lesson}</small>
            </li>
          ))}
          <li className="is-note">
            <span>All 4 Maxwell laws mapped! Every field solve from Lesson 1 onward solves those two glowing amber laws on a triangle mesh. Next, Lesson 0.5 gives tesla and weber a size you can feel.</span>
          </li>
        </ol>
      ),
      inspectTitle: lawsShown ? 'All 4 Laws Mapped' : 'Motor FEA Core',
      inspectSummary: lawsShown
        ? 'Magnetostatics = Gauss B + Ampère.'
        : 'Pick the two laws 2D steady motor FEA solves.',
      inspect: (
        <MetricGrid
          title="FEA Solver Core"
          badge="Magneto2D"
          items={[
            { label: 'Steady FEA', value: lawsShown ? 'Gauss B + Ampère' : '?', tone: 'amber' },
            { label: 'Spinning EMF', value: 'Faraday’s Law', tone: 'blue' },
          ]}
        />
      ),
    },
  ];

  return (
    <StepLessonFrame
      lessonId={LESSON_ID}
      eyebrow="Chapter 0 · 0.4"
      title="Current, and Maxwell's Addition"
      steps={steps}
      stepId={stepId}
      onStep={(id) => setStepId(id as StepId)}
      inspectTitle="Current makes B"
      inspectSummary="Moving charge (and changing E) create circulating magnetic fields."
      motorTakeaway="Motor FEA solves Ampère + Gauss B on every rotor angle, then uses Faraday’s law across angles to compute Back-EMF and speed."
      terms={[
        { term: 'Circulation (∮ B·dl)', definition: 'B summed around a closed loop; equals μ₀ × enclosed current.' },
        { term: 'μ₀', definition: 'Permeability of free space, 4π × 10⁻⁷ H/m.' },
        { term: 'Displacement current', definition: 'Maxwell’s ε₀ dΦ_E/dt term: changing E makes B just like real current.' },
        { term: 'Magnetostatics', definition: 'Maxwell’s equations with steady currents, the core of motor FEA.' },
      ]}
      next={{ href: '/tutorials/units', label: '0.5 · What is a Tesla?' }}
      onBackToCatalog={onBackToCatalog}
      onRestart={onRestart}
      onHeaderProgressChange={onHeaderProgressChange}
    />
  );
};

export const LearningLessonAmpereMaxwell = restartable(LESSON_ID, AmpereMaxwellLab);
