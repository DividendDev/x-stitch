import { useCallback, useEffect, useRef, useState } from 'react';
import type { Pattern, Progress } from '../../core/pattern/model';
import { stitchCount } from '../../core/pattern/stats';
import { backupDue, exportBackup, importBackup } from '../../storage/backup';
import { deletePattern, listPatterns, savePattern } from '../../storage/repo';
import { navigate } from '../app/router';
import { IconButton } from '../components/controls';
import { Icon } from '../components/Icon';
import { ExportSheet } from '../components/ExportSheet';
import { ShoppingListSheet } from '../threads/ShoppingListSheet';
import { reloadStash } from '../app/stash';
import { loadThreadCharts } from '../app/threads';
import { Sheet } from '../components/Sheet';
import { LibraryStatsSheet } from './LibraryStatsSheet';
import { ChangeThreadsSheet } from './ChangeThreadsSheet';
import { SettingsSheet } from './SettingsSheet';
import { useFolderStatus } from '../app/backupFolder';
import { reconnectBackupFolder } from '../../storage/autoBackup';
import { onRemoteChange, reconnectDrive } from '../../storage/sync/sync';
import { useSyncState } from '../app/driveSync';
import { ImportSheet } from './ImportSheet';
import { readPatternFile } from './readPatternFile';
import type { OxsResult } from '../../core/import/oxs';
import { useThreadLibrary } from '../app/threads';

interface Item {
  pattern: Pattern;
  progress?: Progress;
  total: number;
  lastActive: number;
}

