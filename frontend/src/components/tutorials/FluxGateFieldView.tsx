import React from 'react';
import { MeshViewer } from './MeshViewer';
import { FieldTools, type FieldProbeReading } from './FieldTools';
import type { FieldMesh } from './fieldProbe';
import { LessonDock, LessonDockGroup, LessonDockToggle, LessonLabCanvas, LessonLabViewport } from './lab/LessonLab';
import { useLessonSolveClient } from './lessonSolveClient';
import type { AirgapTaxFieldData } from './lessonSolveTypes';

/**
 * Units Primer — Flux Window on a real 2D FEA airgap solve, paired with the
 * 3D Uniform-Field Lattice via a unified LessonDock tab bar.
 */

export const FLUX_GATE_AIRGAP_MM = 4;
export const FLUX_GATE_CENTER_MM: readonly [number, number] = [18 + FLUX_GATE_AIRGAP_MM / 2, 0];
const NOOP_GATE: readonly [[number, number], [number, number]] = [[0, 0], [0, 0]];
let CACHED_GAP_DATA: AirgapTaxFieldData | null = null;

export function fluxGateEnds(lengthMm: number, tiltDeg: number): [[number, number], [number, number]] {
  const tilt = (tiltDeg * Math.PI) / 180;
  const dx = (lengthMm / 2) * Math.sin(tilt);
  const dy = (lengthMm / 2) * Math.cos(tilt);
  const [cx, cy] = FLUX_GATE_CENTER_MM;
  return [[cx - dx, cy - dy], [cx + dx, cy + dy]];
}

interface FluxGateFieldViewProps {
  mode: 'solved' | 'definition';
  onModeChange: (mode: 'solved' | 'definition') => void;
  lengthMm: number;
  tiltDeg: number;
  gateDetail: string;
  onSolved: (data: AirgapTaxFieldData) => void;
  onProbeChange?: (reading: FieldProbeReading | null) => void;
  threeView: React.ReactNode;
}

export const FluxGateFieldView: React.FC<FluxGateFieldViewProps> = ({
  mode,
  onModeChange,
  lengthMm,
  tiltDeg,
  gateDetail,
  onSolved,
  onProbeChange,
  threeView,
}) => {
  const solveClient = useLessonSolveClient();
  const [data, setData] = React.useState<AirgapTaxFieldData | null>(CACHED_GAP_DATA);
  const [error, setError] = React.useState<string | null>(null);
  const [showFluxDensity, setShowFluxDensity] = React.useState(true);
  const [showMesh, setShowMesh] = React.useState(false);
  const [zoomSlot, setZoomSlot] = React.useState<HTMLDivElement | null>(null);
  const onSolvedRef = React.useRef(onSolved);
  onSolvedRef.current = onSolved;

  React.useEffect(() => {
    if (CACHED_GAP_DATA) {
      onSolvedRef.current(CACHED_GAP_DATA);
      return undefined;
    }
    let cancelled = false;
    solveClient.fetchAirgapTaxSolve(FLUX_GATE_AIRGAP_MM).then((solved) => {
      CACHED_GAP_DATA = solved;
      if (cancelled) return;
      setData(solved);
      onSolvedRef.current(solved);
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'The field solve failed.');
    });
    return () => { cancelled = true; };
  }, [solveClient]);

  const mesh = React.useMemo<FieldMesh | null>(() => (
    data?.az_nodal ? { nodes: data.nodes_mm, triangles: data.triangles, az: data.az_nodal } : null
  ), [data]);

  const [[x1, y1], [x2, y2]] = fluxGateEnds(lengthMm, tiltDeg);
  const is2D = mode === 'solved';

  return (
    <LessonLabCanvas>
      <LessonLabViewport
        label={is2D ? 'Airgap Flux Window · Real 2D FEA' : 'Uniform Field · 3D Weber Window'}
        hint={is2D ? (error ?? (data ? 'Hover anywhere to probe |B|' : 'Solving 2D FEA…')) : 'Amber arrows pierce the emerald window'}
      >
        {is2D ? (
          data ? (
            <MeshViewer
              meshData={data}
              embedded
              compactEmbedded
              toolbarMode="zoom-only"
              zoomControlsSlot={zoomSlot}
              showMeshEdges={showMesh}
              showFieldIntensity={showFluxDensity}
              smoothFieldIntensity
              fieldLinesVisible
              animateFieldArrows
              viewportPanEnabled={false}
              pointLabels={[
                { xMm: -9, yMm: 0, label: 'S', tone: 'south' },
                { xMm: 9, yMm: 0, label: 'N', tone: 'north' },
              ]}
              measurementGates={[{
                x1Mm: x1, y1Mm: y1, x2Mm: x2, y2Mm: y2,
                labelXmm: 33 + FLUX_GATE_AIRGAP_MM, labelYmm: -12,
                label: 'Window', detail: gateDetail,
              }]}
              modelOverlay={mesh ? (
                <FieldTools
                  tool="probe"
                  mesh={mesh}
                  bounds={{ xMin: -54, xMax: 54, yMin: -34, yMax: 34 }}
                  lines={[]}
                  onTrace={() => undefined}
                  gate={NOOP_GATE}
                  onGateChange={() => undefined}
                  onProbeChange={onProbeChange}
                />
              ) : undefined}
            />
          ) : (
            <p className="coil-field-view-empty">{error ?? 'Solving real 2D airgap FEA…'}</p>
          )
        ) : threeView}
      </LessonLabViewport>
      <LessonDock
        tabs={[
          { id: 'solved', label: '2D FEA' },
          { id: 'definition', label: '3D Window' },
        ]}
        tab={mode}
        onTab={(id) => onModeChange(id as 'solved' | 'definition')}
        end={is2D && data ? <div ref={setZoomSlot} className="lesson-lab-dock-zoom-slot" /> : 'Drag to orbit · Scroll to zoom'}
      >
        <LessonDockGroup label="Show">
          <LessonDockToggle pressed={showFluxDensity} onChange={setShowFluxDensity} disabled={!is2D || !data}>
            Flux density |B|
          </LessonDockToggle>
          <LessonDockToggle pressed={showMesh} onChange={setShowMesh} disabled={!is2D || !data}>
            Mesh
          </LessonDockToggle>
        </LessonDockGroup>
      </LessonDock>
    </LessonLabCanvas>
  );
};
