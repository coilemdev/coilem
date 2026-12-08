// fieldProbe.ts: a field line is a contour of A_z, and the flux through a gate
// is the A_z difference between its ends times the depth.
import assert from 'node:assert/strict';
import { gateFlux, sampleAz, sampleB, traceFieldLine } from '../src/components/tutorials/fieldProbe.ts';

// A 10 x 10 mm square of triangles, 1 mm apart.
const n = 11;
const nodes = [];
for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) nodes.push([x, y]);
const triangles = [];
for (let y = 0; y < n - 1; y += 1) {
  for (let x = 0; x < n - 1; x += 1) {
    const a = y * n + x;
    triangles.push([a, a + 1, a + n + 1], [a, a + n + 1, a + n]);
  }
}

// Uniform field of 0.5 T pointing +y: A_z = -0.5 * x (x in metres).
const uniform = { nodes, triangles, az: nodes.map(([x]) => -0.5 * x * 1e-3) };
const b = sampleB(uniform, 4.3, 6.1);
assert.ok(Math.abs(b.bx) < 1e-12 && Math.abs(b.by - 0.5) < 1e-12, 'B = (dA/dy, -dA/dx)');
assert.ok(Math.abs(sampleAz(uniform, 2.5, 7.2) - -0.5 * 2.5e-3) < 1e-15);
assert.equal(sampleAz(uniform, 20, 20), null, 'outside the mesh');

// A 4 mm gate across the field, 10 mm deep: 0.5 T x 40 mm2 = 20 uWb, and B = flux / area.
const across = gateFlux(uniform, [2, 5], [6, 5], 10);
assert.ok(Math.abs(Math.abs(across.fluxWb) - 20e-6) < 1e-12);
assert.ok(Math.abs(Math.abs(across.meanNormalBT) - 0.5) < 1e-9);
assert.equal(across.areaMm2, 40);
// Laid along the field it catches nothing.
assert.ok(Math.abs(gateFlux(uniform, [5, 2], [5, 8], 10).fluxWb) < 1e-15);

// The line through (3.4, 5) is x = 3.4, wall to wall, running +y like B.
const straight = traceFieldLine(uniform, [3.4, 5.2]);
assert.equal(straight.closed, false);
assert.ok(straight.points.every(([x]) => Math.abs(x - 3.4) < 1e-9));
assert.ok(straight.points[straight.points.length - 1][1] > straight.points[0][1], 'runs the way B points');
assert.ok(Math.abs(straight.points[0][1]) < 1e-9 && Math.abs(straight.points[straight.points.length - 1][1] - 10) < 1e-9);

// Circular field about the centre: A_z = r^2. Lines are closed circles.
const round = { nodes, triangles, az: nodes.map(([x, y]) => ((x - 5) ** 2 + (y - 5) ** 2) * 1e-6) };
const loop = traceFieldLine(round, [8, 5]);
assert.equal(loop.closed, true);
for (const [x, y] of loop.points) assert.ok(Math.abs(Math.hypot(x - 5, y - 5) - 3) < 0.12, 'stays on the circle');
// A seed on a mesh node still traces.
assert.ok(traceFieldLine(round, [7, 5]).points.length > 8);

console.log('[field-probe] contours and gate flux agree with the analytic fields');
