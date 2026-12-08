import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/motorLossesLab.ts', import.meta.url));

let progress = lab.createMotorLossesLabProgress();
const reduce = (action) => { progress = lab.motorLossesLabReducer(progress, action); };

assert.equal(lab.canSolveMap(progress), false);
reduce({ type: 'solved', key: 'map' });
assert.deepEqual(progress.solved, [], 'map solve waits for Hold prediction');

reduce({ type: 'predict-spin', prediction: 'same' });
assert.equal(progress.spinPrediction, null, 'Load prediction waits for map solve');

reduce({ type: 'predict-hold', prediction: 'half' });
reduce({ type: 'predict-hold', prediction: 'none' });
assert.equal(progress.holdPrediction, 'none', 'prediction can be revised freely');

assert.equal(lab.canSolveMap(progress), true);
reduce({ type: 'solved', key: 'map' });
assert.equal(lab.holdComplete(progress), true);

reduce({ type: 'predict-iron', prediction: 'more' });
assert.equal(progress.ironPrediction, null, 'Iron prediction waits for Load step');

reduce({ type: 'predict-spin', prediction: 'same' });
assert.equal(lab.loadComplete(progress), true);

reduce({ type: 'predict-island', prediction: 'mid-base' });
assert.equal(progress.islandPrediction, null, 'Map prediction waits for Iron step');

reduce({ type: 'predict-iron', prediction: 'more' });
assert.equal(lab.ironComplete(progress), true);

reduce({ type: 'predict-island', prediction: 'mid-base' });
assert.equal(lab.mapComplete(progress), true);
assert.equal(lab.motorLossesLabComplete(progress), true);

assert.equal(lab.motorLossesLabComplete(lab.completedMotorLossesLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createMotorLossesLabProgress());

assert.equal(lab.readStoredMotorLossesProgress('bad'), null);
assert.deepEqual(
  lab.readStoredMotorLossesProgress({ holdPrediction: 'none', islandPrediction: 'invalid', solved: ['map'] }),
  { ...lab.createMotorLossesLabProgress(), holdPrediction: 'none', solved: ['map'] },
);
assert.deepEqual(['map', 'check', 'design', null].map(lab.readStoredMotorLossesAfter), ['map', 'check', null, null]);

console.log('lesson 20 motor-losses: ok');
