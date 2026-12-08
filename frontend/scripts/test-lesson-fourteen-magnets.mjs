import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/magnetCircuitLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// The rough rule: the share of the magnet's rating that reaches the gap.
near(lab.magnetShare(4, 1), 0.8);
near(lab.magnetShare(8, 1), 8 / 9);
near(lab.magnetShare(4, 2), 4 / 6);
near(lab.percentChange(0.7645, 0.7878), 3.05, 0.01);

// Solved numbers of the lesson's motor: more back iron lifts the torque per amp
// but takes the copper's room, so Km peaks at the back iron the motor has.
const km = (torque, mohm) => lab.variantKm(torque, mohm / 1000);
near(km(0.7645, 42.7), 0.427, 1e-3);
assert.ok(km(0.9373, 102.73) < km(0.7645, 42.7));
assert.ok(km(0.6167, 32.26) < km(0.7645, 42.7));
assert.ok(km(0.8768, 61.29) < km(0.7645, 42.7));

assert.equal(new Set(lab.ALL_VARIANTS.map(lab.variantKey)).size, 9);
assert.equal(lab.variantKey(lab.BASE), '1:4:N42:12');

// Checkpoints cannot be earned out of order; a first prediction stands.
let progress = lab.createMagnetCircuitLabProgress();
const reduce = (action) => { progress = lab.magnetCircuitLabReducer(progress, action); };
for (const action of [
  { type: 'solved', variant: lab.BASE }, { type: 'predict-gap', prediction: 'little' },
  { type: 'solved', variant: lab.WIDE_GAP }, { type: 'predict-magnet', prediction: 'tenth' },
  { type: 'predict-grade', prediction: 'three' }, { type: 'solved', variant: lab.THICK_IRON },
  { type: 'predict-balance', prediction: 'lower' },
]) reduce(action);
assert.deepEqual(progress, lab.createMagnetCircuitLabProgress());

reduce({ type: 'predict-field', prediction: 'nonsense' });
reduce({ type: 'predict-field', prediction: 'full' });
reduce({ type: 'predict-field', prediction: 'half' });
assert.equal(progress.fieldPrediction, 'half');
reduce({ type: 'solved', variant: lab.BASE });
reduce({ type: 'solved', variant: lab.BASE });
assert.deepEqual(progress.solved, ['1:4:N42:12']);
assert.equal(lab.loopComplete(progress), true);

reduce({ type: 'solved', variant: lab.WIDE_GAP });
assert.equal(lab.hasSolved(progress, lab.WIDE_GAP), false, 'no gap solve before the prediction');
reduce({ type: 'predict-gap', prediction: 'little' });
reduce({ type: 'solved', variant: lab.WIDE_GAP });
assert.equal(lab.gapComplete(progress), false, 'the tighter gap must be solved too');
reduce({ type: 'solved', variant: lab.TIGHT_GAP });
assert.equal(lab.gapComplete(progress), true);

reduce({ type: 'predict-magnet', prediction: 'double' });
reduce({ type: 'solved', variant: lab.THICK_MAGNET });
reduce({ type: 'solved', variant: lab.THIN_MAGNET });
assert.equal(lab.magnetComplete(progress), true);

reduce({ type: 'predict-grade', prediction: 'ten' });
reduce({ type: 'solved', variant: lab.THICK_IRON });
assert.equal(lab.hasSolved(progress, lab.THICK_IRON), false, 'the grade is solved before the back iron');
reduce({ type: 'solved', variant: lab.STRONG_GRADE });
reduce({ type: 'solved', variant: lab.THICK_IRON });
assert.equal(lab.gradeComplete(progress), true);

reduce({ type: 'solved', variant: lab.MID_IRON });
assert.equal(lab.hasSolved(progress, lab.MID_IRON), false);
reduce({ type: 'predict-balance', prediction: 'lower' });
reduce({ type: 'solved', variant: lab.MID_IRON });
reduce({ type: 'solved', variant: lab.THIN_IRON });
assert.equal(lab.magnetCircuitLabComplete(progress), true);

assert.deepEqual(lab.readStoredMagnetCircuitProgress(JSON.parse(JSON.stringify(progress))), progress);
assert.equal(lab.readStoredMagnetCircuitProgress(undefined), null);
assert.deepEqual(
  lab.readStoredMagnetCircuitProgress({ fieldPrediction: 'x', solved: ['1:4:N42:12', 'made-up', 7] }),
  { ...lab.createMagnetCircuitLabProgress(), solved: ['1:4:N42:12'] },
);
assert.equal(lab.magnetCircuitLabComplete(lab.completedMagnetCircuitLabProgress()), true);

// The best back iron is computed from the solves, and only once all four are in.
const ironKms = [[0.6167, 32.26], [0.7645, 42.7], [0.8768, 61.29], [0.9373, 102.73]];
const entries = lab.IRON_VARIANTS.map((variant, index) => ({ variant, km: km(...ironKms[index]) }));
assert.equal(lab.bestKmVariant(entries), lab.BASE);
assert.equal(lab.bestKmVariant([...entries.slice(0, 3), { variant: lab.THICK_IRON, km: null }]), null);
assert.equal(lab.bestKmVariant([]), null);
assert.equal(lab.bestKmVariant([{ variant: lab.THIN_IRON, km: 0.5 }, { variant: lab.BASE, km: 0.4 }]), lab.THIN_IRON);

// A reopened lesson fetches only the earned builds the step on show uses.
const done = lab.completedMagnetCircuitLabProgress();
assert.deepEqual(lab.earnedOnShow(done, [lab.TIGHT_GAP, lab.BASE, lab.WIDE_GAP]), [lab.TIGHT_GAP, lab.BASE, lab.WIDE_GAP]);
assert.deepEqual(lab.earnedOnShow(lab.createMagnetCircuitLabProgress(), lab.IRON_VARIANTS), []);
assert.deepEqual(lab.earnedOnShow({ ...lab.createMagnetCircuitLabProgress(), solved: ['1:4:N42:12'] }, lab.IRON_VARIANTS), [lab.BASE]);

// The step after Magnet is stored so a reload returns to it.
for (const id of ['grade', 'balance', 'check']) assert.equal(lab.readStoredAfterMagnet(id), id);
assert.equal(lab.readStoredAfterMagnet('solve'), null);
assert.equal(lab.readStoredAfterMagnet(null), null);

reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createMagnetCircuitLabProgress());
console.log('lesson 14 magnets, gap and steel: ok');
