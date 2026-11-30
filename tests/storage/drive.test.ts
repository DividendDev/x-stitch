import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthError, DriveStore } from '../../src/storage/sync/drive';

type Call = { url: string; init: RequestInit };

function mockFetch(responses: (Response | (() => Response))[]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      const r = responses.shift();
      if (!r) throw new Error(`unexpected request ${url}`);
      return typeof r === 'function' ? r() : r;
    }),
  );
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Drive store', () => {
  it('lists every page of the app-data folder with versions', async () => {
    const calls = mockFetch([
      json({
        nextPageToken: 'n2',
        files: [{ id: '1', name: 'a.json', appProperties: { v: '5' } }],
      }),
      json({ files: [{ id: '2', name: 'b.json' }] }),
    ]);
    const files = await new DriveStore('tok').list();
    expect(files).toEqual([
      { id: '1', name: 'a.json', version: '5' },
      { id: '2', name: 'b.json', version: '0' },
    ]);
    expect(calls[0].url).toContain('spaces=appDataFolder');
    expect(calls[1].url).toContain('pageToken=n2');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('creates files in the app-data folder as multipart uploads', async () => {
    const calls = mockFetch([json({ id: 'new' })]);
    await new DriveStore('tok').create('pattern.p1.json', '{"x":1}', '42');
    const { url, init } = calls[0];
    expect(url).toMatch(/upload\/drive\/v3\/files\?uploadType=multipart/);
    expect(init.method).toBe('POST');
    const type = (init.headers as Record<string, string>)['Content-Type'];
    const boundary = /boundary=(\S+)/.exec(type)![1];
    const parts = String(init.body).split(`--${boundary}`);
    expect(JSON.parse(parts[1].split('\r\n\r\n')[1])).toEqual({
      name: 'pattern.p1.json',
      parents: ['appDataFolder'],
      mimeType: 'application/json',
      appProperties: { v: '42' },
    });
    expect(parts[2].split('\r\n\r\n')[1].trim()).toBe('{"x":1}');
    expect(parts[3]).toBe('--');
  });

  it('updates content and version in place', async () => {
    const calls = mockFetch([json({ id: 'f1' })]);
    await new DriveStore('tok').update('f1', '{}', '7');
    expect(calls[0].init.method).toBe('PATCH');
    expect(calls[0].url).toContain('/files/f1?uploadType=multipart');
    expect(String(calls[0].init.body)).toContain('"appProperties":{"v":"7"}');
  });

  it('reports an expired token and retries rate limits', async () => {
    mockFetch([new Response('', { status: 401 })]);
    await expect(new DriveStore('old').list()).rejects.toBeInstanceOf(AuthError);

    vi.useFakeTimers();
    mockFetch([
      new Response('{"error":{"message":"User rate limit exceeded"}}', { status: 403 }),
      () => new Response('{"a":1}'),
    ]);
    const p = new DriveStore('tok').read('f1');
    await vi.runAllTimersAsync();
    await expect(p).resolves.toBe('{"a":1}');
  });

  it('treats deleting a missing file as done', async () => {
    mockFetch([new Response('', { status: 404 })]);
    await expect(new DriveStore('tok').remove('gone')).resolves.toBeUndefined();
  });
});
