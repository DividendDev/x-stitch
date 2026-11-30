import { decodeBackup, encodeBackup } from '../core/backup/codec';
import { db } from './db';
import { getSetting, setSetting } from './repo';

export const BACKUP_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000;

function isTouchDevice() {
  return navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches;
}

/**
 * Save every pattern and its progress as one JSON file. On iPad this opens the
 * share sheet (Save to Files); elsewhere it downloads. Returns false if the
 * user cancelled.
 */
export async function exportBackup(): Promise<boolean> {
  const [patterns, progress] = await Promise.all([db.patterns.toArray(), db.progress.toArray()]);
  const json = encodeBackup(patterns, progress);
  const name = `x-stitch-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: 'application/json' });

  if (isTouchDevice() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
      throw e;
    }
  } else {
    downloadBlob(file, name);
  }
  await setSetting('lastBackupAt', Date.now());
  return true;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface RestoreReport {
  added: number;
  updated: number;
  unchanged: number;
}

/**
 * Merge a backup into the library. Per pattern, the newer copy wins (by
 * updatedAt), so restoring an old backup never discards newer stitching.
 */
export async function importBackup(file: Blob): Promise<RestoreReport> {
  const backup = decodeBackup(await file.text());
  const report: RestoreReport = { added: 0, updated: 0, unchanged: 0 };
  await db.transaction('rw', db.patterns, db.progress, async () => {
    for (const p of backup.patterns) {
      const existing = await db.patterns.get(p.id);
      let changed = false;
      if (!existing || p.updatedAt > existing.updatedAt) {
        await db.patterns.put(p);
        changed = true;
      }
      const pattern = changed ? p : existing!;
      const prog = backup.progress.find((g) => g.patternId === p.id);
      const cur = await db.progress.get(p.id);
      const fits = !!prog && prog.done.length === pattern.width * pattern.height;
      const curFits = !!cur && cur.done.length === pattern.width * pattern.height;
      if (fits && (!curFits || prog!.updatedAt > cur!.updatedAt)) {
        await db.progress.put(prog!);
        changed = true;
      }
      if (!existing) report.added++;
      else if (changed) report.updated++;
      else report.unchanged++;
    }
  });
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
