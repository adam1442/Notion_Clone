# Baseline (measured by Agent 01, commit of 2026-12-23 on `feature/plugin-platform`)

Later agents compare against these numbers. "CI" = GitHub `ubuntu-latest` (4 vCPU / 16 GB), "sandbox" = the 2 CPU / 2 GB agent sandbox.

## Bundle

| Metric | Value | Source |
|---|---|---|
| `dist/index.html` (single file, Monaco + workers + dictionaries inlined) | **9,424.01 kB** (vite's kB = 1000 B) | CI `linux` job, `npm run build` |
| modules transformed | 4,920 | same |
| `npm run build` wall time | **17.6 s** in CI (18.4 s incl. npm) | same |
| `npm run build` in the sandbox | **OOM-killed** (exit −9) after 30 s at ≈1,485 MB peak RSS with `--max-old-space-size=1700` | sandbox |
| build peak RSS in CI | not measured (the runner has 16 GB); the sandbox number above is a lower bound, i.e. it needs > 1.5 GB | — |

`npm run verify:ci` now prints the exact byte count + gzip size (`scripts/report-size.mjs`, also appended to the job summary). Compare future
bundles with that line. The startup rule: a plugin/feature not needed at startup must not enlarge the **initial** parse cost — measure with
`node scripts/check-bundle.mjs` (multi-chunk report build; informational, exits 0, needs more RAM than the sandbox has).

## Time (sandbox, warm)

| Step | Time |
|---|---|
| `npx tsc --noEmit` | 22.8 s (CI 18.3 s) — **0 errors** |
| `node scripts/run-wpf-roadmap-checks.mjs` (16 suites) | 13.7 s (slowest: `W5 perf budgets` 2.9 s, `W3 preview v2` 2.0 s, `xaml preview` 1.9 s) |
| `npx vitest run` (2 files, 6 tests) | 0.5 s |
| `node scripts/check-case-collisions.mjs` | 0.1 s |
| `node scripts/validate-workflows.mjs` | 0.1 s |
| **`npm run verify` total** | **≈ 39 s** (CI `Verify` step incl. build: 49 s) |

## CI wall times (first run on the branch)

`lint-workflows` ≈ 15 s · `linux` ≈ 1.5 min (Verify 49 s, xUnit 17 s) · `windows` ≈ 1 min (WPF build 16 s, selftest 7 s) · `desktop-preview` see HANDOFF (first run has no Rust cache).

## Code size

| | |
|---|---|
| `src/**/*.ts(x)` files | 1,091 (≈100,800 lines) — after deleting 3 dead files |
| `src-tauri/src/*.rs` | 22 files, 6,149 lines |
| `scripts/` | 61 files |
| reachable modules from `src/main.tsx` | 1,979 |
| runtime dependencies | 15 (`@tauri-apps/api`, 5× `@xterm/*`, `dictionary-en`, `lucide-react`, `monaco-editor`, `nspell`, `react`, `react-dom`, `vscode-languageserver-types`, `zustand`) |

## `src/app/bootstrap.ts` imports (56 import lines; 45 `register` modules + state/boot helpers)

Feature registrations, in order: `trust`, `updates`, `spell`, `explorer`, `git`, `terminal`, `run`, `debug`, `problems`, `nuget`, `search`, `shell/sidebar`,
`bookmarks`, `postfix`, `mvvm`, `bindingErrors`, `hotreload`, `notifications`, `statusbar`, `editor`, `lsp`, `inlay`, `codelens`, `xaml`, `history`,
`recovery`, `cleanup`, `tests`, `services` (after lsp: overrides `lsp.showLog` with the Output viewer), `settings`, `diagnostics`, `resources`, `about`,
`welcome`, `project/properties`, `resx`, `publish`, `editorconfig`, `assets`, `dependencies`, `decompile`, `generated`, `ef`, `performance`,
`externalTools`, `scratch` (all `@/features/<name>/register`). Then: `@/state/layout.store`, `@/state/settings.store`, `./coreActions`,
`@/features/search/boot`, `./services`, `./bootState`, `./startup`, `@/features/resources/perf`, `@/features/settings/api`, `@/features/themes/manager`.
(Re-generate with `grep -nE "^import" src/app/bootstrap.ts`.) Agent 04 migrates these into built-in plugins; the order comments in the file must survive.

## Not measured (and why)

Startup time in a real WebView2, memory of the running app, Monaco load time: no browser/Windows in the sandbox. `docs/WINDOWS_TEST_CHECKLIST.md`
and `docs/history/plugin-program/HANDOFF.md` list what a human must time on Windows.
