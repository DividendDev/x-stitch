/**
 * Thread code helpers. Brands write the same code differently ("01", "001",
 * "1"; "Blanc", "White"), so lookups compare normalised codes.
 */

const ALIASES: Record<string, string> = { white: 'blanc' };

export function normCode(code: string): string {
  const c = code.trim().replace(/\s+/g, '');
  if (/^\d+$/.test(c)) return String(Number(c));
  const lower = c.toLowerCase();
  return ALIASES[lower] ?? lower;
}

export function sameCode(a: string, b: string): boolean {
  return normCode(a) === normCode(b);
}

/**
 * Split a conversion-chart cell into codes: "353/20", "351, 350", "517-3842",
 * "355A,370A" → separate codes. "X", "x", "-" and empty mean none.
 */
export function parseCodeList(cell: string): string[] {
  return cell
    .split(/[/,;\-–]|\s+or\s+|\s+/i)
    .map((s) => s.trim())
    .filter((s) => s && !/^(x|-|none|n\/a)$/i.test(s))
    .map((s) => (/^blanc$/i.test(s) ? 'Blanc' : /^white$/i.test(s) ? 'Blanc' : s));
}

/** "DMC    310" / "DMC 310" / "Anchor 1" → { brand, code }; brand-less "310" → null brand. */
export function splitBrandCode(s: string): { brand: string | null; code: string } {
  const t = s.trim().replace(/\s+/g, ' ');
  const i = t.lastIndexOf(' ');
  if (i < 0) return { brand: null, code: t };
  return { brand: t.slice(0, i), code: t.slice(i + 1) };
}
