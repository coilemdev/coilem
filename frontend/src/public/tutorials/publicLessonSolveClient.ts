import type { LessonSolveClient } from '../../components/tutorials/lessonSolveClient';
import { PUBLIC_API_BASE } from '../api';
import { createLessonSolveHttpClient } from './lessonSolveHttpClient';

/**
 * The public app's implementation of the tutorial solver port: the shared HTTP
 * client on PUBLIC_API_BASE, which resolvePublicApiBase() has already
 * constrained to a loopback host.
 */
export const publicLessonSolveClient: LessonSolveClient = createLessonSolveHttpClient(PUBLIC_API_BASE);
