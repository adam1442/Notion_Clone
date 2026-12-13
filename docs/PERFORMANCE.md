# Performance

All numbers below were **measured in this repository's authoring environment (Node 20, no browser)** with
`npm run perf:seed` (2,000 pages with 12 paragraphs each + one database of 50,000 rows = 52,001 documents) and
`npm run check:size`. Browser metrics were **not** measured (no Chromium/Lighthouse available); see "Not measured".

## Bundle (rule 8: initial JS < 250 KB gzip)

```
234.6 KB  assets/index-CzyXsN5E.js

Initial JS (gzip): 234.6 KB  (budget 250 KB); 25 lazy chunks
```

Heavy features are separate chunks: editor, database views, board, list, command palette (cmdk + MiniSearch client),
data dialog (zod, fflate, DOMPurify), search worker (inlined as a blob worker), background tasks.

## Search and data scale (`scripts/perf-seed.ts`)

```
Seed: 2000 pages, 50000 database rows

JSON.stringify workspace                       113.8 ms
  file: 17.9 MB (gzip 1.6 MB)

parseDaftarFile (zod + guards + sanitise)      322.8 ms
index build (52001 docs)                       975.4 ms
search "meeting"                                22.7 ms
search "سلام"                                   20.5 ms
search "roadmap review"                         14.9 ms
search "طراحی"                                  10.7 ms
search "zzzz"                                    0.2 ms
search "12345"                                   1.3 ms
snapshot (serialise index)                     430.1 ms
  snapshot: 10.9 MB
restore from snapshot (cold start)             464.3 ms
incremental update of 1 page                     0.7 ms
CSV serialise (50000 rows)                      38.1 ms
CSV parse (50000 rows)                          97.8 ms

Worst query: 22.7 ms (budget 50 ms)
```

Reading the numbers: the worker builds the index once (first run) and persists a snapshot; later cold starts restore the
snapshot instead of re-indexing, and only pages whose stamp (`updatedAt|archivedAt|title length`) changed are re-sent.
Queries run in the worker, so even the slowest query never blocks typing. The 10.9 MB snapshot is the cost of indexing
50k rows; a workspace of 2,000 pages alone is roughly 40x smaller.

## Fixed in this phase because of the seed

`generateNKeysBetween` chained each key off the previous one, so key length grew linearly with the count (50,000 rows ->
thousands of characters per key, stack overflow). It now bisects: length ~ log62(n). Covered by the existing property tests.

## Not measured (do these before shipping)

- Lighthouse (Performance >= 95, A11y 100, Best Practices >= 95, PWA installable): run `npx lighthouse http://localhost:4173 --view` against `npm run preview`.
- CLS < 0.02, 60 fps interactions, table virtualisation with the imported seed (import `perf/perf-seed.daftar.json` through the UI and profile).
- Real-device cold start with the 10.9 MB index snapshot (IndexedDB read + worker parse).

## Phase 8 (liquid glass)

**Measured:** initial JS 242.4 KB gzip (budget 250; phase 5 was 234.6 KB, +7.8 KB incl. gallery-free route code, logo, ambient, glass runtime). Glass JS ~4.7 KB gz and glass CSS ~1.9 KB gz (budget 12 KB). Production `dist/index.html` contains no gallery code.
**Design measures:** animate transform/opacity only (the ambient hue ease repaints gradients for 600 ms on page change); no permanent `will-change`; one pointer listener (rAF-throttled, writes to the hovered surface only); lens filters cached by 8 px bucket; dev-only warning above 6 simultaneous glass surfaces; ambient drift pauses when hidden/unfocused.
**NOT measured (no GPU / no mid-range laptop in the build environment):** the CDP trace matrix (5,000-block scroll, board drag, typing latency, sidebar resize, 20x palette, 100-cycle memory) in full/reduced/off, p95 frame time, CLS, and Lighthouse. These numbers are a required next step; the runtime perf guard is the safety net until they exist. Headless software-rendered Chromium numbers would be misleading, so none are reported.

## Phase 7 desktop measurements

No Windows release binary was produced in this Linux workspace, so cold-start-to-interactive and final `Daftar.exe` size are **not measured**. Do not treat the `<15 MB` release target or `<1.2s` start target as satisfied until a Windows build and mid-range laptop trace are recorded. The existing web build remains the output of `npm run build`; the Tauri CLI hook selects a PWA-free desktop build.
