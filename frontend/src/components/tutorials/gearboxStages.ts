/**
 * The gearboxes the 3D view draws, kept apart from the drawing so a lesson can
 * describe them without loading the 3D library.
 */

/** Real speeds are too fast to follow, so the 3D gearbox turns this many times slower. */
export const GEARBOX_SLOWDOWN = 20;

/** The planetary stages that make up each gearbox of the lessons, from the motor outward. */
export const GEARBOX_STAGES: Record<number, readonly number[]> = { 4: [4], 5: [5], 8: [8], 10: [10], 20: [4, 5], 40: [5, 8] };
