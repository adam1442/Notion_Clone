# PROGRESS

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

## Profiler — Agent 07: UI shell, live monitor, Profile button (2026-12-26)
* ✅ Tool window shell, design kit (`kp-*`), recording life cycle (state machine + recorder), live monitor, Overview with placeholder health score, Sessions + quota, Profile split button / actions / status widget; 151 profiler vitest tests + `tsc` 0 errors; CI run 51928914628 green incl. a real-host Windows end-to-end (CpuRatio, 5 s recording → Overview data). Details: `docs/profiler/UI_SHELL.md`.
* 🟡 not seen on a real display; CPU/Memory/GC/Events/Threads/Freezes/Insights views are placeholders (Agents 08–10); "Mark moment" is not stored in the session.

## Kekenik Profiler — relay agent 03: CPU analysis
* ✅ (xUnit on fixture apps, Linux + Windows CI) hot spots, call tree, callers/callees, flame data, threads, source file:line; `CpuRatio` measured 74.6–75.1 % for a known 75 %. 1.36 M samples: 3.2 s, 181 MB peak.
* 🟡 host stays at 81–87 MB after an analysis (budget 60) until it stops itself.
* ⏭ No UI yet; nothing tried on a real Windows desktop. Details: `docs/profiler/{CPU_ANALYSIS,STATE,HANDOFF-03}.md`.

## Kekenik Profiler — relay agent 02: host capture engine
* ✅ (xUnit on real fixture apps, Linux) attach / startup launch / env-var fallback, safety limits, lost-event count, session store with quota, live counters, `ProfilerHost collect`; 12 fixtures with known answers. Minimum target is now .NET 6.
* ⏭ No UI yet. Not run on a real Windows desktop; CPU/heap numbers are not analysed yet (agents 03+).
* Details: `docs/profiler/{CAPTURE,STATE,HANDOFF-02}.md`.

## Kekenik Profiler — relay agent 01: foundation
* ✅ Contracts in `docs/profiler/`; `tools/ProfilerHost` (hello, env.check, listProcesses) with xUnit on Linux + Windows CI; plugin `kekenik.profiler`, TS client, golden protocol files; host packaged in the portable ZIP.
* ⏭ The Profiler window is a placeholder and has not been seen running on a desktop; nothing records or analyses yet. Feasibility report download failed (404), see `docs/profiler/FEASIBILITY.md`.
* Next: `docs/profiler/HANDOFF-01.md`.

## Plugin platform — Agent 07: GLSL semantics and language service (2026-12-24)
* ✅ engine-only (not wired into the app): built-in catalog, type checker, diagnostics, language-service logic, formatter; 3379 GLSL tests including a glslang differential oracle. Details: `docs/plugins/glsl/{SERVICE,DIAGNOSTICS,CATALOG}.md`, `docs/history/plugin-program/HANDOFF.md`.
* 🟡 cold completion on 5 000 lines ≈ 210 ms (target 120 ms); some extension built-ins not modelled; no editor integration yet (Agent 08).

**Marker legend (Agent 10A, kept by 10B–10J):** ✅ implemented, wired, type-checks, builds and verified (evidence on the line) · 🟡 partial — the line says precisely what is missing · ❌ not started · ⏭ cannot be completed in the web preview, needs the desktop backend (the line names the dependency; see docs/TAURI_HANDOFF.md) · ⛔ dropped by an explicit decision (reason in DECISIONS.md). Older lines that say “✅/🟡” mean “works, some parts unverified”; read their text. Evidence harness: `node scripts/audit.mjs` (needs `npm i --no-save jsdom`) and `node scripts/smoke-ui.mjs`.

## Plugin platform — Agent 01: baseline audit, CI repair, test/verify tooling (2026-12-23)
* ✅ `ci-check` was invalid YAML (zero-job runs) → rewritten, validated by `scripts/validate-workflows.mjs` + actionlint, now runs on feature branches/PRs; green on `feature/plugin-platform` (see `docs/history/plugin-program/HANDOFF.md` for run URLs).
* ✅ `tsc --noEmit` = 0 errors (dead `xaml/preview/controller.ts` removed, plus 3 more provably dead files); `npm run verify` (≈40 s), vitest 4.0.18, `scripts/gh-ci.mjs`, build stamp in About.
* 🟡 not verified: anything on Windows / in a browser; the app was not started. Details: `docs/plugins/{AUDIT,BASELINE,HANDOFF}.md`.

## Agent 32 — UI overhaul: context menus, popups, dialogs, components, visual consistency (improvement series)
Environment: no `docs/CLEANUP_REPORT.md` ⇒ demo backends + dev routes exist (`#/dev/ui-kit` added); no Windows; **no working browser** (headless Chromium installed but system libs missing) ⇒ nothing below was seen rendered. Details: `docs/UI_AUDIT.md`, `docs/UI_GUIDE.md`, decisions D32-1…15, checklist “Agent 32”.
* ✅ verified (`tsc --noEmit`, `npm run build`, `scripts/agent32-checks.ts` 15 pass, `scripts/agent32-dom-check.mjs` 12 pass (the real `ContextMenuHost` + `Dropdown` driven in jsdom: roles, auto-clean, hover-open of a sibling submenu panel, Esc closes one level, single-key mnemonic, dropdown selection; no layout, so geometry/hover-bridge not exercised), `scripts/smoke-ui.mjs` still passes, `scripts/menu-lint-scan.ts` 0 issues over 500 labels, `scripts/contrast-audit.mjs` ALL PASS + derived roles computed): token foundation (spacing/type/radii/metrics/motion, density, corner style, animations, accent presets + custom, light/dark color roles with AA fixes), menu pipeline (auto-clean, verb-icon fallback, lint rules, label auto-fix of 53 literals, `showDisabled`/icons/shortcuts/mnemonics prefs), `Select`/`Dropdown` (26 native selects replaced; none remain), `Switch`, `Button` variants/sizes/loading, settings two-column rows + number stepper, Dialog header/body/footer, rich tooltip, `#/dev/ui-kit`.
* 🟡 implemented + type-checked, **not seen in a browser**: rebuilt `ContextMenu` (20 px icon slot, radio items, single-key mnemonics, hover bridge/safe triangle, 120 ms delay, siblings-not-children submenus with `contain` + 80 ms animation, memoised rows, open timing ring buffer), all new CSS (menu.css, ui.css, monaco-skin.css, settings rows, scrollbars incl. Monaco, tabs indicator, toast card, status bar), tree density row heights, editor menu regrouped to 12 top-level entries.
* ⏭ verify on device: everything in WINDOWS_TEST_CHECKLIST “Agent 32” (125 %/150 % DPI crispness, submenu bridge feel, 100-item menu open time — record in UI_GUIDE, Persian text in menus/tabs/trees, Monaco widget restyle, scrollbars).
* ❌ not done: per-menu re-ordering/content audit of the other ≈ 80 menu models (only editor menu restructured; dev-time lint reports >12 top-level entries when each opens), shortcut hints for items that lack them, “Find Action” field in the hamburger menu, file-type sprite icon audit, color-picker popover with alpha, path-picker/clear-button input variants, notification-center restyle beyond the toast card, skeleton states wired into real panels, multi-monitor edge handling.
* Notes for the next agent: add menus with `showContextMenu`/`showMenuBelow` only (never a second menu implementation); Title Case + `…` rules are enforced by `menuLintRules.ts`; use `Dropdown`/`Select`, never `<select>`; use tokens (`--space-*`, `--r-*`, `--ctl-h`), not literals; hover styles in CSS (`:hover`), not React state; don't re-add `scrollbar-width`.

## Agent 31 — Tool Window Sidebar: right-click to choose which icons are shown (improvement series, layout fix)
Environment: no `docs/CLEANUP_REPORT.md` ⇒ demo backends exist (not needed); no Windows, no browser, no Rust change. Details: `docs/SIDEBAR.md`, decisions D31-1…14, checklist “Agent 31”.
* ✅ verified (`tsc --noEmit`, `npm run build`, `scripts/agent31-checks.ts` 25 pass, jsdom smoke of the real App): descriptor `category` / `defaultVisible` / `description` on all 27 windows (defaults rule documented), `stripeConfig` + `sidebar.version` in the layout store, stripe menu (all windows by category, ✓, shortcut text, keepOpen toggling, filter field, sticky footer, icon section with Open/Hide/Move/View Mode/Resize), Undo toast, temporary icons, “All Tool Windows” menu, View ▸ Tool Windows with “shown” check, first-run migration dialog (never removes), presets, Reset, Show All / Hide All Except Active.
* 🟡 implemented + type-checked but **not run in a real browser**: drag & drop with insertion marker (and between stripes), ResizeObserver overflow “⋯ N more” (ResizeObserver is stubbed in jsdom), compact/spacing/number badges, hover-to-reveal CSS, roving tabindex/arrow keys/Menu key, Settings ▸ Tool Windows page (drag handle, placement select), workspace override + `autoPresetByProjectKind` (WPF detection from loaded project models).
* ⏭ verify on device: everything in WINDOWS_TEST_CHECKLIST “Agent 31” (esp. 31-7 DnD, 31-8 768-px height, 31-10 hover reveal, 31-12 workspace override).
* ❌ not done: Dock Unpinned / Undock (items are shown disabled); user-defined presets; per-workspace persistence was not verified against the real workspace settings file.
* Notes for the next agent: new tool windows MUST set `category` and are hidden by default unless `defaultVisible: true`; use `anchorOf(id)` not `descriptor.anchor`; menu models live in `shell/sidebar/stripeMenu.ts`; `Reset Layout` no longer resets stripe order (D31-11).

## Agent 10J — Completion pass driven by a real-world report (reusable Agent 10 prompt, 2026-12-23)

Marker counts (`str.count`, whole file, historical lines included): before ✅ 319 · 🟡 215 · ❌ 75 · ⏭ 120 · ⛔ 13 → after (incl. this section) ✅ 322 · 🟡 227 · ❌ 76 · ⏭ 125 · ⛔ 13. Real change of this run: +3 ✅ (built-in catalog coverage, additive merge, build health), +12 🟡 (new, each with the missing verification named), 1 ❌ (needs server trace).

Source: a user report from a Windows machine (multi-project WPF solutions: bogus errors, IntelliSense not working across projects, XAML preview errors on valid pages, XAML completion missing tags/properties, `Package SkiaSharp, version 4.150.0 was not found` shown permanently, Roslyn/app logs and a Language-Features dump). Plan: `docs/COMPLETION_PLAN.md` ▸ “Agent 10J”. Build, `tsc`, `node scripts/xaml-checks.mjs` (198/198), `node scripts/xaml-project-checks.mjs` (85/85) and the new `node scripts/run-vite-check.mjs scripts/agent10j-checks.ts` (ALL PASS) are green. The sandbox has no Windows, no Roslyn, no .NET and no browser in this run: every item below says exactly what was and was not exercised.

**Root cause of the “false errors / nothing works in multi-project solutions” report (from the logs):** `MathTerrain.Core.csproj` (and `LearnOpenGl.csproj`) *failed to load* in Roslyn — `NETSDK1064 Package SkiaSharp, version 4.150.0 was not found` (the package is missing from the local NuGet cache although `obj/project.assets.json` exists, so the old “assets file ok ⇒ no restore” rule never restored). A project that fails to load is analysed without references, and every project that references it cascades: `CS0246/CS0103/CS1061 …` everywhere, no completion, documentSymbol/foldingRange timeouts, XAML code generation “exit 1” on all three strategies, and the XAML preview/IntelliSense lacking the project's types. The app never told the user (it only wrote the line to the Language Server log).

