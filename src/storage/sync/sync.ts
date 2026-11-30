/**
 * Google Drive sync for this device: when to sync, sign-in state, and the
 * status the UI shows. The merge itself is core/sync/engine.
 */
import { syncOnce, type LocalStore } from '../../core/sync/engine';
import type { ProgressPhoto } from '../../core/pattern/model';
import { applyMerged, encodePhoto } from '../backup';
import { getSetting, loadContent, setSetting } from '../repo';
import { DRIVE_CLIENT_ID, clearToken, loadGis, signIn, signOut, storedToken } from './auth';
import { AuthError, DriveStore } from './drive';

export type SyncPhase = 'idle' | 'syncing' | 'error' | 'needs-auth' | 'offline';

export interface SyncState {
  /** This build has a Google client ID. */
  configured: boolean;
  /** The user turned sync on for this device. */
  enabled: boolean;
  phase: SyncPhase;
  lastAt: number | null;
  error?: string;
}

const SETTING = 'driveSync';
interface Stored {
  enabled: boolean;
  lastAt: number | null;
}

let state: SyncState = {
  configured: !!DRIVE_CLIENT_ID,
  enabled: false,
  phase: 'idle',
  lastAt: null,
};
const listeners = new Set<() => void>();
const remoteListeners = new Set<() => void>();

function publish(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

export const syncState = () => state;
export function onSyncState(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Called after a sync changed this device's library (to reload screens). */
export function onRemoteChange(fn: () => void): () => void {
  remoteListeners.add(fn);
  return () => remoteListeners.delete(fn);
}

const held = new Map<string, number>();
/** Keep remote changes away from a pattern while it is open. Returns a release function. */
export function holdPattern(id: string): () => void {
  held.set(id, (held.get(id) ?? 0) + 1);
  return () => {
    const n = (held.get(id) ?? 1) - 1;
    if (n > 0) held.set(id, n);
    else held.delete(id);
  };
}

const local: LocalStore<ProgressPhoto> = {
  load: loadContent,
  apply: applyMerged,
  encodePhoto,
};

async function save(patch: Partial<Stored>) {
  const cur = await getSetting<Stored>(SETTING, { enabled: false, lastAt: null });
  await setSetting(SETTING, { ...cur, ...patch });
}

export async function initSync(): Promise<void> {
  if (!state.configured) return;
  const s = await getSetting<Stored>(SETTING, { enabled: false, lastAt: null });
  publish({ enabled: s.enabled, lastAt: s.lastAt });
  if (s.enabled) void loadGis().catch(() => undefined);
}

let running: Promise<void> | null = null;

/** Sync now if sync is on and possible. Safe to call often: overlapping calls share one run. */
export function syncNow(): Promise<void> {
  if (!state.enabled) return Promise.resolve();
  running ??= (async () => {
    try {
      if (!navigator.onLine) {
        publish({ phase: 'offline' });
        return;
      }
      const token = storedToken();
      if (!token) {
        publish({ phase: 'needs-auth' });
        return;
      }
      publish({ phase: 'syncing', error: undefined });
      const report = await syncOnce(new DriveStore(token.token), local, {
        hold: new Set(held.keys()),
      });
      const lastAt = Date.now();
      await save({ lastAt });
      publish({ phase: 'idle', lastAt });
      if (report.changedLocal) for (const fn of remoteListeners) fn();
    } catch (e) {
      if (e instanceof AuthError) {
        clearToken();
        publish({ phase: 'needs-auth' });
      } else {
        publish({ phase: 'error', error: (e as Error).message });
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Turn sync on (from a tap: opens Google's sign-in) and sync at once. */
export async function connectDrive(): Promise<void> {
  await signIn();
  await save({ enabled: true });
  publish({ enabled: true, phase: 'idle', error: undefined });
  await syncNow();
}

/** Sign in again after the token expired (from a tap). */
export async function reconnectDrive(): Promise<void> {
  await signIn();
  publish({ phase: 'idle', error: undefined });
  await syncNow();
}

/** Turn sync off on this device. Data stays on the device and in Drive. */
export async function disconnectDrive(): Promise<void> {
  signOut();
  await save({ enabled: false });
  publish({ enabled: false, phase: 'idle', error: undefined });
}
