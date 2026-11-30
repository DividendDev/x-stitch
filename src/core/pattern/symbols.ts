/**
 * Chart symbols, most legible first. Every glyph is in the WinAnsi set so the
 * standard PDF fonts can draw it as well as the canvas.
 */
export const SYMBOLS: readonly string[] = [
  '×',
  '+',
  '=',
  '#',
  '%',
  '@',
  '&',
  '$',
  '§',
  '¶',
  '©',
  '®',
  '°',
  '±',
  '÷',
  '¥',
  '£',
  '¢',
  '¤',
  'Ø',
  'Æ',
  'Œ',
  'ß',
  'Þ',
  '?',
  '!',
  '*',
  '<',
  '>',
  '~',
  '^',
  '«',
  '»',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'J',
  'K',
  'L',
  'M',
  'N',
  'P',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'a',
  'b',
  'd',
  'e',
  'g',
  'h',
  'k',
  'm',
  'n',
  'q',
  'r',
  't',
  'y',
];

/** First symbol not in `used`. Falls back to numbered symbols past the table. */
export function nextSymbol(used: Iterable<string>): string {
  const taken = new Set(used);
  for (const s of SYMBOLS) if (!taken.has(s)) return s;
  for (let i = 10; ; i++) if (!taken.has(String(i))) return String(i);
}

export function assignSymbols(count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(nextSymbol(out));
  return out;
}
