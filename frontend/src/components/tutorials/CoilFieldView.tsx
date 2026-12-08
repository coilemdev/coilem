import React from 'react';
import { MeshViewer } from './MeshViewer';
import { FieldTools, type FieldProbeReading } from './FieldTools';
import type { FieldMesh } from './fieldProbe';
import { LessonDock, LessonDockGroup, LessonDockToggle, LessonLabCanvas, LessonLabViewport } from './lab/LessonLab';
import { useLessonSolveClient } from './lessonSolveClient';
import type { CoilFieldData } from './lessonSolveTypes';
import { formatField } from './unitsLab';

/**
 * Units Primer — Real 2D FEA Straight Coil (Solenoid) viewer.
 *
 * Uses a module-level solve cache so flipping between Coil A (10×4 A) and
 * Coil B (40×1 A) is instant, proving only the ampere-turn product N·I matters.
 */

const FLUX_DENSITY_RANGE = { low: 0, high: 3e-3 } as const;
const COIL_SHAPE = { lengthMm: 36, openingMm: 12, thicknessMm: 2 } as const;
const NOOP_GATE: readonly [[number, number], [number, number]] = [[0, 0], [0, 0]];
const COIL_SOLVE_CACHE = new Map<number, CoilFieldData>();

function CoilWinding({ turns, lengthMm, openingMm, thicknessMm }: { turns: number; lengthMm: number; openingMm: number; thicknessMm: number }) {
  const pitch = lengthMm / turns;
  const radius = Math.min(thicknessMm / 2, pitch / 2) * 0.86;
  const rowY = openingMm / 2 + thicknessMm / 2;
  const mark = radius * 0.55;
  return (
    <g className="coil-winding">
      {[1, -1].map((side) => (
        <rect
          key={side}
          className="coil-winding-strip"
          x={-lengthMm / 2}
          y={side > 0 ? openingMm / 2 : -openingMm / 2 - thicknessMm}
          width={lengthMm}
          height={thicknessMm}
        />
      ))}
      {Array.from({ length: turns }, (_, index) => {
        const x = -lengthMm / 2 + (index + 0.5) * pitch;
        return (
          <React.Fragment key={index}>
            <circle className="coil-winding-wire" cx={x} cy={rowY} r={radius} />
            <circle className="coil-winding-mark" cx={x} cy={rowY} r={radius * 0.3} />
            <circle className="coil-winding-wire" cx={x} cy={-rowY} r={radius} />
            <path
              className="coil-winding-cross"
              d={`M ${x - mark} ${-rowY - mark} L ${x + mark} ${-rowY + mark} M ${x - mark} ${-rowY + mark} L ${x + mark} ${-rowY - mark}`}
              strokeWidth={radius * 0.3}
            />
          </React.Fragment>
        );
      })}
    </g>
  );
}

function CoilGeometry({ turns }: { turns: number }) {
  const { lengthMm, openingMm, thicknessMm } = COIL_SHAPE;
  const outer = openingMm / 2 + thicknessMm;
  return (
    <svg className="coil-geometry" viewBox="-36 -22 72 44" role="img" aria-label={`A straight coil of ${turns} turns, cut along its axis`}>
      <line className="coil-geometry-axis" x1="-32" y1="0" x2="32" y2="0" />
      <g transform="scale(1 -1)"><CoilWinding turns={turns} lengthMm={lengthMm} openingMm={openingMm} thicknessMm={thicknessMm} /></g>
      <text className="coil-geometry-label" x="0" y={-outer - 2.4} textAnchor="middle">⊙ current out of screen</text>
      <text className="coil-geometry-label" x="0" y={outer + 4.4} textAnchor="middle">⊗ current into screen</text>
      <text className="coil-geometry-note" x="0" y="-1.1" textAnchor="middle">{turns} turns · {lengthMm} mm long · {openingMm} mm bore</text>
      <text className="coil-geometry-note" x="31" y="2.8" textAnchor="end">axis</text>
    </svg>
  );
}

interface CoilFieldViewProps {
  turns: number;
  currentA: number;
  active: boolean;
  onSolved?: (data: CoilFieldData | null) => void;
  onProbeChange?: (reading: FieldProbeReading | null) => void;
}

type SolveState =
  | { status: 'idle' }
  | { status: 'solving' }
  | { status: 'solved'; data: CoilFieldData }
  | { status: 'failed'; message: string };

