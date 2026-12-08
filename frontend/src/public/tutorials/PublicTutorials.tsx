import { Suspense, lazy, useCallback, useState } from 'react';
import {
  LessonCompletedContext,
  LessonOpenWorkspaceContext,
  LessonQuizProvider,
  LessonRestartContext,
} from '../../components/tutorials/lab/LessonLab';
import type { MotorConfig } from '../model';
import { LessonSolveClientContext } from '../../components/tutorials/lessonSolveClient';
import { LearningCatalog } from '../../components/tutorials/LessonCatalog';
import type { LearningLessonId } from '../../components/tutorials/LessonCatalog';
import type {
  LearningLessonHeaderProgress,
  LearningLessonStage,
} from '../../components/tutorials/lessonStage';
import { useLearningProgress } from '../../components/tutorials/useLearningProgress';
import { clearLessonSession } from '../../components/tutorials/lessonSession';
import { connectPublicLearningProgress } from './publicLearningProgress';
import { publicLessonSolveClient } from './publicLessonSolveClient';
import {
  LESSON_ID_BY_CATALOG_ID,
  type PublicLessonId,
  type PublicTutorialsView,
} from './lessonRoutes';

// Lesson progress is also kept by the local app, so it survives a new port or browser.
connectPublicLearningProgress();

/**
 * The public tutorials area: the shared catalog plus the shared lessons.
 *
 * Every lesson is behind its own React.lazy boundary. Measured, an eager barrel
 * import costs the landing page +548 KB raw / +125 KB gzip; ten lazy boundaries
 * cost +5 KB raw / +1.6 KB gzip. Never turn one of these into a static import,
 * and never import components/tutorials/index.ts here — that barrel pulls all
 * ten in at once and silently undoes the split.
 */

const LESSON_COMPONENTS: Record<
  PublicLessonId,
  React.LazyExoticComponent<React.ComponentType<LessonProps>>
