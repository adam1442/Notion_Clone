# Audit — Agent 01 (baseline, CI, tooling, latent bugs)

Severity: **S1** blocks trust in the repository · **S2** real defect · **S3** hygiene/hardening · **I** information for later agents.
Status refers to commits on `feature/plugin-platform`.

## CI and tooling

| ID | Sev | Finding | Evidence | Status |
|---|---|---|---|---|
| A01 | S1 | `ci-check.yml` was invalid YAML (`with: { dotnet-version: |` — block scalar inside a flow mapping). GitHub creates a run with **zero jobs**, labels it `failure` and shows the file path as the name. All 9+ runs on `main` failed identically; nothing was ever tested. | run `51405063517` → `jobs.total_count = 0`; `yaml` parser: "Plain value cannot start with block scalar indicator" | **Fixed** — workflow rewritten in block style; `scripts/validate-workflows.mjs` (+ `actionlint` job) gates it; first run on the branch has 4 jobs |
| A02 | S2 | `tsc --noEmit` had 4 errors, all in `src/features/xaml/preview/controller.ts` (imports `initPreviewFromSettings`, `patchPreview`, `usePreview`, `PreviewState` that commit `5ae6782` removed from `store.ts`). | `grep` over `src scripts docs`: no importer of `xaml/preview/controller` (the other `controller.ts` files are `git/` and `search/`) | **Fixed** — file deleted; `tsc` = 0 errors; CI gates on it (no `continue-on-error`) |
| A03 | S2 | CI ran only on `push` to `main/master` with a path filter → feature branches and PRs never got CI. | old `on:` block | **Fixed** — `push` on `main/master/feature/**/agent/**`, `pull_request`, `workflow_dispatch`; `concurrency` per ref; `permissions: contents: read`; path filter extended (`src-tauri`, `tests`, `tsconfig*`, `vitest.config.*`, workflows) |
| A04 | S2 | Linux job never ran `npm run build`; a broken Vite/Rollup build (like the `ContextMenu` case collision below) was only found by the portable workflow. | old job | **Fixed** — `npm run verify:ci` builds; bundle size is printed |
| A05 | S3 | `actionlint` found `include-prerelease` — not an input of `actions/setup-dotnet@v4` (silently ignored by Actions) — in both portable workflows. | CI run `51425998191`, lint job log | **Fixed** (removed) |
| A06 | S3 | `package.json` name was the template leftover `react-vite-tailwind`; `probe.txt` (content `probe`) committed at the root. | repo root | **Fixed** (`kekenik-code`, lockfile regenerated, file removed); `npm ci` verified in CI |
| A07 | S3 | A portable build could not be traced to a branch/commit. | `src/app/buildInfo.ts` only had a date | **Fixed** — `src/app/buildStamp.ts` (+ `scripts/stamp-build.mjs`, run by all three workflows) shown in **About ▸ Build: branch @ sha**; also in the portable run summary |
| A08 | S3 | `src/app/buildInfo.ts` (About ▸ open-source components) was stale: still listed `clsx`/`tailwind-merge` (no longer dependencies), omitted `dictionary-en`, `nspell`, `@tauri-apps/api`; date 2026-12-16. `gen-buildinfo.mjs` is run by nobody. | diff after `node scripts/gen-buildinfo.mjs` | **Fixed** — regenerated and committed; `stamp-build.mjs` regenerates it in CI |
| A09 | I | The three historic `main` failures of the portable workflows: `Release Windows portable` runs `51225945970`, `51326284955` = `FATAL ERROR: Reached heap limit … JavaScript heap out of memory` in `beforeBuildCommand npm run build` (exit 134); `Build Windows portable` run `50028394503` = `src/app/App.tsx: "ContextMenuHost" is not exported by "src/ui/contextMenu.ts"` (case-insensitive module collision `ui/ContextMenu.tsx` vs `ui/contextMenu.ts`). | job logs via `gh-ci.mjs logs` | **Already fixed on `main`**: OOM by commit `e13011a` (`NODE_OPTIONS` 6144 + `.npmrc`; later releases `51331192084`, `51366895288`, `51372563716` are green); collision by `scripts/check-case-collisions.mjs` (now also in `npm run verify`). Older "Build Windows portable app" failures belong to deleted workflow files |
| A10 | I | Building in a ≈2 GB machine is impossible (OOM-killed at ≈1.5 GB RSS), see BASELINE. | measured | Documented in `CI_TOOLS.md`; rely on CI |

## Dead code (reachability from `src/main.tsx`, `npm run unreferenced`)

1,979 modules are reachable; 21 files are not. Classification:

