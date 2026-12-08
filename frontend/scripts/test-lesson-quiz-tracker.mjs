import assert from 'node:assert/strict';
import React from 'react';
import {
  extractNodeText,
  summarizeQuestionStats,
} from '../src/components/tutorials/lab/lessonQuizStats.ts';

// 1. extractNodeText handles strings, numbers, arrays, and nested JSX elements.
assert.equal(extractNodeText('Simple label'), 'Simple label');
assert.equal(extractNodeText(42), '42');
assert.equal(extractNodeText(null), '');
assert.equal(
  extractNodeText(
    React.createElement(
      React.Fragment,
      null,
      'Lines ',
      React.createElement('strong', null, 'push'),
      ' sideways; center goes quiet',
    ),
  ),
  'Lines push sideways; center goes quiet',
);

// 2. summarizeQuestionStats counts right/wrong/pending and sorts by stepNumber then order.
const summary = summarizeQuestionStats([
  {
    key: 'pair::acc::predict-repel',
    stepId: 'pair',
    stepNumber: 3,
    stepLabel: 'Two magnets',
    itemId: 'predict-repel',
    kind: 'accordion',
    label: 'Predict: N ↔ N (Repel)',
    selectedText: 'Lines still cross straight across, weaker',
    correctText: 'Lines push sideways; center goes quiet',
    outcome: 'wrong',
    order: 2,
  },
  {
    key: 'source::acc::predict',
    stepId: 'source',
    stepNumber: 1,
    stepLabel: 'Source',
    itemId: 'predict',
    kind: 'accordion',
    label: 'What creates a magnet’s field?',
    selectedText: 'Aligned atomic current loops',
    correctText: 'Aligned atomic current loops',
    outcome: 'correct',
    order: 0,
  },
  {
    key: 'pair::acc::predict-attract',
    stepId: 'pair',
    stepNumber: 3,
    stepLabel: 'Two magnets',
    itemId: 'predict-attract',
    kind: 'accordion',
    label: 'Predict: N → S (Attract)',
    selectedText: 'Separate loops',
    outcome: 'pending',
    order: 0,
  },
]);

assert.equal(summary.right, 1);
assert.equal(summary.wrong, 1);
assert.equal(summary.pending, 1);
assert.equal(summary.total, 3);
assert.deepEqual(
  summary.ordered.map((r) => `${r.stepNumber}:${r.itemId}`),
  ['1:predict', '3:predict-attract', '3:predict-repel'],
);

console.log('[lesson-quiz-tracker] text extraction, counts, and cross-step ordering passed');
