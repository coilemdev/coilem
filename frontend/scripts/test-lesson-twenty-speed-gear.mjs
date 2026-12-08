import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/speedGearLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// The joint's demand: 60 N·m at 90 rpm is 565 W.
near(lab.JOINT_POWER_W, 60 * 90 * 2 * Math.PI / 60);
near(lab.JOINT_POWER_W, 565.5, 0.1);

// The solved all-day curve on 48 V, thinned: flat to the corner, then falling to nothing.
const curve = {
  speed_rpm: [0, 1064, 1200, 1350, 1800, 2400, 2700, 3000, 3274],
  torque_Nm: [8.69, 8.69, 8.28, 7.6, 5.54, 3.38, 2.44, 1.41, 0],
};
near(lab.torqueAt(curve, 0), 8.69);
near(lab.torqueAt(curve, 900), 8.69);
near(lab.torqueAt(curve, 1275), 7.94);
// Past the curve's end there is no torque, and none at a speed below zero.
assert.equal(lab.torqueAt(curve, 3600), 0);
assert.equal(lab.torqueAt(curve, -1), 0);
assert.equal(lab.torqueAt({ speed_rpm: [], torque_Nm: [] }, 100), 0);

// 5:1 asks the motor for 12 N·m: more than it holds even standing still.
const five = lab.checkRatio(curve, 5);
near(five.motorTorqueNm, 12);
near(five.motorSpeedRpm, 450);
assert.equal(five.verdict, 'torque');
near(five.jointStallNm, 43.45);
// 10:1 and 20:1 land under the curve.
const ten = lab.checkRatio(curve, 10);
assert.equal(ten.verdict, 'fits');
near(ten.jointAvailableNm, 86.9);
const twenty = lab.checkRatio(curve, 20);
assert.equal(twenty.verdict, 'fits');
near(twenty.availableNm, 5.54);
// 40:1 has torque to spare standing still, but the motor is out of volts at 3,600 rpm.
const forty = lab.checkRatio(curve, 40);
assert.equal(forty.verdict, 'speed');
assert.equal(forty.availableNm, 0);
// Every gearbox asks the motor for the same power.
for (const check of [five, ten, twenty, forty]) {
  near(lab.powerW(check.motorTorqueNm, check.motorSpeedRpm), lab.JOINT_POWER_W);
}

// The joint feels the rotor's inertia times the ratio squared.
near(lab.reflectedInertia(7.2e-4, 10), 0.072);
near(lab.reflectedInertia(7.2e-4, 20) / lab.reflectedInertia(7.2e-4, 10), 4);
// The Feel prediction: through 10:1 the solved rotor (0.000721 kg·m²) feels heavier than the 0.05 kg·m² leg.
assert.deepEqual(lab.INERTIA_PREDICTIONS, ['lighter', 'same', 'heavier']);
assert.equal(lab.inertiaAnswer(7.21e-4), lab.CORRECT_INERTIA_PREDICTION);
near(lab.reflectedInertia(7.21e-4, lab.FEEL_RATIO) / lab.LINK_INERTIA_KG_M2, 1.44, 0.01);
assert.equal(lab.inertiaAnswer(1e-4), 'lighter');
assert.equal(lab.inertiaAnswer(5e-4), 'same');

assert.deepEqual(lab.ALL_KEYS, ['bus:48', 'bus:24']);

// The lab walks its checkpoints in order.
let progress = lab.createSpeedGearLabProgress();
const reduce = (action) => { progress = lab.speedGearLabReducer(progress, action); };
assert.equal(lab.canSolve(progress, 'bus:48'), false);
reduce({ type: 'solved', key: 'bus:48' });
assert.deepEqual(progress.solved, [], 'a solve is earned after its prediction');
reduce({ type: 'predict-volts', prediction: 'half' });
assert.equal(progress.voltsPrediction, null, 'the second prediction waits for the first lab');
reduce({ type: 'predict-corner', prediction: 'flat' });
reduce({ type: 'predict-corner', prediction: 'corner' });
assert.equal(progress.cornerPrediction, 'corner', 'prediction can be revised');
reduce({ type: 'solved', key: 'bus:24' });
assert.deepEqual(progress.solved, []);
reduce({ type: 'solved', key: 'bus:48' });
assert.equal(lab.cornerComplete(progress), true);
reduce({ type: 'predict-volts', prediction: 'half' });
reduce({ type: 'solved', key: 'bus:24' });
assert.equal(lab.voltsComplete(progress), true);
reduce({ type: 'try-ratio', ratio: 10 });
assert.deepEqual(progress.ratiosTried, [], 'gearboxes are tried after the power prediction');
reduce({ type: 'predict-power', prediction: 'same' });
[10, 10, 7, 5, 20].forEach((ratio) => reduce({ type: 'try-ratio', ratio }));
assert.deepEqual(progress.ratiosTried, [10, 5, 20]);
assert.equal(lab.gearComplete(progress), false);
reduce({ type: 'predict-inertia', prediction: 'heavier' });
assert.equal(progress.inertiaPrediction, null);
reduce({ type: 'try-ratio', ratio: 40 });
assert.equal(lab.gearComplete(progress), true);
reduce({ type: 'choose-ratio', choice: 'ten' });
assert.equal(progress.ratioChoice, null);
reduce({ type: 'predict-inertia', prediction: 'four' });
assert.equal(progress.inertiaPrediction, null, 'the old ratio-squared options are gone');
reduce({ type: 'predict-inertia', prediction: 'same' });
reduce({ type: 'predict-inertia', prediction: 'heavier' });
assert.equal(progress.inertiaPrediction, 'heavier', 'prediction can be revised');
assert.equal(lab.inertiaComplete(progress), true);
assert.equal(lab.speedGearLabComplete(progress), false);
reduce({ type: 'choose-ratio', choice: 'twenty' });
reduce({ type: 'choose-ratio', choice: 'ten' });
assert.equal(progress.ratioChoice, 'ten');
assert.equal(lab.speedGearLabComplete(progress), true);

assert.equal(lab.speedGearLabComplete(lab.completedSpeedGearLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createSpeedGearLabProgress());

// Stored progress keeps only what the lab knows.
assert.equal(lab.readStoredSpeedGearProgress(null), null);
assert.deepEqual(
  lab.readStoredSpeedGearProgress({
    cornerPrediction: 'x', voltsPrediction: 'half', ratiosTried: [10, 10, 3, '5'], solved: ['bus:48', 'made-up'],
  }),
  { ...lab.createSpeedGearLabProgress(), voltsPrediction: 'half', ratiosTried: [10], solved: ['bus:48'] },
);
assert.equal(lab.readStoredSpeedGearProgress({ inertiaPrediction: 'four' }).inertiaPrediction, null);
assert.equal(lab.readStoredSpeedGearProgress({ inertiaPrediction: 'heavier' }).inertiaPrediction, 'heavier');
// A reload goes back to the step after Gear the learner was on.
assert.deepEqual(['inertia', 'choose', 'check', 'solve', null, 1].map(lab.readStoredAfterGear), ['inertia', 'choose', 'check', null, null, null]);

console.log('lesson 20 speed and gear: ok');
