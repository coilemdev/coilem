import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/armJointLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// Gravity's torque on the shoulder: 1 kg at 0.5 m and 2 kg at 0.25 m, straight out.
near(lab.gravityTorqueNm(0), 9.81);
near(lab.gravityTorqueNm(90), 0, 1e-9);
near(lab.gravityTorqueNm(-90), 0, 1e-9);
near(lab.gravityTorqueNm(-45), 9.81 * Math.SQRT1_2);
assert.ok(lab.SPEC.holdNm >= lab.gravityTorqueNm(0), 'the spec holds the arm straight out');
// The arm's inertia: a point payload and a uniform rod.
near(lab.ARM_INERTIA_KG_M2, 0.25 + 2 * 0.25 / 3);

// A motor like the lesson's short one, with round numbers.
const motor = {
  stack_mm: 10, turns: 36, all_day_current_rms_A: 10, all_day_torque_Nm: 1.2, Kt_Nm_per_A_rms: 0.12,
  phase_resistance_ohm: 0.04, Km_Nm_per_sqrt_W: 0.4, rotor_inertia_kg_m2: 0.0002,
};

// Through 10:1 with its own winding: 12 N·m at the joint, a rotor that feels like 0.02 kg·m².
const base = lab.handEstimate(motor, 36, 10);
near(base.jointHoldNm, 12);
assert.equal(base.holdOk, true);
near(base.reflectedKgM2, 0.02);
assert.equal(base.feelOk, true);
// The 20 N·m burst needs 2 N·m of the motor: 16.7 A, more than the controller's 15 A.
near(base.burstA, 2 / 0.12);
assert.equal(base.currentOk, false);
// No-load speed: 3/√6 × 24 V ÷ Kt, in rpm.
near(base.noLoadRpm, (3 / Math.sqrt(6)) * 24 / 0.12 * 60 / (2 * Math.PI));
assert.equal(base.speedOk, true);
near(base.holdHeatW, (1 / 0.4) ** 2);
assert.equal(lab.gearFits(base), true);
assert.equal(lab.windingFits(base), false);

// Twice the turns: twice the torque per amp, half the current, the same torque and the same heat.
const rewound = lab.handEstimate(motor, 72, 10);
near(rewound.ktNmPerA, 0.24);
near(rewound.allDayA, 5);
near(rewound.allDayNm, base.allDayNm);
near(rewound.holdHeatW, base.holdHeatW);
near(rewound.burstA, base.burstA / 2);
near(rewound.noLoadRpm, base.noLoadRpm / 2);
assert.equal(lab.windingFits(rewound), true);
// Half the turns: the winding could take 20 A, but the controller stops at 15 A.
const thick = lab.handEstimate(motor, 18, 10);
near(thick.allDayA, 15);
near(thick.allDayNm, 0.06 * 15);
assert.equal(thick.holdOk, false);

// Too low a ratio cannot hold; too high a ratio is felt.
assert.equal(lab.handEstimate(motor, 36, 5).holdOk, false);
const high = lab.handEstimate(motor, 36, 40);
near(high.feelShare, 0.0002 * 1600 / lab.ARM_INERTIA_KG_M2);
assert.equal(high.feelOk, false);
assert.equal(lab.gearFits(high), false);

// The solver's verdict, from a small solved design: 1.5 N·m all day up to 800 rpm, 3 N·m in a burst.
const solved = {
  stack_mm: 10, turns: 72, rotor_inertia_kg_m2: 0.0002,
  continuous: { speed_rpm: [0, 800, 1600], torque_Nm: [1.5, 1.5, 0] },
  peak: { speed_rpm: [0, 400, 1600], torque_Nm: [3, 3, 0] },
  speed_rpm: [200, 400, 600, 800],
  torque_Nm: [1, 2, 3],
  copper_loss_W: [[6, 6, 6, 6], [24, 24, 24, null], [54, 54, null, null]],
  iron_loss_W: [[1, 2, 3, 4], [1, 2, 3, null], [1, 2, null, null]],
};
const check = lab.checkDesign(solved, 10);
assert.equal(check.motorHoldNm, 1);
assert.equal(check.motorBurstNm, 2);
assert.equal(check.motorLiftRpm, 600);
const line = (id) => check.lines.find((item) => item.id === id);
near(line('hold').value, 15);
near(line('lift').value, 15);
// The burst curve at 600 rpm: 3 N·m falling to 0 between 400 and 1,600 rpm.
near(line('burst').value, 3 * (1600 - 600) / 1200 * 10);
assert.equal(line('burst').passes, true);
assert.equal(line('feel').passes, true);
assert.equal(check.passes, true);
// Holding still is all copper heat; lifting adds work and iron heat.
assert.equal(check.holdSplit.copperW, 6);
assert.equal(check.holdSplit.outW, 0);
assert.equal(check.liftSplit.ironW, 3);
near(check.liftSplit.outW, 1 * 600 * 2 * Math.PI / 60);
assert.equal(check.burstSplit.copperW, 24);

// Through 25:1 the motor would have to lift at 1,500 rpm, where it has too little torque left.
const fast = lab.checkDesign(solved, 25);
assert.equal(fast.lines.find((item) => item.id === 'hold').passes, true);
assert.equal(fast.lines.find((item) => item.id === 'lift').passes, false);
assert.equal(fast.lines.find((item) => item.id === 'burst').passes, false);
assert.equal(fast.passes, false);
assert.equal(fast.liftSplit, null, 'off the solved map');
// Through 5:1 the motor cannot hold the load all day.
assert.equal(lab.checkDesign(solved, 5).lines.find((item) => item.id === 'hold').passes, false);

