import React from 'react';
import type { LearningLessonHeaderProgress } from '../lessonStage';
import {
  QUIZ_STATS_STORAGE_PREFIX,
  extractNodeText,
  summarizeQuestionStats,
  type LessonQuestionOutcome,
  type LessonQuestionRecord,
  type LessonQuestionStatsSummary,
} from './lessonQuizStats';

export {
  QUIZ_STATS_STORAGE_PREFIX,
  extractNodeText,
  summarizeQuestionStats,
  type LessonQuestionOutcome,
  type LessonQuestionRecord,
  type LessonQuestionStatsSummary,
};

export interface PendingQuestionJump {
  stepId: string;
  itemId: string;
  kind: 'accordion' | 'check';
  nonce: number;
}

export interface LessonQuizLastChange {
  key: string;
  outcome: LessonQuestionOutcome;
  label: string;
  nonce: number;
}

export interface LessonQuizContextValue {
  lessonId: string;
  /** True once headerProgress has populated real step ids & navigation. */
  ready: boolean;
  currentStepId: string;
  currentStepNumber: number;
  currentStepLabel: string;
  records: readonly LessonQuestionRecord[];
  stats: LessonQuestionStatsSummary;
  lastChange: LessonQuizLastChange | null;
  pendingJump: PendingQuestionJump | null;
  syncStepRecords: (
    prefix: string,
    items: ReadonlyArray<Omit<LessonQuestionRecord, 'order'>>,
  ) => void;
  jumpToQuestion: (record: LessonQuestionRecord) => void;
  canJumpToStep: (stepId: string) => boolean;
  clearPendingJump: (nonce: number) => void;
  resetStats: () => void;
}

