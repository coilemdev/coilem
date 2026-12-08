/**
 * Exhaustive top-bar header placeholders and live-progress matching for every
 * public tutorial route.
 *
 * Kept free of component imports so `App.tsx` can render the exact lesson chip
 * and step list immediately while a lazy lesson chunk is loading, and never
 * falls back to the workspace header (`Example SPM 8p/12s` / Design-Solve-Results)
 * for any tutorial route (Chapter 0, Primer, or Lessons 1-21).
 */

import type { LearningLessonHeaderProgress } from '../../components/tutorials/lessonStage';
import type { PublicLessonId, PublicTutorialsView } from './lessonRoutes';

const LESSON_THREE_PLACEHOLDER: LearningLessonHeaderProgress = {
  lessonNumber: 3,
  lessonCount: 22,
  title: 'Current, Steel & Saturation',
  currentStepId: 'predict',
  steps: [
    { id: 'predict', label: '⊙ / ⊗', complete: false, available: true },
    { id: 'wire', label: 'Wire', complete: false, available: false },
    { id: 'ring', label: 'Steel Ring', complete: false, available: false },
    { id: 'tooth', label: 'Tooth', complete: false, available: false },
    { id: 'spm', label: 'SPM Pole', complete: false, available: false },
    { id: 'check', label: 'Check', complete: false, available: false },
  ],
};

