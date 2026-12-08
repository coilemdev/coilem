import React from 'react';
import { LessonGlyph } from './LessonGlyph';
import { useLearningProgress } from './useLearningProgress';
import './learning.css';
import './lesson-catalog.css';

export type LearningLessonId =
  | 'gauss-law'
  | 'magnetic-gauss-law'
  | 'faraday-law'
  | 'ampere-maxwell-law'
  | 'follow-the-flux'
  | 'field-units'
  | 'airgap-tax'
  | 'current-field'
  | 'iron-saturation'
  | 'field-force'
  | 'review-fields'
  | 'rotor-chase'
  | 'rotating-field'
  | 'three-phase-motor'
  | 'back-emf-voltage-headroom'
  | 'motor-constants'
  | 'rewinding'
  | 'motor-constant-km'
  | 'magnets-gap-steel'
  | 'peak-torque'
  | 'heat-path'
  | 'slots-poles'
  | 'layouts'
  | 'cogging'
  | 'speed-gear'
  | 'losses'
  | 'gear-primer'
  | 'actuator-gearbox'
  | 'arm-joint'
  | 'torque-production'
  | 'motor-magnetic-circuit';
export type { LearningLessonStage } from './lessonStage';

interface LearningCatalogProps {
  onSelectLesson: (lessonId: LearningLessonId) => void;
  onBackHome: () => void;
  /** Launch the guided first-solve tour on the real app. Omitted in the
   *  public build, which has no coach-marked workspace to launch. */
  onStartGuidedTour?: () => void;
  /** "Back to design start" reads as private-workspace language; the public app
   *  returns to its landing page instead. */
  backHomeLabel?: string;
}