function readStoredRecords(lessonId: string): Record<string, LessonQuestionRecord> {
  if (!lessonId || typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(QUIZ_STATS_STORAGE_PREFIX + lessonId);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, LessonQuestionRecord> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        (k.startsWith('acc::') || k.startsWith('kc::'))
        && v && typeof v === 'object' && 'key' in v && 'outcome' in v
        && (v as LessonQuestionRecord).stepId !== 'current'
      ) {
        out[k] = v as LessonQuestionRecord;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeStoredRecords(lessonId: string, records: Record<string, LessonQuestionRecord>): void {
  if (!lessonId || typeof window === 'undefined') return;
  try {
    const key = QUIZ_STATS_STORAGE_PREFIX + lessonId;
    if (Object.keys(records).length === 0) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(records));
  } catch {
    // Ignore storage errors (private mode / sandboxed iframe).
  }
}

export function clearStoredQuizStats(lessonId: string): void {
  if (!lessonId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(QUIZ_STATS_STORAGE_PREFIX + lessonId);
  } catch {
    // Ignore storage errors.
  }
}

export const LessonQuizContext = React.createContext<LessonQuizContextValue | null>(null);

export function LessonQuizProvider({
  lessonId,
  restartToken = 0,
  headerProgress = null,
  children,
}: {
  lessonId: string;
  restartToken?: number;
  headerProgress?: LearningLessonHeaderProgress | null;
  children: React.ReactNode;
}) {
  const [recordMap, setRecordMap] = React.useState<Record<string, LessonQuestionRecord>>(() => (
    readStoredRecords(lessonId)
  ));
  const [pendingJump, setPendingJump] = React.useState<PendingQuestionJump | null>(null);
  const [lastChange, setLastChange] = React.useState<LessonQuizLastChange | null>(null);

  const prevLessonRef = React.useRef(lessonId);
  const prevRestartRef = React.useRef(restartToken);
  React.useEffect(() => {
    const restarted = prevRestartRef.current !== restartToken;
    const changedLesson = prevLessonRef.current !== lessonId;
    if (!restarted && !changedLesson) return;
    prevLessonRef.current = lessonId;
    prevRestartRef.current = restartToken;
    if (restarted) {
      clearStoredQuizStats(lessonId);
      setRecordMap({});
    } else {
      setRecordMap(readStoredRecords(lessonId));
    }
    setPendingJump(null);
    setLastChange(null);
  }, [lessonId, restartToken]);

  const headerRef = React.useRef(headerProgress);
  headerRef.current = headerProgress;

  const stepInfo = React.useMemo(() => {
    if (!headerProgress) {
      return { id: 'current', number: 1, label: 'Current step' };
    }
    const idx = headerProgress.steps.findIndex((s) => s.id === headerProgress.currentStepId);
    const step = idx >= 0 ? headerProgress.steps[idx] : undefined;
    return {
      id: headerProgress.currentStepId || step?.id || 'current',
      number: idx >= 0 ? idx + 1 : 1,
      label: step?.label || 'Current step',
    };
  }, [headerProgress]);

  const syncStepRecords = React.useCallback((
    prefix: string,
    items: ReadonlyArray<Omit<LessonQuestionRecord, 'order'>>,
  ) => {
    setRecordMap((prev) => {
      let changed = false;
      let latestTransition: LessonQuizLastChange | null = null;
      const next: Record<string, LessonQuestionRecord> = {};
      const nextKeys = new Set(items.map((item) => item.key));

      for (const [k, v] of Object.entries(prev)) {
        if (k.startsWith(prefix) && !nextKeys.has(k)) {
          changed = true;
          continue;
        }
        next[k] = v;
      }

      items.forEach((item, index) => {
        const existing = prev[item.key];
        const candidate: LessonQuestionRecord = { ...item, order: index };
        const same = existing
          && existing.outcome === candidate.outcome
          && existing.selectedText === candidate.selectedText
          && existing.correctText === candidate.correctText
          && existing.label === candidate.label
          && existing.stepId === candidate.stepId
          && existing.stepNumber === candidate.stepNumber
          && existing.stepLabel === candidate.stepLabel
          && existing.order === candidate.order;
        if (!same) {
          changed = true;
          if (
            (candidate.outcome === 'correct' || candidate.outcome === 'wrong')
            && (!existing || existing.outcome !== candidate.outcome || existing.selectedText !== candidate.selectedText)
          ) {
            latestTransition = {
              key: candidate.key,
              outcome: candidate.outcome,
              label: candidate.label,
              nonce: Date.now() + index,
            };
          }
        }
        next[item.key] = candidate;
      });

      if (!changed) return prev;
      writeStoredRecords(lessonId, next);
      if (latestTransition) setLastChange(latestTransition);
      return next;
    });
  }, [lessonId]);

  const resetStats = React.useCallback(() => {
    clearStoredQuizStats(lessonId);
    setRecordMap({});
    setPendingJump(null);
    setLastChange(null);
  }, [lessonId]);

  const canJumpToStep = React.useCallback((stepId: string) => {
    const header = headerRef.current;
    if (!header || stepId === header.currentStepId) return true;
    const target = header.steps.find((s) => s.id === stepId);
    return Boolean(target?.available);
  }, []);

  const jumpToQuestion = React.useCallback((record: LessonQuestionRecord) => {
    const header = headerRef.current;
    const nonce = Date.now();
    setPendingJump({
      stepId: record.stepId,
      itemId: record.itemId,
      kind: record.kind,
      nonce,
    });
    if (header && record.stepId !== header.currentStepId) {
      const target = header.steps.find((s) => s.id === record.stepId);
      if (target?.available) {
        header.onStepSelect?.(record.stepId);
      }
    }
  }, []);

  const clearPendingJump = React.useCallback((nonce: number) => {
    setPendingJump((prev) => (prev && prev.nonce === nonce ? null : prev));
  }, []);

  const stats = React.useMemo(
    () => summarizeQuestionStats(Object.values(recordMap)),
    [recordMap],
  );

  const ready = Boolean(headerProgress && headerProgress.steps.length > 0);
  const value = React.useMemo<LessonQuizContextValue>(() => ({
    lessonId,
    ready,
    currentStepId: stepInfo.id,
    currentStepNumber: stepInfo.number,
    currentStepLabel: stepInfo.label,
    records: stats.ordered,
    stats,
    lastChange,
    pendingJump,
    syncStepRecords,
    jumpToQuestion,
    canJumpToStep,
    clearPendingJump,
    resetStats,
  }), [
    lessonId,
    ready,
    stepInfo.id,
    stepInfo.number,
    stepInfo.label,
    stats,
    lastChange,
    pendingJump,
    syncStepRecords,
    jumpToQuestion,
    canJumpToStep,
    clearPendingJump,
    resetStats,
  ]);

  return (
    <LessonQuizContext.Provider value={value}>
      {children}
    </LessonQuizContext.Provider>
  );
}

/**
 * Compact stats bar + floating Review drawer pinned at the foot of the left
 * Experiment panel. Appears once at least one graded question is answered in
 * the lesson, and lets the learner jump directly back to any answered/missed
 * question section (including across earlier lesson steps).
 */
export function LessonQuizStatsBar() {
  const ctx = React.useContext(LessonQuizContext);
  const [open, setOpen] = React.useState(false);
  const [filter, setFilter] = React.useState<'all' | 'wrong'>('all');
  const [flashTone, setFlashTone] = React.useState<'correct' | 'wrong' | null>(null);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);

  const lastNonce = ctx?.lastChange?.nonce ?? null;
  const lastOutcome = ctx?.lastChange?.outcome ?? null;

  React.useEffect(() => {
    if (!lastNonce || (lastOutcome !== 'correct' && lastOutcome !== 'wrong')) return;
    setFlashTone(lastOutcome);
    const timer = window.setTimeout(() => setFlashTone(null), 1600);
    return () => window.clearTimeout(timer);
  }, [lastNonce, lastOutcome]);

  // Close drawer when switching to a lesson with 0 records or clicking outside / pressing Escape.
  const total = ctx?.stats.total ?? 0;
  React.useEffect(() => {
    if (total === 0) setOpen(false);
  }, [total]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  if (!ctx || ctx.stats.total === 0) return null;

  const { right, wrong, pending, ordered } = ctx.stats;
  const effectiveFilter = filter === 'wrong' && wrong > 0 ? 'wrong' : 'all';
  const visibleRecords = effectiveFilter === 'wrong'
    ? ordered.filter((r) => r.outcome === 'wrong')
    : ordered;

  return (
    <div ref={wrapRef} className="lesson-quiz-bar-wrap">
      {open ? (
        <section
          className="lesson-quiz-review-drawer"
          aria-label="Review answered questions"
        >
          <div className="lesson-quiz-review-head">
            <div>
              <strong>Question review</strong>
              <span>{right} right · {wrong} missed{pending > 0 ? ` · ${pending} pending` : ''}</span>
            </div>
            <button
              type="button"
              className="lesson-quiz-review-close"
              onClick={() => setOpen(false)}
              aria-label="Close question review"
            >
              ×
            </button>
          </div>
          {wrong > 0 && (right + pending > 0) ? (
            <div className="lesson-quiz-review-filters" role="group" aria-label="Filter reviewed questions">
              <button
                type="button"
                className={effectiveFilter === 'all' ? 'is-active' : ''}
                onClick={() => setFilter('all')}
              >
                All ({ordered.length})
              </button>
              <button
                type="button"
                className={effectiveFilter === 'wrong' ? 'is-active' : ''}
                onClick={() => setFilter('wrong')}
              >
                Missed ({wrong})
              </button>
            </div>
          ) : null}
          <ul className="lesson-quiz-review-list">
            {visibleRecords.map((record) => {
              const reachable = ctx.canJumpToStep(record.stepId);
              const isHere = record.stepId === ctx.currentStepId;
              const glyph = record.outcome === 'correct' ? '✓' : record.outcome === 'wrong' ? '✕' : '?';
              return (
                <li key={record.key}>
                  <button
                    type="button"
                    className={`lesson-quiz-review-item is-${record.outcome}`}
                    disabled={!reachable}
                    onClick={() => {
                      ctx.jumpToQuestion(record);
                      setOpen(false);
                    }}
                  >
                    <span className={`lesson-quiz-review-glyph is-${record.outcome}`} aria-hidden="true">
                      {glyph}
                    </span>
                    <span className="lesson-quiz-review-copy">
                      <span className="lesson-quiz-review-meta">
                        <span>Step {record.stepNumber}{record.stepLabel ? ` · ${record.stepLabel}` : ''}</span>
                        <em className="lesson-quiz-review-go">{isHere ? 'Open →' : 'Go →'}</em>
                      </span>
                      <strong>{record.label}</strong>
                      {record.outcome === 'wrong' ? (
                        <small className="is-wrong-detail">
                          <span>You: {record.selectedText}</span>
                          {record.correctText ? (
                            <span className="is-answer-line">Right: {record.correctText}</span>
                          ) : null}
                        </small>
                      ) : record.outcome === 'correct' ? (
                        <small className="is-right-detail">{record.selectedText}</small>
                      ) : (
                        <small className="is-pending-detail">Picked: {record.selectedText} · Run step to check</small>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div
        className={`lesson-quiz-bar${flashTone ? ` is-flash-${flashTone}` : ''}`}
        aria-live="polite"
      >
        <div className="lesson-quiz-counts" aria-label={`Question score: ${right} right, ${wrong} missed${pending > 0 ? `, ${pending} pending` : ''}`}>
          <span className={`lesson-quiz-pill is-right${right > 0 ? ' is-nonzero' : ''}`} title={`${right} right`}>
            <span aria-hidden="true">✓</span> {right} right
          </span>
          <span className={`lesson-quiz-pill is-wrong${wrong > 0 ? ' is-nonzero' : ''}`} title={`${wrong} missed`}>
            <span aria-hidden="true">✕</span> {wrong} missed
          </span>
          {pending > 0 ? (
            <span className="lesson-quiz-pill is-pending" title={`${pending} prediction awaiting check`}>
              <span aria-hidden="true">•</span> {pending}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className={`lesson-quiz-review-btn${open ? ' is-open' : ''}${wrong > 0 ? ' has-missed' : ''}`}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? 'Close ▾' : 'Review ▴'}
        </button>
      </div>
    </div>
  );
}
