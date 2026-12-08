/**
 * Field lines to draw and to count, for the Foundations lessons: the electric
 * field of point charges, and the magnetic field of a bar magnet modeled as a
 * short coil. A closed surface then counts the lines that leave and enter it,
 * which is Gauss's law as a picture.
 *
 * Lengths are in whatever unit the caller draws in. Lines are flat arrays of
 * x, y, z triples.
 */

export type Vec3 = [number, number, number];
export interface PointCharge { position: Vec3; charge: number }

/** Directions spread evenly over a sphere. */
export function sphereDirections(count: number): Vec3[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, index) => {
    const z = 1 - (2 * (index + 0.5)) / count;
    const radius = Math.sqrt(1 - z * z);
    return [radius * Math.cos(golden * index), radius * Math.sin(golden * index), z] as Vec3;
  });
}

/** Directions spread evenly round a circle in the z = 0 plane, half a step off the x axis. */
export function planeDirections(count: number): Vec3[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = ((index + 0.5) * 2 * Math.PI) / count;
    return [Math.cos(angle), Math.sin(angle), 0] as Vec3;
  });
}

function electricField(charges: readonly PointCharge[], x: number, y: number, z: number): { field: Vec3; nearest: number } {
  let ex = 0; let ey = 0; let ez = 0; let nearest = Infinity;
  for (const { position, charge } of charges) {
    const dx = x - position[0]; const dy = y - position[1]; const dz = z - position[2];
    const distance = Math.hypot(dx, dy, dz);
    nearest = Math.min(nearest, distance);
    const scale = charge / Math.max(distance ** 3, 1e-9);
    ex += dx * scale; ey += dy * scale; ez += dz * scale;
  }
  return { field: [ex, ey, ez], nearest };
}

/**
 * Electric field lines of point charges. Each positive charge starts
 * `directions.length` lines per unit of charge; a line ends on a negative
 * charge or at `maxRadius`.
 */
export function traceChargeLines(
  charges: readonly PointCharge[],
  directions: readonly Vec3[],
  { startRadius = 0.25, maxRadius = 4000 }: { startRadius?: number; maxRadius?: number } = {},
): Float32Array[] {
  const lines: Float32Array[] = [];
  for (const source of charges) {
    if (source.charge <= 0) continue;
    for (let copy = 0; copy < Math.round(source.charge); copy += 1) {
      for (const direction of directions) {
        let x = source.position[0] + direction[0] * startRadius;
        let y = source.position[1] + direction[1] * startRadius;
        let z = source.position[2] + direction[2] * startRadius;
        const points = [x, y, z];
        for (let count = 0; count < 4000; count += 1) {
          const here = electricField(charges, x, y, z);
          const step = Math.max(0.04, 0.08 * here.nearest);
          const size = Math.hypot(...here.field) || 1;
          // Midpoint step: follow the field as it is half a step on.
          const mid = electricField(charges, x + (here.field[0] / size) * step / 2, y + (here.field[1] / size) * step / 2, z + (here.field[2] / size) * step / 2);
          const midSize = Math.hypot(...mid.field) || 1;
          x += (mid.field[0] / midSize) * step; y += (mid.field[1] / midSize) * step; z += (mid.field[2] / midSize) * step;
          points.push(x, y, z);
          if (Math.hypot(x, y, z) > maxRadius) break;
          if (charges.some((other) => other.charge < 0 && Math.hypot(x - other.position[0], y - other.position[1], z - other.position[2]) < startRadius)) break;
        }
        lines.push(Float32Array.from(points));
      }
    }
  }
  return lines;
}

const COIL_RINGS = 24;
const RING_STEPS = 24;

/** B of a short coil along the x axis, at a point in the z = 0 plane. Arbitrary scale; only its direction is used. */
function coilField(centers: readonly number[], length: number, radius: number, x: number, y: number): [number, number] {
  let bx = 0; let by = 0;
  for (const center of centers) {
    for (let ring = 0; ring < COIL_RINGS; ring += 1) {
      const dx = x - (center - length / 2 + ((ring + 0.5) * length) / COIL_RINGS);
      for (let step = 0; step < RING_STEPS; step += 1) {
        const phi = ((step + 0.5) * 2 * Math.PI) / RING_STEPS;
        const cos = Math.cos(phi);
        const dy = y - radius * cos;
        const dz = radius * Math.sin(phi);
        const cube = (dx * dx + dy * dy + dz * dz) ** 1.5;
        bx += (radius - y * cos) / cube;
        by += (dx * cos) / cube;
      }
    }
  }
  return [bx, by];
}

