import { useLayoutEffect, type RefObject } from 'react';
import { workflowStepsShift } from './workflowStepsShift';

/** What the workflow steps sit over: the motor panel of Design and Solve, and the report column of Results. */
const CENTRE_PANEL = [
  '.design-workspace-main .public-motor-viewport',
  '.public-solve-workspace > .public-live-stage',
  '.public-report-stage > .public-report-header',
].join(', ');
const SHIFT_PROPERTY = '--public-workflow-steps-shift';

/**
 * Keeps Design / Solve / Results centred over the motor panel (the report column in Results), and
 * over the middle of the page where neither is shown. The panel is not always in the middle of the
 * window: Solve's results rail is wider than its setup rail, and a narrow window drops a rail.
 * `layoutKey` changes whenever the page under the header may have been replaced; resizes of the
 * window, the header and the panel are followed directly.
 */
export function useWorkflowStepsCentre(topbarRef: RefObject<HTMLElement>, layoutKey: string): void {
  useLayoutEffect(() => {
    const topbar = topbarRef.current;
    if (!topbar) return undefined;
    let frame = 0;
    let panel: Element | null = null;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule());

    function place(): void {
      frame = 0;
      const steps = topbar!.querySelector<HTMLElement>('.workflow-stepper-inline');
      const column = steps?.parentElement;
      // A removed panel reports a resize, so the next one is picked up here.
      const next = steps ? document.querySelector(CENTRE_PANEL) : null;
      if (next !== panel) {
        if (panel) observer?.unobserve(panel);
        if (next) observer?.observe(next);
        panel = next;
      }
      if (!steps || !column) {
        topbar!.style.removeProperty(SHIFT_PROPERTY);
        return;
      }
      const bar = topbar!.getBoundingClientRect();
      const columnBox = column.getBoundingClientRect();
      const panelBox = panel?.getBoundingClientRect();
      const centre = panelBox && panelBox.width > 0 ? panelBox.left + panelBox.width / 2 : bar.left + bar.width / 2;
      const shift = workflowStepsShift({
        columnLeft: columnBox.left,
        columnWidth: columnBox.width,
        stepsWidth: steps.getBoundingClientRect().width,
        centre,
      });
      topbar!.style.setProperty(SHIFT_PROPERTY, `${shift.toFixed(2)}px`);
    }

    function schedule(): void {
      if (!frame) frame = window.requestAnimationFrame(place);
    }

    place();
    observer?.observe(topbar);
    const column = topbar.querySelector('.topbar-workflow');
    if (column) observer?.observe(column);
    window.addEventListener('resize', schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [topbarRef, layoutKey]);
}
