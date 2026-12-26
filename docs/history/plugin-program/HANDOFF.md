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
* `ci-check` run **`51427710232`** @ `272322b`: https://github.com/adam1442/Kekenik-Code/actions/runs/51427710232 — **success**, 4 jobs (lint-workflows, linux, windows, desktop-preview).
* **Build Windows portable (x64)** run **`51427808128`** @ `272322b`: https://github.com/adam1442/Kekenik-Code/actions/runs/51427808128 — **success**; artifact `KekenikCode-portable-win10-x64` (6.2 MB zip, exe 11.4 MB).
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
* `ci-check` run **51435196541** @ `8c56503` — success (lint-workflows, linux incl. 496 vitest tests + 16 WPF suites + production build, windows, desktop-preview): https://github.com/adam1442/Kekenik-Code/actions/runs/51435196541
* **Build Windows portable (x64)** run **51435288496** @ `8c56503` — success: https://github.com/adam1442/Kekenik-Code/actions/runs/51435288496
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


## Agent 03 — Plugin Manager UI (Settings ▸ Plugins), commands, safe Markdown

### Done
* **Page** `src/features/plugins/*` (see `docs/plugins/UI.md`): Installed tab (search + query language + chips + group counts + “Show built-in” toggle, virtualised 56 px rows, switch with optimistic UI/rollback, context menu, keyboard: ↑↓ Space Enter Delete `/` Ctrl+F Esc), detail pane (README, Features, Changelog, Runtime with log/restart, Dependencies), Settings tab (allow code plugins, safe mode, open folder, reload window), Marketplace + Updates tabs (rendered only when a `PluginCatalogSource` is registered; **no placeholders** otherwise).
* **Install from file** (native picker, `.kplugin` filter; drag & drop in the page; native desktop drops go through `platform/tauri/shell.ts` → `features/plugins/dropInstall`), review dialog, progress, error with “Copy diagnostics” (user names masked), uninstall dialog (delete data checkbox, dependents warning), disable-with-dependents confirm.
* **Actions** (`register.ts`): `plugins.manage` (Tools menu), `plugins.show <id>`, `plugins.installFromFile` (Tools menu), `plugins.enableAll/disableAll` (third-party, confirm), `plugins.reloadWindow`, `plugins.openFolder`, `plugins.safeMode.toggle`; Welcome screen has a “Plugins” button; status-bar widget `plugins.attention` only when an error / reload-required / update exists.
* **Markdown** `src/ui/markdown/` (marked tokens → React, XSS corpus, 256 KiB cap, RTL).
* **Catalog seam** `features/plugins/catalog.ts` + fake in-memory source in tests only.
* **Samples**: `docs/plugins/samples/samples.glsl-syntax-0.1.0.kplugin`, `samples.glsl-extras-1.0.0.kplugin` (depends on the first), produced by `node scripts/make-sample-plugins.mjs` (bundles the real `writeKPlugin` with esbuild and re-reads every package with `readKPlugin`).
* Small host changes: `PluginRecord.installedAt/activationMs/activatedBy`, `host.readAsset`, facade `inspectPluginPackage/pluginErrorCode/compareVersions/PERMISSIONS`; icons `puzzle`, `lock` in `UiIcon`; `Plugins` between Tools and Security in the settings tree; `vitest` includes `*.test.tsx`; devDeps `marked`, `jsdom@26`.

### Decisions (also `docs/DECISIONS.md` PP03-1…4)
* Dialogs reuse `showDialog/confirmDialog` so global actions (enable all, uninstall from the palette) can confirm without the page being open.
* Selection follows keyboard focus in the list (Rider style); the first plugin is selected when none is.
* “Update” data is *pushed* into `usePluginUi.updates` (Agent 05 owns when/how to check); nothing is fetched at startup.
* The ✓ verified badge is fed by `setVerifiedPublishers`; the field is supported, no data yet.
* The plugin security settings stay registered under Tools ▸ Plugins (Agent 02) and are mirrored in the page's Settings tab.

### Deviations / not done
* `host.disable` of dependents and `Update` button inside the detail pane: the button only shows when `updates` contains the plugin; it does not do anything until Agent 05 wires an updater (it is hidden otherwise, so no dead UI today).
* Markdown code blocks are plain monospace (no Monaco colorize — optional in the prompt).
* “Open repository / Report issue” use `manifest.repository / bugs` only (disabled when absent).
* `fileIcons` / `semanticTokenScopes` rendering is still Agent 04/08's.
* No Rust change.

### Not verified (no browser / Windows here)
Real layout and visuals (grid sizes inside the 640 px settings dialog), focus rings, theme colours beyond the contrast audit, WebView2 blob-image rendering, native file picker and native drop on Windows, context-menu placement from the keyboard, behaviour of `platform().system.revealInOsExplorer` for the plugin folder. Everything else is covered by 120+ new vitest tests (jsdom).

### Test commands
```bash
npx vitest run src/ui/markdown src/features/plugins      # ≈ 8 s
node scripts/contrast-audit.mjs && node scripts/make-sample-plugins.mjs
npm run verify
```
### Manual Windows 10 checklist (portable build)
1. Settings (Ctrl+Alt+S) ▸ **Plugins**: list is empty (or built-ins); Welcome screen has a **Plugins** button; Tools ▸ Plugins… opens the same page.
2. **Install from file…** ▸ `docs/plugins/samples/samples.glsl-syntax-0.1.0.kplugin`: review dialog shows icon, “Declarative (Tier B)”, unsigned warning, README (Persian paragraph right-to-left, logo image, blocked raw HTML shown as text). Install ▸ toast “Open details”.
3. Open a file `x.frag`: status-bar language shows **GLSL (sample)**; toggle the switch off: the language disappears from the language menu; on again: it returns. Repeat with the Space key in the list.
4. Install `samples.glsl-extras-…`; disable GLSL Syntax ⇒ “required by … Disable them too?”; Uninstall ⇒ “Also delete data” checkbox.
5. Features tab lists the language + `.vert .frag .glsl`, snippet, setting; Runtime tab shows state/activation; Dependencies tab shows the dependency.
6. Drag the `.kplugin` onto the page (web) / onto the window (desktop; needs “Open files dropped from Windows Explorer” on) ⇒ review dialog.
7. Search: `@disabled`, `@installed @sort:recent`, `glsl`; chips remove filters; `/` focuses search, Esc clears.
8. Tools ▸ **Toggle Plugin Safe Mode** ⇒ toast with “Reload window”.
9. Switch to a light theme and check contrast of badges / selected row.

