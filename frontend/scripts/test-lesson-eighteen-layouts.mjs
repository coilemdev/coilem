import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/layoutsLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// Solved numbers: the outrunner's longer lever against its lost copper.
near(lab.percentChange(2.275, 3.054), 34.2, 0.1);
near(lab.percentChange(36.5, 51.5), 41.1, 0.1);
near(lab.percentChange(3.344, 3.235), -3.3, 0.1);
// Its rotor is 3.3 times harder to spin up, so the same torque turns it 3.3 times more slowly.
const inner = 7.21e-4;
const outer = 2.38e-3;
near(outer / inner, 3.3, 0.01);
near(lab.accelerationRadPerS2(3.3, inner) / lab.accelerationRadPerS2(3.3, outer), outer / inner);
near(lab.reflectedInertiaKgM2(inner, 10), inner * 100);
near(lab.toKgCm2(inner), 7.21);

// Continuous torque uses the hot Km: torque ÷ √(heat shed) with the copper at its limit.
near(lab.hotKm(8.67, 103.8), 0.851, 1e-3);
near(lab.hotKm(6.57, 61.0), 0.841, 1e-3);
// The cold Km (1.058) would promise about 10.8 N·m, 24% more than the 8.67 the solve holds.
near(1.058 * Math.sqrt(103.8), 10.78, 0.01);
assert.ok(lab.hotKm(8.67, 103.8) < 0.85 * 1.058, 'hot Km is about a fifth below the cold Km');
// The ring inrunner's 8% lead means about 16% less heat for the same torque.
near(lab.heatForSameTorque(2.56, 2.35), 0.843, 1e-3);
// The outrunner has about half the copper room and about twice the resistance.
near(1508 / 3098, 0.49, 0.01);
near(118.7 / 61.2, 1.94, 0.01);

// A reopened lesson solves only what the open panel reads, never all eight points at once.
const panelKeys = (panel) => lab.PANEL_READINGS[panel].map(lab.pointKey);
assert.deepEqual(panelKeys('design'), ['inrunner:amps', 'outrunner:amps']);
assert.deepEqual(panelKeys('check'), []);
for (const panel of ['design', 'mesh', 'solve', 'heat', 'ring']) {
  assert.ok(panelKeys(panel).length < lab.ALL_POINTS.length, `${panel} reads fewer than every point`);
}
// The Heat step compares the hot Km with the cold Km from the 10 W solve.
assert.ok(panelKeys('heat').includes('inrunner:heat') && panelKeys('heat').includes('inrunner:continuous'));
assert.ok(!panelKeys('design').includes('inrunner:continuous'), 'the bisection runs only when its panel is open');

assert.equal(new Set(lab.ALL_POINTS.map(lab.pointKey)).size, 8);
assert.equal(lab.layoutName('ring_outrunner'), 'Ring outrunner');

// Checkpoints cannot be earned out of order; a first prediction stands.
let progress = lab.createLayoutsLabProgress();
const reduce = (action) => { progress = lab.layoutsLabReducer(progress, action); };
for (const action of [
  { type: 'solved', point: lab.IN_AMPS }, { type: 'predict-copper', prediction: 'equal' },
  { type: 'solved', point: lab.IN_HEAT }, { type: 'predict-spin', prediction: 'triple' },
  { type: 'predict-heat', prediction: 'inrunner' }, { type: 'solved', point: lab.RING_IN },
  { type: 'predict-ring', prediction: 'equal' },
]) reduce(action);
assert.deepEqual(progress, lab.createLayoutsLabProgress());

reduce({ type: 'predict-lever', prediction: 'nonsense' });
reduce({ type: 'predict-lever', prediction: 'double' });
reduce({ type: 'predict-lever', prediction: 'third' });
assert.equal(progress.leverPrediction, 'third');
reduce({ type: 'solved', point: lab.IN_AMPS });
assert.equal(lab.leverComplete(progress), false, 'both layouts are solved');
reduce({ type: 'solved', point: lab.OUT_AMPS });
assert.equal(lab.leverComplete(progress), true);

reduce({ type: 'solved', point: lab.OUT_HEAT });
assert.equal(lab.hasSolved(progress, lab.OUT_HEAT), false, 'no solve before its prediction');
reduce({ type: 'predict-copper', prediction: 'outrunner' });
reduce({ type: 'solved', point: lab.IN_HEAT });
reduce({ type: 'solved', point: lab.OUT_HEAT });
assert.equal(lab.copperComplete(progress), true);

reduce({ type: 'predict-heat', prediction: 'inrunner' });
assert.equal(progress.heatPrediction, null, 'the rotors are compared before the heat');
reduce({ type: 'predict-spin', prediction: 'triple' });
assert.equal(lab.spinComplete(progress), true);
reduce({ type: 'predict-heat', prediction: 'inrunner' });
reduce({ type: 'solved', point: lab.IN_ALL_DAY });
reduce({ type: 'solved', point: lab.OUT_ALL_DAY });
assert.equal(lab.heatComplete(progress), true);

reduce({ type: 'predict-ring', prediction: 'equal' });
reduce({ type: 'solved', point: lab.RING_IN });
reduce({ type: 'solved', point: lab.RING_OUT });
assert.equal(lab.layoutsLabComplete(progress), true);

assert.deepEqual(lab.readStoredLayoutsProgress(JSON.parse(JSON.stringify(progress))), progress);
assert.equal(lab.readStoredLayoutsProgress(undefined), null);
assert.deepEqual(
  lab.readStoredLayoutsProgress({ leverPrediction: 'x', solved: ['inrunner:amps', 'made-up'] }),
  { ...lab.createLayoutsLabProgress(), solved: ['inrunner:amps'] },
);
assert.equal(lab.layoutsLabComplete(lab.completedLayoutsLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createLayoutsLabProgress());
console.log('lesson 18 layouts: ok');
