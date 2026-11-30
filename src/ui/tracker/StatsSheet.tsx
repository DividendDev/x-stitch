import { useEffect, useMemo, useState } from 'react';
import type { Pattern } from '../../core/pattern/model';
import type { ProgressState } from '../../core/progress/tracker';
import { stitchesByDay, type Session } from '../../core/stats/sessions';
import { sessionsExcept } from '../../storage/repo';
import { useSetting } from '../app/settings';
import { patternStats } from '../../core/stats/stats';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { DayChart } from '../stats/DayChart';
import { fmtDate, fmtDuration, fmtInt, fmtMetres, fmtSkeins, goalText } from '../stats/format';
import { PhotoStrip } from '../stats/PhotoStrip';
import { StatTile } from '../stats/StatTile';

export function StatsSheet({
  pattern,
  state,
  sessions,
  onClose,
  onShoppingList,
}: {
  pattern: Pattern;
  state: ProgressState;
  sessions: readonly Session[];
  onClose(): void;
  onShoppingList?(): void;
}) {
  const s = useMemo(
    () =>
      patternStats(
        {
          totalByColour: state.crossTotalByColour,
          doneByColour: state.crossDoneByColour,
          fabricCount: pattern.fabricCount,
          sessions,
        },
        Date.now(),
      ),
    [pattern, state, sessions],
  );
  const pace = s.time.recentPerHour ?? s.time.perHour;
  const [goal] = useSetting<number>('dailyGoal', 0);
  // The goal is library-wide: today across every pattern, this one's sessions live.
  const [others, setOthers] = useState<Session[] | null>(null);
  useEffect(() => {
    if (goal > 0) void sessionsExcept(pattern.id).then(setOthers);
  }, [goal, pattern.id]);
  const todayAll = others
    ? (stitchesByDay([...others, ...sessions], 1, Date.now())[0]?.stitches ?? 0)
    : null;
  const pct = s.stitches.percent;

  return (
    <Sheet title="Stats" onClose={onClose}>
      <div className="stats-hero">
        <span className="stats-hero-value">{pct > 0 && pct < 0.1 ? '<0.1' : pct.toFixed(1)}%</span>
        <span className="muted">
          {fmtInt(s.stitches.done)} of {fmtInt(s.stitches.total)} stitches
        </span>
        <div className="bar">
          <span style={{ width: `${pct}%`, background: 'var(--sage)' }} />
        </div>
      </div>

      <div className="stat-grid">
        <StatTile label="Stitched" value={fmtInt(s.stitches.done)} />
        <StatTile label="Remaining" value={fmtInt(s.stitches.remaining)} />
        {state.backTotal > 0 && (
          <StatTile
            label="Backstitch"
            value={`${fmtInt(state.backDoneCount)} / ${fmtInt(state.backTotal)}`}
            sub="lines"
          />
        )}
        {state.knotTotal > 0 && (
          <StatTile
            label="Knots"
            value={`${fmtInt(state.knotDoneCount)} / ${fmtInt(state.knotTotal)}`}
          />
        )}
        <StatTile
          label="Colours to do"
          value={fmtInt(s.colours.remaining)}
          sub={`of ${s.colours.total} · ${s.colours.complete} done · ${s.colours.started} started`}
        />
        <StatTile
          label="Thread left"
          value={fmtMetres(s.metres.remaining)}
          sub={`${fmtSkeins(s.skeins.remaining)} skeins · ${fmtMetres(s.metres.used)} used`}
        />
        <StatTile
          label="Thread total"
          value={fmtMetres(s.metres.total)}
          sub={`${fmtSkeins(s.skeins.total)} skeins · 2 strands`}
        />
        <StatTile
          label="Pace"
          value={pace === null ? '—' : `~${fmtInt(pace)} / h`}
          sub={
            pace === null
              ? 'not enough data'
              : s.time.recentPerHour !== null
                ? 'last 7 days'
                : 'all time'
          }
        />
        <StatTile
          label="Time stitched"
          value={fmtDuration(s.time.activeMs)}
          sub={`${s.time.sessions} session${s.time.sessions === 1 ? '' : 's'}`}
        />
        <StatTile
          label="Time to finish"
          value={
            s.stitches.remaining === 0
              ? 'Done'
              : s.time.etaMs === null
                ? '—'
                : `~${fmtDuration(s.time.etaMs)}`
          }
          sub={
            s.time.etaDays !== null
              ? `~${s.time.etaDays} stitching day${s.time.etaDays === 1 ? '' : 's'} at ${fmtInt(s.time.perDay ?? 0)}/day`
              : undefined
          }
        />
        <StatTile
          label="Today"
          value={fmtInt(s.time.today)}
          sub={
            goal > 0 && todayAll !== null
              ? `${todayAll === s.time.today ? '' : `${fmtInt(todayAll)} in all · `}${goalText(todayAll, goal)}`
              : undefined
          }
        />
      </div>

      <DayChart days={s.days} title="Last 14 days" />

      <PhotoStrip patternId={pattern.id} percent={state.percent()} />

      {s.time.firstAt !== null && s.time.lastAt !== null && (
        <p className="stats-foot muted">
          Started {fmtDate(s.time.firstAt)} · last stitched {fmtDate(s.time.lastAt)}
        </p>
      )}
      {onShoppingList && (
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onShoppingList}>
            <Icon name="cart" size={20} /> Shopping list
          </button>
        </div>
      )}
    </Sheet>
  );
}
