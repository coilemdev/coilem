import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/peakTorqueLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// Solved numbers of the lesson's motor: 12 mm of back iron, 42.7 mΩ, 0.685 kg of copper.
const r = 0.042695;
const mass = 0.685;
const ratedKt = 0.7645 / 5;
near(lab.pointHeatW(40, r), 3 * 1600 * r);
near(lab.shortfallPct(ratedKt, 40, 5.5788), 8.8, 0.1);
near(lab.shortfallPct(ratedKt, 80, 9.0887), 25.7, 0.1);
// Twice the current: four times the heat, a quarter of the time.
near(lab.burstSeconds(mass, lab.pointHeatW(40, r)) / lab.burstSeconds(mass, lab.pointHeatW(80, r)), 4);
near(lab.burstSeconds(mass, lab.pointHeatW(40, r)), 128.7, 0.5);
near(lab.heatBudgetJ(mass), 26372.5, 1);
// The burst runs from the everyday load's 40 °C to Lesson 16's 140 °C limit: the same 100 °C budget.
assert.equal(lab.BURST_START_C, 40);
assert.equal(lab.COPPER_LIMIT_C, 140);
assert.equal(lab.TEMPERATURE_RISE_K, 100);
near(lab.hotResistanceRisePct(lab.COPPER_LIMIT_C), 47.2, 0.1);
// Torque for the heat falls as the steel fills.
assert.ok(lab.pointKm(9.0887, 80, r) < lab.pointKm(5.5788, 40, r));
assert.ok(lab.pointKm(5.5788, 40, r) < lab.pointKm(0.7645, 5, r));

// The jump: only the thick back iron reaches the torque at the controller's limit, and it lasts.
const thickR = 0.102726;
const thickMass = 0.27;
assert.ok(7.5937 < lab.JOB.torqueNm && 9.9616 > lab.JOB.torqueNm);
assert.ok(lab.burstSeconds(thickMass, lab.pointHeatW(lab.JOB.controllerA, thickR)) > lab.JOB.seconds);
assert.equal(lab.CORRECT_MOTOR_CHOICE, 'thick');
assert.equal(new Set(lab.ALL_POINTS.map(lab.pointKey)).size, 8);
// The Steel step also solves the thick motor at the everyday load, for its own straight line.
assert.deepEqual(lab.STEEL_POINTS.map(lab.pointKey), ['18:80', '18:5']);

// Checkpoints cannot be earned out of order; a first answer stands.
let progress = lab.createPeakTorqueLabProgress();
const reduce = (action) => { progress = lab.peakTorqueLabReducer(progress, action); };
for (const action of [
  { type: 'predict-push', prediction: 'less' }, { type: 'solved', point: lab.BURST },
  { type: 'predict-bend', prediction: 'bigger-loss' }, { type: 'solved', point: lab.EXTREME },
  { type: 'predict-time', prediction: 'quarter' }, { type: 'time-seen' },
  { type: 'predict-steel', prediction: 'more' }, { type: 'choose-motor', choice: 'thick' },
]) reduce(action);
assert.deepEqual(progress, lab.createPeakTorqueLabProgress());

reduce({ type: 'solved', point: lab.RATED });
reduce({ type: 'solved', point: lab.BURST });
assert.equal(lab.hasSolved(progress, lab.BURST), false, 'no burst before its prediction');
reduce({ type: 'predict-push', prediction: 'nonsense' });
reduce({ type: 'predict-push', prediction: 'eight' });
reduce({ type: 'predict-push', prediction: 'less' });
assert.equal(progress.pushPrediction, 'less');
reduce({ type: 'solved', point: lab.BURST });
assert.equal(lab.pushComplete(progress), true);

reduce({ type: 'solved', point: lab.FILL_INS[0] });
assert.equal(lab.hasSolved(progress, lab.FILL_INS[0]), false, 'the curve is filled in after the 80 A point');
reduce({ type: 'predict-bend', prediction: 'sixteen' });
reduce({ type: 'solved', point: lab.EXTREME });
assert.equal(lab.bendComplete(progress), false);
lab.FILL_INS.forEach((point) => reduce({ type: 'solved', point }));
assert.equal(lab.bendComplete(progress), true);

reduce({ type: 'time-seen' });
assert.equal(progress.timeSeen, false);
reduce({ type: 'predict-time', prediction: 'half' });
reduce({ type: 'time-seen' });
assert.equal(lab.timeComplete(progress), true);

reduce({ type: 'predict-steel', prediction: 'less' });
reduce({ type: 'solved', point: lab.THICK_JOB });
assert.equal(lab.hasSolved(progress, lab.THICK_JOB), false);
reduce({ type: 'solved', point: lab.THICK_EXTREME });
assert.equal(lab.steelComplete(progress), false, 'the thick motor also needs its 5 A point');
reduce({ type: 'solved', point: lab.THICK_RATED });
assert.equal(lab.steelComplete(progress), true);
reduce({ type: 'choose-motor', choice: 'thin' });
reduce({ type: 'choose-motor', choice: 'thick' });
assert.equal(progress.motorChoice, 'thick');
reduce({ type: 'solved', point: lab.THICK_JOB });
assert.equal(lab.peakTorqueLabComplete(progress), true);

assert.deepEqual(lab.readStoredPeakTorqueProgress(JSON.parse(JSON.stringify(progress))), progress);
assert.equal(lab.readStoredPeakTorqueProgress(undefined), null);
assert.deepEqual(
  lab.readStoredPeakTorqueProgress({ pushPrediction: 'x', timeSeen: 1, solved: ['12:5', 'made-up'] }),
  { ...lab.createPeakTorqueLabProgress(), solved: ['12:5'] },
);
assert.equal(lab.peakTorqueLabComplete(lab.completedPeakTorqueLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createPeakTorqueLabProgress());
console.log('lesson 15 peak torque: ok');
