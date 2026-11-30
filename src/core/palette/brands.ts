import { ciede2000 } from '../color/ciede2000';
import { rgbToLab } from '../color/convert';
import type { ThreadRef } from '../pattern/model';
import type { ThreadChartData } from './charts';
import { normCode } from './codes';
import { threadsByDistance } from './snap';
import { DMC, makeThreads, type Thread } from './threads';

export interface BrandInfo {
  id: string;
  name: string;
  count: number;
  /** Colours borrowed from another brand: useful for lookup, not for conversion. */
  derivedFrom?: string;
  builtin: boolean;
}

export interface Equivalent {
  thread: Thread;
  kind: 'official' | 'nearest';
  /** CIEDE2000 between the two threads' colours. */
  dE: number;
}

export const DMC_CHART: ThreadChartData = {
  id: 'DMC',
  name: 'DMC',
  threads: DMC.map(({ code, name, rgb }) => ({ code, name, rgb: [...rgb] })),
  source: 'builtin',
  updatedAt: 0,
};

const key = (brand: string, code: string) => `${brand.toLowerCase()}:${normCode(code)}`;

/** All thread brands available on this device, with lookups and cross-brand equivalents. */
export class ThreadLibrary {
  private readonly charts: ThreadChartData[];
  private readonly byBrand = new Map<string, Thread[]>();
  private readonly byKey = new Map<string, Thread>();
  /** key(ref) → official equivalents, both directions. */
  private readonly official = new Map<string, ThreadRef[]>();

  constructor(imported: readonly ThreadChartData[] = []) {
    this.charts = [DMC_CHART, ...imported.filter((c) => c.id.toLowerCase() !== 'dmc')];
    for (const c of this.charts) {
      const threads = c.id === 'DMC' ? [...DMC] : makeThreads(c.id, c.threads);
      this.byBrand.set(c.id, threads);
      for (const t of threads) this.byKey.set(key(c.id, t.code), t);
    }
    const link = (a: ThreadRef, b: ThreadRef) => {
      const k = key(a.brand, a.code);
      const list = this.official.get(k) ?? [];
      if (!list.some((r) => key(r.brand, r.code) === key(b.brand, b.code))) list.push(b);
      this.official.set(k, list);
    };
    for (const c of this.charts) {
      for (const [code, refs] of Object.entries(c.equivalents ?? {})) {
        for (const r of refs) {
          link({ brand: c.id, code }, r);
          link(r, { brand: c.id, code });
        }
      }
    }
  }

  brands(): BrandInfo[] {
    return this.charts.map((c) => ({
      id: c.id,
      name: c.name,
      count: this.byBrand.get(c.id)!.length,
      derivedFrom: c.derivedFrom,
      builtin: c.source === 'builtin',
    }));
  }

  has(brand: string): boolean {
    return this.byBrand.has(brand);
  }

  /** Threads of the given brands (all when omitted). */
  threads(brandIds?: readonly string[]): Thread[] {
    const ids = brandIds ?? this.charts.map((c) => c.id);
    return ids.flatMap((id) => this.byBrand.get(id) ?? []);
  }

  find(ref: ThreadRef): Thread | undefined {
    return this.byKey.get(key(ref.brand, ref.code));
  }

  /**
   * Equivalents of `ref` in `target`: the brand's official matches when it
   * publishes them (best colour match first), else the nearest colour.
   */
  equivalents(ref: ThreadRef & { rgb?: readonly number[] }, target: string): Equivalent[] {
    const pool = this.byBrand.get(target);
    if (!pool?.length) return [];
    const src = this.find(ref);
    const lab = src?.lab ?? (ref.rgb ? rgbToLab(ref.rgb[0], ref.rgb[1], ref.rgb[2]) : null);
    if (!lab) return [];
    if (src && src.brand === target) return [{ thread: src, kind: 'official', dE: 0 }];
    const dE = (t: Thread) => ciede2000(lab[0], lab[1], lab[2], t.lab[0], t.lab[1], t.lab[2]);
    const official = (this.official.get(key(ref.brand, ref.code)) ?? [])
      .filter((r) => r.brand === target)
      .map((r) => this.find(r))
      .filter((t): t is Thread => !!t)
      .map((thread) => ({ thread, kind: 'official' as const, dE: dE(thread) }))
      .sort((a, b) => a.dE - b.dE);
    if (official.length) return official;
    const [best] = threadsByDistance(lab[0], lab[1], lab[2], pool);
    return best ? [{ thread: best.thread, kind: 'nearest', dE: best.distance }] : [];
  }
}
