import type { ThreadChartData } from '../palette/charts';
import type { Pattern, Progress, Tombstone } from '../pattern/model';
import type { StashItem } from '../stash/stash';

export const BACKUP_APP = 'x-stitch';
export const BACKUP_VERSION = 2;

/** A photo with its image as base64 (photos are Blobs on device). */
export interface EncodedPhoto {
  id: string;
  patternId: string;
  takenAt: number;
  percent: number;
  type: string;
  data: string;
  role?: 'source';
}

export interface Backup {
  patterns: Pattern[];
  progress: Progress[];
  threadCharts: ThreadChartData[];
  stash: StashItem[];
  photos: EncodedPhoto[];
  deleted: Tombstone[];
  exportedAt: number;
}

export type BackupContent = Omit<Backup, 'exportedAt'>;

type Encoded<T, K extends keyof T> = Omit<T, K> & { [P in K]: string };
type EncodedProgress = Omit<Progress, 'done' | 'partialsDone' | 'backDone' | 'knotsDone'> & {
  done: string;
  partialsDone?: string;
  backDone?: string;
  knotsDone?: string;
};

interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: number;
  patterns: Encoded<Pattern, 'cells'>[];
  progress: EncodedProgress[];
  threadCharts?: ThreadChartData[];
  stash?: StashItem[];
  photos?: EncodedPhoto[];
  deleted?: Tombstone[];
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

const optB64 = (a: Uint8Array | undefined) => (a ? bytesToBase64(a) : undefined);

export function encodePattern(p: Pattern): Encoded<Pattern, 'cells'> {
  return { ...p, cells: u16ToBase64(p.cells) };
}

export function encodeProgress(p: Progress): EncodedProgress {
  return {
    ...p,
    done: bytesToBase64(p.done),
    partialsDone: optB64(p.partialsDone),
    backDone: optB64(p.backDone),
    knotsDone: optB64(p.knotsDone),
  };
}

export function decodePattern(p: Encoded<Pattern, 'cells'>): Pattern {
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
}

export function decodeProgress(p: EncodedProgress): Progress {
  const opt = (s: string | undefined) => (typeof s === 'string' ? base64ToBytes(s) : undefined);
  return {
    ...p,
    done: base64ToBytes(p.done),
    parked: p.parked ?? [],
    partialsDone: opt(p.partialsDone),
    backDone: opt(p.backDone),
    knotsDone: opt(p.knotsDone),
  } as Progress;
}

export function encodeBackup(content: BackupContent, now = Date.now()): string {
  const file: BackupFile = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now,
    patterns: content.patterns.map(encodePattern),
    progress: content.progress.map(encodeProgress),
    threadCharts: content.threadCharts,
    stash: content.stash,
    photos: content.photos,
    deleted: content.deleted,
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
  const patterns = f.patterns.map(decodePattern);
  const sizes = new Map(patterns.map((p) => [p.id, p.width * p.height]));
  const progress = f.progress
    .map(decodeProgress)
    .filter((p) => sizes.get(p.patternId) === p.done.length);
  const arr = <T>(a: T[] | undefined): T[] => (Array.isArray(a) ? a : []);
  return {
    patterns,
    progress,
    threadCharts: arr(f.threadCharts),
    stash: arr(f.stash),
    photos: arr(f.photos),
    deleted: arr(f.deleted),
    exportedAt: f.exportedAt ?? 0,
  };
}
