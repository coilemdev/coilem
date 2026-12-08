import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/motorConstantKmLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// The solved numbers of the lesson's motor: 36 turns, 45% fill.
const kv = 76.64;
const kt = 0.15290;
const r = 0.042695;
const torque = kt * 5;
const heat = lab.copperLossW(5, r);
near(heat, 3 * 25 * r);
const km = lab.motorConstantKm(torque, heat);
near(km, 0.4272, 1e-3);

// Km predicts the heat of any torque: twice the torque, four times the heat.
near(lab.heatToHoldW(torque, km), heat);
near(lab.heatToHoldW(2 * torque, km), 4 * heat);
near(lab.torqueForHeatNm(heat, km), torque);
near(lab.torqueForHeatNm(4 * heat, km), 2 * torque);

// The datasheet form agrees with the measured one: phase R is half the lead-to-lead R in wye.
near(lab.kmFromDatasheet(kt, 2 * r), km);

// Rewinding at the same fill leaves Km alone: Kt halves, resistance quarters.
near(lab.kmFromDatasheet(kt / 2, 2 * (r / 4)), km);

// Delta: Kv up by √3, Kt per lead ampere down by √3, lead-to-lead R a third, Km unchanged.
const wye = lab.terminalConstants({ kvRpmPerV: kv, ktNmPerA: kt, phaseResistanceOhm: r, connection: 'wye' });
const delta = lab.terminalConstants({ kvRpmPerV: kv, ktNmPerA: kt, phaseResistanceOhm: r, connection: 'delta' });
near(wye.lineToLineOhm, 2 * r);
near(wye.km, km);
near(delta.kvRpmPerV, kv * Math.sqrt(3));
near(delta.ktNmPerA, kt / Math.sqrt(3));
near(delta.lineToLineOhm, (2 * r) / 3);
near(delta.km, km);
// Kt × Kv is the same from the leads either way.
near(delta.kvRpmPerV * delta.ktNmPerA, wye.kvRpmPerV * wye.ktNmPerA);
// The same winding current makes the same heat, seen from the leads in delta.
near(1.5 * (5 * Math.sqrt(3)) ** 2 * delta.lineToLineOhm, heat);

// More copper: resistance goes as 1/fill, so Km goes as √fill.
const kmAt = (fill) => lab.kmFromDatasheet(kt, 2 * r * (lab.STANDARD_FILL / fill));
near(kmAt(lab.HIGH_FILL) / kmAt(lab.LOW_FILL), Math.SQRT2);
near(lab.heatToHoldW(torque, kmAt(lab.HIGH_FILL)), lab.heatToHoldW(torque, kmAt(lab.LOW_FILL)) / 2);

// The joint: the high-Kv, well-filled motor holds the load cooler than the low-Kv, poorly filled one.
const motorA = lab.kmFromDatasheet(kt, 2 * r * (0.45 / 0.30));
const motorB = lab.kmFromDatasheet(kt / 2, 2 * (r / 4) * (0.45 / 0.60));
assert.ok(motorB > motorA);
assert.ok(lab.heatToHoldW(lab.JOINT.holdTorqueNm, motorA) > lab.JOINT.heatLimitW);
assert.ok(lab.heatToHoldW(lab.JOINT.holdTorqueNm, motorB) < lab.JOINT.heatLimitW);
assert.equal(lab.CORRECT_MOTOR_CHOICE, 'b');

// Checkpoints cannot be earned out of order; a first answer stands.
let progress = lab.createKmLabProgress();
const reduce = (action) => { progress = lab.kmLabReducer(progress, action); };
for (const action of [
  { type: 'predict-heat', prediction: 'quadruple' }, { type: 'held-double' }, { type: 'predict-km', prediction: 'same' },
  { type: 'rewound-held' }, { type: 'delta-seen' }, { type: 'predict-fill', prediction: 'root-two' },
  { type: 'try-fill', fill: 0.6 }, { type: 'choose-motor', choice: 'b' },
]) reduce(action);
assert.deepEqual(progress, lab.createKmLabProgress());

