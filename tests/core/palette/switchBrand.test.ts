import { describe, expect, it } from 'vitest';
import { ThreadLibrary } from '../../../src/core/palette/brands';
import { brandSwitchEdits, planBrandSwitch } from '../../../src/core/palette/switchBrand';
import { applyEdits } from '../../../src/core/pattern/edits';
import type { PaletteEntry } from '../../../src/core/pattern/model';

const lib = new ThreadLibrary([
  {
    id: 'Luca-S',
    name: 'Luca-S',
    threads: [
      { code: 'Black', name: 'Black', rgb: [10, 9, 14] },
      { code: '01', name: 'pink', rgb: [235, 184, 184] },
    ],
    equivalents: { Black: [{ brand: 'DMC', code: '310' }] },
    source: 'pack',
    updatedAt: 1,
  },
]);
const entry = (code: string, rgb: [number, number, number]): PaletteEntry => ({
  thread: { brand: 'DMC', code },
  name: code,
  rgb,
  symbol: '×',
});

describe('brand switch', () => {
  it('uses official equivalents, else nearest, and merges duplicates', () => {
    const palette = [
      entry('310', [0, 0, 0]),
      entry('3371', [30, 17, 8]),
      entry('3713', [255, 226, 226]),
    ];
    const plan = planBrandSwitch(palette, lib, 'Luca-S');
    expect(plan.map((s) => [s.to?.code, s.kind])).toEqual([
      ['Black', 'official'],
      ['Black', 'nearest'],
      ['01', 'nearest'],
    ]);
    const chart = applyEdits(
      { width: 3, height: 1, cells: Uint16Array.from([0, 1, 2]), palette },
      brandSwitchEdits(plan),
    );
    expect(chart.palette.map((p) => `${p.thread.brand} ${p.thread.code}`)).toEqual([
      'Luca-S Black',
      'Luca-S 01',
    ]);
    expect(Array.from(chart.cells)).toEqual([0, 0, 1]);
  });

  it('leaves threads already in the target brand alone', () => {
    const p: PaletteEntry = {
      ...entry('01', [235, 184, 184]),
      thread: { brand: 'Luca-S', code: '01' },
    };
    const [s] = planBrandSwitch([p], lib, 'Luca-S');
    expect(s.kind).toBe('same');
    expect(brandSwitchEdits([s])).toEqual([]);
  });
});