const TIER_ONE_LESSONS = [
  {
    id: 'follow-the-flux',
    brief: 'See how steel reshapes a magnet’s field.',
    number: 1,
    title: 'Follow the Flux',
    summary: 'Find what makes a magnet’s field, put steel beside it, then face two magnets N to S and N to N.',
    estimate: '8 min',
  },
  {
    id: 'airgap-tax',
    brief: 'Find out what an airgap costs in flux.',
    number: 2,
    title: 'Close the Loop: The Airgap Tax',
    summary: 'Close one magnet with steel, change two airgaps, and watch the solved flux pay the price.',
    estimate: '7 min',
  },
  {
    id: 'current-field',
    brief: 'Make a field with current, wrap it in steel, and saturate a tooth.',
    number: 3,
    title: 'Current, Steel & Saturation',
    summary: 'Master the ⊙/⊗ 3D-to-2D motor slot convention, drive a wire in air and an M350 steel ring through its B–H knee, then saturate a wound motor tooth and SPM pole.',
    estimate: '11 min',
  },
  {
    id: 'field-force',
    brief: 'Turn field and current into force.',
    number: 4,
    title: 'Turn Field into Force',
    summary: 'Put a current-carrying conductor between magnet poles, reverse current, and compare FEA force with F = BIL.',
    estimate: '8 min',
  },
  {
    id: 'rotor-chase',
    brief: 'Let a magnet rotor follow a field.',
    number: 5,
    title: 'Give the Rotor Something to Chase',
    summary: 'Release a permanent-magnet rotor into a fixed field, then move the field target and watch alignment torque pull the rotor after it.',
    estimate: '8 min',
  },
  {
    id: 'rotating-field',
    brief: 'Spin a field with two phased currents.',
    number: 6,
    title: 'Make the Field Rotate',
    summary: 'Drive two perpendicular conductor pairs 90° apart and animate the solver-backed field through one electrical cycle.',
    estimate: '8 min',
  },
  {
    id: 'three-phase-motor',
    brief: 'Drive a rotor with three phases.',
    number: 7,
    title: 'Three Wires, One Rotating Field',
    summary: 'Drive six wound teeth with three balanced currents, release a PM rotor, then open one phase and reverse the phase sequence.',
    estimate: '9 min',
  },
  {
    id: 'motor-magnetic-circuit',
    brief: 'Assemble a complete slotted motor.',
    number: 8,
    title: 'Build the 2p/6s Three-Phase Motor',
    summary: 'Turn the six-electromagnet teaching fixture into the first complete slotted SPM motor and inspect its magnetic circuit.',
    estimate: '10 min',
  },
  {
    id: 'back-emf-voltage-headroom',
    brief: 'See why speed runs out of voltage.',
    number: 9,
    title: 'Back-EMF and Voltage Headroom',
    summary: 'Predict what limits a motor’s top RPM, watch Back-EMF eat voltage headroom as speed rises, and see why higher battery voltage restores torque.',
    estimate: '7 min',
  },
  {
    id: 'motor-constants',
    brief: 'Measure Kv and Kt, and see they are one number.',
    number: 10,
    title: 'What Kv Really Measures',
    summary: 'Spin the motor to read its voltage, drive current to read its torque, and find the one constant behind both.',
    estimate: '9 min',
  },
  {
    id: 'rewinding',
    brief: 'Rewind a motor and see what really changes.',
    number: 11,
    title: 'Turns Trade Volts for Amps',
    summary: 'Halve the turns in the same slot, compare the two windings at the same current and at the same heat, then pick the turns that fit a battery and controller.',
    estimate: '9 min',
  },
  {
    id: 'motor-constant-km',
    brief: 'Find the number that says how hot a joint runs.',
    number: 12,
    title: 'Km: Torque for the Heat',
    summary: 'Hold a load at zero speed and read the copper heat, see that rewinding and reconnecting leave Km alone while more copper raises it, then choose a joint motor from two datasheets.',
    estimate: '9 min',
  },
  {
    id: 'magnets-gap-steel',
    brief: 'Find what limits the field in the gap.',
    number: 13,
    title: 'Magnets, Gap and Steel',
    summary: 'Follow the magnet’s flux round its loop, then change the gap, the magnet and the back iron one at a time and see which one was holding the motor back.',
    estimate: '10 min',
  },
  {
    id: 'peak-torque',
    brief: 'Find how far a burst can go, and for how long.',
    number: 14,
    title: 'Peak Torque: Where the Line Bends',
    summary: 'Push the motor to eight and sixteen times its everyday current, watch torque fall behind as the steel fills and the heat run away, then pick a motor for a jump.',
    estimate: '10 min',
  },
  {
    id: 'heat-path',
    brief: 'Find what a motor can hold all day.',
    number: 15,
    title: 'Continuous Torque: Where the Heat Goes',
    summary: 'Follow a held load’s heat from the copper to the air, find the current the winding can take all day, then improve the cooling one step at a time and see which step was holding it back.',
    estimate: '10 min',
  },
  {
    id: 'slots-poles',
    brief: 'See why joint motors use many small magnets.',
    number: 16,
    title: 'Slots and Poles: Many Small Magnets',
    summary: 'Cut the same magnets, steel and copper into more poles and watch Km more than double, find the slot and pole counts that suit each other, then see where adding poles stops paying.',
    estimate: '11 min',
  },
  {
    id: 'layouts',
    brief: 'See what moving the rotor outside changes.',
    number: 17,
    title: 'Inrunner or Outrunner: Where the Gap Sits',
    summary: 'Build the same motor with its rotor inside and outside, find that the longer lever and the lost copper cancel, then see what does separate them: the rotor’s inertia and the heat’s way out.',
    estimate: '11 min',
  },
  {
    id: 'cogging',
    brief: 'Find why some motors feel notchy.',
    number: 18,
    title: 'Cogging: Why Motors Feel Notchy',
    summary: 'Turn a motor by hand with no current and read the torque that pushes back, then shrink it three ways: more poles, a tuned magnet width and a twist along the rotor.',
    estimate: '10 min',
  },
  {
    id: 'speed-gear',
    brief: 'Read coilEM’s torque–speed & power envelope across speed and voltage.',
    number: 19,
    title: 'Torque–Speed & Power Envelope',
    summary: 'Trace MTPA, the base-speed corner, field weakening, mechanical power peak, Peak (3×) vs. Continuous envelopes, and DC bus voltage scaling on a bare motor.',
    estimate: '10 min',
  },
  {
    id: 'losses',
    brief: 'Break down copper & iron losses, inspect hotspots, and read the 2D map.',
    number: 20,
    title: 'Losses & 2D Efficiency Map',
    summary: 'Hold at 0% efficiency, spin under load, separate copper (3·I²·R), hysteresis (∝ f) and lamination eddy (∝ f²) losses on the spatial loss map, and read coilEM’s 2D efficiency map.',
    estimate: '10 min',
  },
  {
    id: 'actuator-gearbox',
    brief: 'Pair a motor with a gearbox and balance ratio, feel, and holding heat.',
    number: 21,
    title: 'Actuators: Gearboxes, Inertia & Holding Heat',
    summary: 'Bridge from bare motor to joint actuator: map gear ratios along a constant-power hyperbola, weigh N² reflected rotor feel against 1/N² holding copper heat, and check moving efficiency.',
    estimate: '12 min',
  },
  {
    id: 'arm-joint',
    brief: 'Size a shoulder motor, gearbox, and winding, then verify on coilEM’s maps.',
    number: 22,
    title: 'Capstone: A Motor for a Robot Arm',
    summary: 'Turn a bench-top arm into a spec, size a motor stack, gearbox and winding by hand with the rules of Chapters 1–7, then verify every line on coilEM’s torque–speed and efficiency maps.',
    estimate: '15 min',
  },
] as const;

