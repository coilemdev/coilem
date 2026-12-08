import React from 'react';
import {
  createFieldSpatialIndex,
  sampleBIndexed,
  traceFieldLine,
  type FieldMesh,
  type FieldPoint,
  type FieldSpatialIndex,
} from './fieldProbe';
import './field-tools.css';

/**
 * Interactive field reading overlays drawn over MeshViewer in the solver's
 * millimeter coordinates (pass as `modelOverlay`):
 *
 * - 'probe': live hover compass needle + |B| readout at 60fps via spatial index.
 * - 'trace': click anywhere to draw the iso-Az field line through that point.
 * - 'gate': draggable flux window with two handles to measure Φ = B × A.
 *
 * The parent SVG group flips y, so nothing here draws upright text.
 */

export type FieldTool = 'none' | 'probe' | 'trace' | 'gate';

export interface FieldProbeReading {
  xMm: number;
  yMm: number;
  bx: number;
  by: number;
  magnitudeT: number;
  angleDeg: number;
}

export interface TracedLine {
  id: number;
  seed: FieldPoint;
  points: FieldPoint[];
  closed: boolean;
  bAtSeedT: number;
}

interface FieldToolsProps {
  tool: FieldTool;
  mesh: FieldMesh;
  /** Optional prebuilt index so parent can share it across renders. */
  spatialIndex?: FieldSpatialIndex | null;
  /** The solved domain, in mm: the tools stay inside it. */
  bounds: { xMin: number; xMax: number; yMin: number; yMax: number };
  lines: readonly TracedLine[];
  onTrace: (line: Omit<TracedLine, 'id'>) => void;
  gate: readonly [FieldPoint, FieldPoint];
  onGateChange: (gate: [FieldPoint, FieldPoint]) => void;
  onProbeChange?: (reading: FieldProbeReading | null) => void;
}

type GateGrip = 'a' | 'b' | 'body';

