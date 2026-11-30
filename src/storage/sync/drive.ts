/** Google Drive's hidden app-data folder as a sync RemoteStore. */
import type { RemoteFile, RemoteStore } from '../../core/sync/engine';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

/** The access token was rejected (expired or revoked). */
export class AuthError extends Error {
  constructor() {
    super('Google sign-in expired');
    this.name = 'AuthError';
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DriveStore implements RemoteStore {
  constructor(private readonly token: string) {}

  private async req(url: string, init: RequestInit = {}, tries = 3): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      const r = await fetch(url, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${this.token}` },
      });
      if (r.status === 401) throw new AuthError();
      // Rate limits and server hiccups: back off and retry.
      if ((r.status === 429 || r.status === 403 || r.status >= 500) && attempt < tries) {
        const text = r.status === 403 ? await r.text() : '';
        if (r.status !== 403 || /rate.?limit/i.test(text)) {
          await wait(500 * 2 ** attempt);
          continue;
        }
        throw new Error(`Google Drive refused the request (${r.status})`);
      }
      if (!r.ok && r.status !== 404) throw new Error(`Google Drive error (${r.status})`);
      return r;
    }
  }

  async list(): Promise<RemoteFile[]> {
    const out: RemoteFile[] = [];
    let page = '';
    do {
      const q = new URLSearchParams({
        spaces: 'appDataFolder',
        pageSize: '1000',
        fields: 'nextPageToken,files(id,name,appProperties)',
      });
      if (page) q.set('pageToken', page);
      const r = await this.req(`${API}?${q}`);
      const j = (await r.json()) as {
        nextPageToken?: string;
        files: { id: string; name: string; appProperties?: { v?: string } }[];
      };
      for (const f of j.files ?? [])
        out.push({ id: f.id, name: f.name, version: f.appProperties?.v ?? '0' });
      page = j.nextPageToken ?? '';
    } while (page);
    return out;
  }

  async read(id: string): Promise<string> {
    const r = await this.req(`${API}/${encodeURIComponent(id)}?alt=media`);
    if (r.status === 404) throw new Error('A synced file disappeared; try again');
    return r.text();
  }

  private multipart(meta: object, body: string): { body: string; type: string } {
    const b = `xstitch${Math.random().toString(36).slice(2)}`;
    return {
      type: `multipart/related; boundary=${b}`,
      body:
        `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
        `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${b}--`,
    };
  }

  async create(name: string, body: string, version: string): Promise<void> {
    const m = this.multipart(
      {
        name,
        parents: ['appDataFolder'],
        mimeType: 'application/json',
        appProperties: { v: version },
      },
      body,
    );
    await this.req(`${UPLOAD}?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': m.type },
      body: m.body,
    });
  }

  async update(id: string, body: string, version: string): Promise<void> {
    const m = this.multipart({ appProperties: { v: version } }, body);
    await this.req(`${UPLOAD}/${encodeURIComponent(id)}?uploadType=multipart&fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': m.type },
      body: m.body,
    });
  }

  async remove(id: string): Promise<void> {
    await this.req(`${API}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
}
