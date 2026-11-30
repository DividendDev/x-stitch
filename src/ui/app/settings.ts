import { useCallback, useEffect, useState } from 'react';
import { getSetting, setSetting } from '../../storage/repo';

/** Values already read or written this session, shared by every hook using the key. */
const cache = new Map<string, unknown>();
const subscribers = new Map<string, Set<(v: unknown) => void>>();

export function writeSetting(key: string, value: unknown) {
  cache.set(key, value);
  for (const fn of subscribers.get(key) ?? []) fn(value);
  void setSetting(key, value);
}

/** A persisted setting (IndexedDB) exposed as React state, kept in sync across components. */
export function useSetting<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => (cache.has(key) ? (cache.get(key) as T) : fallback));
  useEffect(() => {
    let live = true;
    const fn = (v: unknown) => setValue(v as T);
    const set = subscribers.get(key) ?? new Set();
    set.add(fn);
    subscribers.set(key, set);
    if (!cache.has(key)) {
      void getSetting(key, fallback).then((v) => {
        if (!live) return;
        if (!cache.has(key)) cache.set(key, v);
        setValue(cache.get(key) as T);
      });
    }
    return () => {
      live = false;
      set.delete(fn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback((v: T) => writeSetting(key, v), [key]);
  return [value, set];
}
