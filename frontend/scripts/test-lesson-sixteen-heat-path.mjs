import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/heatPathLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// The lesson's first reading: 10 A in still air.
const path = ['winding', 'teeth', 'yoke', 'housing', 'ambient'];
const still = { winding: 110.8, teeth: 81.1, yoke: 80.3, housing: 79.1, ambient: 25 };
const steps = lab.heatSteps(path, still);
assert.equal(steps.length, 4);
near(steps.reduce((sum, step) => sum + step.dropC, 0), 110.8 - 25);
assert.deepEqual([lab.biggestStep(steps).from, lab.biggestStep(steps).to], ['housing', 'ambient']);
// With a fan the surface is easy and the slot becomes the hardest step.
const fan = { winding: 139, teeth: 59, yoke: 57, housing: 54, ambient: 25 };
assert.deepEqual([lab.biggestStep(lab.heatSteps(path, fan)).from, lab.biggestStep(lab.heatSteps(path, fan)).to], ['winding', 'teeth']);

// The square rule overshoots the solved 11.1 A a little: hot copper resists more.
near(lab.squareRuleCurrentA(10, 85.8, 115), 11.58, 0.01);
// Four times the heat shed, twice the torque: Km at working temperature barely moves.
near(lab.hotKm(1.67, 23.2), lab.hotKm(3.27, 92.8), 0.01);
// Cold, the same point costs less heat: hot Km is cold Km over √(hot ÷ cold resistance).
const r20 = 0.042695;
const hotR = r20 * (1 + 0.00393 * 120);
near(lab.coldKm(1.67, 11.1, r20) / lab.hotKm(1.67, 3 * 11.1 * 11.1 * hotR), Math.sqrt(hotR / r20), 1e-9);
near(lab.coldKm(1.67, 11.1, r20), 0.42, 0.01);
// The winner is computed from the solves, not typed in.
assert.equal(lab.slotWinner(2.4, 2.9), 'potting');
assert.equal(lab.slotWinner(2.9, 2.4), 'jacket');

assert.equal(new Set(lab.ALL_CASES.map(lab.caseKey)).size, 5);
assert.equal(lab.caseName(lab.POTTED_FORCED), 'Potted · fan');
assert.equal(lab.caseName(lab.STILL), 'Still air');

// Checkpoints cannot be earned out of order; a first prediction stands.
let progress = lab.createHeatPathLabProgress();
const reduce = (action) => { progress = lab.heatPathLabReducer(progress, action); };
for (const action of [
  { type: 'solved', item: lab.STILL }, { type: 'predict-limit', prediction: 'eleven' }, { type: 'limit-found' },
  { type: 'predict-air', prediction: 'forty' }, { type: 'solved', item: lab.FORCED },
  { type: 'predict-slot', prediction: 'potting' }, { type: 'predict-rule', prediction: 'two' },
]) reduce(action);
assert.deepEqual(progress, lab.createHeatPathLabProgress());

reduce({ type: 'predict-path', prediction: 'nonsense' });
reduce({ type: 'predict-path', prediction: 'slot' });
reduce({ type: 'predict-path', prediction: 'air' });
assert.equal(progress.pathPrediction, 'air');
reduce({ type: 'solved', item: lab.STILL });
assert.equal(lab.pathComplete(progress), true);

reduce({ type: 'limit-found' });
assert.equal(progress.limitFound, false, 'the limit is found after its prediction');
reduce({ type: 'predict-limit', prediction: 'thirteen' });
reduce({ type: 'limit-found' });
assert.equal(lab.limitComplete(progress), true);

reduce({ type: 'solved', item: lab.FORCED });
assert.equal(lab.hasSolved(progress, lab.FORCED), false);
reduce({ type: 'predict-air', prediction: 'forty' });
reduce({ type: 'solved', item: lab.FORCED });
assert.equal(lab.airComplete(progress), true);

reduce({ type: 'predict-slot', prediction: 'jacket' });
reduce({ type: 'solved', item: lab.POTTED_LIQUID });
assert.equal(lab.hasSolved(progress, lab.POTTED_LIQUID), false, 'both upgrades are tried before they are combined');
reduce({ type: 'solved', item: lab.LIQUID });
reduce({ type: 'solved', item: lab.POTTED_FORCED });
assert.equal(lab.slotComplete(progress), false);
reduce({ type: 'solved', item: lab.POTTED_LIQUID });
assert.equal(lab.slotComplete(progress), true);
reduce({ type: 'predict-rule', prediction: 'four' });
reduce({ type: 'predict-rule', prediction: 'two' });
assert.equal(progress.rulePrediction, 'two');
assert.equal(lab.heatPathLabComplete(progress), true);

assert.deepEqual(lab.readStoredHeatPathProgress(JSON.parse(JSON.stringify(progress))), progress);
assert.equal(lab.readStoredHeatPathProgress(undefined), null);
assert.deepEqual(
  lab.readStoredHeatPathProgress({ pathPrediction: 'x', limitFound: 1, solved: ['still_air:bare', 'made-up'] }),
  { ...lab.createHeatPathLabProgress(), solved: ['still_air:bare'] },
);
assert.equal(lab.heatPathLabComplete(lab.completedHeatPathLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createHeatPathLabProgress());
console.log('lesson 16 heat path: ok');
