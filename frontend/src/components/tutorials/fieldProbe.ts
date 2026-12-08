/**
 * Reading a solved 2D field by hand: the field line through a point, and the
 * flux through a line drawn across the field.
 *
 * Both come straight from the solver's nodal vector potential A_z, with
 * nothing integrated step by step:
 *
 * - B = (dA/dy, -dA/dx), so B runs along lines of constant A_z. The field line
 *   through a point is the contour A_z = A_z(point).
 * - The flux crossing a line from P1 to P2, per meter of depth, is
 *   A_z(P2) - A_z(P1), whatever path the line takes between them.
 *
 * Coordinates are the solver's, in millimeters. A_z is in Wb/m.
 */

export interface FieldMesh {
  nodes: ReadonlyArray<readonly number[]>;
  triangles: ReadonlyArray<readonly number[]>;
  az: readonly number[];
}

export type FieldPoint = [number, number];

export interface FieldSpatialIndex {
  mesh: FieldMesh;
  xMin: number;
  yMin: number;
  cellW: number;
  cellH: number;
  cols: number;
  rows: number;
  cells: Int32Array[];
}

/** Build a uniform spatial hash grid over mesh triangles for O(1) hover probing. */
export function createFieldSpatialIndex(mesh: FieldMesh, cols = 40, rows = 28): FieldSpatialIndex {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < mesh.nodes.length; i += 1) {
    const [x, y] = mesh.nodes[i];
    if (x < xMin) xMin = x;
    if (x > xMax) xMax = x;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const cellW = Math.max((xMax - xMin) / cols, 1e-6);
  const cellH = Math.max((yMax - yMin) / rows, 1e-6);
  const buckets: number[][] = Array.from({ length: cols * rows }, () => []);
  for (let t = 0; t < mesh.triangles.length; t += 1) {
    const [i, j, k] = mesh.triangles[t];
    const [xi, yi] = mesh.nodes[i];
    const [xj, yj] = mesh.nodes[j];
    const [xk, yk] = mesh.nodes[k];
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((Math.min(xi, xj, xk) - xMin) / cellW)));
    const c1 = Math.max(0, Math.min(cols - 1, Math.floor((Math.max(xi, xj, xk) - xMin) / cellW)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((Math.min(yi, yj, yk) - yMin) / cellH)));
    const r1 = Math.max(0, Math.min(rows - 1, Math.floor((Math.max(yi, yj, yk) - yMin) / cellH)));
    for (let r = r0; r <= r1; r += 1) {
      const rowOffset = r * cols;
      for (let c = c0; c <= c1; c += 1) buckets[rowOffset + c].push(t);
    }
  }
  return {
    mesh,
    xMin,
    yMin,
    cellW,
    cellH,
    cols,
    rows,
    cells: buckets.map((list) => Int32Array.from(list)),
  };
}

/** O(1) magnetic field sample using a prebuilt spatial index. */
export function sampleBIndexed(
  index: FieldSpatialIndex,
  x: number,
  y: number,
): { bx: number; by: number; magnitude: number } | null {
  const c = Math.floor((x - index.xMin) / index.cellW);
  const r = Math.floor((y - index.yMin) / index.cellH);
  if (c < 0 || c >= index.cols || r < 0 || r >= index.rows) return null;
  const candidates = index.cells[r * index.cols + c];
  const { mesh } = index;
  const slack = -1e-9;
  for (let p = 0; p < candidates.length; p += 1) {
    const tri = candidates[p];
    const [i, j, k] = mesh.triangles[tri];
    const [xi, yi] = mesh.nodes[i];
    const [xj, yj] = mesh.nodes[j];
    const [xk, yk] = mesh.nodes[k];
    const det = (yj - yk) * (xi - xk) + (xk - xj) * (yi - yk);
    if (det === 0) continue;
    const wi = ((yj - yk) * (x - xk) + (xk - xj) * (y - yk)) / det;
    const wj = ((yk - yi) * (x - xk) + (xi - xk) * (y - yk)) / det;
    const wk = 1 - wi - wj;
    if (wi >= slack && wj >= slack && wk >= slack) return triangleB(mesh, tri);
  }
  return null;
}

