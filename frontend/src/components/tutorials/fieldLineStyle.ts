/**
 * Stroke styling buckets for field-line overlays, ordered weakest → strongest.
 *
 * Extracted out of motor-viewport/meshOverlayUtils.ts so the shared tutorial
 * tree owns it; meshOverlayUtils re-exports it for its existing consumers.
 */
// White, as the solved-field playback of Lessons 11 to 22 draws its flux
// lines (backend/public_field_playback.py): stronger flux reads as a brighter,
// slightly wider line. MeshViewer gives each line a thin dark rim.
export const FIELD_LINE_STRENGTH_PALETTE = [
  { stroke: 'rgba(255, 255, 255, 0.55)', widthScale: 0.72, opacity: 0.62 },
  { stroke: 'rgba(255, 255, 255, 0.64)', widthScale: 0.82, opacity: 0.70 },
  { stroke: 'rgba(255, 255, 255, 0.74)', widthScale: 0.92, opacity: 0.78 },
  { stroke: 'rgba(255, 255, 255, 0.84)', widthScale: 1.02, opacity: 0.86 },
  { stroke: 'rgba(255, 255, 255, 0.92)', widthScale: 1.10, opacity: 0.93 },
  { stroke: 'rgba(255, 255, 255, 1)', widthScale: 1.18, opacity: 1 },
];
