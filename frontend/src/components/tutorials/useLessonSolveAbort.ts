import React from 'react';

/**
 * Lets a lesson stop its long solve when the learner leaves it.
 *
 * `start()` gives the signal for a new request. Leaving the lesson aborts the
 * request in flight, which closes its connection; the backend then stops the
 * solve instead of holding the app's one solve lane for minutes. A map keeps
 * its finished points, so coming back to the lesson picks it up again.
 *
 * An aborted request rejects: check `signal.aborted` before showing an error.
 */
export function useLessonSolveAbort(): { start: () => AbortSignal } {
  const controllerRef = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => { controllerRef.current?.abort(); }, []);
  return React.useMemo(() => ({
    start: () => {
      const controller = new AbortController();
      controllerRef.current = controller;
      return controller.signal;
    },
  }), []);
}
