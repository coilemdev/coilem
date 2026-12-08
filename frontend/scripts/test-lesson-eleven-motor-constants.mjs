import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/motorConstantsLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// Kt × Kv from power balance, √3·V·I = T·ω, with Kv on the line-to-line peak.
near(lab.KT_KV_PRODUCT, (60 * Math.sqrt(3)) / (2 * Math.PI * Math.SQRT2));
near(lab.KT_KV_PRODUCT, 11.695, 1e-3);

// Back-EMF is proportional to speed; Kv is Ke upside down on the peak voltage.
// The motor the lesson measures: Ke 9.23 V/krpm, Kv 76.6 rpm/V (as in Lesson 12's fixture).
const ke = 9.231;
near(lab.backEmfAtSpeed(ke, 1000), ke);
near(lab.backEmfAtSpeed(ke, 2000), 2 * ke);
const kv = lab.kvFromKe(ke);
near(kv, 76.60, 0.01);
near(lab.backEmfAtSpeed(ke, kv) * Math.SQRT2, 1);
near(lab.ktFromKv(kv), 0.15268, 1e-4);
near(lab.percentDifference(110, 100), 10);

// An ideal motor balances exactly at any operating point.
const idealKt = lab.ktFromKv(kv);
for (const [rpm, currentA] of [[500, 5], [3000, 10]]) {
  const balance = lab.powerBalance({ keVPerKrpm: ke, torqueNm: idealKt * currentA, currentA, rpm });
  near(balance.electricalW, balance.mechanicalW, 1e-9);
  near(balance.differencePct, 0, 1e-9);
}
near(lab.powerBalance({ keVPerKrpm: ke, torqueNm: 0.7664, currentA: 5, rpm: 1000 }).mechanicalW, 0.7664 * 1000 * 2 * Math.PI / 60);

// The job: voltage sets the speed ceiling, current sets the torque.
const job = (batteryV) => lab.jobCheck({ kvRpmPerV: kv, ktNmPerA: 0.1533, batteryV, ...lab.JOB });
assert.equal(job(12).reachable, false);
assert.equal(job(24).reachable, false);
assert.equal(job(48).reachable, true);
near(job(24).noLoadRpm, kv * 24);
near(job(24).currentA, job(48).currentA);
near(job(48).currentA, 1 / 0.1533);
near(job(48).powerW, 1 * 3000 * 2 * Math.PI / 60);
assert.equal(lab.smallestBatteryForJob(kv), 48);
assert.equal(lab.smallestBatteryForJob(130), 24);
assert.equal(lab.smallestBatteryForJob(10), null);
// About 18% of the 48 V battery is left at 3,000 rpm: a little more than Lesson 10's 15% reserve.
near(lab.voltageLeftPct(kv, 48), (1 - 3000 / (kv * 48)) * 100);
assert.ok(lab.voltageLeftPct(kv, 48) > 15 && lab.voltageLeftPct(kv, 48) < 20);

// Checkpoints cannot be earned out of order.
let progress = lab.createMotorConstantsLabProgress();
const reduce = (action) => { progress = lab.motorConstantsLabReducer(progress, action); };
reduce({ type: 'predict-speed', prediction: 'double' });
reduce({ type: 'inspect-speed', rpm: 2000 });
reduce({ type: 'solved', currentA: 5 });
reduce({ type: 'compare' });
reduce({ type: 'try-battery', reachable: true });
assert.deepEqual(progress, lab.createMotorConstantsLabProgress());

reduce({ type: 'spun' });
assert.deepEqual(progress.speedsInspected, [1000]);
reduce({ type: 'inspect-speed', rpm: 2000 });
assert.equal(lab.spinComplete(progress), false, 'no reading before the prediction');
reduce({ type: 'predict-speed', prediction: 'bogus' });
assert.equal(progress.speedPrediction, null);
reduce({ type: 'predict-speed', prediction: 'same' });
reduce({ type: 'predict-speed', prediction: 'double' });
assert.equal(progress.speedPrediction, 'double', 'prediction can be revised');
reduce({ type: 'inspect-speed', rpm: 1234 });
reduce({ type: 'inspect-speed', rpm: 500 });
assert.equal(lab.spinComplete(progress), false);
reduce({ type: 'inspect-speed', rpm: 2000 });
reduce({ type: 'inspect-speed', rpm: 2000 });
assert.deepEqual(progress.speedsInspected, [1000, 500, 2000]);
assert.equal(lab.spinComplete(progress), true);

reduce({ type: 'solved', currentA: 10 });
assert.equal(progress.highSolved, false, 'the low current comes first');
reduce({ type: 'predict-torque', prediction: 'double' });
assert.equal(progress.torquePrediction, null);
reduce({ type: 'solved', currentA: 7 });
reduce({ type: 'solved', currentA: 5 });
assert.equal(progress.lowSolved, true);
reduce({ type: 'solved', currentA: 10 });
assert.equal(progress.highSolved, false, 'no second torque solve before the prediction');
reduce({ type: 'predict-torque', prediction: 'double' });
reduce({ type: 'solved', currentA: 10 });
assert.equal(lab.loadComplete(progress), true);

