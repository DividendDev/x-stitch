import { useEffect, useMemo, useState } from 'react';
import type { OxsResult } from '../../core/import/oxs';
import type { Pattern } from '../../core/pattern/model';
import { newId, savePattern } from '../../storage/repo';
import { navigate } from '../app/router';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { chartThumbnail } from '../converter/image';
import { checkQuality } from '../../core/pattern/quality';
import { QualityCard } from '../components/QualityCard';

/** Preview of a parsed pattern file; saving it opens the tracker. */
export function ImportSheet({ result, onClose }: { result: OxsResult; onClose(): void }) {
  const { pattern: parsed, warnings, counts } = result;
  const [title, setTitle] = useState(parsed.title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thumb = useMemo(
    () =>
      chartThumbnail(
        parsed.width,
        parsed.height,
        parsed.cells,
        parsed.palette,
        240,
        parsed.fabric?.rgb,
      ),
    [parsed],
  );
  useEffect(() => setTitle(parsed.title), [parsed]);
  const quality = useMemo(() => checkQuality({ ...parsed, source: undefined }), [parsed]);

  const save = async () => {
    setSaving(true);
    try {
      const now = Date.now();
      const pattern: Pattern = {
        ...parsed,
        title: title.trim() || parsed.title,
        id: newId(),
        thumbnail: thumb,
        createdAt: now,
        updatedAt: now,
      };
      await savePattern(pattern);
      navigate({ name: 'pattern', id: pattern.id });
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const extras = [
    counts.partial && `${counts.partial.toLocaleString()} part`,
    counts.backstitch && `${counts.backstitch.toLocaleString()} backstitch`,
    counts.knot && `${counts.knot.toLocaleString()} knots`,
  ].filter(Boolean);

  return (
    <Sheet title="Import pattern" onClose={onClose}>
      <div className="import-preview">
        <img src={thumb} alt="" />
        <div>
          <label className="field">
            <span className="field-label">Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <p className="muted">
            {parsed.width} × {parsed.height} stitches · {parsed.fabricCount}-count{' '}
            {parsed.fabric?.name.toLowerCase() ?? 'white'} fabric
            <br />
            {parsed.palette.length} colours · {counts.full.toLocaleString()} full stitches
            {extras.length > 0 && ` · ${extras.join(' · ')}`}
          </p>
        </div>
      </div>
      <QualityCard report={quality} />
      {warnings.length > 0 && (
        <ul className="import-warnings">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {error && <p className="danger">{error}</p>}
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
          <Icon name="check" size={20} /> Import
        </button>
      </div>
    </Sheet>
  );
}
