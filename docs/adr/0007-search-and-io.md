# ADR-0007: Search engine, worker transport and portable formats

**Status**: accepted (phase 5)

- **MiniSearch over FlexSearch**: ~6 KB gzip, prefix + fuzzy, field boosts, JSON (de)serialisation and incremental discard are built in; FlexSearch only wins on corpora far larger than a personal workspace (benchmarked: 52,001 docs, worst query < 25 ms).
- **Own normaliser** (`core/search/normalize.ts`) rather than reusing `core/query/text.ts`: search additionally strips harakat/combining marks (NFKD), alef/heh variants, bidi controls and accents. The older filter normaliser is untouched so shipped filter behaviour does not change.
- **Worker as a thin shell around a pure handler** (`core/search/protocol.ts`): the same code runs in a Worker, in-thread (tests) and when Workers are missing. Imported with `?worker&inline` so it works from the single-file build and offline; CSP needs `worker-src blob:`.
- **Persistence**: one `searchIndex` record (MiniSearch JSON + per-page stamps, versioned). Version mismatch or corrupt JSON -> rebuild. Boot reconciles by stamps, so unchanged pages are never re-indexed.
- **`.daftar.json`** (format `daftar`, version 1) inlines assets as base64: one file, diff-able, easy to validate with zod; the Markdown export is the zip-with-`assets/` variant. Validation is all-or-nothing with specific issue codes.
- **Import is transactional** (`bundleRepo.commit` = one Dexie transaction over pages, databases, assets, links) and never overwrites silently: "keep both" remaps every id under a new page, "merge" keeps the newer `updatedAt` and shows counts before confirming.
- **Backups** live in IndexedDB (`backups`, daily id, newest 5) with assets as Blobs; above 50 MB of images a snapshot is text-only and says so. `manual` and `pre-restore` slots are never rotated out.
- **Schema v4** adds `searchIndex` and `backups` only (additive, no upgrade function).
- **Fix**: `generateNKeysBetween` now bisects (see docs/PERFORMANCE.md).
