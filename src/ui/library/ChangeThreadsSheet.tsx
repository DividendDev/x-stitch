import { useMemo, useState } from 'react';
import { applyEdits } from '../../core/pattern/edits';
import type { Pattern } from '../../core/pattern/model';
import { brandSwitchEdits, planBrandSwitch } from '../../core/palette/switchBrand';
import { useThreadLibrary } from '../app/threads';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { Swatch } from '../components/controls';
import { threadCode } from '../components/threadText';
import { chartThumbnail } from '../converter/image';

/** Convert every thread in a pattern to another brand (official equivalents first). */
export function ChangeThreadsSheet({
  pattern,
  onClose,
  onSave,
}: {
  pattern: Pattern;
  onClose(): void;
  onSave(p: Pattern): void;
}) {
  const lib = useThreadLibrary();
  const brands = lib.brands().filter((b) => !b.derivedFrom);
  const [target, setTarget] = useState(
    brands.find((b) => b.id !== pattern.palette[0]?.thread.brand)?.id ?? 'DMC',
  );
  const plan = useMemo(() => planBrandSwitch(pattern.palette, lib, target), [pattern, lib, target]);
  const result = useMemo(() => applyEdits(pattern, brandSwitchEdits(plan)), [pattern, plan]);

  return (
    <Sheet title="Change threads" onClose={onClose}>
      <div className="chips" role="radiogroup" aria-label="Brand">
        {brands.map((b) => (
          <button
            key={b.id}
            type="button"
            role="radio"
            aria-checked={target === b.id}
            className={`chip ${target === b.id ? 'on' : ''}`}
            onClick={() => setTarget(b.id)}
          >
            {b.name}
          </button>
        ))}
      </div>
      <ul className="switch-list">
        {plan.map((s) => (
          <li key={s.index}>
            <Swatch rgb={s.from.rgb} size={28} />
            <span className="code">{threadCode(s.from)}</span>
            <Icon name="arrow" size={16} />
            {s.to ? (
              <>
                <Swatch rgb={s.to.rgb} size={28} />
                <span className="code">{s.to.code}</span>
                <span className="muted">
                  {s.kind === 'official' ? '=' : s.kind === 'same' ? '' : `ΔE ${s.dE.toFixed(1)}`}
                </span>
              </>
            ) : (
              <span className="muted">—</span>
            )}
          </li>
        ))}
      </ul>
      <div className="sheet-actions">
        <span className="muted">
          {pattern.palette.length} → {result.palette.length}
        </span>
        <div className="spacer" />
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={() =>
            onSave({
              ...pattern,
              ...result,
              thumbnail: chartThumbnail(result.width, result.height, result.cells, result.palette),
              updatedAt: Date.now(),
            })
          }
        >
          <Icon name="check" size={20} /> Apply
        </button>
      </div>
    </Sheet>
  );
}
