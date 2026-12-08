// maxwellLab.ts: one check per law the Maxwell lesson teaches.
import assert from 'node:assert/strict';
import { MU_0 } from '../src/components/tutorials/unitsLab.ts';
import {
  EPSILON_0, ampereLoopTm, displacementCurrentA, enclosedFluxVm, formatFrequency, formatLength, gapFieldRateVPerMS,
  lightSpeedMPerS, loopEmfV, pointChargeFieldVPerM, radialLineCrossings, wavelengthM, wireFluxDensityT,
} from '../src/components/tutorials/maxwellLab.ts';

const near = (a, b, rel = 1e-9) => Math.abs(a / b - 1) < rel;

// Gauss for E: E times the sphere's area is q / epsilon0 at any radius.
for (const radius of [0.05, 0.1, 0.4]) {
  const flux = pointChargeFieldVPerM(1e-9, radius) * 4 * Math.PI * radius * radius;
  assert.ok(near(flux, enclosedFluxVm(1e-9)), `flux at ${radius} m`);
}
assert.ok(Math.abs(enclosedFluxVm(1e-9) - 112.94) < 0.01);
// Every line leaves a box round the charge; a box beside it gains what it loses.
assert.deepEqual(radialLineCrossings(16, 0, 50), { out: 16, in: 0 });
assert.deepEqual(radialLineCrossings(16, 30, 50), { out: 16, in: 0 });
const beside = radialLineCrossings(16, 120, 50);
assert.equal(beside.out, beside.in);
assert.ok(beside.out > 0 && beside.out < 8);

// Ampere: B times the circumference is mu0 I at any radius.
for (const radius of [0.008, 0.015, 0.03]) {
  assert.ok(near(wireFluxDensityT(8, radius) * 2 * Math.PI * radius, ampereLoopTm(8)));
}
assert.ok(Math.abs(ampereLoopTm(8) - 10.053e-6) < 1e-9);

// Faraday: 1 T/s through 1 m2 is 1 V, opposing the change; a steady field makes none.
assert.equal(loopEmfV(1, 1), -1);
assert.equal(loopEmfV(0.5, -2), 1);
assert.equal(Math.abs(loopEmfV(1, 0)), 0);

// Maxwell's term: the changing E in the gap stands in for exactly the charging current.
const rate = gapFieldRateVPerMS(2, 0.01);
assert.ok(near(displacementCurrentA(0.01, rate), 2));
assert.ok(near(rate, 2 / (EPSILON_0 * 0.01)));

// Together: the two constants give the speed of light.
assert.ok(Math.abs(lightSpeedMPerS() - 299_792_458) < 1, `c = ${lightSpeedMPerS()}`);
assert.ok(near(lightSpeedMPerS(), 1 / Math.sqrt(MU_0 * EPSILON_0)));
assert.ok(Math.abs(wavelengthM(50) - 5_995_849) < 1);
assert.equal(formatLength(wavelengthM(50)), '5,996 km');
assert.equal(formatLength(wavelengthM(2.4e9)), '12.5 cm');
assert.equal(formatLength(wavelengthM(5.5e14)), '545 nm');
assert.equal(formatFrequency(50), '50 Hz');
assert.equal(formatFrequency(2.4e9), '2.4 GHz');

console.log('[maxwell-lab] each law holds on its own arithmetic');