/**
 * The primer splits at the point where the physics stops being about fields in
 * general and starts being about a machine. Lessons 1-5 are single-idea field
 * fixtures with no rotor; from lesson 6 every lesson has something turning.
 *
 * A chapter can close with a review that ties its lessons together on one
 * fixture. None is listed at present: the catalog shows lessons only.
 *
 * Chapter 3 turns the finished motor into the numbers on a datasheet. Chapter 4
 * finds what limits a motor: its field, its peak torque and its heat. Chapter 5
 * turns to the layout choices that shape one. Chapter 6 fits the motor to a
 * joint, and its last numbered lesson is its capstone. None of them has a
 * separate review yet.
 */
interface LessonSection {
  id: string;
  title: string;
  /** The lesson numbers the chapter spans, as shown in its heading. */
  covers: string;
  lessonIds: readonly string[];
  /**
   * Short unnumbered lessons that sit between numbered ones. They are not
   * counted in the catalog's progress, so adding one renumbers nothing.
   */
  primers?: ReadonlyArray<{ id: string; before?: string; after?: string; title: string; brief: string; summary: string; estimate: string }>;
  review?: { id: string; title: string; summary: string; available: boolean };
  /** Every lesson of the chapter is written, so it promises no more. */
  lessonsComplete?: boolean;
}

/**
 * The chapter before the numbered ones: Maxwell's four laws plus magnetic field
 * units every later picture uses. Its lessons are numbered 0.1 to 0.5 and are
 * not counted in the catalog's progress, so the numbered lessons and chapters
 * keep their numbers.
 */
const FOUNDATION: {
  title: string;
  lessons: ReadonlyArray<{ id: LearningLessonId; number: string; title: string; brief: string; summary: string; estimate: string }>;
} = {
  title: "Maxwell's Equations & Field Units",
  lessons: [
    {
      id: 'gauss-law', number: '0.1', title: "Gauss's Law", brief: 'Count field lines to count charge.',
      summary: 'Meet the electric field and flux, then close a surface round a charge: the flux out counts the charge inside.', estimate: '7 min',
    },
    {
      id: 'magnetic-gauss-law', number: '0.2', title: 'No Magnetic Charge', brief: 'See why magnetic field lines are loops.',
      summary: 'Close the same surface round a magnet pole, in 3D and in a solved field: the flux out is always zero.', estimate: '6 min',
    },
    {
      id: 'faraday-law', number: '0.3', title: 'A Changing Field Makes Current', brief: 'Move a magnet through a coil.',
      summary: "Faraday's law: a magnet at rest does nothing, a moving one drives a voltage, and so does any changing flux.", estimate: '7 min',
    },
    {
      id: 'ampere-maxwell-law', number: '0.4', title: "Current, and Maxwell's Addition", brief: 'Find what makes a magnetic field.',
      summary: "Ampère's law, the term Maxwell added, why the two fields together are light, and which laws a motor solver keeps.", estimate: '9 min',
    },
    {
      id: 'field-units', number: '0.5', title: 'What is a Tesla?', brief: 'Give tesla, weber and ampere-turns a size you can feel.',
      summary: 'Define the tesla by the push on a wire and the weber by flux through a window, then see where real fields sit.', estimate: '6 min',
    },
  ],
};

