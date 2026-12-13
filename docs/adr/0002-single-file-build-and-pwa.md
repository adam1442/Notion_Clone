# ADR-0002: Single-file build by default, PWA precache, explicit cache-bust rule

**Status:** accepted · **Phase:** 1

## Context

The hosting target serves one artefact: `dist/index.html`. The template ships `vite-plugin-singlefile`, which inlines
JS, CSS and fonts. The brief also requires an installable, offline PWA and lazy-loaded heavy views.

## Decision

1. `npm run build` emits a self-contained `dist/index.html` plus `sw.js`, `manifest.webmanifest` and icons.
2. `DAFTAR_MULTI_FILE=1 npm run build` skips the single-file plugin and emits ordinary code-split chunks (use this on a
   conventional static host; lazy `import()` only pays off there).
3. `vite-plugin-singlefile` sets `build.assetsDir = ''`, which makes vite-plugin-pwa's default
   `dontCacheBustURLsMatching` regex equal `^` (matches everything). Result: every precache entry gets `revision: null`
   (so `index.html` is never refreshed) and duplicates with hashed entries abort the service-worker install, silently
   disabling offline mode. We set `workbox.dontCacheBustURLsMatching: /^assets\//` explicitly. An e2e test reloads the
   app offline to guard this.

## Consequences

Initial JS is 193 KB gzipped in the code-split build (budget 250 KB). The single-file HTML is ~800 KB because fonts are
base64-inlined; the multi-file build keeps fonts as separate cacheable files.
