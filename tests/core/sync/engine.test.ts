import { describe, expect, it } from 'vitest';
import type { EncodedPhoto } from '../../../src/core/backup/codec';
import { mergeContent, tombKey, type Content } from '../../../src/core/backup/merge';
import {
  fileName,
  parseFileName,
  syncOnce,
  type LocalStore,
  type RemoteFile,
  type RemoteStore,
} from '../../../src/core/sync/engine';
import { emptyProgress, type Pattern, type Progress } from '../../../src/core/pattern/model';

/** An in-memory remote folder that counts requests. */
class FakeRemote implements RemoteStore {
  files = new Map<string, { name: string; body: string; version: string }>();
  reads = 0;
  writes = 0;
  private next = 1;
  async list(): Promise<RemoteFile[]> {
    return [...this.files].map(([id, f]) => ({ id, name: f.name, version: f.version }));
  }
  async read(id: string) {
    this.reads++;
    return this.files.get(id)!.body;
  }
  async create(name: string, body: string, version: string) {
    this.writes++;
    this.files.set(`f${this.next++}`, { name, body, version });
  }
  async update(id: string, body: string, version: string) {
    this.writes++;
    this.files.set(id, { ...this.files.get(id)!, body, version });
  }
  async remove(id: string) {
    this.files.delete(id);
  }
  names() {
    return [...this.files.values()].map((f) => f.name).sort();
  }
}

/** A device whose photos are already encoded (so P = EncodedPhoto). */
class Device implements LocalStore<EncodedPhoto> {
  content: Content<EncodedPhoto> = {
    patterns: [],
    progress: [],
    threadCharts: [],
    stash: [],
    photos: [],
    deleted: [],
  };
  async load() {
    return structuredClone(this.content);
  }
  async apply(_local: Content<EncodedPhoto>, merged: Content<EncodedPhoto>) {
    this.content = structuredClone(merged);
  }
  async encodePhoto(p: EncodedPhoto) {
    return p;
  }
}

const pattern = (id: string, updatedAt: number): Pattern => ({
  id,
  title: id,
  width: 2,
  height: 1,
  fabricCount: 14,
  palette: [{ thread: { brand: 'DMC', code: '310' }, name: 'Black', rgb: [0, 0, 0], symbol: '×' }],
  cells: Uint16Array.from([0, 0]),
  source: { kind: 'image' },
  createdAt: 0,
  updatedAt,
});

const stitched = (p: Pattern, at: number): Progress => {
  const g = emptyProgress(p);
  g.done[0] = 1;
  g.doneCount = 1;
  g.updatedAt = at;
  return g;
};

describe('file names', () => {
  it('round-trips ids, including chart ids with odd characters', () => {
    expect(parseFileName(fileName.pattern('abc-1'))).toEqual({ kind: 'pattern', id: 'abc-1' });
    expect(parseFileName(fileName.chart('Luca-S / x'))).toEqual({
      kind: 'chart',
      id: 'Luca-S / x',
    });
    expect(parseFileName('stash.json')).toBeNull();
  });
});

