import { useMemo, useState } from 'react';
import type { Pattern } from '../../core/pattern/model';
import { shoppingList, shoppingText } from '../../core/stash/stash';
import { setOwned, useStash } from '../app/stash';
import { Swatch } from '../components/controls';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';

/** Threads to buy for a pattern, given the stash. Ticking a row adds it to the stash. */
export function ShoppingListSheet({ pattern, onClose }: { pattern: Pattern; onClose(): void }) {
  const stash = useStash();
  const list = useMemo(() => shoppingList(pattern, stash), [pattern, stash]);
  const toBuy = list.filter((n) => n.buy > 0);
  const owned = list.filter((n) => n.buy === 0);
  const [note, setNote] = useState<string | null>(null);
  const code = (t: { brand: string; code: string }) =>
    t.brand === 'DMC' ? t.code : `${t.brand} ${t.code}`;

  const share = async () => {
    const text = shoppingText(pattern.title, list);
    try {
      if (navigator.share) await navigator.share({ title: `${pattern.title} threads`, text });
      else {
        await navigator.clipboard.writeText(text);
        setNote('Copied');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote('Could not share');
    }
  };

  return (
    <Sheet title="Shopping list" onClose={onClose}>
      <p className="muted">
        {toBuy.length
          ? `${toBuy.reduce((a, n) => a + n.buy, 0)} skeins of ${toBuy.length} threads to buy. Tick what you've bought to add it to your stash.`
          : 'You have every thread this pattern needs.'}
      </p>
      <ul className="shop-list">
        {toBuy.map((n) => (
          <li key={n.key}>
            <label>
              <input
                type="checkbox"
                checked={false}
                onChange={() => void setOwned([{ key: n.key, skeins: n.have + n.buy }])}
                aria-label={`Bought ${n.buy} of ${code(n.thread)}`}
              />
              <Swatch rgb={n.rgb} />
              <span className="code">{code(n.thread)}</span>
              <span className="name">{n.name}</span>
              <span className="count">
                {n.buy}
                {n.have > 0 && <span className="muted"> (have {n.have})</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {owned.length > 0 && (
        <details className="shop-owned">
          <summary className="muted">{owned.length} threads already owned</summary>
          <ul className="shop-list">
            {owned.map((n) => (
              <li key={n.key}>
                <label>
                  <Icon name="check" size={18} />
                  <Swatch rgb={n.rgb} />
                  <span className="code">{code(n.thread)}</span>
                  <span className="name">{n.name}</span>
                  <span className="count muted">
                    {n.have}/{n.need}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={() => void share()}>
          <Icon name="share" size={20} /> {'share' in navigator ? 'Share' : 'Copy'}
        </button>
        {toBuy.length > 0 && (
          <button
            type="button"
            className="btn"
            onClick={() => void setOwned(toBuy.map((n) => ({ key: n.key, skeins: n.need })))}
          >
            <Icon name="check" size={20} /> Mark all as owned
          </button>
        )}
        {note && <span className="muted">{note}</span>}
      </div>
    </Sheet>
  );
}
