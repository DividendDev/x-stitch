import { useCallback, useEffect, useState } from 'react';
import { getSetting, setSetting } from '../../storage/repo';

/** A persisted setting (IndexedDB) exposed as React state. */
export function useSetting<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    let live = true;
    void getSetting(key, fallback).then((v) => live && setValue(v));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      void setSetting(key, v);
    },
    [key],
  );
  return [value, set];
}
