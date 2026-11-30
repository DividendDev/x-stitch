import type { ThreadRef } from '../pattern/model';
import type { ThreadChartData } from './charts';
import { parseCodeList } from './codes';
import type { RawThread } from './threads';

export const PACK_FORMAT = 'x-stitch-threads';

export interface ThreadPack {
  format: typeof PACK_FORMAT;
  version: 1;
  createdAt: number;
  brands: ThreadChartData[];
}

function validRaw(t: unknown): t is RawThread {
  const r = t as RawThread;
  return (
    !!r &&
    typeof r.code === 'string' &&
    typeof r.name === 'string' &&
    Array.isArray(r.rgb) &&
    r.rgb.length === 3 &&
    r.rgb.every((v) => Number.isFinite(v) && v >= 0 && v <= 255)
  );
}

/** Parse a thread pack file. Throws with a short message when it isn't one. */
export function parseThreadPack(json: string, now = Date.now()): ThreadChartData[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('Not a thread chart file');
  }
  const p = raw as Partial<ThreadPack>;
  if (!p || p.format !== PACK_FORMAT || !Array.isArray(p.brands))
    throw new Error('Not a thread chart file');
  return p.brands.map((b) => {
    if (!b || typeof b.id !== 'string' || !b.id.trim() || !Array.isArray(b.threads))
      throw new Error('Corrupt thread chart');
    const threads = b.threads.filter(validRaw);
    if (!threads.length) throw new Error(`No colours for ${b.id}`);
    return {
      id: b.id.trim(),
      name: typeof b.name === 'string' && b.name.trim() ? b.name.trim() : b.id.trim(),
      threads,
      equivalents: b.equivalents ?? undefined,
      derivedFrom: b.derivedFrom,
      source: 'pack' as const,
      updatedAt: now,
    };
  });
}

function parseHex(s: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Minimal CSV line splitter with quoted fields. */
function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/**
 * Parse a simple CSV chart. Needs a header row with `code` and either `hex`
 * or `r,g,b`; `name` is optional. Any other column named after a brand (e.g.
 * `dmc`, `anchor`) is read as that brand's equivalents ("353/20", "X").
 */
export function parseThreadCsv(
  text: string,
  brand: { id: string; name?: string },
  now = Date.now(),
): ThreadChartData {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('CSV has no rows');
  const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const head = splitCsvLine(lines[0], sep).map((h) => h.toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const ci = col('code');
  const hi = Math.max(col('hex'), col('color'), col('colour'));
  const [ri, gi, bi] = [col('r'), col('g'), col('b')];
  const ni = col('name');
  if (ci < 0 || (hi < 0 && (ri < 0 || gi < 0 || bi < 0)))
    throw new Error('CSV needs code and hex (or r, g, b) columns');
  const known = new Set(['code', 'hex', 'color', 'colour', 'r', 'g', 'b', 'name']);
  const eqCols = head
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => h && !known.has(h))
    .map(({ h, i }) => ({ brand: h === 'dmc' ? 'DMC' : h[0].toUpperCase() + h.slice(1), i }));

  const threads: RawThread[] = [];
  const equivalents: Record<string, ThreadRef[]> = {};
  for (const line of lines.slice(1)) {
    const f = splitCsvLine(line, sep);
    const code = f[ci];
    if (!code) continue;
    const rgb =
      hi >= 0 ? parseHex(f[hi] ?? '') : ([+f[ri], +f[gi], +f[bi]] as [number, number, number]);
    if (!rgb || !rgb.every((v) => Number.isFinite(v) && v >= 0 && v <= 255)) continue;
    threads.push({ code, name: ni >= 0 ? f[ni] || '' : '', rgb });
    const eq = eqCols.flatMap(({ brand: b, i }) =>
      parseCodeList(f[i] ?? '').map((c) => ({ brand: b, code: c })),
    );
    if (eq.length) equivalents[code] = eq;
  }
  if (!threads.length) throw new Error('CSV has no usable colours');
  const id = brand.id.trim();
  return {
    id,
    name: brand.name?.trim() || id,
    threads,
    equivalents: Object.keys(equivalents).length ? equivalents : undefined,
    source: 'csv',
    updatedAt: now,
  };
}
