/// <reference types="vitest/config" />
import { defineConfig, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import mkcert from 'vite-plugin-mkcert';

// BASE_PATH is set by the GitHub Pages workflow (e.g. "/x-stitch/").
const base = process.env.BASE_PATH ?? '/';

export default defineConfig(({ mode }) => {
  const https = mode === 'https';
  const plugins: PluginOption[] = [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'X-Stitch',
        short_name: 'X-Stitch',
        description: 'Cross-stitch pattern maker and stitch tracker',
        theme_color: '#f4efe6',
        background_color: '#f4efe6',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ];
  if (https) plugins.push(mkcert());

  return {
    base,
    plugins,
    worker: { format: 'es' },
    server: { host: https ? true : 'localhost' },
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
    },
  };
});