export const LESSON_HEADER_PLACEHOLDERS: Record<PublicLessonId, LearningLessonHeaderProgress> = {
  gauss: {
    lessonId: 'gauss-law',
    eyebrow: 'Chapter 0 · 0.1',
    lessonNumber: 0,
    lessonCount: 22,
    title: "Gauss's Law",
    currentStepId: 'window',
    steps: [
      { id: 'window', label: 'Flux', complete: false, available: true },
      { id: 'closed', label: 'Closed surface', complete: false, available: false },
      { id: 'net', label: 'Net charge', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'magnetic-gauss': {
    lessonId: 'magnetic-gauss-law',
    eyebrow: 'Chapter 0 · 0.2',
    lessonNumber: 0,
    lessonCount: 22,
    title: 'No Magnetic Charge',
    currentStepId: 'loops',
    steps: [
      { id: 'loops', label: 'Loops', complete: false, available: true },
      { id: 'surface', label: 'Trap a pole', complete: false, available: false },
      { id: 'cut', label: 'Cut it', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  faraday: {
    lessonId: 'faraday-law',
    eyebrow: 'Chapter 0 · 0.3',
    lessonNumber: 0,
    lessonCount: 22,
    title: 'A Changing Field Makes Current',
    currentStepId: 'move',
    steps: [
      { id: 'move', label: 'Move it', complete: false, available: true },
      { id: 'speed', label: 'Faster', complete: false, available: false },
      { id: 'field', label: 'Still loop', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'ampere-maxwell': {
    lessonId: 'ampere-maxwell-law',
    eyebrow: 'Chapter 0 · 0.4',
    lessonNumber: 0,
    lessonCount: 22,
    title: "Current, and Maxwell's Addition",
    currentStepId: 'wire',
    steps: [
      { id: 'wire', label: 'Ampère', complete: false, available: true },
      { id: 'gap', label: 'Maxwell’s fix', complete: false, available: false },
      { id: 'light', label: 'Light', complete: false, available: false },
      { id: 'check', label: 'All 4 laws', complete: false, available: false },
    ],
  },
  'units-primer': {
    lessonId: 'field-units',
    eyebrow: 'Chapter 0 · 0.5',
    lessonNumber: 0,
    lessonCount: 22,
    title: 'What is a Tesla?',
    currentStepId: 'force',
    steps: [
      { id: 'force', label: 'Tesla', complete: false, available: true },
      { id: 'scale', label: 'Scale', complete: false, available: false },
      { id: 'mmf', label: 'Ampere-turns', complete: false, available: false },
      { id: 'drive', label: 'H and B', complete: false, available: false },
      { id: 'flux', label: 'Weber', complete: false, available: false },
      { id: 'volts', label: 'Volts', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-1': {
    lessonNumber: 1,
    lessonCount: 22,
    title: 'Follow the Flux',
    currentStepId: 'source',
    steps: [
      { id: 'source', label: 'Source', complete: false, available: true },
      { id: 'steel', label: 'Add steel', complete: false, available: false },
      { id: 'pair', label: 'Two magnets', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-2': {
    lessonNumber: 2,
    lessonCount: 22,
    title: 'Close the Loop: The Airgap Tax',
    currentStepId: 'predict',
    steps: [
      { id: 'predict', label: 'Predict', complete: false, available: true },
      { id: 'solve', label: 'Airgap Lab', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-3': LESSON_THREE_PLACEHOLDER,
  'lesson-4': LESSON_THREE_PLACEHOLDER,
  'lesson-5': {
    lessonNumber: 4,
    lessonCount: 22,
    title: 'Turn Field into Force',
    currentStepId: 'predict',
    steps: [
      { id: 'predict', label: 'I × B', complete: false, available: true },
      { id: 'force', label: 'Wire & BIL', complete: false, available: false },
      { id: 'angle', label: 'Angle θ', complete: false, available: false },
      { id: 'motor', label: 'Motor Loop', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-6': {
    lessonNumber: 5,
    lessonCount: 22,
    title: 'Give the Rotor Something to Chase',
    currentStepId: 'predict',
    steps: [
      { id: 'predict', label: 'Predict', complete: false, available: true },
      { id: 'release', label: 'Align', complete: false, available: false },
      { id: 'chase', label: 'New start', complete: false, available: false },
      { id: 'dc', label: 'Reverse DC', complete: false, available: false },
      { id: 'ac', label: 'One-phase AC', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-7': {
    lessonNumber: 6,
    lessonCount: 22,
    title: 'Make the Field Rotate',
    currentStepId: 'predict',
    steps: [
      { id: 'predict', label: 'Predict', complete: false, available: true },
      { id: 'field', label: 'Rotate B', complete: false, available: false },
      { id: 'motor', label: 'Play cycle', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-8': {
    lessonNumber: 7,
    lessonCount: 22,
    title: 'Three Wires, One Rotating Field',
    currentStepId: 'connect',
    steps: [
      { id: 'connect', label: 'Connect wye', complete: false, available: true },
      { id: 'spin', label: 'Spin field', complete: false, available: true },
      { id: 'stress', label: 'Stress drive', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-9': {
    lessonNumber: 8,
    lessonCount: 22,
    title: 'Build the 2p/6s Three-Phase Motor',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Design', complete: false, available: true },
      { id: 'solve', label: 'Solve', complete: false, available: true },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-10': {
    lessonNumber: 9,
    lessonCount: 22,
    title: 'Back-EMF and Voltage Headroom',
    currentStepId: 'predict',
    steps: [
      { id: 'predict', label: 'Predict', complete: false, available: true },
      { id: 'design', label: 'Origin & angle', complete: false, available: false },
      { id: 'mesh', label: 'Speed limit', complete: false, available: false },
      { id: 'solve', label: 'Recover', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-11': {
    eyebrow: 'Chapter 3 · Lesson 10',
    lessonNumber: 10,
    lessonCount: 22,
    title: 'What Kv Really Measures',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Spin', complete: false, available: true },
      { id: 'mesh', label: 'Load', complete: false, available: false },
      { id: 'solve', label: 'Compare', complete: false, available: false },
      { id: 'outrunner', label: 'Outrunner', complete: false, available: false },
      { id: 'job', label: 'The job', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-12': {
    eyebrow: 'Chapter 3 · Lesson 11',
    lessonNumber: 11,
    lessonCount: 22,
    title: 'Turns Trade Volts for Amps',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Rewind', complete: false, available: true },
      { id: 'mesh', label: 'Same amps', complete: false, available: false },
      { id: 'solve', label: 'Same heat', complete: false, available: false },
      { id: 'job', label: 'Pick turns', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-13': {
    eyebrow: 'Chapter 3 · Lesson 12',
    lessonNumber: 12,
    lessonCount: 22,
    title: 'Km: Torque for the Heat',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Hold', complete: false, available: true },
      { id: 'mesh', label: 'Winding', complete: false, available: false },
      { id: 'solve', label: 'Copper', complete: false, available: false },
      { id: 'job', label: 'Choose', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-14': {
    eyebrow: 'Chapter 4 · Lesson 13',
    lessonNumber: 13,
    lessonCount: 22,
    title: 'Magnets, Gap and Steel',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Loop', complete: false, available: true },
      { id: 'mesh', label: 'Gap', complete: false, available: false },
      { id: 'solve', label: 'Magnet', complete: false, available: false },
      { id: 'grade', label: 'Grade', complete: false, available: false },
      { id: 'balance', label: 'Balance', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-15': {
    eyebrow: 'Chapter 4 · Lesson 14',
    lessonNumber: 14,
    lessonCount: 22,
    title: 'Peak Torque: Where the Line Bends',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Push', complete: false, available: true },
      { id: 'mesh', label: 'Bend', complete: false, available: false },
      { id: 'solve', label: 'Heat', complete: false, available: false },
      { id: 'steel', label: 'Steel', complete: false, available: false },
      { id: 'job', label: 'Jump', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-16': {
    eyebrow: 'Chapter 4 · Lesson 15',
    lessonNumber: 15,
    lessonCount: 22,
    title: 'Continuous Torque: Where the Heat Goes',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Path', complete: false, available: true },
      { id: 'mesh', label: 'Limit', complete: false, available: false },
      { id: 'solve', label: 'Air', complete: false, available: false },
      { id: 'slot', label: 'Slot', complete: false, available: false },
      { id: 'rule', label: 'Rule', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-17': {
    eyebrow: 'Chapter 5 · Lesson 16',
    lessonNumber: 16,
    lessonCount: 22,
    title: 'Slots and Poles: Many Small Magnets',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Thin', complete: false, available: true },
      { id: 'mesh', label: 'Poles', complete: false, available: false },
      { id: 'solve', label: 'Iron', complete: false, available: false },
      { id: 'match', label: 'Match', complete: false, available: false },
      { id: 'limit', label: 'Limit', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-18': {
    eyebrow: 'Chapter 5 · Lesson 17',
    lessonNumber: 17,
    lessonCount: 22,
    title: 'Inrunner or Outrunner: Where the Gap Sits',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Lever', complete: false, available: true },
      { id: 'mesh', label: 'Copper', complete: false, available: false },
      { id: 'solve', label: 'Spin', complete: false, available: false },
      { id: 'heat', label: 'Heat', complete: false, available: false },
      { id: 'ring', label: 'Ring', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-19': {
    eyebrow: 'Chapter 5 · Lesson 18',
    lessonNumber: 18,
    lessonCount: 22,
    title: 'Cogging: Why Motors Feel Notchy',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Feel', complete: false, available: true },
      { id: 'mesh', label: 'Poles', complete: false, available: false },
      { id: 'solve', label: 'Width', complete: false, available: false },
      { id: 'skew', label: 'Skew', complete: false, available: false },
      { id: 'load', label: 'Load', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-20': {
    eyebrow: 'Chapter 6 · Lesson 19',
    lessonNumber: 19,
    lessonCount: 22,
    title: 'Torque–Speed & Power Envelope',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Speed', complete: false, available: true },
      { id: 'mesh', label: 'Power', complete: false, available: false },
      { id: 'solve', label: 'Peak', complete: false, available: false },
      { id: 'volts', label: 'Volts', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-21': {
    eyebrow: 'Chapter 6 · Lesson 20',
    lessonNumber: 20,
    lessonCount: 22,
    title: 'Losses & 2D Efficiency Map',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Hold', complete: false, available: true },
      { id: 'mesh', label: 'Load', complete: false, available: false },
      { id: 'solve', label: 'Iron', complete: false, available: false },
      { id: 'map', label: 'Map', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'gear-primer': {
    lessonId: 'gear-primer',
    eyebrow: 'Primer · Mechanics',
    lessonNumber: 0,
    lessonCount: 22,
    title: 'Gear Ratios & Transmissions',
    currentStepId: 'mesh',
    steps: [
      { id: 'mesh', label: 'Gear ratio', complete: false, available: true },
      { id: 'power', label: 'Power', complete: false, available: false },
      { id: 'planetary', label: 'Planetary', complete: false, available: false },
      { id: 'inertia', label: 'Inertia (N²)', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  actuator: {
    eyebrow: 'Chapter 7 · Lesson 21',
    lessonNumber: 21,
    lessonCount: 22,
    title: 'Actuators: Gearboxes, Inertia & Holding Heat',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Power', complete: false, available: true },
      { id: 'mesh', label: 'Ratios', complete: false, available: false },
      { id: 'solve', label: 'Feel', complete: false, available: false },
      { id: 'heat', label: 'Hold', complete: false, available: false },
      { id: 'efficiency', label: 'Moving η', complete: false, available: false },
      { id: 'choose', label: 'Choose', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
  'lesson-22': {
    eyebrow: 'Chapter 7 · Lesson 22',
    lessonNumber: 22,
    lessonCount: 22,
    title: 'Capstone: A Motor for a Robot Arm',
    currentStepId: 'design',
    steps: [
      { id: 'design', label: 'Spec', complete: false, available: true },
      { id: 'mesh', label: 'Size', complete: false, available: false },
      { id: 'solve', label: 'Gear', complete: false, available: false },
      { id: 'wind', label: 'Wind', complete: false, available: false },
      { id: 'verify', label: 'Solve', complete: false, available: false },
      { id: 'check', label: 'Check', complete: false, available: false },
    ],
  },
};

export function resolveTutorialHeaderProgress(
  view: PublicTutorialsView,
  live: LearningLessonHeaderProgress | null,
): LearningLessonHeaderProgress | null {
  if (view === 'catalog') return null;
  const placeholder = LESSON_HEADER_PLACEHOLDERS[view];
  if (placeholder.lessonId) {
    if (
      live
      && (live.lessonId === placeholder.lessonId
        || (live.eyebrow === placeholder.eyebrow && live.title === placeholder.title))
    ) {
      return live;
    }
    return placeholder;
  }
  return live?.lessonNumber === placeholder.lessonNumber ? live : placeholder;
}
