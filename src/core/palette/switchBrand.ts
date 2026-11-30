import type { ColourEdit } from '../pattern/edits';
import type { PaletteEntry } from '../pattern/model';
import type { ThreadLibrary } from './brands';
import type { Thread } from './threads';

export interface SwitchStep {
  index: number;
  from: PaletteEntry;
  to: Thread | null;
  kind: 'official' | 'nearest' | 'same' | 'none';
  dE: number;
}

/** For each palette entry, the thread it becomes in `target` (official equivalent, else nearest). */
export function planBrandSwitch(
  palette: readonly PaletteEntry[],
  lib: ThreadLibrary,
  target: string,
): SwitchStep[] {
  return palette.map((from, index) => {
    if (from.thread.brand === target && !from.blend)
      return { index, from, to: lib.find(from.thread) ?? null, kind: 'same', dE: 0 };
    // A blend becomes the single thread nearest its mixed colour.
    const ref = from.blend
      ? { brand: '', code: '', rgb: from.rgb }
      : { ...from.thread, rgb: from.rgb };
    const [e] = lib.equivalents(ref, target);
    return e
      ? { index, from, to: e.thread, kind: from.blend ? 'nearest' : e.kind, dE: e.dE }
      : { index, from, to: null, kind: 'none', dE: 0 };
  });
}

/** Colour edits that apply a plan; threads that land on the same target merge. */
export function brandSwitchEdits(plan: readonly SwitchStep[]): ColourEdit[] {
  return plan
    .filter((s) => s.to && s.kind !== 'same')
    .map((s) => ({
      kind: 'replace' as const,
      from: s.from.thread,
      to: { brand: s.to!.brand, code: s.to!.code, name: s.to!.name, rgb: s.to!.rgb },
    }));
}