> = {
  'lesson-1': lazy(() =>
    import('../../components/tutorials/LearningLessonOneFollowFlux').then((m) => ({
      default: m.LearningLessonOneFollowFlux as React.ComponentType<LessonProps>,
    }))),
  gauss: lazy(() =>
    import('../../components/tutorials/LessonGaussElectric').then((m) => ({
      default: m.LearningLessonGaussElectric as React.ComponentType<LessonProps>,
    }))),
  'magnetic-gauss': lazy(() =>
    import('../../components/tutorials/LessonGaussMagnetic').then((m) => ({
      default: m.LearningLessonGaussMagnetic as React.ComponentType<LessonProps>,
    }))),
  faraday: lazy(() =>
    import('../../components/tutorials/LessonFaraday').then((m) => ({
      default: m.LearningLessonFaraday as React.ComponentType<LessonProps>,
    }))),
  'ampere-maxwell': lazy(() =>
    import('../../components/tutorials/LessonAmpereMaxwell').then((m) => ({
      default: m.LearningLessonAmpereMaxwell as React.ComponentType<LessonProps>,
    }))),
  'units-primer': lazy(() =>
    import('../../components/tutorials/LessonUnitsPrimer').then((m) => ({
      default: m.LearningLessonUnitsPrimer as React.ComponentType<LessonProps>,
    }))),
  'lesson-2': lazy(() =>
    import('../../components/tutorials/LessonTwoAirgapTax').then((m) => ({
      default: m.LearningLessonTwoAirgapTax as React.ComponentType<LessonProps>,
    }))),
  'lesson-3': lazy(() =>
    import('../../components/tutorials/LessonThreeCurrentField').then((m) => ({
      default: m.LearningLessonThreeCurrentField as React.ComponentType<LessonProps>,
    }))),
  'lesson-4': lazy(() =>
    import('../../components/tutorials/LessonThreeCurrentField').then((m) => ({
      default: ((props: LessonProps) => (
        <m.LearningLessonThreeCurrentField {...props} initialStep="ring" />
      )) as React.ComponentType<LessonProps>,
    }))),
  'lesson-5': lazy(() =>
    import('../../components/tutorials/LessonFiveFieldForce').then((m) => ({
      default: m.LearningLessonFiveFieldForce as React.ComponentType<LessonProps>,
    }))),
  'lesson-6': lazy(() =>
    import('../../components/tutorials/LessonSixRotorChase').then((m) => ({
      default: m.LearningLessonSixRotorChase as React.ComponentType<LessonProps>,
    }))),
  'lesson-7': lazy(() =>
    import('../../components/tutorials/LessonSevenRotatingField').then((m) => ({
      default: m.LearningLessonSevenRotatingField as React.ComponentType<LessonProps>,
    }))),
  'lesson-8': lazy(() =>
    import('../../components/tutorials/LessonEightThreePhaseMotor').then((m) => ({
      default: m.LearningLessonEightThreePhaseMotor as React.ComponentType<LessonProps>,
    }))),
  'lesson-9': lazy(() =>
    import('../../components/tutorials/LessonTwoMagneticCircuit').then((m) => ({
      default: m.LearningMotorMagneticCircuit as React.ComponentType<LessonProps>,
    }))),
  'lesson-10': lazy(() =>
    import('../../components/tutorials/LessonThreeBackEmf').then((m) => ({
      default: m.LearningLessonThreeBackEmf as React.ComponentType<LessonProps>,
    }))),
  'lesson-11': lazy(() =>
    import('../../components/tutorials/LessonElevenMotorConstants').then((m) => ({
      default: m.LearningLessonElevenMotorConstants as React.ComponentType<LessonProps>,
    }))),
  'lesson-12': lazy(() =>
    import('../../components/tutorials/LessonTwelveRewinding').then((m) => ({
      default: m.LearningLessonTwelveRewinding as React.ComponentType<LessonProps>,
    }))),
  'lesson-13': lazy(() =>
    import('../../components/tutorials/LessonThirteenMotorConstantKm').then((m) => ({
      default: m.LearningLessonThirteenMotorConstantKm as React.ComponentType<LessonProps>,
    }))),
  'lesson-14': lazy(() =>
    import('../../components/tutorials/LessonFourteenMagnetsGapSteel').then((m) => ({
      default: m.LearningLessonFourteenMagnetsGapSteel as React.ComponentType<LessonProps>,
    }))),
  'lesson-15': lazy(() =>
    import('../../components/tutorials/LessonFifteenPeakTorque').then((m) => ({
      default: m.LearningLessonFifteenPeakTorque as React.ComponentType<LessonProps>,
    }))),
  'lesson-16': lazy(() =>
    import('../../components/tutorials/LessonSixteenHeatPath').then((m) => ({
      default: m.LearningLessonSixteenHeatPath as React.ComponentType<LessonProps>,
    }))),
  'lesson-17': lazy(() =>
    import('../../components/tutorials/LessonSeventeenSlotsPoles').then((m) => ({
      default: m.LearningLessonSeventeenSlotsPoles as React.ComponentType<LessonProps>,
    }))),
  'lesson-18': lazy(() =>
    import('../../components/tutorials/LessonEighteenLayouts').then((m) => ({
      default: m.LearningLessonEighteenLayouts as React.ComponentType<LessonProps>,
    }))),
  'lesson-19': lazy(() =>
    import('../../components/tutorials/LessonNineteenCogging').then((m) => ({
      default: m.LearningLessonNineteenCogging as React.ComponentType<LessonProps>,
    }))),
  'lesson-20': lazy(() =>
    import('../../components/tutorials/LessonTwentySpeedGear').then((m) => ({
      default: m.LearningLessonTwentySpeedGear as React.ComponentType<LessonProps>,
    }))),
  'lesson-21': lazy(() =>
    import('../../components/tutorials/LessonTwentyOneLosses').then((m) => ({
      default: m.LearningLessonTwentyOneLosses as React.ComponentType<LessonProps>,
    }))),
  'gear-primer': lazy(() =>
    import('../../components/tutorials/LessonGearPrimer').then((m) => ({
      default: m.LearningLessonGearPrimer as React.ComponentType<LessonProps>,
    }))),
  actuator: lazy(() =>
    import('../../components/tutorials/LessonTwentyOneActuator').then((m) => ({
      default: m.LearningLessonTwentyOneActuator as React.ComponentType<LessonProps>,
    }))),
  'lesson-22': lazy(() =>
    import('../../components/tutorials/LessonTwentyTwoArmJoint').then((m) => ({
      default: m.LearningLessonTwentyTwoArmJoint as React.ComponentType<LessonProps>,
    }))),
};