export const CoilFieldView: React.FC<CoilFieldViewProps> = ({
  turns, currentA, active, onSolved, onProbeChange,
}) => {
  const solveClient = useLessonSolveClient();
  const ampereTurns = Math.round(turns * currentA * 10) / 10;
  const [state, setState] = React.useState<SolveState>(() => {
    const cached = active ? COIL_SOLVE_CACHE.get(ampereTurns) : undefined;
    return cached ? { status: 'solved', data: cached } : { status: 'idle' };
  });
  const [shown, setShown] = React.useState<CoilFieldData | null>(() => (active ? COIL_SOLVE_CACHE.get(ampereTurns) ?? null : null));
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [showCoil, setShowCoil] = React.useState(true);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLDivElement | null>(null);

  const onSolvedRef = React.useRef(onSolved);
  onSolvedRef.current = onSolved;

  React.useEffect(() => {
    if (!active || ampereTurns <= 0) {
      setState({ status: 'idle' });
      onSolvedRef.current?.(null);
      return undefined;
    }
    const cached = COIL_SOLVE_CACHE.get(ampereTurns);
    if (cached) {
      setShown(cached);
      setState({ status: 'solved', data: cached });
      onSolvedRef.current?.(cached);
      return undefined;
    }
    let cancelled = false;
    setState({ status: 'solving' });
    const timer = window.setTimeout(() => {
      solveClient.fetchCoilFieldSolve(ampereTurns).then((data) => {
        COIL_SOLVE_CACHE.set(ampereTurns, data);
        if (cancelled) return;
        setShown(data);
        setState({ status: 'solved', data });
        onSolvedRef.current?.(data);
      }).catch((error: unknown) => {
        if (cancelled) return;
        setState({ status: 'failed', message: error instanceof Error ? error.message : 'The coil solve failed.' });
      });
    }, 140);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [active, ampereTurns, solveClient]);

  const mesh = React.useMemo<FieldMesh | null>(() => (
    shown?.az_nodal ? { nodes: shown.nodes_mm, triangles: shown.triangles, az: shown.az_nodal } : null
  ), [shown]);

  const solved = state.status === 'solved' ? state.data : null;
  const outY = shown ? shown.coil_opening_mm / 2 + shown.coil_winding_thickness_mm + 7 : 0;
  const hasSolvedView = Boolean(shown && active && ampereTurns > 0);
  const hint = !active
    ? 'Predict first to run real 2D FEA'
    : state.status === 'solving'
      ? 'Solving 2D FEA…'
      : state.status === 'failed'
        ? state.message
        : solved
          ? `Center |B| = ${formatField(solved.centre_b_t)} · Hover to probe`
          : 'Turn current up to solve';

  return (
    <LessonLabCanvas>
      <LessonLabViewport
        label={`${turns} turns × ${currentA.toFixed(1)} A${active ? ` = ${ampereTurns.toFixed(0)} A·turns` : ''}`}
        hint={hint}
        className={hasSolvedView ? '' : 'is-centered'}
      >
        {hasSolvedView && shown ? (
          <MeshViewer
            meshData={shown}
            embedded
            compactEmbedded
            toolbarMode="zoom-only"
            zoomControlsSlot={zoomSlot}
            showMeshEdges={showMesh}
            showFieldIntensity={showFluxDensity}
            fieldIntensityRange={FLUX_DENSITY_RANGE}
            smoothFieldIntensity
            fieldLinesVisible
            animateFieldArrows
            viewportPanEnabled={false}
            pointLabels={[
              { xMm: 0, yMm: outY, label: '⊙', tone: 'neutral' },
              { xMm: 0, yMm: -outY, label: '⊗', tone: 'neutral' },
            ]}
            modelOverlay={(
              <>
                {showCoil ? (
                  <CoilWinding
                    turns={turns}
                    lengthMm={shown.coil_length_mm}
                    openingMm={shown.coil_opening_mm}
                    thicknessMm={shown.coil_winding_thickness_mm}
                  />
                ) : null}
                {mesh ? (
                  <FieldTools
                    tool="probe"
                    mesh={mesh}
                    bounds={{ xMin: -46, xMax: 46, yMin: -32, yMax: 32 }}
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
        ) : (
          <div className="coil-geometry-frame">
            <CoilGeometry turns={turns} />
            <p>{active ? 'Turn the current up to solve the coil.' : 'Straight solenoid cross-section: copper turns carry current out (⊙) on top and in (⊗) below.'}</p>
          </div>
        )}
      </LessonLabViewport>
      <LessonDock
        tabs={[{ id: '2d', label: '2D FEA' }]}
        tab="2d"
        onTab={() => undefined}
        end={hasSolvedView ? <div ref={setZoomSlot} className="lesson-lab-dock-zoom-slot" /> : '0 – 3 mT fixed color scale'}
      >
        <LessonDockGroup label="Show">
          <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={!hasSolvedView}>
            Flux density |B|
          </LessonDockToggle>
          <LessonDockToggle pressed={showCoil} onChange={setShowCoil} disabled={!hasSolvedView}>
            Copper turns
          </LessonDockToggle>
          <LessonDockToggle pressed={showMesh} onChange={setShowMesh} disabled={!hasSolvedView}>
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
      </LessonDock>
    </LessonLabCanvas>
  );
};
