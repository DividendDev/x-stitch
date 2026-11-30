import { describe, expect, it } from 'vitest';
import { assignSymbols, nextSymbol, SYMBOLS } from '../../../src/core/pattern/symbols';

// WinAnsi (cp1252) printable range used by the standard PDF fonts.
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const isWinAnsi = (c: string) => {
  const code = c.charCodeAt(0);
  return (
    c.length === 1 &&
    ((code >= 0x21 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff) || WIN_ANSI_EXTRA.includes(c))
  );
};

describe('symbols', () => {
  it('has enough unique WinAnsi symbols for 60 colours', () => {
    expect(new Set(SYMBOLS).size).toBe(SYMBOLS.length);
    expect(SYMBOLS.length).toBeGreaterThanOrEqual(60);
    for (const s of SYMBOLS) expect(isWinAnsi(s)).toBe(true);
  });

  it('assigns unique symbols, overflowing to numbers', () => {
    const s = assignSymbols(SYMBOLS.length + 3);
    expect(new Set(s).size).toBe(s.length);
    expect(s.slice(-3)).toEqual(['10', '11', '12']);
    expect(nextSymbol(['×'])).toBe('+');
  });
});