reduce({ type: 'inspect-point', rpm: 1000, currentA: 5 });
assert.deepEqual(progress.pointsInspected, []);
reduce({ type: 'compare' });
assert.equal(progress.compared, false, 'no comparison before the Kt × Kv prediction');
reduce({ type: 'predict-product', prediction: 'bogus' });
assert.equal(progress.productPrediction, null);
reduce({ type: 'predict-product', prediction: 'one' });
reduce({ type: 'predict-product', prediction: 'constant' });
assert.equal(progress.productPrediction, 'constant', 'prediction can be revised');
reduce({ type: 'compare' });
assert.equal(progress.compared, true);
reduce({ type: 'inspect-point', rpm: 1000, currentA: 5 });
reduce({ type: 'inspect-point', rpm: 1000, currentA: 5 });
reduce({ type: 'inspect-point', rpm: 1000, currentA: 7 });
reduce({ type: 'inspect-point', rpm: 3000, currentA: 5 });
assert.deepEqual(progress.pointsInspected, ['1000-5', '3000-5']);
assert.equal(lab.compareComplete(progress), false, 'two speeds at one current test nothing new');
assert.deepEqual(lab.pointCurrentsRead(progress), [5]);
reduce({ type: 'inspect-point', rpm: 3000, currentA: 10 });
assert.deepEqual(lab.pointCurrentsRead(progress), [5, 10]);
assert.equal(lab.compareComplete(progress), true);

// The outrunner comes before the job, in order: spin, predict Kt from Kv, load.
reduce({ type: 'try-battery', reachable: true });
assert.equal(progress.jobOkSeen, false, 'no battery choice before the outrunner');
reduce({ type: 'predict-outrunner', prediction: 'smaller' });
reduce({ type: 'outrunner-loaded' });
assert.equal(progress.outrunnerPrediction, null);
assert.equal(progress.outrunnerLoaded, false);
reduce({ type: 'outrunner-spun' });
reduce({ type: 'outrunner-loaded' });
assert.equal(progress.outrunnerLoaded, false, 'no torque reading before the prediction');
reduce({ type: 'predict-outrunner', prediction: 'bogus' });
reduce({ type: 'predict-outrunner', prediction: 'larger' });
reduce({ type: 'predict-outrunner', prediction: 'smaller' });
assert.equal(progress.outrunnerPrediction, 'smaller', 'prediction can be revised');
reduce({ type: 'outrunner-loaded' });
assert.equal(lab.outrunnerComplete(progress), true);
// A higher Kv always means a lower Kt.
assert.equal(lab.CORRECT_KT_PREDICTION, 'smaller');
assert.ok(lab.ktFromKv(1430) < lab.ktFromKv(76.8) / 18);

reduce({ type: 'try-battery', reachable: true });
assert.equal(progress.jobOkSeen, false, 'no battery tried before the prediction');
reduce({ type: 'predict-battery', batteryV: 36 });
assert.equal(progress.batteryPrediction, null);
reduce({ type: 'predict-battery', batteryV: 24 });
reduce({ type: 'predict-battery', batteryV: 48 });
assert.equal(progress.batteryPrediction, 48, 'prediction can be revised');
reduce({ type: 'try-battery', reachable: true });
assert.equal(lab.jobComplete(progress), false, 'a battery that fails must be seen too');
reduce({ type: 'try-battery', reachable: false });
assert.equal(lab.motorConstantsLabComplete(progress), true);

// Stored progress survives a round trip and rejects junk.
assert.deepEqual(lab.readStoredMotorConstantsProgress(JSON.parse(JSON.stringify(progress))), progress);
assert.equal(lab.readStoredMotorConstantsProgress(null), null);
assert.equal(lab.readStoredMotorConstantsProgress('x'), null);
assert.deepEqual(
  lab.readStoredMotorConstantsProgress({ spun: 'yes', speedPrediction: 'triple', outrunnerPrediction: 'huge', productPrediction: 11.7, batteryPrediction: 36, speedsInspected: [2000, 42, 'a'], pointsInspected: [7, '1000-5'] }),
  { ...lab.createMotorConstantsLabProgress(), speedsInspected: [2000], pointsInspected: ['1000-5'] },
);
assert.equal(lab.motorConstantsLabComplete(lab.completedMotorConstantsLabProgress()), true);
assert.equal(lab.completedMotorConstantsLabProgress().productPrediction, lab.CORRECT_PRODUCT_PREDICTION);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createMotorConstantsLabProgress());
console.log('lesson 11 motor constants: ok');
