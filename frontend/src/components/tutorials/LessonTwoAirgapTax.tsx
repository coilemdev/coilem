import React from 'react';
import type { AirgapTaxFieldData } from './lessonSolveTypes';
import { useLessonSolveClient } from './lessonSolveClient';
import { useLearningProgress } from './useLearningProgress';
import { clearLessonSession, oneOf, useLessonResume, useLessonSessionState } from './lessonSession';
import { MeshViewer } from './MeshViewer';
import { FieldTools, type FieldProbeReading } from './FieldTools';
import type { FieldMesh } from './fieldProbe';
import { MetricBar, MetricGrid, PresetRow, ProbeReadoutCard } from './foundationsShared';
import type {
  LearningLessonHeaderProgress,
  LearningLessonProgressStep,
  LearningLessonStage,
} from './lessonStage';
import { KnowledgeCheck } from './KnowledgeCheck';
import {
  LessonAccordion,
  LessonChoices,
  LessonDock,
  LessonDockGroup,
  LessonDockToggle,
  LessonGoal,
  LessonLab,
  LessonLabCanvas,
  LessonLabPanel,
  LessonLabStage,
  LessonLabViewport,
  LessonLink,
  LessonNextStep,
  LessonQuestion,
} from './lab/LessonLab';
import { Slider } from './lab/LessonControls';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import './learning.css';
import './maxwell.css';
import './airgap-tax.css';

interface LearningLessonTwoAirgapTaxProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

type Prediction = 'airgap' | 'steel' | 'magnet';
type LessonTwoStepId = 'predict' | 'solve' | 'check';

interface SolveRun {
  gapMm: number;
  gapBT: number;
  fluxMicroWb: number;
  data: AirgapTaxFieldData;
}

const LESSON_ID = 'airgap-tax';
const DEFAULT_GAP_MM = 6;
const POLE_FACE_AREA_MM2 = 120;
const IRON_PATH_MM = 80;
const IRON_RELATIVE_PERMEABILITY = 1000;
const MAGNET_LENGTH_MM = 36;
const MAGNET_REMANENCE_T = 1.30;
const MAGNET_RELATIVE_PERMEABILITY = 1.05;
const NOOP_GATE: readonly [[number, number], [number, number]] = [[0, 0], [0, 0]];
const GAP_PRESETS = [
  { gapMm: 6.0, label: '6.0 mm Wide' },
  { gapMm: 3.0, label: '3.0 mm Half' },
  { gapMm: 1.5, label: '1.5 mm Tight' },
  { gapMm: 0.5, label: '0.5 mm Motor' },
] as const;

const AIRGAP_SOLVE_CACHE = new Map<string, SolveRun>();

const LESSON_TWO_GOALS: Record<LessonTwoStepId, { shortLabel: string; label: string; title: string; detail: string }> = {
  predict: {
    shortLabel: 'Predict',
    label: 'Predict',
    title: 'Find the reluctance bottleneck',
    detail: 'Same N42 magnet, now wrapped in an M350 steel return yoke with two equal airgaps.',
  },
  solve: {
    shortLabel: 'Airgap Lab',
    label: 'Airgap Lab',
    title: 'Measure the airgap tax',
    detail: 'Shrink the two airgaps on real 2D FEA and measure how much flux climbs—and why it does not double.',
  },
  check: {
    shortLabel: 'Check',
    label: 'Check',
    title: 'Explain the trend',
    detail: 'Use your solved FEA curve on the right to answer 3 quick motor-circuit questions.',
  },
};

const QUIZ: KnowledgeCheckQuestion[] = [
  {
    id: 'airgap-dominates',
    prompt: 'Why does a short airgap dominate the reluctance budget?',
    options: [
      'Air has far lower permeability than electrical steel',
      'The airgap is physically the longest part of the loop',
      'Steel blocks magnetic flux',
    ],
    correctIndex: 0,
    explanation: 'Air has μᵣ ≈ 1 while unsaturated electrical steel has μᵣ ≈ 1,000+, so 1 mm of air resists flux as much as ~1 meter of steel.',
  },
  {
    id: 'two-gaps',
    prompt: 'This closed loop crosses two equal airgaps. What gap length belongs in the series budget?',
    options: ['g', '2g', 'g / 2'],
    correctIndex: 1,
    explanation: 'Flux crosses both the left and right gaps in series, so their reluctances add: g + g = 2g.',
  },
  {
    id: 'shrink-gap',
    prompt: 'What happens when the two airgaps are made smaller?',
    options: [
      'Loop reluctance falls and total flux rises',
      'Loop reluctance rises and total flux falls',
      'Only the FEA mesh density changes',
    ],
    correctIndex: 0,
    explanation: 'Shrinking 2g lowers external gap reluctance (ℛ_gap = 2g / μ₀A) so flux rises—though less than 2× because the N42 magnet’s own internal reluctance (μᵣ ≈ 1.05, nearly like air) stays in series.',
  },
];

const TERMS = [
  { term: 'Airgap (g)', definition: 'Air space between magnet and steel. Here flux crosses two gaps in series (total 2g).' },
  { term: 'Permeability (μᵣ)', definition: 'How easily a material carries flux. M350 steel is ~1,000× better than air.' },
  { term: 'Reluctance (ℛ)', definition: 'Magnetic resistance: ℓ / (μ₀ μᵣ A), in A·turns/Wb.' },
  { term: 'Magnet reluctance (ℛ_m)', definition: 'N42 has recoil permeability μᵣ ≈ 1.05 (almost like air), so the magnet’s own length sits in series with the airgaps.' },
  { term: 'MMF', definition: 'Magnetomotive force: the magnet’s driving push, spent across series reluctances.' },
  { term: 'Flux (Φ)', definition: 'Total field through a face, in µWb. Φ = B × area.' },
  { term: 'Fringing', definition: 'Field bulging outward around gap edges, captured by 2D FEA and missed by 1D hand math.' },
] as const;

