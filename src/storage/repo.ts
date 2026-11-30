import { db } from './db';
import type { StashItem } from '../core/stash/stash';
import {
  emptyProgress,
  normalizeProgress,
  progressFits,
  type Pattern,
  type Progress,
} from '../core/pattern/model';
import type { Content } from '../core/backup/merge';
import { tombKey } from '../core/backup/merge';
import type { ProgressPhoto } from '../core/pattern/model';
import type { Session } from '../core/stats/sessions';

export function newId(): string {
  return crypto.randomUUID();
}

/** Notifies listeners (e.g. sync) that local data changed. */
const listeners = new Set<() => void>();
export function onLocalChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function localChanged() {
  for (const fn of listeners) fn();
}

export async function savePattern(pattern: Pattern): Promise<void> {
  await db.transaction('rw', db.patterns, db.progress, db.deleted, async () => {
    await db.patterns.put(pattern);
    await db.deleted.delete(tombKey.pattern(pattern.id));
    const existing = await db.progress.get(pattern.id);
    if (!existing || !progressFits(existing, pattern)) {
      await db.progress.put(emptyProgress(pattern));
    }
  });
  localChanged();
}

export function getPattern(id: string): Promise<Pattern | undefined> {
  return db.patterns.get(id);
}

export async function getProgress(pattern: Pattern): Promise<Progress> {
  const p = await db.progress.get(pattern.id);
  return p && progressFits(p, pattern) ? normalizeProgress(p, pattern) : emptyProgress(pattern);
}

export async function saveProgress(progress: Progress): Promise<unknown> {
  const r = await db.progress.put(progress);
  localChanged();
  return r;
}

export function listStash(): Promise<StashItem[]> {
  return db.stash.toArray();
}

/** Set skeins owned for each thread key (0 keeps a record so sync spreads the change). */
export async function putStash(items: { key: string; skeins: number }[], now = Date.now()) {
  await db.stash.bulkPut(
    items.map((i) => ({ ...i, skeins: Math.max(0, i.skeins), updatedAt: now })),
  );
  localChanged();
}

/** Serialised undo history for a pattern (see core/progress/tracker encodeHistory). */
export async function getHistory(patternId: string): Promise<string | null> {
  return (await db.history.get(patternId))?.data ?? null;
}

export function saveHistory(patternId: string, data: string): Promise<unknown> {
  return db.history.put({ patternId, data, updatedAt: Date.now() });
}

/** Stitching sessions of every pattern except one (e.g. the one open, whose sessions are live). */
export async function sessionsExcept(patternId: string): Promise<Session[]> {
  const all = await db.progress.toArray();
  return all.filter((p) => p.patternId !== patternId).flatMap((p) => p.sessions ?? []);
}

export async function listPatterns(): Promise<{ pattern: Pattern; progress?: Progress }[]> {
  const [patterns, progress] = await Promise.all([
    db.patterns.orderBy('updatedAt').reverse().toArray(),
    db.progress.toArray(),
  ]);
  const byId = new Map(progress.map((p) => [p.patternId, p]));
  return patterns.map((pattern) => ({ pattern, progress: byId.get(pattern.id) }));
}

export async function deletePattern(id: string, now = Date.now()): Promise<void> {
  await db.transaction(
    'rw',
    [db.patterns, db.progress, db.history, db.photos, db.deleted],
    async () => {
      const photos = await db.photos.where('patternId').equals(id).primaryKeys();
      await db.patterns.delete(id);
      await db.progress.delete(id);
      await db.history.delete(id);
      await db.photos.bulkDelete(photos);
      await db.deleted.bulkPut([
        { key: tombKey.pattern(id), deletedAt: now },
        ...photos.map((p) => ({ key: tombKey.photo(p), deletedAt: now })),
      ]);
    },
  );
  localChanged();
}

/** Progress photos of a pattern, oldest first (not the picture it was made from). */
export async function listPhotos(patternId: string): Promise<ProgressPhoto[]> {
  const all = await db.photos.where('patternId').equals(patternId).sortBy('takenAt');
  return all.filter((p) => p.role !== 'source');
}

/** The picture a pattern was made from, if it was kept. */
export async function getSourceImage(patternId: string): Promise<ProgressPhoto | undefined> {
  const all = await db.photos.where('patternId').equals(patternId).sortBy('takenAt');
  return all.filter((p) => p.role === 'source').pop();
}

/**
 * Save a pattern from the converter, with its picture (null: keep the one
 * stored) and, when replacing an existing pattern, its carried-over progress.
 * Undo history is dropped on replace: its stitch indices may no longer match.
 */
export async function saveConverted(
  pattern: Pattern,
  source: { data: Blob; type: string } | null,
  progress?: Progress,
  now = Date.now(),
): Promise<void> {
  await db.transaction(
    'rw',
    [db.patterns, db.progress, db.history, db.photos, db.deleted],
    async () => {
      await db.patterns.put(pattern);
      await db.deleted.delete(tombKey.pattern(pattern.id));
      if (progress) {
        await db.progress.put(progress);
        await db.history.delete(pattern.id);
      } else {
        const existing = await db.progress.get(pattern.id);
        if (!existing || !progressFits(existing, pattern))
          await db.progress.put(emptyProgress(pattern));
      }
      if (source) {
        const old = (await db.photos.where('patternId').equals(pattern.id).toArray()).filter(
          (p) => p.role === 'source',
        );
        await db.photos.bulkDelete(old.map((p) => p.id));
        await db.deleted.bulkPut(old.map((p) => ({ key: tombKey.photo(p.id), deletedAt: now })));
        await db.photos.put({
          id: newId(),
          patternId: pattern.id,
          takenAt: now,
          percent: 0,
          type: source.type,
          data: source.data,
          role: 'source',
        });
      }
    },
  );
  localChanged();
}

export async function addPhoto(photo: ProgressPhoto): Promise<void> {
  await db.photos.put(photo);
  localChanged();
}

export async function deletePhoto(id: string, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.photos, db.deleted, async () => {
    await db.photos.delete(id);
    await db.deleted.put({ key: tombKey.photo(id), deletedAt: now });
  });
  localChanged();
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export function setSetting(key: string, value: unknown): Promise<unknown> {
  return db.settings.put({ key, value });
}

/** Everything that backs up and syncs, as stored on this device. */
export async function loadContent(): Promise<Content<ProgressPhoto>> {
  const [patterns, progress, threadCharts, stash, photos, deleted] = await Promise.all([
    db.patterns.toArray(),
    db.progress.toArray(),
    db.threadCharts.toArray(),
    db.stash.toArray(),
    db.photos.toArray(),
    db.deleted.toArray(),
  ]);
  return { patterns, progress, threadCharts, stash, photos, deleted };
}
