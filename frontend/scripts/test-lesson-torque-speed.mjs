import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/torqueSpeedLab.ts', import.meta.url));

let progress = lab.createTorqueSpeedLabProgress();
const reduce = (action) => { progress = lab.torqueSpeedLabReducer(progress, action); };

assert.equal(lab.canSolve(progress, 'bus:48'), false);
reduce({ type: 'solved', key: 'bus:48' });
assert.deepEqual(progress.solved, [], '48 V solve waits for the Speed prediction');

reduce({ type: 'predict-power', prediction: 'past-base' });
assert.equal(progress.powerPeakPrediction, null, 'Power prediction waits for 48 V solve');

reduce({ type: 'predict-corner', prediction: 'flat' });
reduce({ type: 'predict-corner', prediction: 'corner' });
assert.equal(progress.cornerPrediction, 'corner', 'prediction can be revised freely');

assert.equal(lab.canSolve(progress, 'bus:48'), true);
reduce({ type: 'solved', key: 'bus:24' });
assert.deepEqual(progress.solved, [], '24 V solve waits for Volts step');
reduce({ type: 'solved', key: 'bus:48' });
assert.equal(lab.speedComplete(progress), true);

reduce({ type: 'predict-peak', prediction: 'lower' });
assert.equal(progress.peakCornerPrediction, null, 'Peak prediction waits for Power step');

reduce({ type: 'predict-power', prediction: 'past-base' });
assert.equal(lab.powerComplete(progress), true);

reduce({ type: 'predict-volts', prediction: 'half' });
assert.equal(progress.voltsPrediction, null, 'Volts prediction waits for Peak step');

reduce({ type: 'predict-peak', prediction: 'lower' });
assert.equal(lab.peakComplete(progress), true);

reduce({ type: 'predict-volts', prediction: 'half' });
assert.equal(lab.canSolve(progress, 'bus:24'), true);
reduce({ type: 'solved', key: 'bus:24' });
assert.equal(lab.voltsComplete(progress), true);
assert.equal(lab.torqueSpeedLabComplete(progress), true);

assert.equal(lab.torqueSpeedLabComplete(lab.completedTorqueSpeedLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createTorqueSpeedLabProgress());

assert.equal(lab.readStoredTorqueSpeedProgress(null), null);
assert.deepEqual(
  lab.readStoredTorqueSpeedProgress({
    cornerPrediction: 'invalid',
    powerPeakPrediction: 'past-base',
    peakCornerPrediction: 'lower',
    solved: ['bus:48', 'bogus'],
  }),
  {
    ...lab.createTorqueSpeedLabProgress(),
    powerPeakPrediction: 'past-base',
    peakCornerPrediction: 'lower',
    solved: ['bus:48'],
  },
);
assert.deepEqual(['volts', 'check', 'design', null].map(lab.readStoredTorqueSpeedAfter), ['volts', 'check', null, null]);

console.log('lesson 19 torque-speed: ok');
