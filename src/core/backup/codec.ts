import type { Pattern, Progress } from '../pattern/model';

export const BACKUP_APP = 'x-stitch';
export const BACKUP_VERSION = 1;

export interface Backup {
  patterns: Pattern[];
  progress: Progress[];
  exportedAt: number;
}

type Encoded<T, K extends keyof T> = Omit<T, K> & { [P in K]: string };

interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: number;
  patterns: Encoded<Pattern, 'cells'>[];
  progress: Encoded<Progress, 'done'>[];
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

export function base64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Uint16Array → little-endian bytes → base64 (platform-endianness independent). */
export function u16ToBase64(a: Uint16Array): string {
  const bytes = new Uint8Array(a.length * 2);
  const dv = new DataView(bytes.buffer);
  for (let i = 0; i < a.length; i++) dv.setUint16(i * 2, a[i], true);
  return bytesToBase64(bytes);
}

export function base64ToU16(b64: string): Uint16Array {
  const bytes = base64ToBytes(b64);
  if (bytes.length % 2) throw new Error('Corrupt cell data');
  const dv = new DataView(bytes.buffer);
  const out = new Uint16Array(bytes.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = dv.getUint16(i * 2, true);
  return out;
}

export function encodeBackup(patterns: Pattern[], progress: Progress[], now = Date.now()): string {
  const file: BackupFile = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now,
    patterns: patterns.map((p) => ({ ...p, cells: u16ToBase64(p.cells) })),
    progress: progress.map((p) => ({ ...p, done: bytesToBase64(p.done) })),
  };
  return JSON.stringify(file);
}

export function decodeBackup(json: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('Not a backup file');
  }
  const f = raw as Partial<BackupFile>;
  if (!f || f.app !== BACKUP_APP || typeof f.version !== 'number')
    throw new Error('Not a backup file');
  if (f.version > BACKUP_VERSION) throw new Error('Backup is from a newer version');
  if (!Array.isArray(f.patterns) || !Array.isArray(f.progress)) throw new Error('Corrupt backup');
  const patterns = f.patterns.map((p) => {
    const cells = base64ToU16(p.cells);
    if (
      typeof p.id !== 'string' ||
      !Number.isInteger(p.width) ||
      !Number.isInteger(p.height) ||
      cells.length !== p.width * p.height ||
      !Array.isArray(p.palette)
    ) {
      throw new Error('Corrupt pattern in backup');
    }
    return { ...p, cells } as Pattern;
  });
  const sizes = new Map(patterns.map((p) => [p.id, p.width * p.height]));
  const progress = f.progress
    .map((p) => ({ ...p, done: base64ToBytes(p.done), parked: p.parked ?? [] }) as Progress)
    .filter((p) => sizes.get(p.patternId) === p.done.length);
  return { patterns, progress, exportedAt: f.exportedAt ?? 0 };
}