const gapReluctance = (gapMm: number) => {
  const mu0 = 4 * Math.PI * 1e-7;
  const lengthM = 2 * gapMm * 1e-3;
  const areaM2 = POLE_FACE_AREA_MM2 * 1e-6;
  return lengthM / (mu0 * areaM2);
};

const gapMmfShare = (gapMm: number) => {
  const equivalentGapMm = 2 * gapMm;
  const equivalentIronMm = IRON_PATH_MM / IRON_RELATIVE_PERMEABILITY;
  return equivalentGapMm / (equivalentGapMm + equivalentIronMm);
};

const handModelFluxMicroWb = (gapMm: number) => {
  const equivalentMagnetMm = MAGNET_LENGTH_MM / MAGNET_RELATIVE_PERMEABILITY;
  const equivalentGapMm = 2 * gapMm;
  const equivalentIronMm = IRON_PATH_MM / IRON_RELATIVE_PERMEABILITY;
  const predictedBT = MAGNET_REMANENCE_T * equivalentMagnetMm
    / (equivalentMagnetMm + equivalentGapMm + equivalentIronMm);
  return predictedBT * POLE_FACE_AREA_MM2;
};

/** Interactive FEA vs 1D Reluctance Plot (Charcoal + Amber + Blue dashed). */
const AirgapFluxPlot: React.FC<{
  runs: SolveRun[];
  activeGapMm: number | null;
  onSelect: (gapMm: number) => void;
}> = ({ runs, activeGapMm, onSelect }) => {
  const sortedRuns = [...runs].sort((a, b) => a.gapMm - b.gapMm);
  const width = 340;
  const height = 216;
  const margin = { top: 22, right: 16, bottom: 42, left: 46 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const xMin = 0.5;
  const xMax = 8;

  // Always show full smooth 1D hand-model curve as reference!
  const modelCurvePoints = Array.from({ length: 31 }, (_, idx) => {
    const g = xMin + (idx / 30) * (xMax - xMin);
    return { g, flux: handModelFluxMicroWb(g) };
  });
  const maxFlux = Math.max(
    ...sortedRuns.map((r) => r.fluxMicroWb),
    ...modelCurvePoints.map((p) => p.flux),
    120,
  );
  const yMax = Math.max(40, Math.ceil((maxFlux * 1.12) / 20) * 20);
  const xTicks = [0.5, 2, 4, 6, 8];
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];
  const xFor = (gap: number) => margin.left + ((gap - xMin) / (xMax - xMin)) * plotW;
  const yFor = (flux: number) => margin.top + plotH - (flux / yMax) * plotH;

  const feaPath = sortedRuns.map((run) => `${xFor(run.gapMm).toFixed(1)},${yFor(run.fluxMicroWb).toFixed(1)}`).join(' ');
  const modelPath = modelCurvePoints.map((pt) => `${xFor(pt.g).toFixed(1)},${yFor(pt.flux).toFixed(1)}`).join(' ');
  const activeRun = sortedRuns.find((run) => activeGapMm !== null && Math.abs(activeGapMm - run.gapMm) < 0.01) ?? null;
  const activeModelFlux = activeRun ? handModelFluxMicroWb(activeRun.gapMm) : null;
  const activeDiffPct = activeRun && activeModelFlux ? ((activeRun.fluxMicroWb - activeModelFlux) / activeModelFlux) * 100 : null;

  return (
    <div className="airgap-tax-plot-wrap">
      <div className="airgap-tax-plot-legend" aria-label="Plot legend">
        <span className="is-fem">2D FEA (solved)</span>
        <span className="is-model">1D equation</span>
      </div>
      <svg
        className="airgap-tax-flux-plot"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Total north-face flux plotted against airgap length"
      >
        <g className="airgap-tax-plot-grid">
          {yTicks.map((tick) => (
            <line key={`y-${tick}`} x1={margin.left} y1={yFor(tick)} x2={width - margin.right} y2={yFor(tick)} />
          ))}
          {xTicks.map((tick) => (
            <line key={`x-${tick}`} x1={xFor(tick)} y1={margin.top} x2={xFor(tick)} y2={height - margin.bottom} />
          ))}
        </g>
        <g className="airgap-tax-plot-axes">
          <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height - margin.bottom} />
          <line x1={margin.left} y1={height - margin.bottom} x2={width - margin.right} y2={height - margin.bottom} />
        </g>
        <g className="airgap-tax-plot-ticks">
          {yTicks.map((tick) => (
            <text key={`yt-${tick}`} x={margin.left - 8} y={yFor(tick) + 3.5} textAnchor="end">{tick.toFixed(0)}</text>
          ))}
          {xTicks.map((tick) => (
            <text key={`xt-${tick}`} x={xFor(tick)} y={height - margin.bottom + 16} textAnchor="middle">{tick.toFixed(1)}</text>
          ))}
        </g>
        <text className="airgap-tax-plot-axis-title" x={12} y={margin.top + plotH / 2} transform={`rotate(-90 12 ${margin.top + plotH / 2})`} textAnchor="middle">
          Flux Φ (µWb)
        </text>
        <text className="airgap-tax-plot-axis-title" x={margin.left + plotW / 2} y={height - 6} textAnchor="middle">
          Each airgap g (mm)
        </text>

        <polyline className="airgap-tax-plot-line is-model" points={modelPath} />
        {sortedRuns.length > 1 ? <polyline className="airgap-tax-plot-line is-fem" points={feaPath} /> : null}

        <g className="airgap-tax-plot-points">
          {sortedRuns.map((run) => {
            const active = activeGapMm !== null && Math.abs(activeGapMm - run.gapMm) < 0.01;
            const x = xFor(run.gapMm);
            const y = yFor(run.fluxMicroWb);
            return (
              <g
                key={run.gapMm}
                className={active ? 'is-active' : ''}
                role="button"
                tabIndex={0}
                aria-label={`${run.gapMm.toFixed(1)} mm gap: ${run.fluxMicroWb.toFixed(1)} µWb`}
                onClick={() => onSelect(run.gapMm)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(run.gapMm); } }}
              >
                <circle className="airgap-tax-plot-hit" cx={x} cy={y} r="16" />
                {active ? <circle className="airgap-tax-plot-halo" cx={x} cy={y} r="10" /> : null}
                <circle className="airgap-tax-plot-dot" cx={x} cy={y} r={active ? 6 : 4.5} />
                <text className="airgap-tax-plot-value" x={x} y={y - 11} textAnchor="middle">{run.fluxMicroWb.toFixed(0)}</text>
              </g>
            );
          })}
        </g>
      </svg>
      {activeRun && activeModelFlux !== null && activeDiffPct !== null ? (
        <div className="airgap-tax-plot-comparison">
          <span>g = {activeRun.gapMm.toFixed(1)} mm</span>
          <strong className="is-amber">FEA {activeRun.fluxMicroWb.toFixed(1)} µWb</strong>
          <strong className="is-blue">1D {activeModelFlux.toFixed(1)} µWb</strong>
          <em>{activeDiffPct > 0 ? '+' : ''}{activeDiffPct.toFixed(0)}%</em>
        </div>
      ) : null}
      <p className="mx-micro-note">Click any amber FEA dot to jump back to that solved field. FEA captures edge fringing &amp; leakage.</p>
    </div>
  );
};

