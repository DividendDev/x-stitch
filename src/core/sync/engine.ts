/**
 * Two-way sync of the library with a remote file store (Google Drive's
 * app-data folder). Each record is its own small file named by kind and id,
 * with a version (the record's update time) kept in file metadata, so a sync
 * lists the folder, downloads only what is newer than the local copy, merges
 * with the same newest-wins rules as restoring a backup, and uploads only
 * what the remote is missing. Deletions travel as tombstones.
 */
import {
  decodePattern,
  decodeProgress,
  encodePattern,
  encodeProgress,
  type EncodedPhoto,
} from '../backup/codec';
import { diffContent, isEmptyDiff, mergeContent, tombKey, type Content } from '../backup/merge';
import { contentStamp } from '../backup/rotation';
import type { ThreadChartData } from '../palette/charts';
import type { Tombstone } from '../pattern/model';
import type { StashItem } from '../stash/stash';

export interface RemoteFile {
  id: string;
  name: string;
  /** Version stored with the file (an update time, or a content stamp for aggregate files). */
  version: string;
}

/** The remote folder. Bodies are JSON text. */
export interface RemoteStore {
  list(): Promise<RemoteFile[]>;
  read(id: string): Promise<string>;
  create(name: string, body: string, version: string): Promise<void>;
  update(id: string, body: string, version: string): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Photos on the device (P) and in transit (EncodedPhoto). */
export type SyncPhoto = { id: string; patternId: string };

export interface LocalStore<P extends SyncPhoto> {
  load(): Promise<Content<P>>;
  /** Write the merged library (whose new photos may be encoded) to the device. */
  apply(local: Content<P>, merged: Content<P | EncodedPhoto>): Promise<void>;
  encodePhoto(p: P): Promise<EncodedPhoto>;
}

export interface SyncOptions {
  /** Patterns open for stitching: their newer remote copies wait until they are closed. */
  hold?: ReadonlySet<string>;
  /** Parallel requests. */
  concurrency?: number;
}

export interface SyncReport {
  downloaded: number;
  uploaded: number;
  removed: number;
  /** Whether this device's library changed. */
  changedLocal: boolean;
}

type Kind = 'pattern' | 'progress' | 'chart' | 'photo';

export const fileName = {
  pattern: (id: string) => `pattern.${id}.json`,
  progress: (id: string) => `progress.${id}.json`,
  chart: (id: string) => `chart.${encodeURIComponent(id)}.json`,
  photo: (id: string) => `photo.${id}.json`,
  stash: 'stash.json',
  deleted: 'deleted.json',
};

/** 'pattern.<id>.json' → { kind, id }; aggregate or unknown names → null. */
export function parseFileName(name: string): { kind: Kind; id: string } | null {
  const m = /^(pattern|progress|chart|photo)\.(.+)\.json$/.exec(name);
  if (!m) return null;
  return { kind: m[1] as Kind, id: m[1] === 'chart' ? decodeURIComponent(m[2]) : m[2] };
}

const only = (part: Partial<Content>): Content => ({
  patterns: [],
  progress: [],
  threadCharts: [],
  stash: [],
  photos: [],
  deleted: [],
  ...part,
});
const stashVersion = (stash: StashItem[]) => contentStamp(only({ stash }));
const deletedVersion = (deleted: Tombstone[]) => contentStamp(only({ deleted }));

/** Run tasks with at most `n` in flight. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

const num = (v: string | undefined) => (v === undefined ? -Infinity : Number(v) || 0);

export async function syncOnce<P extends SyncPhoto>(
  remote: RemoteStore,
  local: LocalStore<P>,
  options: SyncOptions = {},
): Promise<SyncReport> {
  const hold = options.hold ?? new Set<string>();
  const conc = options.concurrency ?? 4;

  // 1. What the remote has. Two devices can create the same file at once: keep the newest.
  const files = new Map<string, RemoteFile>();
  const extra: RemoteFile[] = [];
  for (const f of await remote.list()) {
    const cur = files.get(f.name);
    if (!cur) files.set(f.name, f);
    else if (num(f.version) > num(cur.version)) {
      extra.push(cur);
      files.set(f.name, f);
    } else extra.push(f);
  }

  // 2. Download what is newer than the local copy.
  const mine = await local.load();
  const tomb = new Map(mine.deleted.map((t) => [t.key, t.deletedAt]));
  const localVersion = new Map<string, number>();
  for (const p of mine.patterns) localVersion.set(fileName.pattern(p.id), p.updatedAt);
  for (const p of mine.progress) localVersion.set(fileName.progress(p.patternId), p.updatedAt);
  for (const c of mine.threadCharts) localVersion.set(fileName.chart(c.id), c.updatedAt);
  const localPhotos = new Set(mine.photos.map((p) => p.id));

  const wanted: RemoteFile[] = [];
  for (const f of files.values()) {
    if (f.name === fileName.stash) {
      if (f.version !== stashVersion(mine.stash)) wanted.push(f);
      continue;
    }
    if (f.name === fileName.deleted) {
      if (f.version !== deletedVersion(mine.deleted)) wanted.push(f);
      continue;
    }
    const p = parseFileName(f.name);
    if (!p) continue;
    if (p.kind === 'photo') {
      if (!localPhotos.has(p.id) && !tomb.has(tombKey.photo(p.id))) wanted.push(f);
      continue;
    }
    if ((p.kind === 'pattern' || p.kind === 'progress') && hold.has(p.id)) continue;
    const v = num(f.version);
    const dead =
      p.kind === 'chart' ? tomb.get(tombKey.chart(p.id)) : tomb.get(tombKey.pattern(p.id));
    if (dead !== undefined && dead >= v) continue;
    if (v > (localVersion.get(f.name) ?? -Infinity)) wanted.push(f);
  }

  const theirs = only({}) as Content<P | EncodedPhoto>;
  await pool(wanted, conc, async (f) => {
    const body = JSON.parse(await remote.read(f.id));
    if (f.name === fileName.stash) theirs.stash = body as StashItem[];
    else if (f.name === fileName.deleted) theirs.deleted = body as Tombstone[];
    else {
      const kind = parseFileName(f.name)!.kind;
      if (kind === 'pattern') theirs.patterns.push(decodePattern(body));
      else if (kind === 'progress') theirs.progress.push(decodeProgress(body));
      else if (kind === 'chart') theirs.threadCharts.push(body as ThreadChartData);
      else theirs.photos.push(body as EncodedPhoto);
    }
  });

  // 3. Merge and write locally.
  const merged = mergeContent<P | EncodedPhoto>(mine, theirs);
  const changedLocal = !isEmptyDiff(diffContent<P | EncodedPhoto>(mine, merged));
  if (changedLocal) await local.apply(mine, merged);

  // 4. Upload what the remote lacks or has older.
  type Upload = { name: string; version: string; body: () => Promise<string> };
  const uploads: Upload[] = [];
  const newer = (name: string, v: number) => v > num(files.get(name)?.version);
  for (const p of merged.patterns)
    if (newer(fileName.pattern(p.id), p.updatedAt))
      uploads.push({
        name: fileName.pattern(p.id),
        version: String(p.updatedAt),
        body: async () => JSON.stringify(encodePattern(p)),
      });
  for (const g of merged.progress)
    if (newer(fileName.progress(g.patternId), g.updatedAt))
      uploads.push({
        name: fileName.progress(g.patternId),
        version: String(g.updatedAt),
        body: async () => JSON.stringify(encodeProgress(g)),
      });
  for (const c of merged.threadCharts)
    if (newer(fileName.chart(c.id), c.updatedAt))
      uploads.push({
        name: fileName.chart(c.id),
        version: String(c.updatedAt),
        body: async () => JSON.stringify(c),
      });
  for (const ph of merged.photos)
    if (!files.has(fileName.photo(ph.id)))
      uploads.push({
        name: fileName.photo(ph.id),
        version: '1',
        body: async () =>
          JSON.stringify(
            typeof (ph as EncodedPhoto).data === 'string' ? ph : await local.encodePhoto(ph as P),
          ),
      });
  const sv = stashVersion(merged.stash);
  if (merged.stash.length && files.get(fileName.stash)?.version !== sv)
    uploads.push({
      name: fileName.stash,
      version: sv,
      body: async () => JSON.stringify(merged.stash),
    });
  const dv = deletedVersion(merged.deleted);
  if (merged.deleted.length && files.get(fileName.deleted)?.version !== dv)
    uploads.push({
      name: fileName.deleted,
      version: dv,
      body: async () => JSON.stringify(merged.deleted),
    });

  await pool(uploads, conc, async (u) => {
    const cur = files.get(u.name);
    const body = await u.body();
    if (cur) await remote.update(cur.id, body, u.version);
    else await remote.create(u.name, body, u.version);
  });

  // 5. Remove remote files for records that no longer exist.
  const live = {
    pattern: new Set(merged.patterns.map((p) => p.id)),
    progress: new Set(merged.patterns.map((p) => p.id)),
    chart: new Set(merged.threadCharts.map((c) => c.id)),
    photo: new Set(merged.photos.map((p) => p.id)),
  };
  const removals = [...extra];
  for (const f of files.values()) {
    const p = parseFileName(f.name);
    if (!p || live[p.kind].has(p.id) || hold.has(p.id)) continue;
    removals.push(f);
  }
  await pool(removals, conc, (f) => remote.remove(f.id));

  return {
    downloaded: wanted.length,
    uploaded: uploads.length,
    removed: removals.length,
    changedLocal,
  };
}
