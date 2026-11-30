/**
 * Thread pack builder. Inputs (gitignored, collected by hand):
 *   private-data/raw/lucas-rgb.txt          "001=ebb8b8 …" from Luca-S Patternly
 *   private-data/raw/lucas-equivalents.txt  "01|DMC 3713 · Anchor 1020" from luca-s.com
 *   private-data/raw/anchor_solid_colors.csv  hypercompetent/xstitch (shade-card samples)
 *   private-data/raw/dimensions-dmc.txt     "6001|939 …" from cyberstitchers.com
 * Output: private-data/x-stitch-thread-pack.json (import in the app).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { ThreadChartData } from '../../src/core/palette/charts';
import { normCode, parseCodeList } from '../../src/core/palette/codes';
import { PACK_FORMAT, type ThreadPack } from '../../src/core/palette/pack';
import { nearestThread } from '../../src/core/palette/snap';
import { DMC, findDmc, type RawThread } from '../../src/core/palette/threads';
import { rgbToLab } from '../../src/core/color/convert';
import type { ThreadRef } from '../../src/core/pattern/model';

const RAW = 'private-data/raw';
const now = Date.now();
const read = (f: string) =>
  existsSync(`${RAW}/${f}`) ? readFileSync(`${RAW}/${f}`, 'utf8') : null;
const hexRgb = (h: string): [number, number, number] => {
  const v = parseInt(h.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const dmc = (code: string) => findDmc(code) ?? DMC.find((t) => normCode(t.code) === normCode(code));
const nearestDmcName = (rgb: [number, number, number]) => {
  const { index } = nearestThread(...rgbToLab(...rgb), DMC);
  return `≈ ${DMC[index].name} (DMC ${DMC[index].code})`;
};

const brands: ThreadChartData[] = [];
const report: string[] = [];

// ---- Luca-S -------------------------------------------------------------
const lucasRgb = read('lucas-rgb.txt');
if (lucasRgb) {
  const eqText = read('lucas-equivalents.txt') ?? '';
  const eqs = new Map<string, { dmc: string[]; anchor: string[] }>();
  for (const line of eqText.split(/\r?\n/)) {
    const [code, rest] = line.split('|');
    if (!rest) continue;
    // "DMC 3713 · Anchor 1020", "BLACK · DMC 310 · Anchor 403", "DMC 335/ Anchor 41"
    const parts = rest
      .replace(/\/\s*(Anchor)/i, ' · $1')
      .split('·')
      .map((p) => p.trim());
    const seg = (name: string) => {
      const p = parts.find((x) => x.toLowerCase().startsWith(name.toLowerCase() + ' '));
      return p ? parseCodeList(p.slice(name.length)) : [];
    };
    eqs.set(normCode(code), { dmc: seg('DMC'), anchor: seg('Anchor') });
  }
  const threads: RawThread[] = [];
  const equivalents: Record<string, ThreadRef[]> = {};
  let noEq = 0;
  for (const tok of lucasRgb.trim().split(/\s+/)) {
    const [raw, hex] = tok.split('=');
    if (/^(gold|silver)$/i.test(raw)) continue; // metallics: not for cross-stitch conversion
    const code = /^\d+$/.test(raw) ? String(Number(raw)).padStart(2, '0') : raw;
    const rgb = hexRgb(hex);
    const eq = eqs.get(normCode(raw));
    const dmcRefs = (eq?.dmc ?? []).filter((c) => dmc(c));
    const first = dmcRefs.length ? dmc(dmcRefs[0]) : undefined;
    const name =
      code === 'Black' || code === 'White'
        ? code
        : first
          ? `≈ ${first.name} (DMC ${first.code})`
          : nearestDmcName(rgb);
    threads.push({ code, name, rgb });
    const refs: ThreadRef[] = [
      ...dmcRefs.map((c) => ({ brand: 'DMC', code: dmc(c)!.code })),
      ...(eq?.anchor ?? []).map((c) => ({ brand: 'Anchor', code: c.replace(/^0+/, '') || c })),
    ];
    if (refs.length) equivalents[code] = refs;
    else noEq++;
  }
  brands.push({
    id: 'Luca-S',
    name: 'Luca-S',
    threads,
    equivalents,
    source: 'pack',
    updatedAt: now,
  });
  report.push(
    `Luca-S: ${threads.length} colours, ${threads.length - noEq} with official equivalents`,
  );
}

// ---- Anchor -------------------------------------------------------------
const anchorCsv = read('anchor_solid_colors.csv');
if (anchorCsv) {
  const threads: RawThread[] = [];
  for (const line of anchorCsv.split(/\r?\n/).slice(1)) {
    const f = line.split(',').map((s) => s.replace(/"/g, '').trim());
    if (f.length < 3 || !f[0]) continue;
    const rgb = hexRgb(f[2]); // median swatch colour
    threads.push({ code: String(Number(f[0])), name: nearestDmcName(rgb), rgb });
  }
  brands.push({ id: 'Anchor', name: 'Anchor', threads, source: 'pack', updatedAt: now });
  report.push(`Anchor: ${threads.length} colours`);
}

// ---- Dimensions (lookup only: colours borrowed from DMC) ----------------
const dims = read('dimensions-dmc.txt');
if (dims) {
  const map = new Map<string, string[]>();
  for (const tok of dims.trim().split(/\s+/)) {
    const [code, d] = tok.split('|');
    const t = dmc(d);
    if (!code || !t) continue;
    const list = map.get(code) ?? [];
    if (!list.includes(t.code)) list.push(t.code);
    map.set(code, list);
  }
  const threads: RawThread[] = [];
  const equivalents: Record<string, ThreadRef[]> = {};
  for (const [code, list] of map) {
    const t = dmc(list[0])!;
    threads.push({ code, name: `= ${t.name} (DMC ${t.code})`, rgb: [...t.rgb] });
    equivalents[code] = list.map((c) => ({ brand: 'DMC', code: c }));
  }
  brands.push({
    id: 'Dimensions',
    name: 'Dimensions',
    threads,
    equivalents,
    derivedFrom: 'DMC',
    source: 'pack',
    updatedAt: now,
  });
  report.push(`Dimensions: ${threads.length} codes → DMC`);
}

const pack: ThreadPack = { format: PACK_FORMAT, version: 1, createdAt: now, brands };
writeFileSync('private-data/x-stitch-thread-pack.json', JSON.stringify(pack));
console.log(report.join('\n'));
console.log('Wrote private-data/x-stitch-thread-pack.json');
