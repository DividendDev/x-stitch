import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProgressPhoto } from '../../core/pattern/model';
import { addPhoto, deletePhoto, listPhotos, newId } from '../../storage/repo';
import { IconButton } from '../components/controls';
import { Icon } from '../components/Icon';
import { fmtDate } from './format';
import { downscalePhoto } from './photo';

const pctText = (p: number) => `${p > 0 && p < 1 ? p.toFixed(1) : Math.floor(p)}%`;

/** Timeline of progress photos for one pattern, with a camera button to add one. */
export function PhotoStrip({ patternId, percent }: { patternId: string; percent: number }) {
  const [photos, setPhotos] = useState<ProgressPhoto[] | null>(null);
  const [viewing, setViewing] = useState<ProgressPhoto | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => listPhotos(patternId).then(setPhotos), [patternId]);
  useEffect(() => {
    void load();
  }, [load]);

  const urls = useMemo(
    () => new Map((photos ?? []).map((p) => [p.id, URL.createObjectURL(p.data)])),
    [photos],
  );
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const add = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const data = await downscalePhoto(file);
      await addPhoto({
        id: newId(),
        patternId,
        takenAt: Date.now(),
        percent,
        type: data.type,
        data,
      });
      await load();
    } catch (e) {
      setError((e as Error).message || 'Could not add the photo');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: ProgressPhoto) => {
    await deletePhoto(p.id);
    setViewing(null);
    setConfirmDelete(false);
    await load();
  };

  return (
    <section className="photos">
      <header>
        <h3>Progress photos</h3>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <Icon name="camera" size={20} /> {busy ? 'Saving…' : 'Add photo'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void add(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </header>
      {error && <p className="danger">{error}</p>}
      {photos && photos.length === 0 && (
        <p className="muted">Take a photo now and then to see your work grow.</p>
      )}
      {photos && photos.length > 0 && (
        <ol className="photo-strip">
          {photos.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setViewing(p)}
                aria-label={`Photo from ${fmtDate(p.takenAt)}`}
              >
                <img src={urls.get(p.id)} alt="" loading="lazy" />
                <span className="photo-meta">
                  {fmtDate(p.takenAt)} · {pctText(p.percent)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {viewing && (
        <div
          className="photo-viewer"
          role="dialog"
          aria-modal="true"
          aria-label="Progress photo"
          onPointerDown={(e) => e.target === e.currentTarget && setViewing(null)}
        >
          <img src={urls.get(viewing.id)} alt={`Progress on ${fmtDate(viewing.takenAt)}`} />
          <div className="photo-viewer-bar">
            <span>
              {fmtDate(viewing.takenAt)} · {pctText(viewing.percent)} done
            </span>
            <div className="spacer" />
            {confirmDelete ? (
              <>
                <button type="button" className="chip" onClick={() => setConfirmDelete(false)}>
                  Keep
                </button>
                <button type="button" className="chip danger" onClick={() => void remove(viewing)}>
                  <Icon name="trash" size={18} /> Delete
                </button>
              </>
            ) : (
              <IconButton
                icon="trash"
                label="Delete photo"
                onClick={() => setConfirmDelete(true)}
              />
            )}
            <IconButton
              icon="close"
              label="Close"
              onClick={() => {
                setViewing(null);
                setConfirmDelete(false);
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