/** Interactive CAD-style schematic for Predict step — reacts to choice highlight! */
const AirgapFixtureDiagram: React.FC<{ gapMm: number; focus: Prediction | null }> = ({ gapMm, focus }) => {
  const visualGap = 24 + gapMm * 4.5;
  const magnetLeft = 270;
  const magnetWidth = 300;
  const magnetRight = magnetLeft + magnetWidth;
  const leftInner = magnetLeft - visualGap;
  const rightInner = magnetRight + visualGap;

  return (
    <svg className="airgap-tax-fixture" viewBox="0 0 840 480" role="img" aria-label="Bar magnet inside a steel return path with two equal airgaps">
      <defs>
        <marker id="airgapDimArrow" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto-start-reverse">
          <path d="M8,0 L0,4 L8,8 Z" fill="#fbbf24" />
        </marker>
      </defs>

      {/* Steel return yoke */}
      <path
        className={`airgap-tax-core${focus === 'steel' ? ' is-focus' : ''}`}
        d={`M${leftInner - 76} 342 V102 H${rightInner + 76} V342 H${rightInner} V176 H${leftInner} V342 Z`}
        fillRule="evenodd"
      />
      <text className="airgap-tax-part-label" x="420" y="126" textAnchor="middle">
        M350 ELECTRICAL STEEL RETURN YOKE (80 mm · μᵣ ≈ 1,000)
      </text>

      {/* N42 bar magnet */}
      <g className={`airgap-tax-magnet${focus === 'magnet' ? ' is-focus' : ''}`}>
        <rect x={magnetLeft} y="286" width={magnetWidth / 2} height="104" rx="6" className="is-south" />
        <rect x={magnetLeft + magnetWidth / 2} y="286" width={magnetWidth / 2} height="104" rx="6" className="is-north" />
        <text x={magnetLeft + 75} y="352">S</text>
        <text x={magnetLeft + 225} y="352">N</text>
      </g>

      {/* Two series airgaps */}
      <g className={`airgap-tax-gaps${focus === 'airgap' || focus === null ? ' is-highlighted' : ''}`}>
        <rect x={leftInner} y="298" width={visualGap} height="80" rx="3" />
        <line className="airgap-tax-gap-boundary" x1={leftInner} y1="290" x2={leftInner} y2="386" />
        <line className="airgap-tax-gap-boundary" x1={magnetLeft} y1="290" x2={magnetLeft} y2="386" />
        <line
          className="airgap-tax-gap-measure"
          x1={leftInner + 6}
          y1="338"
          x2={magnetLeft - 6}
          y2="338"
          markerStart="url(#airgapDimArrow)"
          markerEnd="url(#airgapDimArrow)"
        />

        <rect x={magnetRight} y="298" width={visualGap} height="80" rx="3" />
        <line className="airgap-tax-gap-boundary" x1={magnetRight} y1="290" x2={magnetRight} y2="386" />
        <line className="airgap-tax-gap-boundary" x1={rightInner} y1="290" x2={rightInner} y2="386" />
        <line
          className="airgap-tax-gap-measure"
          x1={magnetRight + 6}
          y1="338"
          x2={rightInner - 6}
          y2="338"
          markerStart="url(#airgapDimArrow)"
          markerEnd="url(#airgapDimArrow)"
        />
      </g>

      <g className="airgap-tax-gap-labels">
        <text x={(leftInner + magnetLeft) / 2} y="418">
          <tspan x={(leftInner + magnetLeft) / 2}>AIRGAP 1</tspan>
          <tspan x={(leftInner + magnetLeft) / 2} dy="21">g = {gapMm.toFixed(1)} mm</tspan>
        </text>
        <text x={(magnetRight + rightInner) / 2} y="418">
          <tspan x={(magnetRight + rightInner) / 2}>AIRGAP 2</tspan>
          <tspan x={(magnetRight + rightInner) / 2} dy="21">g = {gapMm.toFixed(1)} mm</tspan>
        </text>
      </g>

      {/* Closed magnetic loop path */}
      <path className="airgap-tax-loop-arrow" d={`M${magnetRight - 22} 266 H${rightInner + 34} V152 H${leftInner - 34} V266 H${magnetLeft + 22}`} />
      <text className="airgap-tax-loop-label" x="420" y="76">ONE CLOSED FLUX LOOP · 2 AIRGAPS IN SERIES (2g)</text>
    </svg>
  );
};

