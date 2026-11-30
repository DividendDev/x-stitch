import { threadKey, type Pattern, type RGBTuple, type ThreadRef } from '../pattern/model';
import {
  CM_PER_INCH,
  SKEIN_LENGTH_CM,
  SKEIN_STRANDS,
  countByColour,
  skeinsNeeded,
} from '../pattern/stats';

/** Threads the stitcher owns, keyed by threadKey ('DMC:310'). */
export interface StashItem {
  key: string;
  skeins: number;
  updatedAt: number;
}

export interface ThreadNeed {
  key: string;
  thread: ThreadRef;
  name: string;
  rgb: RGBTuple;
  /** Whole skeins the pattern needs. */
  need: number;
  /** Skeins owned. */
  have: number;
  /** Skeins still to buy. */
  buy: number;
}

/** The parts of a pattern that thread usage depends on. */
export type ThreadInput = Pick<
  Pattern,
  'palette' | 'cells' | 'fabricCount' | 'partials' | 'backstitches' | 'knots'
>;

/** A part stitch uses about half the thread of a full cross. */
const PART_STITCH = 0.5;
/** Thread per French knot, in cm of single strand (wraps, travel and tails). */
const KNOT_CM = 8;
/** Backstitch uses its length again on the back. */
const BACK_TRAVEL = 2.4;

/**
 * Skeins each thread in the pattern needs (fractional), summed across cross
 * stitches, part stitches, blends (one strand of each thread), backstitch
 * and knots.
 */
export function threadUsage(
  pattern: ThreadInput,
): Map<string, { thread: ThreadRef; name: string; rgb: RGBTuple; skeins: number }> {
  const { palette, fabricCount } = pattern;
  const out = new Map<string, { thread: ThreadRef; name: string; rgb: RGBTuple; skeins: number }>();
  const add = (thread: ThreadRef, name: string, rgb: RGBTuple, skeins: number) => {
    if (skeins <= 0) return;
    const key = threadKey(thread);
    const cur = out.get(key);
    if (cur) cur.skeins += skeins;
    else out.set(key, { thread, name, rgb, skeins });
  };

  const stitches = Float64Array.from(countByColour(pattern.cells, palette.length));
  for (const s of pattern.partials ?? [])
    if (s.palette < stitches.length) stitches[s.palette] += PART_STITCH;
  palette.forEach((e, i) => {
    if (e.blend) {
      const each = skeinsNeeded(stitches[i], fabricCount, 1);
      add(e.thread, e.name, e.rgb, each);
      add(e.blend.thread, e.blend.name, e.blend.rgb, each);
    } else add(e.thread, e.name, e.rgb, skeinsNeeded(stitches[i], fabricCount, e.strands ?? 2));
  });

  // Backstitch and knots: one strand.
  const strandCm = SKEIN_LENGTH_CM * SKEIN_STRANDS;
  const cell = CM_PER_INCH / fabricCount;
  const lineCm = new Float64Array(palette.length);
  for (const b of pattern.backstitches ?? [])
    if (b.palette < lineCm.length)
      lineCm[b.palette] += Math.hypot(b.x2 - b.x1, b.y2 - b.y1) * cell * BACK_TRAVEL;
  for (const k of pattern.knots ?? []) if (k.palette < lineCm.length) lineCm[k.palette] += KNOT_CM;
  palette.forEach((e, i) => add(e.thread, e.name, e.rgb, lineCm[i] / strandCm));
  return out;
}

/** What to buy for a pattern given the stash (skeins owned per thread key). */
export function shoppingList(
  pattern: ThreadInput,
  stash: ReadonlyMap<string, number>,
): ThreadNeed[] {
  return [...threadUsage(pattern)].map(([key, u]) => {
    const need = Math.max(1, Math.ceil(u.skeins - 1e-9));
    const have = stash.get(key) ?? 0;
    return {
      key,
      thread: u.thread,
      name: u.name,
      rgb: u.rgb,
      need,
      have,
      buy: Math.max(0, need - have),
    };
  });
}

/** Plain-text shopping list for copying or sharing. */
export function shoppingText(title: string, list: readonly ThreadNeed[]): string {
  const rows = list.filter((n) => n.buy > 0);
  if (!rows.length) return `${title}: nothing to buy.`;
  const code = (t: ThreadRef) => `${t.brand} ${t.code}`;
  return [
    `${title} – threads to buy`,
    ...rows.map((n) => `${n.buy} × ${code(n.thread)}  ${n.name}`),
  ].join('\n');
}
