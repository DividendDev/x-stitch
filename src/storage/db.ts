import { Dexie, type EntityTable } from 'dexie';
import type { ThreadChartData } from '../core/palette/charts';
import type { Pattern, ProgressPhoto, Progress, Tombstone } from '../core/pattern/model';
import type { StashItem } from '../core/stash/stash';

export interface SettingRow {
  key: string;
  value: unknown;
}

/** Persisted undo stack for one pattern (see core/progress/historyCodec). */
export interface HistoryRow {
  patternId: string;
  data: string;
  updatedAt: number;
}

export const db = new Dexie('x-stitch') as Dexie & {
  patterns: EntityTable<Pattern, 'id'>;
  progress: EntityTable<Progress, 'patternId'>;
  settings: EntityTable<SettingRow, 'key'>;
  threadCharts: EntityTable<ThreadChartData, 'id'>;
  stash: EntityTable<StashItem, 'key'>;
  history: EntityTable<HistoryRow, 'patternId'>;
  photos: EntityTable<ProgressPhoto, 'id'>;
  deleted: EntityTable<Tombstone, 'key'>;
};

db.version(1).stores({
  patterns: 'id, updatedAt',
  progress: 'patternId',
  settings: 'key',
});

db.version(2).stores({
  patterns: 'id, updatedAt',
  progress: 'patternId',
  settings: 'key',
  threadCharts: 'id',
  stash: 'key',
  history: 'patternId',
  photos: 'id, patternId',
  deleted: 'key',
});
