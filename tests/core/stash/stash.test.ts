import { describe, expect, it } from 'vitest';
import { EMPTY, type PaletteEntry, type Pattern } from '../../../src/core/pattern/model';
import { skeinsToBuy } from '../../../src/core/pattern/stats';
import { shoppingList, shoppingText, threadUsage } from '../../../src/core/stash/stash';

const entry = (code: string, extra: Partial<PaletteEntry> = {}): PaletteEntry => ({
  thread: { brand: 'DMC', code },
  name: `Thread ${code}`,
  rgb: [10, 20, 30],
  symbol: code,
  ...extra,
});

function pattern(cells: number[], palette: PaletteEntry[], extra: Partial<Pattern> = {}): Pattern {
  return {
    id: 'p',
    title: 'Test',
    width: cells.length,
    height: 1,
    fabricCount: 14,
    palette,
    cells: Uint16Array.from(cells),
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  } as Pattern;
}

describe('shopping list', () => {
  it('needs the same skeins as the key for plain threads', () => {
    const cells = new Array(3000).fill(0);
    const p = pattern(cells, [entry('310')]);
    const [row] = shoppingList(p, new Map());
    expect(row.need).toBe(skeinsToBuy(3000, 14));
    expect(row.buy).toBe(row.need);
  });

  it('subtracts what is owned', () => {
    const p = pattern(new Array(3000).fill(0), [entry('310')]);
    const [row] = shoppingList(p, new Map([['DMC:310', 1]]));
    expect(row.have).toBe(1);
    expect(row.buy).toBe(Math.max(0, row.need - 1));
    expect(shoppingList(p, new Map([['DMC:310', 9]]))[0].buy).toBe(0);
  });

  it('splits blends into one strand of each thread and merges shared threads', () => {
    const blend = entry('310', {
      blend: { thread: { brand: 'DMC', code: '317' }, name: 'Thread 317', rgb: [1, 1, 1] },
    });
    const p = pattern([0, 1, 1, EMPTY], [entry('317'), blend]);
    const usage = threadUsage(p);
    expect([...usage.keys()].sort()).toEqual(['DMC:310', 'DMC:317']);
    // 317 is used alone (1 cross, 2 strands) and in the blend (2 crosses, 1 strand).
    expect(usage.get('DMC:317')!.skeins).toBeCloseTo(usage.get('DMC:310')!.skeins * 2);
  });

  it('counts part stitches, backstitch and knots', () => {
    const p = pattern([EMPTY], [entry('310'), entry('blanc')], {
      partials: [{ x: 0, y: 0, palette: 0, kind: 'half', dir: '/' }],
      backstitches: [{ x1: 0, y1: 0, x2: 1, y2: 0, palette: 1 }],
      knots: [{ x: 0, y: 0, palette: 1 }],
    });
    const list = shoppingList(p, new Map());
    expect(list.map((r) => r.key)).toEqual(['DMC:310', 'DMC:blanc']);
    expect(list.every((r) => r.need === 1)).toBe(true);
  });

  it('formats the list as text', () => {
    const p = pattern(new Array(10).fill(0), [entry('310')]);
    expect(shoppingText('Fox', shoppingList(p, new Map()))).toBe(
      'Fox – threads to buy\n1 × DMC 310  Thread 310',
    );
    expect(shoppingText('Fox', shoppingList(p, new Map([['DMC:310', 1]])))).toBe(
      'Fox: nothing to buy.',
    );
  });
});
