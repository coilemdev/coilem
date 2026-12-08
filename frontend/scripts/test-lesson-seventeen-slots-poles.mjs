import assert from 'node:assert/strict';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const lab = await importTypeScriptModule(new URL('../src/components/tutorials/slotsPolesLab.ts', import.meta.url));
const near = (actual, expected, tolerance = 1e-9) => (
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
);

// A coil catches most of a magnet's flux when its tooth is about one magnet wide.
near(lab.magnetsPerTooth(lab.EIGHT_POLE), 2 / 3);
near(lab.coilCatch(lab.EIGHT_POLE), 0.866, 1e-3);
near(lab.coilCatch(lab.TEN_POLE), 0.966, 1e-3);
near(lab.coilCatch(lab.MANY_POLE), 0.966, 1e-3);
near(lab.coilCatch(lab.TWO_POLE), 0.5);
// As many magnets as teeth would catch it all, and could not turn: every tooth lines up at once.
near(lab.coilCatch({ slots: 12, poles: 12, iron: 4 }), 1);

// Frequency follows the pole count.
near(lab.electricalHz(2, 3000), 50);
near(lab.electricalHz(14, 3000), 350);
near(lab.electricalHz(28, 200), 46.67, 0.01);
near(lab.percentChange(0.425, 0.767), 80.5, 0.1);

assert.equal(new Set(lab.ALL_BUILDS.map(lab.buildKey)).size, 7);

// A reopened lesson solves only what the open panel reads, never all seven builds at once.
const panelKeys = (panel) => lab.PANEL_READINGS[panel].map(lab.buildKey);
assert.deepEqual(panelKeys('design'), ['6:2:12', '6:2:4']);
assert.deepEqual(panelKeys('check'), []);
for (const panel of ['design', 'mesh', 'solve', 'match', 'limit']) {
  assert.ok(panelKeys(panel).length < lab.ALL_BUILDS.length, `${panel} reads fewer than every build`);
}
// The Match text reads the 14-pole build for its back iron line: 1.83 T against 1.62 T.
assert.ok(panelKeys('match').includes('12:14:4'));
assert.ok(panelKeys('limit').includes('6:2:12') && panelKeys('limit').includes('24:28:3'));
// Catch alone leaves 8 poles about 10% behind 14; the solver has it 19% behind (2.72 against 3.344 N·m).
near(1 - lab.coilCatch(lab.EIGHT_POLE) / lab.coilCatch(lab.MANY_POLE), 0.104, 1e-3);
near(lab.percentChange(3.344, 2.72), -18.7, 0.1);
assert.equal(lab.buildName(lab.MANY_POLE), '12 slots · 14 poles · 4 mm');

// Checkpoints cannot be earned out of order; a first prediction stands.
let progress = lab.createSlotsPolesLabProgress();
const reduce = (action) => { progress = lab.slotsPolesLabReducer(progress, action); };
for (const action of [
  { type: 'predict-thin', prediction: 'half' }, { type: 'solved', build: lab.TWO_POLE_THIN },
  { type: 'predict-poles', prediction: 'higher' }, { type: 'solved', build: lab.MANY_POLE },
  { type: 'predict-iron', prediction: 'rise' }, { type: 'predict-match', prediction: 'fourteen' },
  { type: 'solved', build: lab.MOST_POLE }, { type: 'predict-limit', prediction: 'little' },
]) reduce(action);
assert.deepEqual(progress, lab.createSlotsPolesLabProgress());

reduce({ type: 'solved', build: lab.TWO_POLE });
reduce({ type: 'predict-thin', prediction: 'nonsense' });
reduce({ type: 'predict-thin', prediction: 'fall' });
assert.equal(progress.thinPrediction, null, 'the old rise-or-fall ids are gone');
reduce({ type: 'predict-thin', prediction: 'quarter' });
reduce({ type: 'predict-thin', prediction: 'half' });
assert.equal(progress.thinPrediction, 'half');
// The solver's two-pole torque falls 1.345 -> 0.757 N·m: close to half, the right answer.
assert.equal(lab.CORRECT_THIN_PREDICTION, 'half');
near(lab.percentChange(1.345, 0.757), -43.7, 0.1);
reduce({ type: 'solved', build: lab.TWO_POLE_THIN });
assert.equal(lab.thinComplete(progress), true);

reduce({ type: 'solved', build: lab.MANY_POLE_THICK });
assert.equal(lab.hasSolved(progress, lab.MANY_POLE_THICK), false, 'no solve before its prediction');
reduce({ type: 'predict-poles', prediction: 'higher' });
reduce({ type: 'solved', build: lab.MANY_POLE_THICK });
assert.equal(lab.polesComplete(progress), true);

reduce({ type: 'predict-iron', prediction: 'fall' });
reduce({ type: 'solved', build: lab.MANY_POLE });
assert.equal(lab.ironComplete(progress), true);

reduce({ type: 'predict-match', prediction: 'fourteen' });
reduce({ type: 'solved', build: lab.EIGHT_POLE });
assert.equal(lab.matchComplete(progress), false, 'ten poles must be solved too');
reduce({ type: 'solved', build: lab.TEN_POLE });
assert.equal(lab.matchComplete(progress), true);

reduce({ type: 'predict-limit', prediction: 'double' });
reduce({ type: 'solved', build: lab.MOST_POLE });
assert.equal(lab.slotsPolesLabComplete(progress), true);

assert.deepEqual(lab.readStoredSlotsPolesProgress(JSON.parse(JSON.stringify(progress))), progress);
assert.equal(lab.readStoredSlotsPolesProgress(undefined), null);
assert.deepEqual(
  lab.readStoredSlotsPolesProgress({ thinPrediction: 'x', solved: ['6:2:12', 'made-up'] }),
  { ...lab.createSlotsPolesLabProgress(), solved: ['6:2:12'] },
);
assert.equal(lab.slotsPolesLabComplete(lab.completedSlotsPolesLabProgress()), true);
reduce({ type: 'reset' });
assert.deepEqual(progress, lab.createSlotsPolesLabProgress());
console.log('lesson 17 slots and poles: ok');
