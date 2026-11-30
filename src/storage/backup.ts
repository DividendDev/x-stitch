import { base64ToBytes, bytesToBase64, decodeBackup, encodeBackup } from '../core/backup/codec';
import type { EncodedPhoto } from '../core/backup/codec';
import { diffContent, mergeContent, tombKey, type Content } from '../core/backup/merge';
import type { ProgressPhoto } from '../core/pattern/model';
import { deliverFile } from '../export/deliver';
import { db } from './db';
import { getSetting, loadContent, localChanged, setSetting } from './repo';

export const BACKUP_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000;

export async function encodePhoto(p: ProgressPhoto): Promise<EncodedPhoto> {
  const bytes = new Uint8Array(await p.data.arrayBuffer());
  return { ...p, data: bytesToBase64(bytes) };
}

export function decodePhoto(p: EncodedPhoto): ProgressPhoto {
  return { ...p, data: new Blob([base64ToBytes(p.data) as BlobPart], { type: p.type }) };
}

/** The whole library as backup JSON. */
export async function backupJson(includePhotos: boolean): Promise<string> {
  const c = await loadContent();
  // Pictures patterns were made from always go, so patterns stay editable after a restore.
  const photos = await Promise.all(
    c.photos.filter((p) => includePhotos || p.role === 'source').map(encodePhoto),
  );
  return encodeBackup({ ...c, photos });
}

/**
 * Save the library as one JSON file. On iPad this opens the share sheet (Save
 * to Files); elsewhere it downloads. Returns false if the user cancelled.
 */
export async function exportBackup(): Promise<boolean> {
  const json = await backupJson(await getSetting('backupPhotos', false));
  const name = `x-stitch-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (!(await deliverFile(file))) return false;
  await setSetting('lastBackupAt', Date.now());
  return true;
}

export interface RestoreReport {
  added: number;
  updated: number;
  unchanged: number;
}

type AnyPhoto = ProgressPhoto | EncodedPhoto;

/** Write a merge result into the local database. */
export async function applyMerged(
  local: Content<ProgressPhoto>,
  merged: Content<AnyPhoto>,
): Promise<void> {
  const d = diffContent<AnyPhoto>(local, merged);
  const newPhotos = merged.photos
    .filter((p) => d.photoIds.includes(p.id))
    .map((p) =>
      typeof p.data === 'string' ? decodePhoto(p as EncodedPhoto) : (p as ProgressPhoto),
    );
  await db.transaction(
    'rw',
    [db.patterns, db.progress, db.threadCharts, db.stash, db.photos, db.deleted, db.history],
    async () => {
      await db.patterns.bulkPut(d.patterns);
      await db.progress.bulkPut(d.progress);
      await db.threadCharts.bulkPut(d.threadCharts);
      await db.stash.bulkPut(d.stash);
      await db.photos.bulkPut(newPhotos);
      await db.deleted.bulkPut(d.deleted);
      await db.patterns.bulkDelete(d.removePatterns);
      await db.progress.bulkDelete(d.removePatterns);
      await db.history.bulkDelete(d.removePatterns);
      await db.photos.bulkDelete(d.removePhotos);
      await db.threadCharts.bulkDelete(d.removeCharts);
    },
  );
  localChanged();
}

/**
 * Merge a backup into the library. Per record the newer copy wins, so
 * restoring an old backup never discards newer stitching. Restoring brings
 * back patterns deleted on this device, and never deletes anything.
 */
export async function importBackup(file: Blob): Promise<RestoreReport> {
  const backup = decodeBackup(await file.text());
  const local = await loadContent();
  const restoring = new Set(backup.patterns.map((p) => tombKey.pattern(p.id)));
  const merged = mergeContent<AnyPhoto>(
    { ...local, deleted: local.deleted.filter((t) => !restoring.has(t.key)) },
    { ...backup, deleted: [] },
  );
  const before = new Map(local.patterns.map((p) => [p.id, p.updatedAt]));
  const beforeProgress = new Map(local.progress.map((p) => [p.patternId, p.updatedAt]));
  const report: RestoreReport = { added: 0, updated: 0, unchanged: 0 };
  for (const p of backup.patterns) {
    const m = merged.patterns.find((x) => x.id === p.id);
    const g = merged.progress.find((x) => x.patternId === p.id);
    if (!before.has(p.id)) report.added++;
    else if (m?.updatedAt !== before.get(p.id) || g?.updatedAt !== beforeProgress.get(p.id))
      report.updated++;
    else report.unchanged++;
  }
  await applyMerged(local, merged);
  return report;
}

/** Days since the last backup (or since first launch if never), when a reminder is due. */
export async function backupDue(now = Date.now()): Promise<{ due: boolean; days: number | null }> {
  const count = await db.patterns.count();
  if (count === 0) return { due: false, days: null };
  const last = await getSetting<number | null>('lastBackupAt', null);
  const since = last ?? (await getSetting<number>('firstLaunchAt', now));
  return {
    due: now - since > BACKUP_INTERVAL_MS,
    days: last ? Math.floor((now - last) / 86_400_000) : null,
  };
}
