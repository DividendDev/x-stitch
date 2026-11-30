import { useMemo, useState } from 'react';
import { normCode } from '../../core/palette/codes';
import { threadKey } from '../../core/pattern/model';
import { navigate } from '../app/router';
import { changeOwned, useStash } from '../app/stash';
import { useThreadLibrary } from '../app/threads';
import { IconButton, Swatch } from '../components/controls';

/** The thread stash: skeins owned per thread, by brand. */
export function ThreadsScreen() {
  const lib = useThreadLibrary();
  const stash = useStash();
  const brands = lib.brands().filter((b) => !b.derivedFrom);
  const [brand, setBrand] = useState('DMC');
  const [q, setQ] = useState('');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const active = brands.some((b) => b.id === brand) ? brand : 'DMC';

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return lib
      .threads([active])
      .filter((t) => !ownedOnly || (stash.get(threadKey(t)) ?? 0) > 0)
      .filter(
        (t) => !s || normCode(t.code).startsWith(normCode(s)) || t.name.toLowerCase().includes(s),
      );
  }, [lib, active, q, ownedOnly, stash]);

  const ownedCount = (id: string) => [...stash.keys()].filter((k) => k.startsWith(`${id}:`)).length;

  return (
    <div className="screen threads">
      <header className="topbar">
        <IconButton icon="back" label="Library" onClick={() => navigate({ name: 'library' })} />
        <h1>Threads</h1>
        <div className="spacer" />
      </header>
      <main className="threads-body">
        <div className="threads-filters">
          {brands.length > 1 && (
            <div className="chips" role="radiogroup" aria-label="Brand">
              {brands.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={active === b.id}
                  className={`chip ${active === b.id ? 'on' : ''}`}
                  onClick={() => setBrand(b.id)}
                >
                  {b.name}
                  {ownedCount(b.id) > 0 && <span className="muted"> · {ownedCount(b.id)}</span>}
                </button>
              ))}
            </div>
          )}
          <input
            className="search"
            type="search"
            placeholder={`${active} code or name`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button
            type="button"
            className={`chip ${ownedOnly ? 'on' : ''}`}
            aria-pressed={ownedOnly}
            onClick={() => setOwnedOnly(!ownedOnly)}
          >
            Owned only
          </button>
        </div>
        {list.length === 0 && (
          <p className="muted empty-note">
            {ownedOnly ? `No ${active} threads in your stash yet.` : 'No matching threads.'}
          </p>
        )}
        <ul className="stash-list">
          {list.map((t) => {
            const key = threadKey(t);
            const n = stash.get(key) ?? 0;
            return (
              <li key={key} className={n > 0 ? 'owned' : ''}>
                <Swatch rgb={t.rgb} />
                <span className="code">{t.code}</span>
                <span className="name">{t.name}</span>
                <span className="stepper">
                  <IconButton
                    icon="minus"
                    label={`One fewer ${t.brand} ${t.code}`}
                    disabled={n === 0}
                    onClick={() => void changeOwned(key, -1)}
                  />
                  <span className="count" aria-label={`${n} skeins`}>
                    {n}
                  </span>
                  <IconButton
                    icon="plus"
                    label={`One more ${t.brand} ${t.code}`}
                    onClick={() => void changeOwned(key, 1)}
                  />
                </span>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
