import type { ThreadChartData } from '../palette/charts';
import type { Pattern, Progress, Tombstone } from '../pattern/model';
import type { StashItem } from '../stash/stash';

/** Everything that syncs or backs up. Photos are generic so device Blobs and encoded copies both work. */
export interface Content<P extends PhotoLike = PhotoLike> {
  patterns: Pattern[];
  progress: Progress[];
  threadCharts: ThreadChartData[];
  stash: StashItem[];
  photos: P[];
  deleted: Tombstone[];
}

export interface PhotoLike {
  id: string;
  patternId: string;
}

export const tombKey = {
  pattern: (id: string) => `pattern:${id}`,
  photo: (id: string) => `photo:${id}`,
  chart: (id: string) => `chart:${id}`,
};

function newest<T>(a: T | undefined, b: T | undefined, time: (t: T) => number): T | undefined {
  if (!a) return b;
  if (!b) return a;
  return time(b) > time(a) ? b : a;
}

function byKey<T>(items: T[], key: (t: T) => string): Map<string, T> {
  return new Map(items.map((t) => [key(t), t]));
}

/**
 * Merge two copies of the library. Per record the newer copy wins (by
 * updatedAt), so merging never discards newer stitching. A deletion wins over
 * a record last changed before it was deleted; a record edited after its
 * deletion survives.
 */
export function mergeContent<P extends PhotoLike>(a: Content<P>, b: Content<P>): Content<P> {
  const tombs = new Map<string, Tombstone>();
  for (const t of [...a.deleted, ...b.deleted]) {
    const cur = tombs.get(t.key);
    if (!cur || t.deletedAt > cur.deletedAt) tombs.set(t.key, t);
  }
  const deletedAt = (k: string) => tombs.get(k)?.deletedAt ?? -Infinity;

  const patterns: Pattern[] = [];
  const pa = byKey(a.patterns, (p) => p.id);
  const pb = byKey(b.patterns, (p) => p.id);
  for (const id of new Set([...pa.keys(), ...pb.keys()])) {
    const p = newest(pa.get(id), pb.get(id), (x) => x.updatedAt)!;
    if (p.updatedAt > deletedAt(tombKey.pattern(id))) {
      patterns.push(p);
      tombs.delete(tombKey.pattern(id));
    }
  }
  const live = byKey(patterns, (p) => p.id);

  const progress: Progress[] = [];
  const ga = byKey(a.progress, (p) => p.patternId);
  const gb = byKey(b.progress, (p) => p.patternId);
  for (const [id, pattern] of live) {
    const n = pattern.width * pattern.height;
    const fits = (g: Progress | undefined) => (g && g.done.length === n ? g : undefined);
    const g = newest(fits(ga.get(id)), fits(gb.get(id)), (x) => x.updatedAt);
    if (g) progress.push(g);
  }

  const threadCharts: ThreadChartData[] = [];
  const ca = byKey(a.threadCharts, (c) => c.id);
  const cb = byKey(b.threadCharts, (c) => c.id);
  for (const id of new Set([...ca.keys(), ...cb.keys()])) {
    const c = newest(ca.get(id), cb.get(id), (x) => x.updatedAt)!;
    if (c.updatedAt > deletedAt(tombKey.chart(id))) {
      threadCharts.push(c);
      tombs.delete(tombKey.chart(id));
    }
  }

  const sa = byKey(a.stash, (s) => s.key);
  const sb = byKey(b.stash, (s) => s.key);
  const stash = [...new Set([...sa.keys(), ...sb.keys()])].map((k) =>
    newest(sa.get(k), sb.get(k), (x) => x.updatedAt)!,
  );

  const photos: P[] = [];
  const seen = new Set<string>();
  for (const ph of [...a.photos, ...b.photos]) {
    if (seen.has(ph.id)) continue;
    seen.add(ph.id);
    if (live.has(ph.patternId) && !tombs.has(tombKey.photo(ph.id))) photos.push(ph);
  }

  return { patterns, progress, threadCharts, stash, photos, deleted: [...tombs.values()] };
}

export interface ContentDiff {
  patterns: Pattern[];
  progress: Progress[];
  threadCharts: ThreadChartData[];
  stash: StashItem[];
  /** Photo ids present in the merge but not in the base. */
  photoIds: string[];
  deleted: Tombstone[];
  removePatterns: string[];
  removePhotos: string[];
  removeCharts: string[];
}

/** What must change in `base` to make it equal `merged`. */
export function diffContent<P extends PhotoLike>(
  base: Content<P>,
  merged: Content<P>,
): ContentDiff {
  const changed = <T>(from: T[], to: T[], key: (t: T) => string, time: (t: T) => number) => {
    const m = byKey(from, key);
    return to.filter((t) => {
      const cur = m.get(key(t));
      return !cur || time(cur) !== time(t);
    });
  };
  const removed = <T>(from: T[], to: T[], key: (t: T) => string) => {
    const keep = new Set(to.map(key));
    return from.map(key).filter((k) => !keep.has(k));
  };
  const baseTombs = byKey(base.deleted, (t) => t.key);
  return {
    patterns: changed(
      base.patterns,
      merged.patterns,
      (p) => p.id,
      (p) => p.updatedAt,
    ),
    progress: changed(
      base.progress,
      merged.progress,
      (p) => p.patternId,
      (p) => p.updatedAt,
    ),
    threadCharts: changed(
      base.threadCharts,
      merged.threadCharts,
      (c) => c.id,
      (c) => c.updatedAt,
    ),
    stash: changed(
      base.stash,
      merged.stash,
      (s) => s.key,
      (s) => s.updatedAt,
    ),
    photoIds: removed(merged.photos, base.photos, (p) => p.id),
    deleted: merged.deleted.filter((t) => baseTombs.get(t.key)?.deletedAt !== t.deletedAt),
    removePatterns: removed(base.patterns, merged.patterns, (p) => p.id),
    removePhotos: removed(base.photos, merged.photos, (p) => p.id),
    removeCharts: removed(base.threadCharts, merged.threadCharts, (c) => c.id),
  };
}

export function isEmptyDiff(d: ContentDiff): boolean {
  return Object.values(d).every((v) => v.length === 0);
}
