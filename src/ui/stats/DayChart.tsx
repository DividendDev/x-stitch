import { useState } from 'react';
import { fmtDay, fmtInt, parseDay } from './format';

/**
 * Stitches per day, one bar per day, oldest first. Hover or tap a bar for its
 * value. An optional daily goal is drawn as a line across the plot.
 */
export function DayChart({
  days,
  title,
  goal = 0,
}: {
  days: { day: string; stitches: number }[];
  title: string;
  goal?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(0, goal, ...days.map((d) => d.stitches)));
  const total = days.reduce((t, d) => t + d.stitches, 0);
  const a = active === null ? null : days[active];

  return (
    <figure className="daychart" onPointerLeave={() => setActive(null)}>
      <figcaption>
        <span>{title}</span>
        <span className="muted">{fmtInt(total)}</span>
      </figcaption>
      <div className="daychart-plot">
        <span className="daychart-max">{max > 0 ? fmtInt(max) : ''}</span>
        {days.map((d, i) => (
          <button
            type="button"
            key={d.day}
            className={`daychart-col${active === i ? ' active' : ''}`}
            aria-label={`${fmtDay(d.day)}: ${fmtInt(d.stitches)} stitches`}
            onPointerEnter={() => setActive(i)}
            onPointerDown={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          >
            <span
              className="daychart-bar"
              style={{ height: max ? `${(100 * Math.max(0, d.stitches)) / max}%` : 0 }}
            />
          </button>
        ))}
        {goal > 0 && max > 0 && (
          <span className="daychart-goal" style={{ bottom: `${(100 * goal) / max}%` }}>
            <span>Goal {fmtInt(goal)}</span>
          </span>
        )}
        {a && active !== null && (
          <div className="daychart-tip" style={tipPosition(active, days.length)} role="status">
            <strong>{fmtInt(a.stitches)}</strong> {fmtDay(a.day)}
          </div>
        )}
      </div>
      <div className="daychart-axis" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.day}>
            {i === days.length - 1
              ? 'Today'
              : i % 2 === (days.length - 1) % 2
                ? ''
                : parseDay(d.day).getDate()}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Centre the tip over its bar, but keep it inside the plot at either end. */
function tipPosition(i: number, n: number) {
  if (i < 2) return { left: `${(i / n) * 100}%`, transform: 'none' };
  if (i > n - 3) return { right: `${((n - 1 - i) / n) * 100}%`, transform: 'none' };
  return { left: `${((i + 0.5) / n) * 100}%` };
}

function niceMax(v: number): number {
  if (v <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}
