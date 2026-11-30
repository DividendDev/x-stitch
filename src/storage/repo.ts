import { db } from './db';
import { emptyProgress, type Pattern, type Progress } from '../core/pattern/model';

export function newId(): string {
  return crypto.randomUUID();
}

export async function savePattern(pattern: Pattern): Promise<void> {
  await db.transaction('rw', db.patterns, db.progress, async () => {
    await db.patterns.put(pattern);
    const existing = await db.progress.get(pattern.id);
    if (!existing || existing.done.length !== pattern.width * pattern.height) {
      await db.progress.put(emptyProgress(pattern));
    }
  });
}

export function getPattern(id: string): Promise<Pattern | undefined> {
  return db.patterns.get(id);
}

export async function getProgress(pattern: Pattern): Promise<Progress> {
  const p = await db.progress.get(pattern.id);
  return p && p.done.length === pattern.width * pattern.height ? p : emptyProgress(pattern);
}

export function saveProgress(progress: Progress): Promise<unknown> {
  return db.progress.put(progress);
}

export async function listPatterns(): Promise<{ pattern: Pattern; progress?: Progress }[]> {
  const [patterns, progress] = await Promise.all([
    db.patterns.orderBy('updatedAt').reverse().toArray(),
    db.progress.toArray(),
  ]);
  const byId = new Map(progress.map((p) => [p.patternId, p]));
  return patterns.map((pattern) => ({ pattern, progress: byId.get(pattern.id) }));
}

export async function deletePattern(id: string): Promise<void> {
  await db.transaction('rw', db.patterns, db.progress, async () => {
    await db.patterns.delete(id);
    await db.progress.delete(id);
  });
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export function setSetting(key: string, value: unknown): Promise<unknown> {
  return db.settings.put({ key, value });
}
