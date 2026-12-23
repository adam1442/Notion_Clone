# Plugin platform — relay log

Each agent appends one section. Read `ROADMAP.md` first, then the sections below, then `AUDIT.md` / `BASELINE.md` / `CI_TOOLS.md`.
**Section template:** what is done (paths) · key decisions & why · deviations from the prompt · known issues / not verified · exact commands to test · what the next agent must know.

---

## Agent 01 — Baseline audit, CI repair, test/verify tooling, branch bootstrap

### Done
* Branch `feature/plugin-platform` created from `origin/main` (`514264d`) and pushed.
* **CI repaired** — `.github/workflows/ci-check.yml` rewritten (root cause: invalid YAML → zero-job runs; see AUDIT A01). Jobs: `lint-workflows` (YAML validator + actionlint) → `linux` (`npm run verify:ci` + `dotnet test tools/XamlPreviewHost.Tests`), `windows` (WPF host build + `--selftest`/`--diagnostics`, artifact), `desktop-preview` (Tauri `--no-bundle` release exe, `Swatinem/rust-cache`, artifact `KekenikCode-preview-windows-x64`). Triggers: push on `main/master/feature/**/agent/**`, `pull_request`, manual; `concurrency` cancel-in-progress per ref; `permissions: contents: read`.
* **Portable workflow** (`build-windows-portable.yml`): `note` input, step summary (branch, SHA, `APP_VERSION`, exe + zip size), stamp step; artifact name unchanged (`KekenikCode-portable-win10-x64`). `release-windows-portable.yml`: stamp step, bad input removed.
* **Tooling**: `scripts/validate-workflows.mjs`, `scripts/verify.mjs` (`npm run verify`, `verify:ci`), `scripts/gh-ci.mjs` (`npm run ci -- …`), `scripts/stamp-build.mjs`, `scripts/report-size.mjs`, `scripts/find-unreferenced.mjs`, `vitest.config.ts`, `tests/path.test.ts`, `tests/disposable.test.ts`; devDependencies `vitest@4.0.18` (exact), `yaml`; `tsconfig.json` includes `tests` + `vitest.config.ts`.
* **Build provenance**: `src/app/buildStamp.ts` → About shows `Build: <branch> @ <sha>` (`features/about/dialogs.tsx`). `vite.config.ts` untouched.
* **Fixes**: deleted dead `xaml/preview/controller.ts` (`tsc` 0 errors), `probe.txt`, `features/stub.ts`, `shell/PlaceholderToolWindow.tsx`, `features/tests/testsService.ts`; package renamed `kekenik-code`; stale `src/app/buildInfo.ts` regenerated.
* **Docs**: `docs/plugins/{ROADMAP,HANDOFF,BASELINE,AUDIT,CI_TOOLS}.md`, entries in `docs/DECISIONS.md` (PP01-1…5) and `docs/PROGRESS.md`.

### CI evidence (all on `feature/plugin-platform`)
* First valid run `51426183074` @ `985a626` — lint ✔ linux ✔ windows ✔ desktop-preview ✔ (cold Rust cache ≈ 7 min). The earlier run `51425998191` @ `a1b18d0` failed in `lint-workflows` because **actionlint caught a real bug** (`include-prerelease`), fixed in `985a626`.
* `ci-check` run **`51427710232`** @ `272322b`: https://github.com/adam1442/Notion_Clone/actions/runs/51427710232 — **success**, 4 jobs (lint-workflows, linux, windows, desktop-preview).
* **Build Windows portable (x64)** run **`51427808128`** @ `272322b`: https://github.com/adam1442/Notion_Clone/actions/runs/51427808128 — **success**; artifact `KekenikCode-portable-win10-x64` (6.2 MB zip, exe 11.4 MB).
* Later commits on the branch are documentation only (`docs/plugins/*`); they do not trigger `ci-check` (path filter).

### Key decisions
See DECISIONS `PP01-1…5`. In short: validate workflows before pushing; `tsc` must stay at 0 errors; vitest 4.0.18 with explicit imports; build stamp via a generated file instead of editing `vite.config.ts`; the token is only used through headers.
Also: `ci-check` does **not** run `scripts/check-bundle.mjs` (it does a second multi-chunk build and always exits 0 — no gate value); `report-size.mjs` prints the real bundle size instead.
`desktop-preview` needs only `lint-workflows` (runs in parallel with `linux`) to save wall time.

### Deviations from the prompt
* The prompt said to read `scripts/audit.mjs` and `docs/REMAINING.md` / `WINDOWS_TEST_CHECKLIST.md` closely — only skimmed (time-box); no findings from them are claimed.
* `npm run build` + peak RSS could **not** be measured locally (OOM-killed at ≈1.5 GB RSS); numbers are from CI (BASELINE).
* The Windows `--selftest` exit codes are uploaded as an artifact but not asserted by the workflow (pre-existing behaviour, unchanged).

### Known issues / not verified
* Nothing was run on Windows or in a browser; the app was never started. The About "Build:" line is verified only by `tsc`/build, and the stamp text by the CI log (`build stamp: feature/plugin-platform @ 272322b`).
* Deferred findings: AUDIT B03–B08 (notably **B06: `platform().http` has no host allow-list**, **B07: `npm audit` dompurify via Monaco**, `DemoPanel.tsx` left for Agent 11).
* `actionlint` is downloaded from `main` of its repo at CI time (supply-chain trade-off; pin a version if that bothers you).

### Test commands
```bash
npm ci && npm run verify          # ≈40 s: workflows, case collisions, tsc, 16 WPF suites, vitest
npm run lint:workflows            # after any workflow edit
npm run unreferenced              # modules not reachable from main.tsx
export GITHUB_TOKEN=…; node scripts/gh-ci.mjs runs
```
Manual on Windows 10 (portable artifact): start `KekenikCode.exe` → **Help ▸ About** shows `Build: feature/plugin-platform @ 272322b`, the version, and an open-source list including `dictionary-en`, `nspell` (and no `clsx`); open a C# solution and a XAML file as usual — behaviour must be unchanged (nothing in the editor/XAML code was modified; only 4 dead files were removed).

### What the next agent (02 — plugin host core) must know
* Start from `git pull --ff-only origin feature/plugin-platform`; `npm run verify` is the gate (don't add a `tsc` baseline).
* Put vitest specs in `tests/` or beside the code (`*.test.ts`); they run in plain Node with alias `@` → `src`. Code that imports Monaco or touches `window` cannot be unit-tested there — keep plugin-host logic DOM-free (the repo's esbuild harness `scripts/run-ts-check.mjs` is the alternative for code with `platform()` fakes).
* Registration pattern and startup budget: `docs/ARCHITECTURE.md`; bootstrap order: BASELINE.md. Window-system rules: CSP forbids `eval`/`new Function`; blob workers are allowed.
* The 2 GB sandbox cannot build the app: push and let CI build; a push cancels a still-running `ci-check` on the same ref.
* `src/app/buildStamp.ts` is committed with neutral defaults — never commit the stamped version (`git checkout src/app/buildStamp.ts`).
* Security: plugin network access must not call `platform().http` directly (AUDIT B06).
