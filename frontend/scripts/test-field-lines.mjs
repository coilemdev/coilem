// fieldLines.ts: Gauss's law as a count of lines through a closed surface.
import assert from 'node:assert/strict';
import { countCrossings, magnetLoops, planeDirections, sphereDirections, surfaceCrossings, traceChargeLines } from '../src/components/tutorials/fieldLines.ts';

const count = (lines, surface) => countCrossings(surfaceCrossings(lines, surface));
const ball = (x, radius) => ({ kind: 'sphere', center: [x, 0, 0], radius });

// One charge: every line leaves a ball round it, whatever its size; a ball beside it gains what it loses.
const single = traceChargeLines([{ position: [0, 0, 0], charge: 1 }], sphereDirections(60));
assert.equal(single.length, 60);
for (const radius of [1, 3, 8]) assert.deepEqual(count(single, ball(0, radius)), { out: 60, in: 0, net: 60 });
const beside = count(single, ball(6, 3));
assert.ok(beside.out > 0);
assert.equal(beside.net, 0);

// A window twice as far catches about a quarter of the lines.
const many = traceChargeLines([{ position: [0, 0, 0], charge: 1 }], sphereDirections(2000));
const near = count(many, { kind: 'disc', x: 3, radius: 1.5 }).out;
const far = count(many, { kind: 'disc', x: 6, radius: 1.5 }).out;
assert.ok(Math.abs(near / far - 3.6) < 0.5, `near ${near}, far ${far}`);

// A positive and a negative charge: a ball round both has no net flux; round one, all of it.
const pair = [{ position: [-2, 0, 0], charge: 1 }, { position: [2, 0, 0], charge: -1 }];
const pairLines = traceChargeLines(pair, sphereDirections(48));
assert.equal(count(pairLines, ball(-2, 1.5)).net, 48);
// A few lines head away from the pair and return from too far off to follow.
assert.ok(count(pairLines, ball(2, 1.5)).net <= -44);
const round = count(pairLines, ball(0, 5));
assert.ok(Math.abs(round.net) <= 1, `net round both: ${round.net}`);
assert.equal(traceChargeLines(pair, planeDirections(12)).length, 12);

// A magnet: every line is a closed loop, so any ball has as many lines in as out.
const loops = magnetLoops({ length: 36, radius: 6, seeds: [0.45, 0.6, 0.72, 0.82], copies: 8 });
assert.equal(loops.length, 32, `closed loops: ${loops.length}`);
let pierced = 0;
for (const [x, radius] of [[18, 10], [18, 4], [0, 12], [-25, 9], [30, 14], [7, 16]]) {
  const result = count(loops, ball(x, radius));
  assert.equal(result.net, 0, `ball at ${x}, radius ${radius}: ${JSON.stringify(result)}`);
  pierced += result.out;
}
assert.ok(pierced > 50);
// The magnet cut in two: still only closed loops, some through both pieces and some round one, and no ball finds a pole.
const cut = magnetLoops({ length: 36, radius: 6, centers: [-20, 20], seeds: [0.7, 0.8, 0.88, 0.94, 0.97], copies: 8 });
assert.ok(cut.length > 40, `closed loops round the pair: ${cut.length}`);
let cutPierced = 0;
for (const [x, radius] of [[-8, 8], [8, 8], [0, 4], [0, 12], [-36, 10], [36, 12], [-20, 9], [5, 6]]) {
  const result = count(cut, ball(x, radius));
  assert.equal(result.net, 0, `pair, ball at ${x}, radius ${radius}: ${JSON.stringify(result)}`);
  cutPierced += result.out;
}
assert.ok(cutPierced > 80);
console.log('[field-lines] closed surfaces count charge, and never count a magnetic pole');