interface LessonProps {
  onBackToCatalog: () => void;
  onBackHome: () => void;
  stage?: LearningLessonStage;
  onStageChange?: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
}

interface PublicTutorialsProps {
  view: PublicTutorialsView;
  stage: LearningLessonStage;
  onViewChange: (view: PublicTutorialsView) => void;
  onStageChange: (stage: LearningLessonStage) => void;
  onHeaderProgressChange?: (progress: LearningLessonHeaderProgress | null) => void;
  /** Leave the tutorials area entirely and return to the public landing page. */
  onExit: () => void;
  /** Open a tutorial motor configuration directly in the coilEM Design workspace. */
  onOpenMotorInWorkspace?: (config: MotorConfig, name?: string) => void;
}

const LESSON_META: Record<PublicLessonId, {
  catalogId: LearningLessonId;
  next: PublicLessonId | 'catalog';
  nextLabel: string;
}> = {
  gauss: { catalogId: 'gauss-law', next: 'magnetic-gauss', nextLabel: 'No Magnetic Charge' },
  'magnetic-gauss': { catalogId: 'magnetic-gauss-law', next: 'faraday', nextLabel: 'A Changing Field Makes Current' },
  faraday: { catalogId: 'faraday-law', next: 'ampere-maxwell', nextLabel: "Current, and Maxwell's Addition" },
  'ampere-maxwell': { catalogId: 'ampere-maxwell-law', next: 'units-primer', nextLabel: 'What is a Tesla?' },
  'units-primer': { catalogId: 'field-units', next: 'lesson-1', nextLabel: 'Follow the Flux' },
  'lesson-1': { catalogId: 'follow-the-flux', next: 'lesson-2', nextLabel: 'Close the Loop: The Airgap Tax' },
  'lesson-2': { catalogId: 'airgap-tax', next: 'lesson-3', nextLabel: 'Current, Steel & Saturation' },
  'lesson-3': { catalogId: 'current-field', next: 'lesson-5', nextLabel: 'Turn Field into Force' },
  'lesson-4': { catalogId: 'current-field', next: 'lesson-5', nextLabel: 'Turn Field into Force' },
  'lesson-5': { catalogId: 'field-force', next: 'lesson-6', nextLabel: 'Give the Rotor Something to Chase' },
  'lesson-6': { catalogId: 'rotor-chase', next: 'lesson-7', nextLabel: 'Make the Field Rotate' },
  'lesson-7': { catalogId: 'rotating-field', next: 'lesson-8', nextLabel: 'Three Wires, One Rotating Field' },
  'lesson-8': { catalogId: 'three-phase-motor', next: 'lesson-9', nextLabel: 'Build the 2p/6s Three-Phase Motor' },
  'lesson-9': { catalogId: 'motor-magnetic-circuit', next: 'lesson-10', nextLabel: 'Back-EMF and Voltage Headroom' },
  'lesson-10': { catalogId: 'back-emf-voltage-headroom', next: 'lesson-11', nextLabel: 'What Kv Really Measures' },
  'lesson-11': { catalogId: 'motor-constants', next: 'lesson-12', nextLabel: 'Turns Trade Volts for Amps' },
  'lesson-12': { catalogId: 'rewinding', next: 'lesson-13', nextLabel: 'Km: Torque for the Heat' },
  'lesson-13': { catalogId: 'motor-constant-km', next: 'lesson-14', nextLabel: 'Magnets, Gap and Steel' },
  'lesson-14': { catalogId: 'magnets-gap-steel', next: 'lesson-15', nextLabel: 'Peak Torque: Where the Line Bends' },
  'lesson-15': { catalogId: 'peak-torque', next: 'lesson-16', nextLabel: 'Continuous Torque: Where the Heat Goes' },
  'lesson-16': { catalogId: 'heat-path', next: 'lesson-17', nextLabel: 'Slots and Poles: Many Small Magnets' },
  'lesson-17': { catalogId: 'slots-poles', next: 'lesson-18', nextLabel: 'Inrunner or Outrunner: Where the Gap Sits' },
  'lesson-18': { catalogId: 'layouts', next: 'lesson-19', nextLabel: 'Cogging: Why Motors Feel Notchy' },
  'lesson-19': { catalogId: 'cogging', next: 'lesson-20', nextLabel: 'Torque–Speed & Power Envelope' },
  'lesson-20': { catalogId: 'speed-gear', next: 'lesson-21', nextLabel: 'Losses & 2D Efficiency Map' },
  'lesson-21': { catalogId: 'losses', next: 'gear-primer', nextLabel: 'Primer: Gear Ratios & Transmissions' },
  'gear-primer': { catalogId: 'gear-primer', next: 'actuator', nextLabel: 'Actuators: Gearboxes, Inertia & Holding Heat' },
  actuator: { catalogId: 'actuator-gearbox', next: 'lesson-22', nextLabel: 'Capstone: A Motor for a Robot Arm' },
  'lesson-22': { catalogId: 'arm-joint', next: 'catalog', nextLabel: 'All lessons' },
};