const LESSON_SECTIONS: readonly LessonSection[] = [
  {
    id: 'fields',
    title: 'Fields Before Motors',
    covers: '1-4',
    lessonIds: [
      'follow-the-flux',
      'airgap-tax',
      'current-field',
      'field-force',
    ],
    lessonsComplete: true,
  },
  {
    id: 'machine',
    title: 'From Rotating Field to Motor',
    covers: '5-8',
    lessonIds: [
      'rotor-chase',
      'rotating-field',
      'three-phase-motor',
      'motor-magnetic-circuit',
    ],
    lessonsComplete: true,
  },
  {
    id: 'constants',
    title: 'Motor Constants',
    covers: '9-12',
    lessonIds: ['back-emf-voltage-headroom', 'motor-constants', 'rewinding', 'motor-constant-km'],
    lessonsComplete: true,
  },
  {
    id: 'magnetics',
    title: 'What Limits a Motor',
    covers: '13-15',
    lessonIds: ['magnets-gap-steel', 'peak-torque', 'heat-path'],
    lessonsComplete: true,
  },
  {
    id: 'layout',
    title: 'Shaping the Motor',
    covers: '16-18',
    lessonIds: ['slots-poles', 'layouts', 'cogging'],
    lessonsComplete: true,
  },
  {
    id: 'maps',
    title: 'Reading Motor Maps',
    covers: '19-20',
    lessonIds: ['speed-gear', 'losses'],
    lessonsComplete: true,
  },
  {
    id: 'actuator',
    title: 'From Motor to Actuator',
    covers: '21-22',
    lessonIds: ['actuator-gearbox', 'arm-joint'],
    primers: [
      {
        id: 'gear-primer',
        before: 'actuator-gearbox',
        title: 'Primer: Gear Ratios & Transmissions',
        brief: 'Teeth, constant power, planetary stages & N² inertia.',
        summary: 'A visual mechanical primer before Lesson 21: watch meshing gears trade speed for torque, explore planetary stages in 2D and 3D, and feel why reflected inertia grows as N².',
        estimate: '6 min',
      },
    ],
    lessonsComplete: true,
  },
];

export { LessonMotorDiagram } from './LessonMotorDiagram';

