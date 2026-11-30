/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** OAuth client ID for Google Drive sync (see README). Sync is hidden when unset. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
