import { useMemo, useState } from 'react';
import { paginate } from '../../core/chart/layout';
import {
  CELL_SIZES,
  normalizePdfOptions,
  pageGrid,
  PAPER,
  pdfOptionsKey,
  type ChartStyle,
  type Paper,
  type PdfOptions,
} from '../../core/chart/pdfLayout';
import type { Pattern } from '../../core/pattern/model';
import { exportPdf } from '../app/exportPdf';
import { useSetting } from '../app/settings';
import { useThreadLibrary } from '../app/threads';
import { Segmented } from './controls';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

/** PDF export options (saved per pattern) and the export button. */
export function ExportSheet({
  pattern,
  onClose,
  onDone,
}: {
  pattern: Pattern;
  onClose(): void;
  onDone?(message: string): void;
}) {
  const [stored, setStored] = useSetting<Partial<PdfOptions> | null>(
    pdfOptionsKey(pattern.id),
    null,
  );
  const o = normalizePdfOptions(stored);
  const set = (patch: Partial<PdfOptions>) => setStored({ ...o, ...patch });
  const lib = useThreadLibrary();
  const brands = lib.brands().filter((b) => b.id !== pattern.palette[0]?.thread.brand);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pages = useMemo(() => {
    const g = pageGrid(o);
    return paginate(pattern.width, pattern.height, g.perX, g.perY, g.overlap).pages.length;
  }, [o, pattern.width, pattern.height]);

  return (
    <Sheet title="Export PDF" onClose={onClose}>
      <div className="field">
        <span className="field-label">Paper</span>
        <Segmented<Paper>
          label="Paper"
          value={o.paper}
          onChange={(paper) => set({ paper })}
          options={(Object.keys(PAPER) as Paper[]).map((k) => ({
            value: k,
            label: PAPER[k].label,
          }))}
        />
      </div>
      <div className="field">
        <span className="field-label">Square size</span>
        <Segmented<number>
          label="Square size"
          value={o.cellMm}
          onChange={(cellMm) => set({ cellMm })}
          options={CELL_SIZES.map((c) => ({
            value: c,
            label: c === 4.5 ? 'Large print' : `${c} mm`,
          }))}
        />
      </div>
      <div className="field">
        <span className="field-label">Chart style</span>
        <Segmented<ChartStyle>
          label="Chart style"
          value={o.style}
          onChange={(style) => set({ style })}
          options={[
            { value: 'symbols', label: 'Symbols' },
            { value: 'symbolsColour', label: 'Symbols on colour' },
            { value: 'colour', label: 'Colour blocks' },
          ]}
        />
      </div>
      {brands.length > 0 && (
        <div className="field">
          <span className="field-label">Equivalents in the key</span>
          <div className="chips" role="group" aria-label="Equivalents in the key">
            {[{ id: '', name: 'None' }, ...brands].map((b) => (
              <button
                key={b.id}
                type="button"
                className={`chip ${o.equivalents === b.id ? 'on' : ''}`}
                aria-pressed={o.equivalents === b.id}
                onClick={() => set({ equivalents: b.id })}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="muted">
        {pages} chart {pages === 1 ? 'page' : 'pages'} plus a cover and key.
      </p>
      {error && <p className="error">{error}</p>}
      <button
        type="button"
        className="btn primary wide"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const done = await exportPdf(pattern, o);
            onClose();
            if (done) onDone?.('PDF ready');
          } catch (e) {
            setError(`PDF failed: ${(e as Error).message}`);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Icon name="printer" size={20} /> {busy ? 'Preparing…' : 'Export PDF'}
      </button>
    </Sheet>
  );
}