// The lab walks its checkpoints in order.
let progress = lab.createArmJointLabProgress();
const reduce = (action) => { progress = lab.armJointLabReducer(progress, action); };
reduce({ type: 'predict-size', prediction: 'quarter' });
assert.equal(progress.sizePrediction, null, 'the spec comes first');
reduce({ type: 'predict-pose', prediction: 'up' });
reduce({ type: 'predict-pose', prediction: 'out' });
assert.equal(progress.posePrediction, 'out', 'prediction can be revised');
assert.equal(lab.specComplete(progress), true);
reduce({ type: 'solved', key: lab.MOTORS_KEY });
assert.deepEqual(progress.solved, [], 'the motors are solved after their prediction');
reduce({ type: 'predict-size', prediction: 'quarter' });
reduce({ type: 'solved', key: lab.MOTORS_KEY });
assert.equal(lab.sizeComplete(progress), true);
reduce({ type: 'choose-gear', stackMm: 10, ratio: 10, fits: true });
assert.equal(progress.stackMm, null, 'a design is chosen after the prediction');
reduce({ type: 'predict-feel', prediction: 'long' });
reduce({ type: 'choose-gear', stackMm: 15, ratio: 10, fits: true });
assert.equal(progress.stackMm, null, 'only the lengths on offer');
reduce({ type: 'choose-gear', stackMm: 10, ratio: 5, fits: false });
assert.equal(lab.gearComplete(progress), false, 'a design that fails the hand checks does not finish the step');
reduce({ type: 'predict-heat', prediction: 'same' });
assert.equal(progress.heatPrediction, null);
reduce({ type: 'choose-gear', stackMm: 10, ratio: 10, fits: true });
assert.equal(lab.gearComplete(progress), true);
reduce({ type: 'choose-turns', turns: 72, fits: true });
assert.equal(progress.turns, null, 'a winding is chosen after the prediction');
reduce({ type: 'predict-heat', prediction: 'same' });
reduce({ type: 'choose-turns', turns: 36, fits: false });
assert.equal(lab.windComplete(progress), false);
reduce({ type: 'solved', key: lab.solveKey(10, 36) });
assert.equal(lab.hasSolved(progress, lab.solveKey(10, 36)), false, 'a design is solved once it passes the hand checks');
reduce({ type: 'choose-turns', turns: 72, fits: true });
assert.equal(lab.windComplete(progress), true);
assert.equal(lab.currentSolveKey(progress), 'design:10:72');
reduce({ type: 'verified', stackMm: 10, turns: 72, ratio: 10 });
assert.equal(progress.verified, null, 'a design is verified after its solve');
reduce({ type: 'solved', key: lab.solveKey(20, 72) });
assert.equal(lab.hasSolved(progress, lab.solveKey(20, 72)), false, 'only the design in hand');
reduce({ type: 'solved', key: lab.solveKey(10, 72) });
reduce({ type: 'verified', stackMm: 10, turns: 72, ratio: 20 });
assert.equal(progress.verified, null, 'only the design in hand');
reduce({ type: 'verified', stackMm: 10, turns: 72, ratio: 10 });
assert.equal(progress.verified, '10:72:10');
assert.equal(lab.armJointLabComplete(progress), true);

// Changing the motor or gearbox asks for the winding again; the verified design stands.
reduce({ type: 'choose-gear', stackMm: 40, ratio: 5, fits: true });
assert.equal(progress.turns, null);
assert.equal(lab.windComplete(progress), false);
assert.equal(lab.armJointLabComplete(progress), true);
reduce({ type: 'choose-gear', stackMm: 40, ratio: 5, fits: true });
reduce({ type: 'choose-turns', turns: 36, fits: true });
reduce({ type: 'choose-gear', stackMm: 40, ratio: 5, fits: true });
assert.equal(progress.turns, 36, 'choosing the same motor and gearbox keeps the winding');

const finished = lab.completedArmJointLabProgress();
assert.equal(lab.windComplete(finished), true);
assert.equal(lab.armJointLabComplete(finished), true);
assert.equal(lab.hasSolved(finished, lab.currentSolveKey(finished)), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createArmJointLabProgress());

// Stored progress keeps only what the lab knows.
assert.equal(lab.readStoredArmJointProgress('x'), null);
assert.deepEqual(
  lab.readStoredArmJointProgress({
    posePrediction: 'out', sizePrediction: 'tenth', stackMm: 20, ratio: 10, gearFits: true, turns: 36, turnsFits: 'yes',
    solved: ['motors', 'design:20:36', 'design:99:1'], verified: '20:36:10',
  }),
  {
    ...lab.createArmJointLabProgress(), posePrediction: 'out', stackMm: 20, ratio: 10, gearFits: true, turns: 36,
    solved: ['motors', 'design:20:36'], verified: '20:36:10',
  },
);
assert.equal(lab.readStoredArmJointProgress({ stackMm: 20, turns: 36, verified: '20:36:7' }).turns, null);
assert.equal(lab.readStoredArmJointProgress({ verified: '20:36:7' }).verified, null);

console.log('lesson 22 arm joint: ok');
