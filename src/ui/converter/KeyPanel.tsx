import { paletteKey } from '../../core/pattern/edits';
import type { PaletteEntry } from '../../core/pattern/model';
import { Icon } from '../components/Icon';
import { Swatch } from '../components/controls';
import { EquivalentNote } from '../components/ThreadLabel';
import { threadCode, useEquivalentBrand } from '../components/threadText';

export function KeyPanel({
  palette,
  counts,
  selected,
  merging,
  onSelect,
  onMergeStart,
  onReplace,
  onUnstitch,
  onCancel,
}: {
  palette: PaletteEntry[];
  counts: ArrayLike<number>;
  selected: number | null;
  merging: boolean;
  onSelect(i: number): void;
  onMergeStart(): void;
  onReplace(): void;
  onUnstitch(): void;
  onCancel(): void;
}) {
  const eqBrand = useEquivalentBrand();
  return (
    <div className="key">
      <ul className={`key-list ${merging ? 'merging' : ''}`}>
        {palette.map((p, i) => (
          <li key={paletteKey(p)}>
            <button
              type="button"
              className={`key-row ${selected === i ? 'selected' : ''}`}
              onClick={() => onSelect(i)}
              disabled={merging && selected === i}
            >
              <Swatch rgb={p.rgb} symbol={p.symbol} />
              <span className="code">{threadCode(p)}</span>
              <span className="name">
                {p.name} <EquivalentNote entry={p} brand={eqBrand} />
              </span>
              <span className="count">{counts[i]?.toLocaleString()}</span>
            </button>
            {selected === i && (
              <div className="key-actions">
                {merging ? (
                  <button type="button" className="chip" onClick={onCancel}>
                    <Icon name="close" size={18} /> Cancel
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="chip"
                      onClick={onMergeStart}
                      disabled={palette.length < 2}
                    >
                      <Icon name="merge" size={18} /> Merge
                    </button>
                    <button type="button" className="chip" onClick={onReplace}>
                      <Icon name="swap" size={18} /> Replace
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={onUnstitch}
                      title="Leave these stitches out (bare fabric)"
                    >
                      <Icon name="hide" size={18} /> Unstitch
                    </button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
