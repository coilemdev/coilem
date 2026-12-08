import assert from 'node:assert/strict';

import { importTypeScriptModule } from './import-typescript-module.mjs';

const { workflowStepsShift } = await importTypeScriptModule(new URL('../src/public/workflowStepsShift.ts', import.meta.url));

// A 1600 px window: the header column between the logo group and the status chip runs from
// 383 to 1466, the steps are 348 px wide, and the motor panel's centre is the page's, 800.
const wide = { columnLeft: 383, columnWidth: 1083, stepsWidth: 348, centre: 800 };
assert.equal(workflowStepsShift(wide), 800 - (383 + 1083 / 2));
assert.equal(383 + 1083 / 2 + workflowStepsShift(wide), 800);
// A panel to the right of the column's centre moves the steps right by the same rule.
assert.equal(workflowStepsShift({ ...wide, centre: 1000 }), 1000 - 924.5);
// Already centred: nothing moves.
assert.equal(workflowStepsShift({ ...wide, centre: 924.5 }), 0);

// A narrow window: the steps stop at the column's edge, beside the logo group, and never cover it.
const narrow = { columnLeft: 383, columnWidth: 583, stepsWidth: 324, centre: 536 };
assert.equal(workflowStepsShift(narrow), -(583 - 324) / 2);
assert.equal(383 + 583 / 2 + workflowStepsShift(narrow) - 324 / 2, 383);
assert.equal(workflowStepsShift({ ...narrow, centre: 2000 }), (583 - 324) / 2);
// No room at all, a hidden header column, or a measurement that failed: stay put.
assert.equal(workflowStepsShift({ ...narrow, stepsWidth: 600 }), 0);
assert.equal(workflowStepsShift({ ...narrow, columnWidth: 0 }), 0);
assert.equal(workflowStepsShift({ ...narrow, centre: Number.NaN }), 0);

console.log('workflow steps centre: ok');