### What the next agent must know
* Agent 04: built-ins appear with the lock (only `manifest.core`) and cannot be disabled/uninstalled from the UI; provide `assets.icon/readme` (served through `host.readAsset`).
* Agent 05: see “Hooks for Agent 05” in `docs/plugins/UI.md` (`registerCatalogSource`, `setPluginUpdates`, `setVerifiedPublishers`, `showPluginsPage`). Install ✔ through `host.install`; the manager already handles `consent`, “Allow code plugins” offer and review for *file* installs only — registry installs need their own review (reuse `showInstallReview` from `features/plugins/dialogs.tsx`).

### CI evidence (branch `feature/plugin-platform`, commit `44cd732`)
* `ci-check` run **51442308665** — success (lint-workflows, linux incl. 18 vitest files / 614 tests + 16 WPF suites + production build, windows, desktop-preview): https://github.com/adam1442/Kekenik-Code/actions/runs/51442308665
* **Build Windows portable (x64)** run **51443099808** — success: https://github.com/adam1442/Kekenik-Code/actions/runs/51443099808
* Bundle: `dist/index.html` **9,687.32 kB** vs 9,546.07 kB after Agent 02 → **+141 kB (+1.5 %)** (`marked`, Markdown renderer, Plugin Manager chunk). The local 2 GB build was killed by the OOM-killer after “transforming”, so CI is the build authority. Two earlier intermediate pushes (`ef32c28`, `e95fb6d`) had red `ci-check` runs (the `Markdown.tsx` ↔ `markdown.css` case collision flagged by `check-case-collisions` was one cause); the final commit is green.


## Agent 04 — Built-in feature migration (strangler)

### Done
* **Golden snapshot of `main`**: `tests/registrySnapshot.ts` (collector), `tests/golden/registries.main.json` (generated from the unmodified 44-import registration path *before* any feature was touched), `tests/registries.golden.test.ts`, `tests/snapshotDiff.ts`, `tests/coreRegisters.ts`. Runs in jsdom, ≈8 s, no stubs needed.
* **Registration scope + disposable registries** — `src/core/registrationScope.ts` and the registries listed in `docs/plugins/MIGRATION.md`.
* **18 features converted to built-in plugins** (`src/plugins/builtin/<name>/{plugin.json,icon.svg,README.md,index.ts}`): spell, postfix, mvvm, bindingerrors, hotreload, history, cleanup, resx, publish, editorconfig, assets, dependencies, decompile, generated, ef, performance, externaltools, scratch. Each `features/<name>/register.ts` now exports `register()`.
* **Host**: `start({ eagerStartup })` (sequential `onStartup` activation before `start()` resolves), runtime `enable()`/`reload()` activates `onStartup` plugins immediately, fallback `builtin/fallback.ts` if the host cannot start.
* **Boot order** changed to `hydrateSettings → startPluginHost → hydrateLayout` (`app/bootstrap.ts`).
* **Docs**: `docs/plugins/MIGRATION.md` (classification of all modules, mechanism, remaining work), `docs/plugins/feature-graph.md` (+ `scripts/feature-graph.mjs`).
* **Tests**: golden (22), `src/plugins/__tests__/builtinStartup.test.ts` (6). Whole suite: 642 tests, 16 WPF suites, `tsc` 0 errors, case-collision check clean.

### Key decisions (DECISIONS PP04-1…4)
* *Scope capture instead of rewriting every `registerX` call*: registries `track()` their disposers; the plugin entry just wraps `register()` in a scope. Zero per-call edits, hard to forget one — and the leak test proves it.
* *All converted plugins use `onStartup`*: the golden proves Find Action/menus/tool windows are identical; lazy `onCommand` needs ~150 manifest command declarations (left for Agent 10). Heavy code stays lazy inside the features.
* *Order is data*: `shell/registrationOrder.ts`, action first-registration rank.
* *Core stays core*: shell contracts and safety nets are not converted. `later` list with concrete blockers in MIGRATION.md.

### Deviations from the prompt
* 18 plugins converted; **high-risk group (git, terminal, run, debug, nuget, tests, xaml) not converted** and also `bookmarks`, `inlay`, `codelens` (need `stop()` work) — documented with blockers.
* The manifests do not declare `contributes.commands` (see above) and there is no separate `activateAfter` field: the catalog order (`BUILTIN_ORDER`) is the activation order.
* The golden file contains the *registry* picture; it cannot see runtime behaviour (what a registered action does).

### Known issues / NOT verified (no browser, no Windows, no Rust here)
* **The app was never started.** Boot order change (`startPluginHost` before `hydrateLayout`) is covered by reasoning + `tsc` + unit tests only. The production build could not be run locally (2 GB); CI is the build authority.
* Disabling at runtime is proven for *registrations* (golden/leak tests). Behavioural teardown (spell worker released, Monaco providers of postfix/mvvm/bindingErrors/assets removed, scratch completion provider) uses the same disposables but was not exercised in a real editor.
* `resx` requires a reload when toggled (Monaco hooks). `externalTools`' per-tool actions and `generated` watchers are released through `trackFn`/`adopter` — logic is simple but only the registration side is tested.
* Menu order of items with equal `order` is by registration; `listActions()` is now ordered by first-registration rank.
* Settings values of a disabled plugin stay in settings.json but its *definitions* are gone, so Settings ▸ search will not show them until re-enabled.

### Commands to test
```bash
npm ci && npm run verify                       # tsc, case collisions, 16 WPF suites, vitest (642 tests)
npx vitest run tests/registries.golden.test.ts # the equivalence proof (~8 s)
node scripts/feature-graph.mjs                 # regenerates docs/plugins/feature-graph.md
```
### Manual checklist for Windows 10 (portable build)
1. Start the app: layout, menus, status bar, tool-window stripe look exactly as before (27 tool windows; Rider-like default).
2. Settings ▸ Plugins: 18 entries under **Built-in**, all enabled, none locked; open one: icon, README with a commands table.
3. Disable **Spell Checker** (enable spelling first in Settings ▸ Editor ▸ Spelling): squiggles disappear immediately, *Toggle Spell Checker* vanishes from Code menu/Find Action. Re-enable: back, squiggles return.
4. Disable **Entity Framework Tools**, **Decompiler**, **Scratch Files**, **Performance Monitor**, **Publish**: their menu entries, stripe icons, Explorer context-menu items and settings pages disappear; no error toast; File ▸ New has no *Scratch File…*; Search Everywhere has no *Scratches* tab content. Re-enable → identical again.
5. Disable **Local History**: *Local History* items vanish; deleting a file in Explorer no longer snapshots. **Resx** shows "Restart required".
6. Restart: switches persist. Tools ▸ Toggle Plugin Safe Mode + reload: only core features remain (all converted ones are non-core, so they are gone) — turn it off again.
7. Open a C# solution + XAML file: unchanged behaviour (nothing in editor/XAML code was modified).