/**
 * Field lines of a bar magnet lying along x with its north end at +x. Each is
 * a closed loop: out of the north end, round through the air, in at the south
 * end and back through the magnet. One loop is traced per seed (a fraction of
 * the magnet's radius, at its middle) and copied round the axis.
 *
 * `centers` puts several equal magnets end to end along x, all pointing the
 * same way. Loops are then seeded in the first one, and a loop that closes
 * without reaching the others is repeated, mirrored, for the far end; the
 * magnets must sit evenly about x = 0 for that.
 */
export function magnetLoops(
  { length, radius, seeds, copies, centers = [0], step = length / 90, maxRadius = (Math.max(...centers) - Math.min(...centers) + length) * 3 }:
  { length: number; radius: number; seeds: readonly number[]; copies: number; centers?: readonly number[]; step?: number; maxRadius?: number },
): Float32Array[] {
  const loops: Float32Array[] = [];
  const startX = centers[0];
  const lastX = centers[centers.length - 1];
  const spin = (flat: readonly number[]) => {
    for (let copy = 0; copy < copies; copy += 1) {
      const angle = (copy * 2 * Math.PI) / copies;
      const loop = new Float32Array((flat.length / 2) * 3);
      for (let index = 0; index < flat.length / 2; index += 1) {
        loop[index * 3] = flat[index * 2];
        loop[index * 3 + 1] = flat[index * 2 + 1] * Math.cos(angle);
        loop[index * 3 + 2] = flat[index * 2 + 1] * Math.sin(angle);
      }
      loops.push(loop);
    }
  };
  for (const seed of seeds) {
    const startY = seed * radius;
    let x = startX; let y = startY;
    const flat: number[] = [x, y];
    let closed = false;
    let reachedLast = centers.length === 1;
    for (let count = 0; count < 12000; count += 1) {
      const [bx, by] = coilField(centers, length, radius, x, y);
      const size = Math.hypot(bx, by) || 1;
      const [mx, my] = coilField(centers, length, radius, x + (bx / size) * step / 2, y + (by / size) * step / 2);
      const midSize = Math.hypot(mx, my) || 1;
      const beforeX = x;
      x += (mx / midSize) * step; y += (my / midSize) * step;
      if ((beforeX < lastX) !== (x < lastX) && Math.abs(y) < radius) reachedLast = true;
      if (Math.hypot(x, y) > maxRadius) break;
      if (count > 20 && Math.hypot(x - startX, y - startY) < step * 1.2) { closed = true; break; }
      flat.push(x, y);
    }
    if (!closed) continue;
    flat.push(startX, startY);
    spin(flat);
    if (!reachedLast) {
      // The same loop round the far magnet: mirrored in x, and walked backward so it still runs south to north inside.
      const mirrored: number[] = [];
      for (let index = flat.length - 2; index >= 0; index -= 2) mirrored.push(-flat[index], flat[index + 1]);
      spin(mirrored);
    }
  }
  return loops;
}

/** A closed ball, or an open flat window facing along x. */
export type CountingSurface =
  | { kind: 'sphere'; center: Vec3; radius: number }
  | { kind: 'disc'; x: number; radius: number };

export interface Crossing { point: Vec3; out: boolean }

/** Where lines pass through a surface. "Out" is leaving the ball, or passing the window toward +x. */
export function surfaceCrossings(lines: readonly Float32Array[], surface: CountingSurface): Crossing[] {
  const crossings: Crossing[] = [];
  const side = surface.kind === 'sphere'
    ? (x: number, y: number, z: number) => Math.hypot(x - surface.center[0], y - surface.center[1], z - surface.center[2]) - surface.radius
    : (x: number) => x - surface.x;
  for (const line of lines) {
    let before = side(line[0], line[1], line[2]);
    for (let index = 3; index < line.length; index += 3) {
      const after = side(line[index], line[index + 1], line[index + 2]);
      if ((before < 0) !== (after < 0)) {
        const t = before / (before - after);
        const point: Vec3 = [
          line[index - 3] + (line[index] - line[index - 3]) * t,
          line[index - 2] + (line[index + 1] - line[index - 2]) * t,
          line[index - 1] + (line[index + 2] - line[index - 1]) * t,
        ];
        if (surface.kind === 'sphere' || Math.hypot(point[1], point[2]) <= surface.radius) crossings.push({ point, out: after >= 0 });
      }
      before = after;
    }
  }
  return crossings;
}

export function countCrossings(crossings: readonly Crossing[]): { out: number; in: number; net: number } {
  const out = crossings.filter((crossing) => crossing.out).length;
  return { out, in: crossings.length - out, net: 2 * out - crossings.length };
}
