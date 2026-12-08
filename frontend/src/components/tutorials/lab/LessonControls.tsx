import React from 'react';

/** Small controls the primer-style lessons share: a labeled slider and a readout list. */

export const verdict = (correct: boolean) => (correct ? 'You predicted it.' : 'Not what you predicted.');

export function Slider({ label, value, unit, min, max, step, onChange, digits = 1 }: {
  label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (value: number) => void; digits?: number;
}) {
  return (
    <label className="learning-slider">
      <span><strong>{label}</strong><em>{value.toFixed(digits)} {unit}</em></span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.currentTarget.value))} />
    </label>
  );
}

export function Readout({ rows }: { rows: ReadonlyArray<{ label: string; value: string; result?: boolean }> }) {
  return (
    <dl className="units-primer-readout">
      {rows.map((row) => (
        <React.Fragment key={row.label}>
          <dt>{row.label}</dt>
          <dd className={row.result ? 'is-result' : undefined}>{row.value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
