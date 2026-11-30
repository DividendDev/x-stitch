import { describe, expect, it } from 'vitest';
import { ThreadLibrary } from '../../../src/core/palette/brands';
import type { ThreadChartData } from '../../../src/core/palette/charts';
import { normCode, parseCodeList, splitBrandCode } from '../../../src/core/palette/codes';
import { parseThreadCsv, parseThreadPack } from '../../../src/core/palette/pack';
import { DMC } from '../../../src/core/palette/threads';

const lucas: ThreadChartData = {
  id: 'Luca-S',
  name: 'Luca-S',
  threads: [
    { code: '01', name: 'pink', rgb: [235, 184, 184] },
    { code: '100', name: 'dark', rgb: [56, 19, 27] },
  ],
  equivalents: {
    '01': [
      { brand: 'DMC', code: '3713' },
      { brand: 'Anchor', code: '1020' },
    ],
  },
  source: 'pack',
  updatedAt: 1,
};

describe('codes', () => {
  it('normalises codes across brand spellings', () => {
    expect(normCode('001')).toBe('1');
    expect(normCode('01')).toBe(normCode('1'));
    expect(normCode('White')).toBe(normCode('BLANC'));
    expect(normCode('B5200')).toBe('b5200');
  });

  it('splits conversion-chart cells', () => {
    expect(parseCodeList('353/20')).toEqual(['353', '20']);
    expect(parseCodeList('351, 350')).toEqual(['351', '350']);
    expect(parseCodeList('517-3842')).toEqual(['517', '3842']);
    expect(parseCodeList('355A,370A')).toEqual(['355A', '370A']);
    expect(parseCodeList('X')).toEqual([]);
    expect(parseCodeList(' - ')).toEqual([]);
    expect(parseCodeList('blanc')).toEqual(['Blanc']);
  });

  it('splits brand and code', () => {
    expect(splitBrandCode('DMC    310')).toEqual({ brand: 'DMC', code: '310' });
    expect(splitBrandCode('Madeira Silk 0801')).toEqual({ brand: 'Madeira Silk', code: '0801' });
    expect(splitBrandCode('310')).toEqual({ brand: null, code: '310' });
  });
});

describe('thread packs and CSV', () => {
  it('parses a pack and drops invalid colours', () => {
    const json = JSON.stringify({
      format: 'x-stitch-threads',
      version: 1,
      brands: [
        { ...lucas, threads: [...lucas.threads, { code: 'bad', name: '', rgb: [300, 0, 0] }] },
      ],
    });
    const [b] = parseThreadPack(json, 5);
    expect(b.threads).toHaveLength(2);
    expect(b.source).toBe('pack');
    expect(b.updatedAt).toBe(5);
    expect(() => parseThreadPack('{"format":"other"}')).toThrow('Not a thread chart');
  });

  it('parses CSV with hex and equivalents columns', () => {
    const csv =
      'Code,Name,Hex,DMC\n01,Pink,#EBB8B8,3713\n"08","Peach, light",e8b09c,353/20\n09,,zzz,X\n';
    const c = parseThreadCsv(csv, { id: 'Luca-S' });
    expect(c.threads).toEqual([
      { code: '01', name: 'Pink', rgb: [235, 184, 184] },
      { code: '08', name: 'Peach, light', rgb: [232, 176, 156] },
    ]);
    expect(c.equivalents!['08']).toEqual([
      { brand: 'DMC', code: '353' },
      { brand: 'DMC', code: '20' },
    ]);
  });

  it('parses CSV with r,g,b columns', () => {
    const c = parseThreadCsv('code;r;g;b\n1;1;2;3', { id: 'X' });
    expect(c.threads[0].rgb).toEqual([1, 2, 3]);
    expect(() => parseThreadCsv('code,name\n1,a', { id: 'X' })).toThrow('hex');
  });
});

describe('ThreadLibrary', () => {
  const lib = new ThreadLibrary([lucas]);

  it('always includes DMC and finds threads by normalised code', () => {
    expect(lib.brands().map((b) => b.id)).toEqual(['DMC', 'Luca-S']);
    expect(lib.threads(['DMC'])).toHaveLength(DMC.length);
    expect(lib.find({ brand: 'Luca-S', code: '1' })?.code).toBe('01');
    expect(lib.find({ brand: 'DMC', code: 'White' })?.code).toBe('Blanc');
  });

  it('uses official equivalents in both directions', () => {
    const fwd = lib.equivalents({ brand: 'Luca-S', code: '01' }, 'DMC');
    expect(fwd[0]).toMatchObject({ kind: 'official', thread: { code: '3713' } });
    const back = lib.equivalents({ brand: 'DMC', code: '3713' }, 'Luca-S');
    expect(back[0]).toMatchObject({ kind: 'official', thread: { code: '01' } });
  });

  it('falls back to the nearest colour', () => {
    const e = lib.equivalents({ brand: 'Luca-S', code: '100' }, 'DMC');
    expect(e).toHaveLength(1);
    expect(e[0].kind).toBe('nearest');
    expect(e[0].dE).toBeLessThan(10);
    // Unknown thread with only a colour.
    const u = lib.equivalents({ brand: 'Mystery', code: '9', rgb: [0, 0, 0] }, 'DMC');
    expect(u[0].thread.code).toBe('310');
  });

  it('returns nothing for brands not loaded', () => {
    expect(lib.equivalents({ brand: 'DMC', code: '310' }, 'Anchor')).toEqual([]);
  });
});
