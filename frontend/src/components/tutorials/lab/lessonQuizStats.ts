export type LessonQuestionOutcome = 'correct' | 'wrong' | 'pending';

export interface LessonQuestionRecord {
  /** Stable key within the lesson: `${stepId}::acc::...` or `${stepId}::kc::${questionId}`. */
  key: string;
  stepId: string;
  stepNumber: number;
  stepLabel: string;
  itemId: string;
  kind: 'accordion' | 'check';
  label: string;
  selectedText: string;
  correctText?: string;
  outcome: LessonQuestionOutcome;
  order: number;
}

export interface LessonQuestionStatsSummary {
  right: number;
  wrong: number;
  pending: number;
  total: number;
  ordered: LessonQuestionRecord[];
}

export const QUIZ_STATS_STORAGE_PREFIX = 'coilem.learning.quizStats.v1.';

/** Extract clean, single-spaced plain text from any ReactNode (e.g. choice labels with JSX). */
export function extractNodeText(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) {
    return node.map(extractNodeText).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }
  if (typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: unknown } }).props;
    if (props && props.children !== undefined) {
      return extractNodeText(props.children);
    }
  }
  return '';
}

/** Deterministic summary + ordered list of tracked lesson questions. */
export function summarizeQuestionStats(
  records: ReadonlyArray<LessonQuestionRecord>,
): LessonQuestionStatsSummary {
  const ordered = [...records].sort((a, b) => (
    a.stepNumber !== b.stepNumber
      ? a.stepNumber - b.stepNumber
      : a.order - b.order
  ));
  let right = 0;
  let wrong = 0;
  let pending = 0;
  for (const record of ordered) {
    if (record.outcome === 'correct') right += 1;
    else if (record.outcome === 'wrong') wrong += 1;
    else pending += 1;
  }
  return {
    right,
    wrong,
    pending,
    total: ordered.length,
    ordered,
  };
}
