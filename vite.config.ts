import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// ADR-0002: the default build is a single self-contained dist/index.html (the hosting
// target serves that one file). Set DAFTAR_MULTI_FILE=1 to emit code-split chunks instead,
// which is what a conventional static host should use for lazy-loaded views.
const singleFile = process.env['DAFTAR_MULTI_FILE'] !== '1';
// Tauri's documented hook environment is compile-time only: it keeps the PWA output free of native chunks.
const tauriBuild = Boolean(process.env['TAURI_ENV_PLATFORM']);

export default defineConfig({
  base: './',
  define: { __DAFTAR_TAURI__: JSON.stringify(tauriBuild) },
  plugins: [
    react(),
    ...(!tauriBuild
      ? [
          VitePWA({
            registerType: 'autoUpdate',
            injectRegister: false,
            manifest: {
              name: 'Daftar — دفتر',
              short_name: 'Daftar',
              description: 'A local-first, offline-capable workspace for notes and databases.',
              start_url: './',
              scope: './',
              display: 'standalone',
              lang: 'fa',
              theme_color: '#5b5bd6',
              background_color: '#fbfaf9',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
            workbox: {
              globPatterns: ['**/*.{html,js,css,woff2,png,svg,webmanifest}'],
              navigateFallback: 'index.html',
              cleanupOutdatedCaches: true,
              // vite-plugin-singlefile sets build.assetsDir to '', which makes the plugin's default
              // cache-bust exemption match *every* file (revision: null => index.html would never
              // update, and duplicate entries abort the SW install). Only hashed assets are exempt.
              dontCacheBustURLsMatching: /^assets\//,
              maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
            },
          }),
        ]
      : []),
    ...(singleFile ? [viteSingleFile()] : []),
  ],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(rootDir, 'src') },
      ...(tauriBuild
        ? [
            {
              find: 'virtual:pwa-register',
              replacement: path.resolve(rootDir, 'src/platform/noopPwaRegister.ts'),
            },
          ]
        : []),
    ],
  },
  build: {
    target: 'es2022',
  },
});
