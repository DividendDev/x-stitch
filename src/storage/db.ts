import { Dexie, type EntityTable } from 'dexie';
import type { Pattern, Progress } from '../core/pattern/model';

export interface SettingRow {
  key: string;
  value: unknown;
}

export const db = new Dexie('x-stitch') as Dexie & {
  patterns: EntityTable<Pattern, 'id'>;
  progress: EntityTable<Progress, 'patternId'>;
  settings: EntityTable<SettingRow, 'key'>;
};

db.version(1).stores({
  patterns: 'id, updatedAt',
  progress: 'patternId',
  settings: 'key',
});
