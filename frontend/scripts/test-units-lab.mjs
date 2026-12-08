// unitsLab.ts: the definitions the units primer teaches.
import assert from 'node:assert/strict';
import {
  FIELD_SCALE, MU_0, STEEL_SATURATION_T, coreFluxDensityT, fieldScalePosition, fieldStrengthAPerM, magnetomotiveForceAt, magneticCircuit, reluctanceAPerWb, formatField, formatFlux,
  inducedVolts, wireForceN, windowFluxWb,
} from '../src/components/tutorials/unitsLab.ts';

// One tesla, one ampere, one metre: one newton.
assert.equal(wireForceN(1, 1, 1), 1);
assert.equal(wireForceN(0.5, 10, 0.2), 1);
// H is ampere-turns per metre of path; the material makes it B.
// MMF counts the current once per turn: 10 turns at 4 A equals 40 turns at 1 A.
assert.equal(magnetomotiveForceAt(10, 4), magnetomotiveForceAt(40, 1));
assert.equal(magnetomotiveForceAt(100, 360), 36_000);
// The magnetic circuit: flux = MMF / reluctance. 1 mm of air is worth 4 m of this steel.
{
  const closed = magneticCircuit(40, 0.2, 0, 4e-4);
  const gapped = magneticCircuit(40, 0.2, 0.001, 4e-4);
  assert.ok(Math.abs(closed.fluxWb - 0.402e-3) < 0.005e-3, `closed ring flux ${closed.fluxWb}`);
  assert.equal(closed.gap, 0);
  assert.ok(Math.abs(reluctanceAPerWb(0.001, 4e-4, 1) / reluctanceAPerWb(4, 4e-4, 4000) - 1) < 1e-12);
  const drop = closed.fluxWb / gapped.fluxWb;
  assert.ok(drop > 20 && drop < 22, `a 1 mm gap cuts the flux ${drop}-fold`);
}
assert.equal(fieldStrengthAPerM(200, 0.2), 1000);
assert.equal(fieldStrengthAPerM(200, 0), 0);
assert.ok(Math.abs(coreFluxDensityT(1000, 'air') - 1.2566e-3) < 1e-6, 'air: mu0 H');
// Steel far from saturation is thousands of times air; driven hard it levels off.
assert.ok(coreFluxDensityT(20, 'steel') / coreFluxDensityT(20, 'air') > 3000);
assert.ok(coreFluxDensityT(5000, 'steel') > STEEL_SATURATION_T && coreFluxDensityT(5000, 'steel') < STEEL_SATURATION_T + 0.02);
assert.ok(coreFluxDensityT(5000, 'steel') - coreFluxDensityT(2500, 'steel') < 0.01, 'saturated: more drive adds almost nothing');
// Lesson 1's magnet: 36,000 ampere-turns along 36 mm is 1 MA/m, and mu0 H is about 1.26 T.
assert.ok(Math.abs(MU_0 * fieldStrengthAPerM(36_000, 0.036) - 1.2566) < 1e-3);
// One tesla through one square metre: one weber. Edge-on: none.
assert.equal(windowFluxWb(1, 1, 0), 1);
assert.ok(Math.abs(windowFluxWb(1, 1, 90)) < 1e-12);
assert.ok(Math.abs(windowFluxWb(2, 0.5, 60) - 0.5) < 1e-12);
// One weber out of one turn in one second: one volt.
assert.equal(inducedVolts(1, 1), 1);
assert.equal(inducedVolts(1, 0.5), 2);
assert.equal(inducedVolts(1, 1, 5), 5);
assert.equal(inducedVolts(1, 0), 0);
// A 0.8 T airgap across a 500 mm2 tooth face carries 0.4 mWb (the check question).
assert.equal(formatFlux(windowFluxWb(0.8, 500e-6, 0)), '400 µWb');
// Lesson 1's magnet is about ten thousand times the Earth's field (the scale question).
const byId = Object.fromEntries(FIELD_SCALE.map((item) => [item.id, item.fieldT]));
assert.ok(byId['lesson-magnet'] / byId.earth > 5_000 && byId['lesson-magnet'] / byId.earth < 20_000);
assert.deepEqual(FIELD_SCALE.map((item) => item.fieldT), [...FIELD_SCALE.map((item) => item.fieldT)].sort((a, b) => a - b));
assert.equal(formatField(50e-6), '50 µT');
assert.equal(formatField(5e-3), '5.0 mT');
assert.equal(formatField(0.45), '450 mT');
assert.equal(formatField(1.7), '1.70 T');
assert.equal(fieldScalePosition(10e-6), 0);
assert.equal(fieldScalePosition(10), 1);
console.log('[units-lab] tesla, weber and volt definitions hold');

