import type { PaletteEntry } from '../../core/pattern/model';
import { useSetting } from '../app/settings';

/** "310", "Luca-S 01", or "310 + 317" for a blend. */
export function threadCode(p: Pick<PaletteEntry, 'thread' | 'blend'>): string {
  const one = (t: { brand: string; code: string }) =>
    t.brand === 'DMC' ? t.code : `${t.brand} ${t.code}`;
  return p.blend ? `${one(p.thread)} + ${one(p.blend.thread)}` : one(p.thread);
}

/** The brand chosen in Settings for showing equivalents ('' = off). */
export function useEquivalentBrand(): string {
  return useSetting<string>('equivalentBrand', '')[0];
}
