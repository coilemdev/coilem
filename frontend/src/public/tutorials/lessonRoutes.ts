/**
 * Path <-> lesson mapping for the public tutorials area.
 *
 * Deliberately free of component imports: this module is reached from the public
 * app's eager entry chunk to decide *which* lesson to load, so importing the
 * lessons here would defeat the lazy boundaries in TutorialsRoute and pull ~550 KB
 * of lesson code onto the landing page's critical path.
 *
 * The alias paths mirror the private app's table (src/App.tsx:245-295) so a link
 * shared out of either build resolves in the other.
 */

export type PublicLessonId =
  | 'lesson-1'
  | 'lesson-2'
  | 'lesson-3'
  | 'lesson-4'
  | 'lesson-5'
  | 'lesson-6'
  | 'lesson-7'
  | 'lesson-8'
  | 'lesson-9'
  | 'lesson-10'
  | 'lesson-11'
  | 'lesson-12'
  | 'lesson-13'
  | 'lesson-14'
  | 'lesson-15'
  | 'lesson-16'
  | 'lesson-17'
  | 'lesson-18'
  | 'lesson-19'
  | 'lesson-20'
  | 'lesson-21'
  | 'gear-primer'
  | 'actuator'
  | 'lesson-22'
  | 'units-primer'
  | 'gauss'
  | 'magnetic-gauss'
  | 'faraday'
  | 'ampere-maxwell';

export type PublicTutorialsView = 'catalog' | PublicLessonId;

/** Canonical path first (semantic topic slug); legacy /lesson-N paths stay accepted as aliases. */
const LESSON_PATHS: Record<PublicLessonId, readonly string[]> = {
  gauss: ['/tutorials/gauss-law', '/tutorials/maxwell', '/tutorials/maxwells-equations'],
  'magnetic-gauss': ['/tutorials/magnetic-gauss-law', '/tutorials/no-magnetic-charge'],
  faraday: ['/tutorials/faraday-law', '/tutorials/induction'],
  'ampere-maxwell': ['/tutorials/ampere-maxwell-law', '/tutorials/amperes-law'],
  'lesson-1': ['/tutorials/follow-the-flux', '/tutorials/lesson-1'],
  'units-primer': ['/tutorials/units', '/tutorials/what-a-tesla-is'],
  'lesson-2': ['/tutorials/airgap-tax', '/tutorials/lesson-2'],
  'lesson-3': ['/tutorials/current-field', '/tutorials/lesson-3'],
  'lesson-4': ['/tutorials/iron-saturation', '/tutorials/lesson-4'],
  'lesson-5': ['/tutorials/field-force', '/tutorials/lesson-5'],
  'lesson-6': ['/tutorials/rotor-chase', '/tutorials/lesson-6', '/tutorials/torque-production'],
  'lesson-7': ['/tutorials/rotating-field', '/tutorials/lesson-7'],
  'lesson-8': ['/tutorials/three-phase-motor', '/tutorials/lesson-8'],
  'lesson-9': [
    '/tutorials/magnetic-circuit',
    '/tutorials/motor-magnetic-circuit',
    '/tutorials/lesson-9',
  ],
  'lesson-10': [
    '/tutorials/back-emf',
    '/tutorials/back-emf-voltage-headroom',
    '/tutorials/lesson-10',
  ],
  'lesson-11': ['/tutorials/motor-constants', '/tutorials/lesson-11'],
  'lesson-12': ['/tutorials/rewinding', '/tutorials/lesson-12'],
  'lesson-13': ['/tutorials/motor-constant-km', '/tutorials/lesson-13'],
  'lesson-14': ['/tutorials/magnets-gap-steel', '/tutorials/lesson-14'],
  'lesson-15': ['/tutorials/peak-torque', '/tutorials/lesson-15'],
  'lesson-16': ['/tutorials/continuous-torque', '/tutorials/lesson-16'],
  'lesson-17': ['/tutorials/slots-poles', '/tutorials/lesson-17'],
  'lesson-18': ['/tutorials/inrunner-outrunner', '/tutorials/lesson-18'],
  'lesson-19': ['/tutorials/cogging', '/tutorials/lesson-19'],
  'lesson-20': ['/tutorials/torque-speed', '/tutorials/speed-gear', '/tutorials/lesson-20'],
  'lesson-21': ['/tutorials/losses', '/tutorials/lesson-21'],
  'gear-primer': ['/tutorials/gear-primer', '/tutorials/gears', '/tutorials/transmissions'],
  actuator: ['/tutorials/actuator', '/tutorials/gearbox'],
  'lesson-22': ['/tutorials/arm-joint', '/tutorials/lesson-22'],
};

/** Maps the catalog's lesson ids onto the route ids. */
export const LESSON_ID_BY_CATALOG_ID: Record<string, PublicLessonId> = {
  'gauss-law': 'gauss',
  'magnetic-gauss-law': 'magnetic-gauss',
  'faraday-law': 'faraday',
  'ampere-maxwell-law': 'ampere-maxwell',
  'follow-the-flux': 'lesson-1',
  'field-units': 'units-primer',
  'airgap-tax': 'lesson-2',
  'current-field': 'lesson-3',
  'iron-saturation': 'lesson-4',
  'field-force': 'lesson-5',
  'rotor-chase': 'lesson-6',
  'torque-production': 'lesson-6',
  'rotating-field': 'lesson-7',
  'three-phase-motor': 'lesson-8',
  'motor-magnetic-circuit': 'lesson-9',
  'back-emf-voltage-headroom': 'lesson-10',
  'motor-constants': 'lesson-11',
  rewinding: 'lesson-12',
  'motor-constant-km': 'lesson-13',
  'magnets-gap-steel': 'lesson-14',
  'peak-torque': 'lesson-15',
  'heat-path': 'lesson-16',
  'slots-poles': 'lesson-17',
  layouts: 'lesson-18',
  cogging: 'lesson-19',
  'speed-gear': 'lesson-20',
  losses: 'lesson-21',
  'gear-primer': 'gear-primer',
  'actuator-gearbox': 'actuator',
  'arm-joint': 'lesson-22',
};

export function tutorialsViewFromPathname(pathname: string): PublicTutorialsView | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/tutorials') return 'catalog';
  for (const [id, paths] of Object.entries(LESSON_PATHS)) {
    if (paths.includes(normalized)) return id as PublicLessonId;
  }
  return null;
}

export function pathForTutorialsView(view: PublicTutorialsView): string {
  if (view === 'catalog') return '/tutorials';
  return LESSON_PATHS[view][0];
}