describe('sync engine', () => {
  it('carries a new pattern and its progress from one device to another', async () => {
    const remote = new FakeRemote();
    const a = new Device();
    const b = new Device();
    const p = pattern('p1', 10);
    a.content.patterns.push(p);
    a.content.progress.push(emptyProgress(p));
    a.content.progress[0].updatedAt = 10;

    const ra = await syncOnce(remote, a);
    expect(ra).toMatchObject({ uploaded: 2, downloaded: 0, changedLocal: false });
    expect(remote.names()).toEqual(['pattern.p1.json', 'progress.p1.json']);

    const rb = await syncOnce(remote, b);
    expect(rb).toMatchObject({ downloaded: 2, uploaded: 0, changedLocal: true });
    expect(b.content.patterns[0].cells).toEqual(p.cells);
    expect(b.content.progress[0].done).toEqual(new Uint8Array(2));

    // Nothing changed: a second sync moves nothing.
    expect(await syncOnce(remote, b)).toMatchObject({ downloaded: 0, uploaded: 0, removed: 0 });
  });

  it('newer stitching wins in both directions', async () => {
    const remote = new FakeRemote();
    const a = new Device();
    const b = new Device();
    const p = pattern('p1', 10);
    a.content.patterns.push(p);
    await syncOnce(remote, a);
    await syncOnce(remote, b);

    b.content.progress = [stitched(p, 50)];
    await syncOnce(remote, b);
    await syncOnce(remote, a);
    expect(a.content.progress[0].doneCount).toBe(1);

    // An older local copy is not uploaded over the newer remote one.
    const old = new Device();
    old.content.patterns.push(p);
    old.content.progress = [{ ...emptyProgress(p), updatedAt: 20 }];
    await syncOnce(remote, old);
    expect(old.content.progress[0].doneCount).toBe(1);
    const prog = [...remote.files.values()].find((f) => f.name === 'progress.p1.json')!;
    expect(prog.version).toBe('50');
  });

  it('propagates deletions and removes the remote files', async () => {
    const remote = new FakeRemote();
    const a = new Device();
    const b = new Device();
    const p = pattern('p1', 10);
    a.content.patterns.push(p);
    a.content.progress.push({ ...emptyProgress(p), updatedAt: 10 });
    const photo: EncodedPhoto = {
      id: 'ph1',
      patternId: 'p1',
      takenAt: 5,
      percent: 0,
      type: 'image/jpeg',
      data: 'AAAA',
    };
    a.content.photos.push(photo);
    await syncOnce(remote, a);
    await syncOnce(remote, b);
    expect(b.content.photos.map((x) => x.id)).toEqual(['ph1']);

    // A deletes the pattern.
    a.content.patterns = [];
    a.content.progress = [];
    a.content.photos = [];
    a.content.deleted = [
      { key: tombKey.pattern('p1'), deletedAt: 100 },
      { key: tombKey.photo('ph1'), deletedAt: 100 },
    ];
    const r = await syncOnce(remote, a);
    expect(r.removed).toBe(3);
    expect(remote.names()).toEqual(['deleted.json']);

    await syncOnce(remote, b);
    expect(b.content.patterns).toEqual([]);
    expect(b.content.photos).toEqual([]);
  });

  it('merges stash items changed on different devices', async () => {
    const remote = new FakeRemote();
    const a = new Device();
    const b = new Device();
    a.content.stash = [{ key: 'DMC:310', skeins: 2, updatedAt: 10 }];
    await syncOnce(remote, a);
    await syncOnce(remote, b);
    b.content.stash = [
      { key: 'DMC:310', skeins: 2, updatedAt: 10 },
      { key: 'DMC:666', skeins: 1, updatedAt: 20 },
    ];
    a.content.stash = [{ key: 'DMC:310', skeins: 5, updatedAt: 30 }];
    await syncOnce(remote, b);
    await syncOnce(remote, a);
    await syncOnce(remote, b);
    const view = (d: Device) => Object.fromEntries(d.content.stash.map((s) => [s.key, s.skeins]));
    expect(view(a)).toEqual({ 'DMC:310': 5, 'DMC:666': 1 });
    expect(view(b)).toEqual(view(a));
  });

  it('holds back remote changes to a pattern that is open', async () => {
    const remote = new FakeRemote();
    const a = new Device();
    const b = new Device();
    const p = pattern('p1', 10);
    a.content.patterns.push(p);
    a.content.progress.push({ ...emptyProgress(p), updatedAt: 10 });
    await syncOnce(remote, a);
    await syncOnce(remote, b);
    b.content.progress = [stitched(p, 50)];
    await syncOnce(remote, b);

    const held = await syncOnce(remote, a, { hold: new Set(['p1']) });
    expect(held.downloaded).toBe(0);
    expect(a.content.progress[0].doneCount).toBe(0);
    expect(remote.names()).toContain('progress.p1.json');
    await syncOnce(remote, a);
    expect(a.content.progress[0].doneCount).toBe(1);
  });

  it('syncs thread charts and keeps only the newest of duplicate files', async () => {
    const remote = new FakeRemote();
    const a = new Device();
    a.content.threadCharts = [
      { id: 'Luca-S', name: 'Luca-S', threads: [], source: 'pack', updatedAt: 7 },
    ];
    await syncOnce(remote, a);
    // Another device created the same file at the same time.
    await remote.create(
      fileName.chart('Luca-S'),
      JSON.stringify({ ...a.content.threadCharts[0], updatedAt: 3 }),
      '3',
    );
    const b = new Device();
    const r = await syncOnce(remote, b);
    expect(r.removed).toBe(1);
    expect(b.content.threadCharts[0].updatedAt).toBe(7);
    expect(remote.names()).toEqual(['chart.Luca-S.json']);
  });

  it('agrees with a plain merge of both libraries', async () => {
    const remote = new FakeRemote();
    const a = new Device();
    const b = new Device();
    const [p1, p2, p3] = [pattern('p1', 1), pattern('p2', 2), pattern('p3', 3)];
    a.content.patterns = [p1, { ...p2, title: 'old', updatedAt: 2 }];
    b.content.patterns = [{ ...p2, title: 'new', updatedAt: 9 }, p3];
    const expected = mergeContent(a.content, b.content);
    await syncOnce(remote, a);
    await syncOnce(remote, b);
    await syncOnce(remote, a);
    const titles = (d: Device) => d.content.patterns.map((p) => `${p.id}:${p.title}`).sort();
    expect(titles(a)).toEqual(expected.patterns.map((p) => `${p.id}:${p.title}`).sort());
    expect(titles(b)).toEqual(titles(a));
  });
});
