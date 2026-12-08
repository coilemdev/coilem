import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/coggingLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// Notches in a turn: 12 slots with 8, 10 and 14 poles.
assert.deepEqual([8, 10, 14].map((poles) => lab.notchesPerTurn(12, poles)), [24, 60, 84]);
assert.deepEqual([8, 10, 14].map((poles) => lab.greatestCommonDivisor(12, poles)), [4, 2, 2]);

// The solved 8-pole curve over one notch (the repeated end point left off).
const curve = [0.019, 0.031, 0.059, 0.247, 0.414, 0.655, 0.885, 0.946, 0.907, 0.82, 0.628, 0.343,
  0, -0.37, -0.669, -0.821, -0.959, -0.973, -0.881, -0.697, -0.458, -0.246, -0.104, -0.023];
near(lab.peakToPeak(curve), 1.919, 1e-3);
// The Feel prediction: with no current the swing is more than half the torque the motor makes when driven.
assert.deepEqual(lab.FEEL_PREDICTIONS, ['percent', 'tenth', 'half']);
assert.equal(lab.CORRECT_FEEL_PREDICTION, 'half');
const share = lab.peakToPeak(curve) / lab.DRIVEN_NM;
assert.ok(share > 0.5 && share < 0.8, `the swing is ${share} of the driven torque`);
// No twist leaves the curve alone.
assert.deepEqual(lab.skewedCurve(curve, 0), curve);
// A twist of one whole notch leaves only the curve's mean: no swing at all.
const full = lab.skewedCurve(curve, 1);
assert.ok(lab.peakToPeak(full) < 0.02, `one notch of twist leaves ${lab.peakToPeak(full)}`);
const mean = curve.reduce((sum, value) => sum + value, 0) / curve.length;
full.forEach((value) => near(value, mean, 0.01));
// Half a notch helps, but much less.
const half = lab.peakToPeak(lab.skewedCurve(curve, 0.5));
assert.ok(half > 0.8 && half < lab.peakToPeak(curve), `half a notch leaves ${half}`);
// A pure sine over the notch is cut to 2/π by half a notch of twist.
const sine = Array.from({ length: 48 }, (_, index) => Math.sin((2 * Math.PI * index) / 48));
near(lab.peakToPeak(lab.skewedCurve(sine, 0.5)) / 2, 2 / Math.PI, 0.01);

// The twist costs a little working torque: one notch of the 8-pole rotor is 60 electrical degrees.
near(lab.skewTorqueFactor(1, 60), Math.sin(Math.PI / 6) / (Math.PI / 6));
near(lab.skewTorqueFactor(1, 60), 0.955, 1e-3);
near(lab.skewTorqueFactor(0, 60), 1);

// A twist made of three straight pieces: one piece, or no twist, leaves the curve alone.
assert.deepEqual(lab.steppedSkewCurve(curve, 1, 1), curve);
assert.deepEqual(lab.steppedSkewCurve(curve, 0, 3), curve);
// Three pieces a third of a notch apart cancel a pure sine over the notch...
lab.steppedSkewCurve(sine, 1, 3).forEach((value) => near(value, 0, 1e-9));
// ...but pass a wave that fits three times into the notch untouched.
const third = Array.from({ length: 48 }, (_, index) => Math.sin((6 * Math.PI * index) / 48));
lab.steppedSkewCurve(third, 1, 3).forEach((value, index) => near(value, third[index], 1e-9));
// On the solved curve, three steps do most of the work of a smooth twist.
const stepped = lab.peakToPeak(lab.steppedSkewCurve(curve, 1, 3));
assert.ok(stepped < 0.25 * lab.peakToPeak(curve) && stepped > lab.peakToPeak(full), `three steps leave ${stepped}`);
// Three pieces 20 electrical degrees apart keep a little more torque than the smooth twist.
near(lab.steppedSkewTorqueFactor(1, 60, 3), 0.5 / (3 * Math.sin(Math.PI / 18)));
assert.ok(lab.steppedSkewTorqueFactor(1, 60, 3) > lab.skewTorqueFactor(1, 60));
near(lab.steppedSkewTorqueFactor(1, 60, 1), 1);

