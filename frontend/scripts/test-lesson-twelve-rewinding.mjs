import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/rewindingLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// The rewound winding at the matched current has the standard winding's ampere-turns.
assert.equal(lab.MATCHED_CURRENT_A, 10);
assert.equal(lab.MATCHED_CURRENT_A * lab.REWOUND_TURNS, lab.LOW_CURRENT_A * lab.BASE_TURNS);

// Resistance goes as turns squared; Kv as 1/turns; Kt as turns.
const baseR = 0.0426952;
near(lab.rewoundResistanceOhm(baseR, 36, 18), baseR / 4);
near(lab.rewoundResistanceOhm(baseR, 36, 72), baseR * 4);
near(lab.rewoundKv(76.64, 36, 18), 153.28);
near(lab.rewoundKt(0.1529, 36, 18), 0.07645);
// Kt × Kv does not depend on the winding.
near(lab.rewoundKv(76.64, 36, 9) * lab.rewoundKt(0.1529, 36, 9), 76.64 * 0.1529);

// Copper heat, 3·I²·R: equal at equal ampere-turns, a quarter at equal amps.
near(lab.copperLossW(5, baseR), 3 * 25 * baseR);
near(lab.copperLossW(10, baseR / 4), lab.copperLossW(5, baseR));
near(lab.copperLossW(5, baseR / 4), lab.copperLossW(5, baseR) / 4);

// The job: 36 turns run out of volts, 9 turns out of amps, 18 turns fit.
// The controller gives 12 A rms, so neither amp verdict rests on a thin margin.
assert.equal(lab.JOB.controllerLimitA, 12);
const job = (turns) => lab.windingJob({ turns, baseKv: 76.64, baseKt: 0.1529, baseResistanceOhm: baseR, ...lab.JOB });
assert.deepEqual([job(36).speedOk, job(36).currentOk, job(36).fits], [false, true, false]);
assert.deepEqual([job(18).speedOk, job(18).currentOk, job(18).fits], [true, true, true]);
assert.deepEqual([job(9).speedOk, job(9).currentOk, job(9).fits], [true, false, false]);
near(job(18).ceilingRpm, 153.28 * 24);
near(job(18).currentA, 0.6 / 0.07645);
// The heat of the job is the same whatever the winding.
near(job(36).heatW, job(18).heatW, 1e-9);
near(job(9).heatW, job(18).heatW, 1e-9);
assert.equal(lab.JOB_TURNS.filter((turns) => job(turns).fits).length, 1);
near(job(9).currentA, 0.6 / (0.1529 / 4));
assert.ok(job(9).currentA > lab.JOB.controllerLimitA * 1.2, '9 turns fail by a wide margin');
assert.ok(job(18).currentA < lab.JOB.controllerLimitA * 0.7, '18 turns fit by a wide margin');
// A solved Kt up to 10% higher still leaves 9 turns out of amps.
assert.equal(lab.windingJob({ turns: 9, baseKv: 76.64, baseKt: 0.1529 * 1.1, baseResistanceOhm: baseR, ...lab.JOB }).currentOk, false);
// Twice the amps of the fitting winding: four times the heat in the controller and cables.
near(job(9).currentA / job(18).currentA, 2);

// Checkpoints cannot be earned out of order, and predictions can be revised.
let progress = lab.createRewindingLabProgress();
const reduce = (action) => { progress = lab.rewindingLabReducer(progress, action); };
reduce({ type: 'predict-resistance', prediction: 'quarter' });
reduce({ type: 'spun-both' });
reduce({ type: 'driven-both' });
reduce({ type: 'matched' });
reduce({ type: 'try-turns', turns: 18 });
assert.deepEqual(progress, lab.createRewindingLabProgress());

reduce({ type: 'rewound' });
reduce({ type: 'spun-both' });
assert.equal(progress.spunBoth, false, 'no spin before the resistance prediction');
reduce({ type: 'predict-back-emf', prediction: 'half' });
assert.equal(progress.backEmfPrediction, null, 'no back-EMF prediction before the resistance prediction');
reduce({ type: 'predict-resistance', prediction: 'bogus' });
reduce({ type: 'predict-resistance', prediction: 'half' });
reduce({ type: 'predict-resistance', prediction: 'quarter' });
assert.equal(progress.resistancePrediction, 'quarter');
assert.equal(lab.rewindComplete(progress), true);

reduce({ type: 'driven-both' });
reduce({ type: 'predict-torque', prediction: 'half' });
assert.equal(progress.torquePrediction, null, 'no torque prediction before the spin');
reduce({ type: 'spun-both' });
assert.equal(progress.spunBoth, false, 'no spin before the back-EMF prediction');
reduce({ type: 'predict-back-emf', prediction: 'bogus' });
assert.equal(progress.backEmfPrediction, null);
reduce({ type: 'predict-back-emf', prediction: 'double' });
reduce({ type: 'predict-back-emf', prediction: 'half' });
assert.equal(progress.backEmfPrediction, 'half', 'prediction can be revised');
assert.equal(lab.CORRECT_BACK_EMF_PREDICTION, 'half');
reduce({ type: 'spun-both' });
reduce({ type: 'driven-both' });
assert.equal(progress.drivenBoth, false, 'no drive before the torque prediction');
reduce({ type: 'predict-torque', prediction: 'half' });
reduce({ type: 'driven-both' });
assert.equal(lab.sameAmpsComplete(progress), true);

reduce({ type: 'matched' });
assert.equal(progress.matched, false, 'no matched drive before the heat prediction');
reduce({ type: 'predict-heat', prediction: 'more-torque' });
reduce({ type: 'predict-heat', prediction: 'same-both' });
assert.equal(progress.heatPrediction, 'same-both');
reduce({ type: 'matched' });
assert.equal(lab.sameHeatComplete(progress), true);

reduce({ type: 'try-turns', turns: 18 });
reduce({ type: 'try-turns', turns: 18 });
reduce({ type: 'try-turns', turns: 24 });
assert.deepEqual(progress.turnsTried, [18]);
assert.equal(lab.jobComplete(progress), false, 'both ways of failing must be seen');
reduce({ type: 'try-turns', turns: 36 });
reduce({ type: 'try-turns', turns: 9 });
assert.equal(lab.rewindingLabComplete(progress), true);

// Stored progress survives a round trip and rejects junk.
assert.deepEqual(
  lab.readStoredRewindingProgress(JSON.parse(JSON.stringify(progress))),
  { ...progress, turnsTried: [36, 18, 9] },
);
assert.equal(lab.readStoredRewindingProgress(null), null);
assert.deepEqual(
  lab.readStoredRewindingProgress({ rewound: 'yes', resistancePrediction: 'third', backEmfPrediction: 'triple', turnsTried: [18, 7, 'x'] }),
  { ...lab.createRewindingLabProgress(), turnsTried: [18] },
);
assert.equal(lab.rewindingLabComplete(lab.completedRewindingLabProgress()), true);
assert.equal(lab.completedRewindingLabProgress().backEmfPrediction, 'half');
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createRewindingLabProgress());
console.log('lesson 12 rewinding: ok');