### What the next agent must know
* To convert another feature: wrap its `register.ts` body in `export function register()`, make every subscription tracked (`Emitter.event`, `onDidChange` and registries already are; zustand `subscribe` needs `trackFn`; Monaco `IDisposable`s created after an `await` need `adopter()`; module-level `registerSettings(...)` in helper files must move into `register()`), add the folder + one line in `BUILTIN_ORDER`, remove the import from `bootstrap.ts` **and** `tests/coreRegisters.ts`, then run the golden test. `module-level state` (`let started`) must live inside `register()` so a second activation starts clean.
* Agents 06–09: the platform path for a first-party plugin is the same (`activateFeature` is for *migrated* code; new plugins implement `activate(ctx)` directly).
* Never import a converted feature's `register.ts` from app code.

### CI evidence (branch `feature/plugin-platform`, commit `8857dd1`)
* `ci-check` run **51447866989** — success (lint-workflows, linux incl. vitest + production build, windows, desktop-preview): https://github.com/adam1442/Kekenik-Code/actions/runs/51447866989
* **Build Windows portable (x64)** run **51447856941** — success: https://github.com/adam1442/Kekenik-Code/actions/runs/51447856941
* Earlier red run `51446576369` (@ `5a7064c`) was my own golden test: `build.maxCpuCount` has a machine-dependent default (1 in the sandbox); the collector now normalizes it (`MACHINE_DEPENDENT_DEFAULTS` in `tests/registrySnapshot.ts`). Add other machine-dependent defaults there if a future CI run shows a `settings:<key>` diff.
* Bundle size delta was not measured locally (2 GB sandbox); compare `npm run size` output in the linux job log with `BASELINE.md` (9,687 kB after Agent 03).


## Agent 05 — Marketplace (registry + search), secure install pipeline, updates, SDK & authoring tools

### Done
* **Registry** (`src/plugins/catalog/registry.ts`, `client.ts`, `docs/plugins/REGISTRY.md`): defensive schema-v1 parser, `RegistryClient` (https / local folder / bundled snapshot; ETag + 6 h TTL + stale-while-revalidate + exponential back-off; shards; clock-skew; offline mode), `mergeRegistries` (never overrides), `resolveRegistrySources` (settings `plugins.registries` hidden + `plugins.extraRegistries` visible).
* **Search** (`catalog/search.ts`): NFKC + Arabic→Persian letters + tatweel/ZWNJ/diacritics + digit folding, inverted index over a vocabulary, field weights, Damerau–Levenshtein typos (≤1 for ≥5, ≤2 for ≥9 chars), prefix, AND→OR fallback, `@category/@publisher/@kind/@installed/@updates/@sort`, pagination, highlight ranges. Benchmark test: median < 15 ms for 5 000 entries (in CI too).
* **Install pipeline** (`src/plugins/install/pipeline.ts`): resolve → compatibility → download → verify → unpack → consent → commit → activate, cancellable, progress, injectable fault per stage, auto-rollback of a failed update; `updates.ts` (computeUpdates, 24 h throttle, silent-update rule, persisted state, recommendations); `signature.ts` (Ed25519 slot, honest “unverified”). `catalog/marketplace.ts` = the `PluginCatalogSource` model (search/details/updates/install, lazy icons & READMEs).
* **App binding** `src/features/plugins/marketplace/{register,binding,commands,io}.ts`: settings (`plugins.autoCheckUpdates` on, `plugins.autoUpdate` off, `plugins.suggestPlugins`, `plugins.developerMode`, registries), lazy catalog source (Marketplace + Updates tabs now appear), actions *Check for Plugin Updates* (Tools menu), *Update All Plugins*, *Roll Back a Plugin…*, `Developer: Load Plugin from Folder… / Reload Plugin / Open Plugin Log` (enabled only in developer mode), deferred (≥ 30 s, idle) update check, “plugin X supports .abc” / “Enable?” suggestions with persisted *Don't ask again*.
* **Authoring**: `tools/kplugin/{src/cli.ts,kplugin.mjs}` (`init|validate|pack|registry-entry|dev`), `templates/plugins/*` (4), `packages/plugin-sdk/` (`index.d.ts` generated by `scripts/build-sdk.mjs`, `schema/plugin.schema.json`), `scripts/build-registry.mjs`, `scripts/verify-registry.mjs`, `.github/workflows/registry.yml`, registry layout in `registry/`, docs `AUTHORING/PUBLISHING/REGISTRY/CONTRIBUTING-PLUGINS` + SECURITY threat model + README “Plugins”.
* **Sample**: release **`plugin-sample-v1`** (assets `kekenik-samples.hello-language-1.0.0.kplugin` and `-1.0.1.kplugin`), entry `registry/plugins/kekenik-samples.hello-language.json`, second registry for the update test `registry/samples/update-registry/index.json`.
* **Tests** (≈ 215 new): `catalog.registry` (25), `catalog.search` (29), `catalog.client` (26), `install.pipeline` (42, incl. fault at each stage + restart repair, disk-full state.json, signatures), `install.updates` (17), `marketplace.e2e` (4, **real local HTTP server**), `authoring` (37: schema↔validator agreement, stale-artefact checks), `tests/templates.test.ts` (22, `npm run test:templates`). Golden registry snapshot extended (additive).

### Key decisions → DECISIONS PP05-1…7. Deviations
* Download hits `platform().updater.download` only (no Rust change) ⇒ **the browser preview cannot install from https registries** (local folders work). Icons: only `data:` URIs or `.svg` over https (the HTTP service is text-only; PNG must be inlined).
* The default URL (`…/main/registry/index.json`) **404s until this branch is merged**; the app then shows the bundled snapshot (tested). Registry workflow “commit back” job only runs on `main`.
* Plugin `readmeUrl` of the sample points at `main` (works after merge).
* The `recommendations` UI uses the Plugin Manager's existing tabs (no dedicated “details of a not-installed plugin” page: **Details** opens the Marketplace tab).
* `plugins.registries` (objects) has no editor; the visible `plugins.extraRegistries` (string[]) is the UI.
* Ed25519 verification is implemented and unit-tested in Node 20 but **never exercised in WebView2**.

