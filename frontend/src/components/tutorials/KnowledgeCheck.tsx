import React from 'react';
import type { KnowledgeCheckQuestion } from './magneticCircuit';
import { LessonCompletedContext, LessonQuizContext } from './lab/LessonLab';

interface KnowledgeCheckProps {
  questions: KnowledgeCheckQuestion[];
  onPassedChange?: (passed: boolean) => void;
  /** Prefills the correct answers when revisiting an already-completed lesson. */
  initialPassed?: boolean;
}

interface ShuffledQuestion {
  question: KnowledgeCheckQuestion;
  /** Maps displayed option slot -> original index in question.options */
  order: number[];
}

function shuffleIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, idx) => idx);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildShuffledQuestions(questions: KnowledgeCheckQuestion[]): ShuffledQuestion[] {
  const result = questions.map((question) => ({
    question,
    order: shuffleIndices(question.options.length),
  }));
  // Guarantee multi-question quizzes never accidentally place every correct answer in the exact same slot (e.g. all A, all B, or all C)
  if (result.length >= 2) {
    const correctSlots = result.map((item) => item.order.indexOf(item.question.correctIndex));
    if (new Set(correctSlots).size === 1) {
      const candidates = result.filter((item) => item.order.length >= 2);
      if (candidates.length > 0) {
        const target = candidates[Math.floor(Math.random() * candidates.length)];
        const currentSlot = target.order.indexOf(target.question.correctIndex);
        const otherSlots = target.order
          .map((_, idx) => idx)
          .filter((idx) => idx !== currentSlot);
        const swapWith = otherSlots[Math.floor(Math.random() * otherSlots.length)];
        [target.order[currentSlot], target.order[swapWith]] = [target.order[swapWith], target.order[currentSlot]];
      }
    }
  }
  return result;
}

export const KnowledgeCheck: React.FC<KnowledgeCheckProps> = ({ questions, onPassedChange, initialPassed }) => {
  const completedFromContext = React.useContext(LessonCompletedContext);
  const quizCtx = React.useContext(LessonQuizContext);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const [focusQuestionId, setFocusQuestionId] = React.useState<string | null>(null);
  const prefill = initialPassed ?? completedFromContext;
  const questionKey = questions.map((q) => q.id).join('|');
  const prevKeyRef = React.useRef(questionKey);
  const [orderMap, setOrderMap] = React.useState<Record<string, number[]>>(() => (
    Object.fromEntries(buildShuffledQuestions(questions).map((item) => [item.question.id, item.order]))
  ));
  const [answers, setAnswers] = React.useState<Record<string, number>>(() => (
    prefill ? Object.fromEntries(questions.map((q) => [q.id, q.correctIndex])) : {}
  ));

  React.useEffect(() => {
    if (prevKeyRef.current === questionKey) return;
    prevKeyRef.current = questionKey;
    setOrderMap(
      Object.fromEntries(buildShuffledQuestions(questions).map((item) => [item.question.id, item.order])),
    );
    setAnswers(prefill ? Object.fromEntries(questions.map((q) => [q.id, q.correctIndex])) : {});
  }, [prefill, questionKey, questions]);

  const passed = questions.length > 0
    && questions.every((question) => answers[question.id] === question.correctIndex);

  React.useEffect(() => {
    onPassedChange?.(passed);
  }, [passed, onPassedChange]);

  const quizReady = quizCtx?.ready ?? false;
  const stepId = quizCtx?.currentStepId ?? 'check';
  const stepNumber = quizCtx?.currentStepNumber ?? 1;
  const stepLabel = quizCtx?.currentStepLabel || 'Check';
  const syncPrefix = 'kc::';
  const syncPayload = questions
    .filter((question) => answers[question.id] !== undefined)
    .map((question, idx) => {
      const selected = answers[question.id];
      const correct = selected === question.correctIndex;
      return {
        key: `${syncPrefix}${question.id}`,
        stepId,
        stepNumber,
        stepLabel,
        itemId: question.id,
        kind: 'check' as const,
        label: `Q${idx + 1}: ${question.prompt}`,
        selectedText: question.options[selected] ?? '',
        correctText: correct ? (question.options[question.correctIndex] ?? '') : undefined,
        outcome: (correct ? 'correct' : 'wrong') as 'correct' | 'wrong',
      };
    });
  const syncSignature = JSON.stringify(syncPayload);
  const syncPayloadRef = React.useRef(syncPayload);
  syncPayloadRef.current = syncPayload;
  const syncStepRecords = quizCtx?.syncStepRecords;
  React.useEffect(() => {
    if (!syncStepRecords || !quizReady) return;
    syncStepRecords(syncPrefix, syncPayloadRef.current);
  }, [syncStepRecords, quizReady, syncPrefix, syncSignature]);

  const pendingJump = quizCtx?.pendingJump ?? null;
  const clearPendingJump = quizCtx?.clearPendingJump;
  React.useEffect(() => {
    if (!pendingJump || pendingJump.kind !== 'check') return;
    if (pendingJump.stepId !== stepId) return;
    if (!questions.some((q) => q.id === pendingJump.itemId)) return;
    setFocusQuestionId(pendingJump.itemId);
    clearPendingJump?.(pendingJump.nonce);
    const raf = window.requestAnimationFrame(() => {
      const el = rootRef.current?.querySelector(`[data-kc-question="${CSS.escape(pendingJump.itemId)}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    const timer = window.setTimeout(
      () => setFocusQuestionId((prev) => (prev === pendingJump.itemId ? null : prev)),
      1600,
    );
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [pendingJump, stepId, questions, clearPendingJump]);

  return (
    <div ref={rootRef} className="tutorial-knowledge-check" aria-label="Knowledge check">
      {questions.map((question, questionIndex) => {
        const selected = answers[question.id];
        const answered = selected !== undefined;
        const correct = answered && selected === question.correctIndex;
        const order = orderMap[question.id] ?? question.options.map((_, idx) => idx);
        return (
          <fieldset
            key={question.id}
            data-kc-question={question.id}
            className={`tutorial-knowledge-question${focusQuestionId === question.id ? ' is-review-focus' : ''}`}
          >
            <legend>
              <span className="tutorial-knowledge-number">{questionIndex + 1}</span>
              {question.prompt}
            </legend>
            <div className="tutorial-knowledge-options" role="group">
              {order.map((originalIndex) => {
                const option = question.options[originalIndex];
                if (option === undefined) return null;
                const isSelected = selected === originalIndex;
                const stateClass = isSelected
                  ? (originalIndex === question.correctIndex ? ' is-correct' : ' is-wrong')
                  : '';
                return (
                  <button
                    key={option}
                    type="button"
                    className={`tutorial-knowledge-option${stateClass}`}
                    aria-pressed={isSelected}
                    onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: originalIndex }))}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
            {answered ? (
              <p className={`tutorial-knowledge-feedback${correct ? ' is-correct' : ' is-wrong'}`}>
                {correct ? question.explanation : 'Not quite. Try another answer.'}
              </p>
            ) : null}
          </fieldset>
        );
      })}
      <p className={`tutorial-knowledge-result${passed ? ' is-passed' : ''}`}>
        {passed ? 'Knowledge check passed ✓' : `Answer all ${questions.length} to pass the check.`}
      </p>
    </div>
  );
};
