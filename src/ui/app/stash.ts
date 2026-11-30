import { useEffect, useState } from 'react';
import { listStash, putStash } from '../../storage/repo';

/** Skeins owned per thread key, shared by every screen. */
let stash = new Map<string, number>();
let loaded: Promise<void> | null = null;
const subscribers = new Set<(s: Map<string, number>) => void>();

function publish(next: Map<string, number>) {
  stash = next;
  for (const fn of subscribers) fn(stash);
}

export function loadStash(): Promise<void> {
  loaded ??= listStash().then((items) =>
    publish(new Map(items.filter((i) => i.skeins > 0).map((i) => [i.key, i.skeins]))),
  );
  return loaded;
}

/** Reload after a restore or sync changed the stash table. */
export function reloadStash(): Promise<void> {
  loaded = null;
  return loadStash();
}

export function useStash(): Map<string, number> {
  const [s, set] = useState(stash);
  useEffect(() => {
    subscribers.add(set);
    void loadStash();
    set(stash);
    return () => {
      subscribers.delete(set);
    };
  }, []);
  return s;
}

/** Set skeins owned for some threads. */
export async function setOwned(changes: { key: string; skeins: number }[]) {
  if (!changes.length) return;
  const next = new Map(stash);
  for (const c of changes) {
    if (c.skeins > 0) next.set(c.key, c.skeins);
    else next.delete(c.key);
  }
  publish(next);
  await putStash(changes);
}

/** Add `delta` skeins (may be negative) to what's owned now. */
export function changeOwned(key: string, delta: number) {
  return setOwned([{ key, skeins: Math.max(0, (stash.get(key) ?? 0) + delta) }]);
}
