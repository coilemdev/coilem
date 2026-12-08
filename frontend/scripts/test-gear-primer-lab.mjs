import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/gearPrimerLab.ts', import.meta.url));

// 1. Spur gear ratio
assert.equal(lab.gearRatio(36, 12), 3);
assert.equal(lab.gearRatio(48, 12), 4);
assert.equal(lab.outputSpeedRpm(1800, 6), 300);
assert.equal(lab.outputTorqueNm(2, 6, 1), 12);
assert.ok(Math.abs(lab.outputTorqueNm(2, 6, 0.92) - 11.04) < 1e-9);

// 2. Conservation of mechanical power across any ideal ratio
const pIn = lab.mechanicalPowerW(lab.POWER_INPUT_TORQUE_NM, lab.POWER_INPUT_RPM);
assert.ok(Math.abs(pIn - lab.POWER_INPUT_POWER_W) < 1e-6);
for (const ratio of [1, 3, 5, 10]) {
  const pOut = lab.mechanicalPowerW(
    lab.outputTorqueNm(lab.POWER_INPUT_TORQUE_NM, ratio, 1),
    lab.outputSpeedRpm(lab.POWER_INPUT_RPM, ratio),
  );
  assert.ok(Math.abs(pOut - pIn) < 1e-6, `ideal power conserved at ${ratio}:1`);
}
assert.ok(Math.abs(lab.gearboxLossW(100, 0.92) - 8) < 1e-9);

// 3. Planetary kinematics: N = 1 + Z_ring / Z_sun and multi-stage multiplication
assert.equal(lab.planetaryStageRatio(15, 45), 4);
assert.equal(lab.planetaryStageRatio(12, 48), 5);
assert.equal(lab.planetaryStageRatio(9, 81), 10);
assert.equal(lab.multiStageRatio([4, 5]), 20);
assert.equal(lab.multiStageRatio([5, 8]), 40);

// 4. Reflected rotor inertia scales as N^2
const j5 = lab.reflectedInertiaKgM2(0.0005, 5);
const j10 = lab.reflectedInertiaKgM2(0.0005, 10);
assert.ok(Math.abs(j10 / j5 - 4) < 1e-9, 'doubling ratio quadruples reflected inertia');
assert.equal(lab.backdrivabilityBand(5).band, 'transparent');
assert.equal(lab.backdrivabilityBand(10).band, 'moderate');
assert.equal(lab.backdrivabilityBand(20).band, 'stiff');
assert.equal(lab.backdrivabilityBand(40).band, 'locked');

console.log('gear primer lab: ok');