export const LearningCatalog: React.FC<LearningCatalogProps> = ({
  onSelectLesson,
  onBackHome,
  onStartGuidedTour,
  backHomeLabel = 'Back to design start',
}) => {
  const { completedLessons } = useLearningProgress();
  const foundationDone = FOUNDATION.lessons.filter((lesson) => completedLessons.has(lesson.id)).length;
  const total = TIER_ONE_LESSONS.length;
  const done = TIER_ONE_LESSONS.filter((lesson) => completedLessons.has(lesson.id)).length;
  // Resume at the first lesson not yet finished.
  // Chapter 0 comes first for a new learner, then the numbered lessons.
  const nextLesson = [...FOUNDATION.lessons, ...TIER_ONE_LESSONS].find((lesson) => !completedLessons.has(lesson.id)) ?? null;
  const started = done + foundationDone > 0;
  const resumeLabel = nextLesson === null
    ? 'All lessons complete'
    : `${started ? 'Continue' : 'Start'} · Lesson ${nextLesson.number}`;

  return (
    <main className="learning-shell lesson-catalog">
      <header className="lesson-catalog-head">
        <div className="lesson-catalog-intro">
          <p className="lesson-catalog-kicker">Electric motor primer</p>
          <h1>Learn how a motor works</h1>
          <p>Short experiments, from a single magnetic field to a complete motor, its limits and a robot-arm joint.</p>
        </div>
        <div className="lesson-catalog-resume">
          <div className="lesson-catalog-progress" title="Counts the 22 numbered motor lessons (Chapter 0 Foundations and the Gear Primer are optional).">
            <span>{done} of {total} core lessons</span>
            <div
              className="lesson-catalog-progress-track"
              role="progressbar"
              aria-label="Core lessons complete"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={done}
              aria-valuetext={`${done} of ${total} core lessons complete`}
            >
              <span style={{ width: `${(done / total) * 100}%` }} />
            </div>
          </div>
          <button
            type="button"
            className="learning-primary-button lesson-catalog-resume-button"
            disabled={nextLesson === null}
            onClick={() => {
              if (nextLesson) onSelectLesson(nextLesson.id as LearningLessonId);
            }}
          >
            {resumeLabel}{nextLesson ? ' →' : ''}
          </button>
        </div>
      </header>

      <div className="lesson-catalog-chapters">
        <section
          className={`lesson-catalog-chapter${foundationDone === FOUNDATION.lessons.length ? ' is-complete' : ''}`}
          aria-label={`Chapter 0: ${FOUNDATION.title}`}
        >
          <header className="lesson-catalog-chapter-head">
            <span className="lesson-catalog-chapter-index" aria-hidden="true">{foundationDone === FOUNDATION.lessons.length ? '\u2713' : 0}</span>
            <div>
              <p className="lesson-catalog-kicker">
                Chapter 0 · Foundations
                <span className="lesson-catalog-optional-badge">Optional E&amp;M refresher</span>
              </p>
              <h2>{FOUNDATION.title}</h2>
            </div>
            <span className="lesson-catalog-chapter-count">{foundationDone}/{FOUNDATION.lessons.length}</span>
          </header>
          <ol className="lesson-catalog-lessons">
            {FOUNDATION.lessons.map((lesson) => {
              const complete = completedLessons.has(lesson.id);
              const isNext = nextLesson?.id === lesson.id;
              return (
                <li key={lesson.id}>
                  <button
                    type="button"
                    className={`lesson-catalog-lesson${complete ? ' is-complete' : ''}${isNext ? ' is-next' : ''}`}
                    aria-current={isNext ? 'step' : undefined}
                    title={lesson.summary}
                    onClick={() => onSelectLesson(lesson.id)}
                  >
                    <span className="lesson-catalog-lesson-number">{complete ? '\u2713' : lesson.number}</span>
                    <LessonGlyph lessonId={lesson.id} className="lesson-catalog-lesson-glyph" />
                    <span className="lesson-catalog-lesson-copy">
                      <strong>{lesson.title}</strong>
                      <span>{lesson.brief}</span>
                    </span>
                    <span className="lesson-catalog-lesson-state">{complete ? 'Done' : isNext ? (started ? 'Up next' : 'Start here') : lesson.estimate}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
        {LESSON_SECTIONS.map((section, sectionIndex) => {
          const lessons = section.lessonIds
            .map((id) => TIER_ONE_LESSONS.find((lesson) => lesson.id === id))
            .filter((lesson): lesson is (typeof TIER_ONE_LESSONS)[number] => Boolean(lesson));
          const chapterDone = lessons.filter((lesson) => completedLessons.has(lesson.id)).length;
          const chapterComplete = chapterDone === lessons.length;
          const review = section.review;
          const reviewComplete = review ? completedLessons.has(review.id) : false;
          const coversRange = section.covers.includes('-');
          return (
            <section
              key={section.id}
              className={`lesson-catalog-chapter${chapterComplete ? ' is-complete' : ''}`}
              aria-label={`Chapter ${sectionIndex + 1}: ${section.title}`}
            >
              <header className="lesson-catalog-chapter-head">
                <span className="lesson-catalog-chapter-index" aria-hidden="true">
                  {chapterComplete ? '\u2713' : sectionIndex + 1}
                </span>
                <div>
                  <p className="lesson-catalog-kicker">Chapter {sectionIndex + 1} · {coversRange ? 'Lessons' : 'Lesson'} {section.covers.replace('-', '–')}</p>
                  <h2>{section.title}</h2>
                </div>
                <span className="lesson-catalog-chapter-count">{chapterDone}/{lessons.length}</span>
              </header>
              <ol className="lesson-catalog-lessons" start={lessons[0]?.number ?? 1}>
                {lessons.map((lesson) => {
                  const complete = completedLessons.has(lesson.id);
                  const isNext = nextLesson?.id === lesson.id;
                  const primerBefore = section.primers?.find((item) => item.before === lesson.id);
                  const primerBeforeComplete = primerBefore ? completedLessons.has(primerBefore.id) : false;
                  const primer = section.primers?.find((item) => item.after === lesson.id);
                  const primerComplete = primer ? completedLessons.has(primer.id) : false;
                  return (
                    <React.Fragment key={lesson.id}>
                    {primerBefore ? (
                    <li>
                      <button
                        type="button"
                        className={`lesson-catalog-lesson is-primer${primerBeforeComplete ? ' is-complete' : ''}`}
                        title={primerBefore.summary}
                        onClick={() => onSelectLesson(primerBefore.id as LearningLessonId)}
                      >
                        <span className="lesson-catalog-lesson-number">{primerBeforeComplete ? '\u2713' : '\u00b7'}</span>
                        <LessonGlyph lessonId={primerBefore.id} className="lesson-catalog-lesson-glyph" />
                        <span className="lesson-catalog-lesson-copy">
                          <strong>{primerBefore.title}</strong>
                          <span>{primerBefore.brief}</span>
                        </span>
                        <span className="lesson-catalog-lesson-state">{primerBeforeComplete ? 'Done' : primerBefore.estimate}</span>
                      </button>
                    </li>
                    ) : null}
                    <li>
                      <button
                        type="button"
                        className={`lesson-catalog-lesson${complete ? ' is-complete' : ''}${isNext ? ' is-next' : ''}`}
                        title={lesson.summary}
                        aria-current={isNext ? 'step' : undefined}
                        onClick={() => onSelectLesson(lesson.id as LearningLessonId)}
                      >
                        <span className="lesson-catalog-lesson-number">
                          {complete ? '\u2713' : lesson.number}
                        </span>
                        <LessonGlyph lessonId={lesson.id} className="lesson-catalog-lesson-glyph" />
                        <span className="lesson-catalog-lesson-copy">
                          <strong>{lesson.title}</strong>
                          <span>{lesson.brief}</span>
                        </span>
                        <span className="lesson-catalog-lesson-state">
                          {complete ? 'Done' : isNext ? (started ? 'Up next' : 'Start here') : lesson.estimate}
                        </span>
                      </button>
                    </li>
                    {primer ? (
                    <li>
                      <button
                        type="button"
                        className={`lesson-catalog-lesson is-primer${primerComplete ? ' is-complete' : ''}`}
                        title={primer.summary}
                        onClick={() => onSelectLesson(primer.id as LearningLessonId)}
                      >
                        <span className="lesson-catalog-lesson-number">{primerComplete ? '\u2713' : '\u00b7'}</span>
                        <LessonGlyph lessonId={primer.id} className="lesson-catalog-lesson-glyph" />
                        <span className="lesson-catalog-lesson-copy">
                          <strong>{primer.title}</strong>
                          <span>{primer.brief}</span>
                        </span>
                        <span className="lesson-catalog-lesson-state">{primerComplete ? 'Done' : primer.estimate}</span>
                      </button>
                    </li>
                    ) : null}
                    </React.Fragment>
                  );
                })}
                {review ? (
                <li>
                  <button
                    type="button"
                    className={`lesson-catalog-lesson is-capstone${reviewComplete ? ' is-complete' : ''}`}
                    title={review.summary}
                    disabled={!review.available}
                    onClick={() => {
                      if (review.available) onSelectLesson(review.id as LearningLessonId);
                    }}
                  >
                    <span className="lesson-catalog-lesson-number">{reviewComplete ? '\u2713' : '\u2605'}</span>
                    <LessonGlyph lessonId="section-review" className="lesson-catalog-lesson-glyph" />
                    <span className="lesson-catalog-lesson-copy">
                      <strong>{review.available ? `Capstone: ${review.title}` : `Chapter ${sectionIndex + 1} capstone`}</strong>
                      <span>{review.available ? 'Build a linear motor from Lessons 1–5.' : `A project that ties Lessons ${section.covers.replace('-', '–')} together.`}</span>
                    </span>
                    <span className="lesson-catalog-lesson-state">
                      {reviewComplete ? 'Done' : review.available ? 'Project' : 'Coming soon'}
                    </span>
                  </button>
                </li>
                ) : section.lessonsComplete ? null : (
                <li className="lesson-catalog-more">More lessons in this chapter are on the way.</li>
                )}
              </ol>
            </section>
          );
        })}
      </div>

      <footer className="lesson-catalog-foot">
        <button type="button" onClick={onBackHome}>← {backHomeLabel}</button>
        {onStartGuidedTour ? (
          <button type="button" onClick={onStartGuidedTour}>Guided first solve in the workspace →</button>
        ) : null}
        <span>Progress is saved on this computer.</span>
      </footer>
    </main>
  );
};
