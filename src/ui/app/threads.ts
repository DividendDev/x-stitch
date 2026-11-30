import { useSyncExternalStore } from 'react';
import { ThreadLibrary } from '../../core/palette/brands';
import type { ThreadChartData } from '../../core/palette/charts';
import { parseThreadCsv, parseThreadPack } from '../../core/palette/pack';
import { tombKey } from '../../core/backup/merge';
import { db } from '../../storage/db';
import { localChanged } from '../../storage/repo';

/**
 * The thread brands on this device: DMC (bundled) plus charts imported from a
 * thread pack or CSV. One shared instance, rebuilt when charts change.
 */
let library = new ThreadLibrary();
const listeners = new Set<() => void>();

function publish(charts: ThreadChartData[]) {
  library = new ThreadLibrary(charts);
  for (const fn of listeners) fn();
}

export async function loadThreadCharts(): Promise<void> {
  publish(await db.threadCharts.toArray());
}

export function getThreadLibrary(): ThreadLibrary {
  return library;
}

export function useThreadLibrary(): ThreadLibrary {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => library,
  );
}

/** Import a thread pack (.json) or a CSV chart. Returns the brand names added or updated. */
export async function importThreadFile(file: File, csvBrand?: string): Promise<string[]> {
  const text = await file.text();
  const now = Date.now();
  const charts = /\.csv$/i.test(file.name)
    ? [parseThreadCsv(text, { id: csvBrand || file.name.replace(/\.csv$/i, '') }, now)]
    : parseThreadPack(text, now);
  const usable = charts.filter((c) => c.id.toLowerCase() !== 'dmc');
  if (!usable.length) throw new Error('DMC is built in');
  await db.transaction('rw', db.threadCharts, db.deleted, async () => {
    await db.threadCharts.bulkPut(usable);
    await db.deleted.bulkDelete(usable.map((c) => tombKey.chart(c.id)));
  });
  await loadThreadCharts();
  localChanged();
  return usable.map((c) => c.name);
}

export async function removeThreadChart(id: string): Promise<void> {
  await db.transaction('rw', db.threadCharts, db.deleted, async () => {
    await db.threadCharts.delete(id);
    await db.deleted.put({ key: tombKey.chart(id), deletedAt: Date.now() });
  });
  await loadThreadCharts();
  localChanged();
}
