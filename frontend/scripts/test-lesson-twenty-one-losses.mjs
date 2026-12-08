import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/lossesLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// A small map: copper heat goes with torque squared and not with speed; iron heat goes with speed.
// The top-right corner is out of the motor's reach.
const map = {
  speed_rpm: [500, 1000, 2000],
  torque_Nm: [2, 4, 8],
  copper_loss_W: [[4, 4, 4], [16, 16, 16], [64, 64, null]],
  iron_loss_W: [[5, 10, 20], [5, 10, 20], [5, 10, null]],
};

// On a grid point: 4 N·m at 1,000 rpm is 419 W of work with 26 W of heat.
const onGrid = lab.powerSplit(map, 4, 1000);
near(onGrid.outW, 4 * 1000 * 2 * Math.PI / 60);
assert.equal(onGrid.copperW, 16);
assert.equal(onGrid.ironW, 10);
near(onGrid.inW, onGrid.outW + 26);
near(onGrid.efficiencyPct, (onGrid.outW / onGrid.inW) * 100);

// Between grid points the heats are read between their neighbours.
const inside = lab.powerSplit(map, 3, 750);
near(inside.copperW, 10);
near(inside.ironW, 7.5);

// Standing still: the same copper heat, no iron heat, no work, 0% efficient.
const held = lab.powerSplit(map, 4, 0);
assert.equal(held.copperW, 16);
assert.equal(held.ironW, 0);
assert.equal(held.outW, 0);
assert.equal(held.efficiencyPct, 0);
// Below the first speed the iron heat scales down with speed.
near(lab.powerSplit(map, 4, 250).ironW, 2.5);
// Below the first torque the copper heat scales with torque squared.
near(lab.powerSplit(map, 1, 500).copperW, 1);
near(lab.powerSplit(map, 1, 500).ironW, 5);

// Out of the motor's reach, off the map, or nonsense: nothing.
assert.equal(lab.powerSplit(map, 8, 2000), null);
assert.equal(lab.powerSplit(map, 7, 1800), null);
assert.equal(lab.powerSplit(map, 9, 500), null);
assert.equal(lab.powerSplit(map, 4, 2500), null);
assert.equal(lab.powerSplit(map, -1, 500), null);
assert.equal(lab.powerSplit({ speed_rpm: [500], torque_Nm: [2], copper_loss_W: [[4]], iron_loss_W: [[5]] }, 2, 500), null);
// An edge of the reachable region still reads: the out-of-reach corner carries no weight.
assert.equal(lab.powerSplit(map, 8, 1000).copperW, 64);

// Holding heat from Km: half the torque is a quarter of the heat.
near(lab.holdingHeatW(3, 0.4), 56.25);
near(lab.holdingHeatW(3, 0.6), 25);
near(lab.holdingHeatW(6, 1) / lab.holdingHeatW(3, 1), 4);

// The lab walks its checkpoints in order.
let progress = lab.createLossesLabProgress();
const reduce = (action) => { progress = lab.lossesLabReducer(progress, action); };
reduce({ type: 'solved', key: 'map' });
assert.deepEqual(progress.solved, [], 'the solve is earned after its prediction');
reduce({ type: 'predict-move', prediction: 'same' });
assert.equal(progress.movePrediction, null);
reduce({ type: 'predict-hold', prediction: 'half' });
reduce({ type: 'predict-hold', prediction: 'none' });
assert.equal(progress.holdPrediction, 'none', 'prediction can be revised');
reduce({ type: 'predict-move', prediction: 'same' });
assert.equal(progress.movePrediction, null, 'the next prediction waits for the solve');
reduce({ type: 'solved', key: 'other' });
reduce({ type: 'solved', key: 'map' });
assert.equal(lab.holdComplete(progress), true);
reduce({ type: 'predict-iron', prediction: 'double' });
assert.equal(progress.ironPrediction, null);
reduce({ type: 'predict-move', prediction: 'same' });
assert.equal(lab.moveComplete(progress), true);
reduce({ type: 'predict-iron', prediction: 'double' });
assert.equal(lab.ironComplete(progress), true);
reduce({ type: 'choose-motor', choice: 'b' });
assert.equal(progress.motorChoice, null);
reduce({ type: 'predict-gear', prediction: 'half' });
assert.equal(lab.gearComplete(progress), true);
assert.equal(lab.lossesLabComplete(progress), false);
reduce({ type: 'choose-motor', choice: 'a' });
reduce({ type: 'choose-motor', choice: 'b' });
assert.equal(progress.motorChoice, 'b');
assert.equal(lab.lossesLabComplete(progress), true);

assert.equal(lab.lossesLabComplete(lab.completedLossesLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createLossesLabProgress());

// Stored progress keeps only what the lab knows.
assert.equal(lab.readStoredLossesProgress('x'), null);
assert.deepEqual(
  lab.readStoredLossesProgress({ holdPrediction: 'none', gearPrediction: 'tenth', solved: ['map', 'made-up'] }),
  { ...lab.createLossesLabProgress(), holdPrediction: 'none', solved: ['map'] },
);

console.log('lesson 21 losses: ok');
