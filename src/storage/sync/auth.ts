/**
 * Google sign-in for Drive sync, using Google Identity Services' token model:
 * a short-lived access token limited to the app's own hidden Drive folder.
 * Browsers only allow the sign-in popup from a tap, so an expired token waits
 * for the user to press Reconnect.
 */

export const DRIVE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || '';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const STORE = 'x-stitch-drive-token';

export interface Token {
  token: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(c: {
        client_id: string;
        scope: string;
        callback(r: TokenResponse): void;
        error_callback?(e: { type?: string; message?: string }): void;
      }): { requestAccessToken(o?: { prompt?: string }): void };
      revoke(token: string, done?: () => void): void;
    };
  };
}

const gis = () => (window as unknown as { google?: Gis }).google;
let loading: Promise<void> | null = null;

/** Load the Google sign-in script. Call ahead of time so a tap can open the popup at once. */
export function loadGis(): Promise<void> {
  if (gis()?.accounts?.oauth2) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error('Could not reach Google sign-in'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function storedToken(now = Date.now()): Token | null {
  try {
    const t = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Token | null;
    return t && t.expiresAt > now ? t : null;
  } catch {
    return null;
  }
}

export function clearToken() {
  localStorage.removeItem(STORE);
}

/** Open Google's sign-in popup (must run from a tap) and keep the token. */
export async function signIn(): Promise<Token> {
  if (!DRIVE_CLIENT_ID) throw new Error('Google Drive sync is not set up');
  if (!gis()?.accounts?.oauth2) await loadGis();
  return new Promise<Token>((resolve, reject) => {
    const client = gis()!.accounts.oauth2.initTokenClient({
      client_id: DRIVE_CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || 'Google sign-in failed'));
          return;
        }
        const t = {
          token: r.access_token,
          expiresAt: Date.now() + (Number(r.expires_in ?? 3600) - 60) * 1000,
        };
        localStorage.setItem(STORE, JSON.stringify(t));
        resolve(t);
      },
      error_callback: (e) =>
        reject(
          new Error(
            e.type === 'popup_closed'
              ? 'Sign-in was cancelled'
              : e.type === 'popup_failed_to_open'
                ? 'The sign-in window was blocked; try again'
                : e.message || 'Google sign-in failed',
          ),
        ),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export function signOut() {
  const t = storedToken();
  clearToken();
  if (t) gis()?.accounts.oauth2.revoke(t.token);
}
