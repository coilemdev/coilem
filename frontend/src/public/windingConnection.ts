/**
 * Wye or delta: how the three phase windings connect to the drive.
 *
 * coilEM enters, solves and stores currents and voltages per winding. The
 * connection only changes what the drive's terminals see, so every terminal
 * value is a winding value times one of these factors. Mirrors
 * backend/models/performance.py DriveLimits (peak_winding_current_A,
 * winding_voltage_limit_peak_V).
 */

export type WindingConnection = 'wye' | 'delta';

export const CONNECTION_HINT =
  'How the three phase windings connect to the drive. Wye: line current = winding current and line voltage = √3 × winding voltage. '
  + 'Delta: line current = √3 × winding current and line voltage = winding voltage. '
  + 'Currents you enter and the field solve are per winding; drive limits are the drive’s line currents. '
  + 'A delta can carry a current that circulates inside it from 3rd-harmonic back-EMF; coilEM does not include it yet.';

/** The hint on the current input of a delta design, in Design and in Solve. */
export const DELTA_WINDING_CURRENT_HINT = 'The current in each delta winding. The drive’s line current is √3 times this.';

export function windingConnection(config: { winding: { connection?: WindingConnection | null } }): WindingConnection {
  return config.winding.connection === 'delta' ? 'delta' : 'wye';
}

/** Line (terminal) current per ampere of winding current. */
export function lineCurrentPerWinding(connection: WindingConnection): number {
  return connection === 'delta' ? Math.sqrt(3) : 1;
}

/** Line-to-line voltage per volt of winding (phase) voltage, for balanced sinusoidal quantities. */
export function lineVoltagePerWinding(connection: WindingConnection): number {
  return connection === 'delta' ? 1 : Math.sqrt(3);
}

/** Resistance measured between two terminals, from one winding's resistance. */
export function terminalResistanceOhm(windingOhm: number, connection: WindingConnection): number {
  // Wye: two windings in series. Delta: one winding in parallel with the other two in series.
  return connection === 'delta' ? (2 / 3) * windingOhm : 2 * windingOhm;
}

/** A run's connection, as its solve metadata records it: only a delta is written down. */
export function runConnection(result: { solve_metadata?: { phase_connection?: string | null } | null }): WindingConnection {
  return result.solve_metadata?.phase_connection === 'delta' ? 'delta' : 'wye';
}
