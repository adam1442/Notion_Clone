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

---

## Agent 02 — Plugin platform core (host, manifest, packaging, lifecycle, storage, API v1)

### Done (all under `src/plugins/`, docs in `docs/plugins/{ARCHITECTURE,MANIFEST,API,SECURITY,PACKAGING}.md`)
* **API v1** `api/types.ts` (zero app imports; 1-based line/column). **Manifest** + all 11 contribution points validated by hand-written validators (`packaging/{manifest,contributes,contents,validation}.ts`), semver (`semver.ts`), regex guard, SVG/PNG checks.
* **`.kplugin`** reader/writer on `fflate` (`packaging/kplugin.ts`): own central-directory parse (symlinks, duplicates, case clashes, CRC/size lies, zip-bomb ratio, reserved names…).
* **Storage** `storage/repository.ts` (installed/, state.json commit point, staging, rollback, GC, crash repair) and `storage/pluginData.ts` (5 MiB quota) — only `platform().fs`.
* **Host** `host/pluginHost.ts` (+`context.ts`, `env.ts`, `store.ts`, `activation.ts`, `devFolder.ts`, `pluginLog.ts`, `types.ts`): lifecycle state machine, lazy activation events, dependencies, error budget, safe mode, install/uninstall/enable/disable/reload/rollback/pin, `installFromFolder` with hot reload, leak-proof disposal.
* **Tier C sandbox** `sandbox/{rpc.ts,prelude.worker.js,workerRuntime.ts,providerProxy.ts}`: request/response/notification/cancel/timeouts/size cap; blob-worker source = prelude + plugin factory (no `eval`); capability gating; stale-version dropping; watchdog. Tests execute the **real prelude** in `node:vm`.
* **Editor dynamic**: `languageRegistry.ts` (dynamic registry, associations, sniffers, conflicts), `documents.ts` (`redetectOpenLanguages`, `markManualLanguage`), `monaco/loader.ts` (`onMonacoLoaded`), `shell/statusBarWidgets.ts` (`unregister`), `settings/registry.ts` (`unregisterSettings`), `statusWidgets.tsx` (language menu lists plugin languages).
* **App binding** `app/{appEnv,monacoBridge,monacoConvert,statusItems,boot}.ts(x)`, `register.ts` (settings + `startPluginHost()`; imported by `app/bootstrap.ts`, one call after `startPolish()`), `index.ts` facade, empty `builtin/catalog.ts`.
* **Tests**: 496 vitest tests in `src/plugins/__tests__/*` (+ `builtin/__tests__/fixtures`): semver, manifest matrix, zip hardening, SVG/PNG/regex, storage + simulated crashes, RPC, host lifecycle, leaky plugin, error budget, dependencies, safe mode, dev folder, Tier B package, Tier C end-to-end, permission gating, prelude lock-down, language registry (characterization first, then dynamic).

