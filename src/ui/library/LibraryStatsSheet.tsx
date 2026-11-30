import { useMemo } from 'react';
import type { Session } from '../../core/stats/sessions';
import { libraryStats } from '../../core/stats/stats';
import { useSetting } from '../app/settings';
import { Sheet } from '../components/Sheet';
import { DayChart } from '../stats/DayChart';
import { fmtDay, fmtDuration, fmtInt, goalText } from '../stats/format';
import { StatTile } from '../stats/StatTile';

export function LibraryStatsSheet({
  patterns,
  onClose,
}: {
  patterns: { total: number; done: number; sessions: readonly Session[] }[];
  onClose(): void;
}) {
  const [goal] = useSetting<number>('dailyGoal', 0);
  const s = useMemo(() => libraryStats({ patterns }, Date.now(), 14, goal), [patterns, goal]);
  return (
    <Sheet title="Stats" onClose={onClose}>
      <div className="stat-grid">
        <StatTile label="Stitched" value={fmtInt(s.stitches.done)} sub="all patterns" />
        <StatTile label="This week" value={fmtInt(s.stitches.thisWeek)} />
        <StatTile
          label="Today"
          value={fmtInt(s.stitches.today)}
          sub={s.goal ? goalText(s.goal.today, s.goal.target) : undefined}
        />
        <StatTile
          label="Time stitched"
          value={fmtDuration(s.time.activeMs)}
          sub={`${s.time.sessions} session${s.time.sessions === 1 ? '' : 's'}`}
        />
        <StatTile
          label="Pace"
          value={s.time.perHour === null ? '—' : `~${fmtInt(s.time.perHour)} / h`}
          sub={s.time.perHour === null ? 'not enough data' : 'all time'}
        />
        <StatTile
          label="Streak"
          value={`${s.streak} day${s.streak === 1 ? '' : 's'}`}
          sub={s.goal ? `meeting the goal · ${s.goal.daysMet} of last 14` : undefined}
        />
        <StatTile
          label="Best day"
          value={s.best ? fmtInt(s.best.stitches) : '—'}
          sub={s.best ? fmtDay(s.best.day) : undefined}
        />
        <StatTile
          label="Patterns"
          value={`${s.patterns.finished} / ${s.patterns.total}`}
          sub={`finished · ${s.patterns.inProgress} in progress`}
        />
      </div>
      <DayChart days={s.days} title="Last 14 days" goal={goal} />
    </Sheet>
  );
}