export const FieldTools: React.FC<FieldToolsProps> = ({
  tool,
  mesh,
  spatialIndex,
  bounds,
  lines,
  onTrace,
  gate,
  onGateChange,
  onProbeChange,
}) => {
  const groupRef = React.useRef<SVGGElement | null>(null);
  const dragRef = React.useRef<{ grip: GateGrip; from: FieldPoint; gate: [FieldPoint, FieldPoint] } | null>(null);
  const [hoverProbe, setHoverProbe] = React.useState<FieldProbeReading | null>(null);
  const fallbackIndex = React.useMemo(
    () => (spatialIndex ? null : createFieldSpatialIndex(mesh)),
    [mesh, spatialIndex],
  );
  const index = spatialIndex ?? fallbackIndex;

  React.useEffect(() => {
    if (tool !== 'probe' && tool !== 'trace') {
      setHoverProbe(null);
      onProbeChange?.(null);
    }
  }, [tool, onProbeChange]);

  const toModel = React.useCallback((clientX: number, clientY: number): FieldPoint | null => {
    const group = groupRef.current;
    const matrix = group?.getScreenCTM();
    const svg = group?.ownerSVGElement;
    if (!group || !matrix || !svg) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    return [local.x, local.y];
  }, []);

  const clamp = React.useCallback((point: FieldPoint): FieldPoint => [
    Math.min(bounds.xMax - 1, Math.max(bounds.xMin + 1, point[0])),
    Math.min(bounds.yMax - 1, Math.max(bounds.yMin + 1, point[1])),
  ], [bounds]);

  React.useEffect(() => {
    if (tool !== 'gate') return undefined;
    const move = (event: MouseEvent) => {
      const drag = dragRef.current;
      const at = drag ? toModel(event.clientX, event.clientY) : null;
      if (!drag || !at) return;
      const dx = at[0] - drag.from[0];
      const dy = at[1] - drag.from[1];
      const [a, b] = drag.gate;
      if (drag.grip === 'a') onGateChange([clamp([a[0] + dx, a[1] + dy]), b]);
      else if (drag.grip === 'b') onGateChange([a, clamp([b[0] + dx, b[1] + dy])]);
      else {
        const nextA = clamp([a[0] + dx, a[1] + dy]);
        const nextB = clamp([b[0] + dx, b[1] + dy]);
        const shift: FieldPoint = [
          Math.abs(nextA[0] - a[0]) < Math.abs(nextB[0] - b[0]) ? nextA[0] - a[0] : nextB[0] - b[0],
          Math.abs(nextA[1] - a[1]) < Math.abs(nextB[1] - b[1]) ? nextA[1] - a[1] : nextB[1] - b[1],
        ];
        onGateChange([[a[0] + shift[0], a[1] + shift[1]], [b[0] + shift[0], b[1] + shift[1]]]);
      }
    };
    const stop = () => { dragRef.current = null; };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', stop);
    };
  }, [clamp, onGateChange, toModel, tool]);

  const grab = (grip: GateGrip) => (event: React.MouseEvent) => {
    const from = toModel(event.clientX, event.clientY);
    if (!from || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = { grip, from, gate: [gate[0], gate[1]] };
  };

  const handlePointerMove = (event: React.MouseEvent) => {
    if (!index) return;
    const at = toModel(event.clientX, event.clientY);
    if (!at) return;
    const sample = sampleBIndexed(index, at[0], at[1]);
    if (!sample) {
      setHoverProbe(null);
      onProbeChange?.(null);
      return;
    }
    const reading: FieldProbeReading = {
      xMm: at[0],
      yMm: at[1],
      bx: sample.bx,
      by: sample.by,
      magnitudeT: sample.magnitude,
      angleDeg: Math.atan2(sample.by, sample.bx) * (180 / Math.PI),
    };
    setHoverProbe(reading);
    onProbeChange?.(reading);
  };

  const handlePointerLeave = () => {
    setHoverProbe(null);
    onProbeChange?.(null);
  };

  const probeArrow = React.useMemo(() => {
    if (!hoverProbe || hoverProbe.magnitudeT <= 1e-6) return null;
    const ux = hoverProbe.bx / hoverProbe.magnitudeT;
    const uy = hoverProbe.by / hoverProbe.magnitudeT;
    // Scale arrow length gently with log strength so both strong & weak regions read clearly.
    const len = 3.2 + Math.min(3.8, Math.log10(1 + hoverProbe.magnitudeT * 20) * 2.4);
    const tipX = hoverProbe.xMm + ux * len;
    const tipY = hoverProbe.yMm + uy * len;
    const backX = hoverProbe.xMm - ux * (len * 0.45);
    const backY = hoverProbe.yMm - uy * (len * 0.45);
    const perpX = -uy;
    const perpY = ux;
    const headBaseX = tipX - ux * 1.45;
    const headBaseY = tipY - uy * 1.45;
    const head = `${tipX.toFixed(2)},${tipY.toFixed(2)} ${(headBaseX + perpX * 0.85).toFixed(2)},${(headBaseY + perpY * 0.85).toFixed(2)} ${(headBaseX - perpX * 0.85).toFixed(2)},${(headBaseY - perpY * 0.85).toFixed(2)}`;
    return { backX, backY, tipX, tipY, head };
  }, [hoverProbe]);

  return (
    <g ref={groupRef} className={`field-tools is-${tool}`}>
      {lines.map((line) => (
        <g key={line.id} className="field-tools-trace">
          <path
            d={`M ${line.points.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' L ')}${line.closed ? ' Z' : ''}`}
            pathLength={1}
          />
          <circle cx={line.seed[0]} cy={line.seed[1]} r={0.9} />
        </g>
      ))}
      {tool === 'probe' || tool === 'trace' ? (
        <rect
          className={`field-tools-catch${tool === 'probe' ? ' is-probe' : ''}`}
          x={bounds.xMin}
          y={bounds.yMin}
          width={bounds.xMax - bounds.xMin}
          height={bounds.yMax - bounds.yMin}
          onMouseMove={handlePointerMove}
          onMouseLeave={handlePointerLeave}
          onMouseDown={tool === 'trace' ? (event) => event.stopPropagation() : undefined}
          onClick={tool === 'trace' ? (event) => {
            const seed = toModel(event.clientX, event.clientY);
            const traced = seed ? traceFieldLine(mesh, seed) : null;
            if (seed && traced) onTrace({ seed, ...traced });
          } : undefined}
        />
      ) : null}
      {hoverProbe && probeArrow ? (
        <g className="field-tools-probe" pointerEvents="none">
          <circle className="field-tools-probe-ring" cx={hoverProbe.xMm} cy={hoverProbe.yMm} r={1.8} />
          <line
            className="field-tools-probe-shaft"
            x1={probeArrow.backX}
            y1={probeArrow.backY}
            x2={probeArrow.tipX}
            y2={probeArrow.tipY}
          />
          <polygon className="field-tools-probe-head" points={probeArrow.head} />
          <circle className="field-tools-probe-dot" cx={hoverProbe.xMm} cy={hoverProbe.yMm} r={0.65} />
        </g>
      ) : null}
      {tool === 'gate' ? (
        <g className="field-tools-gate">
          <line className="field-tools-gate-grab" x1={gate[0][0]} y1={gate[0][1]} x2={gate[1][0]} y2={gate[1][1]} onMouseDown={grab('body')} />
          <line className="field-tools-gate-line" x1={gate[0][0]} y1={gate[0][1]} x2={gate[1][0]} y2={gate[1][1]} />
          <circle cx={gate[0][0]} cy={gate[0][1]} r={1.6} onMouseDown={grab('a')} />
          <circle cx={gate[1][0]} cy={gate[1][1]} r={1.6} onMouseDown={grab('b')} />
        </g>
      ) : null}
    </g>
  );
};