| File(s) | Verdict |
|---|---|
| `features/stub.ts`, `shell/PlaceholderToolWindow.tsx` (stub tool window + "implemented by agent N" toast; only importer was the other file) | **Deleted** (dead, and the kind of placeholder the engineering rules forbid). The CSS classes `.tw-placeholder*` in `styles/islands.css` are now unused (left; harmless) |
| `features/tests/testsService.ts` (documented as "orphaned legacy file, no importers" in DECISIONS D11-10) | **Deleted** |
| `features/debug/DemoPanel.tsx` (DECISIONS says it was removed; the file still exists, no importer) | **Deferred** to the cleanup agent (11) — demo page, per instructions |
| `features/lsp/demo/demoXaml.ts`, `lsp/demo/demoServer.worker.ts`, `editor/monaco/editorWorker.ts`, `spell/spell.worker.ts` | **Live** — loaded through Vite `?worker` queries / the demo transport, invisible to the graph |
| `features/xaml/dev/typing/{buffer,edgeFixtures,props,scenarios}.ts` | **Live in tests** — imported by `scripts/xaml-typing-checks.ts` |
| `*/types.ts`, `xaml/adapterTypes.ts` (7 files) | **Live** — type-only, erased by esbuild |

## Latent-bug hunt in the existing code

| ID | Sev | Finding | Status |
|---|---|---|---|
| B01 | I | `TODO|FIXME|HACK|XXX` in `src`/`src-tauri`: only inside the *sample workspace* text (`demo/sampleWorkspace.ts`) and the TODO-panel feature itself. | none to fix |
| B02 | I | `as any`: 1 occurrence (a false positive: the *text* "as any" in an English tooltip in `diagnostics/ui/CategoryCard.tsx`). Empty `catch {}` one-liners: 1 in the whole `src`. Floating promises in `src/app/*`, `src/platform/tauri/*` all end in `.catch` or are `void`-marked inside handlers that already report. | none to fix |
| B03 | S3 | `app/globalErrors.ts`: the user-facing toast is rate-limited to one per 15 s *across all error kinds*; subsequent distinct errors are only in the Output log. Intentional (comment says so); the log still contains every error with a stack. | deferred (design choice) |
| B04 | S3 | `src-tauri/src/store.rs`: `set()` holds the global cache mutex while writing and `fsync`ing — an unrelated key waits for the disk. Not a correctness bug (writes are atomic: temp + `sync_all` + rename, corrupt files are moved aside, keys map injectively and safely to file names incl. reserved device names, `truncate(100)` is safe because the name is ASCII-only). | deferred |
| B05 | S3 | `src-tauri/src/update.rs`: `check_in_dir` is lexical (no canonicalisation → a junction inside `cache/updates` could redirect writes; needs local write access, i.e. already owner-level); `max_bytes == 0` disables the download cap (the frontend always passes `min(settingMb, manifest size) ≥ 10 MB`, so not reachable from the UI); extracted ZIP entries have no total-size cap (zip bomb; the archive is SHA-256-checked by the frontend first — but that check and the extraction are separate steps, a TOCTOU window for a local attacker). ZIP path traversal is handled (`enclosed_name`). | deferred, no trivially-correct patch without being able to compile |
| B06 | **I (important for plugins)** | `src-tauri/src/http.rs` (`http_request`): http/https only, 8 MB cap, redirects ≤ 5, text only — but **no host allow-list**: it can reach `localhost`/LAN addresses. Fine for first-party code; **plugin-originated requests (Agent 05 marketplace/SDK) must go through a permission + host allow-list layer in TypeScript**, never directly to `platform().http`. | documented for Agents 02/05 |
| B07 | S3 | `npm audit --omit=dev`: 2 findings (1 high, 1 moderate): `dompurify <= 3.4.18` (SAFE_FOR_TEMPLATES bypass advisories GHSA-qm7q-q8h9-jg8q, GHSA-hrxw-jjj6-2g2j) pulled in by `monaco-editor@0.58`. Monaco uses DOMPurify for its markdown/hover rendering without the vulnerable `SAFE_FOR_TEMPLATES` mode; `npm audit fix --force` would *downgrade* Monaco to 0.53 (breaking) — not done. | deferred; re-check when Monaco bumps its DOMPurify range |
| B08 | S3 | Docs drift: DECISIONS/PROGRESS describe `DemoPanel.tsx` as removed; it is still in the tree. | deferred to Agent 11 |

## What was *not* verified

Nothing was run on Windows or in a browser. Rust was not compiled locally (no toolchain); it is compiled by the `desktop-preview` job. The app was not started.