export function LibraryScreen() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [menuFor, setMenuFor] = useState<Item | null>(null);
  const [exportFor, setExportFor] = useState<Pattern | null>(null);
  const [shopFor, setShopFor] = useState<Pattern | null>(null);
  const [renaming, setRenaming] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [reminder, setReminder] = useState<{ days: number | null } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [changing, setChanging] = useState<Item | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [importing, setImporting] = useState<OxsResult | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const folder = useFolderStatus();
  const sync = useSyncState();
  const brandCount = useThreadLibrary()
    .brands()
    .filter((b) => !b.derivedFrom).length;
  const restoreRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const list = await listPatterns();
    setItems(
      list
        .map(({ pattern, progress }) => ({
          pattern,
          progress,
          total: stitchCount(pattern.cells),
          lastActive: Math.max(pattern.updatedAt, progress?.updatedAt ?? 0),
        }))
        .sort((a, b) => b.lastActive - a.lastActive),
    );
    const due = await backupDue();
    setReminder(due.due ? { days: due.days } : null);
  }, []);

  useEffect(() => {
    void load();
    return onRemoteChange(() => void load());
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const backup = async () => {
    try {
      if (await exportBackup()) {
        setReminder(null);
        setToast('Backup saved');
      }
    } catch (e) {
      setToast(`Backup failed: ${(e as Error).message}`);
    }
  };

  const openPatternFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setImporting(await readPatternFile(file));
      setNewOpen(false);
    } catch (e) {
      setToast((e as Error).message);
    }
  };

  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = await importBackup(file);
      setToast(`Restored · ${r.added} new · ${r.updated} updated`);
      await Promise.all([load(), reloadStash(), loadThreadCharts()]);
    } catch (e) {
      setToast((e as Error).message);
    }
  };

  return (
    <div className="screen library">
      <header className="topbar">
        <img
          className="brand"
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt=""
          width={32}
          height={32}
        />
        <h1>X-Stitch</h1>
        <div className="spacer" />
        <IconButton
          icon="chart"
          label="Stats"
          onClick={() => setStatsOpen(true)}
          disabled={!items?.length}
        />
        <IconButton
          icon="download"
          label="Back up library"
          onClick={backup}
          disabled={!items?.length}
        />
        <IconButton
          icon="upload"
          label="Restore from backup"
          onClick={() => restoreRef.current?.click()}
        />
        <IconButton icon="spool" label="Threads" onClick={() => navigate({ name: 'threads' })} />
        <IconButton icon="gear" label="Settings" onClick={() => setSettingsOpen(true)} />
        <button type="button" className="btn primary" onClick={() => setNewOpen(true)}>
          <Icon name="plus" size={20} /> New
        </button>
      </header>
      <input
        ref={restoreRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void restore(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <input
        ref={importRef}
        type="file"
        accept=".oxs,.xml,application/xml,text/xml"
        hidden
        onChange={(e) => {
          void openPatternFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <main className="library-body">
        {sync.enabled && sync.phase === 'needs-auth' && (
          <div className="banner">
            <Icon name="cloud" />
            <span>Google Drive sync is paused until you sign in again</span>
            <div className="spacer" />
            <button
              type="button"
              className="btn primary"
              onClick={() => void reconnectDrive().catch((e: Error) => setToast(e.message))}
            >
              Reconnect
            </button>
          </div>
        )}

        {folder.state === 'needs-permission' && (
          <div className="banner">
            <Icon name="folder" />
            <span>Automatic backups to {folder.name} are paused</span>
            <div className="spacer" />
            <button
              type="button"
              className="btn primary"
              onClick={() => void reconnectBackupFolder()}
            >
              Reconnect
            </button>
          </div>
        )}

        {reminder && folder.state !== 'ready' && (
          <div className="banner">
            <Icon name="download" />
            <span>
              {reminder.days === null ? 'No backup yet' : `Last backup ${reminder.days} days ago`}
            </span>
            <div className="spacer" />
            <button type="button" className="btn primary" onClick={backup}>
              Back up
            </button>
            <IconButton icon="close" label="Dismiss" onClick={() => setReminder(null)} />
          </div>
        )}

        {items && items.length === 0 && (
          <div className="empty">
            <button type="button" className="dropzone-btn" onClick={() => setNewOpen(true)}>
              <Icon name="plus" size={48} />
              <span>New pattern</span>
            </button>
          </div>
        )}

        <ul className="cards">
          {items?.map((it) => {
            const pct = it.total ? (100 * (it.progress?.doneCount ?? 0)) / it.total : 0;
            return (
              <li key={it.pattern.id} className="card">
                <a
                  className="card-link"
                  href={it.pattern.draft ? `#/edit/${it.pattern.id}` : `#/p/${it.pattern.id}`}
                >
                  <div className="thumb">
                    {it.pattern.thumbnail && <img src={it.pattern.thumbnail} alt="" />}
                  </div>
                  <div className="card-meta">
                    <span className="card-title">{it.pattern.title}</span>
                    <span className="muted">
                      {it.pattern.width} × {it.pattern.height} · {it.pattern.palette.length}{' '}
                      <Icon name="droplet" size={14} />
                    </span>
                  </div>
                  {it.pattern.draft ? (
                    <div className="card-progress">
                      <span className="draft-badge">Draft</span>
                      <span className="muted">Tap to finish</span>
                    </div>
                  ) : (
                    <div className="card-progress">
                      <div className="bar">
                        <span style={{ width: `${pct}%`, background: 'var(--sage)' }} />
                      </div>
                      <span className="muted">
                        {pct >= 99.95 ? 100 : pct.toFixed(pct < 10 ? 1 : 0)}%
                      </span>
                    </div>
                  )}
                </a>
                <IconButton
                  icon="more"
                  label="More"
                  className="card-more"
                  onClick={() => setMenuFor(it)}
                />
              </li>
            );
          })}
        </ul>
      </main>

      {newOpen && (
        <Sheet title="New pattern" onClose={() => setNewOpen(false)}>
          <div className="menu">
            <button type="button" onClick={() => navigate({ name: 'new' })}>
              <Icon name="image" /> From a picture
            </button>
            <button type="button" onClick={() => importRef.current?.click()}>
              <Icon name="upload" /> Open a pattern file (.oxs)
            </button>
          </div>
        </Sheet>
      )}
      {importing && <ImportSheet result={importing} onClose={() => setImporting(null)} />}
      {shopFor && <ShoppingListSheet pattern={shopFor} onClose={() => setShopFor(null)} />}

      {exportFor && (
        <ExportSheet pattern={exportFor} onClose={() => setExportFor(null)} onDone={setToast} />
      )}

      {menuFor && (
        <Sheet title={menuFor.pattern.title} onClose={() => setMenuFor(null)}>
          <div className="menu">
            {!menuFor.pattern.draft && (
              <button
                type="button"
                onClick={() => navigate({ name: 'pattern', id: menuFor.pattern.id })}
              >
                <Icon name="stitch" /> Open
              </button>
            )}
            {(menuFor.pattern.draft || menuFor.pattern.source.kind === 'image') && (
              <button
                type="button"
                onClick={() => navigate({ name: 'edit', id: menuFor.pattern.id })}
              >
                <Icon name="sliders" /> {menuFor.pattern.draft ? 'Finish draft' : 'Edit pattern'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setExportFor(menuFor.pattern);
                setMenuFor(null);
              }}
            >
              <Icon name="printer" /> PDF
            </button>
            <button
              type="button"
              onClick={() => {
                setShopFor(menuFor.pattern);
                setMenuFor(null);
              }}
            >
              <Icon name="cart" /> Shopping list
            </button>
            <button
              type="button"
              onClick={() => {
                setRenaming(menuFor);
                setMenuFor(null);
              }}
            >
              <Icon name="pen" /> Rename
            </button>
            {brandCount > 1 && (
              <button
                type="button"
                onClick={() => {
                  setChanging(menuFor);
                  setMenuFor(null);
                }}
              >
                <Icon name="swap" /> Change threads
              </button>
            )}
            <button
              type="button"
              className="danger"
              onClick={() => {
                setDeleting(menuFor);
                setMenuFor(null);
              }}
            >
              <Icon name="trash" /> Delete
            </button>
          </div>
        </Sheet>
      )}

      {renaming && (
        <RenameSheet
          item={renaming}
          onClose={() => setRenaming(null)}
          onSave={async (title) => {
            await savePattern({ ...renaming.pattern, title, updatedAt: Date.now() });
            setRenaming(null);
            await load();
          }}
        />
      )}

      {deleting && (
        <Sheet title="Delete pattern" onClose={() => setDeleting(null)}>
          <p className="confirm-text">
            <strong>{deleting.pattern.title}</strong> and its progress will be removed from this
            device.
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={async () => {
                await deletePattern(deleting.pattern.id);
                setDeleting(null);
                await load();
              }}
            >
              <Icon name="trash" size={20} /> Delete
            </button>
          </div>
        </Sheet>
      )}

      {statsOpen && items && (
        <LibraryStatsSheet
          patterns={items
            .filter((it) => !it.pattern.draft)
            .map((it) => ({
              total: it.total,
              done: it.progress?.doneCount ?? 0,
              sessions: it.progress?.sessions ?? [],
            }))}
          onClose={() => setStatsOpen(false)}
        />
      )}

      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} onToast={setToast} />}

      {changing && (
        <ChangeThreadsSheet
          pattern={changing.pattern}
          onClose={() => setChanging(null)}
          onSave={async (p) => {
            await savePattern(p);
            setChanging(null);
            await load();
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function RenameSheet({
  item,
  onClose,
  onSave,
}: {
  item: Item;
  onClose(): void;
  onSave(t: string): void;
}) {
  const [title, setTitle] = useState(item.pattern.title);
  return (
    <Sheet title="Rename" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) onSave(title.trim());
        }}
      >
        <input
          className="search"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
        />
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!title.trim()}>
            <Icon name="check" size={20} /> Save
          </button>
        </div>
      </form>
    </Sheet>
  );
}
