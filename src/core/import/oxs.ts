/**
 * Reader for Open Cross Stitch (.oxs) files, the XML format written by Ursa
 * (MacStitch/WinStitch), XSPro, Embroiderly and others.
 * Format notes: https://github.com/embroidery-space/xsp-specs/blob/main/ursa/oxs.md
 */
import { ciede2000 } from '../color/ciede2000';
import { linearToSrgb, rgbToLab, srgbToLinear } from '../color/convert';
import {
  EMPTY,
  FABRICS,
  type Backstitch,
  type Corner,
  type Fabric,
  type Knot,
  type PaletteEntry,
  type PartStitch,
  type Pattern,
  type RGBTuple,
  type ThreadRef,
} from '../pattern/model';
import { assignSymbols } from '../pattern/symbols';
import { splitBrandCode } from '../palette/codes';
import { child, childrenNamed, parseXml, type XmlElement } from './xml';

/** A known thread, as the app's thread charts describe it. */
export interface KnownThread {
  brand: string;
  code: string;
  name: string;
  rgb: readonly number[];
}

export interface OxsOptions {
  /** Look a thread up in the app's charts (brand matched case-insensitively). */
  findThread?: (ref: ThreadRef) => KnownThread | undefined;
  /** Title to use when the file has none (e.g. the file name). */
  fallbackTitle?: string;
}

export type ImportedPattern = Omit<Pattern, 'id' | 'createdAt' | 'updatedAt' | 'thumbnail'>;

export interface OxsResult {
  pattern: ImportedPattern;
  warnings: string[];
  counts: { full: number; partial: number; backstitch: number; knot: number };
}

/** Largest chart side accepted. */
export const MAX_IMPORT_SIDE = 2000;

const num = (s: string | undefined): number => {
  if (s === undefined) return NaN;
  const t = s.trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
};
const int = (s: string | undefined) => {
  const v = num(s);
  return Number.isFinite(v) ? Math.floor(v) : NaN;
};
const isFalse = (s: string | undefined) => s !== undefined && /^(false|0|no)$/i.test(s.trim());

function hexRgb(s: string | undefined): RGBTuple | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(s?.trim() ?? '');
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** "DMC    310" → DMC 310; a bare "310" is taken as DMC. */
function threadRef(number: string): ThreadRef | null {
  const t = number.replace(/\[\+\]/g, ' ').trim();
  if (!t) return null;
  const { brand, code } = splitBrandCode(t);
  return { brand: brand ?? 'DMC', code };
}

interface FileThread {
  ref: ThreadRef | null;
  name: string;
  rgb: RGBTuple | null;
}

interface FileColour {
  main: FileThread;
  second?: FileThread;
  rgb: RGBTuple | null;
  strands?: number;
}

/** Split a palette item into its thread(s), recognising the ways writers mark blends. */
function readColour(item: XmlElement): FileColour {
  const a = item.attrs;
  const rgb = hexRgb(a.color);
  const strands = int(a.strands);
  const out = (main: FileThread, second?: FileThread): FileColour => ({
    main,
    second,
    rgb,
    strands: strands >= 1 && strands <= 6 ? strands : undefined,
  });

  // Embroiderly: <palette_item ...><blend number name color strands/>...</palette_item>
  const parts = childrenNamed(item, 'blend');
  if (parts.length >= 2) {
    const ft = (b: XmlElement): FileThread => ({
      ref: threadRef(b.attrs.number ?? ''),
      name: b.attrs.name ?? '',
      rgb: hexRgb(b.attrs.color),
    });
    return out(ft(parts[0]), ft(parts[1]));
  }

  const number = a.number ?? '';
  const name = a.name ?? '';
  // WinStitch: number "DMC 158 [+]" and name "DMC 158 [+] DMC 208", or both threads in number.
  if (number.includes('[+]')) {
    const source = /\[\+\]\s*\S/.test(number) ? number : name;
    const [x, y] = source.split('[+]').map((s) => s.trim());
    if (x && y) {
      return out(
        { ref: threadRef(x), name: '', rgb: null },
        { ref: threadRef(y), name: '', rgb: null },
      );
    }
  }
  return out({ ref: threadRef(number), name, rgb });
}