### NOT verified (no browser/Windows/Rust here)
Marketplace tab visuals, review dialog hand-over (`reviewWithDialog` closes the dialog after capturing the decision, then the pipeline continues — progress is shown by the tab, but the Updates-tab/“Update all” flow was never clicked), native `update_download` of a plugin package into `cache/updates` (path/`.zip` rule satisfied by construction), WebView2 handling of `?raw` snapshot chunk, notification buttons, `Developer:` commands with the real `chooseDialog`, 30 s idle timer. `npm run build` was not run locally (2 GB) — CI is the authority.

### Commands
```bash
npm ci && npm run verify                       # includes ≈ 215 new tests
npm run test:templates                          # scaffold → validate → pack → registry-entry for the 4 templates
node scripts/build-sdk.mjs --check && node scripts/build-kplugin-cli.mjs --check && node scripts/build-registry.mjs --check
node scripts/verify-registry.mjs                # downloads the sample release asset, checks size/sha256/manifest
node tools/kplugin/kplugin.mjs init ../demo --template code-hello
```

### Windows 10 manual script (portable build)
1. Settings ▸ Tools ▸ Plugins ▸ *Additional plugin registries*: add `https://raw.githubusercontent.com/adam1442/Kekenik-Code/feature/plugin-platform/registry/index.json` (the default URL exists only after merge). Open Settings ▸ **Plugins ▸ Marketplace**: search **`sample`** (also try the typo `sampel`, and `@category:languages`).
2. Select **Hello Language (sample)** ▸ Install ▸ review dialog (Declarative, unsigned) ▸ Install. Create `x.hello`: status bar shows the language; `say "hi"` is highlighted.
3. Update: put `registry/samples/update-registry/` on disk (e.g. `D:\reg2`; folder must contain `index.json`), add `D:\reg2` as an additional registry, then Tools ▸ **Check for Plugin Updates** ⇒ “1 plugin update available: … 1.0.0 → 1.0.1” (Updates tab badge). Update. The plugin shows 1.0.1 and the grammar now knows `while`.
4. Tools ▸ Find Action ▸ **Roll Back a Plugin to its Previous Version…** ⇒ back to 1.0.0. Uninstall via the plugin page.
5. Offline: disconnect the network, restart: Marketplace still lists the sample (cache or bundled snapshot; the banner explains).
6. Developer mode: switch on, **Developer: Load Plugin from Folder…** on a folder made with `kplugin init`; edit the grammar → reloads; **Developer: Open Plugin Log**.
7. Open a file `foo.hello` with the plugin uninstalled ⇒ suggestion “Hello Language (sample) supports .hello files — Install / Details / Don’t ask again”.

### What the next agent must know
* Everything GLSL-related (Agents 06–09) is a **built-in** plugin; to also publish it, add a registry entry only after a real release exists. Use `templates/plugins/*` + `kplugin validate` in tests.
* New settings/actions change the golden snapshot: regenerate it by temporarily writing `collectRegistrySnapshot()` to `tests/golden/registries.main.json` (see commit “extend golden registry snapshot”); the diff must be additive.
* Never import `src/plugins/catalog|install` from app code except through `src/features/plugins/marketplace/binding.ts` (lazy).

### CI evidence (branch `feature/plugin-platform`, code commit `599b5da`)
* `ci-check` run **51453063919** — success (lint-workflows, linux incl. 28 vitest files / 844 tests + 16 WPF suites + production build, windows, desktop-preview): https://github.com/adam1442/Kekenik-Code/actions/runs/51453063919
* `registry` workflow run **51453063761** — success (schema + *online* verification of the released sample asset: size, sha256, manifest equality): https://github.com/adam1442/Kekenik-Code/actions/runs/51453063761
* **Build Windows portable (x64)** run **51453131818** — success: https://github.com/adam1442/Kekenik-Code/actions/runs/51453131818
* Bundle: `dist/index.html` **9,785.57 kB** (gzip 2.79 MiB) vs 9,687.32 kB after Agent 03 (BASELINE 9,424.01 kB). The marketplace is lazy (`binding`, search, pipeline, client, snapshot); startup carries only `marketplace/register.ts` + settings/action descriptors. Earlier push `7348d20` was red only because the golden registry snapshot had to learn the new actions/settings (fixed in `599b5da`).


## Agent 06 — GLSL front-end (pure TypeScript engine)

### Done
* `src/plugins/builtin/glsl/engine/` — `source`, `tokens`, `lexer`, `keywords`, `targets`, `diagnostics`, `condExpr`, `macros`, `preprocessor` (+ `preprocessorTypes`, `postPass`), `ast`, `parserCore`/`parserExpr`/`parser`, `astPrinter`, `symbols`, `binder`, `stage`, `index` (public API). Documented in **`docs/plugins/glsl/ENGINE.md`** (API signatures, node/symbol types, diagnostics table, measured timings) and **`docs/plugins/glsl/GRAMMAR_COVERAGE.md`** (construct × version × test, honest gaps).
* Fixtures: `__fixtures__/valid` (53 files + `include-project/`), `__fixtures__/invalid` (92 files with `// EXPECT: CODE@line:col …` headers).
* Tests: **1 513** in `src/plugins/builtin/glsl/__tests__/` (whole repo: 2 357, `npm run verify` green): fixtures, lexer, source/positions (CRLF/LF/CR/BOM/emoji/Persian), preprocessor (incl. `#if` fuzz vs a BigInt reference, include graph, source-map round trips), parser (precedence table, ≈130 constructs, printer round trip `parse(print(parse(x)))`, recovery matrix), binder, seeded mutation fuzz (53 fixtures × 24 cases + hostile inputs), perf, stage/targets, engine purity (import graph + no DOM/Node globals), glslang oracle.
* **Oracle works**: `glslangValidator` (release `main-tot`, asset `glslang-main-linux-x86_64-release.zip`) accepts all 52 compilable valid fixtures (subroutine fixture skipped: "not yet implemented" in glslang) and rejects every invalid fixture we reject (2 documented exceptions). It ran locally *and* in the CI `linux` job (143 oracle tests, step "Fetch glslangValidator (GLSL oracle)", `continue-on-error`, `tools-cache/` is gitignored).
* `src/plugins/builtin/glsl/index.ts` is a re-export skeleton, **not wired** (no `plugin.json`, no import from app code ⇒ 0 bytes at startup).

