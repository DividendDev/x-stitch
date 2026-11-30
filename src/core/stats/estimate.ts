/**
 * Rough cost and time for a pattern before it is started: every skein bought
 * new at one price, and stitching at a steady number of full crosses an hour.
 */
import { stitchCount } from '../pattern/stats';
import { shoppingList, type ThreadInput } from '../stash/stash';

export const DEFAULT_SKEIN_PRICE = 1.2;
export const DEFAULT_STITCHES_PER_HOUR = 80;

/**
 * Time for other stitch kinds, as a share of a full cross. A part stitch is
 * quicker but still needs placing; backstitch is per cell of line length; a
 * French knot takes longer than a cross.
 */
const PART_TIME = 0.6;
const BACK_TIME_PER_CELL = 0.5;
const KNOT_TIME = 1.5;

export interface Estimate {
  /** Distinct threads (a blend counts both of its threads). */
  threads: number;
  /** Whole skeins to buy, owning none. */
  skeins: number;
  cost: number;
  /** Full crosses. */
  crosses: number;
  /** Work in full-cross equivalents (crosses plus part stitches, lines and knots). */
  work: number;
  hours: number;
}

export function estimatePattern(
  pattern: ThreadInput,
  { skeinPrice, stitchesPerHour }: { skeinPrice: number; stitchesPerHour: number },
): Estimate {
  const list = shoppingList(pattern, new Map());
  const skeins = list.reduce((n, t) => n + t.need, 0);
  const crosses = stitchCount(pattern.cells);
  let lineCells = 0;
  for (const b of pattern.backstitches ?? []) lineCells += Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
  const work =
    crosses +
    (pattern.partials?.length ?? 0) * PART_TIME +
    lineCells * BACK_TIME_PER_CELL +
    (pattern.knots?.length ?? 0) * KNOT_TIME;
  return {
    threads: list.length,
    skeins,
    cost: skeins * Math.max(0, skeinPrice),
    crosses,
    work,
    hours: stitchesPerHour > 0 ? work / stitchesPerHour : 0,
  };
}

/** "about 6 hours", "about 120 hours". */
export function hoursText(hours: number): string {
  if (hours < 1) return 'under an hour';
  const h = hours < 10 ? Math.round(hours * 2) / 2 : Math.round(hours);
  return `about ${h.toLocaleString()} ${h === 1 ? 'hour' : 'hours'}`;
}

/** The same time spread over an hour a day: "3 days", "5 weeks", "7 months". */
export function hourADayText(hours: number): string {
  const days = Math.max(1, Math.ceil(hours));
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'}`;
  if (days < 90) return `${Math.round(days / 7)} weeks`;
  const months = Math.round(days / 30.4);
  if (months < 24) return `${months} months`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, '')} years`;
}
