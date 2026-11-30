import { useState } from 'react';
import {
  chooseBackupFolder,
  reconnectBackupFolder,
  runAutoBackup,
  stopAutoBackup,
} from '../../storage/autoBackup';
import { useFolderStatus } from '../app/backupFolder';
import { useSetting } from '../app/settings';
import { Toggle } from '../components/controls';
import { Icon } from '../components/Icon';

const when = (t: number) =>
  new Date(t).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Settings: automatic backups to a folder, and whether backups carry photos. */
export function BackupSection({ onToast }: { onToast(msg: string): void }) {
  const status = useFolderStatus();
  const [photos, setPhotos] = useSetting<boolean>('backupPhotos', false);
  const [busy, setBusy] = useState(false);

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

  return (
    <section className="settings-section">
      <h3>Backups</h3>
      {status.state === 'unsupported' ? (
        <p className="muted">
          Automatic backups to a folder need Chrome or Edge on a computer. Use Back up in the
          library to save a copy.
        </p>
      ) : status.state === 'off' ? (
        <>
          <p className="muted">
            Pick a folder (OneDrive or Dropbox works well) and a backup is saved there each day you
            stitch. The last seven are kept.
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void act(chooseBackupFolder)}
          >
            <Icon name="folder" size={20} /> Choose folder
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            Saving daily backups to <strong>{status.name}</strong>
            {status.state === 'needs-permission'
              ? ' · needs permission again'
              : status.lastAt
                ? ` · last ${when(status.lastAt)}`
                : ''}
          </p>
          <div className="sheet-actions start">
            {status.state === 'needs-permission' ? (
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void act(reconnectBackupFolder)}
              >
                <Icon name="folder" size={20} /> Reconnect
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    if ((await runAutoBackup(true)) === 'written') onToast('Backup saved');
                  })
                }
              >
                <Icon name="download" size={20} /> Back up now
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void act(chooseBackupFolder)}
            >
              Change folder
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void act(stopAutoBackup)}
            >
              Turn off
            </button>
          </div>
        </>
      )}
      <div className="field row">
        <span className="field-label">Include progress photos</span>
        <Toggle label="Include progress photos in backups" checked={photos} onChange={setPhotos} />
      </div>
    </section>
  );
}