/** A_z at a point, or null outside the mesh. */
export function sampleAz(mesh: FieldMesh, x: number, y: number): number | null {
  const hit = locate(mesh, x, y);
  if (!hit) return null;
  const [i, j, k] = mesh.triangles[hit.triangle];
  return hit.wi * mesh.az[i] + hit.wj * mesh.az[j] + hit.wk * mesh.az[k];
}

/** B at a point, in tesla, or null outside the mesh. */
export function sampleB(mesh: FieldMesh, x: number, y: number): { bx: number; by: number; magnitude: number } | null {
  const hit = locate(mesh, x, y);
  if (!hit) return null;
  return triangleB(mesh, hit.triangle);
}

function triangleB(mesh: FieldMesh, triangle: number): { bx: number; by: number; magnitude: number } {
  const [i, j, k] = mesh.triangles[triangle];
  const xi = mesh.nodes[i][0] * 1e-3; const yi = mesh.nodes[i][1] * 1e-3;
  const xj = mesh.nodes[j][0] * 1e-3; const yj = mesh.nodes[j][1] * 1e-3;
  const xk = mesh.nodes[k][0] * 1e-3; const yk = mesh.nodes[k][1] * 1e-3;
  const doubleArea = (xj - xi) * (yk - yi) - (xk - xi) * (yj - yi);
  if (Math.abs(doubleArea) <= 1e-30) return { bx: 0, by: 0, magnitude: 0 };
  const ai = mesh.az[i]; const aj = mesh.az[j]; const ak = mesh.az[k];
  const daDx = (ai * (yj - yk) + aj * (yk - yi) + ak * (yi - yj)) / doubleArea;
  const daDy = (ai * (xk - xj) + aj * (xi - xk) + ak * (xj - xi)) / doubleArea;
  return { bx: daDy, by: -daDx, magnitude: Math.hypot(daDy, daDx) };
}

function locate(mesh: FieldMesh, x: number, y: number): { triangle: number; wi: number; wj: number; wk: number } | null {
  for (let index = 0; index < mesh.triangles.length; index += 1) {
    const [i, j, k] = mesh.triangles[index];
    const [xi, yi] = mesh.nodes[i];
    const [xj, yj] = mesh.nodes[j];
    const [xk, yk] = mesh.nodes[k];
    const det = (yj - yk) * (xi - xk) + (xk - xj) * (yi - yk);
    if (det === 0) continue;
    const wi = ((yj - yk) * (x - xk) + (xk - xj) * (y - yk)) / det;
    const wj = ((yk - yi) * (x - xk) + (xi - xk) * (y - yk)) / det;
    const wk = 1 - wi - wj;
    const slack = -1e-9;
    if (wi >= slack && wj >= slack && wk >= slack) return { triangle: index, wi, wj, wk };
  }
  return null;
}

/**
 * The field line through `seed`, as a polyline that starts at the seed and
 * runs the way B points. A closed loop ends back at the seed. Null when the
 * seed is outside the mesh or the field is zero there.
 */
