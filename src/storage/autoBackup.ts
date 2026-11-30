/**
 * Automatic backups to a folder the user picks (File System Access API:
 * Chrome and Edge on a computer). The folder handle is kept in IndexedDB;
 * browsers ask again for permission after a restart, so the UI offers a
 * "Reconnect" button when it has lapsed.
 */
import { backupFileName, backupsToPrune, contentStamp } from '../core/backup/rotation';
import { backupJson } from './backup';
import { getSetting, loadContent, setSetting } from './repo';

type Permission = 'granted' | 'denied' | 'prompt';

/** The parts of FileSystemDirectoryHandle this uses (permission methods are not in lib.dom yet). */
interface DirHandle {
  readonly kind: 'directory';
  readonly name: string;
  queryPermission(o: { mode: 'readwrite' }): Promise<Permission>;
  requestPermission(o: { mode: 'readwrite' }): Promise<Permission>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<FileSystemFileHandle>;
  removeEntry(name: string): Promise<void>;
  keys(): AsyncIterable<string>;
}

type Picker = (o: { id?: string; mode?: 'readwrite' }) => Promise<DirHandle>;

const picker = (): Picker | undefined =>
  (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

export const autoBackupSupported = () => typeof window !== 'undefined' && !!picker();

export type FolderStatus =
  | { state: 'unsupported' }
  | { state: 'off' }
  | { state: 'ready' | 'needs-permission'; name: string; lastAt: number | null };

const KEY = 'backupDir';
const listeners = new Set<() => void>();
let status: FolderStatus = { state: autoBackupSupported() ? 'off' : 'unsupported' };

function publish(s: FolderStatus) {
  status = s;
  for (const fn of listeners) fn();
}

export function onFolderStatus(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const folderStatus = () => status;

const folder = () => getSetting<DirHandle | null>(KEY, null);

export async function refreshFolderStatus(): Promise<FolderStatus> {
  if (!autoBackupSupported()) return status;
  const dir = await folder();
  if (!dir) {
    publish({ state: 'off' });
    return status;
  }
  const perm = await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'denied' as const);
  publish({
    state: perm === 'granted' ? 'ready' : 'needs-permission',
    name: dir.name,
    lastAt: await getSetting<number | null>('autoBackupAt', null),
  });
  return status;
}

/** Ask for a folder (needs a user gesture), then back up into it at once. */
export async function chooseBackupFolder(): Promise<boolean> {
  const pick = picker();
  if (!pick) return false;
  let dir: DirHandle;
  try {
    dir = await pick({ id: 'x-stitch-backups', mode: 'readwrite' });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false;
    throw e;
  }
  await setSetting(KEY, dir);
  await setSetting('autoBackupStamp', null);
  await refreshFolderStatus();
  await runAutoBackup(true);
  return true;
}

/** Ask again for permission to write to the saved folder (needs a user gesture). */
export async function reconnectBackupFolder(): Promise<boolean> {
  const dir = await folder();
  if (!dir) return false;
  const perm = await dir.requestPermission({ mode: 'readwrite' }).catch(() => 'denied' as const);
  await refreshFolderStatus();
  if (perm === 'granted') await runAutoBackup();
  return perm === 'granted';
}

export async function stopAutoBackup(): Promise<void> {
  await setSetting(KEY, null);
  await refreshFolderStatus();
}

let running: Promise<'written' | 'unchanged' | 'skipped'> | null = null;

/**
 * Write today's backup if anything changed since the last one, then keep only
 * the newest seven. Does nothing without a folder or permission.
 */
export function runAutoBackup(force = false): Promise<'written' | 'unchanged' | 'skipped'> {
  running ??= (async () => {
    try {
      if ((await refreshFolderStatus()).state !== 'ready') return 'skipped';
      const dir = (await folder())!;
      const stamp = contentStamp(await loadContent());
      if (!force && stamp === (await getSetting<string | null>('autoBackupStamp', null)))
        return 'unchanged';
      const now = Date.now();
      const json = await backupJson(await getSetting('backupPhotos', false));
      const file = await dir.getFileHandle(backupFileName(now), { create: true });
      const out = await file.createWritable();
      await out.write(json);
      await out.close();
      const names: string[] = [];
      for await (const n of dir.keys()) names.push(n);
      for (const n of backupsToPrune(names)) await dir.removeEntry(n).catch(() => undefined);
      await Promise.all([
        setSetting('autoBackupStamp', stamp),
        setSetting('autoBackupAt', now),
        setSetting('lastBackupAt', now),
      ]);
      await refreshFolderStatus();
      return 'written';
    } catch (e) {
      console.warn('Auto-backup failed', e);
      return 'skipped';
    } finally {
      running = null;
    }
  })();
  return running;
}