const FABRIC_DE = 4;

function fabricFrom(item: XmlElement | undefined): Fabric | undefined {
  const rgb = hexRgb(item?.attrs.color);
  if (!rgb) return undefined;
  const lab = rgbToLab(...rgb);
  let best: Fabric | undefined;
  let bestDe = FABRIC_DE;
  for (const f of FABRICS) {
    const l = rgbToLab(...f.rgb);
    const d = ciede2000(lab[0], lab[1], lab[2], l[0], l[1], l[2]);
    if (d < bestDe) [best, bestDe] = [f, d];
  }
  if (best) return { name: best.name, rgb: [...best.rgb] };
  const name = item?.attrs.name?.trim();
  return { name: name && !/^cloth$/i.test(name) ? name : 'Custom', rgb };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function parseOxs(src: string, options: OxsOptions = {}): OxsResult {
  let root: XmlElement;
  try {
    root = parseXml(src);
  } catch {
    throw new Error('This file is not a pattern file (.oxs).');
  }
  if (root.name !== 'chart') throw new Error('This file is not an Open Cross Stitch (.oxs) chart.');

  const warnings: string[] = [];
  const props = child(root, 'properties')?.attrs ?? {};

  // Palette: index 0 is the cloth.
  const items = childrenNamed(child(root, 'palette') ?? root, 'palette_item');
  const byIndex = new Map<number, XmlElement>();
  items.forEach((it, k) => {
    const idx = int(it.attrs.index);
    byIndex.set(Number.isFinite(idx) ? idx : k, it);
  });
  const fabric = fabricFrom(byIndex.get(0));

  // Stitches reference file palette indices; collect them first, then keep used colours only.
  const fullEls = childrenNamed(child(root, 'fullstitches') ?? root, 'stitch');
  const partEls = childrenNamed(child(root, 'partstitches') ?? root, 'partstitch');
  const backEls = childrenNamed(child(root, 'backstitches') ?? root, 'backstitch');
  const objEls = childrenNamed(child(root, 'ornaments_inc_knots_and_beads') ?? root, 'object');

  // Chart size: the declared size, grown to fit any stitch beyond it.
  let width = int(props.chartwidth);
  let height = int(props.chartheight);
  let maxX = -1;
  let maxY = -1;
  for (const s of fullEls) {
    maxX = Math.max(maxX, int(s.attrs.x));
    maxY = Math.max(maxY, int(s.attrs.y));
  }
  for (const s of partEls) {
    maxX = Math.max(maxX, int(s.attrs.x));
    maxY = Math.max(maxY, int(s.attrs.y));
  }
  if (!(width > 0)) width = maxX + 1;
  if (!(height > 0)) height = maxY + 1;
  if (maxX >= width || maxY >= height) {
    width = Math.max(width, maxX + 1);
    height = Math.max(height, maxY + 1);
    warnings.push('Some stitches lie outside the stated chart size; the chart was enlarged.');
  }
  if (!(width > 0 && height > 0)) throw new Error('The pattern file has no stitches.');
  if (width > MAX_IMPORT_SIDE || height > MAX_IMPORT_SIDE)
    throw new Error(`The chart is too large (${width} × ${height}).`);

  const used = new Map<number, number>(); // file index → new palette index
  const order: number[] = [];
  let badColour = 0;
  const colourOf = (v: string | undefined): number | null => {
    const idx = int(v);
    if (!(idx > 0)) return null; // 0 = cloth, missing = nothing
    if (!byIndex.has(idx)) {
      badColour++;
      return null;
    }
    let p = used.get(idx);
    if (p === undefined) {
      p = order.length;
      used.set(idx, p);
      order.push(idx);
    }
    return p;
  };

  let outside = 0;
  const inside = (x: number, y: number) => {
    const ok = x >= 0 && y >= 0 && x < width && y < height;
    if (!ok) outside++;
    return ok;
  };

  // Full stitches.
  const cells = new Uint16Array(width * height).fill(EMPTY);
  for (const s of fullEls) {
    const x = int(s.attrs.x);
    const y = int(s.attrs.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const p = colourOf(s.attrs.palindex);
    if (p === null || !inside(x, y)) continue;
    cells[y * width + x] = p;
  }

  // Part stitches.
  const partials: PartStitch[] = [];
  const tri = (x: number, y: number, v: string | undefined, corner: Corner) => {
    const p = colourOf(v);
    if (p !== null) partials.push({ x, y, palette: p, kind: 'threeQuarter', corner });
  };
  const half = (x: number, y: number, palette: number, dir: '/' | '\\') =>
    partials.push({ x, y, palette, kind: 'half', dir });
  let unknownPart = 0;
  for (const s of partEls) {
    const a = s.attrs;
    const x = int(a.x);
    const y = int(a.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y)) continue;
    switch (int(a.direction)) {
      case 1: // split along '\': palindex1 bottom-left triangle, palindex2 top-right
        tri(x, y, a.palindex1, 'bl');
        tri(x, y, a.palindex2, 'tr');
        break;
      case 2: // split along '/': palindex1 top-left, palindex2 bottom-right
        tri(x, y, a.palindex1, 'tl');
        tri(x, y, a.palindex2, 'br');
        break;
      case 3:
      case 4: {
        const p = colourOf(a.palindex1) ?? colourOf(a.palindex2);
        if (p !== null) half(x, y, p, int(a.direction) === 3 ? '/' : '\\');
        break;
      }
      default:
        unknownPart++;
    }
  }

  // Backstitch: grid-line coordinates in cell units; note the attribute order x1 x2 y1 y2.
  const backstitches: Backstitch[] = [];
  let skippedBeads = 0;
  for (const s of backEls) {
    const a = s.attrs;
    const type = (a.objecttype ?? 'backstitch').toLowerCase();
    if (type === 'bugle') {
      skippedBeads++;
      continue;
    }
    const [x1, x2, y1, y2] = [num(a.x1), num(a.x2), num(a.y1), num(a.y2)];
    if (![x1, x2, y1, y2].every(Number.isFinite)) continue;
    if (
      Math.max(x1, x2) < 0 ||
      Math.max(y1, y2) < 0 ||
      Math.min(x1, x2) > width ||
      Math.min(y1, y2) > height
    ) {
      outside++;
      continue;
    }
    if (x1 === x2 && y1 === y2) continue;
    const p = colourOf(a.palindex);
    if (p !== null) backstitches.push({ x1, y1, x2, y2, palette: p });
  }

  // Ornaments: knots, petites/quarters and tent (half) stitches; beads and the rest are skipped.
  const knots: Knot[] = [];
  let skippedOther = 0;
  for (const s of objEls) {
    const a = s.attrs;
    const type = (a.objecttype ?? '').toLowerCase();
    const fx = num(a.x1);
    const fy = num(a.y1);
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) continue;
    if (type === 'knot') {
      if (fx < 0 || fy < 0 || fx > width || fy > height) {
        outside++;
        continue;
      }
      const p = colourOf(a.palindex);
      if (p !== null) knots.push({ x: fx, y: fy, palette: p });
    } else if (type === 'quarter' || type === 'tent') {
      const x = Math.floor(fx);
      const y = Math.floor(fy);
      if (!inside(x, y)) continue;
      const p = colourOf(a.palindex);
      if (p === null) continue;
      if (type === 'tent') {
        half(x, y, p, int(a.direction) === 1 ? '\\' : '/');
      } else {
        // Which quarter of the cell: by where the position falls inside it.
        const corner = `${fy - y >= 0.5 ? 'b' : 't'}${fx - x >= 0.5 ? 'r' : 'l'}` as Corner;
        partials.push({ x, y, palette: p, kind: isFalse(a.petit) ? 'quarter' : 'petite', corner });
      }
    } else if (/^(bead|button|sequin)/.test(type)) skippedBeads++;
    else skippedOther++;
  }

  // Palette: used colours only, in file order, matched to the app's thread charts.
  const fileOrder = [...order].sort((a, b) => a - b);
  const remap = new Map(fileOrder.map((idx, k) => [used.get(idx)!, k]));
  const symbols = assignSymbols(fileOrder.length);
  let unmatched = 0;
  const resolve = (t: FileThread, fallback: RGBTuple | null) => {
    const known = t.ref ? options.findThread?.(t.ref) : undefined;
    if (!known && t.ref) unmatched++;
    const thread: ThreadRef = known
      ? { brand: known.brand, code: known.code }
      : (t.ref ?? { brand: 'Unknown', code: '?' });
    const rgb: RGBTuple = known
      ? [known.rgb[0], known.rgb[1], known.rgb[2]]
      : (t.rgb ?? fallback ?? [128, 128, 128]);
    const name = known?.name ?? (t.name.trim() || `${thread.brand} ${thread.code}`);
    return { thread, name, rgb, known: !!known };
  };
  const palette: PaletteEntry[] = fileOrder.map((idx, k) => {
    const colour = readColour(byIndex.get(idx)!);
    const main = resolve(colour.main, colour.rgb);
    const entry: PaletteEntry = {
      thread: main.thread,
      name: main.name,
      rgb: main.rgb,
      symbol: symbols[k],
    };
    if (colour.second) {
      const second = resolve(colour.second, colour.rgb);
      entry.blend = { thread: second.thread, name: second.name, rgb: second.rgb };
      // Known threads: mix them as the converter does; otherwise trust the file's colour.
      entry.rgb =
        main.known && second.known
          ? mixLinear(main.rgb, second.rgb)
          : (colour.rgb ?? mixLinear(main.rgb, second.rgb));
      entry.name = main.name;
    }
    if (colour.strands && colour.strands !== (colour.second ? 1 : 2))
      entry.strands = colour.strands;
    return entry;
  });

  for (let i = 0; i < cells.length; i++) if (cells[i] !== EMPTY) cells[i] = remap.get(cells[i])!;
  for (const list of [partials, backstitches, knots])
    for (const s of list) s.palette = remap.get(s.palette)!;

  if (unmatched)
    warnings.push(
      `${plural(unmatched, 'thread')} not in your thread charts; the file's colours are used.`,
    );
  if (skippedBeads) warnings.push(`${plural(skippedBeads, 'bead')} skipped (not supported).`);
  if (skippedOther)
    warnings.push(
      `${plural(skippedOther, 'special stitch', 'special stitches')} skipped (not supported).`,
    );
  if (unknownPart)
    warnings.push(
      `${plural(unknownPart, 'part stitch', 'part stitches')} of an unknown kind skipped.`,
    );
  if (outside) warnings.push(`${plural(outside, 'stitch', 'stitches')} outside the chart dropped.`);
  if (badColour)
    warnings.push(`${plural(badColour, 'stitch', 'stitches')} with a missing colour dropped.`);

  const full = cells.reduce((n, c) => n + (c === EMPTY ? 0 : 1), 0);
  if (!full && !partials.length && !backstitches.length && !knots.length)
    throw new Error('The pattern file has no stitches.');

  const count = int(props.stitchesperinch);
  const title =
    (props.charttitle ?? '').trim() || options.fallbackTitle?.trim() || 'Imported pattern';

  const pattern: ImportedPattern = {
    title,
    width,
    height,
    fabricCount: count >= 6 && count <= 40 ? count : 14,
    palette,
    cells,
    source: { kind: 'oxs', name: options.fallbackTitle },
  };
  if (fabric) pattern.fabric = fabric;
  if (partials.length) pattern.partials = partials;
  if (backstitches.length) pattern.backstitches = backstitches;
  if (knots.length) pattern.knots = knots;
  return {
    pattern,
    warnings,
    counts: { full, partial: partials.length, backstitch: backstitches.length, knot: knots.length },
  };
}

/** Two threads in one needle: the average of their colours in linear light. */
function mixLinear(a: RGBTuple, b: RGBTuple): RGBTuple {
  return [0, 1, 2].map((i) =>
    Math.round(linearToSrgb((srgbToLinear(a[i]) + srgbToLinear(b[i])) / 2)),
  ) as RGBTuple;
}
