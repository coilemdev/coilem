/**
 * How far to move the workflow steps sideways, in pixels, so that their centre meets `centre`.
 *
 * The steps sit centred in the header column between the logo group and the status chip
 * (`columnLeft`, `columnWidth`) and never leave it: on a narrow window they stop at its edge
 * rather than cover the controls beside them.
 */
export function workflowStepsShift({ columnLeft, columnWidth, stepsWidth, centre }: {
  columnLeft: number;
  columnWidth: number;
  stepsWidth: number;
  centre: number;
}): number {
  if (![columnLeft, columnWidth, stepsWidth, centre].every(Number.isFinite) || columnWidth <= 0 || stepsWidth <= 0) return 0;
  const room = Math.max(0, (columnWidth - stepsWidth) / 2);
  const wanted = centre - (columnLeft + columnWidth / 2);
  // `|| 0` keeps a steps group with no room at plain zero rather than -0.
  return Math.min(room, Math.max(-room, wanted)) || 0;
}
