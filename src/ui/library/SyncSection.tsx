import { useEffect, useState } from 'react';
import { loadGis } from '../../storage/sync/auth';
import { connectDrive, disconnectDrive, reconnectDrive, syncNow } from '../../storage/sync/sync';
import { useSyncState } from '../app/driveSync';
import { Icon } from '../components/Icon';

function ago(t: number, now = Date.now()): string {
  const m = Math.round((now - t) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Settings: Google Drive sync between devices. */
export function SyncSection({ onToast }: { onToast(msg: string): void }) {
  const s = useSyncState();
  const [busy, setBusy] = useState(false);
  // Load Google's sign-in script now, so tapping Connect can open its window at once.
  useEffect(() => {
    if (s.configured) void loadGis().catch(() => undefined);
  }, [s.configured]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      onToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!s.configured) {
    return (
      <section className="settings-section">
        <h3>Sync</h3>
        <p className="muted">
          Syncing through Google Drive is not set up in this copy of the app. The README explains
          how to add a Google client ID.
        </p>
      </section>
    );
  }

  const status =
    s.phase === 'syncing'
      ? 'Syncing…'
      : s.phase === 'offline'
        ? 'Offline; will sync when back online'
        : s.phase === 'needs-auth'
          ? 'Paused until you sign in again'
          : s.phase === 'error'
            ? `Last sync failed: ${s.error}`
            : s.lastAt
              ? `Synced ${ago(s.lastAt)}`
              : 'Not synced yet';

  return (
    <section className="settings-section">
      <h3>Sync</h3>
      {!s.enabled ? (
        <>
          <p className="muted">
            Keep patterns, progress, threads and photos the same on all your devices, through a
            private folder in your Google Drive that only X-Stitch can see.
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void act(connectDrive)}
          >
            <Icon name="cloud" size={20} /> Connect Google Drive
          </button>
        </>
      ) : (
        <>
          <p className="muted" role="status">
            {status}
          </p>
          <div className="sheet-actions start">
            {s.phase === 'needs-auth' ? (
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void act(reconnectDrive)}
              >
                <Icon name="cloud" size={20} /> Reconnect
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={busy || s.phase === 'syncing'}
                onClick={() => void act(syncNow)}
              >
                <Icon name="refresh" size={20} /> Sync now
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void act(disconnectDrive)}
            >
              Turn off
            </button>
          </div>
        </>
      )}
    </section>
  );
}
