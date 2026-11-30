import { useEffect, useSyncExternalStore } from 'react';
import {
  initSync,
  onRemoteChange,
  onSyncState,
  syncNow,
  syncState,
  type SyncState,
} from '../../storage/sync/sync';
import { reloadStash } from './stash';
import { loadThreadCharts } from './threads';

export function useSyncState(): SyncState {
  return useSyncExternalStore(onSyncState, syncState);
}

const EVERY_MS = 2 * 60_000;

/** Sync on launch, every two minutes while the app is in view, when it is hidden, and on reconnecting. */
export function useDriveSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      timer = setInterval(() => void syncNow(), EVERY_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        clearInterval(timer);
        void syncNow();
      } else {
        start();
        void syncNow();
      }
    };
    const onOnline = () => void syncNow();
    const offRemote = onRemoteChange(() => {
      void reloadStash();
      void loadThreadCharts();
    });
    void initSync().then(() => syncNow());
    start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(timer);
      offRemote();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, []);
}