### Key decisions (also `docs/DECISIONS.md` PP06-1…6)
Late keyword classification · trivia as raw `leading` text · macro output positioned at the outermost call site (arguments keep theirs) · one diagnostic per mistake · glslang as the oracle · one function symbol with overload list.

### Deviations from the prompt
* Three files exceed the ~500-line goal (`parser.ts` 753, `preprocessor.ts` 774, `binder.ts` 780; each one cohesive class; ceiling enforced at 800 by the purity test). `lexer.ts`, `keywords.ts`, `parserExpr.ts` … are 300–440.
* The prompt's perf targets (lex+preprocess 10 k lines < 30 ms; whole pipeline < 120 ms) are **not met on this sandbox**: measured lex 39 ms, lex+preprocess 63–76 ms, parse 53–58 ms, `analyze` 140–158 ms (CI runner: lex 29 ms, lex+preprocess 81 ms, analyze 187 ms). Tests assert ×3 margins and print the numbers. Nothing was profiled/optimised yet.
* Error codes: lexer/parser use `GLSL1001…1011`, preprocessor `GLSL11xx`, binder `GLSL2xxx` (listed in ENGINE.md); `GLSL3xxx+` is free for Agent 07.
* Keyword/extension tables are written from memory of the specs (≈ 250 known extension names). They are accurate enough for the 145 fixtures and glslang agrees on them, but they are *not* exhaustive — Agent 07's catalog should replace `EXTENSION_TABLE`/`KEYWORDS`.

### Known issues / NOT verified
* Never run inside a real Web Worker / WebView2 (node only; the purity test guards the obvious hazards).
* No resync at a top-level declaration inside an *unclosed* function body (see GRAMMAR_COVERAGE gaps). Built-ins (`gl_*`, `texture`, `dot`…) are intentionally **unresolved** in the binder (`bind.unresolved`) — Agent 07.
* `catalog.search.test.ts` ("builds the index for 5 000 entries quickly (< 400 ms)", Agent 05) is timing-flaky on CI runners: it failed once on commit `533ed24` (499 ms) and passed on re-run. Unrelated to this work.
* Bundle size (CI log) 9,891.55 kB; the engine adds nothing because nothing imports it.

### Exact commands
```bash
npm ci && npm run verify                                  # tsc, case collisions, 16 WPF suites, vitest (2 357 tests)
npx vitest run src/plugins/builtin/glsl                   # the 1 513 engine tests (~25 s; perf test prints timings)
mkdir -p tools-cache && curl -fsSL -o tools-cache/glslang.zip https://github.com/KhronosGroup/glslang/releases/download/main-tot/glslang-main-linux-x86_64-release.zip && unzip -qo tools-cache/glslang.zip -d tools-cache   # enables oracle.test.ts
```

### What the next agent (07: semantics) must know
* Entry points: `analyze(text, options)` / `AnalysisCache` (ENGINE.md has the exact types). Extend `AnalysisResult` with your semantic result; keep the engine folder free of app imports (the purity test will tell you).
* Everything you need positionally is there: `Reference.access` (read/write/readwrite/call/type), `GlslSymbol.typeName/qualifiers/overloads`, `Identifier.viaMacro`, `bind.unresolved` (built-ins + undeclared), `MemberExpression` (swizzle vs field undecided), `CallExpression.callee` (`TypeSpecifier` = constructor), `InitializerList`, `LayoutQualifier.ids[].value`, `target` (`supports(target, feature)` has 25 feature predicates to build on), `pre.extensions`/`extensionDirectives`.
* Add diagnostics with `GLSL3xxx` codes; don't change existing codes (fixtures `// EXPECT:` headers depend on them). Add fixtures in the same format; the oracle test will cross-check them automatically.
* `keywords.ts` decides keyword-ness; if you add built-in *types*, add them there (the parser treats `category === 'type'` keywords as constructors/declarations).
* `stage.ts` has the pure stage/file-association helpers Agent 08 needs (`inferStage`, `looksLikeGlsl`, `isAmbiguousExtension`, `hasGlslExtension`).

### CI evidence (branch `feature/plugin-platform`)
* `ci-check` run **51460654881** (@ `a4fe123`, all 4 jobs incl. linux verify:ci + production build + oracle) — success: https://github.com/adam1442/Kekenik-Code/actions/runs/51460654881
* Earlier red run 51458906568 (@ `533ed24`): only the unrelated flaky Agent-05 timing test above.
* **Build Windows portable (x64)** run **51460874809** (dispatched on `152e6de`, engine code identical to the final commit) — success: https://github.com/adam1442/Kekenik-Code/actions/runs/51460874809

## Agent 07 — GLSL semantics: built-in catalog, type checker, diagnostics, language service

**Done** (all pure TypeScript under `src/plugins/builtin/glsl/engine/`; nothing in the app imports it yet, so no UI change):
* `types/` — type model, per-version implicit conversions, overload ranking, operators, swizzles, std140/std430/scalar layouts, location slots.
* `catalog/` — 294+ built-in function names expanded to 2 000+ typed overloads (`functions.ts`, `textures.ts`), variables and constants,
  layout qualifiers, extension database (what each enables is derived from the other tables), snippets, availability spec language.
* `checker/` — semantic pass, constant folding, diagnostic catalog with `explain(code)` and configurable severities.
* `service/` — completion, hover, signature help, definition/references/rename, highlights, call hierarchy, outline/workspace symbols,
  folding/selection, semantic tokens, inlay hints, colours, quick fixes, refactorings and conversions, formatter, cross-stage `analyzeProgram`.
* `semantic.ts` — `analyzeSemantics()`, the entry point. Exact API, DTOs and performance numbers: `docs/plugins/glsl/SERVICE.md`.
* Docs: `SERVICE.md`, generated `DIAGNOSTICS.md` and `CATALOG.md` (`node scripts/generate-glsl-docs.mjs`; a vitest test fails when stale).