### Key decisions (also DECISIONS PP02-1…5)
* **Single `HostEnv` seam** instead of importing app modules: all logic is Node-testable; `app/appEnv.ts` is the only binding.
* **`state.json` is the commit point** (atomic write); unreferenced folders are garbage. Simpler than journaling and covered by crash tests.
* **Contributions are applied on *enable*, code on *activate***; declared commands are palette stubs that activate on first run (`CommandBinder`) so `onCommand` works without a second registry.
* **Tier C reuses the Tier A context** on the host side (the worker's RPC calls `createContext()`), so permission checks/tracking have exactly one implementation.
* **Plugin keybindings** are implemented by re-registering the target action with extra `defaultKeys` (the keymap has no add-binding extension point); restored on dispose.
* The explicit user association (`files.associations`) is allowed to override **built-ins** as well (a deliberate deviation: "built-in wins" would make the setting useless for `.h`-like cases).

### Deviations from the prompt
* `fileIcons` and `semanticTokenScopes` are validated and registered in registries (`plugins/fileIcons.ts`, `ExtraTokenTypes`) but **not yet rendered/used** by the explorer / theme engine — nothing visible was added; Agent 03/04/08 wire them.
* `needsReload` is surfaced as `requiresReload` on the record only; no restart UI (Agent 03).
* `files.associations` is registered as a hidden `custom` setting (no editor UI yet).
* Event-style API (`editor.onDid…`) for Tier C only delivers documents after the first listener registration (`editor.subscribe`), plus on-demand sync before each provider call.
* No `localStorage`; `platform().store` is not used at all (single source of truth = `state.json`).

### CI evidence (branch `feature/plugin-platform`)
* `ci-check` run **51435196541** @ `8c56503` — success (lint-workflows, linux incl. 496 vitest tests + 16 WPF suites + production build, windows, desktop-preview): https://github.com/adam1442/Notion_Clone/actions/runs/51435196541
* **Build Windows portable (x64)** run **51435288496** @ `8c56503` — success: https://github.com/adam1442/Notion_Clone/actions/runs/51435288496
* Bundle (from the linux job log): `dist/index.html` **9,546.07 kB** vs BASELINE 9,424.01 kB → **+122 kB (+1.3 %)** (fflate, validators, host, sandbox, bridge, tests excluded). Because the app ships as ONE inlined HTML file, "lazy chunk" saves *parse/execute time at startup*, not download size — whether Vite really defers evaluation of the inlined dynamic chunk was not measured; Agent 10 should check startup time with the portable build (`mark('bootstrap-done')` in `features/resources/perf`).
* `W5 perf budgets` passed in CI (the local 2-CPU failure was timing noise).

### Known issues / NOT verified
* **Nothing was run in a browser or on Windows.** Unverified there: Monaco bridge registrations (`app/monacoBridge.ts` is only type-checked), `redetectOpenLanguages` against real models, blob-worker + CSP behaviour in WebView2 (the lock-down is tested in `node:vm`), status-bar widgets, the settings registry rows.
* Bundle size delta was **not measured locally** (build OOMs in 2 GB). By construction the startup cost is `register.ts` + `languageRegistry` growth + a dynamic `import('./app/boot')`; the host/sandbox/bridge are a lazy chunk (`fflate` is imported only from that chunk). Check `npm run report-size`/CI summary vs BASELINE (9,424.01 kB).
* `W5 perf budgets` (`parse+complete @2000 lines`, 30 ms budget) is flaky on the 2-CPU sandbox (32–35 ms in 2 of 3 runs, also on a tree without UI changes); unrelated to plugins (that suite does not import `src/plugins`). CI is authoritative.
* The regex "execution budget" cannot interrupt a backtracking regex (see SECURITY.md); the static check is a heuristic. A first draft of the alternation rule let `(a|aa)+$` through and hung the test run — fixed with branch-start probing; keep that test.
* No CPU/memory quota for workers; `network.registry` is reserved but unused.

### Test commands
```bash
npm ci && npm run verify                       # workflows, case collisions, tsc, 16 WPF suites, vitest (496 plugin tests among them)
npx vitest run src/plugins                     # ≈ 8 s
node scripts/check-case-collisions.mjs
```
Manual on Windows 10 (portable artifact): the app must behave exactly as before (open a C# solution, a XAML file; status-bar **language menu** still lists the 22 languages; Settings ▸ Tools ▸ Plugins shows *Allow code plugins* / *Plugin safe mode*). There is no plugin UI yet — to try the platform use Agent 05's folder command later; before that only the unit tests exercise it.

### What the next agent must know
* **Agent 03 (UI)**: read `usePluginStore` (`PluginRecord`), call `getPluginHost()` for actions; `host.getLog(id).snapshot()/onDidAppend` for the output view; show `reason`, `requiresReload`, `dependents` (disable returns them — ask, then `cascade`), `lastError`, `recentFailures`; consent dialog must call `install(bytes, {consent})`; build an editor page for `files.associations` and show `listLanguageConflicts()`. Settings rows of plugins are registered under `['Tools','Plugins',<pluginId>]`.
* **Agent 04**: add descriptors to `builtin/catalog.ts` (`manifest.kind: 'builtin'`, `kekenik.` ids, `core: true` only for what safe mode must keep); use `needsMonaco`; `registerBuiltin` must happen before `start()` (boot reads the catalog).
* **Agent 05**: `readKPlugin` is DOM-free and returns `sha256`; verify registry hashes *before* calling `host.install`; add the “Load plugin from folder” command → `installFromFolder`; use `recommendationMatches`. Do not give plugins `platform().http`.
* **Agent 08**: language contributions go through the manifest (`contributes.languages` + `contentSniffer` for `.inc/.h/.com`) or `ctx.languages.registerLanguage`; use `remapSemanticTokens`; Monaco language ids stay registered after disable.
* Never import `src/plugins/host|sandbox|app|packaging|storage` from application code — use `src/plugins/index.ts` (dynamic `getPluginHost()`).
