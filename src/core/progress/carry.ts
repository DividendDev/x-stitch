/**
 * Moving progress onto an edited version of a pattern. A finished stitch stays
 * finished only where the edited pattern asks for the same thread in the same
 * cell; anything else would claim stitches that are not on the fabric.
 */
import { paletteKey } from '../pattern/edits';
import { EMPTY, emptyProgress, type Pattern, type Progress } from '../pattern/model';

export interface Carried {
  progress: Progress;
  /** Finished stitches kept. */
  kept: number;
  /** Finished stitches no longer in the pattern (moved, recoloured or removed). */
  lost: number;
}

type Shape = Pick<
  Pattern,
  'id' | 'width' | 'height' | 'cells' | 'palette' | 'partials' | 'backstitches' | 'knots'
>;

export function carryProgress(
  before: Shape,
  progress: Progress | undefined,
  after: Shape,
  now = Date.now(),
): Carried {
  const out = emptyProgress(after);
  out.updatedAt = now;
  // Time already spent still counts in the stats.
  out.sessions = progress?.sessions ?? [];
  if (!progress) return { progress: out, kept: 0, lost: 0 };
  const doneBefore = progress.doneCount;
  const sameShape =
    before.width === after.width &&
    before.height === after.height &&
    progress.done.length === after.cells.length;
  if (!sameShape) return { progress: out, kept: 0, lost: doneBefore };

  const oldKeys = before.palette.map(paletteKey);
  const newIndex = new Map(after.palette.map((p, i) => [paletteKey(p), i]));
  let kept = 0;
  for (let i = 0; i < after.cells.length; i++) {
    if (!progress.done[i]) continue;
    const o = before.cells[i];
    const n = after.cells[i];
    if (o === EMPTY || n === EMPTY) continue;
    if (oldKeys[o] !== undefined && newIndex.get(oldKeys[o]) === n) {
      out.done[i] = 1;
      kept++;
    }
  }
  out.doneCount = kept;
  // Parked threads follow their colour if it is still in the pattern.
  out.parked = progress.parked.flatMap((m) => {
    const key = oldKeys[m.paletteIndex];
    const idx = key === undefined ? undefined : newIndex.get(key);
    return idx === undefined || m.x >= after.width || m.y >= after.height
      ? []
      : [{ ...m, paletteIndex: idx }];
  });
  return { progress: out, kept, lost: Math.max(0, doneBefore - kept) };
}