export function traceFieldLine(mesh: FieldMesh, seed: FieldPoint): { points: FieldPoint[]; closed: boolean; bAtSeedT: number } | null {
  const sampled = sampleAz(mesh, seed[0], seed[1]);
  const b = sampleB(mesh, seed[0], seed[1]);
  if (sampled === null || !b || b.magnitude <= 0) return null;
  // A level that lands exactly on a mesh node makes degenerate crossings; step off it.
  let level = sampled;
  const span = Math.max(...mesh.az.map(Math.abs), 1e-30);
  for (let attempt = 0; attempt < 4 && mesh.az.some((value) => value === level); attempt += 1) level += span * 1e-9;

  // Marching triangles: each crossed triangle gives one segment between two of its edges.
  const edgePoint = new Map<string, FieldPoint>();
  const neighbors = new Map<string, string[]>();
  const crossing = (a: number, b2: number): string | null => {
    const va = mesh.az[a] - level;
    const vb = mesh.az[b2] - level;
    if ((va > 0) === (vb > 0)) return null;
    const key = a < b2 ? `${a}:${b2}` : `${b2}:${a}`;
    if (!edgePoint.has(key)) {
      const t = va / (va - vb);
      edgePoint.set(key, [
        mesh.nodes[a][0] + t * (mesh.nodes[b2][0] - mesh.nodes[a][0]),
        mesh.nodes[a][1] + t * (mesh.nodes[b2][1] - mesh.nodes[a][1]),
      ]);
    }
    return key;
  };
  for (const [i, j, k] of mesh.triangles) {
    const keys = [crossing(i, j), crossing(j, k), crossing(k, i)].filter((key): key is string => key !== null);
    if (keys.length !== 2) continue;
    neighbors.set(keys[0], [...(neighbors.get(keys[0]) ?? []), keys[1]]);
    neighbors.set(keys[1], [...(neighbors.get(keys[1]) ?? []), keys[0]]);
  }
  if (edgePoint.size === 0) return null;

  // Start from the crossing nearest the seed and walk both ways along the contour.
  let start = '';
  let best = Infinity;
  edgePoint.forEach(([px, py], key) => {
    const distance = (px - seed[0]) ** 2 + (py - seed[1]) ** 2;
    if (distance < best) { best = distance; start = key; }
  });
  const walk = (from: string, first: string | undefined): string[] => {
    const chain: string[] = [];
    let previous = from;
    let current = first;
    while (current && current !== from) {
      chain.push(current);
      const next: string | undefined = (neighbors.get(current) ?? []).find((key) => key !== previous);
      previous = current;
      current = next;
    }
    if (current === from) chain.push(from);
    return chain;
  };
  const [forwardFirst, backwardFirst] = neighbors.get(start) ?? [];
  const forward = walk(start, forwardFirst);
  const closed = forward.length > 0 && forward[forward.length - 1] === start;
  const keys = closed
    ? [start, ...forward]
    : [...walk(start, backwardFirst).reverse(), start, ...forward];
  let points = keys.map((key) => edgePoint.get(key)!);

  // Run it the way B points at the seed.
  const at = closed ? 0 : keys.indexOf(start);
  const ahead = points[Math.min(points.length - 1, at + 1)];
  const behind = points[Math.max(0, at - 1)];
  const along = (ahead[0] - behind[0]) * b.bx + (ahead[1] - behind[1]) * b.by;
  if (along < 0) points = [...points].reverse();
  return { points, closed, bAtSeedT: b.magnitude };
}

export interface GateReading {
  /** Flux through the gate, in webers, for the given depth. Signed by the gate's direction. */
  fluxWb: number;
  lengthMm: number;
  areaMm2: number;
  /** Mean flux density normal to the gate, in tesla. */
  meanNormalBT: number;
}

/** The flux crossing the straight gate from `a` to `b`, extruded `depthMm` deep. Null when an end is outside the mesh. */
export function gateFlux(mesh: FieldMesh, a: FieldPoint, b: FieldPoint, depthMm: number): GateReading | null {
  const azA = sampleAz(mesh, a[0], a[1]);
  const azB = sampleAz(mesh, b[0], b[1]);
  if (azA === null || azB === null) return null;
  const lengthMm = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const fluxWb = (azB - azA) * depthMm * 1e-3;
  const areaMm2 = lengthMm * depthMm;
  return {
    fluxWb,
    lengthMm,
    areaMm2,
    meanNormalBT: areaMm2 > 0 ? fluxWb / (areaMm2 * 1e-6) : 0,
  };
}