export const LearningLessonTwoAirgapTax: React.FC<LearningLessonTwoAirgapTaxProps> = ({
  onBackToCatalog,
  onBackHome,
  stage = 'design',
  onStageChange,
  onHeaderProgressChange,
}) => {
  const lessonStage: 'design' | 'solve' = stage === 'design' ? 'design' : 'solve';
  const [prediction, setPrediction] = useLessonSessionState<Prediction | null>(
    LESSON_ID, 'prediction', null, oneOf<Prediction>(['airgap', 'steel', 'magnet']),
  );
  const [gapMm, setGapMm] = useLessonSessionState(
    LESSON_ID, 'gapMm', DEFAULT_GAP_MM, (value) => typeof value === 'number' && value >= 0.5 && value <= 8,
  );
  const [solvedGapsMm, setSolvedGapsMm] = useLessonSessionState<number[]>(
    LESSON_ID, 'solvedGapsMm', [],
    (value) => Array.isArray(value) && value.length <= 16
      && value.every((g) => typeof g === 'number' && g >= 0.5 && g <= 8),
  );

  const [runs, setRuns] = React.useState<SolveRun[]>(() => {
    const cached = AIRGAP_SOLVE_CACHE.get(DEFAULT_GAP_MM.toFixed(1));
    return cached ? [cached] : [];
  });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [quizOpen, setQuizOpen] = React.useState(false);
  const [quizPassed, setQuizPassed] = React.useState(false);
  const [canvasView, setCanvasView] = React.useState<'2d' | 'fea'>('fea');
  const [showFieldLines, setShowFieldLines] = React.useState(true);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLSpanElement | null>(null);
  const [probeReading, setProbeReading] = React.useState<FieldProbeReading | null>(null);

  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const solveClient = useLessonSolveClient();
  const lessonComplete = isLessonComplete(LESSON_ID);

  const predictionDone = lessonComplete || prediction !== null;
  const predictionCorrect = prediction === 'airgap';

  const currentRun = runs.find((run) => Math.abs(run.gapMm - gapMm) < 0.01) ?? null;
  const activeRun = currentRun ?? runs[0] ?? null;
  const widestRun = runs.length ? runs.reduce((best, r) => (r.gapMm > best.gapMm ? r : best), runs[0]) : null;
  const narrowestRun = runs.length ? runs.reduce((best, r) => (r.gapMm < best.gapMm ? r : best), runs[0]) : null;
  const distinctGaps = new Set(runs.map((run) => run.gapMm.toFixed(1)));
  const comparisonReady = distinctGaps.size >= 2 && widestRun !== null && narrowestRun !== null && narrowestRun.gapMm <= widestRun.gapMm / 2 + 0.01;
  const labDone = lessonComplete || comparisonReady;

  const activeStepId: LessonTwoStepId = quizOpen
    ? 'check'
    : lessonStage === 'design' ? 'predict' : 'solve';

  const selectStep = React.useCallback((stepId: string) => {
    const next = stepId as LessonTwoStepId;
    if (next === 'predict') {
      setQuizOpen(false);
      onStageChange?.('design');
    } else if (next === 'solve' && predictionDone) {
      setQuizOpen(false);
      onStageChange?.('solve');
    } else if (next === 'check' && labDone) {
      onStageChange?.('solve');
      setQuizOpen(true);
    }
  }, [labDone, onStageChange, predictionDone]);

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => [
    { id: 'predict', label: 'Predict', complete: predictionDone, available: true },
    { id: 'solve', label: 'Airgap Lab', complete: labDone, available: predictionDone },
    { id: 'check', label: 'Check', complete: quizPassed || lessonComplete, available: labDone },
  ], [labDone, lessonComplete, predictionDone, quizPassed]);

  const onHeaderRef = React.useRef(onHeaderProgressChange);
  onHeaderRef.current = onHeaderProgressChange;
  React.useEffect(() => {
    onHeaderRef.current?.({
      lessonNumber: 2,
      lessonCount: 22,
      title: 'Close the Loop: The Airgap Tax',
      currentStepId: activeStepId,
      steps: progressSteps,
      onStepSelect: selectStep,
    });
  }, [activeStepId, progressSteps, selectStep]);

  React.useEffect(() => {
    if (quizPassed) setLessonComplete(LESSON_ID, true);
  }, [quizPassed, setLessonComplete]);

  React.useEffect(() => {
    if (stage === 'mesh') onStageChange?.('solve');
  }, [stage, onStageChange]);

  // Keyboard 1-3 quick prediction on Predict step
  React.useEffect(() => {
    if (activeStepId !== 'predict') return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const ids: readonly Prediction[] = ['airgap', 'steel', 'magnet'];
      if (event.key === '1' || event.key === '2' || event.key === '3') {
        setPrediction(ids[Number(event.key) - 1]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeStepId, setPrediction]);

  const solveGapAt = React.useCallback(async (targetGapMm: number) => {
    const key = targetGapMm.toFixed(1);
    const cached = AIRGAP_SOLVE_CACHE.get(key);
    if (cached) {
      setRuns((prev) => [cached, ...prev.filter((item) => Math.abs(item.gapMm - targetGapMm) >= 0.01)]);
      return cached;
    }
    const data = await solveClient.fetchAirgapTaxSolve(targetGapMm);
    const metrics = data.metrics;
    if (!metrics) throw new Error('The solver returned no magnetic-circuit measurements.');
    const run: SolveRun = {
      gapMm: targetGapMm,
      gapBT: metrics.working_gap_mean_b_t,
      fluxMicroWb: (metrics.north_face_flux_wb ?? 0) * 1e6,
      data,
    };
    AIRGAP_SOLVE_CACHE.set(key, run);
    setRuns((prev) => [run, ...prev.filter((item) => Math.abs(item.gapMm - targetGapMm) >= 0.01)]);
    return run;
  }, [solveClient]);

  const solveGaps = React.useCallback(async (gapsMm: readonly number[]) => {
    setBusy(true);
    setError(null);
    try {
      for (const target of gapsMm) await solveGapAt(target);
    } catch (solveErr) {
      setError(solveErr instanceof Error ? solveErr.message : 'The magnetic-field solve failed.');
    } finally {
      setBusy(false);
    }
  }, [solveGapAt]);

  // Auto-solve baseline gap immediately when entering Airgap Lab!
  React.useEffect(() => {
    if (lessonStage !== 'solve') return;
    if (runs.some((r) => Math.abs(r.gapMm - gapMm) < 0.01)) return;
    const timer = window.setTimeout(() => {
      void solveGaps([gapMm]);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [gapMm, lessonStage, runs, solveGaps]);

  React.useEffect(() => {
    if (runs.length > 0) setSolvedGapsMm(runs.map((r) => r.gapMm));
  }, [runs, setSolvedGapsMm]);

  useLessonResume(LESSON_ID, lessonStage, predictionDone ? () => {
    onStageChange?.('solve');
    if (solvedGapsMm.length > 0) void solveGaps([...solvedGapsMm].reverse());
  } : null);

  const restart = React.useCallback(() => {
    if (!window.confirm('Restart Lesson 2 from the beginning?')) return;
    clearLessonSession(LESSON_ID);
    setLessonComplete(LESSON_ID, false);
    setPrediction(null);
    setGapMm(DEFAULT_GAP_MM);
    setSolvedGapsMm([]);
    setRuns([]);
    setQuizOpen(false);
    setQuizPassed(false);
    onStageChange?.('design');
  }, [onStageChange, setGapMm, setLessonComplete, setPrediction, setSolvedGapsMm]);

  const selectPresetGap = (targetGap: number) => {
    setGapMm(targetGap);
    void solveGaps([targetGap]);
  };

  const activeMesh = React.useMemo<FieldMesh | null>(() => (
    activeRun?.data.az_nodal
      ? { nodes: activeRun.data.nodes_mm, triangles: activeRun.data.triangles, az: activeRun.data.az_nodal }
      : null
  ), [activeRun]);

  const currentGoal = LESSON_TWO_GOALS[activeStepId];
  const stepIndex = activeStepId === 'predict' ? 1 : activeStepId === 'solve' ? 2 : 3;
  const share = gapMmfShare(gapMm);
  const baseline6 = runs.find((r) => Math.abs(r.gapMm - 6) < 0.05) ?? widestRun;
  const fluxGainRatio = activeRun && baseline6 && baseline6.fluxMicroWb > 0
    ? activeRun.fluxMicroWb / baseline6.fluxMicroWb
    : null;
  const bestGainPct = widestRun && narrowestRun && widestRun.fluxMicroWb > 0
    ? Math.round(((narrowestRun.fluxMicroWb - widestRun.fluxMicroWb) / widestRun.fluxMicroWb) * 100)
    : null;

  const inspectPanel = (
    <LessonLabPanel
      side="inspect"
      kicker="Readout"
      title={activeStepId === 'predict' ? 'Reluctance Budget' : 'Airgap Tax Evidence'}
      summary={activeStepId === 'predict'
        ? 'Air vs. steel resistance around one closed magnetic loop.'
        : 'Real 2D Magneto2D FEA vs. 1D series reluctance model.'}
      label="Live measurements and reference"
      scrollTopKey={activeStepId}
    >
      {activeStepId === 'predict' ? (
        <MetricGrid
          title="Loop Path Comparison"
          badge="g = 6.0 mm"
          items={[
            { label: 'Two gaps (2g)', value: '12 mm', tone: 'amber' },
            { label: 'Steel yoke', value: '80 mm', tone: 'blue' },
            { label: 'Air MMF share', value: prediction ? `${(share * 100).toFixed(1)}%` : '?', tone: 'emerald' },
          ]}
        >
          {prediction ? (
            <div className="mx-bar-stack">
              <MetricBar label="Airgap reluctance (μᵣ = 1)" valueText={`${(share * 100).toFixed(1)}%`} fraction={share} tone="amber" />
              <MetricBar label="Steel yoke (μᵣ ≈ 1,000)" valueText={`${((1 - share) * 100).toFixed(1)}%`} fraction={1 - share} tone="blue" />
            </div>
          ) : (
            <p className="mx-micro-note">Pick 1–3 on the left to reveal how much of the magnet’s MMF is taxed by air vs. steel.</p>
          )}
        </MetricGrid>
      ) : (
        <>
          <section className="mx-readout-card" aria-label="Flux vs Airgap FEA plot">
            <div className="mx-readout-head">
              <h3>Flux Φ vs. Airgap g</h3>
              <span>{runs.length} solved</span>
            </div>
            <AirgapFluxPlot runs={runs} activeGapMm={activeRun?.gapMm ?? null} onSelect={selectPresetGap} />
          </section>

          <MetricGrid
            title="Active Gap Solve"
            badge={activeRun ? `g = ${activeRun.gapMm.toFixed(1)} mm` : 'Solving…'}
            items={[
              { label: 'Gap |B|', value: activeRun ? `${activeRun.gapBT.toFixed(2)} T` : '…', tone: 'amber' },
              { label: 'N-Face Φ', value: activeRun ? `${activeRun.fluxMicroWb.toFixed(0)} µWb` : '…', tone: 'emerald' },
              { label: 'vs. Wide', value: fluxGainRatio ? `${fluxGainRatio.toFixed(2)}×` : '1.00×', tone: 'blue' },
            ]}
          >
            <div className="mx-bar-stack">
              <MetricBar
                label="Airgap MMF tax (2g)"
                sublabel={`${(gapReluctance(gapMm) / 1e6).toFixed(1)} MA/Wb`}
                valueText={`${(share * 100).toFixed(1)}%`}
                fraction={share}
                tone="amber"
              />
              <MetricBar
                label="Steel yoke share"
                sublabel="M350-50A"
                valueText={`${((1 - share) * 100).toFixed(1)}%`}
                fraction={1 - share}
                tone="blue"
              />
            </div>
          </MetricGrid>

          {activeStepId === 'solve' ? (
            <ProbeReadoutCard reading={probeReading} hint="Hover anywhere on the 2D FEA field to probe real |B|." />
          ) : null}
        </>
      )}

      <section className="mx-equation-card" aria-label="Series reluctance formula">
        <span className="mx-equation-label">Full Series Circuit</span>
        <code>ℛ_total = ℛ_magnet + 2g/(μ₀A) + ℛ_steel</code>
        <p>Halving airgap g cuts external gap reluctance in half and lifts flux, but does not double it: the N42 magnet itself has μᵣ ≈ 1.05 (nearly air) and adds fixed internal reluctance in series.</p>
      </section>

      <section className="mx-takeaway-card" aria-label="Why motors care">
        <span>Why motors care</span>
        <strong>Every tenth of a millimeter of mechanical airgap taxes rotor flux and torque. High-performance motors hold 0.3–0.8 mm clearances to minimize this airgap tax.</strong>
      </section>

      <details className="mx-reference">
        <summary>Reference · Terms ({TERMS.length})</summary>
        <dl className="mx-terms-list">
          {TERMS.map((item) => (
            <div key={item.term}>
              <dt>{item.term}</dt>
              <dd>{item.definition}</dd>
            </div>
          ))}
        </dl>
      </details>
    </LessonLabPanel>
  );

  const renderViewDock = (unsolved: boolean) => {
    const inFea = !unsolved && canvasView === 'fea';
    const layersOff = !inFea;
    return (
      <LessonDock
        tabs={[
          { id: '2d', label: '2D', title: 'Clean 2D geometry without FEA overlays' },
          { id: 'fea', label: 'FEA', disabled: unsolved, title: unsolved ? 'Solving FEA…' : 'Solved 2D FEA field and hover probe' },
        ]}
        tab={inFea ? 'fea' : '2d'}
        onTab={(tab) => setCanvasView(tab as '2d' | 'fea')}
        end={inFea ? <span ref={setZoomSlot} /> : (unsolved ? 'Solving baseline…' : '2D geometry · switch to FEA for field')}
      >
        <LessonDockGroup label="Show">
          <LessonDockToggle pressed={showFieldLines} onChange={setShowFieldLines} disabled={layersOff}>
            Field lines
          </LessonDockToggle>
          <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={layersOff}>
            Flux density |B|
          </LessonDockToggle>
          <LessonDockToggle pressed={showMesh} onChange={setShowMesh} disabled={layersOff}>
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
      </LessonDock>
    );
  };

  return (
    <LessonLab className="airgap-tax-lab mx-lab">
      {/* LEFT PANEL */}
      <LessonLabPanel
        side="do"
        kicker="Chapter 1 · Lesson 2"
        title={currentGoal.title}
        goal={<LessonGoal step={stepIndex} total={3} title={currentGoal.title} detail={currentGoal.detail} />}
        label="Experiment"
        scrollTopKey={activeStepId}
        footer={
          activeStepId === 'predict' ? (
            <LessonNextStep restart={false}>
              <button
                type="button"
                className="learning-primary-button"
                disabled={!predictionDone}
                onClick={() => { setQuizOpen(false); onStageChange?.('solve'); }}
              >
                {predictionDone ? 'Next: Airgap Lab →' : 'Pick 1–3 above ↑'}
              </button>
              <div className="lesson-lab-next-row">
                <LessonLink onClick={onBackToCatalog}>← All lessons</LessonLink>
                <LessonLink onClick={restart}>Restart</LessonLink>
              </div>
            </LessonNextStep>
          ) : activeStepId === 'solve' ? (
            <LessonNextStep restart={false}>
              {comparisonReady ? (
                <button type="button" className="learning-primary-button" onClick={() => setQuizOpen(true)}>
                  Next: Check →
                </button>
              ) : (
                <button
                  type="button"
                  className="learning-primary-button"
                  disabled={busy}
                  onClick={() => selectPresetGap(gapMm > 3 ? 3.0 : 1.5)}
                >
                  {busy ? 'Solving FEA…' : `Try ${gapMm > 3 ? '3.0 mm Half' : '1.5 mm Tight'} →`}
                </button>
              )}
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => selectStep('predict')}>← Predict</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                <LessonLink onClick={restart}>Restart</LessonLink>
              </div>
            </LessonNextStep>
          ) : (
            <LessonNextStep restart={false}>
              {quizPassed || lessonComplete ? (
                <a className="learning-primary-button" href="/tutorials/current-field">Next: Current, Steel &amp; Saturation →</a>
              ) : (
                <button type="button" className="learning-primary-button" disabled>Complete check →</button>
              )}
              <div className="lesson-lab-next-row">
                <LessonLink variant="back" onClick={() => setQuizOpen(false)}>← Airgap Lab</LessonLink>
                <LessonLink onClick={onBackToCatalog}>All lessons</LessonLink>
                <LessonLink onClick={restart}>Restart</LessonLink>
              </div>
            </LessonNextStep>
          )
        }
      >
        {activeStepId === 'predict' ? (
          <LessonAccordion
            resetKey={activeStepId}
            recommendedId={prediction ? 'why' : 'predict'}
            items={[
              {
                id: 'predict',
                label: 'Predict: reluctance bottleneck',
                status: prediction ? 'done' : 'active',
                summary: prediction === 'airgap' ? 'Two airgaps ✓' : prediction === 'steel' ? 'Steel yoke (80 mm)' : prediction === 'magnet' ? 'N42 magnet' : undefined,
                content: (
                  <>
                    <LessonQuestion kicker="Predict">
                      Outside the magnet, which section adds most of the loop’s reluctance?
                    </LessonQuestion>
                    <LessonChoices
                      label="Reluctance bottleneck prediction"
                      value={prediction}
                      onChange={setPrediction}
                      correctId={prediction ? 'airgap' : undefined}
                      options={[
                        { id: 'steel', label: 'The steel return yoke', detail: '80 mm path wrapping the loop.' },
                        { id: 'airgap', label: 'The two airgaps', detail: 'Short (2×6 mm) openings across the path.' },
                        { id: 'magnet', label: 'The permanent magnet', detail: 'N42 source driving the loop.' },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: 'why',
                label: 'Why air dominates (99.3%)',
                status: prediction ? 'done' : 'locked',
                summary: prediction ? '12 mm air ≫ 80 mm steel' : undefined,
                content: (
                  <div className={`mx-verdict is-${predictionCorrect ? 'good' : 'warn'}`} role="status">
            <strong>{predictionCorrect ? 'Predicted ✓: air eats 99.3% of the budget' : 'The two airgaps dominate (99.3%)'}</strong>
            <span>80 mm of steel (μᵣ ≈ 1,000) equals just 0.08 mm of air, dwarfed by 12 mm of airgap.</span>
                  </div>
                ),
              },
            ]}
          />
        ) : activeStepId === 'solve' ? (
          <>
            <LessonAccordion
              resetKey={activeStepId}
              recommendedId={comparisonReady ? 'result' : 'gap'}
              items={[
                {
                  id: 'gap',
                  label: 'Set airgap g (2g total)',
                  status: comparisonReady ? 'done' : 'active',
                  summary: currentRun ? `g = ${gapMm.toFixed(1)} mm · ${currentRun.fluxMicroWb.toFixed(0)} µWb` : `g = ${gapMm.toFixed(1)} mm`,
                  content: (
                    <>
                      <section className="mx-controls-card" aria-label="Airgap size controls">
                        <div className="mx-controls-head">
                          <span>Each airgap (2g total)</span>
                          <strong>g = {gapMm.toFixed(1)} mm</strong>
                        </div>
                        <PresetRow
                          label="Airgap presets"
                          options={GAP_PRESETS.map((preset) => ({
                            id: String(preset.gapMm),
                            label: preset.label,
                            active: Math.abs(gapMm - preset.gapMm) < 0.01,
                            onClick: () => selectPresetGap(preset.gapMm),
                          }))}
                        />
                        <Slider
                          label="Custom airgap g"
                          unit="mm"
                          value={gapMm}
                          min={0.5}
                          max={8}
                          step={0.5}
                          onChange={setGapMm}
                        />
                        <div className="airgap-tax-solve-status">
                          <span>{busy ? 'Solving with Magneto2D…' : currentRun ? `✓ g = ${gapMm.toFixed(1)} mm solved (${currentRun.fluxMicroWb.toFixed(1)} µWb)` : `Solving g = ${gapMm.toFixed(1)} mm…`}</span>
                        </div>
                      </section>
                      <section className="airgap-tax-checklist" aria-label="Experiment checklist">
                        <div className={runs.length > 0 ? 'is-done' : ''}>
                          <span>{runs.length > 0 ? '✓' : '1'}</span>
                          <strong>Baseline solved ({widestRun ? `${widestRun.gapMm.toFixed(1)} mm` : '6.0 mm'})</strong>
                        </div>
                        <div className={comparisonReady ? 'is-done' : ''}>
                          <span>{comparisonReady ? '✓' : '2'}</span>
                          <strong>Halved gap solved (≤ {widestRun ? (widestRun.gapMm / 2).toFixed(1) : '3.0'} mm)</strong>
                        </div>
                      </section>
                    </>
                  ),
                },
                {
                  id: 'result',
                  label: 'Measured airgap tax',
                  status: comparisonReady ? 'done' : 'locked',
                  summary: comparisonReady && bestGainPct !== null ? `+${bestGainPct}% flux at tighter gap` : undefined,
                  content: (
                    <div className="mx-verdict is-good" role="status">
                      <strong>+{bestGainPct ?? 0}% flux from tighter airgaps</strong>
                      <span>Why +{bestGainPct ?? 0}% and not +100%? Halving 2g halves the external airgap tax, while the N42 magnet’s own internal reluctance (μᵣ ≈ 1.05) stays in series. Click step 1 to test smaller gaps.</span>
                    </div>
                  ),
                },
              ]}
            />
            {error ? <p className="lesson-lab-error">{error}</p> : null}
          </>
        ) : (
          <LessonAccordion
            resetKey={activeStepId}
            recommendedId="check"
            items={[
              {
                id: 'check',
                label: 'Explain the airgap tax',
                status: quizPassed || lessonComplete ? 'done' : 'active',
                summary: quizPassed || lessonComplete ? 'Passed ✓' : `${QUIZ.length} questions`,
                content: (
                  <p className="lesson-lab-note">
                    Answer the {QUIZ.length} questions on the stage using your solved FEA curve on the right.
                  </p>
                ),
              },
            ]}
          />
        )}
      </LessonLabPanel>

      {/* CENTER STAGE */}
      <LessonLabStage className={activeStepId === 'check' ? 'is-tall' : ''}>
        {activeStepId === 'predict' ? (
          <LessonLabViewport label="Closed Magnetic Circuit · Two Series Airgaps" hint="Select 1–3 to inspect each section" className="is-centered">
            <div className="airgap-tax-predict-visual">
              <AirgapFixtureDiagram gapMm={DEFAULT_GAP_MM} focus={prediction} />
            </div>
          </LessonLabViewport>
        ) : activeStepId === 'check' ? (
          <LessonLabViewport label={`Knowledge Check · ${QUIZ.length} Questions`} className="is-scroll">
            <KnowledgeCheck questions={QUIZ} onPassedChange={setQuizPassed} />
          </LessonLabViewport>
        ) : (
          <LessonLabCanvas className="airgap-tax-viewer">
            <LessonLabViewport
              label={`N42 Magnet + M350 Steel Yoke · g = ${(activeRun?.gapMm ?? gapMm).toFixed(1)} mm`}
              hint={busy ? 'Solving real 2D FEA…' : canvasView === 'fea' && activeRun ? 'Hover anywhere to probe real |B|' : '2D cross-section geometry (no FEA)'}
              className={canvasView === 'fea' && activeRun ? '' : 'is-centered'}
            >
              {canvasView === 'fea' && activeRun ? (
                <MeshViewer
                  meshData={activeRun.data}
                  embedded
                  compactEmbedded
                  toolbarMode="zoom-only"
                  zoomControlsSlot={zoomSlot}
                  showMeshEdges={showMesh}
                  showFieldIntensity={showFluxDensity}
                  smoothFieldIntensity
                  fieldLinesVisible={showFieldLines}
                  animateFieldArrows={showFieldLines}
                  viewportPanEnabled={false}
                  pointLabels={[
                    { xMm: -9, yMm: 0, label: 'S', tone: 'south' },
                    { xMm: 9, yMm: 0, label: 'N', tone: 'north' },
                  ]}
                  measurementGates={[{
                    x1Mm: 18 + activeRun.gapMm / 2,
                    y1Mm: -5,
                    x2Mm: 18 + activeRun.gapMm / 2,
                    y2Mm: 5,
                    labelXmm: 31 + activeRun.gapMm,
                    labelYmm: 0,
                    label: 'Airgap',
                    detail: `${activeRun.gapMm.toFixed(1)} mm`,
                  }]}
                  modelOverlay={activeMesh ? (
                    <FieldTools
                      tool="probe"
                      mesh={activeMesh}
                      bounds={{ xMin: -54, xMax: 54, yMin: -34, yMax: 34 }}
                      lines={[]}
                      onTrace={() => undefined}
                      gate={NOOP_GATE}
                      onGateChange={() => undefined}
                      onProbeChange={setProbeReading}
                    />
                  ) : undefined}
                />
              ) : (
                <div className="airgap-tax-predict-visual">
                  <AirgapFixtureDiagram gapMm={gapMm} focus="airgap" />
                </div>
              )}
            </LessonLabViewport>
            {renderViewDock(!activeRun)}
          </LessonLabCanvas>
        )}
      </LessonLabStage>

      {/* RIGHT PANEL */}
      {inspectPanel}
    </LessonLab>
  );
};
