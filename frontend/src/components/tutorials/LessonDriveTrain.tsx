/**
 * The drive train of a joint, seen from the side: battery, motor, gearbox and
 * the joint, in a row. Each shaft carries its torque and speed, and a dial
 * above it turns as the shaft does, slowed by the same amount on both sides so
 * the two can be compared by eye.
 */
import React from 'react';

export interface DriveTrainShaft {
  /** The shaft's speed in rpm; 0 holds its dial still. */
  speedRpm: number;
  torqueText: string;
  speedText: string;
}

export interface DriveTrainProps {
  ratio: number;
  batteryText: string;
  motor: DriveTrainShaft;
  joint: DriveTrainShaft;
  jointName: string;
  /** Heat made inside the motor, as a share of the most the drawing shows, with its label. */
  heat?: { share: number; text: string } | null;
  /** A verdict on the motor at this working point. */
  status?: { tone: 'ok' | 'danger'; text: string } | null;
  /** A line under the gearbox, such as what it does to the rotor's inertia. */
  gearNote?: string | null;
}

/** Real speeds are too fast to follow, so both dials are slowed by this much. */
export const DRIVE_TRAIN_SLOWDOWN = 20;

const usePrefersReducedMotion = (): boolean => {
  const [reduced, setReduced] = React.useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
};

/** A shaft seen end-on: a disc with one mark, turning at the shaft's slowed speed. */
function Dial({ cx, cy, r, speedRpm, still }: { cx: number; cy: number; r: number; speedRpm: number; still: boolean }) {
  const seconds = speedRpm > 0 ? (60 * DRIVE_TRAIN_SLOWDOWN) / speedRpm : 0;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} className="mc-train-dial" />
      {/* Keyed by its period, so a new speed starts a new turn. */}
      <g key={seconds.toFixed(3)}>
        <line x1={cx} y1={cy} x2={cx} y2={cy - r + 3} className="mc-train-dial-mark" />
        <circle cx={cx} cy={cy - r + 5} r={2.6} className="mc-train-dial-dot" />
        {seconds > 0 && !still ? (
          <animateTransform attributeName="transform" type="rotate" from={`0 ${cx} ${cy}`} to={`360 ${cx} ${cy}`}
            dur={`${seconds.toFixed(3)}s`} repeatCount="indefinite" />
        ) : null}
      </g>
      <circle cx={cx} cy={cy} r={2.4} className="mc-train-dial-hub" />
    </g>
  );
}

export function LessonDriveTrain({ ratio, batteryText, motor, joint, jointName, heat, status, gearNote }: DriveTrainProps) {
  const still = usePrefersReducedMotion();
  const axis = 150;
  const heatShare = heat ? Math.min(1, Math.max(0, heat.share)) : 0;
  const turning = motor.speedRpm > 0 || joint.speedRpm > 0;
  return (
    <svg className="mc-train" viewBox="0 0 640 300" role="img"
      aria-label={`Battery, motor, ${ratio} to 1 gearbox and ${jointName}. Motor shaft: ${motor.torqueText} at ${motor.speedText}. ${jointName}: ${joint.torqueText} at ${joint.speedText}.`}>
      {/* Battery and its two wires to the motor. */}
      <rect x={18} y={axis - 34} width={62} height={68} rx={8} className="mc-train-battery" />
      <rect x={38} y={axis - 41} width={22} height={8} rx={2} className="mc-train-battery" />
      <text x={49} y={axis + 5} textAnchor="middle" className="mc-train-part is-light">{batteryText}</text>
      <text x={49} y={axis + 54} textAnchor="middle" className="mc-train-name">Battery</text>
      <path d={`M 80 ${axis - 12} H 128 M 80 ${axis + 12} H 128`} className="mc-train-wire" />

      {/* Motor: the steel can, with the copper showing at both ends. */}
      <rect x={128} y={axis - 52} width={18} height={104} rx={5} className="mc-train-copper" />
      <rect x={236} y={axis - 52} width={18} height={104} rx={5} className="mc-train-copper" />
      <rect x={140} y={axis - 60} width={102} height={120} rx={10} className={`mc-train-motor${status?.tone === 'danger' ? ' is-danger' : ''}`} />
      {heat ? <rect x={140} y={axis - 60} width={102} height={120} rx={10} className="mc-train-heat" style={{ opacity: 0.12 + heatShare * 0.78 }} /> : null}
      <text x={191} y={axis + 5} textAnchor="middle" className="mc-train-part">Motor</text>
      {heat ? <text x={191} y={axis + 82} textAnchor="middle" className="mc-train-heat-text">{heat.text}</text> : null}
      {status ? (
        <text x={191} y={axis + (heat ? 100 : 82)} textAnchor="middle" className={`mc-train-status is-${status.tone}`}>{status.text}</text>
      ) : null}

      {/* The motor's thin, fast shaft. */}
      <rect x={254} y={axis - 4} width={82} height={8} className="mc-train-shaft" />
      <Dial cx={295} cy={axis - 62} r={20} speedRpm={motor.speedRpm} still={still} />
      <line x1={295} y1={axis - 42} x2={295} y2={axis - 4} className="mc-train-leader" />
      <text x={295} y={axis - 108} textAnchor="middle" className="mc-train-value">{motor.torqueText}</text>
      <text x={295} y={axis - 92} textAnchor="middle" className="mc-train-speed">{motor.speedText}</text>

      {/* Gearbox: a small gear driving a large one. A sketch of the idea, not of the ratio's true sizes. */}
      <rect x={336} y={axis - 66} width={104} height={132} rx={12} className="mc-train-gearbox" />
      <circle cx={362} cy={axis} r={11} className="mc-train-gear" />
      <circle cx={402} cy={axis} r={29} className="mc-train-gear" />
      <text x={388} y={axis - 44} textAnchor="middle" className="mc-train-ratio">{ratio}:1</text>
      <text x={388} y={axis + 86} textAnchor="middle" className="mc-train-name">Gearbox</text>
      {gearNote ? <text x={388} y={axis + 104} textAnchor="middle" className="mc-train-note">{gearNote}</text> : null}

      {/* The joint's thick, slow shaft. */}
      <rect x={440} y={axis - 10} width={96} height={20} className="mc-train-shaft" />
      <Dial cx={488} cy={axis - 62} r={20} speedRpm={joint.speedRpm} still={still} />
      <line x1={488} y1={axis - 42} x2={488} y2={axis - 10} className="mc-train-leader" />
      <text x={488} y={axis - 108} textAnchor="middle" className="mc-train-value">{joint.torqueText}</text>
      <text x={488} y={axis - 92} textAnchor="middle" className="mc-train-speed">{joint.speedText}</text>

      {/* The joint: the flange the leg bolts to. */}
      <rect x={536} y={axis - 46} width={22} height={92} rx={5} className="mc-train-joint" />
      <rect x={558} y={axis - 20} width={62} height={40} rx={8} className="mc-train-joint" />
      <text x={578} y={axis + 68} textAnchor="middle" className="mc-train-name">{jointName}</text>

      <text x={320} y={288} textAnchor="middle" className="mc-train-note">
        {turning
          ? still ? 'Each dial is its shaft seen end-on.' : `Each dial is its shaft seen end-on, slowed ${DRIVE_TRAIN_SLOWDOWN} times.`
          : 'Each dial is its shaft seen end-on. Nothing turns: the load is held still.'}
      </text>
    </svg>
  );
}
