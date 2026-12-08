import React from 'react';
import type { LearningLessonHeaderProgress, LearningLessonProgressStep, LearningLessonStage } from '../lessonStage';
import { clearLessonSession } from '../lessonSession';
import { useLearningProgress } from '../useLearningProgress';
import {
  LessonAccordion, LessonGoal, LessonLab, LessonLabCanvas, LessonLabPanel, LessonLabStage, LessonLabViewport, LessonLink, LessonNextStep, LessonQuestion, LessonQuizContext,
} from './LessonLab';
import type { LessonAccordionItem, LessonTerm } from './LessonLab';

/**
 * Shared 3-panel shell for Chapter 0 (Maxwell's Equations) lessons.
 *
 * Left panel (`side="do"`): concise prompt, prediction choices (with 1-3 keys),
 *   compact experiment controls, and guided next-step footer.
 * Center panel: interactive 3D/2D/FEA stage + optional bottom `LessonDock`.
 * Right panel (`side="inspect"`, resizable & collapsible): clickable step
 *   roadmap, live per-step measurement readouts, motor-connection callout, and
 *   collapsed-by-default Reference & Terms drawer.
 */

export interface StepLessonProps {
  onBackToCatalog: () => void;
  onBackHome?: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

export interface LessonStep {
  id: string;
  label: string;
  /** Short 1-2 word label for the compact 4-column right-panel roadmap. */
  shortLabel?: string;
  title: string;
  detail: string;
  question: string;
  done: boolean;
  hint: { text: string; tone?: 'good' | 'bad' };
  /** Optional concise verdict badge displayed above controls after reveal. */
  verdict?: { title: string; detail: string; tone: 'good' | 'warn' };
  /** Controls on the left: prediction choices + unlocked interactive controls. */
  body?: React.ReactNode;
  /** Optional linear collapsible accordion replacing flat question + body. */
  accordion?: {
    recommendedId: string;
    items: readonly LessonAccordionItem[];
  };
  /** Live center canvas content. */
  stage: React.ReactNode;
  /** Optional stage top-left label override (defaults to `title`). */
  stageLabel?: React.ReactNode;
  /** Optional stage top-left hint text. */
  stageHint?: React.ReactNode;
  /** Set true when `stage` already renders its own LessonLabCanvas + LessonDock. */
  rawStage?: boolean;
  /** Optional bottom `LessonDock` pinned below the center viewport. */
  dock?: React.ReactNode;
  /** Center SVG/card content inside the viewport (no dock or full-bleed 3D). */
  centered?: boolean;
  /** Dynamic right-panel readout cards for this step. */
  inspect?: React.ReactNode;
  /** Optional right-panel heading override for this step. */
  inspectTitle?: string;
  inspectSummary?: string;
  /** Optional live equation / core idea callout in the right panel. */
  equation?: { label: string; formula: string; note: string };
  /** Optional keyboard 1-3 shortcut handler for the active choice group. */
  onQuickKey?: (index: number) => void;
}

interface StepLessonFrameProps {
  lessonId: string;
  eyebrow: string;
  title: string;
  steps: readonly LessonStep[];
  stepId: string;
  onStep: (id: string) => void;
  inspectTitle: string;
  inspectSummary: string;
  motorTakeaway?: string;
  terms: readonly LessonTerm[];
  next: { href: string; label: string };
  onBackToCatalog: () => void;
  onRestart: () => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

export function StepLessonFrame({
  lessonId, eyebrow, title, steps, stepId, onStep, inspectTitle, inspectSummary, motorTakeaway, terms, next, onBackToCatalog, onRestart, onHeaderProgressChange,
}: StepLessonFrameProps) {
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const quizCtx = React.useContext(LessonQuizContext);
  const lessonAlreadyComplete = isLessonComplete(lessonId);
  const index = Math.max(0, steps.findIndex((item) => item.id === stepId));
  const step = steps[index];
  const previous = index > 0 ? steps[index - 1] : null;
  const following = steps[index + 1];
  const complete = steps[steps.length - 1].done;
  const stepReady = step.done || lessonAlreadyComplete;

  React.useEffect(() => {
    if (complete) setLessonComplete(lessonId, true);
  }, [complete, lessonId, setLessonComplete]);

  // Keyboard 1 / 2 / 3 quick selection when focus is not inside an input/slider
  const quickKeyRef = React.useRef(step.onQuickKey);
  quickKeyRef.current = step.onQuickKey;
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (event.key === '1' || event.key === '2' || event.key === '3') {
        quickKeyRef.current?.(Number(event.key) - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const stepsKey = steps.map((item) => `${item.id}:${item.label}:${item.done ? '1' : '0'}`).join('|');
  const stepsRef = React.useRef(steps);
  stepsRef.current = steps;

  const progressSteps = React.useMemo<LearningLessonProgressStep[]>(() => {
    const current = stepsRef.current;
    return current.map((item, at) => ({
      id: item.id,
      label: item.label,
      complete: item.done || lessonAlreadyComplete,
      available: lessonAlreadyComplete || current.slice(0, at).every((earlier) => earlier.done),
    }));
  }, [lessonAlreadyComplete, stepsKey]);

  const onStepRef = React.useRef(onStep);
  onStepRef.current = onStep;
  const selectStep = React.useCallback((id: string) => {
    const target = progressSteps.find((item) => item.id === id);
    if (target?.available) onStepRef.current(id);
  }, [progressSteps]);

  const onHeaderProgressChangeRef = React.useRef(onHeaderProgressChange);
  onHeaderProgressChangeRef.current = onHeaderProgressChange;
  React.useEffect(() => {
    onHeaderProgressChangeRef.current?.({
      lessonId,
      eyebrow,
      lessonNumber: 0,
      lessonCount: 22,
      title,
      currentStepId: step.id,
      steps: progressSteps,
      onStepSelect: selectStep,
    });
  }, [lessonId, eyebrow, title, progressSteps, selectStep, step.id]);

  const goalCard = <LessonGoal step={index + 1} total={steps.length} title={step.title} detail={step.detail} />;

  return (
    <LessonLab className="units-primer-lab mx-lab">
      {/* LEFT PANEL: Guided prediction & controls */}
      <LessonLabPanel
        side="do"
        kicker={eyebrow}
        title={step.title}
        goal={goalCard}
        label="Experiment"
        scrollTopKey={step.id}
        footer={(
          <LessonNextStep
            restart={false}
            hint={step.accordion ? undefined : step.hint.text}
            tone={step.accordion ? undefined : step.hint.tone}
          >
            {!following && stepReady ? (
              <a className="learning-primary-button" href={next.href}>Next: {next.label} →</a>
            ) : (
              <button
                type="button"
                className="learning-primary-button"
                onClick={() => following && onStep(following.id)}
                disabled={!stepReady || !following}
              >
                {following
                  ? (stepReady ? `Next: ${following.label} →` : `Next: ${following.label}`)
                  : 'Complete check'}
              </button>
            )}
            <div className="lesson-lab-next-row">
              {previous ? (
                <LessonLink variant="back" onClick={() => onStep(previous.id)}>← {previous.label}</LessonLink>
              ) : null}
              <LessonLink onClick={onBackToCatalog}>{previous ? 'All lessons' : '← All lessons'}</LessonLink>
              {!lessonAlreadyComplete ? (
                <LessonLink onClick={() => { quizCtx?.resetStats(); onRestart(); }}>Restart</LessonLink>
              ) : null}
            </div>
          </LessonNextStep>
        )}
      >
        {step.accordion ? (
          <LessonAccordion
            label={`${step.label} steps`}
            resetKey={step.id}
            recommendedId={step.accordion.recommendedId}
            items={step.accordion.items}
          />
        ) : (
          <>
            <LessonQuestion kicker={following ? 'Predict' : 'Check'}>{step.question}</LessonQuestion>
            {step.verdict ? (
              <div className={`mx-verdict is-${step.verdict.tone}`} role="status">
                <strong>{step.verdict.title}</strong>
                <span>{step.verdict.detail}</span>
              </div>
            ) : null}
            {step.body}
          </>
        )}
      </LessonLabPanel>

      {/* CENTER PANEL: Live 3D / 2D / FEA Stage */}
      <LessonLabStage>
        {step.rawStage ? (
          step.stage
        ) : step.dock ? (
          <LessonLabCanvas>
            <LessonLabViewport
              label={step.stageLabel ?? step.title}
              hint={step.stageHint}
              className={step.centered ? 'is-centered' : ''}
            >
              {step.stage}
            </LessonLabViewport>
            {step.dock}
          </LessonLabCanvas>
        ) : (
          <LessonLabViewport
            label={step.stageLabel ?? step.title}
            hint={step.stageHint}
            className={step.centered ? 'is-centered' : ''}
          >
            {step.stage}
          </LessonLabViewport>
        )}
      </LessonLabStage>

      {/* RIGHT PANEL: Resizable Live Readout & Evidence Inspector */}
      <LessonLabPanel
        side="inspect"
        kicker="Readout"
        title={step.inspectTitle ?? inspectTitle}
        summary={step.inspectSummary ?? inspectSummary}
        label="Live measurements and reference"
        scrollTopKey={step.id}
      >
        {/* Live per-step measurements / visual comparison bars */}
        {step.inspect}

        {/* Core equation or law card */}
        {step.equation ? (
          <section className="mx-equation-card" aria-label={step.equation.label}>
            <span>{step.equation.label}</span>
            <code>{step.equation.formula}</code>
            <p>{step.equation.note}</p>
          </section>
        ) : null}

        {/* Concise motor-engineering takeaway */}
        {motorTakeaway ? (
          <section className="mx-takeaway-card">
            <span>Why motors care</span>
            <strong>{motorTakeaway}</strong>
          </section>
        ) : null}

        {/* Collapsed-by-default Reference & Terms drawer */}
        <details className="mx-reference">
          <summary>Reference · Terms ({terms.length})</summary>
          <dl className="mx-terms-list">
            {terms.map((item, i) => (
              <div key={i}>
                <dt>{item.term}</dt>
                <dd>{item.definition}</dd>
              </div>
            ))}
          </dl>
        </details>
      </LessonLabPanel>
    </LessonLab>
  );
}

/** Wraps a lesson so "Restart" forgets its answers and starts fresh. */
export function restartable(lessonId: string, Lab: React.FC<StepLessonProps & { onRestart: () => void }>): React.FC<StepLessonProps> {
  return function RestartableLesson(props) {
    const [run, setRun] = React.useState(0);
    const { setLessonComplete } = useLearningProgress();
    const restart = React.useCallback(() => {
      if (!window.confirm('Restart the lesson from the beginning? Your answers in it are cleared.')) return;
      clearLessonSession(lessonId);
      setLessonComplete(lessonId, false);
      setRun((value) => value + 1);
    }, [setLessonComplete]);
    return <Lab key={run} {...props} onRestart={restart} />;
  };
}

/** Concise hint under a prediction: what to do, then whether it held and why. */
export function predictionHint(
  prediction: string | null, correct: string, tried: boolean,
  text: { predict: string; tryIt: string; explain: string },
): { text: string; tone?: 'good' | 'bad' } {
  if (prediction === null) return { text: text.predict };
  if (!tried) return { text: text.tryIt };
  const right = prediction === correct;
  return { text: `${right ? 'Predicted ✓' : 'Surprise:'} ${text.explain}`, tone: right ? 'good' : 'bad' };
}
