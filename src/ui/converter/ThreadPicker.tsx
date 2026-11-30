import { useMemo, useState } from 'react';
import { rgbToLab } from '../../core/color/convert';
import { normCode } from '../../core/palette/codes';
import { threadsByDistance } from '../../core/palette/snap';
import type { Thread } from '../../core/palette/threads';
import { useThreadLibrary } from '../app/threads';
import { Sheet } from '../components/Sheet';
import { Swatch } from '../components/controls';

export function ThreadPicker({
  near,
  exclude,
  brand: initialBrand = 'DMC',
  onPick,
  onClose,
}: {
  near: readonly number[];
  /** threadKey of the thread being replaced. */
  exclude?: string;
  brand?: string;
  onPick(t: Thread): void;
  onClose(): void;
}) {
  const lib = useThreadLibrary();
  const brands = lib.brands();
  const [brand, setBrand] = useState(lib.has(initialBrand) ? initialBrand : 'DMC');
  const [q, setQ] = useState('');
  const sorted = useMemo(
    () => threadsByDistance(...rgbToLab(near[0], near[1], near[2]), lib.threads([brand])),
    [near, lib, brand],
  );
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const items = sorted.filter((t) => `${t.thread.brand}:${t.thread.code}` !== exclude);
    if (!s) return items.slice(0, 80);
    return items.filter(
      (t) =>
        normCode(t.thread.code).startsWith(normCode(s)) || t.thread.name.toLowerCase().includes(s),
    );
  }, [q, sorted, exclude]);

  return (
    <Sheet title="Thread" onClose={onClose}>
      {brands.length > 1 && (
        <div className="chips" role="radiogroup" aria-label="Brand">
          {brands.map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={brand === b.id}
              className={`chip ${brand === b.id ? 'on' : ''}`}
              onClick={() => setBrand(b.id)}
            >
              {b.name}
            </button>
          ))}
        </div>
      )}
      <input
        className="search"
        type="search"
        placeholder={`${brand} code or name`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      <ul className="thread-list">
        {list.map(({ thread, distance }) => (
          <li key={thread.code}>
            <button type="button" onClick={() => onPick(thread)}>
              <Swatch rgb={thread.rgb} />
              <span className="code">{thread.code}</span>
              <span className="name">{thread.name}</span>
              <span className="muted">ΔE {distance.toFixed(1)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
