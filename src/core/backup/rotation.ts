import type { Content, PhotoLike } from './merge';

const NAME = /^x-stitch-backup-(\d{4}-\d{2}-\d{2})\.json$/;

/** Backup file name for a day (local date): one file per day, overwritten through the day. */
export function backupFileName(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `x-stitch-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** Older daily backups to delete so that only the newest `keep` remain. Other files are left alone. */
export function backupsToPrune(names: readonly string[], keep = 7): string[] {
  return names
    .filter((n) => NAME.test(n))
    .sort()
    .reverse()
    .slice(keep);
}

/** 32-bit FNV-1a, as 8 hex digits. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * A short stamp that changes whenever anything that backs up changes
 * (every record's id and update time), without serialising the content.
 */
export function contentStamp<P extends PhotoLike>(c: Content<P>): string {
  const parts = [
    ...c.patterns.map((p) => `p${p.id}@${p.updatedAt}`),
    ...c.progress.map((p) => `g${p.patternId}@${p.updatedAt}`),
    ...c.threadCharts.map((t) => `c${t.id}@${t.updatedAt}`),
    ...c.stash.map((s) => `s${s.key}@${s.updatedAt}`),
    ...c.photos.map((p) => `f${p.id}`),
    ...c.deleted.map((t) => `d${t.key}@${t.deletedAt}`),
  ].sort();
  return `${parts.length}-${fnv1a(parts.join('|'))}`;
}
