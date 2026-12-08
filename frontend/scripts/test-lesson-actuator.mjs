import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/actuatorLab.ts', import.meta.url));

let progress = lab.createActuatorLabProgress();
const reduce = (action) => { progress = lab.actuatorLabReducer(progress, action); };

assert.equal(lab.canSolveActuator(progress), false);
reduce({ type: 'solved', key: 'actuator:48' });
assert.deepEqual(progress.solved, [], 'actuator solve waits for Power prediction');

reduce({ type: 'try-ratio', ratio: 10 });
assert.deepEqual(progress.ratiosTried, [], 'ratios wait for Power step completion');

reduce({ type: 'predict-power', prediction: 'same' });
reduce({ type: 'predict-power', prediction: 'less' });
assert.equal(progress.powerPrediction, 'less', 'prediction can be revised freely');

reduce({ type: 'solved', key: 'actuator:48' });
assert.equal(lab.powerComplete(progress), true);

[10, 10, 99, 5, 20].forEach((ratio) => reduce({ type: 'try-ratio', ratio }));
assert.deepEqual(progress.ratiosTried, [10, 5, 20]);
assert.equal(lab.gearComplete(progress), false);

reduce({ type: 'predict-inertia', prediction: 'heavier' });
assert.equal(progress.inertiaPrediction, null, 'Feel prediction waits for all 4 ratios');

reduce({ type: 'try-ratio', ratio: 40 });
assert.equal(lab.gearComplete(progress), true);

reduce({ type: 'predict-heat', prediction: 'quarter' });
assert.equal(progress.heatPrediction, null, 'Heat prediction waits for Feel step');

reduce({ type: 'predict-inertia', prediction: 'heavier' });
assert.equal(lab.feelComplete(progress), true);

reduce({ type: 'choose-ratio', choice: 'ten' });
assert.equal(progress.ratioChoice, null, 'Ratio choice waits for Heat step');

reduce({ type: 'predict-heat', prediction: 'quarter' });
assert.equal(lab.heatComplete(progress), true);

reduce({ type: 'choose-ratio', choice: 'twenty' });
reduce({ type: 'choose-ratio', choice: 'ten' });
assert.equal(progress.ratioChoice, 'ten', 'ratio choice can be revised freely');
assert.equal(lab.actuatorLabComplete(progress), true);

assert.equal(lab.actuatorLabComplete(lab.completedActuatorLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createActuatorLabProgress());

assert.equal(lab.readStoredActuatorProgress(null), null);
assert.deepEqual(
  lab.readStoredActuatorProgress({
    powerPrediction: 'same',
    ratiosTried: [10, 10, 7, 20],
    heatPrediction: 'quarter',
    solved: ['actuator:48', 'bogus'],
  }),
  {
    ...lab.createActuatorLabProgress(),
    powerPrediction: 'same',
    ratiosTried: [10, 20],
    heatPrediction: 'quarter',
    solved: ['actuator:48'],
  },
);
assert.deepEqual(['heat', 'choose', 'check', 'design', null].map(lab.readStoredActuatorAfter), ['heat', 'choose', 'check', null, null]);

console.log('lesson 21 actuator: ok');
