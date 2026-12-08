import assert from 'node:assert/strict';
import {
  LESSON_ID_BY_CATALOG_ID,
  pathForTutorialsView,
  tutorialsViewFromPathname,
} from '../src/public/tutorials/lessonRoutes.ts';
import {
  LESSON_HEADER_PLACEHOLDERS,
  resolveTutorialHeaderProgress,
} from '../src/public/tutorials/tutorialHeaderProgress.ts';

// Catalog view must return null so CoilEmTopBar renders the catalog chip instead of a lesson pill.
assert.equal(resolveTutorialHeaderProgress('catalog', null), null);

// Every catalog route must resolve to a non-null header with title, label, and steps even before the lazy lesson mounts.
const routeIds = new Set(Object.values(LESSON_ID_BY_CATALOG_ID));
for (const routeId of routeIds) {
  const resolved = resolveTutorialHeaderProgress(routeId, null);
  assert.ok(resolved, `missing header progress placeholder for ${routeId}`);
  assert.ok(resolved.title.trim().length > 0, `empty title for ${routeId}`);
  assert.ok(resolved.steps.length >= 2, `expected at least 2 steps for ${routeId}`);
  assert.ok(
    resolved.lessonNumber > 0 || (Boolean(resolved.eyebrow?.trim()) && Boolean(resolved.lessonId)),
    `unnumbered route ${routeId} must define both eyebrow and lessonId`,
  );
}

// Chapter 0 & Primer live updates match by lessonId (and never bleed across sibling unnumbered lessons).
const liveGauss = {
  lessonId: 'gauss-law',
  eyebrow: 'Chapter 0 · 0.1',
  lessonNumber: 0,
  lessonCount: 22,
  title: "Gauss's Law",
  currentStepId: 'closed',
  steps: [
    { id: 'window', label: 'Flux', complete: true, available: true },
    { id: 'closed', label: 'Closed surface', complete: false, available: true },
    { id: 'net', label: 'Net charge', complete: false, available: false },
    { id: 'check', label: 'Check', complete: false, available: false },
  ],
};
assert.equal(resolveTutorialHeaderProgress('gauss', liveGauss), liveGauss);
assert.equal(
  resolveTutorialHeaderProgress('magnetic-gauss', liveGauss),
  LESSON_HEADER_PLACEHOLDERS['magnetic-gauss'],
);
assert.equal(
  resolveTutorialHeaderProgress('units-primer', liveGauss),
  LESSON_HEADER_PLACEHOLDERS['units-primer'],
);

// Matching still works if a Chapter 0 / Primer eyebrow wording changes later, because lessonId is stable.
const livePrimer = {
  lessonId: 'field-units',
  eyebrow: 'Primer · Units',
  lessonNumber: 0,
  lessonCount: 22,
  title: 'What is a Tesla?',
  currentStepId: 'mmf',
  steps: LESSON_HEADER_PLACEHOLDERS['units-primer'].steps,
};
assert.equal(resolveTutorialHeaderProgress('units-primer', livePrimer), livePrimer);

// Numbered lessons match live progress by lessonNumber and fall back to their own placeholder on mismatch.
const liveLesson9 = {
  lessonNumber: 9,
  lessonCount: 22,
  title: 'BEMF & Voltage Headroom',
  currentStepId: 'solve',
  steps: LESSON_HEADER_PLACEHOLDERS['lesson-10'].steps,
};
assert.equal(resolveTutorialHeaderProgress('lesson-10', liveLesson9), liveLesson9);
assert.equal(
  resolveTutorialHeaderProgress('lesson-1', liveLesson9),
  LESSON_HEADER_PLACEHOLDERS['lesson-1'],
);

// Lesson 8 (route id 'lesson-9') must expose its Check step in the header placeholder.
assert.deepEqual(
  LESSON_HEADER_PLACEHOLDERS['lesson-9'].steps.map((s) => s.id),
  ['design', 'solve', 'check'],
);

// Canonical lesson routes must use semantic slugs (never off-by-one /lesson-N), while legacy /lesson-N aliases keep resolving.
for (const routeId of routeIds) {
  const canonical = pathForTutorialsView(routeId);
  assert.ok(!/^\/tutorials\/lesson-\d+$/.test(canonical), `expected semantic canonical URL for ${routeId}, got ${canonical}`);
  assert.equal(tutorialsViewFromPathname(canonical), routeId, `canonical path ${canonical} must resolve back to ${routeId}`);
  if (/^lesson-\d+$/.test(routeId)) {
    const legacy = `/tutorials/${routeId}`;
    assert.equal(tutorialsViewFromPathname(legacy), routeId, `legacy alias ${legacy} must remain backwards-compatible`);
  }
}

console.log(`[tutorial-header-progress] all ${routeIds.size} tutorial routes resolve consistent top-bar headers & semantic canonical URLs`);