const DISMISSED_COMPLETE_BANNER_KEY = 'coilem.learning.dismissedCompleteBanner.v1';

function readDismissedCompleteBanners(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED_COMPLETE_BANNER_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function writeDismissedCompleteBanners(ids: Set<string>): void {
  try {
    window.localStorage.setItem(DISMISSED_COMPLETE_BANNER_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage write errors (e.g. private mode).
  }
}

export function PublicTutorials({
  view,
  stage,
  onViewChange,
  onStageChange,
  onHeaderProgressChange,
  onExit,
  onOpenMotorInWorkspace,
}: PublicTutorialsProps) {
  const [restartToken, setRestartToken] = useState(0);
  const [headerProgress, setHeaderProgress] = useState<LearningLessonHeaderProgress | null>(null);
  const handleHeaderProgressChange = useCallback(
    (progress: LearningLessonHeaderProgress | null) => {
      setHeaderProgress(progress);
      onHeaderProgressChange?.(progress);
    },
    [onHeaderProgressChange],
  );
  const [dismissedBanners, setDismissedBanners] = useState<Set<string>>(() => (
    typeof window !== 'undefined' ? readDismissedCompleteBanners() : new Set()
  ));
  const { isLessonComplete, setLessonComplete } = useLearningProgress();
  const handleSelectLesson = useCallback(
    (lessonId: LearningLessonId) => {
      const routeId = LESSON_ID_BY_CATALOG_ID[lessonId];
      if (routeId) onViewChange(routeId);
    },
    [onViewChange],
  );

  const backToCatalog = useCallback(() => onViewChange('catalog'), [onViewChange]);
  const lessonMeta = view === 'catalog' ? null : LESSON_META[view];
  const replayingCompletedLesson = Boolean(
    lessonMeta && isLessonComplete(lessonMeta.catalogId),
  );
  const showReplayBanner = Boolean(
    replayingCompletedLesson && lessonMeta && !dismissedBanners.has(lessonMeta.catalogId),
  );

  const dismissReplayBanner = useCallback(() => {
    if (!lessonMeta) return;
    setDismissedBanners((prev) => {
      const next = new Set(prev);
      next.add(lessonMeta.catalogId);
      writeDismissedCompleteBanners(next);
      return next;
    });
  }, [lessonMeta]);

  const restartLesson = useCallback(() => {
    if (!lessonMeta) return;
    setLessonComplete(lessonMeta.catalogId, false);
    setDismissedBanners((prev) => {
      if (!prev.has(lessonMeta.catalogId)) return prev;
      const next = new Set(prev);
      next.delete(lessonMeta.catalogId);
      writeDismissedCompleteBanners(next);
      return next;
    });
    // Restart means step 1 with nothing chosen: forget where the student was.
    clearLessonSession(lessonMeta.catalogId);
    onStageChange('design');
    setRestartToken((value) => value + 1);
  }, [lessonMeta, onStageChange, setLessonComplete]);

  const confirmRestartLesson = useCallback(() => {
    if (window.confirm('Restart the lesson from the beginning? Your answers in it are cleared.')) restartLesson();
  }, [restartLesson]);

  const continueAfterCompletedLesson = useCallback(() => {
    if (!lessonMeta) return;
    onStageChange('design');
    onViewChange(lessonMeta.next);
  }, [lessonMeta, onStageChange, onViewChange]);

  return (
    <LessonSolveClientContext.Provider value={publicLessonSolveClient}>
      <div className="public-tutorials-scroll">
        {view === 'catalog' ? (
          <LearningCatalog
            onSelectLesson={handleSelectLesson}
            onBackHome={onExit}
            backHomeLabel="Back to home"
          />
        ) : (
          <Suspense fallback={<LessonLoading />}>
            {(() => {
              const Lesson = LESSON_COMPONENTS[view];
              return (
                <div className={`tutorial-lesson-page${showReplayBanner ? ' tutorial-replay-mode' : ''}`}>
                  {showReplayBanner ? (
                    <nav className="tutorial-replay-banner" aria-label="Completed lesson controls">
                      <p role="status">
                        <strong>Lesson complete</strong>
                        <span>Keep exploring, restart it, or continue.</span>
                      </p>
                      <button type="button" className="learning-ghost-button" onClick={restartLesson}>
                        Restart lesson
                      </button>
                      <button type="button" className="learning-primary-button" onClick={continueAfterCompletedLesson}>
                        Continue: {lessonMeta?.nextLabel} →
                      </button>
                      <button
                        type="button"
                        className="tutorial-replay-dismiss"
                        aria-label="Dismiss lesson complete banner"
                        title="Dismiss"
                        onClick={dismissReplayBanner}
                      >
                        ×
                      </button>
                    </nav>
                  ) : null}
                  <LessonCompletedContext.Provider value={replayingCompletedLesson}>
                  <LessonOpenWorkspaceContext.Provider value={onOpenMotorInWorkspace ?? null}>
                  <LessonRestartContext.Provider value={showReplayBanner ? null : confirmRestartLesson}>
                  <LessonQuizProvider lessonId={view} restartToken={restartToken} headerProgress={headerProgress}>
                  <Lesson
                    key={`${view}-${restartToken}`}
                    onBackToCatalog={backToCatalog}
                    onBackHome={onExit}
                    stage={stage}
                    onStageChange={onStageChange}
                    onHeaderProgressChange={handleHeaderProgressChange}
                  />
                  </LessonQuizProvider>
                  </LessonRestartContext.Provider>
                  </LessonOpenWorkspaceContext.Provider>
                  </LessonCompletedContext.Provider>
                </div>
              );
            })()}
          </Suspense>
        )}
      </div>
    </LessonSolveClientContext.Provider>
  );
}

function LessonLoading() {
  return (
    <main className="learning-shell learning-catalog-shell">
      <p className="learning-kicker">Loading lesson…</p>
    </main>
  );
}