- 🟡 **Load-failure detection** — `features/lsp/loadHealth.ts`: parses the server log (`Error while loading X.csproj: Package P, version V was not found`, restore/assets errors, `Successfully completed load of X.csproj` clears) into a per-project failure table. verified: `scripts/agent10j-checks.ts` with the exact lines from the report (package + version parsed, misc-file “has unresolved dependencies” lines ignored, sibling-prefix and Windows case-insensitive path attribution, success clears). 🟡 not exercised against a live Roslyn.
- 🟡 **Cascading false errors replaced by one hint** — `adapters/markers.ts` runs diagnostics through `filterDiagnostics` for files of a failed project: unresolved-symbol/overload/nullable cascade codes (CS0246, CS0103, CS1061, CS0518, CS86xx … list in `loadHealth.ts`) are replaced by ONE information diagnostic `KK-LOAD` (“N errors hidden: X.csproj could not be loaded — NuGet package P V is not in the local package cache. Run Restore NuGet Packages.”); syntax errors and unrelated semantic errors pass through. verified: script (6 diagnostics → 3 kept + hint; healthy project untouched; clears after a successful reload). 🟡 marker path type-checks, not clicked in a browser (the demo server never fails a project load).
- 🟡 **Restore assistant** — `features/lsp/restoreAssist.ts` (installed from `lsp/register.ts`): when projects fail to load for a restorable reason it runs `dotnet restore` once per distinct failure set through `BuildService` (solution or project), only in trusted workspaces and not in Power Save Mode (both cases produce an explaining notification instead), then notifies the server (`didChangeWatchedFiles` for the csproj + `obj/project.assets.json`), re-sends `solution/open`, re-pulls diagnostics and re-runs XAML code generation. A failed restore gets an explanation (offline / version no feed has) with Retry, Build output and Language-Server-log actions. `roslynEvents.projectNeedsRestore` — which nobody subscribed to since Agent 3 — now triggers the same path. ⏭ needs real `dotnet`/Roslyn to exercise (checklist 10J-1). No setting yet to switch auto-restore off (it is guarded by trust + Power Save).
- 🟡 **XAML code generation: restore on NETSDK1064** — `xaml/codebehind/generated/service.ts`: when all strategies fail with a restore-class error (NETSDK1064/1004/1005/1047/1085, NU1101/1102/1103/1301) a `dotnet restore` runs and the strategies are retried once (previously restore only ran when `project.assets.json` was missing/stale); if the restore itself fails the message says so instead of “markup compiler produced no files”. tsc only; ⏭ Windows.
- 🟡 **Semantic tokens never registered with Roslyn** — the report's “server does NOT advertise semanticTokens/full … provider NOT registered” was a real bug: Roslyn advertises only `range`, but `adapters/index.ts` gated the whole adapter on `full`. The adapter (which already had a range provider) is now always installed and registers whichever of full/range the server offers; the Language Features report shows a feature as advertised when ANY of its methods is. ⏭ real Roslyn to see colours.
- 🟡 **`textDocument/documentSymbol` for non-code files** (`.editorconfig`, `NuGet.Config`, `.csproj` → Roslyn error “Failed to get language”) — `LspService.documentSymbols` now only asks for `.cs/.csx/.razor/.cshtml/.vb`. Explorer/Structure/Search callers go through it. tsc; not run against Roslyn.
- 🟡 **`error events: listener threw Illegal value for lineNumber`** (3× in the app log, each right after a tab switch) — probable cause found by reading: the diagnostics inline-message layer (`appearance/editorLayer.ts`) used the editor's *previous* visible ranges against the *new* model → `getLineMaxColumn(line > lineCount)`. Guarded. The emitter now logs message + 3 stack frames for any listener failure, so a recurrence is identifiable. Not reproduced in the sandbox.
- ✅ **XAML catalog coverage (built-in)** — 80 further WPF types in `catalog/data/extra.ts` (ListViewItem, DataGridRow/Cell/ColumnHeader, GridViewColumnHeader, TabPanel, ToolBarPanel, FlowDocument viewers, InkCanvas, Thumb, Track, TickBar, AccessText, flow Table/List/Figure/Floater/BlockUIContainer, EventSetter, drawing/bitmap types, Int32/String/Boolean/Path animations, 3-D (Viewport3D, cameras, lights, models, materials), validation rules, BindingGroup, InputScope …). verified: `agent10j-checks.ts` (13 sample types present, `DataGridRow` inherits `Control.Background`, `Figure` reaches `TextElement`), `xaml-checks` 198/198.
- ✅ **`Catalog.merge` (additive catalog merge)** — existing hand-written docs/values win; missing props/events/base/content property are added; new types/enums are added. verified: `agent10j-checks.ts` (4 assertions).
- 🟡 **Reflection catalog (every real WPF / project / third-party element and property)** — TS: `xaml/reflect/reflectCatalog.ts` (cache under `<appData>/xaml-catalog`, keyed by host exe mtime/size and by the project's DLL set; project assemblies only in trusted workspaces, never in Power Save Mode; deferred 2.5 s after startup; wired in `xaml/host.ts`). Host: `tools/XamlPreviewHost/Host/CatalogDump.cs` + `--dump-catalog <out.json> [--assembly <dll>]…` in `Program.cs`. ⏭ **the C# was written without a compiler and has never run: rebuild the host (`build-windows-portable.yml`) and follow checklist 10J-3.** Until then behaviour is unchanged (built-in catalog).
- 🟡 **XAML preview: one bad property no longer kills the page** — `tools/XamlPreviewHost/Rendering/XamlLoader.cs`: when WPF rejects a property (bad value, unknown member, converter exception, attached property of an unresolved owner), the attribute is blanked in the ORIGINAL text (same length, position maps intact), a warning “Property 'X' was ignored …” is returned, and the load is retried (max 8 per document; malformed XML and non-attribute failures are still errors). Host also marks unobserved task exceptions observed. ⏭ not compiled/run; the crash `exit code -532462766` (0xE0434352, unhandled .NET exception on a non-dispatcher thread) from the log is not diagnosable without the host's log — the client already restarts it automatically.
- 🟡 **Multi-project XAML indexing** — (a) project references are now followed transitively (A → B → C, ≤ 24, cycle-safe) so types of C are known to A's XAML; (b) projects of the previous workspace are dropped on workspace switch (the log showed `indexed MrWhiteBoard: {"types":0…}` inside another workspace). xaml-project-checks 85/85 unaffected; not exercised on a real multi-project solution.
- ✅ **Build health**: stale template file `src/utils/cn.ts` (imports `clsx`/`tailwind-merge`, not in package.json, imported by nothing) broke `tsc` after the project was unpacked; deleted. verified: `npx tsc --noEmit` clean, `npm run build` ok.
- Explained, not a bug: `[initialized] RazorDynamicFileInfoProvider not initialized` (Roslyn without the Razor extension), `Project X.xaml.csproj has unresolved dependencies` (virtual single-file project while the solution loads), `Failed to get language … .editorconfig` (fixed above), `Repository … has no remote` (SourceLink warning), `mscorlib` warnings (follow-up of a failed load). None need user action once the failed-load cause is fixed.
- ❌ Not done (needs real data): the 60 s `documentSymbol`/`foldingRange`/`diagnostic` timeouts in MrTerrain (solution load finished at 15:38:44 but requests starting 15:40 still timed out) — needs the server's trace; see docs/REMAINING.md ▸ After Agent 10J.

## Agent 30 — Workspace Trust, self-update, optional spell checker (improvement series 14/14)

* ✅ **Trust core + prompt + banner + settings page** — `features/trust/*`; pure parts verified by `node scripts/run-vite-check.mjs scripts/agent30-checks.ts` (ALL PASS: longest-prefix, case-insensitivity, sibling prefix, allow-list). tsc + build green.
* ✅ **Service-layer enforcement** — platform process/pty/lsp wrapper, LSP launch, debug start, preview host, external tools, terminals, action gate. 🟡 not clicked through in a browser/WebView2 in this run (no browser available).
* 🟡 **Git while restricted** — hardened with `-c core.hooksPath/core.fsmonitor`; repository-config vectors (`core.sshCommand`, filters, `diff.external`) are not neutralised (documented).
* ⏭ **Trust on Windows** — checklist items 1–10.
* ✅ **Update manifest / semver / download client / dialog / settings / About + channel** — pure parts verified (semver, manifest validation incl. HTTPS-only, certutil parsing).
* ⏭ **Rust `update_download` / `update_apply` + PowerShell helper + job breakaway** — written conservatively, **not compiled** (no cargo here); see RUST_NOTES ▸ Agent 30; checklist items 11–17.
* ✅ **Release workflow** `.github/workflows/release-windows-portable.yml` added (existing workflow untouched). ⏭ never run.
* ✅ **Spell checker engine** — nspell + bundled English verified in Node; tokenizer verified (comments/strings/XAML attrs/markdown/Persian/ignore rules). 🟡 editor integration (markers via pipeline, quick fixes) type-checks and builds, not exercised in a browser. ⏭ Persian dictionary (nspell `FLAG long`/compound support unverified), memory numbers are estimates.
* ❌ Not done: spell-specific underline style option; persisted “ignore in file”; per-commit Git hook prompt (replaced by D30-3); trust enforcement inside Rust.

## Agent 10I — Completion pass (reusable Agent 10 prompt, 2026-12-22)

Legend unchanged. Marker counts (`grep -o`, whole file, historical lines included): before ✅ 300 · 🟡 203 · ❌ 71 · ⏭ 111 · ⛔ 11 → after the line edits below ✅ 302 · 🟡 204 · ❌ 71 · ⏭ 111 · ⛔ 11 (this section's own explanatory markers not counted; counts are dominated by historical lines). Build and `tsc` were green on arrival. Plan: `docs/COMPLETION_PLAN.md` ▸ “Agent 10I”.

**Browser harness (new in this run, works):** Playwright-core + `chromium-headless-shell` in `/tmp/pw`, Debian bookworm `.deb` libs extracted with `dpkg-deb -x` (resolved from the `Packages.xz` index, no root). The harness serves `dist/index.html` from a Node `http` server started *inside* the script (a detached `python -m http.server` is killed by the tool sandbox).

- ✅ **Startup console clean:** `dist/index.html` → Welcome → “Open demo workspace”: 0 console errors/warnings, 0 page errors. verified: harness, 2026-12-22.
- ✅ **Multi-line Find / Replace in Files** (REMAINING §2, open since Agent 7): the Find and Replace fields are auto-growing text areas (`FindField.tsx`; **Shift+Enter** inserts a line break; plain Enter keeps its meaning) in the Find popup and the Find tool window. A pattern is multi-line when it contains a line break or (regex mode) an `\n`/`\r` escape. `SearchQuery.multiline?` is an additive optional member (PLATFORM_CONTRACT); the demo `MemorySearch` and the open-editors scope match against the whole file text (CRLF folded to LF, `^`/`$` anchor per line, `length` counts a break as 1); `planReplace` re-verifies each hit on the whole text and `PlannedEdit` carries `endLine/endCol`, so replacements spanning lines apply through the shared WorkspaceEdit applier. verified: `node scripts/run-vite-check.mjs scripts/multiline-checks.ts` 15/15 PASS (LF + CRLF files, regex `\n`, `\r\n` folding, anchors, caps, single-line mode unchanged) **and** in Chromium: Ctrl+Shift+R → `(string appName)` Shift+Enter `{` → 1 match in `GreetingService.cs` (popup grows to two lines; dark + light) → replace with `(string appName) {` → Replace All… preview → Replace 1 → the file has the brace on the same line. ⏭ the native (Rust) search is line-based and ignores `multiline` — see TAURI_HANDOFF ▸ 10I.
- ✅ **Structure “Inherited”** — see the edited line in the Agent 1/2 sections above (verified in Chromium).
- ✅ **Contrast audit** (Accessibility 🟡, 10A): new `scripts/contrast-audit.mjs` checks text/accent/status tokens against all six surfaces in both themes. It found 7 real failures: dark `--text-2` on tool/menu surfaces 3.98:1, light `--text-2` on canvas/toolbar 4.18:1, light `--warn` 2.6–2.9:1. Fixed (D10I-3): dark `--text-2` `#868a91→#9a9ea5`, light `--text-2` `#6c707e→#5f6371`, light `--warn` `#c98512→#a96a00`. verified: script “ALL PASS”, rebuild, light-theme screenshot of the Find popup.
- ✅ **Spot-audit of risky ✅ claims — all confirmed in Chromium:** Go to File (Ctrl+Shift+N, `Program.cs`) opens the Persian-containing file; **F2 rename across files** (`GreetAsync`→`SayHello`: toast “Renamed in 2 files”) and **Ctrl+Z restores both files** (was “not exercised in a browser”); Search Everywhere via **Double Shift** + `Prg` → `Program.cs` first; Settings (Ctrl+Alt+S) shows OK/Cancel/Apply; `node scripts/audit.mjs` (jsdom added with `npm i --no-save`, package.json untouched) 65 PASS / 0 FAIL.
- 🟡 **Analyzer-by-analyzer toggles** — see the edited line in the 10A-2 section above (reachable via Diagnostics ▸ Codes/Groups, not clicked).
- Newly found, not fixed (cosmetic/a11y): after a rename Monaco's screen-reader alert says “Made 0 edits in 0 files” because our rename adapter applies the WorkspaceEdit itself (`lsp/adapters/rename.ts`); the visible toast is correct.
- Demo fixture added: `src/App/Models/Shapes.cs` (abstract `Shape` + `Circle : Shape`), needed to exercise Inherited.
- Not done (unchanged, needs Windows / real servers / larger scope): see docs/REMAINING.md ▸ “After Agent 10I”.

## Agent 10H — Completion pass + user requests (reusable Agent 10 prompt, 2026-12-21)

Legend unchanged. Marker counts (`grep -c` = lines containing the marker, whole file, historical lines included): before ✅ 266 · 🟡 183 · ❌ 58 · ⏭ 103 · ⛔ 6 → after (lines, incl. this section's own explanatory markers): ✅ 272 · 🟡 186 · ❌ 59 · ⏭ 105 · ⛔ 7. Real change: +6 ✅ (icon, resx, resx set, file…, shortcut-hint bug, vite-check tool), +1 🟡 (browser click-through of New ▸ entries, audit not re-run); no ❌ items were closed — everything still ❌/🟡 elsewhere needs Windows, real Roslyn/netcoredbg or is larger stretch scope (REMAINING.md).

- ✅ **App icon replaced everywhere** with the supplied artwork (1254² transparent PNG → Lanczos downscale, never up-scaled): `packaging/icon-source.png` (1024²), `src-tauri/icons/` `32x32`, `64x64`, `128x128`, `128x128@2x` (256), `icon.png` (512), multi-size `icon.ico` (16·24·32·48·64·128·256), `icon.icns` (ic07–ic14, 32…1024 incl. @2x), all Windows Store logos (`Square30…310x*Logo.png`, `StoreLogo.png`); `tauri.conf.json` lists `icon.png` first (Linux/macOS default window icon) + ico/icns; title-bar `AppMark` now shows `src/assets/brand/app-icon-64.png` (was a hand-drawn SVG K); browser tab favicon = inlined 32² PNG in `index.html`. Verified: `identify` on every file (sizes/alpha), ICO directory lists 7 entries, `npm run build` inlines the PNG. ⏭ Windows: the exe/taskbar/installer icon is only visible after the next Tauri build (cargo `tauri build` embeds `icon.ico`).
- ✅ **New ▸ Resource File (.resx)** (`config.resx`) — neutral `.resx` (standard header, CRLF/EOL of the project), icon `resx` (new sprite glyph + `.resx` mapping in FileIcon). Name `Strings.fa` creates `Strings.fa.resx` directly.
- ✅ **New ▸ Localized Resource Set (.resx)** (`config.resxSet`) — `Name.resx` + one `Name.<culture>.resx` per checked language (fa default on; ar, en, de, fr, tr, ru optional). Legacy (non-SDK) csproj gets `EmbeddedResource` entries via the existing `updateLegacyProject` (+ Undo). Collision check now ignores files of unchecked options (fixed in `nameCollisions`). Both entries sit at the top level of New ▸ (not buried in “Config”).
- ✅ **New ▸ File…** (`general.file`, “extension-less” type) — dialog has an empty name field; the user types the *complete* name (`notes.md`, `data.csv`, `.env`, `Makefile`); no extension is appended; hint text explains it; a name without extension shows a warning (not an error); empty name keeps Create disabled; sub-folders (`a/b/x.json`) work; created file is empty and opens with the highlighter chosen by its extension.
- Verification of the three items above: `node scripts/run-vite-check.mjs scripts/newitem-checks.ts` → 13/13 PASS (template texts present, resx single + set with default/extra cultures, name parsing, warning vs error, empty file). 🟡 not clicked in a real browser/desktop (no Chromium libs in this run): the menu wiring is covered by `tsc` + build only.
- ✅ **Bug (from 10G notes): XAML shortcut hints were static** — Tab ▸ Preview XAML and the editor context-menu entry printed `Ctrl+Alt+P` even in the VS scheme (where it is `Ctrl+Alt+Shift+V`); both now use `shortcutOf('xaml.preview.open')`. The preview toolbar's Refresh button wrongly advertised `Ctrl+Alt+P`; it now shows the real (currently none) shortcut of `xaml.preview.refresh`.
- 🟡 `node scripts/audit.mjs` could not be run in this sandbox (`jsdom` is not a dependency and package.json must not be edited); not re-verified this run. Last known result (10G): 0 FAIL.
- New tooling: `scripts/run-vite-check.mjs` runs any TS self-check through Vite's SSR loader (supports `import.meta.glob`, `@/` alias, CSS imports) — use it for checks that `run-ts-check.mjs` (esbuild) cannot bundle.
- Not done (unchanged, all need Windows / real servers / larger scope): see docs/REMAINING.md ▸ “After Agent 10H”.

## Agent 10G — Completion pass (reusable Agent 10 prompt, 2026-12-20)

Legend unchanged. Marker counts (`grep -o`, whole file, historical lines included): before ✅ 275 · 🟡 194 · ❌ 66 · ⏭ 105 · ⛔ 7 → after the line edits below ✅ 281 · 🟡 195 · ❌ 64 · ⏭ 106 · ⛔ 7 (this section's own markers not counted). Build was green on arrival. Plan: docs/COMPLETION_PLAN.md ▸ “Agent 10G”.

- ✅ **Spot-audit found a false ✅ (keymap):** “keymap conflicts == 0” was untrue for the **VS** scheme — `Ctrl+Alt+P` was bound to both `debug.attach` and `xaml.preview.open` (`node scripts/audit.mjs` FAIL). XAML Preview in VS is now `Ctrl+Alt+Shift+V` (Rider / VS Code keep `Ctrl+Alt+P`). verified: audit 65 PASS / 0 FAIL.
- ✅ **Audit harness repaired:** it imported a file that no longer exists (`features/tests/testsService.ts`) and aborted, so its later assertions never ran; now uses `listTests.ts` / `filter.ts` / the Test Explorer store. The jsdom-only crash in `installDropHandler` (`dataTransfer.types` undefined) is guarded.
- ✅ Problems window lists `.csproj` analyser findings; ✅ Alt+Enter precedence; ✅ Tab ▸ Go to Related; ✅ GPU toggle (stale ❌); ✅ external diff from the Git window; ✅ Unstage Hunks (logic) — see the edited lines in the Agent 27, 22, 10A-2, X2/X3 and Agent 6 sections above for the evidence.
- Browser harness used: Playwright-core + Chromium headless shell in `/tmp/pw`, libs from Debian bookworm `.deb`s via `dpkg-deb -x`, `LD_LIBRARY_PATH` including **both** `usr/lib/x86_64-linux-gnu` and `lib/x86_64-linux-gnu`. Console errors on startup and during all flows above: none.
- Other regression harnesses run again: xaml-checks 198/198, xaml-project-checks 85/85, sim-mc3024 4/4, rpc-null-params OK, agent27 29/29, hunk-git-check 32/0.
- Not done (needs Windows / real servers, unchanged): see docs/REMAINING.md. Newly found, not fixed: the XAML tab-menu item still prints the static shortcut hint `Ctrl+Alt+P` even in the VS scheme (cosmetic).

## Agent 27 — Decompile with ILSpy, External Tools & Runnable Scratch Files (series part 11/14)

Verification: `npx tsc --noEmit` clean, `npm run build` OK, `node scripts/run-agent27-checks.mjs` **29/29** (pure logic: argument splitting / quoting, `#:` directive parsing, generated csproj incl. injection safety, MSBuild/NuGet diagnostics parsing, member-line search, type-name candidates, ilspycmd list parsing, assembly ranking). **Not run:** anything on Windows, ilspycmd, Roslyn, csharp-ls, Monaco UI, `dotnet run file.cs`. The project has no `CLEANUP_REPORT.md` (demo backends exist) but no demo ilspycmd / external-tool backend was added; in the web preview these features report “not found / dotnet unavailable” instead of simulating.

**Decompiler**
- ✅ `ilspycmd` wrapper (locate, one-process queue, timeout, cancel, output cap), install/update through `dotnet tool … --tool-path <data>/tools/ilspycmd` with a log dialog and classified errors. ⏭ real install not run.
- ✅ Read-only virtual documents (`kk-metadata://` URI ↔ cache file, `documents.ts` read-only hook, banner with Copy / Save as… / Open in ILSpy), bounded LRU cache, cache skipped by `DocumentSync`.
- 🟡 Server metadata: csharp-ls `csharp:/` + `csharp/metadata` / `workspace/textDocumentContent` (capability `experimental.csharp.metadataUris` advertised) and Roslyn `MetadataAsSource` files (setting `navigate_to_decompiled_sources` now follows `decompile.serverFirst`). Request names come from public docs of csharp-ls; Roslyn behaviour is assumed. ⏭ verify on device.
- 🟡 ILSpy fallback: hover-based type resolution, `dotnet msbuild -getItem:ReferencePath` / `project.assets.json`, implementation-assembly mapping (NETCore / WindowsDesktop / NuGet `lib`), ranked candidates. Heuristic: extension-method receivers and members whose hover text lacks the declaring type are guessed.
- 🟡 Decompile Type… / Assembly… dialogs (list, filter, export project `-p -o`, large-assembly confirmation), Explorer `.dll/.exe` and NuGet package nodes → Decompile…. `ilspycmd -l` output format parsed tolerantly (unverified). “Open in ILSpy” passes only the assembly path.
- ❌ `CsIndex` outline for decompiled text (P2), member-level `-m`.

**External tools**
- ✅ Model + settings storage (app / workspace), macros (all requested), argv-first expansion, PowerShell-literal “through shell”, four output modes, save-all / reload, workspace trust prompt, actions `externalTool.<id>` (keymap, Find Action), Tools / Explorer / editor menus.
- 🟡 Settings page (table, editor dialog, import/export, detected suggestions) type-checks, not clicked. Third-party CLI arguments of suggested tools are assumptions (⏭).
- ✅ Diff/merge tool wiring (10G): `externalTools.compare` now accepts `{ path }`, and the Git Commit window context menu has “Compare with External Diff Tool…” (verified: menu item present for a changed file in the demo repo). ⏭ launching a real WinMerge/Beyond Compare needs Windows (`NativeProcess`).

**Scratch files**
- ✅ Kinds/templates, store, Explorer “Scratches” view, doc bar (Run / Stop / Insert header / Promote), Scratch Console tool window, Search Everywhere provider, actions + keys (`Ctrl+Alt+Shift+Insert`, `Ctrl+Shift+F10`).
- 🟡 Strategy A (generated project + UTF-8 init), strategy B with runtime probe, cancel, LRU cleanup — logic verified only by pure checks; ⏭ run on Windows.
- 🟡 `#:` directive completion (no syntax colouring). 🟡 Scratch build diagnostics are now also pushed to the Problems window (10G, `problems/extra.ts`, source label “scratch”); type-checked only — needs a real `dotnet run` (⏭ Windows) to exercise.

Files touched outside the new folders: `lsp/adapters/navigation.ts`, `lsp/service.ts` (`rawRequest`), `lsp/clientCapabilities.ts`, `lsp/profiles/roslynConfig.ts`, `lsp/DocumentSync.ts`, `editor/service/documents.ts`, `editor/ui/GroupView.tsx` + new `docBars.tsx`, `explorer/menus.ts` (contributors), `explorer/ExplorerPanel.tsx`, `explorer/register.ts`, `project/session.ts`, `run/runService.ts` (`startCustomRun`), `app/bootstrap.ts`. No `src-tauri` change.

## Agent 22 — Project Properties editor, .csproj IntelliSense, launchSettings.json editor

Verification: `npx tsc --noEmit` clean, `npm run build` OK, `node scripts/run-ts-check.mjs scripts/msbuild-xml-checks.ts` 47/47 (scanner, minimal-diff editor, JSON editor, diagnostics, cursor contexts). **Not run:** anything inside Monaco/React (no browser, no Windows) — those lines are ⏭/🟡. `scripts/audit.mjs` could not run: it fails to load `/src/features/tests/testsService.ts`, a file the zip does not contain (pre-existing, from the Test Explorer agent) — so the keymap-conflict audit was NOT re-run.

- ✅ MsbuildXmlEditor (`project/msbuildxml/`): format-preserving set/remove property, add/remove/update items, conditional groups never merged silently, empty-group cleanup, CRLF/LF/tabs/BOM/Persian/comments/self-closing/multi-line verified by 47 Node checks.
- ✅ Write path with Local History snapshot, open-model patching (dirty-aware) or disk write with BOM kept. 🟡 exercised only through types + reading (model path not clicked).
- 🟡 Project Properties tool window (Application, Build, WPF/Windows, Package, Dependencies, Items & Resources, Launch Profiles, Advanced, Solution): generated from `fields.ts`, search, Modified markers, Apply/Revert, View XML at the element, provenance badges + “Override here”, validation hints, CPM-aware package add/update/remove via NuGetService. Type-checks and builds; ⏭ UI not clicked. Shown as a bottom tool window (not an editor tab — editor tabs are path-based, see DECISIONS).
- 🟡 Explorer: double-click/Enter on a project opens the editor (setting), Properties… (Alt+Enter), Edit Launch Settings…, “Edit X.csproj” still opens text, old dialog kept as “Project Info…”.
- 🟡 .csproj IntelliSense (language `msbuild`): completion, hover, diagnostics, quick fixes, NuGet ids/versions (cached, debounced, offline hint). Pure parts verified in Node; Monaco providers and the Monarch grammar ⏭ (registration is wrapped in try/catch so a grammar error cannot break the editor).
- ✅ launchSettings.json editing (pure JSON edits verified: comments, replace, add, remove, nested create, add object) / 🟡 form UI ⏭. 🟡 schema completion/hover for launchSettings.json and global.json (Monaco part ⏭).
- ✅ .csproj diagnostics in the Problems window (10G): published through a new `problems/extra.ts` source (deliberately not `DiagnosticsStore`, whose entries are re-projected to Monaco markers and would be drawn twice). verified: demo `Shop.Core.csproj` edited with invalid `<Nullable>` and a duplicate `<TargetFramework>` → Problems ▸ Project Errors lists both (“project · Shop.Core.csproj:4:25”), status bar shows 2 warnings. ❌ Legacy (non-SDK) specific pages; ❌ solution configurations editing (read-only by design).
- ✅ Alt+Enter: `hotkeys.ts › live()` sorts matching bindings by `when` length, so `project.openProperties` (`explorerFocus`) beats `code.contextActions`. verified (10G): demo → click Shop.Core in Explorer → Alt+Enter → Project Properties tool window opened (Application / Target framework(s) visible).

## Agent 10F — Completion pass: strike-through on diagnostics + vanishing debug data tip (2026-12-19)

Counts of ✅/🟡/❌/⏭/⛔ markers in this file before this pass: 212 / 143 / 50 / 51 / 6 (counted with `grep -o`, includes historical lines). Build was green on arrival (`npx tsc --noEmit`, `npm run build`); audit harness 68 PASS / 0 FAIL, xaml-checks 198/198, xaml-project-checks 85/85, sim-mc3024 4/4, rpc-null-params OK (all re-run now). The two user bug reports were treated as priority-1 “known bugs on core flows”.

- ✅ **Bug: error / warning / suggestion text is struck through (and cannot be switched off).** Root cause: `lsp/adapters/markers.ts › toMarker` mapped *every* LSP diagnostic tag that is not `1` to `MarkerTag.Deprecated`. Roslyn sends Visual Studio extension tags (out-of-range numbers such as HiddenInEditor / PotentialDuplicate) on ordinary diagnostics, so Monaco put `squiggly-inline-deprecated` (`text-decoration: line-through`) on the text of plain errors, warnings and suggestions. The per-category Strike toggles of Error/Warning/Info could not help (the strike came from the *Deprecated* class). Fix in two layers: `sanitizeTags()` (`diagnostics/types.ts`) keeps only tag 1 (Unnecessary) and 2 (Deprecated); used by the LSP adapter and again by `markerPipeline.apply` for every producer. Real `[Obsolete]` diagnostics still carry tag 2 and stay controllable: Settings ▸ Editor ▸ Inspections & Diagnostics ▸ Display ▸ Deprecated (Show / Strikethrough) and the master “Show deprecated” switch. Verified: `scripts/diag-tags-check.ts` 12/12 (foreign tags dropped; error with tag 3 → no tags; Deprecated hidden → tag stripped, warning kept; generated CSS for customised Error has no `line-through`; Deprecated strike off → `text-decoration:none` rule). ⏭ Retest on Windows with real Roslyn (see checklist “10F”).
- ✅ **Bug: debug data tip (hover over a variable while paused) disappears before the pointer reaches it.** Causes found in `debug/dataTip.ts`: (1) the tip opened 16 px *below the pointer*, i.e. usually over the next source line, so the pointer had to cross other expressions; each of them cancelled the evaluation, replaced the tip (new position, “loading” state) or — when that expression could not be evaluated — closed it; (2) the hide delay was only 350 ms; (3) any `onDidScrollChange` (also width/height changes) closed it. Fixes: the tip is anchored directly under the *line* of the expression (no gap; opens above the line when there is no room below; left edge follows the expression and is moved under the pointer for long chains); hide grace 800 ms; while a tip is visible a different expression is only taken after a 450 ms dwell and is evaluated in the background — the visible tip is replaced only when the new value arrived, an un-evaluable expression leaves it alone; the hide timer is cancelled whenever a tip is shown/entered; scroll closes only on real scroll (top/left). 🟡 Logic reviewed and type-checked; **not exercised in a browser** (no browser in this sandbox, the web demo debugger needs a click-through: set breakpoint → Run ▸ Debug → hover `numbers` → move down into the tip → expand the tree). Listed in docs/WINDOWS_TEST_CHECKLIST.md “10F”.
- ✅ Spot-audit (no false ✅ found this time): `node scripts/audit.mjs` 68/0 (keymap conflicts, registry), `xaml-checks` 198/198, `xaml-project-checks` 85/85, `sim-mc3024-check` 4/4, `rpc-null-params-check` OK, `debug-check` (DAP demo) OK.
- Counts after this pass: the two new bug lines above are ✅ (code + self-check) with the data tip behaviour 🟡 (not clicked). All other ❌/🟡/⏭ lines are unchanged: they need Windows/Roslyn/real adapters (⏭ in TAURI_HANDOFF.md / WINDOWS_TEST_CHECKLIST.md) or are explicit non-goals (Razor/XML servers D35, interactive rebase, P3 XAML stretch items) — see docs/REMAINING.md. No item was newly marked ✅ on faith.

## Agent 10E — Completion pass driven by the Project Load report of a real WPF project (2026-12-18)

Input: a Windows “Project Load report” + application log + language-server log of `PaintApp.Wpf` (zip `fix-xaml-name-visibility`). Findings and fixes (all verified here by Node harnesses; **nothing could be run against real MSBuild/Roslyn** — no Windows/.NET in this sandbox):

- ✅ **Root cause of “x:Name not visible in C#” in that project:** `MainWindow.xaml(9,26)` sets both `Name` and `x:Name` on a `<Grid>` → MSBuild `MC3024 'Grid.Name' property has already been set and can be set only once`. The markup compiler therefore writes **no** `MainWindow.g.cs/g.i.cs`, so every field and `InitializeComponent` is unknown (CS0103). It was invisible to the IDE: the report only said “did not produce files with all names”, and the old duplicate-name check skipped same-element pairs. Fixed in three places (below). Verified: `node scripts/xaml-project-checks.mjs` 85/85 (was 79: +6 `codebehind` rows incl. the exact Windows log line with a path containing a space), `node scripts/xaml-checks.mjs` 198/198 (+2 diagnostics rows for Name/x:Name), `node scripts/sim-mc3024-check.mjs` 4/4 (simulated `dotnet msbuild` → MC3024 → parser → blocker → no `.g.i.cs`; fixed XAML → file written).
  - ✅ New XAML error `xaml.nameAndXName` (“'Name' and 'x:Name' are both set on <Grid> … MC3024”) on the redundant `Name` attribute + Monaco quick fix “Remove the redundant 'Name' attribute (keep x:Name)” (`project/runtime/bridge.ts`). Diagnostic verified by the self-check; 🟡 quick-fix edit not clicked in a browser.
  - ✅ `generated/msbuildDiag.ts`: parses `file(line,col): error|warning CODE: text [proj]` (spaces in paths OK). `generated/service.ts` collects issues from every strategy; an `MC####` problem in a `.xaml` **stops the escalation** (strategy b would fail identically, costs 10+ s), the failure message names the file/line/code, the toast gets a “Go to MC3024” button, and **Project Load** prints a “Markup compiler / MSBuild problems (root cause)” section. Command lines in the report are now quoted when they contain spaces.
  - ✅ **Retry storm fixed:** the log showed 5 generation runs × 3 strategies in 12 minutes for one unchanged XAML. A run that failed because of the XAML is remembered per project with a signature of the XAML files (path+mtime); automatic triggers (open/save/diagnostics) are skipped until a XAML changes. Manual “Generate/Restore & Reload” always runs.
- ✅ **Language server crash on shutdown:** the LS log shows `Unhandled exception … Unexpected value kind: Null at StreamJsonRpc…CountArguments` right when the first workspace was closed. Cause: our JSON-RPC peer sent `"params": null` for `shutdown`/`exit`. `JsonRpcConnection` now omits `params` when null/undefined (spec-valid). Verified: `node scripts/rpc-null-params-check.mjs` (no message contains `"params":null`). ⏭ Retest on Windows that closing/switching a workspace no longer logs the stderr stack.
- ✅ `documentSymbol` “Document is null / Failed to get language” (Roslyn, requested while the solution is still loading) is no longer logged as a warning (`guard()` in `lsp/adapters/convert.ts`; debug level, retried on the next change). The request itself is unchanged.
- ✅ **Spot-audit false ✅ found and fixed:** `node scripts/audit.mjs` failed 2 of its own “keymap conflicts == 0” asserts although earlier lines claimed green keymaps: (1) Rider F8/Shift+F8 `build.next/prevError` vs `debug.stepOver/stepOut` — now separated by `when: '!debugPaused'` / `'debugPaused'`; (2) VS Code scheme: `xaml.wrapWith` vs `nav.gotoClass` on Ctrl+Alt+T (wrapWith → Ctrl+Alt+W) and `git.createPatch` vs `search.everywhere` on Ctrl+Alt+Shift+P (createPatch unbound in the VS Code scheme; still in the menu and Search Everywhere). After: audit 68 PASS / 0 FAIL.
- ✅ **Integration gap:** the context key `debuggingActive` was documented but never updated (always `false`). `actions/contextSync.ts` now mirrors `useDebug.status` into `debuggingActive` and the new `debugPaused`.
- ✅ Build hygiene: the leftover template file `src/utils/cn.ts` imported packages that are not installed (`clsx`, `tailwind-merge`) and broke `npx tsc --noEmit`; removed (unused).
- ✅ Browser demo: the simulated `dotnet msbuild` / `dotnet build` emit the same MC3024 line for a XAML with `Name`+`x:Name` on one element and write no generated file, so the flow is reproducible in the preview (`platform/web/simMarkup.ts: findNameClash`).
- 🟡 Not changed / still needs Windows: the Roslyn project-loader warning (“Warning while loading … .csproj: 'Grid.Name' property has already been set”) comes from the real loader and disappears once the XAML is fixed; whether Roslyn then sees the generated files stays the D16-1 caveat.

## Agent 10D — Completion pass after the first Windows portable run (2026-12-17)

**Verification level (honest):** `npx tsc --noEmit` clean, `npm run build` OK, `riderScheme.ts` rule output checked in Node (esbuild bundle: class/method/interface/comment/XAML rules and override sanitising). There is no Windows, no Roslyn and no browser in this sandbox, so the desktop/LSP items are 🟡 until retested on Windows (checklist added to docs/WINDOWS_TEST_CHECKLIST.md).

- 🟡 Welcome ▸ Open (and File ▸ Open…): `workspace.open` without a path now shows the native file picker (.sln/.slnx/.slnf/.csproj/.fsproj/.vbproj); “Open Folder” button added to the Welcome screen. Needs Windows retest.
- 🟡 `dotnet` task start failure (“reading 'out'”): unbound `handle.onStdout/onStderr` in `dotnet/taskRunner.ts` fixed. Fixes New Solution, New Project, Add Project, build, run, restore, NuGet (everything that uses `startTask`). Needs Windows retest.
- 🟡 “Build cancelled” on Run: same root cause; a process that cannot start is now a failure (non-zero) instead of “cancelled” (`build/buildService.ts`).
- 🟡 New Project inside an open solution: Location + “Solution folder” (src / tests / …) in the dialog; `plan()` uses the chosen location; the “last location” store is only updated for new solutions.
- 🟡 C# diagnostics (errors/warnings/suggestions): pull diagnostics are now per registered identifier (Roslyn dynamic registration), merged per document; `LspClient.diagnosticSources()` added; refresh events are fired when the server becomes ready. Needs a real Roslyn run.
- ✅ Terminal font settings (family, size, line height, weight, cursor style, blink); verified: tsc/build, values flow `toolSettings → xtermView.baseOptions/applyOptionsToAll` (+ `fit()`), shown by the generated form on Tools ▸ Terminal. (Not clicked in a browser — web preview has only the simulated terminal.)
- 🟡 Rider semantic colors for C# and XAML: see `monaco/riderScheme.ts` (exact Rider Dark hex values; light/Darcula follow the same hues). Needs a visual check against Rider.
- ✅ Settings ▸ Editor ▸ Color Scheme: Rider-style editor (entries, Bold/Italic/Underline, foreground, Reset, preview). The old JSON overrides remain under “Advanced”.

## Agent 1 — Foundation (this agent)

- ✅ Scaffold (Next.js host + client-only SPA, TypeScript strict, plain CSS, bundled fonts) — see DECISIONS D1–D3
- ✅ Design tokens + dark/light themes (`styles/`), runtime switch via `data-theme`, `reduceMotion` flag + `prefers-reduced-motion`
- ✅ Platform contract (`platform/types.ts`) + `path.ts` + glob/gitignore engine
- ✅ Web platform: MemoryFs (+ coalesced watchers), FakeProcess, FakePty (stub), DemoLspHost (stub), MemorySearch, WebSystem/Dialog/Window/Http, LocalStorageStore
- ⏭ Tauri platform: stub that throws — needs Agent 9 (every `platform/tauri/*` service; see docs/TAURI_HANDOFF.md)
- ✅ core/: disposable, events, log, ids, async (debounce, throttle, CancellationToken, Deferred, idle, visible interval)
- ✅ Stores: layout (persisted), settings (persisted), workspace (stub detection), notifications
- ✅ Actions: types, registry, context keys (expression evaluator), hotkey router with chords
- ✅ Islands shell: main toolbar, stripes, tool window host (lazy, mount-on-visible), editor slot, status bar + widget registry, splitters
- ✅ UI primitives: Button, IconButton, Input, Checkbox, Select, Tooltip, ContextMenu (+submenus, keyboard, type-ahead, clamping), Popup, Dialog, Toast, Splitter, VirtualList, VirtualTree, Tabs
- ✅ Icons: UiIcon (lucide) + FileIcon sprite (files, folders, projects, code symbols)
- ✅ Demo workspace (`C:/Demo/SampleSolution`) with Persian/ZWNJ fixtures; "Open Demo Workspace" in the Project widget and File menu
- ✅ Dev UI route `#/dev/ui` (50 050-row VirtualTree, 10 000-row list, menus, dialog, popup, toasts, tabs, path round-trip)
- 🟡 Visual fidelity to Rider is first-pass (values are starting points; needs tuning against the reference screenshots)
- ❌ Not in scope: Monaco, LSP, Explorer tree logic, terminal (placeholders only)

### Known gaps
- ✅ *(10A)* Stripe drag-reorder: HTML5 drag within a stripe group persists `stripeOrder`; keyboard alternative = context menu “Move Earlier/Later on Stripe”. verified: `scripts/audit.mjs` fires dragstart/dragover/drop on the real stripe → Explorer,Commit → Commit,Explorer and `stripeOrder` stored (jsdom, synthetic events; a real pointer drag was not performed).
- *(10A-2)* Toolbar Back/Forward are wired to `nav.back`/`nav.forward` (disabled only when the history is empty; code-checked in `MainToolbar.tsx`). Debug stays disabled by design (Agent 5). The Run button was not re-checked.
- No automated tests (no test runner is installed in the template).


---

## Agent 2 — Monaco editor core, tabs, themes, Persian/RTL

**Verification level (honest):** `npx tsc --noEmit` clean, `npm run build` OK, all custom Monarch grammars pass Monaco's own `compile()` in Node, and the semantic-token theme recipe was verified against Monaco's real `TokenTheme._match` in Node (D16). The sandbox has **no browser**, so nothing below was clicked through interactively — items marked 🟡 are implemented and compile but need a visual pass.

### Bundle report (multi-chunk build of the same sources; the shipped `dist/index.html` is single-file by template contract, D14)
| chunk | size | gzip |
|---|---|---|
| shell (`index`) | 296 kB | 97 kB |
| Monaco core + contributions (`core`, dynamic) | 896 kB (+75 kB css) | 226 kB |
| `editor.worker` (the only worker) | 315 kB | 91 kB |
| EditorArea (tabs/groups UI) | 20 kB | 8 kB |
| custom languages + snippets (`registerLanguages`) | 17 kB | 5 kB |
| each stock Monarch language (xml, yaml, sql, …) | 2–10 kB | 1–4 kB |
Shipped single file: 5.1 MB (1.49 MB gzip, includes fonts + codicon + inlined worker).

### Acceptance checklist
- ✅ Lazy Monaco via dynamic `import()`; skeleton in the editor island; slim core; **no worker except `editor.worker`** (no TS/JSON/CSS/HTML language features).
- 🟡 Tabs (icon, dirty dot→×, middle-click close, pin (also double-click), drag-reorder + drag between groups + edge-drop to split, overflow list, wheel scroll, dir hints on name clashes), groups (split right/down, max 4, splitters, close-empty collapse), tab context menu, reopen-closed stack (20), MRU API `EditorService.getMruList()`. Temporary demo file list on the empty editor opens files.
- 🟡 Custom C# Monarch grammar (raw/interpolated/verbatim/u8 strings, numerics, preprocessor, `///` doc tags, attributes, generics, contextual keywords, Unicode identifiers), config with onEnter rules + `#region` folding; Razor, sln, editorconfig, gitignore, JSON-with-comments custom; xml/markdown/yaml/ini/powershell/bat/shell/sql/html/css/js/ts stock Monarch. 25 live templates (`snippets.json`).
- ✅/🟡 Themes **Islands Dark / Islands Light / Darcula** (Darcula defined, no UI selector yet). Semantic recipe proven in Node; `#/dev/semantic` page implemented (🟡 not seen in a browser).
- 🟡 Persian: Vazirmatn fallback, PersianAwareness (`disableMonospaceOptimizations` per model, Auto/Always/Never), Unicode highlight off, Persian word separators, ZWNJ/RLM/LRM markers, bidi isolate mode, `docs/fixtures/persian.cs` (+ seeded), Windows-1256/UTF-16/BOM detection + round-trip, encoding/EOL/indent/language status widgets, “Normalize Arabic characters in selection” and “Find with Persian Variants” actions (built-in find widget has no variants toggle, D20).
- ✅ EditorConfig resolver (globs, `root`, per-dir cache, invalidation on FS events), applied per model; `csharp_style_namespace_declarations` exposed on `EditorConfigProps`.
- 🟡 Save pipeline (atomic write, trim/final-newline as undoable edits, format-on-save hook `registerFormatter`, Save/Save All, autosave blur/delay, dirty via `getAlternativeVersionId`), external-change banners (Reload / Compare hook / Keep mine; Deleted → Keep / Close), unsaved-changes dialog.
- 🟡 Large-file mode (>2 MB features off + banner; >20 MB read-only plaintext + “File is too large to edit”). Welcome screen has “Generate 5 MB / 25 MB file” buttons to test it.
- ✅ `docs/` updated; tsc + build pass.

### Known gaps / bugs
- Single-file template build evaluates the Monaco chunk eagerly (no network laziness); the multi-chunk build proves the lazy split.
- `semanticHighlighting.enabled` is a global Monaco option: large-file mode toggles it for all editors while a large file is focused; LSP providers should also skip models where `getDocState(path).large !== 'normal'`.
- C# lexical colors are heuristic (PascalCase = type, `.Pascal` = property); Roslyn semantic tokens refine them. `[`-attributes are only recognised at line start / after `(` or `,`.
- Razor `@code {}` embedded C# ends at a `}` in column 0; `@{ }` blocks end at a line containing only `}`.
- Monaco find widget cannot toggle “Match Persian variants”; use the context-menu action instead.
- Session restore discards layouts where any group lost all its files. Tab drag is HTML5 DnD (no touch).
- `EditorService.renameFile` re-keys tabs but keeps unsaved changes under a notification only.
- Ctrl+Tab switcher UI, global keymap and palette are agent 7 (actions `editor.*` are registered with default keys).

### Notes for next agents
- **Agent 3:** `loadMonaco()` / `EditorService.registerEditorContribution`, `registerSymbolSource` (breadcrumbs), `registerFormatter` (format on save), `SEMANTIC_LEGEND` in `monaco/semanticLegend.ts` (modifier order matters, D16), `getDocState(path)` for large-file flags.
- **Agent 4:** call `EditorService.openFile(path, {line})`; listen to `onNavigateToPath` / `onRevealInExplorer` / `onRenameRequested`; call `renameFile(old,new)` after FS renames; replace the temporary demo list in `ui/Welcome.tsx`.
- **Agent 6:** `EditorService.registerCompareHandler`. **Agent 8:** render from `EDITOR_SETTING_DEFS`, store via `useSettings.setValue('editor.x', v)`; live templates in KeyValueStore key `editor.liveTemplates`.


---

## Agent 3 — Language intelligence (LSP client, Monaco adapters, Demo Server)

**Verification level:** `npx tsc --noEmit` clean, `npm run build` OK. The demo server was smoke-tested in Node (esbuild harness, ~30 requests) and the whole stack end-to-end in headless Chromium (Playwright, not part of the repo): lazy start (“C#: Idle”, no `__kekenik` hook before the first C# file), Ready state, completion list for `Console.`, hover, F12 into another file via the tab system, references/workspace symbols via `LspService`, diagnostics markers incl. `Unnecessary` tag, quick-fix menu + apply, formatting, folding, semantic colours/inlay hints (visible in a screenshot), F2 rename across files with file-rename + toast, Persian identifier rename on a closed file, multi-cursor typing with 0 sync mismatches, crash → backoff restart → Ready, `#/dev/lsp` self-tests 25/25.

- ✅ JSON-RPC core + `LspClient` (initialize/shutdown/exit, cancellation, timeouts, progress, dynamic registration, configuration, workspaceFolders, applyEdit, refresh requests, showMessage(+Request), showDocument, logMessage → Output ring, MethodNotFound for unknown requests)
- ✅ Client capabilities generated from what the adapters implement (utf-16 only, linkSupport, pull diagnostics, semantic tokens full/delta/range, resource operations, …)
- ✅ DocumentSync (open/incremental change/save/close, sorted changes, dev validation), FS watcher → `didChangeWatchedFiles` (batched, ignores bin/obj/.git)
- ✅ Adapters: completion (+resolve, snippets, insert/replace, additionalTextEdits, commit chars, incomplete retrigger), hover, signature help, definition/declaration/type definition/implementation (links), references, highlights, document symbols, folding, selection ranges, rename (+prepare), code actions (+resolve, commands), formatting/range/on-type, semantic tokens (full/delta/range, legend normalisation), inlay hints (+resolve), document links, linked editing, code lens
- ✅ WorkspaceEdit applier (changes/documentChanges/versions, create/rename/delete, open vs closed files, encoding/BOM/EOL preserved, overlap validation, Undo toast)
- ✅ Profiles: Roslyn, csharp-ls, demo (typed, isolated); settings definitions `LSP_SETTING_DEFS`; manager with lazy start, state machine, restart, backoff (3 retries), clean shutdown, status-bar widget, actions (`lsp.restart/stop/start/showLog/organizeImports`)
- ✅ Stores/APIs for other agents (Diagnostics, Status, Log, Symbols, `LspService`), breadcrumb `ISymbolSource`
- ✅ Demo Server (Worker) + `DemoTransport`; ✅ dev route `#/dev/lsp`
- 🟡 Roslyn/csharp-ls profiles are **unverified against real servers** (D35).
- 🟡 Demo server is ~940 lines (D36). Heuristics only.
- ✅ *(session 2)* Code lens is rendered: `codelensController` added to the slim Monaco core (D37 superseded, D39). Still gated by `lsp.codeLens` (default off). The demo server supplies "N references" lenses; reference-lens commands (`editor.action.showReferences`, `roslyn.client.peekReferences`) are executed client-side as Find Usages (`adapters/commands.ts`).
- ✅ *(session 2)* `workspace/diagnostic` streams: `LspClient.requestPartial()` sends a `partialResultToken` and routes `$/progress` chunks into the diagnostics store while the request is still running (D39). Demo server streams 4 files per chunk.
- ✅ *(session 2)* Multi-file undo: every applied WorkspaceEdit is recorded (last 10); action `lsp.undoLastWorkspaceEdit` + the toast share one idempotent undo; steps whose tab was edited afterwards are skipped and reported (D40).
- ✅ *(session 2)* Call hierarchy + type hierarchy: client capabilities, `supports()` for `prepareCallHierarchy`/`prepareTypeHierarchy`, `LspService.prepareCallHierarchy/incomingCalls/outgoingCalls/prepareTypeHierarchy/supertypes/subtypes` (returns `HierarchyItem`s), heuristic demo-server implementation. **No UI** — the Hierarchy tool window belongs to the navigation/tool-window agent.
- 🟡 Code-lens "N references" in the demo server is a plain identifier count (not semantic).
- ❌ Razor/xml language servers are still not implemented (out of reach without real servers, D35).

### Known bugs / caveats
- Peek models opened for references/definitions are also `didOpen`ed to the server until the 10 s grace elapses.
- The file-rename step closes/reopens the tab (position in the tab strip may change); `EditorService.renameFile` could be used instead once agent 4 owns renames.
- `lsp.*` settings are read live, but only server choice/paths/memory/log level require a restart (a toast offers it).

### Notes for next agents
- **Agent 4:** `worstSeverityForPath(path)` / `useDiagnostics(s => s.version)` for Explorer decorations; call `LanguageServerManager.restart()` after project reloads; `roslynEvents.projectNeedsRestore` for restore prompts. `useWorkspace` changes stop the server and restart it when C# files are open.
- **Agent 5:** `useDiagnostics(s => s.files)` → Problems; `lspLogStore.lines()`/`useLspLog(s => s.version)` → Output; the status widget's “Show Log” currently opens `#/dev/lsp`.
- **Agent 7:** use `LspService` (`workspaceSymbols`, `findReferences`, `implementationsAt`, `codeActionsAt`, `documentSymbols`).
- **Agent 8:** render `LSP_SETTING_DEFS` (keys `lsp.*`, `field` = `LspSettings` property).
- **Agent 9:** `buildLaunch()` provides command/args/cwd/env (`DOTNET_GCHeapHardLimit` already hex-encoded); the host must frame `Content-Length` and implement `LspTransport.pid()`.


---

## Session 2 (continuation of Agent 3) — port to the Next.js host + Agent 3 leftovers

**What happened.** The downloaded archive contained only the Vite-template sources (`src/main.tsx`, `vite.config.ts`, no Next host files). The sandbox is the Next.js 16 + Postgres template, so the sources were copied into it and the host from D1 was re-created: `src/app/layout.tsx` (global CSS + theme bootstrap script), `src/app/page.tsx` → `src/app/IdeRoot.tsx` (`dynamic(..., { ssr: false })`), PostCSS without plugins (D2), `target: ES2022`. Vite-only imports were replaced (D38): `?worker&inline` → `new Worker(new URL(...))`, `?raw` → generated `src/demo/persianFixture.ts`. `/api/health` is the template's route. Dependencies installed: `monaco-editor@0.58.0 zustand@5.1.0 lucide-react@1.93.0 clsx tailwind-merge vscode-languageserver-types@3.18.6`.

**Which agent?** The brief's `<N>` was not filled in and the original brief was not available. The most recent unfinished section in this file is **Agent 3**, so the 🟡/❌ items of Agent 3 were completed (see its list above). Nothing from agents 4–9 was started.

**Verification (honest).** `next typegen`, `tsc --noEmit`, `npm run build` pass. The demo server was smoke-tested in Node (esbuild bundle, mocked `self`): call hierarchy (prepare/incoming/outgoing), type hierarchy (prepare/supertypes/subtypes), code lens + resolve, partial `workspace/diagnostic` (1 progress chunk + empty final; non-streaming answer without token). The sandbox has **no browser**, so the Next/Turbopack runtime path (Monaco ESM import, the two `new Worker(new URL())` workers, CSS `@font-face` asset URLs, code-lens rendering) is **not exercised in a browser** — first thing to check next session: open `/`, open a `.cs` file, confirm the editor and "C#: Ready", then `#/dev/lsp`.


---

## Session 3 (continuation of Agent 3) — real-browser verification + fixes

**Which agent?** The brief's `<N>` was again not filled in. Same reading as session 2: the latest agent section with open work is **Agent 3**; nothing from agents 4–9 was started.

### Fixed this session
- ✅ **Build was broken on a fresh unzip**: the archive did not contain `src/assets/fonts/*.woff2` (referenced by `styles/base.css`). Added `inter-latin-wght-normal`, `vazirmatn-arabic-wght-normal`, `jetbrains-mono-latin-{400,500,700}-normal` (from the @fontsource packages) → `npm run build` passes again. **Keep `src/assets/` when zipping.**
- ✅ **Code lens never rendered** (session 2 claimed it did): `editorSettings.ts` hard-coded Monaco `codeLens: false`. It now follows `lsp.codeLens` (and is off in large-file mode). Verified in a browser: with `lsp.codeLens=true`, “1 reference” lenses appear above the class and method (D41).
- ✅ Dependencies re-installed into the Next template: `monaco-editor zustand lucide-react clsx tailwind-merge vscode-languageserver-types`.

### Verification (honest) — this time in a real browser
Headless Chromium (Playwright, outside the repo, libs unpacked into /tmp) against `next start`:
- ✅ `/` renders the shell, **0 console errors / 0 failed requests**; both workers (`editor.worker`, demo LSP worker) load through `new Worker(new URL())`; fonts load.
- ✅ Open `Program.cs` → Monaco shows, Persian text/ZWNJ renders, status bar goes to **“C#: Ready (demo)”**, `Console.` completion list appears (7 items).
- ✅ `#/dev/lsp` self-tests all green (5 groups), `#/dev/ui` and `#/dev/semantic` load without errors.
- ✅ `LspService` in the browser: documentSymbols, findReferences, workspaceSymbols, prepareRename, prepareCallHierarchy/outgoing, prepareTypeHierarchy.
- ✅ `LspService.rename` across files (3 files, Undo toast shown) and `simulateCrash()` → automatic restart → “C#: Ready (demo)”.
- Not re-tested interactively this session: quick-fix menu, formatting, inlay hints visuals, Undo button click, call-hierarchy callers (the demo workspace only calls `GreetAsync` from top-level statements, which have no enclosing callable → 0 incoming is correct).

### Still open (cannot be finished in this sandbox)
- 🟡 Roslyn / csharp-ls profiles unverified against real servers (needs .NET + the servers; D35).
- 🟡 Demo server is heuristic (~940 lines, D36); code-lens counts are identifier counts.
- ❌ Razor / XML language servers (D35).
- UI for call/type hierarchy belongs to the navigation agent (Agent 7).

### Handoff
Next unstarted scope is **Agent 4 (project system + Explorer)**. Start by re-adding the fonts if the archive lacks `src/assets`, run `npm install`, `npm run build`, then `#/` → open `.cs` file to confirm the editor. Browser testing recipe: `npx playwright install chromium` in a temp dir; missing system libs can be unpacked from Debian `.deb`s (`apt-get download` is unavailable, fetch from deb.debian.org) and used through `LD_LIBRARY_PATH`. Never `pkill -f "next start"` inside a command that contains that string (it kills itself); kill by PID.


---

## Agent 4 — Project system, Explorer, templates, namespaces

**Verification (honest):** `tsc --noEmit` clean, `npm run build` OK (Vite single-file). 82/82 self-checks on `#/dev/project` (also 81 run in Node with an xmldom polyfill). A Node harness drove the real services on MemoryFs (open/resolve of all 4 demo kinds, tree loading, nesting, deps, new-item for 10 templates, legacy csproj edit, copy/merge/rename/move, refactor plans, file index, 5 100-entry cap). Headless Chromium: opened the demo .slnx, tree + TFM badges + Dependencies, context menu, New ▸ ASP.NET Core ▸ API Controller with `Ordering/ProductsAdmin` → correct file-scoped namespace, caret/opening, Explorer shows it; 0 console errors. Not clicked through in a browser: inline rename UI, drag & drop, clipboard paste, refactor dialog, packages view, 100 000-file generator (generator/loader exercised only at 5 100 entries in Node).

- ✅ Models/parsers: .sln (BOM, CRLF, Persian, folders, items, nested, configs), .slnx (nested folders, files, configs), .slnf (filter + pruning), SDK/legacy projects, Directory.Build.props chain, CPM, VersionOverride, launchSettings, any `netX.Y`
- ✅ Opening rules, chooser dialog (“Open as Folder”), drop/argv entry points, last-workspace restore, per-workspace session (expansion, selection, view, startup project, unloaded)
- ✅ Explorer: Solution / File System / Packages views, lazy dirs, nesting, compact packages, sort, hidden names, bin/obj toggle, 5 000-row cap + filter, TFM/version badges, error nodes, decoration hook + diagnostics, F2/Shift+F6 rename, Delete confirm, Ctrl+C/X/V (“Copy of”, folder merge), drag & drop move/copy with confirm, type-ahead, Locate/Always select, Expand/Collapse All, header options menu
- ✅ Context menus for solution / solution folder / project / folder / file / package / dependency groups; Set as Startup, Unload/Reload, Remove from Solution (textual preview + Undo), read-only Properties dialog
- ✅ 44 templates (C#, ASP.NET Core, WPF/WinForms, config), name popup (Sub/Folder/Name, validation, identifier warning), automatic namespaces, legacy `<Compile>` updates with Undo
- ✅ FileIndexService, workspace watcher (150 ms batches)
- ✅ Rename/move refactor dialog (type via LSP when ready else text; own namespace; usings) with Undo
- 🟡 Legacy linked files are not listed in the tree; `Existing Project…` / New Solution Folder are dispatched ids only. *(10A)* legacy csproj **is** now updated on rename/move/delete (see `project/legacySync.ts`; pure rewrite verified by 4 audit cases, wiring typechecked, not exercised end-to-end on a legacy demo project)
- 🟡 *(10A)* “Open With ▸” is a real submenu (Text Editor, Windows-1256, UTF-16 LE, Show in OS File Manager). ⏭ “System Default Application” calls `SystemService.openExternal(file:///…)`, which the browser preview cannot honour — needs Agent 9 (`openExternal` for file URLs). Structure window is now the real one (Alt+7, Agent 7); the Explorer placeholder registration was removed. Menu not clicked in a browser.
- 🟡 With Show bin/obj on, those folders do not live-update (watcher ignores them)
- ⏭ No deploy tool in this environment: the artifact is `dist/index.html` from `npm run build` (needs the platform's publish step).

### Known bugs / notes for the next agent
- Agent 5: build/run/nuget/terminal action ids are in docs/PROJECT_SYSTEM.md; `useProjects.getState().startupProject`, `modelFor(path).launchProfiles`.
- Agent 6: `registerDecorationProvider`; menus already contain Git ▸ and Compare with… (ids documented).
- Agent 7: `fileIndex` (relative paths), `search.findInPath` id, Ctrl+Shift+N untouched.
- Agent 8: `project.newProject` id, `workspace.open` action, demo opens `workspace.openDemo.*`.
- Explorer EmptyState is a temporary stand-in for the Welcome screen.
- Playwright recipe: `/tmp/libs` trick from session 3 works (Debian bookworm debs via dpkg-deb -x).


## Agent 5 — Terminal, Run/Build, Problems, dotnet service, NuGet, Services
Verification honesty: this session had **no browser**. Logic is verified by `tsc`, `npm run build`, 73 pure/runtime self-checks (`#/dev/dotnet`; pure ones also run in Node via esbuild) and a Node smoke test of the simulated backend (dotnet build/run/test/new, shell editing/history/Ctrl+C). **React UI (panels, dialog, xterm view) compiles but was not exercised in a real browser** — treat visual details as 🟡 until someone opens the preview.

- ✅ `DotnetService`: SDK/runtime discovery, `supportedTfms()` (derived, `net11.0` with SDK 11), `global.json` roll-forward resolution + warning, command builders (self-checked), low-memory mode, template catalog (+ `dotnet new list` enrichment), `TaskRunner` (ring buffer, decoder fallback, tree kill, registry)
- ✅ MSBuild parser (spaces/Persian paths, bare codes, TFM merge, summary de-dup); Build window (project→diagnostics tree, counts, elapsed, Output tab, filters, stop, re-run, F8/Shift+F8, status bar “Building… N s”); editor markers owner `build`
- ✅ Run: configs (auto from projects + launch profiles, user configs persisted), Edit Configurations dialog (+/−/copy, validation), toolbar widget (Run/Debug disabled/Stop/⋮), Run window (tabs, ANSI, links, URL chip, exit footer, filter, pin, clear, follow, wrap), build-before-run, shortcuts
- ✅ Terminal: xterm lazy chunk, tabs (+, profile ▾, rename, close), simulated shell + profiles, resize, Ctrl+Shift+C/V + Ctrl+C-with-selection, context menu, find, drop paths, file/URL links (Persian paths), theme from tokens, scrollback setting, detached-buffer strategy
- ✅ Problems: merged LSP + build, Current File / Project Errors, severity chips, group + collapse, quick-fix button, status bar counters
- ✅ NuGet: Installed / Browse / Updates, v3 client + cache, nuget.config sources, CPM-aware editing (self-checked), offline demo data, actions
- ✅ Services (processes, LSP state/PID, memory sparklines every 5 s while visible, Stop/Restart/Show Log) + Output (LSP log, application log ring)
- ✅ Settings definitions for terminal/build/run/nuget/dotnet (`ALL_TOOL_SETTING_DEFS`)
- 🟡 Unit Tests window *(10A)*: discovery (`dotnet test --list-tests`), run all, run single test (row button / double-click), Rerun Failed, results merged by name. verified: `scripts/audit.mjs` drove the real `DotnetService` + simulated dotnet in jsdom (discover → 4, run one → 1 Passed, run all → 1 Failed, rerun failed keeps 4); the panel itself was not rendered. Remaining: no tree grouping by class/namespace, no debug-test, no coverage.
- 🟡 Debug button disabled by design (netcoredbg later); compound configs start children concurrently (no ordering)
- ✅ *(10B)* Terminal split: a tab is a group of up to 4 panes shown side by side (toolbar ⫼ button, pane context menu “Split Right / Close Pane”, tab context menu, action `terminal.split`, `Ctrl+Shift+5` in all three schemes). verified 2026-xx in headless Chromium: Alt+F12 → Ctrl+Shift+5 → 2 xterm panes of 675 px each, one strip tab “PowerShell 7 | PowerShell 7 (2)”, typing reaches the focused pane, pane context menu → Close Pane → 1 pane. Desktop: each pane is its own `pty_create` (no new Tauri API).
- 🟡 Terminal: detached tabs lose colours of old output; wrapped lines are not joined for links; Explorer→terminal drag needs Explorer to set `application/x-kekenik-paths` (also accepts text/plain, uri-list, OS files)
- 🟡 NuGet: only http(s) v3 sources (local-folder sources ignored); real nuget.org in the browser depends on CORS (falls back to labelled demo data)
- 🟡 Simulated compiler warning (CS0219) is synthetic and may mark valid code in the browser preview only
- ⏭ Native PTY/Process/Http/memory implementations — needs Agent 9 (`pty_create`, `process_spawn`, `http_request`, `system_memory`); artifact is `dist/index.html` (no deploy tool here)

### Notes for the next agents
- Agent 7: Rider shortcuts are registered as default keys (see docs/RUN_BUILD.md); scheme switching is yours. `run.run` is Shift+F10 (the toolbar tooltip uses the live `shortcutOf`).
- Agent 8: render settings from `ALL_TOOL_SETTING_DEFS` (`features/dotnet/toolSettings.ts`); New Project dialog: `DotnetService.templates()`, `DotnetService.supportedTfms()`, `dotnetCommands.new/slnAdd`.
- Agent 9: implement `PtyService` (set `PtyHandle.pid`), `ProcessService` (`kill(true)` = tree kill, UTF-8 or OEM bytes are fine — the decoder falls back), `HttpService`, `SystemService.memory().childBytes` keyed by **PID string**. Delete nothing in `platform/web/sim*`: it is the preview backend.
- Known bug candidates to check first in a browser: Tabs/`renderTab` pointer handling inside Run/Terminal tab close buttons; xterm fit when the tool window is resized by the splitter; Edit Configurations dialog layout at small widths.


## Agent 6 — Git integration
Verification honesty: this session had **no browser**. Verified by `tsc --noEmit`, `npm run build`, 35 pure self-checks (`#/dev/git`, also run in Node), and a Node harness that drives `CliGitService` against a **real git 2.39** repository (≈ 30 checks: Persian paths/branch names/messages, partial commit, merge, conflict + resolve, stash, annotated tag, `blame --incremental`, `log --follow`, `log -L`) plus the `FakeGitService` (≈ 9 checks). **The React UI (popup, trees, canvas graph, Monaco overlays) has not been exercised in a browser** — expect small visual/interaction bugs. No deploy tool exists here; the artifact is `dist/index.html`.

- ✅ `GitService` interface; `CliGitService` (queue: reads ≤ 3 parallel / writes exclusive, flags + env per D65, kill-tree cancel, timeouts, 500-entry console ring, auth-failure detection); parsers (status v2 -z, log, for-each-ref, stash, remote -v, name-status/numstat -z, blame porcelain + incremental, NUL lists, clone progress) with self-checks
- ✅ Repo discovery (+ submodules via `.gitmodules`), multiple roots (root switcher in Commit window), `Create Git Repository…` (with .gitignore from agent 4's template), `CloneRepositoryDialog` (progress + cancel; exported for agent 8)
- ✅ Refresh policy: focus / visibility / debounced FS events / after own ops; no timers; auto `-uno`; 10 000 cap + banner; optional auto-fetch (visible-interval)
- ✅ VCS toolbar widget + Branches popup (search, Recent/Local/Remote, ↑↓ tracking, per-branch menu: Checkout, New Branch from…, Checkout and Rebase, Compare, Diff with Working Tree, Rebase, Merge, Rename, Delete with unmerged warning, Push, Update; top actions New Branch / Checkout Tag or Revision / Update / Push / Fetch / New Tag), branch-name validation incl. Persian
- ✅ Commit window: Conflicts / Changes / Unversioned groups, group by directory|none, tri-state checkboxes, status colours, double-click diff, context menu (Diff, Jump to Source, Roll Back, Stage/Unstage, Add to .gitignore, Delete, Show History), diff preview toggle, textarea message (guide, counter, history of 20, Persian), Amend / Sign-off / Run hooks, Commit, Commit and Push… (Push dialog: commits, files, remote/branch picker, force-with-lease, tags), identity prompt
- ✅ Git window: Log (refs tree, canvas graph, refs chips, author, relative date + tooltip, filters: branch/user/date/text/path, 500-page paging, context menu: Copy Hash, Checkout, New Branch, New Tag, Cherry-Pick, Revert, Reset soft/mixed/hard with warning, Compare with Local), details pane (message, people, parents, files + embedded diff), Console (timestamps, exit codes, ms), Stash tab (push w/ untracked, show, apply, pop, drop)
- ✅ Diff viewer (`EditorService.openDiff`, side-by-side/inline, next/prev, ignore whitespace, editable working-tree side), Compare with Branch/Revision (file or folder), buffer ↔ disk compare handler
- ✅ Editor: gutter markers (+ click menu: rollback / diff / copy old text), Annotate (age-coloured column, click → Log, hover → full info), inline blame (setting, off), file history, selection history (`-L`), conflict decorations + Accept Current/Incoming/Both/Compare widgets; tab colours; Explorer decorations with folder propagation; status-bar widget (branch, ↑↓, dirty ●, DEMO tag)
- ✅ Merge conflicts: Conflicts group, Resolve dialog (Accept Yours/Theirs, rebase-aware), Abort merge/rebase/cherry-pick, Continue rebase
- ✅ Operations: init, clone, fetch (prune), pull (merge/rebase/ff-only), push (upstream, force-with-lease, tags), checkout/switch, branch create/rename/delete (local+remote), merge/abort, rebase/continue/abort, cherry-pick/abort, revert, reset, discard, stage/unstage, stash, tags, remote add/remove (ops only), identity check, `.gitignore` helper
- ✅ `FakeGitService` with banner/tag “Demo repository (browser preview)”; mutations update state
- ✅ Settings definitions `GIT_SETTING_DEFS` (`git.*`) for agent 8
- 🟡 Partial staging: *(10C)* **hunk-level staging works** (see Agent 10C below); still missing: unstaging a single hunk and line-level selection inside a hunk
- 🟡 Merge tool: three-pane Yours | Result | Theirs with Take Yours/Theirs and marker check; no auto-merge, no per-hunk arrows
- ✅ Remote management *(10A, browser-verified 10B)*: “Manage Remotes…” dialog (Branches popup + action `git.manageRemotes`) lists/adds/removes remotes. verified: add/remove through `runOp` against `FakeGitService` in `scripts/audit.mjs` (found and fixed: the fake’s remoteAdd/remove were no-ops); 10B: in headless Chromium the Branches popup → “Manage Remotes…” opens the dialog (lists `origin`, Add/Remove/Close), the popup closes first, no console errors; real `git remote` path unchanged. “Git Roots” now exists, see the 10A-2 section.
- ✅ *(10A)* `Ctrl+Shift+Backquote` / other key clashes: `findConflicts()` returns 0 for Rider, VS and VS Code (was 4/2/0, see D112); each tool-window Alt+N is unique. verified: `scripts/audit.mjs`.
- 🟡 Commit message column guide is a CSS approximation (font dependent)
- 🟡 Styling (git.css) was written without a browser; the status-bar widget uses the shared `.status-item` class
- ✅ Unstage a single hunk (10G, REMAINING §1 first item): Commit window ▸ context menu ▸ “Unstage Hunks…” (HEAD→index hunks, unselected ones stay staged; `buildUnstagePatch` is a forward patch on the index so `applyPatch` is unchanged). verified: 2 new self-tests + `node scripts/hunk-git-check.mjs` 32/0 against the real `git apply --cached --recount`; FakeGitService now clears the staged flag when the index returns to HEAD. 🟡 the dialog itself not clicked (the demo repo has no staged modified files). ❌ Interactive rebase, submodule UI beyond discovery, LFS/hook UI, GPG signing options, `Update Project` “branch default” behaviour

### Notes for the next agent
- Harness: `docs/fixtures/git-smoke/` — `node build.mjs && node smoke.mjs` (adjust the absolute paths at the top of the files; needs a `git` on PATH). `run.mts` runs the pure self-tests in Node (`npx esbuild … --alias:@=src`).
- To add an operation: extend `GitOp` (types.ts) → `cli/ops.ts` (`planOp`) or a flow in `CliGitService.exec` → `FakeGitService.exec` → call `runOp(op, {label,…})` from UI.
- Agent 8: `CloneRepositoryDialog`, `showInitDialog`, `GIT_SETTING_DEFS`, `getGitSettings()`; the `git.runHooks` toggle lives in the Commit window.
- Agent 9: nothing Git-specific in Rust is needed beyond `spawn` with `killTreeOnExit`, `cwd`, `env`, stdout/stderr chunk events and `kill(true)`; `ProcessHandle` has no stdin close (commit messages use `-F <file>`).
- Known risks: first real-browser pass should check (1) Branches popup positioning/keyboard, (2) canvas graph colours on the light theme, (3) blame overlay alignment with sticky scroll/wrapped lines, (4) diff overlay layout in small windows.


---

## Agent 7 — Search Everywhere, Find in Files, navigation, actions, keymaps & menus

**Verification level (honest):** `npx tsc --noEmit` clean, `npm run build` OK. The sandbox has no usable Chromium (missing system libraries, no root), so **nothing was clicked in a real browser**. What *was* executed: (1) Node/esbuild bundles of `fuzzy.ts` (self-checks + 100 k benchmark), key normalisation, keymap resolution/overrides/conflicts/chords, menu model, pattern builder, local type scanner and `MemorySearch` (Persian text, astral emoji → UTF-16 columns, masks, size cap) — all assertions pass; (2) a jsdom smoke run that mounted `SearchHost` against the demo workspace (opened with a real `keydown`, Persian-layout `code`-only events, typed queries, tabs, Find popup, list popup, Find/TODO/Usages panels) with **no runtime errors**. Visual layout/CSS is unreviewed.

### Measured fuzzy performance (Node 20 on the sandbox CPU, 100 000 synthetic paths, median of 7, top-100, name pass)
| query | ms | | query | ms |
|---|---|---|---|---|
| `Prg` | 10.4 | | `کتاب` | 9.9 |
| `FCS` | 18.1 | | `ctrl` | 11.5 |
| `prog:12` | 7.9 | | `zzzz` | 0.5 |
| `src/App/Prog` (path) | 3.5 | | `u` | 9.2 |
One-time mask build for 100 k paths: 48–82 ms (done in idle-sized chunks in the app). The popup scores in 20 k-candidate chunks and yields between chunks, so the first results appear after the first chunk. Before the bitmask prefilter the same queries took 20–83 ms. The < 40 ms target holds with margin on this CPU; a genuinely weak CPU was not available to measure.

### Acceptance checklist
- 🟡 Double Shift opens Search Everywhere (detector is code-based; jsdom-verified through the action, the Shift detector itself only unit-reasoned); tabs ✅; `Prg`, `PrCs`, `prog:12`, `src/App/Prog`, Persian queries with variant folding return correct ranked results on the demo workspace (jsdom run) and the 100 k synthetic set (benchmark).
- ✅/🟡 Keymap schemes (Rider / VS / VS Code) switch at runtime; `#/dev/keymap` has key tester, simulated Persian layout, chords, conflicts per scheme, overrides, export/import. Chord state machine + conflict detection verified in Node; real chord typing not tried in a browser.
- ✅/🟡 Main hamburger menu is generated from the registry with live shortcut labels (Node + jsdom verified); classic menu bar with Alt mnemonics implemented, not seen.
- ✅/🟡 Find in Files / Replace in Files: streaming, throttled flush, cancel on keystroke, exclusions, preview, dry-run dialog, WorkspaceEdit apply + Undo toast. Apply path not exercised end-to-end (closed-file edit through agent 3's applier).
- 🟡 Find Usages / Structure / TODO tool windows: implemented against `LspService`; TODO + Usages panels render in jsdom, Structure and Usages results were not run against the demo LSP worker.
- 🟡 Refactor This / Generate popups list LSP code actions (+4 built-in templates); Alt+Enter uses Monaco's quick fix. Not run against the demo server.
- 🟡 Recent Files (with edited toggle and tool windows), Switcher (Ctrl+Tab, release Ctrl to open), Recent Locations, Back/Forward/Last Edit Location, File Structure popup implemented; the Switcher's hold-Ctrl behaviour is untested in a browser (browsers reserve Ctrl+Tab; works in Tauri).
- ✅ docs: `docs/SEARCH_AND_KEYMAP.md` (action catalogue, keymap file format, provider API), DECISIONS D81–D95.

### Known gaps / bugs
- ✅ Structure “Inherited” (10I, was disabled): Inherited checkbox walks `typeHierarchy/supertypes` (≤4 levels, ≤12 base types, workspace types only) and lists non-private members of base types, dimmed with “↑ Base”. verified: demo `Shapes.cs` (new fixture) → Alt+7 → Inherited → `Circle` shows `Name`, `Scale`, `Describe` from `Shape`; private `_secret` and overridden `Area` are not repeated; no console errors. Accessibility badges are still heuristic (`detail`/name based).
- Local type index uses regexes (members are coarse); it only supplements `workspace/symbol`.
- Multi-line matches are not supported by Find/Replace; Replace skips stale matches (reported in the toast).
- “Solution” scope searches the workspace root; *(10A-2)* “Project Files” now searches the folder of the project that owns the active file (fixed, see the 10A-2 section); Usages has its own project scope.
- `Include non-project items` only affects symbol providers (symbols outside the workspace root).
- Explorer already owns Alt+7, so Structure is Alt+8 (Rider: Alt+7). Two pre-existing key clashes were removed by scheme tables (terminal.new vs git.branches).
- The preview is a `<pre>` without syntax colouring (D86).
- *(10A-2, fixed)* Switcher missing a Ctrl release before the lazy popup mounted: `armSwitcher()` now remembers an early release.
- `src/app/App.tsx` dev routes `#/dev/search`, `#/dev/keymap` were added; `platform/types.ts` gained the optional `SearchQuery.maxFileSize`.

### Notes for next agents
- **Agent 8:** render keymaps from `useKeymap` / `SCHEME_TABLES` / `bindingsOf` / `findConflicts` (see docs); register `settings.open` (the `app.settings` action delegates to it), call `registerActionSearchSource` for “Settings: …” entries, use `SEARCH_SETTING_DEFS`, and read `useRecentWorkspaces` for the Welcome screen.
- **Agent 9:** implement `SearchQuery.maxFileSize`, UTF-16 columns, `isRegex` patterns that only use character classes (Persian variants), and Unicode-aware `wholeWord`; `findInFiles` must honour `AbortSignal` promptly (cancelled on each keystroke).


---

## Agent 8 — Settings, Welcome, New Solution, resource management & final web polish

**Verification level (honest):** `npx tsc --noEmit` clean, `npm run build` OK (single-file artifact `dist/index.html`; no deploy tool exists in this environment). The sandbox has no browser, so a **jsdom + Vite-SSR smoke test** (`scripts/smoke-ui.mjs`, needs `npm i --no-save jsdom`) loaded the real app and verified: Welcome shown, Settings opens (28 tree nodes, 126 registered definitions, 13 custom pages), search (“minimap”), staged-but-unapplied change then Apply writes the setting, deep links (`keymap`, `editor.font`, `.NET`, `live templates`, `file and code templates`, `c#`, `color scheme`, `terminal`, `language servers`, `git`, `memory & performance`, `advanced`, `file explorer`) all render without hitting an error boundary, Power Save overlay on/off (user values untouched), Free Memory, New Solution → `.slnx` created in MemoryFs and workspace opened, `net11.0` offered first. **Not verified:** layout/painting, focus rings, real pointer/keyboard interaction (key capture, chords), drag-and-drop, timing budgets (no browser).

### Bundle report (`node scripts/check-bundle.mjs`, multi-chunk build of the same sources)
Initial JS **333.8 KB gzip** (budget 350 KB — only 16 KB of headroom; the entry chunk still contains the whole shell, simulated backend and every `register.ts`). Largest chunks (gzip): `editor.api` 725 KB (Monaco API, dynamic), `core` 225 KB (Monaco core, dynamic), `xterm` 81 KB (dynamic); none > 1.5 MB. Settings dialog, Welcome, New Solution, About/Shortcuts/Profiler, every settings page and the resource actions are separate lazy chunks. Shipped single file: 6.29 MB raw / 1.84 MB gzip.

### Checklist
- ✅ Settings registry (`SettingDefinition`), adapters for agents 2/3/5/6/7, own sections (appearance, startup/system, notifications, memory, advanced, experimental)
- ✅ Layered store default < app < workspace (+ Power Save overlay), `getSetting/useSetting/onDidChange`, schemaVersion + migration (v1→v2), debounced 500 ms writes, secret-key refusal
- ✅ Dialog: tree + search (filters tree, highlights matches in keys/titles/descriptions), staged draft, Apply/OK/Cancel, modified dot, per-setting ↺, restart badge, deep links, Ctrl+Alt+S (`settings.open`), “Settings: …” entries in Search Everywhere
- 🟡 Reset page/all, export/import JSON, workspace-override switch: implemented, not exercised in the smoke test
- ✅ Keymap page (scheme, searchable list, add/remove/reset, import/export, conflict warning); 🟡 key capture/chords not tried with a real keyboard (global hotkeys are bypassed for `[data-key-capture]`)
- ✅ Editor pages: Font (+live preview), Live Templates (CRUD, JSON import/export), File and Code Templates (edit + preview + variable help, applied through `templateText`), Code Style ▸ C# (resolved props, open/create/edit `.editorconfig`); ✅/🟡 Color Scheme *(10A)*: Darcula selector (`editor.colorScheme`) and token/color overrides now re-define the Monaco themes live; verified with a Monaco stub (`defineTheme` payload carries the overrides, `themeForApp` switches to darcula), not looked at in a real editor → 🟡
- ✅ Tools: Terminal custom profiles (merged into the terminal profile list), File Explorer options, Git “Test executable”, .NET SDK list + `global.json` resolution + NuGet sources, Language Servers restart/stop
- 🟡 *(10A-2)* Settings that had no consumer now have one (see the 10A-2 section): Persian variants default, explorer hidden names, confirm delete, file reload behaviour. 🟡 analyzer-by-analyzer toggles *(10I, was ❌)*: already reachable through Settings ▸ Editor ▸ Diagnostics ▸ Codes (per-code severity incl. “Hidden”) and ▸ Groups (CA*/IDE* groups show/hide); read in code, not clicked; turning off a Roslyn analyzer **on the server** is only possible through `.editorconfig` (Diagnostics ▸ “Edit .editorconfig”). ✅ terminal GPU-acceleration toggle UI (10G: Settings ▸ Tools ▸ Terminal “GPU acceleration (WebGL renderer)” found by searching “GPU” in headless Chromium).
- ✅ Welcome (Projects/Customize/Learn, virtualized recents with pinned section, search, context menu, keyboard nav, empty state, demo button hidden when `nativeFs`); 🟡 drag-and-drop uses agent 4's global handler (browsers give no path; overlay hint only)
- ✅ New Solution / New Project / Add Existing Project (templates, location picker, .slnx/.sln, TFM list with “SDK X not installed” hints, options mapped to CLI args, live path preview, validation incl. Persian names, progress steps, git init + .gitignore, opens workspace + main file); 🟡 `.sln` format, “add project to existing solution” and F#/VB paths not exercised; Clone button uses agent 6's dialog
- ✅ ResourceMonitor (5 s/30 s/paused-when-hidden, 120 samples), status-bar memory widget + popup (breakdown, sparkline, Free Memory, Restart LS, Close Idle Tabs, Collapse Tool Windows), LS-cap notification
- 🟡 Free Memory *(10A)*: now also runs 5 built-in lazy cache droppers (git blame, git HEAD blobs, search preview, local type index, NuGet) + the terminal dropper (trims hidden scrollback to `memory.hiddenScrollback`, releases WebGL of hidden terminals; also on the idle sweep). verified: `freeMemory()` in jsdom reports “5 caches”; the xterm trimming itself is unexercised (xterm needs a real DOM) → 🟡.
- ✅/🟡 Idle disposal of background models (10 min default); *(10A)* idle sweep also trims hidden terminals and releases their WebGL renderer (unexercised, see above); Git cache TTL untouched.
- ✅ Power Save (overlay: semantic highlighting, inlay hints, code lens, minimap, bracket colorization, sticky scroll, smooth scroll, blink, inline blame, auto-fetch, analysis scope none, reduce motion; occurrences highlight + hover delay via Monaco options), status-bar indicator + toggle, battery suggestion; ❌ FS-watcher breadth (needs native option)
- ✅ Startup marks (`kk:*` + paint entries), Startup Profiler dialog with budgets; 🟡 budgets (300/800/1500 ms) **not measured** in a real browser
- ✅ Bundle script (`scripts/check-bundle.mjs`) — soft warnings only
- 🟡 Render audit: rAF-coalesced ResizeObservers (virtual window, editor area, terminal), no per-keystroke store writes introduced, containment CSS; remaining whole-store hooks (`useEditorSettings`, `useTests`, `useConfigDialog`) not refactored
- ✅ Error boundaries (editor, tool windows, toolbar, welcome, dialogs, settings pages), global error/rejection handlers (rate-limited toast + log ring)
- ✅ Notifications center (grouping, actions, clear, “Don’t show again”, 3 balloons max, per-group toggles); logging = existing `createLogger`/`appLog` + `advanced.logLevel`; Show Log reuses agent 5's Output
- 🟡 Session restore: editor/project sessions (agents 2/4) + new flush-on-hide, 2 MB LRU cap, `window.state` save (`app/windowState.ts`); Reset Layout action. Restore not exercised in a browser
- 🟡 Accessibility: focus-visible rings, reduced-motion (OS + setting + Power Save), `role=tree/treeitem/dialog/listbox`, `aria-label`s; contrast audit of the colour tokens done in 10I (`node scripts/contrast-audit.mjs`, token pairs only, not syntax colours), no screen-reader test
- ✅ About (version from package.json, build date + licenses from `scripts/gen-buildinfo.mjs`), Keyboard Shortcuts cheat sheet (from the registry)
- ✅ `docs/TAURI_HANDOFF.md` (Rust surface, demo swap points, WebView2 caveats, CSP, generated lists of platform usage / DEMO files / context-menu sites / browser dialogs)
- ✅ Cleanup: removed unused `src/utils/cn.ts`, `clsx`, `tailwind-merge`

### Remaining ❌ / 🟡 carried over from agents 1–7 (not in my scope, still open)
- Agent 1: tool-window stripe drag-reorder UI; visual fidelity vs Rider screenshots is first-pass. Agent 2: Darcula theme now has a selector (10A; Settings ▸ Appearance ▸ Editor color scheme); `semanticHighlighting` is global per Monaco instance; Monaco find widget cannot toggle Persian variants. Agent 3: Roslyn/csharp-ls profiles unverified against real servers. Agent 4: Show Members (Open With and legacy csproj sync done in 10A; Structure window is the Agent 7 one). Agent 5: Debug (netcoredbg), terminal split (Unit Tests discovery/per-test run done in 10A), native PTY/Process/Http ⏭. Agent 6: UI never exercised in a browser. Agent 7: Structure “Inherited”, multi-line find, Ctrl+Tab in browsers. All native services: agent 9.

### Known bugs / risks
- Welcome hides the main toolbar and stripes (by design); the only route back to menus from Welcome is the Settings link and Ctrl+Alt+S.
- “— MB” in the memory widget on non-Chromium browsers without child processes (no `performance.memory`).
- `appearance.zoom` uses CSS `zoom` (see D109).
- Initial JS headroom is small (16 KB gzip); adding eager modules to `bootstrap.ts` will trip the budget.
- `scripts/smoke-ui.mjs` shows React `act()` warnings (harmless, test environment).

### Notes for agent 9
Read `docs/TAURI_HANDOFF.md` first. Settings export/import and Keymap/Live-template import/export use Blob + `<input type=file>`; swap for native dialogs. `KEKENIK_LS_MEMORY_CAP_MB` is passed in `LanguageServerLaunch.env`. Window geometry: `loadWindowState()/saveWindowState()` in `src/app/windowState.ts`.


---

## Agent 10A — Completion pass (reusable; run 2026-01-15)

**Marker counts (top-level bullet lines):** before ✅ 85 · 🟡 35 · ❌ 7 · ⏭ 0 · ⛔ 0 → after ✅ 87 · 🟡 33 · ❌ 5 · ⏭ 3 · ⛔ 0 (re-counted by regex over this file; lines that mix markers count once by their first marker).

**Verification level:** no browser exists in this sandbox. Evidence comes from `scripts/audit.mjs` (38 PASS, 0 FAIL: runs the project/git/dotnet self-tests, encoding round-trips, fuzzy ranking, keymap conflicts, tool-window shortcuts, tests e2e on the simulated dotnet, legacy csproj rewrites, theme overrides, stripe drag-reorder with synthetic DnD events, freeMemory, fake-git remotes), `scripts/smoke-ui.mjs` (no FAIL), `npx tsc --noEmit` and `npm run build`.

### Spot-audit of earlier ✅ claims
- ✅ confirmed: namespace calculation (40/40), templates (17/17), git parsers (35/35), dotnet parsers (73/73), UTF-8/16 LE/16 BE Persian round-trip, fuzzy ranking (`Prg`, Persian variant folding, miss), keymap orphans (0), Free Memory.
- ❌→fixed **false ✅ (keymap):** “two key clashes were removed” was untrue — Rider had 4 conflicts (`Ctrl+Alt+S` settings.open/app.settings, `Ctrl+Alt+Shift+T` toggleTheme/refactor.this, `Alt+6` problems/todo, `Alt+8` structure/services) and VS had 2 (`Ctrl+.`, `Ctrl+-`). Fixed (D112).
- ❌→fixed **data loss (encoding):** saving Persian text as Windows-1256 wrote `?` for every ی (the code page has no U+06CC). Now ی→ي is substituted and reported (D113).
- ❌→fixed **demo backend:** `FakeGitService.remoteAdd/remoteRemove` were no-ops and `remotes()` static.
- Not re-verifiable here (still need a real browser): Double-Shift detector, rename-across-files Undo in the UI, Persian caret alignment, terminal links, session restore, settings key-capture.

### Fixed / finished this pass
- ✅ Keymap conflicts + duplicate Alt+N tool-window shortcuts (D112) — `findConflicts()` = 0 in all schemes; Structure is Alt+7 (Rider), TODO has none, Services Alt+8.
- ✅ Windows-1256 / ISO-8859-6 Persian substitution (D113) — round-trip asserted.
- ✅ Stripe drag-reorder (+ context menu Move Earlier/Later).
- 🟡 Darcula selector + live color overrides (D114).
- 🟡 Unit Tests discovery / per-test / rerun failed (D116); simulated dotnet gained `--list-tests` and `--filter`.
- 🟡 Legacy csproj sync on rename/move/delete with Undo toast (D115).
- 🟡 Cache droppers + hidden-terminal trimming (D117).
- 🟡 Open With submenu (D118) · 🟡 Git remotes dialog (D119).

### Known bugs / risks found
- `fuzzy.scoreText` ranks a path whose characters all sit on separators (`p/r/o/g/r/a/m.cs`) above `Program.cs` for query `Program` (fzy-style boundary bonuses). Search Everywhere runs a name pass first, so it does not show in practice; not changed.
- Demo workspace has no repository until “Create Git Repository…” (by design of the fake).

### Notes for the next agent
Read docs/REMAINING.md (ordered) and docs/COMPLETION_PLAN.md. Re-run `node scripts/audit.mjs` after changes; it is the quickest regression net in this sandbox.


---

## Agent 10A — run 2 (2026-01-16) — startup error + completion pass

**Marker counts (top-level bullet lines, first marker wins; regex over this file):** before ✅ 91 · 🟡 38 · ❌ 8 · ⏭ 3 · ⛔ 0 → after ✅ 97 · 🟡 42 · ❌ 7 · ⏭ 3 · ⛔ 0.

**Evidence harness:** `node scripts/audit.mjs` (needs `npm i --no-save jsdom`): 0 FAIL, 68 PASS; `node scripts/smoke-ui.mjs`: no FAIL; `npx tsc --noEmit` and `npm run build` clean. There is still no browser in this sandbox, so everything below is jsdom/Node-level evidence, said explicitly on each line.

### Bug reported by the user (fixed)
- ✅ **`unhandled rejection: Unknown setting memory.hiddenScrollback`** (repeated every ~60 s). Cause: `terminal/xtermView.ts` read `memory.hiddenScrollback` through `dotnet/toolSettings.getSetting`, which only knows the tool-setting lists and **throws** for anything else; the idle sweep (`resources/idle.ts`, every minute, `void runDropper('terminal')`) turned the throw into an unhandled rejection. Fixed three ways: (1) the terminal now reads `memory.*` from the central `settings/api`; (2) `toolSettings.getSetting/useSetting` fall back to the central registry (validated + clamped) and still throw for truly unknown keys; (3) `runDropper` catches/logs dropper failures like `freeMemory` already did. verified: audit — `toolSettings` returns the same value as the central reader for 4 central keys, throws for an unknown key, `trimHiddenTerminals()` and `runDropper('terminal')` resolve. A static scan of every literal `getSetting/useSetting` key found no other module reading a central key through the tool reader.

### Finished this run
- ✅ **Explorer ▸ Show Members** (Agent 4; *10B browser-verified:* options menu “Show Members of C# Files” → expand `GreetingService.cs` → a `GreetingService public sealed class …` row appears). The disabled menu entry is a real toggle (also on Settings ▸ Tools ▸ File Explorer). Plain `.cs` files become expandable; expanding asks `LspService.documentSymbols` and lists classes ▸ members (icon from the symbol sprite, detail as secondary text, click/Enter opens the file at the symbol), re-queried on every expand so it follows edits, capped at 400 nodes/file, off = zero cost. Files that already hold nested files (Foo.razor ▸ Foo.razor.cs) keep their nesting and get no member list. verified: audit drives the real `explorerTree` on the demo workspace with an injected symbol source (expandable file → Program ▸ Main → ids registered → empty result → message node → option off removes the flags); the real LSP source is the same call Structure uses (Agent 3 verified it in a browser); row painting not seen.
- ✅ **Find ▸ “Project Files” scope** (Agent 7 gap): query root = folder of the project owning the active file, else workspace root. verified: audit with a stubbed owner.
- ✅ **Switcher Ctrl-release race** (Agent 7 gap): `armSwitcher()` (called synchronously by `nav.switcher`) records a Ctrl release before the lazy popup mounts; the popup consumes it and opens the selection. verified: audit (arm → keyup → consumed once; no release → false). Real Ctrl+Tab cannot be typed in a browser (reserved by the browser; works in Tauri).
- ✅ **Persian variants default** (Agent 8 ❌): setting `search.persianVariants` (Settings ▸ Tools ▸ Search, default on) is the default of the ی toggle in Find in Files and of the Text tab in Search Everywhere; live updates. verified: audit toggles the setting and reads `useFind` options. (Interpretation recorded in D120.)
- ✅ **Explorer hidden names + confirm delete** (Agent 8 ❌): `explorer.hiddenNames` (one per line; the tree rebuilds when it changes) and `explorer.confirmDelete`. verified: audit — the real `dirChildren` listing hides a directory once it is added; `deleteNodes` removes a file on MemoryFs without a dialog when confirmation is off.
- 🟡 **File reload behaviour** (Agent 8 ❌): `system.fileReload` = reload silently (default, previous behaviour) | always show the banner; consumed in `editor/service/externalChanges.ts`. Missing: not exercised (needs a watcher event on an open, clean document).
- 🟡 **Git Roots** (Agent 6; *10B:* the Settings ▸ Version Control ▸ Git page renders in Chromium without errors; picking a root in a multi-root repo is still unclicked): Settings ▸ Version Control ▸ Git lists the repositories found under the workspace, lets you pick the active one (`selectRoot`) and rescan (`discover`). The page renders in jsdom (smoke deep link `git`, no error boundary); selecting a root and the demo multi-root case were not clicked.
- 🟡 **Create Patch… / Copy Patch to Clipboard / Compare with Clipboard** (Agent 6 ❌): actions `git.createPatch`, `git.copyPatch`, `git.compareClipboard` in the Git menu and Search Everywhere (*10B:* `Ctrl+Alt+Shift+P` Create Patch, `Ctrl+Alt+Shift+C` Compare with Clipboard in all three schemes; Copy Patch has no key). The patch generator (`git/patch.ts`: LCS line diff, hunks with 3 lines of context, new/deleted files, “\ No newline at end of file”, Persian text) is verified — 8 self-tests, and a patch for a modified + a new file was accepted by the real `git apply --check` and reproduced the file byte for byte. *10B browser run:* Copy Patch → clipboard holds a real `diff --git` patch (toast “9 file(s), 113 lines. 1 binary/conflicted file(s) skipped”); Compare with Clipboard opens the diff overlay. Still unexercised: the `saveAs` dialog of Create Patch (headless Chromium has none). Binary files are skipped with a count.

### Corrected stale lines
- Agent 1 “Back/Forward disabled placeholders” was outdated (wired); “Switcher race”, “Project Files scope” and “Git Roots missing” lines above were updated.

### Still not ✅ (details in docs/REMAINING.md)
Hunk-level staging, merge auto-merge/per-hunk arrows, interactive rebase, Debug, multi-line Find/Replace, Razor/XML servers, visual fidelity pass, contrast audit, and everything ⏭ (needs Agent 9).

### Newly found
- `toolSettings.getSetting` throwing for central keys was a latent trap for every module that imports it; (2) above removes it.
- The Agent 8 note “Settings export/import … swap for native dialogs” still applies (Agent 9).

### Notes for the next agent
Run `npm i --no-save jsdom && node scripts/audit.mjs 2>&1 | grep -E "^(PASS|FAIL)"` after changes (all green at the end of this run). First real-browser pass: Explorer ▸ options ▸ Show Members on a `.cs` file, Git ▸ Create Patch…, Settings ▸ File Explorer, Settings ▸ Git (roots).


---

## Agent X1 — XAML language core (parser, catalog, highlighting, completion, hover, diagnostics)

**Verification level (honest):** `npx tsc --noEmit` clean, `npm run build` OK, **196 headless self-checks pass** (`node scripts/xaml-checks.mjs`; the same suite runs on `#/dev/xaml`), and the Monarch grammar passes Monaco's own `compile()`. **Not verified in a real browser** (no Chromium in the sandbox; `scripts/smoke-ui.mjs` needs jsdom, which is not installed here). The Monaco providers/controllers were type-checked and built but never exercised against a live editor, so suggest-widget behaviour, the linked-editing UX, auto-close caret placement, theme colors and marker rendering are 🟡.

- ✅ Tolerant parser with positions and recovery: unclosed start tag at EOF, `<Grid.`, `Content=` / missing quote / unterminated string, stray `<`, mismatched and unexpected end tags, duplicate attributes, comments/CDATA/PI/DOCTYPE, entities, BOM, CRLF/LF/CR, tabs, Persian + ZWNJ, `xml:space` — 25 parser checks.
- ✅ Markup-extension parser (nested, quoted, incomplete input, `{}` escape), `contextAt` (12 cursor cases), `LineIndex`, `nodeAt/attributeAt/ancestorsOf/namespaceScope` — 31 checks.
- ✅ Parse budget: 5 004 dense lines (≈ 315 KB) parse in **≈ 6 ms best / 8.6 ms median** warm (40 runs, node, this sandbox; `node --cpu-prof` shows time in `readStartTag` + GC). The first (cold, pre-JIT) parse of a session costs ≈ 20–30 ms, once. A 2.7 MB / 40 000-line stress document parses in ≈ 200–270 ms (≈ 80–100 ms/MB). The self-check reports both numbers.
- ✅ Catalog: 272 types (base chain, layout, controls, documents, shapes/geometry/brushes/transforms/effects, styling/templating/VSM/data, animation/easing, input, app level, x:/d:/System), 90 enums + 140 named colors + cursors + `x:Static` members, directives, markup-extension parameter schemas. Every `base` resolves (checked). Lazy-loaded via `import()`, 54 KB minified data.
- ✅ Extra catalogs from `.kekenik/xaml-catalog/*.json` + `xaml.catalog.extraPaths` (validated, reload action). A sample third-party catalog is exercised end-to-end in the checks (elements, attached props, values, diagnostics). `docs/XAML_CATALOG.md` written. 🟡 The file-system loader (`catalogLoader.ts`) is untested (needs the platform fs); validation and merge are tested.
- 🟡 Highlighting: the Monarch grammar (tags, prefixes, property elements, attached/directive/xmlns attribute names, markup-extension tokenization with nested braces, entities, comments, CDATA, `#hex`, numbers) compiles in Monaco. Token→color mapping was added for both palettes (X1-D4) but has not been seen on screen. Semantic tokens (classes, property elements, prefixes, attribute kinds, enum values, markup extensions, resource keys, binding-path segments, handler names, x:Name) are generated and checked for ordering/single-line. Power Save, large-file and size guards are in place.
- ✅ Completion (31 checks): elements ranked by content property (never filtered), property elements, root snippets with xmlns, end tags, attributes (props, attached `Owner.Prop`, events with ⚡ detail, directives, xmlns declarations; existing ones excluded; snippet `Name="$1"` + retrigger), values (enum/bool/brush/Cursor/FontFamily/GridLength/Thickness/Type/file paths), markup-extension names and not-yet-used parameters, parameter values (Mode, UpdateSourceTrigger, RelativeSource, `x:Static` types→members, `x:Type`, ElementName from `x:Name`), `Setter.Property/Value` from the enclosing `TargetType`, xmlns URIs and `clr-namespace:`. Cap 300. The contributor extension point (`completionContributors.register`) is tested.
- ✅ Hover: 45 cases (≥ 30 types/properties, attached, events with handler signature, enum values, markup extensions, directives, xmlns prefixes).
- ✅ Symbols (kinds by catalog type), folding (elements, comments, `<!-- region -->`), selection ranges, linked editing (tag rename), auto-close logic (`>` and `</`). 🟡 The Monaco side of linked editing/auto-close is untested in a browser.
- ✅ Diagnostics (36 checks): XML errors; conservative warnings (enum, Thickness/GridLength/double/bool/color, duplicate x:Name per scope, duplicate x:Key, Grid.Row/Column beyond static definitions, wrong property-element owner, x:Class not on root); hints for unknown elements/attributes; unused prefixes fade; 0 errors/warnings on MainWindow/Styles/App/Persian fixtures and a generated 300-line document; cap 200; generic mode for Avalonia/MAUI/WinUI. Markers (owner `xaml`) + `DiagnosticsStore` feed Problems/Explorer decorations (🟡 wiring only type-checked).
- ✅ Settings `xaml.*` (14 keys including per-check severities) under Editor ▸ XAML; status-bar note widget; `.axaml` banner.
- ✅ Dev route `#/dev/xaml`: fixture picker (valid ×3, broken, Persian, third-party sample, Avalonia), AST dump, completion-context inspector, hover/completions/diagnostics at the caret, timings, self-check results. The demo workspace gained `src/App/App.xaml`, `Views/MainWindow.xaml`, `Resources/Styles.xaml` (Persian Content/ToolTip, `FlowDirection="RightToLeft"`).
- 🟡 Lazy chunks: runtime-lazy (`import('./host')`, `import('./data/*')`), but the preview build inlines every chunk (single-file plugin), so the built HTML grew 6 464 → 6 643 KB (+179 KB raw: service + catalog + dev route/self-checks/fixtures + demo files). Measured with esbuild (minified): service + catalog loader 63 KB (21.6 KB gz), catalog data 54 KB, Monarch 4 KB (the only always-loaded XAML code). Startup cost without XAML files: `register.ts`, 14 setting definitions, one status widget.
- ❌ Not done (by design or out of scope): an onTypeFormatting provider (auto-close uses a content-change contribution, X1-D9); true incremental tree reuse (X1-D6); generic types beyond the `x:TypeArguments` directive; `<x:Code>`; colors/snippets/formatter/refactorings (X3); project types, bindings, resource keys, handler generation, go-to-definition (X2 — plug in through `completionContributors`).
- ⏭ Needs a browser/desktop: visual check of both themes; real suggest-widget, linked-editing and auto-close behaviour; Power-Save toggling of semantic tokens without an edit; `catalogLoader` against the real FS.

### Known bugs / limits (X1)
- Catalog coverage is curated (272 types): unknown-but-valid names produce a *hint*, never a warning.
- `Setter.Value` completion covers the attribute form only; the property-element form (`<Setter.Value>`) gets element completion only.
- Markup written in element text (`<TextBlock>{Binding}</TextBlock>`) is not parsed as markup.
- Auto-close needs the editor to have focus (it applies `executeEdits` on the focused editor of the model).
- After Power Save is toggled, semantic tokens refresh on the next edit.


---

## Agent X2 — Project-aware WPF intelligence (C# index, bindings, resources, events, navigation, rename)

**Verification level (honest):** `npx tsc --noEmit` clean, `npm run build` OK (needs the heap bump in `.npmrc`, X2-D10), X1's **196** checks still pass, and **60 new headless checks pass** (`node scripts/xaml-project-checks.mjs`, same suite on `#/dev/xaml-project`). **Not verified in a real browser** (no Chromium in the sandbox): the Monaco bridge, the runtime service against the real file system/watchers, the status widget, the rename preview dialog, menus/context menus and `additionalTextEdits` behaviour were type-checked and built but never clicked through (🟡). No preview deploy tool exists in this environment; `dist/index.html` is built and ready.

- ✅ CsIndex: tolerant tokenizer + declaration parser (namespaces block/file-scoped, usings incl. static/alias/global, attributes incl. assembly, generics, tuples, nullable, indexers, operators, expression-bodied members, records/primary constructors, enums, delegates, nesting, partial merge, XML-doc summary, DependencyProperty/RoutedEvent registrations, `XmlnsDefinition`); Persian identifiers with exact UTF-16 offsets; raw/verbatim/interpolated strings; incremental `setFile/removeFile`. 3 000 synthetic files in the self-check. (10 csindex/typequery checks)
- ✅ CommunityToolkit.Mvvm emulation (`[ObservableProperty]` field forms and partial properties, `[RelayCommand]` sync/async/parameterised) marked `generated`. (3 checks)
- ✅ TypeQuery: findType, resolveTypeName (usings/aliases/namespaces/nesting), membersOf (+inherited, kinds), elementTypeOf (collections, arrays, dictionaries), derivedFrom, locate, xmlns URI ↔ namespaces, open/closed analysis.
- ✅ ResourceIndex + scope rules: element/ancestor/root/App.xaml, merged recursively, relative/rooted/pack URIs, assembly `;component`, cycles, overrides, duplicates, forward references, incomplete scope, system keys. (7 checks)
- ✅ DataContext inference — all six strategies + ElementName/RelativeSource/Source overrides. (8 checks)
- ✅ Completion: xmlns values, project types with auto `xmlns:` (additional edit on the root), x:Class, local-type attributes/events/DP, binding paths (generated members, nested, collection item templates, command ranking), `StaticResource`/`DynamicResource` with previews and type-aware ranking, Converter filtering, TemplateBinding, ElementName, event handlers + `<New>`. (11 checks)
- ✅ Diagnostics (no false positives on the demo project; open types silent) and hover; ✅ definition/references/rename plans for x:Name, x:Key, handlers, types, binding segments; ✅ Go to Related model (XAML ↔ code-behind ↔ view model ↔ dictionaries); ✅ enriched outline (labels, Resources group, Handlers group). (headless)
- ✅ Event handler creation: planner keeps EOL/indent/usings for block and file-scoped namespaces, async-looking names, same-line `{ }` bodies, refuses duplicates. (6 checks) 🟡 applying it through `applyWorkspaceEdit` on a real model/disk file is untested.
- 🟡 Runtime: idle-sliced indexing, overlay of open models, watcher updates, Power Save, settings (6 `xaml.project.*` keys), status widget “WPF index: N types, M resources” + rebuild — compiled, not exercised in a browser.
- 🟡 Monaco bridge: definition/reference/rename providers, quick fix “Create event handler”, rename preview dialog (hosted by the status widget), actions `xaml.goToRelated|goToCodeBehind|goToViewModel|goToResourceDictionary|rebuildProjectIndex` (Navigate menu + editor context menu).
- �� Demo workspace: `src/WpfDemo` added (listed in the .slnx only).
- ✅ Tab context-menu entry for Go to Related (10G: right-click a `.xaml`/`.cs` tab → “Go to Related…”, verified in headless Chromium). ❌ Document links for `Source=` (F12 on the value opens the dictionary). ❌ Post-rename “Update XAML bindings” (stretch). ⏭ Optional enrichment of hover from agent 3's SymbolStore (skipped by X2-D1).

### Known bugs / limits (X2)
- Bindings in `Style`/`ControlTemplate` and `x:Bind`, `MultiBinding` child `<Binding>` elements, property-element bindings and `{Binding Path=(Attached.Prop)}` / `/` paths are skipped (never reported).
- DataContext hints are read from member bodies of the `x:Class` partial only (not from other classes or `Loaded` handlers elsewhere).
- Implicit-style (`{x:Type …}`) references are not tracked by Find References; `x:Key` rename ignores them.
- “Create event handler” targets the hand-written part of the partial class that has a body, preferring `*.xaml.cs`.
- The `.sln` fixture does not list `WpfDemo`; solutions opened through the `.sln` still find the project through the file system (`ensureProjectForFile`).
- Build needs the `.npmrc` heap setting (X2-D10).

### Notes for the next agent
Run `node scripts/xaml-checks.mjs && node scripts/xaml-project-checks.mjs` after touching XAML code. First real-browser pass: open `src/WpfDemo/MainWindow.xaml` in the demo workspace, type `{Binding ` (members incl. generated ones), `{StaticResource `, `Click="` → `<New>`, F12/F2 on `SaveButton_Click`/`AccentBrush`/`SaveButton`, Navigate ▸ Go to Related, then watch the status-bar widget. Agent X3 (colours/snippets/formatter/refactorings) can reuse `ResourceIndex` previews (`resources/preview.ts`) for colour swatches.

## Agent X3 — WPF productivity (colors, snippets, formatter, quick actions, templates, Resource Explorer)

**Verification level (honest):** `npx tsc --noEmit` clean, `vite build` OK, **45 headless checks pass** (`node scripts/xaml-x3-checks.mjs`: 11 colors, 15 formatter, 14 refactorings, 5 App.xaml merge). Templates were rendered headlessly for the TOOLKIT/INPC flavors and the View+ViewModel pair. **Not verified in a real browser** (no Chromium in the sandbox): Monaco swatches/pickers, the lightbulb, context-menu nesting, dialogs (prompt/pick), status widget, tool window layout, the New Item flow and the format-on-save hook were type-checked and built but never clicked through (🟡).

- ✅ Colors: `#AARRGGBB` parse/format with alpha-first order, `#RGB/#ARGB/#RRGGBB`, 141 named colors, Monaco conversion, presentations (`#RRGGBB`/`#AARRGGBB`/name), brush-typed attributes + Setter Value + GradientStop + ColorAnimation; 300 ms throttle; large-file skip. Self-check route `#/dev/xaml-colors`.
- 🟡 Colors in the editor UI: provider registered, never seen on screen. C# colors (opt-in) are regex based.
- 🟡 Completion swatches: X1 already offers named colors with kind `color` (`completeValues.ts`); X3 did not add a second provider and did not verify Monaco renders a swatch for those labels (the documentation field does not carry a hex string).
- ✅ Formatter: pure `formatXaml`/`formatXamlRange`, EOL/BOM kept, markup-extension normalization, ordering profiles, self-close, blank-line collapse, comments/CDATA/prolog preserved, whitespace-significant elements verbatim, equivalence safety net, idempotency + equivalence on 6 fixtures (Persian text, CRLF, nested, comments in odd places). Route `#/dev/xaml-format`.
- 🟡 Formatter hooks: document/range formatting provider + `xaml.format` + format-on-save are wired but unclicked. Range formatting formats whole covered elements (not partial lines). Settings page is a settings category (`Editor ▸ Code Style ▸ XAML`), not a hand-written page.
- ✅ Quick actions (pure + checked): wrap (5 containers, contiguous siblings, attached props moved), unwrap, attribute ↔ property element, extract resource (6 kinds, destinations incl. App.xaml and project dictionaries, `xmlns:sys`), extract style, add missing / remove unused / sort xmlns (d/mc consistent), Grid helpers, generate x:Name, add `d:DataContext`, create ViewModel property (toolkit style verified; SetProperty/OnPropertyChanged patterns by construction).
- 🟡 Quick-action UI: Monaco code-action provider + `xaml.x3.run` command, Refactor This items, context menu ▸ Refactor ▸ XAML, main-menu entries — not clicked.
- ✅ Snippets: 29 XAML snippets (context-gated provider) and 16 C# WPF snippets merged into `snippets.json` (visible in Live Templates). 🟡 Gating not exercised in a browser.
- ✅ Templates: 11 new WPF templates, flavor flags (`TOOLKIT/PRISM/REACTIVEUI`), `postCreate` (Generic.xaml create/merge, Add to App.xaml offer), `planMergeDictionary` checked on 5 App.xaml shapes. 🟡 New Item dialog flow and `postCreate` file I/O untested.
- ✅/🟡 Resource Explorer: model/usages/actions implemented, tool window registered (`wpfResources`); not opened in a browser. Move to dictionary… ❌ (stretch, not done).
- ✅ Settings `xaml.format.*`, `xaml.colors.*`, `xaml.refactor.*`; actions + keys (wrap only) registered; status widget “XAML ▾”.
- ❌ P3 stretch: Extract UserControl, Create converter from unresolved key, layout wireframe tool window — not attempted (budget spent on P1/P2 verification).
- 🟡 Keymap entries other than `xaml.wrapWith`: 10G added `xaml.goToRelated` (Ctrl+Alt+Home) and `xaml.goToCodeBehind` (Ctrl+Alt+Shift+Home) in all three schemes (verified: Ctrl+Alt+Home in MainWindow.xaml jumped to MainWindow.xaml.cs; audit keymap conflicts 0). The other X-series actions are still reachable only through Find Action / Refactor This / menu.
- ❌ “Add d:DataContext” and “Create ViewModel property” are not offered as one-click diagnostics quick fixes from X2's squiggles; they appear in the lightbulb/Refactor menu via the X3 code-action provider.

### Known bugs / limits (X3)
- Wrap/unwrap re-indent whole lines, so multi-line attribute values inside the moved block shift their continuation lines.
- Formatter: elements with direct text are verbatim (their child tags get normalized spacing only); `Label`/`ContentControl` text content is therefore never re-flowed. Attribute reordering can change property-set order (documented).
- Extract resource key suggestions are heuristic; destination quick pick lists dictionaries known to the ResourceIndex only.
- Host: the Next.js shell redirects to `public/ide/index.html`, a prebuilt copy of `ide/dist/index.html`. Rebuild it after changing the IDE (see DECISIONS X3-D1).

### Notes for the next agent
Run `cd ide && npm install && node scripts/xaml-x3-checks.mjs && npx tsc --noEmit && npx vite build && cp dist/index.html ../public/ide/index.html`. Real-browser verification of the Monaco bridge (X2 + X3) is the highest-value next step. All X3 refactorings are `RefactorAction`s in `x3/refactor/registry.ts`; add a new one there and a fixture in `dev/checksRefactor.ts`.


---

## Agent 10B — Completion run 3 (this run; first run with a real headless Chromium)

Harness: Playwright-core + Chromium headless shell driving the built `dist/index.html` (scripts were throw-away, in `/tmp`; the old jsdom `scripts/audit.mjs` is untouched). Every item below says what was clicked.

### User-reported bugs (fixed, ✅)
- ✅ **Branch popup menus hidden under the popup** (status bar ▸ branch ▸ row menu). Cause: `.menu` and `.popup` both had `z-index: 1000` and the popup is portaled to `<body>` after the menu host, so it painted on top. Fix: `--z-menu-top: 1050` for `.menu` (also covers every other menu opened from a popup, e.g. the memory popup). verified: branch row “develop” → menu at z 1050 vs popup 1000, `elementFromPoint` on the menu centre is the menu, popup still open under it, no console errors.
- ✅ **Completion list / hover / signature help shown at the wrong place (right of the editor)**. Cause: `.island { contain: layout paint }` makes the island the containing block of `position: fixed` descendants, while the editor uses `fixedOverflowWidgets: true` (viewport coordinates) → every overflow widget was offset by the island's position. Fix: containment removed from `.island`; the optional `[data-containment] .tw-body` rule now skips bodies that host Monaco (`:not(:has(.monaco-editor))`). verified: typing `Console.Wri` + Ctrl+Space → caret at (482,444), suggest widget at (483,464); hover on `GreetingService` → widget at x 540 directly above the token (token x 539). Light theme looked right too.

### Bugs found by the audit and fixed (✅)
- ✅ **Find in Files showed “No matches / 0 files · 0 ms” after Ctrl+Shift+F → type → Enter.** The popup's debounced run (150 ms) was cancelled by the unmount that `toWindow()` triggers. Fix: `toWindow()` runs the search explicitly. verified: type `Greeting` + immediate Enter → “5 matches in 3 files”.
- ✅ **Diff / Compare-with-Clipboard models spammed `[lsp.adapt] … Unknown document file:///d-3/l/Program.cs` warnings** (semantic tokens, inlay hints, symbols, folding…). Every LSP provider now returns early when `sync.isOpen(model)` is false. verified: Compare with Clipboard → overlay opens, console empty; completion/hover still work.
- ✅ Leftover template `src/utils/cn.ts` (imported packages that are not installed) broke `tsc --noEmit` in this workspace; removed (no importers).

### Items flipped
- ✅ Terminal split (Agent 5 ❌) — see the Agent 5 section line.
- ✅ Manage Remotes dialog (Agent 6 🟡) — browser-verified.
- ✅ Keybindings for Create Patch / Compare with Clipboard / Split Terminal in Rider, VS and VS Code schemes.
- Browser-verified (no marker change, evidence added): Show Members, Copy Patch, Settings ▸ Git / File Explorer / Color Scheme pages render, all 16 tool windows open without console errors, all 29 Settings pages open without errors, Run → simulated run output, Build Solution → “succeeded — 0 error(s), 1 warning(s)”, simulated terminal `dotnet --version` → `11.0.100`, F2 rename `greeter`→`welcomer` (2 edits, toast “Renamed in 1 file”) → Ctrl+Z restored both, Search Everywhere `Prg` ranks `Program.cs` first.

### Still not ✅ (see docs/REMAINING.md)
3-way auto-merge, interactive rebase, Debug, multi-line Find/Replace, Structure “Inherited”, Razor/XML servers, real-server LSP profiles, visual-fidelity pass, and everything ⏭.

## Agent 10C — Completion run 4 (first run with a working headless Chromium: Playwright-core + Debian libs extracted locally, nothing added to package.json)

Counts (bullet lines, before → after): ✅ 135 → 137 · 🟡 68 → 68 · ❌ 20 → 20 · ⏭ 7 → 7 · ⛔ 0 → 0. (The 🟡 line for partial staging was reworded, not removed.)

- ✅ **Bug (user report): “InstantiationService has been disposed” when the completion popup opens.** Root cause: Monaco keeps one process-wide hover-delegate factory; every standalone editor overwrites it with *its* instantiation service, and the inner editors of a diff editor use the diff widget's child service. After a diff view was closed (Compare with Clipboard, git diff, Compare with…), the first suggest widget / toolbar tooltip evaluated a `Lazy` that called `createInstance` on the disposed child, and `Lazy` caches the error, so every later popup failed. Fix: `editor/monaco/hoverPin.ts` re-points the factory at the global service (create + dispose a throw-away editor) right after every `createDiffEditor`. verified (real Chromium, 2026-12-16): old build → open Program.cs → Compare with Clipboard → Esc → type `Console.` + Ctrl+Space = 3× uncaught `InstantiationService has been disposed` + “Got bad scroll event”; new build, same script = suggest widget visible with 7 rows, console empty.
- ✅ **Hunk-level staging (Agent 6 item, was ❌).** `git/diffCore.ts` (pure diff, split out of `patch.ts`), `git/hunks.ts` (`parseHunks`, `listHunks`, `applyHunks`, `buildHunkPatch`, `applyPatchText`, self-tests), additive `GitOp { t: 'applyPatch'; patch; cached: true }` (CLI: `git apply --cached --recount --whitespace=nowarn <.git/KEKENIK_PATCH>`; demo service: `indexText` per path, flags updated, `readFile(':')` returns the staged text), `dialogs/HunkStageDialog.tsx` (checkbox per hunk, red/green lines, bidi-safe `dir=auto`), reachable from the Commit window context menu (“Stage Hunks…” for a single modified tracked file with unstaged changes) and the action `git.stageHunks` (active editor file; no default key in any scheme — documented gap). verified: `node scripts/hunk-git-check.mjs` → 11 self-tests + 31 random cases (LF, CRLF, no-final-newline, Persian text, random subsets of hunks) applied with the REAL `git apply --cached --recount`, 0 failures; browser: Commit window → right-click App.csproj → Stage Hunks… → dialog shows the hunk with colours → “Stage 1 Hunk” → toast “1 of 1 hunk of src/App/App.csproj staged”, console empty.
- ✅ Spot-audit (all in headless Chromium, console empty each time): Double Shift (two real Shift key presses) opens Search Everywhere; query `Prg` ranks Program.cs first; `Console.` shows 7 completions in a normal editor; typing Persian after `// ` renders correctly (caret at the bidi boundary, status bar shows “Persian”); F2 on an identifier shows the rename input; Ctrl+Alt+S opens Settings. These were 🟡 “not seen in a browser” in agents 3/7/8 — the markers were left as they are because the *whole* line (chords, multi-file rename undo, …) is not covered by this run.
- Not exercised this run: multi-file rename + undo, Windows-1256/UTF-16 dialogs, 25 MB banners, external-change banner, chord typing.

---
# AGENT 09A - Tauri foundation, portable runtime, core native services, CI

Legend: ✅ verified · 🟡 implemented, not fully verified · ❌ missing/broken · ⏭ needs a real Windows run

| Area | Status | Evidence / note |
|---|---|---|
| Frontend `npm run build`, `tsc --noEmit` | ✅ | both clean after all changes |
| No eager `@tauri-apps/*` imports | ✅ | grep: only `import()` in `platform/tauri/core.ts|window.ts|shell.ts` (+ type-only) |
| Browser preview unchanged | 🟡 | `getPlatform()` untouched (`__TAURI_INTERNALS__` gate); Tauri-only UI behind `IS_NATIVE`; no browser run was done after the edits |
| Rust: events, fs, process, store, system, http, paths, util, logging | 🟡 | type-check + 3 unit tests on Linux host with real tokio/notify/ureq/sysinfo and a tauri stand-in; Windows branches not compiled |
| Rust: job.rs, webview2.rs (Windows) | 🟡 | `cargo check --target x86_64-pc-windows-gnu` clean vs real windows-sys 0.61; ⏭ runtime |
| Rust: lib.rs, window.rs, dialog.rs, commands.rs, tauri.conf.json, capabilities | 🟡 | tauri API names verified in the 2.13.1 sources; **never compiled** (full `cargo check` OOM on the 2 GB dev box) |
| Portable data dir + fallback + README | 🟡 ⏭ | `paths.rs` tested on POSIX only |
| WebView2 detection / Fixed runtime / message box | 🟡 ⏭ | |
| Job Object cleanup | 🟡 ⏭ | |
| Native fs / watch / atomic write | 🟡 ⏭ | |
| Process spawn/run/kill/which, dotnet env defaults | 🟡 ⏭ | |
| Store, system info/memory, HTTP, dialogs | 🟡 ⏭ | |
| Window state, single instance, CLI forwarding, ready handshake | 🟡 ⏭ | |
| Custom title bar, drag, maximize, snapping, borderless resize | 🟡 ⏭ | rely on tao undecorated handling; fallback documented in RUST_NOTES |
| Native drag & drop wiring | 🟡 ⏭ | |
| GitHub workflow `build-windows-portable.yml` | 🟡 ⏭ | never run; paths follow tauri `--target` layout |
| PTY / LSP / Search native | ❌ | reserved for 09B; delegated to demos |
| Recycle Bin | ❌ | permanent delete (D-09A-6) |

## Handoff to AGENT 09B

### Implemented architecture
`src-tauri/` (Tauri 2.13, crate `kekenik-code`, lib `kekenik_code_lib`, bin `KekenikCode`). Startup (`lib.rs::run`): resolve data dir -> init log -> init Job Object -> WebView2 check/Fixed runtime -> read startup flags from `data/settings/settings.json` -> `Builder` (single-instance FIRST, dialog, opener) -> `setup`: `commands::init_state` + `window::create_main_window` (hidden) -> frontend calls `app_ready` -> window shown, queued `app://open-path` events flushed. `RunEvent::Exit` kills tracked children (Job Object is the backstop).

### Exact file locations
| File | Role |
|---|---|
| `src-tauri/src/lib.rs` | module list + `run()`; **marker** `// 09B EXTENSION: MODULES` |
| `src-tauri/src/commands.rs` | `init_state()` (managed state) and `handler()` (single `generate_handler!`). **Markers**: `09B EXTENSION: STATE`, `PTY COMMANDS`, `LSP COMMANDS`, `SEARCH COMMANDS` |
| `events.rs` | shared streaming: `byte_stream`, `pump`, `emit_json`, `StreamConfig`, `BytesPayload` |
| `process.rs` | `ProcessRegistry` (`track/untrack/pids`), `which()`, `kill_tree_blocking()`, `SpawnOptions` |
| `job.rs` | `assign_pid(pid)` (call for every PTY child / language server) |
| `paths.rs` | `AppPaths` (`tools_dir`, `cache_dir`, `logs_dir` ...), `to_native` / `to_frontend` |
| `util.rs` | `blocking()`, `new_id()`, `validate_id()` |
| `fs.rs, store.rs, system.rs, http.rs, dialog.rs, window.rs, webview2.rs, logging.rs` | services |
| `src-tauri/capabilities/default.json`, `tauri.conf.json`, `Cargo.toml` | config (add new plugin permissions here) |
| `src/platform/tauri/{core,fs,process,store,system,http,dialog,window,index,shell}.ts` | TS clients + desktop shell glue |
| `src/shell/NativeTitleBar.tsx`, `src/styles/native.css` | title bar pieces / desktop CSS |
| `packaging/README-portable.txt`, `.github/workflows/build-windows-portable.yml` | packaging |

### Adding commands (no restructuring)
1. `mod pty;` etc. in `lib.rs`; write `#[tauri::command] pub async fn pty_create(...) -> Result<T, String>` (use `util::blocking` for blocking work; sync commands run on the UI thread).
2. Construct state in `commands::init_state` (`app.manage(Arc::new(PtyRegistry::default()))`) and take it as `State<'_, Arc<PtyRegistry>>`.
3. Append `crate::pty::pty_create, ...` under the markers in `commands::handler()`.
4. App commands are not ACL-gated; plugin permissions go in `capabilities/default.json`.
5. JS argument names are camelCase of Rust names (`to_trash` <-> `toTrash`); nested option structs use `#[serde(rename_all = "camelCase")]`.

### Shared event emitter API (`events.rs`)
```rust
let (stream, flushed) = events::byte_stream(&app, "pty://data", id.clone(), StreamConfig::default());
events::pump(reader, stream).await;     // or: stream.send(vec).await per chunk; drop(stream) to end
let _ = flushed.await;                  // final flush done -> now emit "pty://exit" via events::emit_json
stream.cancel();                        // discard + stop (kill/dispose)
events::emit_json(&app, "lsp://message", &payload);  // discrete messages
```
Wire payload `{ id, data: base64 }`; ≤64 KB per event, 24 ms coalescing, bounded queue. Track pids for memory/cleanup: `registry.track(id, pid)` + `job::assign_pid(pid)`; call `untrack` on exit. `process_dispose_all` / `fs_dispose` are invoked on `pagehide`; add `pty_dispose_all` / `lsp_dispose_all` to `installCleanup()` in `src/platform/tauri/shell.ts`.

### TypeScript client architecture
`createTauriPlatform()` (`src/platform/tauri/index.ts`) composes real clients and delegates `pty`, `lsp`, `search` to `createWebPlatform()` (marked `// 09B: TEMPORARY DEMO DELEGATION`). To add a native client: new file (e.g. `pty.ts`) using `invoke()` and `EventRouter` from `core.ts`: `const off = await router.add(id, handler)` BEFORE calling Rust, generate `id` with `newId()`, pass it to the command, `off()` on exit/dispose. Binary = base64 via `base64ToBytes/bytesToBase64`. Flip `capabilities.nativePty/nativeLsp` in `system.ts` when done (this also switches off demo-only UI and makes `terminalStore`/`LanguageServerManager` use native paths - read them first).

### Platform contracts
Unchanged (`src/platform/types.ts`). Notes for 09B: `PtyHandle.write/resize/kill` are synchronous in the contract (fire-and-forget `invoke`); `LspTransport.send(json)` is sync; `SearchService` needs AbortSignal within ~50 ms (add `search_cancel`).

### Still delegated to demos
`pty` (SimulatedShell), `lsp` (DemoLspHost), `search` (MemorySearch over an UNSEEDED in-memory FS -> **Find in Files currently finds nothing on a real workspace**; a native `search_*` is the first thing to implement).

### Dependencies
Rust: see `docs/RUST_NOTES.md`. For 09B likely add `portable-pty` (ConPTY) and `ignore`/`regex` (search); keep `default-features=false` where possible (weak machines, CI time). npm: `@tauri-apps/api`, `@tauri-apps/cli` only.

### Known problems / traps
* Whole Rust tree has not been compiled together; first CI run may need small fixes (RUST_NOTES lists the order of likely failures).
* Native file drop disables HTML5 DnD on Windows (setting `advanced.nativeFileDrop`).
* `dialog.set_parent(&window)`, `zoom_hotkeys_enabled`, `devtools()` rely on Tauri 2.13 APIs that exist in the sources but were not compiled.
* `process_spawn` resolves `.cmd/.bat` through std's cmd.exe wrapper; arguments with `%` or `"` need review for batch files (e.g. `npm`).
* Context-menu suppression, DPI-change geometry scaling, jump list and clipboard plugin are not done.
* Frontend `installWindowState()` still writes `window.state` (harmless, unused).

### Exact remaining work for 09B
1. Get the first green CI run (fix compile errors if any); verify the ⏭ items on Windows 10: start-up, portable `data/`, WebView2 prompt, drag/maximize/snap/resize, single instance + CLI path, native dialogs, file watching, `dotnet --info` through `process_run`, memory indicator, Job Object (kill the app in Task Manager while `dotnet build` runs).
2. PTY: `portable-pty` ConPTY, `pty_create/write/resize/kill/detect_shells`, events `pty://data|exit` through `events::byte_stream`, register pids, Job Object.
3. Language Server Host: `lsp_start/send/stop` with Content-Length framing, `lsp://message|log|exit`, memory cap env (`KEKENIK_LS_MEMORY_CAP_MB`), provisioning into `data/tools/`.
4. Native search: `search_find` (streaming batches, regex/case/word, include/exclude, .gitignore, UTF-16 columns, Persian variants), `search_cancel`, `search_list_files`.
5. Switch `capabilities`, remove demo delegation, wire context-menu suppression (production), final native UX polish, integration tests, update PROGRESS.


---

# AGENT 09B COMPLETION

Scope: native PTY, language-server host + provisioning, native search, frontend integration, context-menu polish, docs.
Starting point: the AGENT 09A ZIP (verified, see "Verification of 09A" below). The 09A foundation was extended, not rewritten.

## Verification of 09A (done before changing anything)
* `events.rs`, `process.rs`, `job.rs`, `paths.rs`, `util.rs`, `commands.rs` read in full; command/handler structure matched the handoff.
* **Bug found and fixed in 09A code** (`process.rs::process_spawn`): the registry entry holds clones of the two `ByteStream`s, and the coalescers only finish once every sender is dropped, but the exit task awaited the flush handles *before* removing the entry -> `process://exit` could never be emitted (every `ProcessHandle.exited` promise would hang). The entry is now removed first. Same pattern is avoided in the new services (the session hands its stream clone back before awaiting the flush).
* `process::build_command` was made `pub` (the LSP host reuses it, so there is still one command builder).

## DONE (implemented, compiled, unit-tested where logic is host-independent)
* **Native PTY** (`pty.rs`, portable-pty 0.9 / ConPTY): create / write / resize / kill / dispose / dispose_all / detect_shells; reader thread -> shared `events::byte_stream`; waiter thread: drain -> close pseudo console -> flush -> exactly one `pty://exit`; shells detected from the machine (pwsh 7, Windows PowerShell, cmd via ComSpec, Git Bash, WSL); max 16 sessions.
* **LSP host** (`lsp.rs`, `lsp_frame.rs`): spawn via the existing command builder + Job Object, Content-Length framing with an incremental bounded parser, batched `lsp://message` events, stderr coalescing, `$/cancelRequest`, polite `shutdown`/`exit` handshake with tree-kill fallback, dispose, dispose_all.
* **Provisioning** (`lsp_install.rs`): Roslyn LS from nuget.org (package verified to exist: `Microsoft.CodeAnalysis.LanguageServer.win-x64`, 65 MB, net9.0) into `data/tools/roslyn-ls/<version>/`; csharp-ls through `dotnet tool install --tool-path data/tools/csharp-ls`; resumable download, retry x3, cancel, atomic install (temp dir + marker + rename), status events.
* **Native search** (`search_core.rs` + `search.rs`): streaming text search and file listing, regex/case/whole-word/include/exclude/.gitignore/size/binary handling, UTF-16 columns, cancellation, bounded memory, stable order.
* **Frontend**: `src/platform/tauri/{pty,lsp,search}.ts`; Tauri platform no longer constructs the web platform; `capabilities = {nativeFs, nativePty, nativeLsp} = true`; `features/lsp/provision.ts` + manager hook (auto-install with progress in the server status, setting `lsp.autoInstall`, Roslyn->csharp-ls fallback when only .NET < 9 is present).
* **Context menus**: global guard in `platform/tauri/shell.ts` (see DECISIONS D-09B-9).
* **Cleanup**: `pagehide` and `RunEvent::Exit` dispose PTYs, LSP processes, searches and downloads; Job Object remains the backstop.

## Verification performed in this environment (Linux sandbox, no Windows)
* `npm run build` (vite) OK; `npx tsc --noEmit` clean.
* Rust unit tests: `lsp_frame` (8 tests: every chunk size 1..N, multi-byte bodies, partial headers, junk/invalid headers + resync, oversize body skipped without buffering, header flood bounded) and `search_core` (9 tests: ignores, binary skip, UTF-16 columns, whole word, regex errors, include/exclude, .gitignore without a repo, cancel/cap, long-line preview) = 17/17 passing.
* The new modules (`pty, lsp, search, lsp_install` + the 09A modules they use) were compiled with `cargo check` against a stub of the `tauri` API for BOTH the Linux host and `x86_64-pc-windows-msvc` (so every `cfg(windows)` branch, portable-pty's ConPTY backend and windows-sys are type-checked). Warnings: none.
* **NOT possible here**: a full `cargo check` of the real `tauri` crate (the sandbox has 2 GB RAM; the `windows` crate alone needs ~1.5 GB and the machine thrashed/crashed). The 09A foundation compiled on CI per the handoff; the 09B glue uses the same API surface as `process.rs` (`State<'_, Arc<T>>`, `AppHandle`, `async_runtime::{spawn, spawn_blocking, block_on}`, `#[tauri::command]` returning `Result<_, String>`).
* **NOT tested on real Windows**: ConPTY behaviour, the actual Roslyn download/start, WebView2 interaction, drag/drop, snapping, multi-monitor. See "Windows verification status".

## PARTIAL / MISSING
* Roslyn LS memory cap (`KEKENIK_LS_MEMORY_CAP_MB`) is not enforced by a Job Object limit; only the `DOTNET_GCHeapHardLimit` / `DOTNET_GCConserveMemory` env that the profile sets is applied.
* Package signature / hash verification of the NuGet download is not done (HTTPS + length + ZIP/CRC validation only).
* UTF-16 encoded source files are treated as binary by native search.
* Matches beyond column 2000 of a very long line get a window preview whose offset does not match `column` (navigation is right, the highlight inside the snippet is off).
* No UI page for provisioning yet beyond the status-bar progress text, log and notification; the setting `lsp.autoInstall` controls it.
* Native window checks (drag, snap, maximize, multi-monitor) were not re-run; 09A's window code is untouched.

## KNOWN BUGS / RISKS
* ConPTY on very old Windows 10 builds (< 1809) is unsupported by Windows itself.
* Closing the pseudo console on old builds can block until the reader drains; this is done on a helper thread so it cannot stall the app.
* In this 2 GB sandbox the production build is OOM-killed unless esbuild's Go runtime is limited: `GOGC=20 GOMAXPROCS=1 npm run build` (pre-existing, also reproduces on the unmodified 09A ZIP). Normal machines/CI are unaffected.


---

# AGENT 09B-3 - review of the 09B / 09B-2 work, CI fixes, remaining polish

Legend as above. Evidence is limited to what a Linux sandbox without Windows, WebView2 or the Tauri system libraries can show.

## Fixed in this pass
* ✅ **CI error `"ContextMenuHost" is not exported by "src/ui/contextMenu.ts"`**: `contextMenu.ts` and `ContextMenu.tsx` differed only by case; Windows resolved the wrong one. Store renamed to `src/ui/menuStore.ts` (all imports updated), `npx tsc --noEmit` clean, `npm run build` OK. New guard `scripts/check-case-collisions.mjs` (run by the workflow before the build). Evidence: the script reports no collisions; it would have flagged the old pair (D-09B3-1).
* ✅ **Missing `icons/icon.icns`**: removed from `tauri.conf.json` (Windows needs only `icon.ico`, D-09B3-2).
* ✅ Search Everywhere: right-click no longer executes the row; rows have a context menu (D-09B3-3).

## Review result of the earlier 09B work (read end to end, nothing re-implemented)
* ✅ Present and registered: `pty.rs`, `lsp.rs`, `lsp_frame.rs`, `lsp_install.rs`, `search.rs`, `search_core.rs` (+ `commands.rs` handler/state, `lib.rs` exit sweep), TS clients `platform/tauri/{pty,lsp,search}.ts`, `features/lsp/provisioning/*` (single constants file with verification status), `ServerInstallPanel` in Settings, first-run "Install ... now?" prompt, memory-cap env (`serverEnv.ts`), `terminal.forceUtf8`, `shell.ts` native-menu guard, `ContextMenu` (icons, shortcuts, chevrons, mnemonics, type-ahead, edge flipping, scrolling chevrons, Esc/Left, focus return, blur close, Shift+F10/menu key), input Cut/Copy/Paste/Select All menu, `#/dev/menus`, every site of the TAURI_HANDOFF Appendix C audit list opens a menu.
* ✅ `src/platform/tauri/index.ts` constructs only native services; capabilities `nativeFs/nativePty/nativeLsp = true`; the demo platform is not constructed under Tauri (D-09B-10).
* ✅ Rust glue re-read for borrow/Send/async errors against the real tauri/tokio/portable-pty API (`State<'_, Arc<T>>`, `AppHandle`, `async_runtime::{spawn, spawn_blocking, block_on}`, tokio `Child`, `JoinHandle: Unpin + abort()`); no problem found.
* 🟡 **Rust has still never been compiled against the real `tauri` crate by an agent** (no toolchain/Tauri libraries/RAM here). The first CI run that gets past the frontend build is the first real `cargo build` of the 09B modules. If it fails, send the failing step log (see docs/BUILD.md).
* ⏭ Everything that needs a real Windows run (ConPTY behaviour, Roslyn LS start/protocol, csharp-ls install, file watching, job-object cleanup, WebView2 clipboard permission, DPI rendering of menus) - see docs/WINDOWS_TEST_CHECKLIST.md.

## Status table (09B scope)
| item | state |
|---|---|
| PTY (Rust + TS) | ✅ code, ⏭ ConPTY run (checklist §4) |
| LSP host + framing (Rust + TS) | ✅ code + unit tests (framing, multi-byte), ⏭ real server protocol (checklist §3) |
| Provisioning csharp-ls | ✅ by design, ⏭ run |
| Provisioning Roslyn LS (nuget.org win-x64 package; ids in `provisioning/constants.ts`) | 🟡 feed/layout verified against the live feed in 09B-2, start unverified; manual folder selection available |
| Native search | ✅ code + unit tests, ⏭ large-repo run (checklist §7) |
| End-to-end wiring / capabilities | ✅ code, ⏭ run |
| Context-menu polish + native menu suppression | ✅ in code and in the preview; ⏭ WebView2 clipboard behaviour and 125-200 % DPI |
| Docs (README-portable LSP section, RUST_NOTES, BUILD, checklist, DECISIONS env table) | ✅ |
| Windows CI green with Rust 09B modules | ⏭ unknown until the next Action run |

## Known risks / bugs
* A first `cargo build` error in 09B Rust modules is possible (see above); fixes should be small.
* Roslyn LS needs a .NET 9+ runtime; the auto-selection falls back to csharp-ls otherwise.
* Package hash/signature of the downloaded Roslyn LS is not verified (HTTPS + zip CRC only).

---

# AGENT 15A — partial DAP groundwork (2026-12-17)

* ✅ `npx tsc --noEmit` passes. DAP client includes sequence correlation, errors, events, capability updates, timeout/cancellation and explicit rejection of reverse requests. A scripted fake transport, handshake helper, Unicode/Windows path conversion, discovery helpers and reserved setting definitions were added.
* ✅ Scripted Node check covered initialization/configuration order, fake breakpoint verification, threads, error response, pre-cancel and Unicode/extended/UNC path mapping. This is not a real debugger test.
* 🟡 Browser contains a tool window **DAP Preview (Demo)**; it simulates a protocol exchange, not a debuggable process. Discovery and settings are not connected to a real session or first-run UI.
* ❌ No working launch/attach, actual netcoredbg transport/session manager, build/target resolution, persistent or gutter breakpoints, stack/variables UI, stepping, debuggee output, integrated terminal, project/menu/toolbar activation, or lifecycle handling. The original debug placeholder remains deliberately disabled.
* ❌ `npm run build` could not be verified: the initial project and later attempts were killed during Vite bundling in this 2 GiB sandbox, including with `GOGC=20 GOMAXPROCS=1`. Type checking succeeded; this is not a passing production build. npm reported 3 dependency advisories (1 moderate, 1 high, 1 critical); no dependency upgrades attempted.
* ⏭ Windows, actual netcoredbg protocol and process tree cleanup have not been tested; see checklist. No Rust changes.

## Handoff to 15B
15A is **not complete**. Finish 15A's debugger core and Windows acceptance tests before layering 15B features. The native LSP stop implementation is not DAP-safe or bounded to 3 seconds; see 15A-D3. `configureSession` is only a generic handshake helper and has not been exercised against netcoredbg. Verify launch arguments and terminal semantics against that adapter; add proper session cancellation and cleanup, discover and show executable version, connect settings, implement the remaining UI and capability gates. The protocol demo is intentionally isolated from any real launch. Never integrate vsdbg.

---

# AGENT 15A continuation — first real-session implementation (2026-12-17)
This section supersedes the earlier 15A status where contradictory; it does **not** claim the acceptance checklist has passed.

* ✅ `npx tsc --noEmit` passes. A scripted check (`scripts/debug-check.ts`, bundle with esbuild and run with Node) passes fake handshake, breakpoint response, request error, cancellation and Unicode/extended/UNC paths. Samsung netcoredbg source was read for initialization, launch/attach fields, and capabilities.
* 🟡 Real session code is wired: Debug build, target resolution (MSBuild query/fallback), netcoredbg discovery/selection, DAP launch/attach and disconnect, execution controls, persisted line breakpoints, gutter decorations/tracking, frames/scopes/lazy variables, variable editing via prompt, output, optional traffic trace, action/menu/keymap integration and status. It has **not** been executed against netcoredbg on Windows. The browser adapter remains explicitly simulated and cannot establish correctness of the real integration.
* 🟡 Native transport is shared without Rust changes; the TS wrapper bypasses LSP shutdown for the debug-adapter and disposes the process tree. Stop/spawn concurrency is guarded, but crash and hard time-limit behavior remain unverified. Parent OS `DOTNET_GC*` inheritance remains possible.
* ❌ 15A is not complete: `runInTerminal`/stdin, virtualized variables tree, inline setVariable, full process picker/filter, automatic x86/SDK/runtime warnings, Services debuggee accounting, remembered framework choice, and robust URL chunk handling are missing. Terminal mode warns rather than silently claiming support. See 15A-D7 for additional limitations.
* ❌ Production `npm run build` remains unverified: it was killed while bundling both on the initial baseline and this continuation in the 2 GiB sandbox, including with the documented memory-reduction settings and a lower Go/Node memory limit. No single-file packaging changes were made. `npm ci` succeeded, with 3 pre-existing dependency advisories. No Windows or native Rust build was run.

## Handoff to 15B
Finish the missing 15A items and Windows acceptance checklist **before** treating this as a working Windows debugger or adding 15B polish. In particular validate actual break/step/attach behavior, clean process termination and console/stdin. `initialized` may arrive just after initialize, before launch; keep the remembered-event handling. Inspect trace privacy, gutter collisions and breakpoint movement. Do not integrate vsdbg.

---

# AGENT 15B — Debugger UX (2026-12-17)
Built on the 15A core (DAP client, netcoredbg launch/attach, line breakpoints, stepping, frames, variables). **Nothing here has run against a real netcoredbg on Windows**, and the sandbox has no browser, so the new UI was compiled (`npx tsc --noEmit`, `npm run build`) but not visually exercised. What *was* executed: `scripts/expression-check.ts` (22 hover-extraction cases, all pass) and `scripts/debug-check.ts` (handshake order incl. function/exception setup, nested `evaluate`, arithmetic, hex `format`, error response, cancellation, Unicode paths). Legend: ✅ done and checked by script, 🟡 implemented, compiled, UI unexercised, ❌ not done (reason given), ⏭ needs on-device verification.

**Verified adapter facts** (netcoredbg master `vscodeprotocol.cpp`, read this session): reports `supportsConditionalBreakpoints`, `supportsFunctionBreakpoints`, `supportsSetVariable`, `supportsSetExpression`, `supportsExceptionInfoRequest`, `supportsExceptionFilterOptions`, `supportsCancelRequest`, `supportsTerminateRequest`, exception filters `all` and `user-unhandled`. It does **not** report hit-count conditions, log points, hover evaluation or value formatting, and `evaluate` ignores `context` and `format`. The UI follows reported capabilities, so hit count and log points are hidden for netcoredbg (not faked); see 15B-D3.

## P1
* 🟡 **EvalService** (`evalService.ts`): contexts watch/hover/repl/clipboard, selected frame, per-channel cancellation (`cancel` request when the adapter supports it), stale results dropped by epoch, results carry `variablesReference` and expand through the shared lazy cache. Hover falls back to `watch` without `supportsEvaluateForHovers`.
* 🟡 **Watches** tab: add by typing / drag from Variables / editor “Add to Watches”, inline edit, delete, move up/down, auto re-evaluate on every stop and frame switch, red inline errors, per-workspace persistence, expandable results, copy value / expression / JSON.
* 🟡 **Hover data tips** (`dataTip.ts`, `DataTipHost.tsx`): 150 ms debounce, cancel on move, only while paused, honors `debug.hoverEvaluate`, Ctrl required in Power Save, no evaluation in strings/comments/keywords/method calls, expandable tree, pin, Esc, Add to Watches, Show in Variables tree. Un-evaluable hovers stay silent (like Rider). Custom popup instead of `registerHoverProvider` (15B-D1).
* 🟡 **Evaluate Expression** dialog (textarea, Ctrl+Enter, REPL-context checkbox, 30-entry persisted history, Add to Watches) — textarea justified in 15B-D2.
* 🟡 **Debug Console** tab: REPL with ↑/↓ history, Shift+Enter, expandable results, adapter `console` output inline, Clear, soft-wrap toggle, `dir="auto"` for Persian, disabled input with explanation when not paused.
* 🟡 **Value formatting**: setting `debug.numberFormat`; DAP `format` is sent only with `supportsValueFormattingOptions`; because netcoredbg lacks it, integers are converted for *display* client-side (copy keeps adapter text). Truncation length, show types. “Copy as JSON” is best-effort (depth ≤ 3, ≤ 200 values) and labelled so.
* 🟡 **Advanced breakpoints**: condition (netcoredbg ✅ supported), hit count ❌ and log points ❌ (not supported by netcoredbg → hidden; shown automatically for adapters that report them; a log point on an adapter without support is *not sent* instead of silently stopping). Edit popup (gutter right-click, Run ▸ Edit Breakpoint), Breakpoints window (grouped tree, checkboxes, line/condition/hit/log columns, double-click navigates, Ctrl/Shift multi-select, enable/disable/remove all with confirmation, function breakpoints, exception section, details pane), mute (store untouched, empty sets sent), distinct gutter glyphs/tooltips for verified / pending / conditional / log / disabled / muted. Persisted per workspace (new `debug.bpstate:` key with migration from the 15A key). Renames through the Explorer re-path breakpoints; edits and external reloads are tracked by Monaco decorations.
* 🟡 **Exception breakpoints**: filters from the adapter (`all`, `user-unhandled`), per-filter condition when `supportsExceptionFilterOptions`, defaults from `debug.defaultExceptionFilters` until the user configures them, banner in the Debugger tab and as a view zone under the stopped line (type, message, inner, stack, “Copy exception details”). `exceptionInfo` is used when reported.
* 🟡 **Settings page** Build, Execution, Deployment ▸ Debugger with sections General / Stepping / Display / Console / Exceptions / Advanced; netcoredbg Browse / Test(Detect) with version; Reset debugger settings; settings read at use time (live) except those marked restart-required. Not offered because unsupported by the adapter: symbol path/options, separate step-into-properties toggle (step filtering *is* that switch), integrated terminal (still a warning, 15A limitation).

## P2
* 🟡 **Attach to Process** dialog (PowerShell `Win32_Process` + `tasklist /V`: name, PID, command line/title, user; filter; “.NET only” heuristic; refresh; remembers last choice; double-click attaches; elevation/access-denied errors get an explicit “Run the editor as Administrator” message). ⏭ device. Stop on an attached session **detaches** (the process keeps running).
* 🟡 **Run to Cursor** works with no session (starts debugging with a temporary breakpoint); **Force Run to Cursor** suppresses all other breakpoints for that run. Stepping into code without source shows a toast and steps out. ❌ Smart Step Into (no `supportsStepInTargetsRequest`), ❌ Force Step Into (no runtime just-my-code switch in the protocol).
* 🟡 Floating debug toolbar (setting `debug.showToolbar`, default on) — fixed-position strip, *not* embedded in the island header; status-bar widget with state · thread · location and a Stop/Detach/Resume menu; Copy Stack Trace; Export Variables as text; Disable/Enable All.

## P3
* 🟡 **Inline values** (`debug.inlineValues`): `after` decorations for locals in the visible part of the current method, ≤ 40 values, throttled 150 ms, off in Power Save. Method start is a brace/header heuristic, not a parser.
* ❌ Data breakpoints, ❌ Set Next Statement, ❌ multi-session: netcoredbg reports none of `supportsDataBreakpoints` / `supportsGotoTargetsRequest`, and the 15A session layer is single-session.

## Known bugs / limits
* netcoredbg `evaluate` may run implicit function calls (property getters) — hover tips can therefore have side effects; disable `debug.hoverEvaluate` if that matters.
* Esc-closing a breakpoint dialog while a text field is mid-edit discards that field (fields commit on blur/Enter to avoid re-sending the breakpoint per keystroke).
* The Breakpoints tree is not virtualized (fine for hundreds). Attach list loading takes roughly 1–3 s on Windows (PowerShell cold start).
* All 15A open items remain (integrated terminal/stdin, Windows acceptance, orphan-process checks). Hit-count/log-point UI is untested against any adapter that supports them except the scripted fixture.
* Build: plain `npm run build` was OOM-killed in a 2 GiB container with `.npmrc` `max-old-space-size=3072`; it is now `1200` and the build passes there (15B-D8).

## Handoff
Run docs/WINDOWS_TEST_CHECKLIST.md “15B” first; the highest-risk unknowns are attach list parsing, logpoint/hit-count capability handling on newer netcoredbg builds, and exception stop reasons (`reason: "exception"` text).

---

# AGENT 16 — XAML x:Name elements in C# code-behind (generated-code sync + editor fallback) (2026-12-18)
Legend: ✅ done and checked here · 🟡 implemented, compiled, not exercised (no browser/Windows in this sandbox) · ❌ not done · ⏭ verify on Windows. The project is **not** desktop-only (no CLEANUP_REPORT.md), so the demo backends were extended.

**Checked here:** `npx tsc --noEmit` ✅, `npm run build` ✅ (NODE_OPTIONS=--max-old-space-size=1536), `scripts/xaml-project-checks.mjs` ✅ 79/79 (60 existing + **19 new** `codebehind` checks: root-scope extraction incl. template/style exclusion, `Name`/`x:Name`, `x:FieldModifier`, limits, signatures, all filter rules, CLR names). No .NET SDK/Windows here → nothing ran against real MSBuild, Roslyn LS or csharp-ls.

## P0 Project Load diagnostics
* 🟡 Services ▸ Output ▸ **Project Load** (`lsp.showProjectLoadInfo`): server (id/state/pid/start time), project facts (path, UseWPF, SDK, TFMs, x:Class XAML count), restore state (assets vs csproj), generated-file table per XAML (`ok / stale / missing / missing-names`, mtimes), LS evidence (log lines, `projectInitializationComplete`, “needs restore”, raw CS0103/CS1061/CS0117 counts), last generation incl. escalation steps and command output tail. Buttons: Restore & Reload, Generate XAML code, Restart Language Server, Copy report, Refresh. ⏭ device.

## P1 Generated-code sync
* ✅ strategies/targets researched from the dotnet/wpf targets file and Roslyn's BuildHost (D16-1); 🟡 implemented: restore-if-needed → a (`ResolveReferences;MarkupCompilePass1`) → a2 (`Compile`, SkipCompilerExecution) → b (`dotnet build --no-restore`), success decided by file inspection, low-memory flags, single-flight, cancellable, timeout setting.
* 🟡 LS sync: `didChangeWatchedFiles` + diagnostics re-pull → verify → Roslyn project re-open → throttled restart (≤ 1/5 min, toast). ⏭ whether Roslyn actually compiles the files in (CallTarget caveat, D16-1).
* 🟡 triggers: open / save-with-changed-signature / persistent false diagnostics; manual action in Code menu, `.xaml` tab menu, Explorer, editor context menu, status-bar menu; `lsp.restoreAndReload`. Power Save respected (auto only). Status-bar progress + failure toast with “Show log”.
* ❌ low process priority (no platform API; Rust note in RUST_NOTES.md).

## P2 Editor fallback
* ✅ filter rules (self-checked); 🟡 wired through the diagnostics store (Problems + markers), status-bar indicator while active.
* 🟡 name completion, member completion (properties/events from catalog/CsIndex, honest note), hover, go-to-definition into XAML; step-aside by `isServerAware`.
* 🟡 Find References from an x:Name in XAML now includes code-behind identifier uses (token match, best effort). ✅ Rename x:Name → code-behind identifiers already existed (X2 `planRename`, preview dialog); unchanged.
* ✅ handler stubs / unrelated codes never touched (check). Methods are not offered after `name.` (catalog has none).

## P3
* ✅ settings (Languages & Frameworks ▸ XAML ▸ Code-behind), actions, `docs/XAML_CODEBEHIND.md`, checklist (all ⏭), DECISIONS D16-1…7.
* 🟡 browser demo: simulated markup compile + demo-server CS0103 rule so the flow can be seen in the preview (not exercised in a browser here).

## Done / partial / missing / known bugs / notes
* **Done:** everything above marked ✅ (pure logic, types, build).
* **Partial:** all UI and service code is compiled but only the pure parts were executed; process spawning, LS notification and escalation are untested.
* **Missing:** process priority; method members after `name.`; label “best-effort” is documentation-only (Monaco has no per-reference label); settings page ordering of the new top-level “Languages & Frameworks” was added to `TOP_LEVEL_ORDER` but not eyeballed.
* **Known risks:** (1) design-time CallTarget item visibility may keep Roslyn from compiling generated files even after notification — the report then shows `serverPickedUp=false`, the fallback stays on; (2) the escalation restart in the demo preview will restart the demo worker once per 5 min if the heuristic cannot clear; (3) `StatusWidget` passes a DOM event to `showContextMenu` (typed via cast).
* **Notes:** diagnostics store gained `registerDiagnosticTransform/getRawDiagnostics/reapplyDiagnostics`; services Output got a third source `projectLoad`.

## Agent 17 — Diagnostics appearance & inspection settings
Environment: no `docs/CLEANUP_REPORT.md` (browser preview possible), but no headless browser could run in the build sandbox (missing system libraries) → UI/Monaco behavior is **compiled and type-checked, pure logic executed with a script, not exercised in a browser** (⏭ verify in preview / on device).
* ✅ **Single marker pipeline** (`markerPipeline.ts`): LSP adapter, XAML host and build markers migrated; `grep setModelMarkers` finds exactly one call site. Stages: source, per-code override, group, severity/tag visibility, per-file highlighting level, de-dup + cap. Debounced, incremental, lazy for detached models. Pure stages executed in a script (✅ override/group/tag stripping/level).
* ✅ Appearance engine: one `<style id="kk-diagnostics-appearance">`, per-category underline style/color/thickness/offset, strikethrough (+ color), text color, background, box, opacity, italic/bold; per-theme colors (dark/light, “Theme default” links); native look generates nothing (CSS generation executed in a script). ⏭ visual check in a real editor.
* ✅ Monaco options: squiggles master (`renderValidationDecorations`), showUnused, showDeprecated, lightbulb, hover delay/sticky, quickSuggestions / parameterHints (only when touched). ⏭ verify.
* ✅ Settings pages (Display with live preview, Sources & Filters, Severity by Code & Groups, Gutter/Ruler/Inline, Presets) registered declaratively (search keywords, per-row reset, modified dot). ⏭ verify layout in the dialog.
* ✅ Overrides table (codes seen from the store + manual add, scope App/Workspace, reset) and groups (Nullable, Unused, Obsolete, Style, Analyzers, XAML, Build; editable code lists; hide/force severity; app/workspace). 🟡 Nullable list is curated from memory of the CS86xx/CS87xx range, not verified against the Roslyn docs.
* ✅ Presets (6 built-in, custom, JSON export/import, reset all).
* ✅ Highlighting level: status-bar widget with counts (post-pipeline), action `editor.setHighlightingLevel`, tab context menu. 🟡 counts in the Problems status item still follow the Problems view (raw by default).
* ✅ Gutter glyphs, hint overview/minimap marks, overview/minimap theme colors, inline messages (off by default, visible lines, ≤200, throttled, off in Power Save). ⏭ verify in editor.
* ✅ .editorconfig writer (pure, CRLF/BOM aware, diff preview, strong warning, LSP restart offer) — executed in a script for LF/CRLF/new file/existing entry. ⏭ verify real server reload on Windows.
* ✅ Lightbulb “Configure ‘CSxxxx’…” via an extra CodeActionProvider. ⏭ verify ordering after server fixes.
* ✅ Problems window option “uses editor filters” + “show hints”; Explorer decorations use the filtered view.
* 🟡 Git conflict source: toggle + owner `git` exist in the pipeline, but the conflict code publishes decorations (no markers) so there is nothing to filter yet.
* ❌ P3: per-file-pattern rules, suppress-in-file/pragma helpers, “Why is this shown?” popover.
* ❌ “Syntax only” keeps no syntax errors (client cannot tell them apart) — documented.
* ✅ `npx tsc --noEmit` and `npm run build` pass. No Rust changes, CI untouched.

**Done:** pipeline, engine, pages, presets, groups/overrides, .editorconfig, highlighting level, docs. **Partial:** Problems status counter, git source. **Missing:** P3 items. **Known risks:** (1) Monaco class names are version-specific (0.58, documented in DIAGNOSTICS_APPEARANCE.md) — re-check on upgrade; (2) a customised underline for hints uses the full marker range (Monaco's native hint is two characters); (3) the panels apply immediately, “Cancel” in the Settings dialog does not revert them. **Notes:** see docs/DIAGNOSTICS_APPEARANCE.md and DECISIONS D17-1…8.


## Agent 18 — Fix inlay hints + CodeLens (improvement series part 1)
| Item | Status |
|---|---|
| Language Features diagnostics (Services ▸ Output ▸ Language Features, action `lsp.showFeatureDiagnostics`, Copy report) | ✅ type-checked, builds · ⏭ look at it on device with Roslyn |
| Inlay hints root cause (stale launch-time settings snapshot answered to `workspace/configuration`) found and fixed | 🟡 verified by reading code + Roslyn source; ⏭ confirm hints appear with Roslyn LS on Windows |
| Inlay settings page (master/mode, params, suppressions, type hints, font/opacity/padding/max length/colors per theme, debounce, visible region, file-size cap, Power Save) + live preview | ✅ built · ⏭ verify colors/opacity vars render in WebView2 |
| “Hide hints on selected line” | ❌ not possible with Monaco (documented) |
| Honest “server has no inlay hints” message (page + status menu/tooltip) | ✅ |
| Basic built-in hints fallback (P2) | 🟡 open documents only, heuristic |
| CodeLens registry + merged Monaco provider + lazy resolve + references/implementations/tests/git contributors | ✅ built · ⏭ verify on Roslyn |
| CodeLens settings page + preview + toggle action `editor.toggleCodeLens` (Ctrl+Alt+Shift+L, all 3 schemes) | ✅ · alignment setting ❌ (not possible), compact = smaller text only |
| WPF lenses: code-behind↔XAML, handler usage, bindings count (P2) | 🟡 implemented with regex scan, helper functions checked in Node; ⏭ verify on a real WPF project |
| WPF lenses inside .xaml files (x:Key usages, ViewModel) | ❌ not done |
| Test lenses (Run/Debug) | 🟡 hidden until Test Explorer registers command handlers (extension point ready) |

## Agent 19 — Fix: debugger data tips, breakpoint visuals, DAP panel (improvement series 2/14)
Environment: no `CLEANUP_REPORT.md` (demo backends kept); no Windows/.NET/browser available → ✅ = type-checked, built, pure logic executed in Node; UI behaviour ⏭ device (see checklist “Agent 19”).
* 🟡 **Data tip rewrite** (`dataTip.ts`, `DataTipHost.tsx`, `TipTree.tsx`, `tipGeometry.ts`): evaluate-then-show, hull safe zone, single close timer, portal, stable identity, tree with keyboard + paging, pin (≤5, draggable, refresh per stop), copy value/expression, Add to Watches, long-string “show more”, native hover suppressed while active, settings `hoverEvaluate/dataTipDelayMs/dataTipCloseDelayMs/dataTipRequireCtrl`. ✅ geometry executed in Node (token/gap/popup/diagonal inside, outside rejected; flip logic). ⏭ everything interactive. Root causes: DECISIONS D19-1 (by code reading, not by live trace).
* 🟡 **Breakpoint visuals** (`bpVisual.ts`, `bpGutter.ts`, CSS): 7 states + execution point, tint, bold line number, ghost, context menu incl. Run to Here, fold-header placement, left glyph lane, size/tint/ghost settings, tooltips with file:line + keymap key + moved-line info. ❌ drag-to-move. ⏭ visual check.
* 🟡 **Unverified-forever**: id → path+line event matching, `hitBreakpointIds`, moved lines (`requestedLine`), `engine.ts` no longer disables the glyph margin. Demo adapter now verifies late (DEMO ONLY). netcoredbg behaviour assumed (D19-5).
* 🟡 **Debug Protocol Log** (`dapLog*.ts`, `DapLogPanel.tsx`, `DapLogDetail.tsx`): everything in the brief except nothing virtual-measured on device; off by default, tab hidden when off. Placeholder “DAP Preview (Demo)” window/action/`DemoPanel`, the plain “DAP trace” tab, and dead `stub.ts`/`PlaceholderToolWindow.tsx` removed.
* ✅ docs/DEBUGGER_UI.md, checklist, decisions D19-1…8. ✅ `tsc --noEmit` and `npm run build` pass.

### Remaining placeholders (audit by grep: placeholder / coming soon / not implemented / not yet / stubs)
* “Integrated terminal” debuggee console (`debug.console = integratedTerminal`): only a warning notification (“not supported yet”) — session.ts / settings.ts.
* No other UI placeholder panels found. (`tw-placeholder` CSS in NotificationsPanel is only the empty-state style; input `placeholder` attributes are normal hints.) The grep ignores files outside `src/` (Rust).

### Done / partial / missing / known bugs / notes for the next agent
* **Done:** see ✅ above. **Partial:** all interactive behaviour is unexercised. **Missing:** breakpoint drag, keymap for Protocol Log, per-line-anchored pins.
* **Known risks:** (1) `ed.getHiddenAreas()` is an internal Monaco method (guarded; if absent, breakpoints inside folds simply are not shown on the header); (2) disabling Monaco hover via `updateOptions` while a tip is pending relies on option merging (`hover.delay/sticky` set by the diagnostics engine are kept); (3) the safe zone uses the popup's live DOM rect, so a popup taller than the viewport scrolls internally.
* **Notes:** the Debug window tab id is `dapLog`; `DebugSession.runToCursor(force, at?)` now accepts a target; `describeBreakpoint(b, muted, session)` moved to `bpVisual.ts`.


## Agent 20 — Local History, Crash Recovery & Code Cleanup (improvement series 3/14)
Environment: no `CLEANUP_REPORT.md` → demo backends kept (a simulated `dotnet format` was added to `platform/web/simDotnet.ts`, labelled demo). No Windows / .NET / browser in the sandbox → ✅ = type-checked, built, **pure logic and the history storage layer executed in Node over MemoryFs** (dedupe, gzip, labels, restore, deletion + recovery, retention, size-cap pruning, hunk revert, selection mapping, report parsing, arg building); UI behaviour is ⏭ device (checklist “Agent 20”).

| Item | Status |
|---|---|
| Local History storage (gzip, hash de-dup, atomic manifest, index, idle queue, retention, 300 MB LRU cap, usage meter, clear) | ✅ executed in Node · ⏭ real disk / WebView2 CompressionStream |
| Triggers: save, first-edit baseline, external change, deletion markers, rename/move, interval mode, before applyWorkspaceEdit / git ops / delete / cleanup / format-on-save / restore | 🟡 wired + type-checked; watcher/Git paths ⏭ device |
| Show History dialog: list, diff (shared DiffView), revert, copy text, put label, checkpoint, compare current/previous | ✅ built · ⏭ look |
| **Apply hunk** (hunk-level revert, undoable for open files) | ✅ logic executed · ⏭ UI |
| Selection history | 🟡 best-effort line mapping through diff hunks (not blame), labelled so in the UI |
| Folder history / Recent Changes / Recover Deleted Files | ✅ built · ⏭ |
| “Git changes” hint in the history dialog | 🟡 shows status of the file from the Git status cache (not `ls-files`) |
| Dirty-buffer journal, `session.lock`, recovery dialog with diff, Recover all/selected/discard, hot exit `remember` | 🟡 built + type-checked; crash simulation ⏭ (checklist). Preview test: type, wait 4 s, File ▸ Recover Unsaved Changes… |
| Close handling (window close → Save/Don’t Save/Cancel, hot exit bypass, lock/journal cleanup); tab/Close All already prompted | 🟡 `platform/tauri/shell.ts` rewritten to use `windowLifecycle.requestExit` · ⏭ device |
| Cleanup dialog (scope/profile/preview/run/undo), profiles editor, default profiles | 🟡 built; dotnet format invocation ⏭ (`--include` path semantics, report file name assumed from docs) |
| Reformat / Optimize Usings via LSP in cleanup | 🟡 open documents only (documented in the dialog) |
| XAML format step | 🟡 uses `formatXaml` directly on disk or through the model; refuses broken XAML |
| Format on save (`format.onSave`: lsp, lsp+usings, dotnetFormatWhitespace) | 🟡 bounded, never blocks the save · ⏭ timing on a weak laptop |
| Keymaps: Rider/VS/VS Code for Show History, Recent Changes, Cleanup | ✅ (CodeLens toggle moved to Ctrl+Alt+Shift+Y to free Ctrl+Alt+Shift+L — D20-9) |
| Settings pages: Local History (+usage meter), Hot Exit & Recovery, Code Cleanup (+profile editor) | ✅ built · ⏭ layout |
| Rust changes | ✅ none (CI untouched) |
| `npx tsc --noEmit`, `npm run build` | ✅ |

**Done:** everything above marked ✅. **Partial:** all interactive behaviour (not exercised in a browser/device), dotnet format on Windows, hot-exit restore ordering vs session restore. **Missing:** XAML refactorings that write files without `applyWorkspaceEdit` are not snapshotted; history of a folder that was moved stays under the old paths; per-line “Apply hunk” in selection mode; history for files > `maxFileKB`; real content hash (not mtime/size) in journal entries; Explorer “Show History” on multiple selected files.
**Known risks:** (1) `dotnet format --include` with relative paths and `--report <dir>` → `format-report.json` per Microsoft docs, not run here; (2) `externalEvents` fires for every watcher batch entry (cheap filter first, work only for known files); (3) `Alt+Shift+H` / `Alt+Shift+C` might clash with user keymaps — the Keymap page shows conflicts; (4) if `CompressionStream` is absent blobs are stored plain (size meter still correct); (5) the Tauri close handler now always `preventDefault()`s and destroys the window itself.
**Notes for the next agent:** all new code is under `features/history|recovery|cleanup` (+ `docs/SAFETY_NET.md`); integration points are `saveService.saveEvents`, `externalChanges.externalEvents`, `historyHooks` (controller.getService, applyWorkspaceEdit, fileOps) and `windowLifecycle`.


## Agent 21 — Test Explorer (xUnit / NUnit / MSTest) (improvement series 4/14)
Environment: no `CLEANUP_REPORT.md` (demo backends kept; the existing simulated `dotnet test` in `platform/web/simDotnet.ts` serves the preview). No Windows / .NET / debugger here → ✅ = `tsc --noEmit` + `npm run build` + pure logic executed in Node (esbuild bundle; TRX via linkedom DOMParser). UI behaviour is ⏭ device.

| Item | Status |
|---|---|
| Static discovery (CsIndex parser `parseCs`): [Fact]/[Theory]/[InlineData]/[MemberData], [Test]/[TestCase]/[TestCaseSource]/[TestFixture], [TestMethod]/[DataTestMethod]/[DataRow]; skip flags; nested classes; Persian identifiers; project detection from package refs | ✅ executed in Node (`tests/selfChecks.ts`) |
| Real discovery `dotnet test --no-build --list-tests` + tolerant parser + merge (static wins location, real list wins existence), cache per project + dll mtime, `-f` for multi-targeting (TFM select on project row) | ✅ parser/merge in Node · ⏭ real dotnet output |
| Filter builders (`=`, `~`, class/namespace, theories, `\|` join, escaping, chunking for the 32k limit) + self-checks | ✅ Node · ⏭ `%2C` comma escaping assumed from docs |
| Run All / Failed / Last / Selected / File / At caret / Project / Namespace / Class; cancel (tree kill); queue (one run at a time, sequential) | 🟡 type-checked, logic by reading · ⏭ device |
| Build first via BuildService (Debug, low-memory flags, Build window, abort on errors), `tests.noBuild` | 🟡 ⏭ |
| TRX parser (DOMParser): outcomes, durations, message, stack, stdout/stderr, theory rows (incl. MSTest InnerResults), FQN rebuilt from TestDefinitions | ✅ Node (linkedom) · ⏭ real TRX of NUnit/MSTest |
| Stack frames → clickable file:line (Windows/posix/localised word) | ✅ Node |
| Persisted results per project (`<appData>/cache/tests/<hash>/state.json`), restored on discovery, caps (64 KB/test, 5000 results), TRX retention | 🟡 ⏭ |
| Debug Test via `VSTEST_HOST_DEBUG=1` → parse “Process Id” → `DebugSession.start(undefined, pid)`; timeout; kill host; honest disabled state (demo / no debugger) | ⏭ **never run** — output format assumed |
| Unit Tests window: toolbar, counters, progress, windowed tree (project/namespace/outcome grouping, outcome filter, search), status icons, durations, theory rows, context menu, details pane (clickable stack), Output tab | ✅ built · ⏭ look |
| CodeLens “▶ Run \| 🐞 Debug” on tests/classes (CodeLens registry), gutter glyph (right lane) with ✓/✗, live re-scan of the open file, failure markers (owner `tests`), editor context-menu actions | ✅ built · ⏭ verify lane/glyph + lens rendering |
| Run configuration type “.NET Tests” (project + raw `--filter`), Run and Debug buttons dispatch to the explorer | 🟡 ⏭ |
| Keymaps (Rider Ctrl+U R/D/L/F, VS Ctrl+R T/Ctrl+T/L/Ctrl+F, VS Code Ctrl+; …), Run menu, status bar “Tests: n ✓ m ✗”, notifications | ✅ registered · ⏭ chord check |
| Settings `tests.*` (19 keys, page Build, Execution, Deployment ▸ Unit Testing) | ✅ |
| Continuous testing (`tests.runOnSave`, off by default, never in Power Save) | 🟡 ⏭ |
| Code coverage (stretch) | ❌ not attempted |
| Demo sample workspace matches the simulated `dotnet test` names | ❌ (static tree shows `Shop.Tests.UnitTest1`, the sim lists `Tests.CalculatorTests.*`; reconciliation keeps both) |

**Done:** everything ✅. **Partial:** all runtime behaviour on real .NET. **Missing:** coverage, inherited test methods from base classes (static scan ignores them; the real list adds them as “real” entries), per-test live outcome for theory rows, multiple test hosts in parallel.
**Known risks:** (1) `Process Id:` text of VSTEST_HOST_DEBUG and attach to `dotnet`/`testhost` through netcoredbg unverified; (2) NUnit/MSTest list bare method names → matched by unique `.name` suffix, ambiguous names attach to every candidate; (3) `~` filters for theories also match methods that share a prefix (`Add` vs `AddMany`); (4) Roslyn’s own test lenses stay hidden (different command ids) so there are no duplicates; (5) the glyph-margin right lane needs Monaco ≥ 0.40.
**Notes for the next agent:** code is in `src/features/tests/*` (module map in DECISIONS D21-1). Entry points: `TestCommands` (commands.ts), `enqueue` (runner.ts). `selfChecks.ts` is wired into `dotnet/dev/selfTests.ts`.

## Agent 23 — Publish Wizard & .resx editor (part 6/14)
Environment: no `docs/CLEANUP_REPORT.md` ⇒ demo backends still exist; a demo `Strings.resx`/`Strings.fa.resx` pair was added to the web preview workspace (`src/demo/resxSamples.ts`, DEMO ONLY). No Windows, no real `dotnet`: nothing below that touches dotnet/PowerShell/WebView2 is verified.
* ✅ verified (Node checks `scripts/resx-publish-checks.ts`, 54 checks; `tsc --noEmit`; `npm run build`): resx parser/edits (entities, Persian, BOM, CRLF, comment add/remove, alphabetical/file order, add+remove identity, culture skeleton), CSV/TSV, key sanitising, Designer text generation, C#/XAML literal scanners, xmlns edit, pubxml read/write incl. format-preserving edit, validation rules, phase heuristics.
* 🟡 implemented, type-checked, **not run in a browser**: grid editor UI (overlay in `GroupView`, windowed grid, culture columns, filters, context menu, CSV/paste), rename-with-preview, reports, Extract to resource (Monaco edits), Publish wizard dialog, Publish tool window.
* ⏭ verify on device: everything in WINDOWS_TEST_CHECKLIST “Agent 23” — `dotnet publish` runs/cancel, restore -r, zip via PowerShell, smoke launch, Designer compiles in a real project, NETSDK id wording, `{x:Static` completion token range (`ctx.mctx.prefix/replace` assumed to cover `res:Strings.He`).
* 🟡 partial: “sort” is view-only (no file reordering); unused-resource scan is textual; Publish presets show indicative sizes only; CsIndex was not extended (see DECISIONS); legacy non-SDK projects: Designer is written but the csproj is left untouched.
* ❌ not done: ClickOnce/MSIX/signing (out of scope), .resx `<metadata>`/`<assembly>` editing, per-cell undo inside the grid (use Local History or the XML view's undo).
* Known bugs / risks: the grid keeps its own in-memory copy while open — external edits of the file while the grid shows it are only picked up on re-open; a dirty XML buffer is used as the source when the grid opens (and stays dirty after a grid write, with a toast); the unused-resources scan reads up to 8 000 files.
* Notes for the next agent: add new custom editors the same way (`features/resx/Overlay.tsx` is rendered by `GroupView`); `features/resx/resxDialogs.tsx` (`confirmBox`) is reused by Publish — move it to `ui/` if a third consumer appears; no src-tauri change was needed.
* Final state (agent 23): `npx tsc --noEmit` clean, `npm run build` ✅, `scripts/resx-publish-checks.ts` 54/54, existing `scripts/msbuild-xml-checks.ts` 47/47 still pass. No browser preview deployment exists in this environment (dist/index.html is the single-file build). Keys: Extract = Ctrl+Alt+Shift+X, resx grid/XML toggle = Ctrl+Alt+Shift+G.

## Agent 25A — Real XAML Preview: the C# companion renderer (XamlPreviewHost) (part 8/14)
Scope: `tools/XamlPreviewHost/` (C#, WPF, 3.4k lines in 24 modules < 400 lines), `docs/XAML_PREVIEW_PROTOCOL.md`, CI step, README-portable. **No TypeScript and no src-tauri change** (editor integration = 25B, which must spawn `tools\xaml-preview\XamlPreviewHost.exe` with `CREATE_NO_WINDOW` and speak the Content-Length protocol already used for LSP).
* ✅ verified here (Linux, .NET SDK 8.0.428, `EnableWindowsTargeting`): host compiles with 0 errors/0 warnings; `dotnet publish -r win-x64 --self-contained false` (the exact CI command) produces exe/dll/runtimeconfig with `rollForward: Major`; framing + JSON round trip; preprocessor/scanner/edit-map logic (uids, event + `x:Class` + `EventSetter` removal, placeholders for unknown types, merged-dictionary lifting, sandbox deny-list, error-line mapping incl. Persian text) in a throw-away harness with stubbed WPF types. `npx tsc --noEmit` clean, `npm run build` ✅ (TS untouched).
* ⏭ verify on device (cannot run WPF here): **everything that executes WPF** — `--selftest` PNG, Window/UserControl/Page/ResourceDictionary/App.xaml rendering, Uid attribute acceptance, parse-time StaticResource lookup via the temporarily merged Application resources, Window content transplant, hit-testing, watchdog/memory guard, phase-2 assembly loading. See WINDOWS_TEST_CHECKLIST “Agent 25A”.
* ✅ implemented: protocol `hello/render/hitTest/shutdown` with framing; newest-wins cancellation per kind; 10 s watchdog (+ exit if the STA is stuck); memory guard (renders / working set → `restart:true`); bounded stderr log; PNG inline vs temp file; `uid → source range` map (ORIGINAL line/col) and element map (≤5 000); error line mapping through an edit map; resource dictionaries (App.xaml + list + merged, cached ≤16, missing → warning, missing StaticResource → dynamic retry); unknown types → placeholders; d: promotion; phase 2 (trusted-only, shadow copies, directory allow-list, design DataContext); `--selftest`.
* 🟡 partial / deliberate deviations: plain `Uid=` is injected instead of `x:Uid` (same property, no `x`-prefix dependency); XamlReader's restrictive mode is NOT used (allow-list rejects Style/Setter/Binding) — a text-level deny-list protects untrusted workspaces instead (not a real sandbox); merged dictionaries are flattened into one private dictionary; the private dictionary is temporarily merged into the host's own `Application.Resources` during parsing (needed for parse-time StaticResource lookup); Window chrome is not drawn.
* ❌ not done: persisting/unloading assemblies (impossible in-process → restart hint instead), BAML-based `pack://application` for the host assembly, per-Visual state manager/animation snapshots, a Windows-side unit-test project (CI stays minimal by design).
* Known risks: see protocol doc §9 (nine unverified WPF assumptions). Biggest: #1 `Uid` attribute inside templates, #2 parse-time resource lookup, #3 Window.Close() of a never-shown window.
* Notes for the next agent (25B): spawn the exe lazily when the preview opens, send `hello` first, then `render` with `xamlText` (buffer), `xamlPath`, `projectDir`, `dpi`, `options.tempDir` (= data\cache) and `pngInlineLimitKb`; debounce edits ≥300 ms (the host also cancels stale renders); honour `restart:true` after showing the result; draw `elements`/`sourceMap` overlays in DIPs×`scale`; map hit-test `chain[0]` → `sourceMap` → editor selection; never send `trusted:true` unless the workspace-trust setting says so; show `warnings` in a collapsible list; stop the process when the preview closes or in Power Save Mode. Final state: `npx tsc --noEmit` clean, `npm run build` ✅ (no browser preview deployment exists).


## Agent 25B — XAML Preview tool window & editor integration (series 9/14)
Docs: `docs/XAML_PREVIEW.md`, decisions D-25B-1…12, checklist section “XAML Preview (25B)”. Code: `src/features/xaml/preview/*` (+ small edits: `GroupView`, `TabStrip`, Explorer `menus.ts`, `StructurePanel`, `ServicesPanel`, `xaml/register.ts`).
* ✅ verified (Node self-check `scripts/xaml-preview-checks.ts`, 16/16 + whole-app `npx tsc --noEmit` clean + `npm run build` ✅): frame codec (byte-wise, UTF-8 Persian, 3 MB body, oversize header/frame), caret→element and point→element maps, latest-wins queue (3 quick renders → 2 reach the host), `restart:true` hint, crash → automatic restart, runtime-missing message/state, protocol mismatch.
* 🟡 partial: host client, tool window, canvas (fit/100/200/custom, Ctrl+wheel, pan, DPI-correct, 4 backgrounds, overlays: hover label / bounds / grid / crosshair), sizes + DPI + orientation + auto size, refresh modes (+ dependency saves), errors list + editor markers, click/Ctrl+click/double-click → source, caret + Structure-hover → preview, Copy image / Save PNG, Split Preview, Services node, settings page + 13 settings, trust-gated assembly loading + “Build then preview”, actions/keymaps/menus. All implemented and type-checked, but **never run against the real WPF host** (no Windows here) — the browser preview only exercises them through the labelled **demo renderer**.
* ⏭ verify on device: host spawn from `tools\xaml-preview`, `DOTNET_DISABLE_GUI_ERRORS` behaviour, runtime-missing wording from the real apphost, render of Window/UserControl, edit→refresh timing, click-to-source accuracy (±1 column), error line mapping, resource dictionary re-render, assembly loading + trust prompt, Services working-set numbers (assumes `SystemService.memory().childBytes` is keyed by the host PID), memory after 100 renders, Power Save behaviour, clipboard image write in the WebView2.
* ❌ not done: preview as a real editor *tab* (see D-25B-8), re-render when a dictionary changes on disk outside the editor (D-25B-10), snapshot of the element tree in Structure (only hover/caret sync), Rust changes (none needed).
* Known bugs / risks: `uid`s repeated by templates map to the first source occurrence; click-to-source on an “Out of date” picture uses the buffer positions of the last render; the demo renderer is approximate; with two editor groups both showing a split pane the controller follows the focused group's active XAML tab.
* Notes for the next agent: add overlays in `Canvas.tsx` (keep them in CSS px = DIP × `k`); new host messages go through `PreviewHostClient.request`; keep the rule “nothing runs while hidden” (everything is attached in `PreviewController.start/stop`).

## Agent 26 — Postfix templates, Bookmarks & MVVM refactorings (part 10/14)
* ✅ Postfix: scanner, lexer, snippet builder, kind heuristics, 26 built-ins, user templates (validation, import/export, reset), settings page with live examples, self-tests (43 checks pass under node). ⏭ Monaco completion behaviour on device.
* ✅ Bookmarks: store + persistence, gutter (right lane, number badges), actions/keymaps/menus, tool window (file/list grouping, filter, inline edit, drag, delete all), Search Everywhere provider, rename hooks. ⏭ gutter rendering, chords, DnD on device. 🟡 explorer file-level entry is an action only; external renames not tracked; deleting a line moves the mark down.
* ✅ MVVM: implement INPC, auto ↔ INPC property, property ↔ [ObservableProperty] (with NotifyPropertyChangedFor, partial, usings, package prompt), [RelayCommand] / ICommand + RelayCommand.cs, ObservableCollection property, add partial (48 checks pass under node). ⏭ lightbulb/Refactor This, package install and file creation on device. 🟡 type knowledge is single-file.
* `tsc --noEmit` ✅, `npm run build` ✅. Docs: `POSTFIX.md`, `MVVM_REFACTORINGS.md`, `BOOKMARKS.md`, Windows checklist section 26.


## Agent 28 — Visual .editorconfig editor, WPF Asset Browser, Dependency graph & vulnerabilities (part 12/14)
Environment: no `docs/CLEANUP_REPORT.md` ⇒ demo backends exist but were not extended; no Windows, no .NET SDK here. Details: `docs/EDITORCONFIG_ASSETS_DEPS.md`, decisions D28-1…10, checklist “Agent 28”.
* ✅ verified (Node self-check `scripts/ec-assets-deps-checks.ts`, 56 checks; `npx tsc --noEmit`; `npm run build`): minimal-diff .editorconfig edits (value-in-place, inline comments, BOM/CRLF/LF, insert/remove, root, section add/rename/delete/duplicate/move/merge, Persian comments), naming-rule round trip + validation, all four presets valid + idempotent, validator rules, catalog integrity, Tarjan cycles, layering, barycenter crossing removal, `dotnet list package` JSON parser (against the documented shape), version compare, failure explanations, image header dimensions (PNG/GIF).
* 🟡 implemented and type-checked, **not run in a browser**: Visual editor UI (overlay, pages, option rows, naming/analyzer pages, dialogs), Assets window (virtual list, thumbnails, build-action dialog, rename/delete/usages, drag & drop, hover), Dependencies window (SVG view, pan/zoom, export, packages/health tables), settings (`editorconfig.*`, `assets.*`, `dependencies.*`), actions/menus/keymaps (Ctrl+Alt+Shift+E / A / D in all three schemes).
* ⏭ verify on device: everything in WINDOWS_TEST_CHECKLIST “Agent 28” — especially (a) Roslyn reload after saving .editorconfig, (b) the `None Remove` + `Resource Include` pair compiling and pack URIs at runtime, (c) the real `dotnet list package --format json` shape of the installed SDK, (d) `createImageBitmap` resize/ICO/WebP/SVG decoding in WebView2, (e) drag & drop of rows over Monaco in WebView2, (f) Monaco hover rendering of `data:` images.
* ❌ not done: Explorer icon thumbnails (setting is a labelled placeholder), font glyph preview, per-line .editorconfig markers in the Raw editor (validation is shown in the visual editor only), pre-release/CPM-specific “Consolidate” into `Directory.Packages.props` beyond what `NuGetService.update` already does, NuGet audit sources/`NuGetAudit` MSBuild properties UI, wiring `dependencies` results into the Problems window.
* Known risks: (1) the catalog defaults are “documented IDE defaults” from memory of Microsoft docs; an incorrect default would only show a wrong badge (never written except in the “Microsoft defaults” preset); (2) `dotnet_style_operator_placement_when_wrapping` etc. have no severity by design; (3) the visual editor edits the first section with a given glob when duplicate globs exist (a validation warning explains); (4) Monaco may handle a file drop before our capture listener in some WebView2 builds; (5) hover `data:` previews depend on the Markdown renderer allowing `data:image`.
* Notes for the next agent: add catalog entries only for keys you can cite; `ecModel.ts` is the only place that edits .editorconfig text; `buildAction.ts#applyBuildAction` is the single csproj edit for assets; `depModel.graphToSvgBody` is shared by view and export.

## Agent 24 — Hot Reload (`dotnet watch`) & WPF Binding Errors Panel (part 7/14)
Environment: no `docs/CLEANUP_REPORT.md` ⇒ demo backends exist (extended with a labeled `simWatch`); no Windows, no .NET SDK. Details: `docs/HOT_RELOAD.md`, `docs/BINDING_ERRORS.md`, decisions D24-1…13, checklist “Agent 24”.
* ✅ Hot Reload run mode by design: config option + action `run.hotReload` + run-widget item, `dotnet watch run` command builder (flags in one table), state machine from output, status bar widget + Run tab chip, apply/restart/answer actions, autosave-after-delay / manual / onSave triggers, XAML behavior detection + setting, disabled while debugging, tree-kill cleanup, compile errors → Build/Problems/markers. 21 self-checks pass under node.
* ✅ Binding errors: tolerant parser (32 self-checks pass), run + debug taps, grouped/deduped store with ring buffer, lazy panel (filters, sessions, raw view, explanations, actions incl. Create property, Ignore pattern), status badge, toast/auto-open, helper code action (planner 10 checks, preview, history snapshot, lightbulb), linker with High/Medium/Low confidence.
* 🟡 `dotnet watch` strings/flags are from documentation, not from a real run. 🟡 Linker quality depends on the XAML project service index. 🟡 Converter “source line” opens the converter type declaration (the message has no line).
* ⏭ On device: everything in checklist “Agent 24” (strings, XAML behavior, stdin answers, ConsoleTraceListener in WinExe, DAP forwarding).
* ❌ Not done: per-binding `Name` filtering UI, exporting the list, linking for `MultiBinding` children / Setter-based bindings (only attribute bindings are matched).
* `tsc --noEmit` ✅, `npm run build` ✅.


## Agent 29 — Generated Sources, Entity Framework Tools & Live Performance Monitor (part 13/14)
Environment: no `docs/CLEANUP_REPORT.md` ⇒ demo backends exist (extended with a labelled `simEf`); no Windows, no .NET SDK, no Rust toolchain (`cargo check` not possible). Details: `docs/GENERATED_SOURCES.md`, `docs/EF_TOOLS.md`, `docs/PERFORMANCE_MONITOR.md`, decisions D29-1…D29-14, checklist “Agent 29”.
* ✅ Generated node (lazy, read-only, grouped), read-only editor + banner, restricted menu, throttled refresh after builds, emit-generated-files toggle through the format-preserving MSBuild editor with preview (6 self-checks pass under node), “Show generated code for this class”.
* 🟡 Language-server source-generated documents: request/scheme are assumed (profile strings in `generated/serverDocs.ts`), unverified.
* ✅ EF window: detection, DbContext discovery, tool provisioning (portable / manifest), migrations list (JSON probe + text fallback), Add / Remove / Update / Script / Drop (double confirm) / Info / Optimize / Bundle / Scaffold wizard, ANSI log with cancel, guidance with fix buttons, Local History snapshot before file changes, secrets masked (9 self-checks pass). 🟡 CLI option names come from documentation.
* ✅ Performance window: sampler (tree CPU / working set / private bytes), canvas charts with hover, pause, CSV, bounded and hidden-safe. 🟡 Threads: not reported by the Rust side (n/a). ⏭ CPU accuracy, private-bytes meaning.
* 🟡 dotnet-counters: three output modes with runtime probe, tolerant parser (6 self-checks pass); flags/format unverified.
* 🟡 Rust: one new command `system_process_stats` (additive; not compiled here — see RUST_NOTES).
* ⏭ On device: everything in checklist “Agent 29”.
* ❌ Not done: per-thread counts, memory snapshots (by design), EF “applied/pending” from the database without the tool, a Generated node for solution-level `Directory.Build` output paths.
* `tsc --noEmit` ✅, `npm run build` ✅.


## Agent 11 — C# editing intelligence & Rider-style productivity
Honest status. "(emu)" = verified against `tools/e2e/fakeRoslyn.ts` (Roslyn protocol emulation) in real Monaco; real-Roslyn retest is ⏭ (TAURI_HANDOFF ▸ Agent 11). Full table: docs/EDITOR_INTELLIGENCE_PLAN.md.
- ✅ (emu) **P0 override completion** — `override ons` → OnStartup inserts the full method via Enter, Tab and mouse, with and without the resolve result being ready. Evidence: `scripts/editor-intel-e2e.mjs` (exact document text + caret, `base.OnStartup(e);` exactly once, single Ctrl+Z restores `override ons` on the resolved path).
- ✅ (emu) Auto parentheses (params → `(|)`, none/optional-only → `()|`, overloads, existing `(` reused), auto semicolon only for standalone statements, generic `<>` for types and non-inferable generic methods; settings switches stop each feature (E2E).
- ✅ Smart Enter (6 E2E + undo + setting off, 18 unit), delimiter completion incl. `<>` (E2E), 7 settings (live).
- ✅ (emu) Format on `;` wiring (edit applied, caret kept, 1 request, none in for-header/string/paste/disabled). ⏭ real Roslyn formatting.
- ⚠ Smart indentation, popup behaviour, signature help trigger, smart backspace/undo (fallback path not atomic), import dedupe (unit only).
- Verification: `tsc --noEmit` clean (baseline error in orphan `testsService.ts` fixed) · `npm run build` OK · `editor-intel-checks.ts` 105/105 · `editor-intel-e2e.mjs` 91/91 · production bundle boots in headless Chromium with 0 console errors, demo `Program.cs` opens and typing `new List<` pairs `<>` in the real app build. Not verified in-app: light theme visuals, Smart Enter via the full app shell (covered by the harness only).


## WPF roadmap W1 — reliable XAML typing (tag-pair rename, auto-close, smart typing) + typing simulator
- ✅ `linkedEditing` was never enabled (Monaco default off) → now on for XAML models only; native alone is insufficient (provider debounce, null mid-rename) → `TagPairSync` fallback (`xaml/tagSync.ts`) incl. empty-name memory.
- ✅ Auto-close moved from a focus/`setTimeout` hack to `watchTyping` (microtask, selection-matched editor, multi-cursor, one undo step) driven by the pure planner `service/typing.ts`: `>`, `</`, new `/`→`/>`, `=`→`=""`, `{` suggest, align attributes on Enter; 7 new settings.
- ✅ Typing simulator + 4999 headless checks (`scripts/xaml-typing-checks.ts`), real-Monaco dev route `#/dev/xaml-typing` (32 cases pass in headless Chromium), all-suite runner `scripts/run-wpf-roadmap-checks.mjs`. See `docs/wpf-roadmap/HANDOFF-W1.md`, `docs/XAML_TYPING.md`.
- ⏭ WebView2/Windows run (checklist "WPF roadmap W1").

## WPF roadmap W2 — XAML language core (modern WPF syntax)
Grid string shorthand (`ColumnDefinitions="*,Auto"`, .NET 10) end to end (completion per token, hover, diagnostics `xaml.gridShorthand*`, both-form grid index checks, convert/expand refactorings, snippets, `xaml.preferGridShorthand`); attached properties are filtered by the dotnet/wpf getter rules (`service/attached.ts`); `<Owner.|` completion, TargetType propagation through triggers/templates/BasedOn, read-only DPs for triggers, `d:`/`mc:` suggestions; per-type common sets + grouped attribute list; TFM gating (`service/wpfVersion.ts`, `xaml.featureNeedsNet<N>`); ThemeMode/Fluent/accent colours; 40 new catalog types; reflection dump emits `attachedFor/readOnlyDP/obsolete`. 306 new headless assertions (`scripts/xaml-w2-checks.ts`). Details: `docs/wpf-roadmap/HANDOFF-W2.md`.


## WPF roadmap W3 — real-WPF preview engine
Host runs on the newest installed Desktop Runtime (`RollForward=LatestMajor` + `DOTNET_ROLL_FORWARD`), TFM-driven runtime card and "older than the project" banner, `listFonts` + font provider + `xaml.fontNotInstalled` hint + font hover, project/pack font folders (pack-URI comma bug fixed), per-user font fallback, Grid shorthand polyfill for WPF < 10, ThemeMode → Fluent merge, protocol v2 (sessions, priority, cancel, closeSession, error detail), Preview Diagnostics (dialog, action, `--diagnostics`), CI `ci-check.yml`, 155 Linux xunit tests + 79 TS assertions. Details and the UNVERIFIED list: `docs/wpf-roadmap/HANDOFF-W3.md`.


## WPF roadmap W4 — per-document preview sessions
The global `usePreview` store / `previewController` singleton are replaced by a session registry + `SessionManager` (one session per XAML file: picture, selection, zoom/pan, size, theme/flow/culture, isolate; ref-counted split/tool views, suspend/resume, rename/close handling, one-in-flight scheduler with active-first + aging, dependency invalidation, crash restart of visible sessions only), per-file persisted view settings (workspace-scoped, LRU 200, sanitised), an image budget (live/cold/gone, 48 MB decoded cap, URL revocation), `Code | Split | Design` per tab (side/stacked), breadcrumb + zoom-to + isolate element, flow/culture/theme switches (host capability `viewOverrides`, C# + 17 unit tests), keyboard/context menu, grouped errors with copyable report. Verified headless: `scripts/xaml-preview-sessions-checks.ts` (124 assertions, incl. 100 open/close cycles with 0 leaked timers/URLs/listeners and 4096² cap test); `dotnet test` 172 pass; `tsc` 0 errors. `npm run build` could not finish in the W4 sandbox (transform stage OK, render stage OOM — the unmodified W3 baseline fails the same way; see HANDOFF-W4). UNVERIFIED: all React UI on Windows/browser, C# view overrides on real WPF. Not done: inspector, margin overlays, design→source edits. See `docs/wpf-roadmap/HANDOFF-W4.md`.

## WPF roadmap W5 (final)
C# 14/15 tolerant declaration index (union/closed/extension blocks/field/with), Monarch keywords, LangVersion 14/15; Rider-class XAML inspections (`xaml.inspections.*`) with Alt+Enter fixes and intentions (virtualization killers, redundant attributes/containers, duplicate Name/Setter, BasedOn cycles, unused resources, Click→Command, Create command, binding intentions); SDK/runtime parsers (`features/dotnet/sdkRuntime.ts`); perf budget + duplicate-id scripts; acceptance pack. See `docs/wpf-roadmap/HANDOFF-W5.md`.

## Plugin platform — Agent 02 (core)
Plugin host, `.kplugin` packaging (fflate), storage with crash repair, lifecycle/activation/dependencies/error budget, Tier A/B/C runtimes (Tier C = sandboxed blob worker over RPC), dynamic language registry + live re-detection, Monaco bridge, API v1 docs. 496 unit tests. No UI yet (Agent 03). Details: `docs/history/plugin-program/HANDOFF.md`.

## Plugin platform — Agent 03 (Plugin Manager UI)
Settings ▸ Plugins (installed list with query language, detail pane, install review, uninstall/disable with dependents, runtime log), commands/menu/status widget, safe Markdown renderer with XSS corpus, catalog seam + Marketplace/Updates UI (tested with a fake source), sample `.kplugin` packages + generator script.


## Plugin platform — Agent 04 (built-in feature migration)
18 features (spell, postfix, mvvm, bindingErrors, hotreload, history, cleanup, resx, publish, editorconfig, assets, dependencies, decompile, generated, ef, performance, externalTools, scratch) are now built-in plugins with icon + README; registries are disposable; golden snapshot of `main` proves equivalence (`tests/registries.golden.test.ts`). Deferred: git, terminal, run, debug, nuget, tests, xaml, bookmarks, inlay, codelens (`docs/plugins/MIGRATION.md`).

## Plugin platform — Agent 05 (Marketplace, install pipeline, SDK)
Registry client (ETag/TTL/backoff/shards/local folders/bundled snapshot), Persian-aware search (< 15 ms @ 5 000 entries), secure install/update/rollback pipeline with fault-injection tests, update checks (manual + ≤ 1×/24 h), file-type recommendations, developer commands, `kplugin` CLI + 4 templates, SDK typings + schemas, registry workflow, released sample plugin (`plugin-sample-v1`). ≈ 215 new tests.

## Plugin platform — Agent 06 (GLSL engine front-end)
Pure-TS engine `src/plugins/builtin/glsl/engine/` (lexer with exact trivia round-trip, preprocessor with macros/conditionals/includes/source map, error-tolerant parser, binder) + 53 valid / 92 invalid fixtures + 1 513 tests (glslang oracle included). Not wired into the app yet (Agent 08). See `docs/plugins/glsl/ENGINE.md`.

## Plugin platform — Agent 08 (GLSL editor integration)
Built-in plugin `kekenik.glsl-shader-tools` is live: highlighting, worker-hosted analysis, all editor providers, diagnostics and Problems, status-bar target, shader programs, settings, templates. Acceptance runs in headless Monaco; nothing was tried on Windows. See `docs/plugins/glsl/EDITOR.md`.

## Plugin program, Agent 09
Khronos toolchain (provisioning, glslang validation, SPIR-V tools), Shader Tools and Shader Preview tool windows. Not run on Windows or a GPU.

## Agent 11 — final cleanup
* Removed the browser demo, dev pages and smoke scripts; checks moved to `tests/`; merged the plugin program into `main`. Details: `docs/history/plugin-program/HANDOFF.md`.

## Agent 11 (continuation) — leftovers and merge
- ✅ Removed remaining demo/self-check references (plugin READMEs, docs, comments, CSS); PR #3 merged into `main` (`e24bb6d`), CI and portable build green.
- 🟡 The cleaned build has not been run on Windows by an agent.

## Kekenik Profiler — Agent 04 (runtime events)
- ✅ Host queries for GC, allocations (estimates), exceptions, locks, threads/pool starvation, startup, counters, UI freezes (Suspected) and the master timeline; TypeScript wrappers. No UI yet.
- ✅ Known-answer tests on Linux and on the Windows CI runner (real WPF freeze 805 ms for an 800 ms sleep; healthy variant: none).
- 🟡 Idle host ~100 MB (budget 60). ⏭ Not run on a real Windows desktop. Details: `docs/profiler/HANDOFF-04.md`.

## Kekenik Profiler — Agent 05 (heap snapshots)
- ✅ Snapshots of a running .NET app (PSS on Windows, dump elsewhere), `.kheap` graph format, type table, instances, fields, type-level diff and growth trend. No UI yet.
- ✅ Known answers on Linux and Windows CI (exactly 10 000 objects, diff +1 000; 181/181 on Windows incl. a WPF leak). Linux CI is flaky in older CPU tests.
- 🟡 2 M objects: host peak 190 MB (Linux). ⏭ Not run on a real Windows desktop. Details: `docs/profiler/HANDOFF-05.md`.

## Kekenik Profiler — Agent 06 (retention paths and leak analysis)
- ✅ Root paths with plain-language steps, dominator tree and retained sizes, leak candidates across snapshots, 11 Suspected rules. No UI yet.
- ✅ Known answers on Linux (.NET 8/10): exact retained size of a 10 000-item list; 2 M objects: host peak 339 MB, each query < 0.3 s.
- ⏭ Not run on a real Windows desktop. Details: `docs/profiler/HANDOFF-06.md`.

## Kekenik Profiler — Agent 08 (CPU views)
- ✅ CPU page: Hot spots, Call tree, Flame graph (own canvas renderer), Callers & callees, Threads, one-sentence takeaway, Explain drawer, coach marks, Compare two recordings (`cpu.diff`, C# + tests).
- ✅ Pure logic and jsdom smoke tests (50 000 rows -> only a window mounted); C# xUnit for `cpu.diff` and flame categories. Docs: `docs/profiler/UI_CPU.md`.
- ⏭ Not seen on a real screen; PNG/SVG download untested in the WebView. Details: `docs/profiler/HANDOFF-08.md`.

## Kekenik Profiler — Agent 09 (Memory, GC, Events, UI Freezes, master timeline)
- ✅ Memory page (snapshots, types, compare, instances, retention paths, retained size, leak assistant), GC page, Events page (exceptions, locks, thread pool, startup, log), UI Freezes page, multi-lane master timeline with brush/zoom/markers.
- ✅ 65 new unit/jsdom tests (bounded DOM for 50 000 rows, state machine, timeline maths); Windows e2e added for AllocCount + StaticEventLeak. Docs: `docs/profiler/UI_MEMORY_RUNTIME.md`.
- ⏭ Not seen on a real screen; e2e runs first in CI. Details: `docs/profiler/HANDOFF-09.md`.

## Kekenik Profiler — Agent 11 (Deep IDE integration)
- ✅ Editor heat bars + hover card + stale note, CodeLens `profiler`, Explorer/tab badges, findings in Problems (never build errors, off the status-bar counters by default), editor actions (Ctrl+Alt+Shift+R), Run banner, status gauge, Source Resolution Service (37 cases), Settings page with clean-up. Docs: `docs/profiler/IDE_INTEGRATION.md`.
- ✅ 359 profiler/registry tests green in the sandbox incl. decoration-churn, 100-cycle leak and plugin-disable tests; Windows e2e extended (HotA → fixture file/line) and runs first in CI.
- ⏭ Not seen on a real screen; binding-error timeline markers and line-level heat not done. Details: `docs/profiler/HANDOFF-11.md`.

## Profiler, agent 12 (polish and onboarding)
- Insights page, first-run tour, tips, Learn drawer, shortcut list, Release helper, Welcome card.
- Profiler Playground sample (WPF); Windows CI asserts the expected finding for each scenario.
- Contrast audit covers `--prof-*`; details in `docs/profiler/POLISH_REPORT.md` and `HANDOFF-12.md`.

## Profiler, agent 14 (final review, 0.2.0)
- One health score (Overview = Insights engine), wording and ignore-rule fixes, flaky WPF assertion replaced, version 0.2.0, release notes.
- Review table: `docs/profiler/FINAL_REVIEW.md`. ⏭ Nothing has been used by hand on a Windows desktop.
- Released **v0.2.0** (merge `81f3ea6`, release run 51974517476). ⏭ Not yet started by a person on Windows.
