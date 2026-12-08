import { fittedLossWPerKg, type CoreLossTable } from './customSteel';

const WIDTH = 360;
const HEIGHT = 200;
const PAD = { left: 44, right: 12, top: 10, bottom: 30 };
// Up to six frequencies keep their own color; more share the last one (the legend says so).
const COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#f472b6', '#fbbf24', '#94a3b8'];

/**
 * Measured points against the fitted loss model, one line per frequency, on log axes.
 * Shows what the import fitted and how far the table reaches.
 */
export function CoreLossFitChart({ table }: { table: CoreLossTable }) {
  const frequencies = [...new Set(table.points.map(([f]) => f))].sort((a, b) => a - b);
  const bMax = Math.max(...table.points.map(([, b]) => b));
  const bMin = Math.min(...table.points.map(([, b]) => b));
  const losses = table.points.map(([, , p]) => p);
  const lo = Math.log10(Math.min(...losses) * 0.8);
  const hi = Math.log10(Math.max(...losses) * 1.25);
  const x = (b: number) => PAD.left + ((b - bMin) / Math.max(bMax - bMin, 1e-9)) * (WIDTH - PAD.left - PAD.right);
  const y = (p: number) => PAD.top + (1 - (Math.log10(p) - lo) / Math.max(hi - lo, 1e-9)) * (HEIGHT - PAD.top - PAD.bottom);
  const color = (index: number) => COLORS[Math.min(index, COLORS.length - 1)];
  const ticks = [];
  for (let decade = Math.ceil(lo); decade <= Math.floor(hi); decade += 1) ticks.push(10 ** decade);
  return (
    <figure className="core-loss-fit">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Measured loss and fitted model, ${frequencies.length} frequencies`}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="core-loss-grid" />
            <text x={PAD.left - 6} y={y(tick) + 3} textAnchor="end" className="core-loss-axis">{tick >= 1 ? tick : tick.toPrecision(1)}</text>
          </g>
        ))}
        {[bMin, (bMin + bMax) / 2, bMax].map((b) => (
          <text key={b} x={x(b)} y={HEIGHT - 12} textAnchor="middle" className="core-loss-axis">{b.toFixed(2)}</text>
        ))}
        <text x={(PAD.left + WIDTH - PAD.right) / 2} y={HEIGHT - 1} textAnchor="middle" className="core-loss-axis">peak B (T)</text>
        {frequencies.map((frequency, index) => {
          const steps = Array.from({ length: 41 }, (_, step) => bMin + ((bMax - bMin) * step) / 40);
          const path = steps.map((b, step) => `${step ? 'L' : 'M'}${x(b).toFixed(1)},${y(fittedLossWPerKg(table, frequency, b)).toFixed(1)}`).join('');
          return (
            <g key={frequency}>
              <path d={path} fill="none" stroke={color(index)} strokeWidth={2}>
                <title>{`${frequency} Hz, fitted`}</title>
              </path>
              {table.points.filter(([f]) => f === frequency).map(([, b, p]) => (
                <circle key={b} cx={x(b)} cy={y(p)} r={4} fill={color(index)} stroke="var(--bg-surface, #11141b)" strokeWidth={2}>
                  <title>{`${frequency} Hz, ${b} T: measured ${p} W/kg, fitted ${fittedLossWPerKg(table, frequency, b).toPrecision(3)} W/kg`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption>
        W/kg, log scale. Dots measured, lines fitted:{' '}
        {frequencies.slice(0, COLORS.length - 1).map((frequency, index) => (
          <span key={frequency} className="core-loss-key"><i style={{ background: color(index) }} />{frequency} Hz </span>
        ))}
        {frequencies.length >= COLORS.length && (
          <span className="core-loss-key"><i style={{ background: color(COLORS.length - 1) }} />
            {frequencies.length === COLORS.length ? `${frequencies[frequencies.length - 1]} Hz` : `${frequencies[COLORS.length - 1]}–${frequencies[frequencies.length - 1]} Hz`}</span>
        )}
      </figcaption>
    </figure>
  );
}