reduce({ type: 'held' });
reduce({ type: 'held-double' });
assert.equal(progress.heldDouble, false, 'no second hold before the heat prediction');
reduce({ type: 'predict-heat', prediction: 'triple' });
reduce({ type: 'predict-heat', prediction: 'double' });
reduce({ type: 'predict-heat', prediction: 'quadruple' });
assert.equal(progress.heatPrediction, 'quadruple');
reduce({ type: 'held-double' });
assert.equal(lab.holdComplete(progress), true);

reduce({ type: 'rewound-held' });
reduce({ type: 'delta-seen' });
assert.equal(progress.deltaSeen, false, 'no delta before the rewind is measured');
reduce({ type: 'predict-km', prediction: 'same' });
reduce({ type: 'delta-seen' });
assert.equal(progress.deltaSeen, false);
reduce({ type: 'rewound-held' });
reduce({ type: 'delta-seen' });
assert.equal(lab.windingComplete(progress), true);

reduce({ type: 'try-fill', fill: 0.6 });
assert.deepEqual(progress.fillsTried, [], 'no fill reading before the prediction');
reduce({ type: 'predict-fill', prediction: 'root-two' });
reduce({ type: 'try-fill', fill: 0.5 });
reduce({ type: 'try-fill', fill: 0.6 });
reduce({ type: 'try-fill', fill: 0.6 });
reduce({ type: 'choose-motor', choice: 'b' });
assert.equal(progress.motorChoice, null, 'both the emptier and the fuller slot must be read');
reduce({ type: 'try-fill', fill: 0.3 });
assert.equal(lab.copperComplete(progress), true);
reduce({ type: 'choose-motor', choice: 'c' });
reduce({ type: 'choose-motor', choice: 'a' });
reduce({ type: 'choose-motor', choice: 'b' });
assert.equal(progress.motorChoice, 'b');
assert.equal(lab.kmLabComplete(progress), true);

assert.deepEqual(
  lab.readStoredKmProgress(JSON.parse(JSON.stringify(progress))),
  { ...progress, fillsTried: [0.3, 0.6] },
);
assert.equal(lab.readStoredKmProgress(undefined), null);
assert.deepEqual(
  lab.readStoredKmProgress({ held: 1, heatPrediction: 'x', fillsTried: [0.45, 9], motorChoice: 'z' }),
  { ...lab.createKmLabProgress(), fillsTried: [0.45] },
);
assert.equal(lab.kmLabComplete(lab.completedKmLabProgress()), true);

// A reopened lesson fetches only the earned solves the step on show reads.
const done = lab.completedKmLabProgress();
assert.deepEqual(lab.solvesOnShow('design', done), [[36, 5], [36, 10]]);
assert.deepEqual(lab.solvesOnShow('mesh', done), [[36, 5], [18, 10]]);
assert.deepEqual(lab.solvesOnShow('solve', done), [[36, 5]]);
assert.deepEqual(lab.solvesOnShow('job', done), [[36, 5], [18, 10]]);
assert.deepEqual(lab.solvesOnShow('check', done), [], 'the quiz needs no solve');
assert.deepEqual(lab.solvesOnShow('design', lab.createKmLabProgress()), [], 'nothing unearned is fetched');
assert.deepEqual(lab.solvesOnShow('mesh', { ...lab.createKmLabProgress(), held: true }), [[36, 5]]);

// The step after Copper is stored so a reload returns to it.
assert.equal(lab.readStoredAfterCopper('job'), 'job');
assert.equal(lab.readStoredAfterCopper('check'), 'check');
assert.equal(lab.readStoredAfterCopper('solve'), null);
assert.equal(lab.readStoredAfterCopper(undefined), null);

reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createKmLabProgress());
console.log('lesson 13 motor constant Km: ok');