**Key decisions** (also `docs/DECISIONS.md` PP07-*): the checker reuses the binder's symbols instead of resolving names again; built-ins
are compact text tables expanded lazily; glslang is the arbiter where it and a stricter reading of the spec disagreed; the formatter only
rewrites white space, so it cannot change tokens.

**Front-end changes (Agent 06's code):** `Diagnostic.data`; the parser now consumes `[[unroll]]`-style attributes (they used to produce
errors; they are not kept in the AST); the purity test recurses into engine sub-folders and allows `../` imports inside `engine/`.

**Verification**
* `npx vitest run src/plugins/builtin/glsl` → 3379 tests passed locally with glslangValidator 16.7.0 (the catalog overloads compiled by it except
  `ftransform`, float atomics, `subgroupBroadcast`, NVIDIA-only names, the clock and demote functions, and the legacy Rect and 1D-Lod forms;
  checker cases compared with it apart from the documented differences; 0 errors/warnings on all `valid/` fixtures).
* `tsc --noEmit` 0 errors · case collisions none · 16 WPF suites pass.
* Production build: **not completed locally** (OOM-killed, then over the time limit with `GOGC=20`); verified in CI (`ci-check` linux job:
  `dist/index.html` 9 891.80 kB for `72085c1` vs 9 891.55 kB after Agent 06).

**Deviations from the prompt**
* Completion cold path (analyse + first completion, 5 000 lines) is ≈ 205–225 ms, above the 120 ms target; warm ≈ 13–16 ms. Front-end + checker alone ≈ 122 ms.
* Formatter is ≈ 150 ms for 10 000 lines, i.e. at the limit, not under it.
* `GLSL4008` (two packing qualifiers) is a warning and vertex-attribute aliasing in OpenGL is a warning: glslang accepts both.
* Legacy built-ins (`texture2D`, `gl_FragColor`, `attribute`…) count as removed from core at **4.20** (glslang behaviour), deprecated from 1.30.
* Oracle differences kept on purpose: missing `main`, recursion and `gl_FragColor`+`out` mixing are reported here but by glslang only at link time.
* Extension applicability and many extension one-line docs are coarse (`<vendor> extension GL_…` where no text was written).
* Built-in docs are one sentence each; parameters are conveyed by names, not described individually. Extension built-ins link to the extension
  text; man-page links for ray/mesh/legacy names may 404 (URLs are generated from the name and were not fetched).

**Not done / known issues**
* Not modelled built-ins: see "Not modelled" in `CATALOG.md` (NV ray tracing/mesh/cooperative matrix, ARB ballot, most sparse texture
  functions, int64/float16 overloads of common math, shadow LOD, atomic float2/int64).
* Missing checks: `invariant`/`precise` placement, constant-index requirement for sampler arrays in ES 1.00, `#extension … : disable` misuse,
  location overlap for interface block members that carry their own `location`.
* Completion has no special handling for enum-like values beyond integer constants/macros in `case`; no doc-comment parameter completion.
* `GLSL6001` misses cases by design. Rename is refused when the name appears in a macro body.
* The formatter does not re-wrap lines that are already broken and has no blank-line rules around declarations.
* Nothing was tried in an editor, a browser or on Windows: there is no Monaco adapter yet.

**Test commands:** `npx vitest run src/plugins/builtin/glsl` · oracle: unzip the glslang `main-tot` Linux release into `tools-cache/`
(see `ci-check.yml`) · `node scripts/generate-glsl-docs.mjs`.

**Agent 08 must know:** import from `engine/service`; run it in a Worker (cold analysis is too slow for the UI thread on big files);
map `TOKEN_TYPES` onto `semanticLegend.ts`; pre-read includes (synchronous resolver); pass `documentKey` = file path so the stage is
inferred; settings map directly to `severity`, `InlayOptions` and `FormatOptions`; group program stages yourself for `analyzeProgram`.