assert.equal(new Set(lab.LAB_KEYS).size, 7);
assert.equal(new Set(lab.ALL_KEYS).size, 11);
// The skew-under-load extra opens once the lab is done, and is not part of finishing it.
assert.equal(lab.canSolve(lab.createCoggingLabProgress(), lab.skewLoadKey('full')), false);
const finished = lab.completedCoggingLabProgress();
assert.equal(lab.coggingLabComplete(finished), true);
assert.equal(lab.hasSolved(finished, lab.skewLoadKey('full')), false);
assert.equal(lab.canSolve(finished, lab.skewLoadKey('full')), true);
assert.equal(lab.hasSolved(lab.coggingLabReducer(finished, { type: 'solved', key: lab.skewLoadKey('full') }), lab.skewLoadKey('full')), true);

// Checkpoints cannot be earned out of order; a first prediction stands.
let progress = lab.createCoggingLabProgress();
const reduce = (action) => { progress = lab.coggingLabReducer(progress, action); };
for (const action of [
  { type: 'solved', key: lab.rotorKey(lab.EIGHT) }, { type: 'predict-poles', prediction: 'tenth' },
  { type: 'solved', key: lab.rotorKey(lab.TEN) }, { type: 'predict-width', prediction: 'more' },
  { type: 'predict-skew', prediction: 'gone' }, { type: 'skew-tried' },
  { type: 'predict-load', prediction: 'same' }, { type: 'solved', key: lab.loadedKey(8) },
]) reduce(action);
assert.deepEqual(progress, lab.createCoggingLabProgress());

reduce({ type: 'predict-feel', prediction: 'nonsense' });
reduce({ type: 'predict-feel', prediction: 'notchy' });
assert.equal(progress.feelPrediction, null, 'the old hand-turn options are gone');
reduce({ type: 'predict-feel', prediction: 'percent' });
reduce({ type: 'predict-feel', prediction: 'half' });
assert.equal(progress.feelPrediction, 'half');
reduce({ type: 'solved', key: lab.rotorKey(lab.EIGHT) });
assert.equal(lab.feelComplete(progress), true);

reduce({ type: 'solved', key: lab.rotorKey(lab.FOURTEEN) });
assert.equal(lab.hasSolved(progress, lab.rotorKey(lab.FOURTEEN)), false, 'no solve before its prediction');
reduce({ type: 'predict-poles', prediction: 'tenth' });
reduce({ type: 'solved', key: lab.rotorKey(lab.TEN) });
assert.equal(lab.polesComplete(progress), false);
reduce({ type: 'solved', key: lab.rotorKey(lab.FOURTEEN) });
assert.equal(lab.polesComplete(progress), true);

reduce({ type: 'predict-width', prediction: 'less' });
reduce({ type: 'solved', key: lab.rotorKey(lab.WIDE) });
reduce({ type: 'solved', key: lab.rotorKey(lab.TUNED) });
assert.equal(lab.widthComplete(progress), true);

reduce({ type: 'skew-tried' });
assert.equal(progress.skewTried, false, 'the twist is tried after its prediction');
reduce({ type: 'predict-skew', prediction: 'half' });
reduce({ type: 'skew-tried' });
assert.equal(lab.skewComplete(progress), true);

reduce({ type: 'predict-load', prediction: 'hides' });
reduce({ type: 'solved', key: 'load:10' });
reduce({ type: 'solved', key: lab.loadedKey(8) });
assert.equal(lab.loadComplete(progress), false);
reduce({ type: 'solved', key: lab.loadedKey(14) });
assert.equal(lab.coggingLabComplete(progress), true);

assert.deepEqual(lab.readStoredCoggingProgress(JSON.parse(JSON.stringify(progress))), progress);
assert.equal(lab.readStoredCoggingProgress(undefined), null);
// A reload goes back to the step after Width the learner was on.
assert.deepEqual(['skew', 'load', 'check', 'solve', null, 3].map(lab.readStoredAfterWidth), ['skew', 'load', 'check', null, null, null]);
assert.deepEqual(
  lab.readStoredCoggingProgress({ feelPrediction: 'x', skewTried: 1, solved: ['8:74', 'made-up'] }),
  { ...lab.createCoggingLabProgress(), solved: ['8:74'] },
);
assert.equal(lab.coggingLabComplete(lab.completedCoggingLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createCoggingLabProgress());
console.log('lesson 19 cogging: ok');
