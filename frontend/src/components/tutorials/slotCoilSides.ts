import { windingTurnDots, type WindingTurnDots } from '../../public/windingTurnDots';
import { concentratedSlotSides } from '../../public/toothCoils';

type Point = [number, number];

/** One coil side in a meshed slot, drawn the way the Design view draws it. */
export interface SlotCoilSide {
  slotIndex: number;
  place: 'whole' | 'ahead' | 'behind';
  phase: 'a' | 'b' | 'c';
  /** ⊙ when true, ⊗ when false, with the Design view's reading of `direction`. */
  outOfPage: boolean;
  loops: Point[][];
  /** Turn dots and the place for the ⊙ / ⊗ mark, in mesh coordinates. */
  turns: WindingTurnDots | null;
}

/** The gap between two coil sides sharing a slot. */
export const COIL_SIDE_GAP_MM = 1.2;

/** Outer edges of a set of triangles, joined into closed loops. */
function boundaryLoops(nodes: Point[], triangles: Array<[number, number, number]>): Point[][] {
  const keyOf = (p: number, q: number) => (p < q ? `${p}:${q}` : `${q}:${p}`);
  const edges = new Map<string, [number, number]>();
  for (const [a, b, c] of triangles) {
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = keyOf(p, q);
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, [p, q]);
    }
  }
  const neighbors = new Map<number, number[]>();
  for (const [p, q] of edges.values()) {
    neighbors.set(p, [...(neighbors.get(p) ?? []), q]);
    neighbors.set(q, [...(neighbors.get(q) ?? []), p]);
  }
  const used = new Set<string>();
  const loops: Point[][] = [];
  for (const [start, first] of edges.values()) {
    if (used.has(keyOf(start, first))) continue;
    used.add(keyOf(start, first));
    const loop: number[] = [start];
    let previous = start;
    let current = first;
    while (current !== start && loop.length <= edges.size) {
      loop.push(current);
      const here = current;
      const next = (neighbors.get(here) ?? []).find((node) => node !== previous && !used.has(keyOf(node, here)));
      if (next === undefined) break;
      used.add(keyOf(next, here));
      previous = here;
      current = next;
    }
    if (loop.length >= 3) loops.push(loop.map((node) => nodes[node]));
  }
  return loops;
}

/** The part of a polygon where normal · p ≥ offset. */
function clipToHalfPlane(polygon: Point[], normal: Point, offset: number): Point[] {
  const side = ([x, y]: Point) => x * normal[0] + y * normal[1] - offset;
  const clipped: Point[] = [];
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index];
    const previous = polygon[(index + polygon.length - 1) % polygon.length];
    const dc = side(current);
    const dp = side(previous);
    if ((dc >= 0) !== (dp >= 0)) {
      const t = dp / (dp - dc);
      clipped.push([previous[0] + (current[0] - previous[0]) * t, previous[1] + (current[1] - previous[1]) * t]);
    }
    if (dc >= 0) clipped.push(current);
  }
  return clipped;
}

/**
 * The coil sides of a concentrated winding, cut from a solved mesh's winding
 * triangles. A full-pitch layout (2p/6s) fills each slot with one side; a
 * tooth-coil layout wound on every tooth splits each slot along its center
 * line, with a gap, between the coils of the two teeth beside it. Slot k is
 * centered on k × the slot pitch, as the solver lays it out.
 */
export function concentratedCoilSides(
  nodes: Point[],
  triangles: Array<[number, number, number]>,
  regions: string[],
  slots: number,
  poles: number,
  layers: number,
  turnsPerSide: number,
  outerRotor = false,
  gapMm = COIL_SIDE_GAP_MM,
): SlotCoilSide[] {
  const slotCount = Math.max(3, Math.round(slots));
  const pitchDeg = 360 / slotCount;
  const bySlot: Array<Array<[number, number, number]>> = Array.from({ length: slotCount }, () => []);
  triangles.forEach((triangle, index) => {
    if (regions[index] !== 'slot_winding') return;
    const [a, b, c] = triangle;
    const x = (nodes[a][0] + nodes[b][0] + nodes[c][0]) / 3;
    const y = (nodes[a][1] + nodes[b][1] + nodes[c][1]) / 3;
    const angleDeg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    bySlot[Math.round(angleDeg / pitchDeg) % slotCount].push(triangle);
  });
  const loopsBySlot = bySlot.map((slotTriangles) => (slotTriangles.length ? boundaryLoops(nodes, slotTriangles) : []));
  const sides: SlotCoilSide[] = [];
  for (const side of concentratedSlotSides(slotCount, Math.round(poles), layers)) {
    const loops = loopsBySlot[side.slot];
    if (!loops?.length) continue;
    const angle = (side.slot * pitchDeg * Math.PI) / 180;
    const tangent: Point = [-Math.sin(angle), Math.cos(angle)];
    const sideLoops = side.place === 'whole'
      ? loops
      : loops
        .map((loop) => clipToHalfPlane(loop, side.place === 'ahead' ? tangent : [-tangent[0], -tangent[1]], gapMm / 2))
        .filter((loop) => loop.length >= 3);
    if (!sideLoops.length) continue;
    sides.push({
      slotIndex: side.slot,
      place: side.place,
      phase: side.phase.toLowerCase() as SlotCoilSide['phase'],
      // The Design view draws a side the layout calls `in` as ⊙.
      outOfPage: side.direction === 'in',
      loops: sideLoops,
      turns: windingTurnDots(
        { region_type: 'slot_winding', points: sideLoops[0], loops: sideLoops },
        Math.max(1, Math.round(turnsPerSide)),
        angle,
        outerRotor,
      ),
    });
  }
  return sides;
}

/** Which side of slot k a point at this angle falls on, for coloring raw mesh triangles. */
export function slotPlaceAt(angleDeg: number, slots: number): { slot: number; place: 'ahead' | 'behind' } {
  const slotCount = Math.max(3, Math.round(slots));
  const pitchDeg = 360 / slotCount;
  const wrapped = ((angleDeg % 360) + 360) % 360;
  const slot = Math.round(wrapped / pitchDeg) % slotCount;
  const offset = ((wrapped - slot * pitchDeg + 540) % 360) - 180;
  return { slot, place: offset < 0 ? 'behind' : 'ahead' };
}
