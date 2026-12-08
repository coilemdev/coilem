import React from 'react';

/** Number formats, tiles, bars and readouts shared by the motor-constants lessons. */

export const fmtVolts = (value: number) => `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} V`;
export const fmtRpm = (value: number) => `${Math.round(value).toLocaleString()} rpm`;
export const fmtTorque = (value: number) => `${value.toFixed(value < 0.1 ? 3 : 2)} N·m`;
export const fmtKt = (value: number) => `${value.toFixed(value < 0.02 ? 4 : 3)} N·m/A`;
export const fmtKv = (value: number) => `${value >= 1000 ? Math.round(value).toLocaleString() : value.toFixed(1)} rpm/V`;
export const fmtWatts = (value: number) => `${Math.round(value).toLocaleString()} W`;
export const fmtAmps = (value: number) => `${value.toFixed(1)} A`;
export const PENDING = '—';

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'danger' }) {
  return (
    <div className={`mc-stat${tone ? ` is-${tone}` : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function Bar({ label, value, max, text, tone }: { label: string; value: number; max: number; text: string; tone: 'in' | 'out' | 'ok' | 'danger' }) {
  return (
    <div className="mc-bar">
      <span>{label}</span>
      <div className="mc-bar-track"><i className={`is-${tone}`} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div>
      <strong>{text}</strong>
    </div>
  );
}

/** One measurement with the sum that produced it underneath. */
export function Readout({ label, value, formula }: { label: string; value: string | null; formula?: string | null }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value ?? PENDING}</dd>
      {value !== null && formula ? <dd className="mc-formula">{formula}</dd> : null}
    </div>
  );
}