**CI evidence (code commit `308c512`):** ci-check [51471019202](https://github.com/adam1442/Kekenik-Code/actions/runs/51471019202) ✔
(lint-workflows, linux incl. glslang oracle + build, windows, desktop-preview) · Build Windows portable (x64)
[51471028206](https://github.com/adam1442/Kekenik-Code/actions/runs/51471028206) ✔. Later commits only change documentation.

## Agent 08 — GLSL plugin, part 3: editor integration

### Done
* Built-in plugin **`kekenik.glsl-shader-tools`** (`src/plugins/builtin/glsl/{plugin.json,icon.svg,README.md,index.ts}`), enabled by default.
  Layout and rules: `docs/plugins/glsl/EDITOR.md`.
* `editor/`: Monarch grammars (GLSL, SPIR-V assembly) + language configuration; worker protocol, server and client
  (cancel, stale, crash backoff, 60 s idle stop); all Monaco providers; diagnostics → `markerPipeline` + Problems;
  inactive-region dimming; include resolution with Workspace Trust; target precedence; shader programs + cross-stage checks.
* `app/`: settings page (Editor ▸ Languages ▸ GLSL), status-bar target widget and picker, commands (`Alt+O`, `Ctrl+Q`, …),
  *File ▸ New ▸ Shader File…*, templates, Search Everywhere ▸ Symbols for open shaders, file watcher, one-time tip.
* Shared code touched: semantic legend (10 types appended, `lang-glsl` last), `themes.ts`, `tokenRules.ts`, the four
  built-in themes, `contrast-audit.mjs`, `FileIcon` (now shows plugin-contributed icons for unknown files),
  `ProblemSource` (+`glsl`), "Enable?" suggestion (now also for disabled built-ins), `check-bundle.mjs`, `vitest.config.ts`.
* Engine fix: long `a + b + …` chains overflowed the stack in the checker (`checker/expressions.ts`).

### Verification
* `npm run verify` green. `__tests__/editor/monaco.test.ts`: **real Monaco under jsdom** with the real server behind an
  in-process transport: highlighting, diagnostics, completion, hover, signature, navigation, rename (also across an
  include), semantic tokens, symbols, folding, formatting, colours, code actions, hints, lenses, links, targets,
  programs, language switching, disposal (no providers/markers/decorations/problems/workers left) and **0 errors on all
  `valid/` fixtures**. Plus `client`, `pure` (legend snapshot of `main`, trust, manifest), `bundle` (engine only in the
  worker) and `tests/glslPlugin.leak.test.ts`.
* The worker entry bundled with esbuild (IIFE) runs in a bare `vm` context and answers, so it has no DOM dependency.
* Numbers: `dist/index.html` 10 174 932 bytes on `beff76d` (CI) vs 9 891.80 kB after Agent 07: **≈ +283 kB**.
  Server on a 4 200-line shader (sandbox): outline 110 ms (includes analysis), tokens 65 ms, completion 27 ms, hover 1 ms.
  CI, 5 000 lines: analyse + first completion 195 ms, warm 11 ms.

### Deviations (see DECISIONS PP08-*)
* Providers are registered directly on Monaco (tracked in `ctx.subscriptions`), not through `ctx.languages.*`.
* **Startup cost is not zero.** The product is one HTML file, so the adapter code (≈ 52 kB minified) plus manifest, icon
  and README are parsed at startup; nothing runs until a shader opens. The engine is inside the worker's inlined source
  and is not compiled on the main thread.
* One colored 24×24 SVG icon (no separate `currentColor` / 128 px variants).
* No `.editorconfig` `glsl_target` keys and no dedicated association settings (`files.associations` covers `.com` etc.).
* Snippets come from completion; nothing was added to the live-template system.
* Workspace symbol search covers open shaders and what they include, not every shader file in the folder.
* Vulkan is inferred from Vulkan-only constructs when no target is chosen.

### Known issues / NOT verified
* **Never run in a browser, WebView2 or Windows.** Not exercised: the real `Worker`, everything in `app/` except
  registration/disposal (status widget, picker, commands, file creation, watcher, `applyWorkspaceEdit`), on-screen
  theme colours, peek/opening another file, the Problems window rendering, the "Enable?" notification.
* A test of the CSS dimming, settings changes reaching the worker from the dialog, and Trust changes does not exist.
* If any `#include` is unresolved, every watched file change triggers a re-analysis of open shaders (debounced).
* A shader that makes the engine throw shows no diagnostics (logged in the worker console).

### Commands
```bash
npm ci && npm run verify
npx vitest run src/plugins/builtin/glsl/__tests__/editor tests/glslPlugin.leak.test.ts
node scripts/contrast-audit.mjs
```

### Manual script for Windows 10 (portable build)
1. Open a folder with `a.vert`, `a.frag`, `b.comp`, `c.geom`, `d.tesc`, `e.tese`, `f.rgen`, `g.mesh` (File ▸ New ▸ Shader File…).
   Check the shader icon in explorer and tabs, colours, and the status-bar target per stage.
2. Type `gl_`, `layout(`, `v.` on a `vec3`, `#`, `#include "`. Hover `texture`; type `mix(`.
3. `#version 450` + a loose `uniform float u;`: pick **Vulkan 1.2** in the status bar → error appears; pick Automatic → gone.
   Check the Problems window and *Explain GLSLxxxx* on the light bulb.
4. `Shift+F6` on a symbol declared in an include; go to definition into the include; `Alt+O` between `a.vert`/`a.frag`.
5. Break the `out`/`in` interface between `a.vert` and `a.frag` → cross-stage diagnostic.
6. Reformat Code; `Ctrl+Q`; the colour picker on `vec3(1.0, 0.5, 0.0)`; Find Action ▸ *Open GLSL Reference*.
7. Settings ▸ Plugins: disable **GLSL Shader Tools** with a shader open → plain text, no squiggles, no widget, no
   Shader File menu entry, no error toast. Enable again → all back. Open a `.frag` while disabled → "Enable" suggestion.
8. Switch all four themes; open a `.com` DOS binary (stays non-GLSL) and a GLSL `.com` file.
9. Open a C# solution and XAML: unchanged.

### What Agent 09 must know
* Add tool/validator settings in `editor/settings.ts`; run processes from the main thread (`app/`), respecting Trust.
* External diagnostics: publish through `markerPipeline` with their own owner, or merge in `controller.publish`.
* `controller.targetFor(path)` gives the chosen target; `controller.siblings(path)` the program files.

### CI evidence (code commit `606fd34`)
ci-check [51477300675](https://github.com/adam1442/Kekenik-Code/actions/runs/51477300675) ✔ · Build Windows portable (x64)
[51477297450](https://github.com/adam1442/Kekenik-Code/actions/runs/51477297450) ✔. Later commits only change documentation.

## Agent 09 — GLSL plugin, part 4: toolchain, SPIR-V, live preview

### Done
* `src/plugins/builtin/glsl/toolchain/` (+ `tools-manifest.json`), `preview/`, `app/toolchain/`, `app/preview/`,
  `engine/service/reflect.ts` (+ worker method `reflect`). Docs: `glsl/TOOLCHAIN.md`, `glsl/PREVIEW.md`.
* Shared code touched: `packaging/kplugin.ts` (exported central-directory reader, header offset; `tools/kplugin` rebuilt),
  `problems/model.ts` (+`glslang`), `decompile/virtualDocs.ts` + `DecompiledBar.tsx` (origin `shader`),
  `editor/controller.ts` (`markerFilter`, `republish`), `plugin.json` (+`onFileExtension:.spv`). No Rust, CSP or package change.

### Verification
* `npm run verify` green (4 066 passed, 324 skipped without a local `tools-cache`). ~120 new tests: fake process service,
  54 parser cases, fake WebGL2, jsdom wiring with real Monaco, `real.test.ts` with real binaries (all of them locally on
  Linux; glslang only in CI).
* The pinned **Windows** archives were downloaded and pass the extractor (PE headers seen). The executables were not run.
* Local production build exceeded the 560 s limit; built in CI. `dist/index.html` 10 258 397 bytes on `06a8490`
  (+≈83 kB over Agent 08's 10 174 932). The new UI code is parsed at startup like all code in the single-file bundle;
  nothing runs or spawns until a shader activates the plugin.

### Deviations
* No `--stdin`; no consent override in Restricted Mode; no naga, cubemaps, GIF, or `dotnet build` hook.
* SPIRV-Tools comes from an untested CI artifact that expires 15 Dec 2027; SPIRV-Cross and glslc are not provisioned.
* The tool windows appear only after the plugin activated (a shader was opened).
* Only 4 of the matrix targets; OpenGL validation otherwise uses the file's own `#version`.

### Known issues / NOT verified
* Never run on Windows, WebView2 or a GPU: provisioning download, `*.exe` execution, non-ASCII arguments, VC++ runtime,
  rendering, screenshot, fullscreen, context loss, UI layout and themes.
* Include-file errors from *open* shaders show in Problems but not as squiggles inside the include.
* The watchdog cannot interrupt one hanging draw call. A throttled but visible window could pause the preview.
* A disassembly of an OpenGL shader without explicit locations fails (glslang `-G`).
* Version probes of discovered tools appear in the Output tab.

### Commands
```bash
npm ci && npm run verify
npx vitest run src/plugins/builtin/glsl/__tests__/toolchain
KK_SHADER_TOOLS=/folder/with/glslang+spirv-tools+spirv-cross npx vitest run src/plugins/builtin/glsl/__tests__/toolchain/real.test.ts
```

### Manual script for Windows 10 (portable build)
1. Open and **trust** a folder (also try one with Persian name and spaces). Open a `.comp`; accept the one-time prompt or run
   *Install Khronos Shader Tools…*. Watch progress, try Cancel once, retry; Output shows the verified SHA-256.
   Tools tab / Settings ▸ GLSL: glslang and spirv-* with versions.
2. Vulkan compute shader with an error: save → `glslang` marker and Problems entry; fix → gone. *Validate for All Targets*.
3. *Compile to SPIR-V* (size, spirv-val), *Disassemble SPIR-V* (caret highlights source lines), *Optimize*, double-click the
   `.spv`, *Show Shader Reflection*. With the Vulkan SDK: *Cross-Compile*.
4. ShaderToy `.frag` with `uniform float speed; // @range(0,4) @default(1)` → **Preview**; move the slider, drag the mouse,
   type an error (line marker, last frame stays), pause, scrub, scale, screenshot, fullscreen, pin.
5. Restrict the workspace: no tool runs, preview and built-in diagnostics still work.
6. Disable the plugin: both tool windows, markers, bar and menu entries disappear.

### What Agent 10 must know
* Highest risk is everything in the list above; start with provisioning and the preview on real hardware.
* The manifest needs a new SPIRV-Tools pin before Dec 2027.

## Agent 11 — Final cleanup and merge

### Done
* Removed demo, simulation, dev-page, smoke and manual-test material (≈99 files, ≈8 100 lines net); plan and reasons in
  `CLEANUP_PLAN.md` (this folder). One commit per category, so each can be reverted alone.
* Pure checks and fixtures moved to `tests/` (`checks/`, `suites/`, `fixtures/`, `selfChecks.test.ts`, `suites.test.ts`).
  15 feature suites that nothing invoked now run in `npm test`.
* The browser platform is files + settings only (`src/platform/web/unavailable.ts`).
* `scripts/check-bundle.mjs --assert-only` (part of `verify --ci`) fails if demo literals reach `dist/index.html`.

### Fixed on the way
* *Keyboard Shortcuts* and the status-bar *Show Log* opened `#/dev/*` pages; they now open Settings ▸ Keymap and
  Services ▸ Output.
* *New ▸ File* threw `Missing template text: config/empty.txt` (the file was never committed).

### Behaviour changes (all removals of sample data)
* NuGet no longer shows built-in sample packages when the source is unreachable; it shows the error. Setting
  `nuget.offlineDemo` is gone. The 60 s network back-off that fed the sample data is gone too.
* Language-server choice `demo` is gone (a stored value behaves as `auto`). The eight "Run Self-Checks" commands are gone.
* Golden registry snapshot: only those commands, `workspace.openDemo*`, `build.demo.toggleError`, `nuget.offlineDemo`,
  the `demo` enum value (and its description) and the resulting order shift of three .NET settings changed.

### Kept, with reason
* Minimal web platform and `memorySearch` (tests, `npm run dev`); `templates/`; `tools/XamlPreviewHost*`;
  `docs/theme-examples` (referenced by `docs/THEMES.md`); developer tooling scripts; old history documents.
* `run*SelfChecks` functions that live inside product modules (EF, emit plan, counters, binding output, test debugger):
  called from tests, tree-shaken from the app.
* No npm dependency became unused.

### Removed checks without replacement
Smoke/probe scripts (`smoke-ui`, `audit`, `agent32-dom-check`, `editor-intel-e2e` with `tools/e2e`, `xaml-typing-real`,
`xaml-w2-probe`, `sim-mc3024-check`, `hunk-git-check`, `rpc-null-params-check`), the sample-package test, a check of
demo-server parsing and multi-cursor sync against real Monaco (needed a browser), and one W5 template check that only
passed because of demo project text.

### Left for the human
* Test the merged build on Windows 10: the cleaned build was not run on Windows by any agent.
* Delete `feature/plugin-platform` and `feature/plugin-system-opengl-shaders` if wanted; revoke the GitHub token used by
  the agents; the `plugin-sample-v1` GitHub release is no longer referenced and can be deleted.

## Agent 11 (continuation) — leftovers, verification and merge

The previous Agent 11 session finished the removals and opened PR #3 but ran out of budget before merging.

### Done
* Fixed what the removals left behind: seven built-in plugin READMEs (visible in the plugin manager) still listed removed
  self-check commands (`tests/pluginReadmes.test.ts` now guards this); dead `simulateCrash`, dev-page CSS, stale comments,
  a walk over the deleted `docs/fixtures`; reference docs that still described demo backends, `#/dev` pages or moved
  scripts. Historical logs got a one-line note instead of being rewritten.
* PR #3 merged with a merge commit: `e24bb6d33cbeee3c5ba3700a1415e3981629e7c1`.

### Evidence
* `npm run verify` on `b1d71e9`: tsc 0 errors, 16 WPF suites, vitest 4150 passed / 324 skipped; 4999 XAML typing checks.
* `main` at `e24bb6d`: ci-check run 51552873816 (lint-workflows, linux, windows, desktop-preview), registry run
  51552874048, portable build run 51552865694 (artifact 6 609 507 bytes) — all green.
* `dist/index.html` 9 861 001 bytes (gzip 2 937 196): about +437 kB over `BASELINE.md` (plugin platform and GLSL),
  about −397 kB against Agent 09's pre-cleanup build. No npm dependency became unused.
* The portable zip holds the app, the XAML preview host and empty `data/` folders. Strings inside the exe cannot be
  searched (assets are compressed); the demo-marker assertion on `dist/index.html` is the check that counts.

### Not verified
No agent ran the cleaned build on Windows. Smoke-test it: open a solution, New ▸ File, Keyboard Shortcuts, status-bar
Show Log, open a `.frag` and the preview, Settings ▸ Plugins.
