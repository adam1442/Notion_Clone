# DECISIONS (append-only)

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

Each entry: decision → one-paragraph justification.


## D1 — Next.js (App Router) hosts a client-only SPA instead of Vite
The sandbox contract (build, `/api/health`, preview server) is Next.js-based, so the IDE is mounted from `src/app/page.tsx` through a `'use client'` wrapper (`IdeRoot`) that loads `App` with `dynamic(..., { ssr: false })`. All source files keep the layout requested in the brief (`src/app`, `src/platform`, `src/shell`, …); `src/main.tsx` is replaced by `src/app/IdeRoot.tsx`. The app never server-renders (it needs `window`, `localStorage`), so there is no hydration cost and the page is statically prerendered as an empty canvas-colored shell. For Tauri (agent 9) the frontend can be produced with `output: 'export'` (the `/api/health` route is a sandbox-only concern and can be excluded in that build). No code imports `next/*` outside `layout.tsx`, `page.tsx`, `IdeRoot.tsx`, so moving to Vite later is mechanical.

## D2 — Plain CSS + variables; Tailwind removed from PostCSS
The brief forbids Tailwind/CSS-in-JS. The template's Tailwind PostCSS plugin was disabled (`postcss.config.mjs` has no plugins) so its preflight cannot fight the hand-written Islands styles. The packages remain in `package.json` (we may not edit it by hand) but are unused.

## D3 — Fonts are copied into `public/fonts` and declared with `@font-face`
Only the latin subset of Inter and JetBrains Mono (400/500/700) and the arabic subset of Vazirmatn are shipped. Importing the fontsource CSS would register every subset (cyrillic, greek, vietnamese…); copying the three-five woff2 files keeps the bundle small and works identically under Tauri's asset protocol. `Vazirmatn Variable` is a fallback after Inter/JetBrains Mono so Persian glyphs are picked per-character, and its `unicode-range` includes ZWNJ/ZWJ.

## D4 — Platform paths: absolute, forward-slash, upper-case drive letter
One canonical string form in TypeScript; case-insensitivity is applied only via `normalizeKey()` (lower-case for Windows paths, NFC normalised) so Persian file names compare correctly regardless of Unicode composition. File URIs percent-encode every non-ASCII byte and keep the drive colon (`file:///C:/…`).

## D5 — `getPlatform()` is async; `platformReady` / `platform()` bridge it to sync code
Choosing Tauri vs web requires a dynamic import, so creation is async. The shell renders first with default state; stores hydrate after `platformReady` resolves. `platform()` (sync, throws before boot) is for event handlers; `platformReady` (promise) is for effects.

## D6 — Tool windows mount only when visible, bodies are `React.lazy`
Hidden tool windows cost zero DOM/JS on weak machines. One tool window is visible per anchor (Rider's "Dock Pinned" default). The lazy component is cached per id so re-opening is instant.

## D7 — Left stripe hosts bottom-anchored windows in its lower group
Matches Rider's new UI: bottom tool windows (Terminal, Run, Problems…) are reached from the lower part of the left stripe; the right stripe holds right-anchored windows.

## D8 — Tooltips use `data-tooltip` attributes and one shared host
A single `pointerover` listener + one tooltip element instead of a React component per control: no per-button state, no portal churn, 500 ms delay in one place.

## D9 — ContextMenu is store-driven and imperative
`showContextMenu(event, items)` writes to a tiny zustand store; `ContextMenuHost` (mounted once) renders recursive `MenuPanel`s. Any code (stores, services, non-React handlers) can open a menu; there is never more than one menu tree in the DOM. Keyboard events are stopped at the panel so global hotkeys never fire while a menu is open.

## D10 — VirtualTree uses `aria-activedescendant` + a focusable container instead of per-row roving tabindex
With windowing the focused row can be unmounted while scrolled away; a per-row `tabindex` would drop focus. The container keeps DOM focus, the focused row id is exposed through `aria-activedescendant`, giving the same screen-reader behaviour and keyboard model (Arrows/Home/End/PageUp/PageDown, Left/Right expand-collapse and parent jump, Enter, Space, Ctrl+A, Shift-range, Ctrl-toggle, type-ahead).

## D11 — Hotkeys match `KeyboardEvent.code`, not `key`
Shortcuts keep working when the OS layout is Persian/Arabic (where `key` is a Persian letter). Chords (`Ctrl+K Ctrl+C`) use a 1.5 s timeout. Plain keys / Shift-only combos are ignored while typing in inputs.

## D12 — Persistence is debounced and non-blocking
`persistStore` loads once after the platform is ready, then saves a JSON diff (debounced 300 ms). The first paint always uses defaults (no flash for theme thanks to a tiny inline script that reads `kekenik:settings`).

## D13 — Icons: lucide for generic UI, hand-drawn SVG sprite for files/projects/symbols
One hidden `<svg>` of `<symbol>`s (`SpriteSheet`) + `<use>`; zero per-icon component cost in trees with thousands of rows.


## D14 — The sandbox builds with Vite (single-file); the Next host from D1 was dropped
The delivered zip was a Next.js host, but this environment runs `vite build` and serves one `dist/index.html` (vite-plugin-singlefile). The foundation sources were ported unchanged (`src/main.tsx` replaces `IdeRoot/page/layout`, `/api/health` and the Postgres scaffolding were removed, the theme-boot script moved into `index.html`). Fonts moved to `src/assets/fonts` and are referenced via CSS `url()` so they inline; `tsconfig` lib/target raised to ES2022 (`replaceAll`). Consequence: all dynamic imports are inlined into one script, so Monaco is *evaluated* eagerly in the shipped file; the lazy architecture (dynamic `import()`, skeleton, separate chunks) is real and was measured with a temporary multi-chunk build.

## D15 — Slim Monaco: generated core, one worker, Monarch-only languages
Monaco 0.58 has no `edcore.main`. `monaco/core.ts` is generated from `esm/vs/editor/editor.main.js` minus: css/html/json/ts language features (their workers), the LSP client, command palette/help quick access, color picker, codelens, GPU actions, inline completions, section headers, drop-into-editor, structural diff and the stock go-to-line quick access (replaced by our popup). Imports use relative `node_modules` paths because the package `exports` only expose `.js`. Only `editor.worker` is registered via `?worker&inline` (blob, required by the single-file output); each extra worker would cost tens of MB. Languages come from the lazy stock Monarch definitions (`xml markdown yaml ini powershell bat shell sql html css javascript typescript dockerfile`) plus our own (`csharp razor json sln editorconfig gitignore`). `EditorService` is the only creator/disposer of models; Monaco is imported only in `monaco/loader.ts` (+ type-only imports).

## D16 — Semantic token → theme recipe (verified against Monaco's `TokenTheme._match`)
Monaco resolves a semantic token by matching the string `type.mod1.mod2…` (modifiers in **legend order**) against the theme `rules` with ordinary dot-prefix matching; a more specific rule without `foreground` inherits the parent's color, and unknown extra modifiers are ignored; there are no wildcards. Therefore (a) the legend is `SEMANTIC_LEGEND` with modifiers ordered `deprecated, static, abstract, async, readonly` so the styled ones come first, (b) themes generate for every non-keyword type the rules `T`, `T.static` (italic), `T.deprecated` (strikethrough), `T.deprecated.static`, (c) the editor option `'semanticHighlighting.enabled': true` is set (the theme flag alone is not enough in standalone; `StandaloneTheme.semanticHighlighting` defaults to false). Experiment: `method.static.deprecated`→italic+strike, `method.async.deprecated`→no strike (as predicted). Agent 3 must emit modifier bits using `semanticModifierBits`.

## D17 — Default editor options for weak machines
`minimap` off (extra canvas render), `smoothScrolling` off and `cursorSmoothCaretAnimation: 'off'` (animation frames), `renderWhitespace: 'selection'`, `occurrencesHighlight: 'singleFile'` (no cross-model work), `bracketPairColorization` on (cheap) but `guides.bracketPairs` off, `codeLens` off, `stickyScroll` on, `folding` on, **`automaticLayout: false`** (it polls; we use a `ResizeObserver` per group host and splitter-driven container resizes), `accessibilitySupport: 'off'` (skips screen-reader probing), `contextmenu: false` (our `ContextMenu` + registry in `monaco/editorMenu.ts`), `fixedOverflowWidgets: true` (widgets are not clipped by `contain: paint` islands), `scrollBeyondLastLine: true` (Rider-like), `maxTokenizationLineLength: 10000`, `colorDecorators: false`.

## D18 — Model lifecycle
Tabs ref-count documents: a closed tab schedules disposal after 10 s unless another tab/group uses it or it is dirty. At most `editor.maxLiveModels` (40) models stay loaded; the least-recently-used clean, non-visible ones are unloaded (their tab stays; activation reloads). View states live in an LRU of 100 (full Monaco view state, folding included) and a cheap `{line,column,scrollTop}` form is persisted with the session.

## D19 — Large-file mode
Thresholds are settings (2 MB / 20 MB). Large: no folding, bracket colorization, occurrences highlight, word suggestions, minimap, sticky scroll, links, semantic tokens (global option, see PROGRESS caveat) and a banner. Huge: also read-only, plaintext language and the “File is too large to edit” banner. Indentation detection is skipped for large files.

## D20 — Persian / RTL
`disableMonospaceOptimizations` is switched per editor from a cached per-model Arabic-script flag (setting Auto/Always/Never): the monospace fast path misplaces carets when Vazirmatn fallback glyphs have other advances. `unicodeHighlight` warnings are off (ZWNJ is legitimate). `wordSeparators` = Monaco defaults + `،؛؟«»٪٬٫`; the C# `wordPattern` treats every non-separator (incl. Persian letters, ZWNJ) as a word char. Bidi: the default is browser bidi with LTR lines; the optional “LTR (isolated)” mode sets `unicode-bidi: isolate` on token spans (`.view-line > span > span`) so punctuation next to Persian strings is not reordered across tokens (`plaintext` was rejected: it right-aligns/reorders whole code lines). ZWNJ/ZWJ/RLM/LRM markers are decorations (`box-shadow`, zero layout width) computed for visible lines only. Monaco's find widget cannot be extended with a “variants” toggle, so two actions are provided: *Normalize Arabic characters in selection* and *Find with Persian Variants* (seeds a regex `[کك]`, `[یيى]`, digit classes).

## D21 — Encodings
BOM → UTF-16-without-BOM heuristic → strict UTF-8 (`fatal`) → Windows-1256. Encoding/BOM/EOL are kept per document and written back unchanged. Single-byte code pages are encoded with a reverse table built once from `TextDecoder` (bytes 0–255); unmappable characters become `?` with a warning. Status bar: Reload in encoding / Save with encoding / Write BOM.

## D22 — EditorConfig
Own small resolver (glob → regex: `* ** ? [seq] {a,b} {n..m}`), walks up to `root = true`, caches parsed files per directory, invalidated by the FS watcher. `end_of_line` is only used for new/empty files (existing files keep their EOL, Rider behaviour).

## D23 — Save, dirty tracking, external changes
Dirty = `model.getAlternativeVersionId() !== savedVersion` (undo back to the saved state clears it). Trim/final-newline edits are normal undoable edits applied before encoding; writes are atomic. Own writes are ignored by comparing the stat mtime with the stored one. Clean + changed on disk → silent reload through a full-range edit (undo history kept); dirty → banner.

## D24 — Groups
A binary layout tree (max 4 leaves, ratio per split) in a zustand store; one Monaco instance per group. Tab/group state is persisted (`editor.session`) with debounce.

## D25 — C# grammar scope
Lexical heuristics only (no regex lookbehind in Monarch). They are deliberately conservative so Roslyn semantic tokens (agent 3) can override them with the same theme colors.

## D26 — Settings storage
Settings are overrides in `useSettings().values['editor.*']`; defaults/validation live in `editorSettings.ts` (`EDITOR_SETTING_DEFS` drives agent 8's UI).

## D27 — Monarch end-of-line states use `@eos`, not `$`
Monaco's Monarch loop is `while (pos < lineLength)` (a forced evaluation only happens for an empty line), so a rule such as `[/$/, '', '@pop']` never runs at the end of a non-empty line and the state would leak into the following lines. Every state that must end with the line (`///` doc comments, regular/interpolated strings, `.editorconfig` values) pops through an `@eos` guard on its last token (`eolPop` in `languages/csharp.ts`). The grammars were verified in Node by compiling them with Monaco's `compile()` and driving the compiled lexer with a small interpreter (strings, raw/interpolated/verbatim strings, attributes, doc comments, generics, Persian identifiers, state reset at EOL).


## D28 — Lean LSP layer instead of `monaco-languageclient` / `monaco-vscode-api`
Those packages replace Monaco's services with a VS Code service layer (tens of MB, slow start). We register Monaco providers directly (`adapters/`, one module per feature) from the server's capabilities; the only dependency added is `vscode-languageserver-types`, used **type-only** (zero bytes in the bundle).

## D29 — Own JSON-RPC core (`rpc/jsonrpc.ts`, ~220 lines)
`vscode-jsonrpc` targets Node streams and pulls polyfills in a browser bundle. Our transport contract already moves one message per call, so the core is small, runs unchanged in the demo Web Worker, and has a loopback self-test (request, error codes, null results, notifications, `$/cancelRequest` reaching the handler, timeout, 50 concurrent ids, dispose).

## D30 — Incremental sync ordering
Monaco's change list is relative to the pre-event text and non-overlapping; LSP applies changes sequentially, so we send them sorted by `rangeOffset` descending; ties, flushes (`setValue`) or >64 changes fall back to full text. `didChange` is never debounced. For the demo profile each change carries `kekenikValidation {length, hash}` (extra field, ignored by real servers because only the demo profile sends it) and the demo server logs/shows a loud error on mismatch. Verified with multi-cursor typing in Chromium (0 mismatches) and in `#/dev/lsp` against real Monaco models.

## D31 — Rename / code actions are applied by us, not by Monaco
Standalone Monaco's bulk-edit service rejects resource operations and edits to models that do not exist. `provideRenameEdits` therefore calls `applyWorkspaceEdit` (open tabs through undoable model edits, closed files through the FS, file rename through the tab system) and returns an empty Monaco edit; code actions carry a `kk.lsp.applyCodeAction` command that resolves lazily, applies the edit and runs `workspace/executeCommand`. Closed-file edits reload an existing background model (`reloadDoc`). Undo for multi-file edits is a toast action (best effort).

## D32 — Navigation into other files
Monaco's standalone code-editor service only handles the editor's current model; `registerEditorOpener` routes everything else through `EditorService.openFile` (tabs, groups). Peek/references need Monaco models for targets, so `ensureModels` opens them through the document service and releases them (10 s grace).

## D33 — Pull diagnostics for Roslyn/demo, push for csharp-ls, one store
`publishDiagnostics` and `textDocument/diagnostic` (+ `workspace/diagnostic` only when `analysisScope = fullSolution`, + `relatedDocuments`, `resultId`) all write into `DiagnosticsStore`; markers (`owner: lsp`, tags, related info, code descriptions) are derived from the store. Document pulls are debounced 250 ms after changes and re-run on `workspace/diagnostic/refresh`.

## D34 — Defaults for weak machines
Lazy start; analysis scope `openFiles`; `DOTNET_GCHeapHardLimit` from `lsp.memoryCapMb` (hex, 1536 MB default) + `DOTNET_gcServer=0`; code lens off; semantic/inlay refreshes throttled to 500 ms; semantic tokens skipped for large files (agent 2's `large` flag); symbol answers cached per model version for breadcrumbs.

## D35 — Roslyn/csharp-ls strings are UNVERIFIED
No .NET SDK or real server is available in the sandbox. All server-specific names (`solution/open`, `project/open`, `workspace/projectInitializationComplete`, `workspace/_roslyn_projectNeedsRestore`, `window/_roslyn_showToast`, the `csharp|…`/`dotnet|…` option keys, launch arguments) follow the vscode-csharp client from memory and live only in `profiles/roslyn.ts` / `profiles/csharpLs.ts` and the legend table in `semanticLegend.ts`.

## D36 — Demo server size
`demo/demoText.ts + demoAnalysis.ts + demoServer.worker.ts` = ~940 lines (target was < 900; lines are dense). `DemoTransport.ts` (host side, ~115 lines) is separate. It is a UI test harness: regexes, not a C# parser; every hover/completion/signature doc ends with “(demo server)”.

## D37 — Monaco codelens contribution is not in the slim core (D15)
The code lens provider is implemented and gated by `lsp.codeLens` (default off), but nothing renders until agent 2/8 add `contrib/codelens` to `monaco/core.ts`.

## D38 — Next.js host: workers via `new Worker(new URL())`, fixture as generated TS
`?worker&inline` and `?raw` are Vite-only. Monaco's `editor.worker` is bundled through `monaco/editorWorker.ts` (imports the node_modules entry) and the demo server through its own `.worker.ts`; both use `{ type: 'module' }`. `docs/fixtures/persian.cs` is mirrored into `src/demo/persianFixture.ts` (a JSON string export). Regenerate after editing the fixture: `node -e "const fs=require('fs');fs.writeFileSync('src/demo/persianFixture.ts','const persianFixture: string = '+JSON.stringify(fs.readFileSync('docs/fixtures/persian.cs','utf8'))+';\nexport default persianFixture;\n')"`.

## D39 — Partial results, hierarchy, code-lens rendering
`LspClient.requestPartial` owns the `partialResultToken` → `$/progress` routing (chunks never reach the work-done progress UI). Call/type hierarchy are exposed only through `LspService` (no Monaco UI exists for them; the UI is a tool-window concern). `contrib/codelens/browser/codelensController.js` was added to `monaco/core.ts` (~25 kB min); lenses still cost nothing while `lsp.codeLens` is off because the provider returns an empty list.

## D40 — Undo of multi-file edits is a history, not a promise
`applyWorkspaceEdit` keeps the last 10 applied edits with an idempotent `undoDetailed()`. Open tabs are only reverted when the model is still at the version we produced (otherwise the user's later typing would be lost); such steps are counted and reported as "skipped". Resource operations are reverted by inverse FS operations.


## D41 — Code lens editor option follows `lsp.codeLens`
`buildEditorOptions` used a hard-coded `codeLens: false`, which silently disabled the (correctly registered) LSP provider. It now reads `useSettings.getState().values['lsp.codeLens']` at option-build time; `MonacoHost` re-applies options whenever `values` changes, so toggling the setting is live. The provider additionally returns no lenses when the setting is off, and large-file mode forces the option off.

## D42 — Sandbox port: Vite single-file again (workers `?worker&inline`)
The delivered archive was the Next.js host; this sandbox builds with Vite. `src/main.tsx` + `index.html` (title, theme boot script) replace page/layout/IdeRoot; `db/` and `api/` were dropped; `new Worker(new URL())` became `?worker&inline` (needed by vite-plugin-singlefile); `tsconfig` target ES2022, `noUnused*` off, `vite/client` types; fonts restored in `src/assets/fonts`. Dependencies added: monaco-editor, zustand, lucide-react, vscode-languageserver-types.

## D43 — XML through `DOMParser`
Already in every browser/webview → zero bundle cost, a correct XML parser (entities, namespaces, BOM) instead of regexes. Lookups use lower-cased `localName` because MSBuild is case-insensitive and legacy files carry the 2003 xmlns. Verified in Node with `@xmldom/xmldom` (not a dependency) and in Chromium.

## D44 — MSBuild-lite instead of MSBuild
Never executing MSBuild keeps the editor safe and instant; unsupported constructs skip their group instead of guessing (see PROJECT_SYSTEM.md). TFMs are parsed structurally, so `net11.0`/`net99.1` need no table.

## D45 — Namespace choices
Keywords are escaped with `@` (valid C#, keeps the folder name readable) instead of `_`; `Properties` is skipped only at the project root (a nested `Properties` folder is legitimate domain naming); `.editorconfig` beats TFM/LangVersion for namespace style (as Rider/VS do).

## D46 — Session data lives in the KeyValueStore, not in the repo
`workspace:<fnv1a(normalized path)>` in app data: no `.vs/.idea` noise in git, works on read-only checkouts, and the key is stable across case differences on Windows.

## D47 — Lazy tree controller outside React
`explorerTree` (module singleton) owns nodes/loading; React only gets a version counter. Rows are memoized, only the windowed rows exist, directories are read on expand, compact-packages peeks are bounded (≤200 dirs/listing), listings cap at 5 000 rows.

## D48 — One watcher, many consumers
`workspaceWatcher` is the only FS watcher (bin/obj/.git/node_modules/.vs/.idea ignored, 150 ms batches). Explorer, FileIndex and project-model reload subscribe to it. Consequence: with “Show bin/obj” on, those folders do not update live.

## D49 — Refactors are previewed, text-based, undoable
Rename/move of .cs files/folders shows “Adjust namespaces / rename type” (type via LSP rename if the server is ready, else whole-word text replace; own namespace; `using`/qualified references). Never silent; Undo restores the edited files and moves the file back.


## D50 — Terminal: DOM renderer by default, WebGL opt-in
xterm.js uses its default DOM renderer. The WebGL addon is a separate lazily imported chunk, only loaded when `terminal.gpuAcceleration` is on (default off): integrated GPUs/old drivers handle WebGL contexts poorly and each context costs GPU memory; the DOM renderer is slower only for sustained huge output, which we bound anyway. Scrollback default 5 000 lines (memory is linear in it).

## D51 — Terminal “detached buffer”
Tool windows unmount when hidden, so xterm instances are kept in a module-level map (element moved between containers on re-open: colours and scrollback survive). When tab count > `terminal.detachThreshold` (4) the instances are disposed on hide: a plain-text snapshot (colours lost) is stored and PTY output meanwhile goes to a ≤512 KB per-tab pending buffer; both are replayed on re-attach. PTYs are never killed by hiding. Limitation: colours of old output are lost for detached tabs; link provider handles single buffer lines only (wrapped paths are not joined).

## D52 — Simulated backends live in `platform/web`, not in features
`FakeProcess` (dotnet) and `SimulatedShell` (PtyService) share `simDotnet.ts`. Features only use `ProcessService`/`PtyService`. `PtyHandle` gained optional `pid?: number` (Services window shows it; agent 9 fills it). `WebSystem.memory()` returns simulated `childBytes` keyed by PID string. A “Simulate error” toggle (Build window, web only) / `KC_BUILD_ERROR` marker produce the deliberate CS1002.

## D53 — One TaskRunner for every process
Bounded `LineRing` (20 000), strict-UTF-8-with-windows-1252 fallback decoder, lone-`\r` overwrite semantics, tree-kill cancel, and a registry (`useActiveTasks`) that the Services window reads. Nothing buffers unbounded output.

## D54 — `dotnet run` + optional pre-build in the Build window
`dotnet run` builds incrementally and applies launchSettings/env exactly like the CLI users know, so we never re-implement it. With *build before run* we build first (Build window, parsed diagnostics, editor markers; failure = no launch + focus Build) and pass `--no-build` to avoid a second build. With it off, plain `dotnet run` builds quietly and errors show in the Run console.

## D55 — Low-memory build mode is ON by default
`--disable-build-servers -nodeReuse:false -p:UseSharedCompilation=false -m:<cores-1>`. MSBuild node reuse, the Roslyn compiler server and Razor server otherwise stay resident (hundreds of MB) — unacceptable on the weak target hardware. Cost: slower repeat builds. Setting `build.lowMemoryMode`.

## D56 — Parseable output: `-tl:off` + `MSBUILDTERMINALLOGGER=off`
`dotnet run` does not accept `-tl`, so the env var is set for every command. `NoSummary` is omitted for `build` (the parser reads “Build succeeded/FAILED”, counts, elapsed) and used for restore/clean/test/publish.

## D57 — Virtualized log view, not xterm, for Run/Build/Output
An xterm per run costs a canvas/DOM + scrollback each; the custom view mounts only visible rows (fixed 18 px), supports ANSI SGR, links, URL chip and filtering on a plain ring buffer. Soft-wrap cannot use fixed-height windows → it shows the newest 1 000 matching lines (documented in UI). SGR state does not carry across lines.

## D58 — Parser de-duplication and TFM suffix
Same (severity, code, file, position, message, project) is one diagnostic; different `::TargetFramework=` values merge into `tfms` shown as “ (net8.0, net11.0)”. Diagnostics without a project suffix inherit the owner project from agent 4's `getProjectForFile`, else the last seen project.

## D59 — TFMs are derived, never listed
`supportedTfms(sdks)` = `net{M}.0` for M = highest SDK major … 6 (+ netstandard2.x). An SDK 11 gives `net11.0` automatically.

## D60 — NuGet: text-preserving CPM edits, v3 API, labelled offline fallback
`cpmEdit.ts` edits only the touched line (EOL/indent/comments/BOM kept). Install/update under CPM = `PackageVersion` in `Directory.Packages.props` + version-less `PackageReference`, then restore. Browse uses the v3 index; failures fall back to clearly labelled demo data (setting `nuget.offlineDemo`).

## D61 — Problems merge: LSP wins
Identical (path, start line/col, code) pairs collapse; the live LSP entry is kept because it follows edits; build entries stay until the next build. Build markers use owner `build` and are cleared at build start.

## D62 — Services polling only while visible; `lsp.showLog` takes over
Memory is polled every 5 s with `setVisibleInterval` only while the Services window is mounted; 60 samples per key. `lsp.showLog` is re-registered (services/register is imported after lsp) to open the Output viewer instead of the dev route.


## Agent 6 — Git

## D63 — git CLI, not isomorphic-git / libgit2-WASM
The user's real git brings hooks, Git Credential Manager, LFS, submodules, sparse checkout and years of performance work; a JS/WASM git would add MBs of bundle and hundreds of MB of heap in the webview (unacceptable on weak hardware) and still lack credential helpers/hooks. Cost: a process per command — mitigated by the queue (D65), throttled refresh (D67) and `--no-optional-locks` polling.


## D64 — `GitService` interface, `CliGitService` + `FakeGitService`
One high-level async, cancellable interface (reads return typed models; mutations are a discriminated `GitOp` union through `exec`). `getService()` picks the CLI when `capabilities.nativeFs`, else the in-memory demo repository (clearly labelled “DEMO”). The UI never builds argv. Cancel = a `Cancellable` token that kills the process tree.

## D65 — Runner: queue, flags, env, console ring
Per-repo `RepoQueue` (reads parallel ≤ 3, writes exclusive). Every call: `git [--no-optional-locks for status/refs polling] -c core.quotepath=false -c color.ui=false -c gc.auto=0 -c i18n.logOutputEncoding=UTF-8 -c core.safecrlf=false …`, env `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never LC_ALL=C LANG=C.UTF-8 GIT_PAGER=cat GIT_EDITOR=true`. Output is collected as bytes (binary-safe `show`), capped at 64 MB (100 MB for blobs), timeouts 60–120 s (network 15 min, clone 1 h). Command ring buffer = 500 entries (Console tab hides background `quiet` entries unless they failed).

## D66 — Messages go through a file in `.git`, not stdin
`ProcessHandle` has `write` but no stdin close, so `-F -` could hang. Commit/tag messages are written (UTF-8, no BOM) to `.git/KEKENIK_MSG` and passed with `-F`. This also removes every quoting problem for Persian/multi-line text.

## D67 — Refresh policy (no timers by default)
Refresh on window focus, tab visibility, debounced (400 ms) FS events and after our own operations. FS events inside `.git/objects|logs|lfs`, `*.lock` and the `git.ignoredFolders` (bin, obj, node_modules, .vs) are dropped; only `.git/HEAD|index|refs|MERGE_HEAD…` count. A new status cancels the previous one (kill). Status mode `auto` switches to `-uno` (with a notice) when a status took > 2 s. Display cap 10 000 (+ banner). Auto-fetch uses `setVisibleInterval` and is off by default.

## D68 — Commit semantics (file level)
Checked files are `git add -A -- paths`; if other staged paths exist that were not selected, the commit uses `--only -- paths` so they stay staged; during a merge/rebase everything is committed (git forbids partial commits). Amend/sign-off/`--no-verify` (from “Run Git hooks”) are flags. Hunk-level staging is **not** implemented (🟡 in PROGRESS).

## D69 — `status --porcelain=v2 -z` and `for-each-ref`
Stable, machine-oriented formats (paths verbatim, rename pairs, unmerged `u` records, branch headers). `branch -vv` parsing exists (`parseBranchVv`) but the UI uses `for-each-ref` because tracking info (`%(upstream:track)`) and gone/ahead/behind are exact there.

## D70 — Graph: duplicate-lane convergence, canvas per visible row
Lane assignment is a pure incremental class (`GraphLayout.append`) so “load more” continues the state. A commit's first parent always keeps its lane; if another lane already waits for that commit, both lanes stay open and converge when the parent row arrives (keeps the main line on the left in merges, octopus and criss-cross — checked in `#/dev/git`). Drawing: one `<canvas>` per *visible* row (the list is virtualized, ≈ 30 canvases, bezier segments), because a single big canvas would need the list's scroll window; cost is negligible. The graph is hidden while path/text/user/date filters are active (history simplification makes parent links meaningless). Log uses `--topo-order`.

## D71 — Log paging
500 commits per page via `--max-count/--skip`; the last row mounts a sentinel that loads the next page when it scrolls into view (plus a “Load more…” row). A new filter or refresh cancels the in-flight log process.

## D72 — Diff viewer = overlay + embeddable `DiffView`
`EditorService.openDiff(left, right, opts)` opens a full-window overlay (z 800, below dialogs 900) instead of a tab (no change to the tab model owned by agent 2). `DiffView` is reused inline by the Log details pane, Compare dialog, Stash show and Commit preview. The working-tree side is the real document (`openDoc`/`releaseDoc`, Ctrl+S → `saveDoc`) so encoding/EOL/BOM handling stays agent 2's; historical blobs are decoded with `decodeBytes` (BOM sniff, strict UTF-8, Windows-1256 fallback).

## D73 — Gutter, blame, conflicts as one editor contribution
Own Myers line diff (`lineDiff`, bounded: edit distance > 1 200 ⇒ one replaced hunk). HEAD blobs cached by (root, HEAD oid, path), ≤ 40; blame cached by (root, HEAD oid, path), ≤ 20; files > 30 000 lines are skipped. Gutter uses `linesDecorationsClassName`; blame is a DOM overlay in the line-decoration column (`lineDecorationsWidth` is widened only while annotating) and only renders visible lines; inline blame is off by default. Conflict blocks (`<<<<<<<`/`|||||||`/`=======`/`>>>>>>>`) get decorations + a view zone with Accept Current | Incoming | Both | Compare.

## D74 — Commit message = `<textarea>`
A Monaco instance costs ~10+ MB and a worker round-trip per keystroke; the box needs only multi-line text, a column guide, history and Persian (`dir="auto"`). The guide is a CSS line at `maxCol × 7.55 px` (approximation tuned to the mono font; not exact for other fonts). Soft limit: the counter turns amber past the right margin.

## D75 — Conflicts
Commit window shows a red “Conflicts” group; double-click/“Resolve…” opens the Resolve dialog (Accept Yours / Accept Theirs = `checkout --ours/--theirs` + `git add`, roles swapped automatically during a rebase; Merge… opens a Yours | Result | Theirs three-pane dialog on temporary Monaco models; Apply writes UTF-8 and stages). No auto-merge/per-hunk arrows (🟡).

## D76 — FakeGitService details
≈ 61 deterministic commits (4 branches, 2 merges, 3 tags, remotes with ahead/behind, a stash). The working tree is *virtual* statuses over the demo files (modified/staged/added/renamed/deleted) plus three files written to the in-memory FS (`Services/MergeConflictDemo.cs` with markers, a Persian-named untracked note, `scratch notes.txt`). The demo starts mid-merge to exercise the conflict UI (Abort Merge clears it). Commit/checkout/merge/rebase/cherry-pick/revert/reset/stash/tag/push/pull mutate the fake state; `init` creates an empty fake repo; `clone` only simulates progress and reports that nothing is created.

## D77 — Authentication
Background commands cannot prompt. `looksLikeAuthFailure(stderr)` → error toast with **Retry in Terminal**: opens a terminal at the repo and types the same command so Git Credential Manager can prompt. We never ask for passwords.

## D78 — Shortcut collision
`terminal.new` already owns `Ctrl+Shift+Backquote`. `git.branches` is bound to `Alt+Backquote` and `Ctrl+Shift+Backquote` (spec). If the hotkey layer resolves duplicates in favour of the terminal, `Alt+`` and the VCS widget still work. Other keys: Ctrl+K commit window, Ctrl+T update, Ctrl+Shift+K push, Ctrl+Alt+N new branch, Ctrl+Alt+Z rollback.

## D79 — Files outside `features/git` that were touched (all additive)
`shell/toolbarWidgets.tsx` (VcsWidget re-export), `app/App.tsx` (GitHost, `#/dev/git`), `editor/service/EditorService.ts` (`openDiff`), `editor/service/diffStore.ts`, `editor/ui/{DiffView,DiffOverlay,diff.css}`, `editor/ui/TabStrip.tsx` (status colour + Git submenu), `editor/monaco/editorMenu.ts` (Git submenu), `ui/icons/UiIcon.tsx` (refresh, undo, git-merge, tag, download, upload, history, arrows, archive, star).

## D80 — Verification strategy without a browser
35 pure checks (`#/dev/git`, also run in Node via esbuild) on captured outputs (Persian paths, spaces, renames, unmerged, ahead/behind, `-z`); a Node harness (`docs/fixtures/git-smoke/`, shimmed `platform()` over `child_process`) drives `CliGitService` against a real git 2.39 repo (init, Persian commit/branch names, partial commit, merge, conflict + resolve, stash, tags, blame, `log -L`, `--follow`) and the `FakeGitService`. React UI was type-checked and built but **not exercised in a browser** in this session.


---

# Agent 7 decisions (search, navigation, actions, keymaps, menus)

## D81 — Capture-phase global dispatcher; Monaco defaults are also unbound
The hotkey router listens on `window` in the capture phase and `stopPropagation()`s handled keys, so a registered action always beats a Monaco default (Ctrl+D, Ctrl+Y …) with no per-editor wiring. Because a user may later *unbind* such an action, `actions/monacoKeymap.ts` additionally adds `-command` keybinding rules for the few Monaco defaults that clash (per scheme) so nothing leaks through. Cut/Copy/Paste/Select All/Undo/Redo are *display-only* (`NATIVE_ACTIONS`): the browser/Monaco keep handling them, the menu shows the scheme's label.

## D82 — Keymap = scheme tables + legacy `defaultKeys` fallback + diff overrides
`actions/keymap/scheme{Rider,Vs,VsCode}.ts` map action id → bindings (`[]` = explicitly unbound). Actions not in a table fall back to `keys[scheme]`, then to the legacy `defaultKeys` (agents 1–6 wrote Rider-flavoured keys). In non-Rider schemes the fallback is dropped when it clashes with (or is a chord prefix of) a scheme-defined key, so e.g. Git's `Ctrl+K` never shadows VS/VS Code `Ctrl+K …` chords. User changes are stored as `{added, removed}` per action per scheme under `keymap.overrides`, so upgrading a scheme table never clobbers them. Normalisation (`keys.ts`) also fixes the old `Alt+ArrowRight` / `Alt+Backquote` spellings used by other agents, which previously never matched.

## D83 — Matching on `event.code` first, `event.key` as fallback
Shortcuts must work on a Persian OS layout where `key` is a Persian letter. `eventToKey` uses the physical `code` (KeyN → N, Digit1 → 1, Slash → /…) and falls back to `key` only if no code mapping exists. AltGr (AltGraph modifier state) and IME composition are ignored so typing is never hijacked. Meta is ignored outside macOS.

## D84 — Double Shift is a binding (`DoubleShift`), not a hard-coded action
The detector (two clean Shift key-ups within 350 ms, no other key or modifier in between, `code`-based) triggers whichever action owns the `DoubleShift` binding in the active scheme — Search Everywhere in Rider, nothing in VS Code. That keeps it rebindable and layout independent.

## D85 — Fuzzy scorer: fzy-style DP behind a bitmask + greedy reject, two passes for files
Per candidate: (1) a 32-bit letter-bag mask test (precomputed once per FileIndex snapshot in idle-sized chunks, 800 KB for 100 k files) rejects most candidates in ~1 ns; (2) a no-allocation greedy subsequence check; (3) only survivors run the DP (typed arrays, ≤ 32×256 cells, camel-hump/initials, contiguous runs, word + path-segment bonuses, case bonus for uppercase query letters). Files are ranked in two passes: file name first (+200 bonus), whole path only if fewer than 30 name hits or the query contains `/`. Smartcase is a *bonus* (uppercase query letters prefer uppercase/hump positions) rather than a hard filter, so `prg` still finds `Program.cs` and `PrCs` ranks hump matches first. `*` wildcards are dropped (fuzzy is already subsequence). Top-K is a bounded insertion list (K=100). Persian folding (ك→ک, ي/ى→ی, ە/ۀ→ه, أإٱ→ا, digits → ASCII; ZWNJ/tatweel/harakat skipped) is applied per character with a 0x700-entry lookup table, identically to the query.

## D86 — Preview pane is a `<pre>` with line numbers, not Monaco
A second Monaco editor costs several MB, a model, and worker traffic per hover/selection; a `<pre>` of ~25 lines costs ~2 KB of DOM and renders instantly, which matters on the weak target hardware. Lines come from the open model when there is one, otherwise from a 6-file LRU of read files. Syntax colouring is intentionally absent.

## D87 — Popups mount on open and unmount on close; one popup at a time
`SearchHost` renders the single open popup from `popupStore` (lazy chunks). Closing aborts the provider `AbortController`s *and* the session signal that stops the lazy type-index scan, so nothing scans the disk while the popup is closed (the FileIndex of agent 4 aside). Context keys `popupOpen` / `searchEverywhereOpen` are maintained by `openPopup`/`closePopup`; while a popup is open only `search.*`/`nav.*` shortcuts stay reachable.

## D88 — Providers return their complete current list per batch
`SearchProvider.search(query, signal, onBatch)` calls `onBatch(allResultsSoFar)` (bounded: files 100, symbols 60, actions 200, text 500) instead of deltas. Merging is therefore an assignment per provider, UI updates are throttled to ~60 fps, and there is no per-row React state. The All tab shows ≤ 6 rows per provider in the order Classes, Files, Symbols, Actions, Text.

## D89 — Local declaration index as LSP fallback
`providers/typeIndex.ts` scans `.cs` files (regex for class/struct/interface/enum/record + coarse member heuristics) 25 files per tick, only while a Search Everywhere session is open, cached per file by `mtimeMs`, hard-capped at 250 k entries and 512 KB per file. It supplements — not replaces — `workspace/symbol` when the server is ready.

## D90 — Find in Files: Persian variants and regex are folded into a regex *pattern*; limits via `SearchQuery.maxFileSize`
The platform `SearchQuery` has no 'Persian' flag, so variant folding is expressed as character classes (`[کك]`, `[1۱١]`, ZWNJ optional) and the query is sent with `isRegex: true` — valid for JS and for the Rust `regex` crate. `SearchQuery.maxFileSize?` (bytes, default 2 MB) is a new *optional* field for agent 9; MemorySearch implements it, skips NUL-containing files, uses Unicode-aware `\b` replacements for whole-word, and returns UTF-16 columns (verified with astral emoji + Persian). Open-files / modified-files scopes search Monaco models in memory so unsaved text is found.

## D91 — Replace in Files: re-verify, then WorkspaceEdit
`planReplace` re-runs a sticky regex at the recorded column of every selected match and skips stale hits (counted, never guessed); `$1`/`$&`/`$<n>` expansion is only applied in regex mode. The confirmation dialog is the dry-run (counts + first 8 before/after). Edits go through agent 3's `applyWorkspaceEdit` (open models via pushEditOperations, closed files via FS with encoding/BOM/EOL preserved) and the standard Undo toast. Multi-line matches are not supported (line-based search).

## D92 — Main menu is generated from `ActionDescriptor.menu` + `contributeMenu`
`actions/menuModel.ts` builds the tree (top level fixed: File, Edit, View, Navigate, Code, Refactor, Build, Run, Tools, Git, Window, Help), orders by `order`, inserts separators when `group` changes, drops entries whose action is not registered (so other agents' ids can be listed without hard dependencies), resolves shortcut labels from the active scheme, and treats `editorFocus` as `hasEditor` (the editor is never focused while a menu is open). Dynamic submenus (Open Recent, Tool Windows) use `build()` providers. Other agents' actions are contributed from `features/search/register.ts` (table) so their files stay untouched.

## D93 — Navigation history rules
Back/Forward stacks (100 each) record: cursor jumps > 10 lines inside a file (position stable for 400 ms is the origin), file switches, and explicit `nav.recordJump()` calls before go-to-declaration/usages/search results. Navigating via Back/Forward sets a 600 ms guard so the resulting cursor events are not recorded. Last Edit Location keeps the newest edit per file (100). Recent Files = MRU of activated tabs (persisted, 50) + edited MRU.

## D94 — Refactor This / Generate / Context Actions
Refactor This lists `Rename…` plus LSP code actions of kind `refactor*`; Generate lists `source*`/`refactor.generate*` actions plus four built-in text templates (constructor, properties from fields, Equals/GetHashCode, ToString) built from documentSymbols + the declaration text and inserted before the class' closing brace. Alt+Enter uses Monaco's own quick-fix controller (`editor.action.quickFix`), which already talks to agent 3's code-action provider. Refactor menu entries (Extract Method, Introduce Variable, Inline, Move Type) pick the first LSP refactoring whose title matches, otherwise say it is unavailable.

## D95 — Verification without a browser
The sandbox has no usable Chromium (missing system libraries, no root). Logic was verified in Node (esbuild bundles): fuzzy self-checks + 100 k benchmark, key normalisation, keymap resolution/overrides/conflicts/chords, menu model, pattern builder, local type scanner, MemorySearch (Persian, UTF-16 columns, masks, size cap). React components were smoke-rendered in jsdom where noted in PROGRESS.md; nothing was clicked in a real browser.

## D96 — Layered settings keep `useSettings.values` as the *effective* map
Agents 2–7 read `useSettings.getState().values[key] ?? default`. Instead of rewriting them, the store now keeps `appValues`, `workspaceValues` and a transient `overlay` and derives `values` = app < workspace < overlay. Zero changes in readers, selector-based hooks keep working, and workspace overrides/Power Save are free.

## D97 — One registry, per-agent adapters (not a rewrite of their definitions)
`SettingDefinition` is the new contract; the five existing lists are converted by `adaptLegacy` with an explicit category map (`EXACT` + key prefixes) and registered from each feature's `register.ts`. The legacy lists stay the source of truth for their defaults/typed getters, so there is a single default per key.

## D98 — Power Save is an overlay, not a settings write
Turning it on writes only `system.powerSave`; `POWER_SAVE_OVERLAY` sits on top of the user's values. Switching off restores the user's own choices exactly, nothing is persisted twice, and the dialog can say “overridden by Power Save”. Occurrence highlight and hover delay have no setting, so they are applied with `updateOptions` on all editors (and on newly opened docs). FS-watcher breadth needs a native option (documented, not implemented).

## D99 — Adaptive memory polling
`ResourceMonitor` samples every 30 s, every 5 s only while someone `retain()`s it (memory popup), never while `document.hidden`; history is 120 samples. Rationale: `SystemService.memory()` is an IPC call on desktop; a constant 5 s poll costs wake-ups on weak/laptop hardware. The LS cap warning is evaluated on each sample and rate-limited to once per 10 min.

## D100 — Free Memory = models + registered droppers + gc() + measurement on totals
Disposes clean/unpinned/non-visible models (frame-spread), runs `registerCacheDropper` callbacks (extension point for Git/search/diff caches — none registered yet, see PROGRESS), calls `gc()` if exposed, and reports the larger of measured delta and the estimate. The delta is taken on app+children because `performance.memory` is Chromium-only; in the preview the simulated children shrink so the figure is visible.

## D101 — Idle disposal reuses agent 2's model lifecycle
`disposeDoc` + `openDoc` already recreate a model with preserved view state; idle disposal is only a policy (visible interval, 10 min default) over `listDocs()`. Hidden tool windows were already unmounted; every timer uses visible-interval helpers.

## D102 — Bundle script runs a separate multi-chunk build
The shipped artifact is a single inlined file (template contract), so chunk sizes cannot be read from `dist`. `scripts/check-bundle.mjs` builds the same sources with `scripts/vite.report.config.mjs` into `.bundle-report/`, follows the entry chunk's static imports to compute “initial JS”, and only warns (exit 0). Initial JS measured: ~334 KB gzip (budget 350 KB); Monaco core stays a dynamic chunk.

## D103 — New Solution pipeline
`dotnet new slnx|sln` (falls back to `dotnet new sln --format slnx` if the `slnx` template is missing) → `dotnet new <tpl> -n -o -f` → patch `Nullable`/`ImplicitUsings` in the project file (those are not CLI options for most templates) → `dotnet sln add` → optional `git init` with a `.gitignore` we write ourselves (no dependency on the `gitignore` template or on agent 6's UI). Frameworks come from `DotnetService.supportedTfms()`; uninstalled SDK majors are listed with a hint and block creation.

## D104 — Welcome replaces toolbar + islands; gated by `useBoot.ready`
Rider's Welcome is a plain window. It is shown only after persisted state and the last workspace were restored (no flash), and hidden whenever a workspace is open. Closing the project brings it back.

## D105 — Notifications
Max 3 balloons (older ones stay in the center), per-group toggles (`notifications.group.<id>`), `doNotShowAgain` keys persisted in `notifications.suppressed`, history grouped by `group`. Balloon suppression still records history.

## D106 — Error boundaries
Around the editor island, every tool window body, the toolbar, welcome, dialogs, and each custom settings page. “Reload this panel” resets the boundary (the lazy component remounts); “Copy details” includes the last 20 log lines. Global `error`/`unhandledrejection` → log ring + one toast per 15 s.

## D107 — Session size cap at the store boundary
`withSessionCap` wraps `KeyValueStore` so no feature changes: `workspace:<hash>` records are indexed (`sessions.index`) and the least recently written are evicted above 2 MB. `workspace:last` is exempt. Flush-on-hide is a registry (`registerFlush`) used by settings, persistStore, editor and project sessions.

## D108 — Custom terminal profiles / template overrides via store keys
`terminal.customProfiles` is merged in `loadShells()`; template text overrides (`templates.overrides`) are consulted by `templateText()` before the bundled text. Both were the smallest hook that makes the Settings pages real without touching agent 4/5 UIs.

## D109 — CSS `zoom` for interface zoom
Works in WebView2/Chromium without layout code. Risk: pointer coordinates inside Monaco on old Chromium; fallback is `webview.set_zoom` (agent 9).

## D110 — Verification without a browser
No Chromium in the sandbox. `scripts/smoke-ui.mjs` loads the real app through Vite SSR into jsdom: Welcome, Settings (tree, search, stage/Apply, deep links, every custom page without error boundary), Power Save overlay, Free Memory, New Solution → `.slnx` workspace opened in the simulated backend. Layout, painting, focus rings, drag-and-drop and timing budgets are **not** verified.

## D111 — Removed dead code
`src/utils/cn.ts` was unused → deleted with `clsx` and `tailwind-merge` (`npm uninstall`).



## D112 — Keymap clash resolution (Agent 10A)
The tables bound `app.settings` while `settings.open` (the real action) had `defaultKeys: Ctrl+Alt+S`; all three schemes now key `settings.open`. `view.toggleTheme` lost its default key (it duplicated Rider's Refactor This). VS: Refactor This = `Ctrl+Shift+R` (Quick Actions keeps `Ctrl+.`), Zoom Out = `Ctrl+Alt+-` (`Ctrl+-` stays Navigate Back). Tool windows: the Agent 4 placeholder `structure` registration was removed (the registry is last-wins, so it was already shadowed); Structure = Alt+7 like Rider, TODO has no Alt+N, Services keeps Alt+8. Regression guard: `scripts/audit.mjs` asserts zero conflicts per scheme and unique Alt+N.

## D113 — Persian letters in legacy Arabic code pages
Windows-1256 / ISO-8859-6 lack ی (U+06CC); ک exists in 1256 only. `encodeText` substitutes ی→ي, ک→ك, ۀ→ه for those pages **before** falling back to `?`, returns `substituted`, and Save shows an info toast. Genuinely unrepresentable characters still become `?` with the existing warning. `EncodeResult.substituted` is optional/additive.

## D114 — Editor color scheme
Setting `editor.colorScheme` (`auto` | `darcula`) plus user overrides in the KeyValueStore key `editor.colorOverrides` (palette keys such as `keyword`, `string`, `type`, or Monaco color ids containing a dot). Values must be `#rrggbb[aa]`; invalid entries are ignored and listed in a toast. `themes.ts` owns a tiny zustand store (`useThemeOverrides`) whose `version` makes `MonacoHost` re-run `defineThemes` + `setTheme`. Darcula is dark-based and wins over the IDE light theme when selected.

## D115 — Legacy csproj sync lives at the Explorer file-op choke points
`renameEntry`, `moveEntry` (non-merge branch; merge recurses) and `deleteEntries` call `syncLegacyProjects(from, to|null)`. Only `style === 'legacy'` projects containing the path are touched; the edit is textual (EOL/indent preserved), re-points `Include` (files and folders), updates `<DependentUpon>` for same-directory renames, removes elements on delete, reloads the model and shows a toast with Undo. SDK-style projects need nothing (globbing). Deliberately not hooked to the refactor dialog separately — it also goes through `renameEntry`.

## D116 — Unit-test discovery and filtering
Discovery = `dotnet test <target> --list-tests` (names are the indented lines under “The following Tests are available:”). Per-test run = `--filter` of `FullyQualifiedName=<name>` joined with `|`; parameterised names (`Name(x: 1)`) fall back to `FullyQualifiedName~Name`. Results are stored per test name so partial runs merge instead of replacing. The simulated dotnet understands `--list-tests` and the same filter dialect. Logic lives in `features/tests/testsService.ts` (the panel is UI only).

## D117 — Cache droppers
`features/resources/droppers.ts` holds droppers for lazily loaded features and imports each module on demand (so Free Memory never loads a chunk just to clear it); features that are already resident may still call `registerCacheDropper` (the terminal module does). Hidden terminals are trimmed by assigning the xterm `scrollback` option to `memory.hiddenScrollback` and restoring it immediately (this trims the buffer), and their WebGL renderer is disposed; the idle sweep also runs the terminal dropper. A released WebGL renderer is not re-attached (DOM renderer fallback).

## D118 — Open With
Submenu: Text Editor, Windows-1256, UTF-16 LE (opens, then `EditorService.reload(path, enc)`), System Default Application (`SystemService.openExternal(file:///…)`, ⏭ in the browser), Show in OS File Manager. No additional editors exist, so no “Hex”/“Image” entries.

## D119 — Git remotes dialog
A small dialog (`git/dialogs/RemotesDialog.tsx`) over the existing `remotes()` + `remoteAdd/remoteRemove` ops through `runOp`, reachable from the Branches popup and action `git.manageRemotes`. `FakeGitService` now keeps a per-repository remote list. No Platform signature changed.


## D120 — Central settings readable through the tool-settings reader; Persian “normalization” toggle = variant matching default
`dotnet/toolSettings.getSetting` keeps its strict behaviour for unknown keys (programming error → throw) but now resolves keys of the central registry (validated and clamped the same way) instead of throwing; the terminal reads `memory.*` from the central API directly. Reason: the `memory.hiddenScrollback` startup rejection (a minute-interval sweep). The ❌ “Persian Arabic-variant normalization toggle” had no consumer and no spec; the only variant-folding behaviour with a natural default is search, so `search.persianVariants` (default on) seeds the Find ی toggle and the Search Everywhere Text tab. Editing text (“Normalize Arabic characters in selection”) stays an explicit action — silently rewriting user text would be data loss.

## D121 — Show Members is lazy, per expand, bounded
Member lists are not cached: each expand of a `.cs` file calls `documentSymbols` (cheap on the server, keeps the list consistent after edits without a save hook). Cap 400 nodes/file. Nested files keep their nesting (no mixed children). The symbol source is replaceable (`explorerTree.memberSource`) so the tree can be tested without a language server.

## D122 — “Project Files” find scope
Resolved at run time from the active file's owning project (`projectService.getProjectForFile`), falling back to the workspace root. “Solution” remains the workspace root (a solution's projects normally live under it; searching outside the workspace would need an explicit directory scope, which exists).

## D123 — Patches are generated in TypeScript
Create Patch builds a standard unified diff from HEAD blobs (`GitService.readFile`) and the working files instead of shelling out to `git diff`, so it works with the fake service in the preview and needs no new `GitOp`/Rust. Accepted by `git apply`. Binary and conflicted files are skipped and counted in the notification. No new dependency.

## D124 — Settings that gained a consumer
`explorer.confirmDelete` (default on), `explorer.hiddenNames` (default = the old built-in list; an override replaces the list), `system.fileReload` (`reload` keeps the old behaviour). “Confirm leaving with unsaved changes” (`system.confirmExit`) already existed. No key-bindings were added for the new actions (Create Patch/Copy Patch/Compare with Clipboard): a documented gap in Rider/VS/VS Code schemes — they are reachable from the Git menu and Search Everywhere.


# Agent X1 — XAML language core

## X1-D1 — Language id `xaml`; `.axaml` stays `xml`
`languageRegistry.ts`: `.xaml → xaml` (new `LANGUAGES` entry, icon `a.xaml` already existed), `.axaml → xml`. Avalonia gets no intelligence, so a plain XML grammar is the honest answer; the status bar (`xaml/StatusNote.tsx`) shows “Avalonia: limited support” for `.axaml`. A `.xaml` file whose root is Avalonia/MAUI/WinUI (`using:` xmlns) stays language `xaml` but runs in **generic mode** (`catalogFor`): Monarch + tag matching + folding + symbols + well-formedness errors, no catalog completion/hover/semantic tokens/schema diagnostics. The status bar names the dialect.

## X1-D2 — Laziness
`xaml/register.ts` (eager, tiny) registers settings, a status widget and listens to `docEvents.opened` + `model.onDidChangeLanguage`; the first `xaml` model runs `import('./host')` which loads the service, the catalog data (6 more dynamic imports) and registers the Monaco providers. The **Monarch grammar is the only XAML code that is always loaded with Monaco** (4 KB minified) because languages must be registered with Monaco before a model exists. Caveat: the preview build uses `vite-plugin-singlefile`, so every dynamic chunk is inlined into `dist/index.html` — laziness is *execution-time* only there. Sizes were measured with esbuild (see PROGRESS).

## X1-D3 — Monaco-free core + thin adapter
`service/*` and `parser/*` and `catalog/*` import nothing from Monaco, the stores or React → they run in node (`scripts/xaml-checks.mjs`, 196 checks) and are reusable by X2/X3. `monacoAdapter.ts` converts offsets ↔ positions with the model, `host.ts` owns per-model controllers (markers owner `xaml` **and** `DiagnosticsStore.set(fileUri, items)` so Problems/Explorer decorations work).

## X1-D4 — Colors of the three new semantic types (both themes stay coherent)
Added to `SEMANTIC_TOKEN_TYPES` **at the end** (existing indices unchanged for the LSP adapter): `xamlPrefix → palette.iface`, `xamlMarkupExtension → palette.method`, `xamlAttachedProperty → palette.number`. Monarch tokens get the same colors (`tag.prefix`, `type.markup`, `attribute.name.attached`; directives and xmlns use `preproc`; `attribute.name.property` uses `prop`). Because the colors come from existing palette entries, Islands Dark/Light and Darcula need no new hex values. No new `Palette` fields were added.

## X1-D5 — Parser recovery rules
Single pass, no dependency. An unterminated start tag (EOF, or interrupted by the next `<`) becomes a leaf flagged `startTagUnterminated` and is **not** pushed — following siblings stay siblings and later end tags stay matched (one error instead of a cascade). A mismatched end tag pops to the nearest same-named ancestor (skipped elements are flagged `unclosed`, one diagnostic each); an end tag matching nothing is reported and ignored. `<` followed by a non-name character is “stray” text. `parseMs` excludes the LineIndex build. Offsets are UTF-16 into the text given (Monaco `getValue()` uses the model EOL so `getOffsetAt` agrees).

## X1-D6 — “Incremental” = cached per version + debounced
Full reparse costs ≈ 6–9 ms warm (≈ 20–30 ms for the first, cold parse) for 5 000 dense lines (≈ 315 KB), far less than the Monaco work around it, so no tree reuse. `parse(text, version, key)` keeps a bounded LRU (8 documents). Typing → 150 ms debounce → parse into the cache → diagnostics at 300 ms (1 s in Power Save). Providers always call `parse` with the live version, so a cache hit is free and a miss is a synchronous parse. **Main thread, no worker**: XAML files are small; a worker would add a second copy of the text and a message round-trip to every completion/hover.

## X1-D7 — Catalog authoring DSL + schema additions
~270 types are authored in a line-oriented DSL (`catalog/dsl.ts`) compiled at load. Reason: hand-writing 270 JSON objects with ~1500 properties is 5× bigger and error-prone. Schema additions on top of the requested interface: `CatalogType.positional` (markup-extension positional parameter names), `strict`, and `CatalogFile { xmlns, enums, statics, directives }`. Property `type` `T[]` means “collection of T” (drives child completion). Enums: 90 names + all 140 colors + cursors; statics for `{x:Static}`.

## X1-D8 — Diagnostics policy (false positives are worse than misses)
Errors only for XML well-formedness and unbound prefixes. Schema *warnings* require: a catalog type with a **complete** base chain, and a catalog property with a `kind` or `enum`. Unknown names are hints (`xaml.diagnostics.unknownSymbols`). Enums whose converters accept aliases/short forms (`Key`, `ModifierKeys`, `MouseAction`, `FontWeight`, `FontStretch`) are never validated; `Auto`/`NaN` are valid doubles; enum comparison is case-insensitive (WPF's converters are). Markup-extension values are never validated. Name scopes = root, `Style`, and every `FrameworkTemplate`. Cap 200 markers. Diagnostics are skipped in large-file mode, above `xaml.maxFileSizeKB`, and when `xaml.enabled` is off (then the status bar says “highlighting only”).

## X1-D9 — Auto-close via content-change, not onTypeFormatting
`onTypeFormattingEdits` only runs when the user setting `formatOnType` is on and cannot position the caret. `watchAutoClose` listens to single-character `>` / `/` insertions on the focused editor and applies `executeEdits` with an explicit selection (caret stays between `<Name>|</Name>`; after `</` the name and `>` are inserted). It never fires on undo/redo/paste/flush. Setting: `xaml.autoCloseTags`.

## X1-D10 — Breadcrumbs / Structure for XAML
`EditorService.registerLanguageSymbolSource(lang, src)` was added; `getSymbolSource()` returns a router when any language source exists (model language → that source, else the LSP source). Smallest change that lets XAML coexist with the Roslyn-backed source without editing agent 3's file. Monaco's own outline/Go-to-symbol also gets a `DocumentSymbolProvider`.

## X1-D11 — Interface mapping (prompt → code)
“DiagnosticsStore” = `features/lsp/stores/diagnosticsStore.ts` (`DiagnosticsStore.set(uri, items)` with LSP `Diagnostic`); “languageRegistry.ts” = `editor/languages/languageRegistry.ts`; “model created/language changed” = `docEvents.opened` + `model.onDidChangeLanguage`; “agent 4's file index” = `features/project/fileIndex.ts` (`fileIndex.files()/absolute()`); “large-file mode” = `DocState.large !== 'normal'`; “Power Save” = `isPowerSave()`; settings are registered with `registerSettings` under Editor ▸ XAML; semantic tokens use `SEMANTIC_LEGEND`. The prompt's `completionContext(doc, offset)` = `service/context.ts`; `catalogFor(rootNs)` takes the root *element* (needs its xmlns scope).

## X1-D12 — Extra catalogs
`<workspace>/.kekenik/xaml-catalog/*.json` + `xaml.catalog.extraPaths`; format in docs/XAML_CATALOG.md; reload on workspace change or action `xaml.reloadCatalogs`. Loading is best-effort (50 files, 2 MB each, errors → one toast).

## X1-D13 — Headless verification
`node scripts/xaml-checks.mjs` bundles the self-checks with esbuild (already a Vite dependency) and runs them, plus Monaco's own `compile()` on the Monarch grammar. The same suite runs in the browser on `#/dev/xaml`.

---
# Agent X2 — Project-aware WPF intelligence

## X2-D1 — A tokenizer-based C# declaration index instead of the C# language server
The real server (Roslyn/csharp-ls) is absent in the preview, costs hundreds of MB on desktop and starts slowly. XAML needs a small, predictable subset (types, members, attributes, usings, base lists, a few body facts), so `csindex/` tokenizes (literals/comments/preprocessor aware, never throws) and parses declarations only. Optional enrichment from agent 3's `SymbolStore` is **not** done (🟡: hover shows index data only).

## X2-D2 — Open vs. closed types
Diagnostics that claim absence ("property not found") are only produced when the whole chain is closed: every base resolved in the index or in `builtins.ts` with a complete member list. Unknown base classes (`ViewModelBase` from a library, `Window`, …) make a type *open*. Unresolved `I…` interfaces on classes are ignored because they cannot add bindable members. Binding diagnostics default to *hint* for the same reason.

## X2-D3 — CommunityToolkit.Mvvm emulation lives in the index
`[ObservableProperty]` on fields (`_name`, `m_name`, `name` → `Name`) and `[RelayCommand]` on methods (`Async` stripped → `IAsyncRelayCommand[<T>]` / `IRelayCommand[<T>]`, `CancellationToken` ignored) add members with `source: 'generated'` (shown as “(generated)”; go-to-definition lands on the field/method). `OnXChanging/OnXChanged` partial hooks are generated as private methods. Partial properties stay declared. A DependencyProperty registration plus its CLR wrapper collapse to the wrapper.

## X2-D4 — Index scheduling: idle slices, not a worker
Parsing is ≈ 1 ms per typical file; a worker would duplicate texts and add message round trips. The loop reads a file, parses, and yields to `requestIdleCallback` whenever 8 ms elapsed. 3 000 synthetic files (30 members each) index in well under 20 s in node (checked); in the browser it is spread over idle time. Open models overlay disk; closed XAML trees are dropped (`trim`).

## X2-D5 — Hooks, not edits to X1's algorithms
X1's `completionContributors` was kept as is. Added: `service/hooks.ts` (hover/diagnose/symbols + `docKeys`), `CompletionEntry.additionalEdits` and `.command` (both mapped in `monacoAdapter.ts`). X1's built-in “unknown element/attribute” hints are filtered for project types by the diagnose hook. X1's 196 checks still pass.

## X2-D6 — Resource scope = WPF's own rules, load order included
`StaticResource` uses load order: an entry of the live file that ends after the usage is a *forward reference* (also across `Window.Resources` placed after the content). Merged-dictionary precedence: own entries > later merged > earlier merged; cycles are cut; external `;component` assemblies mark the scope *incomplete*, which downgrades “not found” to a hint. Dictionaries that exist in the project but are not merged are offered as “(project-wide)” and named in the warning.

## X2-D7 — DataContext: nearest signal wins
Inside one document the nearest `DataContext`/`d:DataContext`/`DataType`/item-template signal beats a stronger signal further out (e.g. a nested `DataTemplate DataType` over the root `d:DesignInstance`); code-behind is the last resort. `ControlTemplate`/`Style` ⇒ unknown on purpose.

## X2-D8 — Rename always previews; undo is the existing WorkspaceEdit history
F2 on `x:Name`, `x:Key`, handler names resolves a plan (XAML + C# identifiers/strings) and shows a dialog (checkboxes per occurrence; C# string literals are only pre-selected on resource-lookup lines). Accepted items become one `WorkspaceEdit` applied by agent 3's `applyWorkspaceEdit` (single undo per model + “Undo” toast); Monaco receives an empty edit, as in agent 3's rename adapter. The dialog is mounted by the status-bar widget component (no shell change). C# type/property renames stay with the C# server (post-rename “Update XAML bindings” was **not** built, ❌ stretch).

## X2-D9 — Interface mapping (prompt → code)
“FileIndexService” = `features/project/fileIndex.ts`; “ProjectModel.kind === 'wpf' or UseWPF” = `ProjectModel.kind` / `properties.UseWPF`; “agent 3's applyWorkspaceEdit” = `features/lsp/applyWorkspaceEdit.ts`; “agent 2's encoding helpers” = `editor/io/encoding.ts` (`decodeBytes`; writing goes through `applyWorkspaceEdit`, which already preserves encoding/BOM/EOL); “agent 7's Structure API” = `EditorService.registerLanguageSymbolSource('xaml')` (X1-D10), enriched through `serviceHooks.symbols`; “Power Save” = `isPowerSave()`.

## X2-D10 — Heap limit of the single-file build
The container's V8 heap limit is ≈ 950 MB and the single-file build (3 800 modules incl. Monaco) peaks near it: after X2 `vite build` died with “heap out of memory” in the chunk-rendering phase. `package.json`/`vite.config.ts` must not be edited, so `.npmrc` sets `node-options=--max-old-space-size=3072` (npm ≥ 9 passes it to every script). A `.gitignore` (`node_modules`, `dist`) was added as well.

## X2-D11 — Demo workspace
`src/demo/wpfSample.ts` adds `src/WpfDemo` (UseWPF, toolkit view model, models, converter, `App.xaml` with merged dictionaries, `MainWindow` (file-scoped namespace) and `CustomerView` (block-scoped namespace), Persian strings and member names). It is listed in the `.slnx`; the `.sln` fixture was left untouched (the legacy-sync self-tests depend on it).

## Agent X3
- **X3-D1 Host:** the platform project is a Next.js + PostgreSQL scaffold while the IDE is a Vite/React/Monaco app that depends on `import.meta.glob`, Vite chunking and `vite-plugin-singlefile`. Porting it to the Next bundler would have risked every earlier agent's work. The IDE lives unchanged in `ide/` (own `package.json`, `node_modules`), is built with `vite build`, and its single-file output is committed as `public/ide/index.html`; `src/app/page.tsx` redirects to it. `tsconfig.json` excludes `ide/` and `public/`. Cost: a manual rebuild step; benefit: zero behavioural change to X1/X2/earlier agents.
- **X3-D2 Pure core, thin Monaco shell:** formatter, colors and refactorings are Monaco-free and run in node (45 checks). Monaco providers (`monaco/providers.ts`) only translate offsets ↔ positions. Reason: weak hardware, no browser in the sandbox — the logic had to be verifiable without a UI.
- **X3-D3 Uniform action model:** one `RefactorAction { available, plan(ctx, io) }` registry feeds the code-action provider, Refactor This, the context menu, the menu actions and the checks. Actions return offset `Change[]` (multi-file capable) which are applied through X2's `toWorkspaceEdit` + agent 3's `applyWorkspaceEdit` (single undo step, Undo toast). Prompts are injected (`RefIO`) so checks script them.
- **X3-D4 Formatter safety:** inline-mode (verbatim) for whitespace-significant content instead of trying to understand `xml:space` semantics per type; canonical-tree comparison as a mandatory post-condition (abort + toast). Formatting never guesses on malformed input.
- **X3-D5 Attribute order is configurable and documented as potentially order-sensitive** (Slider Minimum/Maximum/Value): profiles `default | alphabetical | off`.
- **X3-D6 Snippets:** C# snippets are merged into the existing `snippets.json` (so Live Templates shows and edits them, user overrides by prefix keep working); XAML snippets live in `x3/snippets/xamlSnippets.json` because they need context gating and are not C# live templates. Bodies use fully qualified names so they compile in any namespace/usings context.
- **X3-D7 Templates:** flavor selection through template flags (`#if TOOLKIT/PRISM/REACTIVEUI`) computed from `packageRefs`; View+ViewModel pair uses `$CLASS$View/$CLASS$ViewModel` (type the base name). Generic.xaml and App.xaml edits happen in `postCreate` with re-parse safety instead of in the generic template renderer.
- **X3-D8 Colors completion:** no second color completion provider; X1 already emits `color`-kind entries. Avoids duplicate items.
- **X3-D9 Resource usage counts** come from a regex scan of `{StaticResource|DynamicResource K}` in indexed XAML texts (one pass per index version); labelled “may be referenced dynamically”.
- **X3-D10 Stretch (P3) dropped** to keep the build green and the verified P1/P2 surface honest.

## Agent 10B (completion run 3)
- **10B-D1 No CSS containment on `.island`.** `contain: layout paint` re-anchors `position: fixed` descendants, which breaks Monaco's `fixedOverflowWidgets` (and any future fixed overlay rendered inside an island). We keep `overflow: hidden` + radius for clipping. The optional `data-containment` rule on `.tw-body` stays but excludes bodies that contain a Monaco editor. Rejected alternative: dropping `fixedOverflowWidgets` — then suggest/hover would be clipped by the island.
- **10B-D2 Menus always above anchored popups.** New token `--z-menu-top: 1050` for `.menu`; `.popup` stays at `--z-menu` (1000); tooltips 1100; dialogs 900 (a popup that launches a dialog must close first — `Popup` already closes on outside pointerdown).
- **10B-D3 Terminal split model.** A tab is a *group* of terminals (`TermTab.group`; panes = tabs with the same group, max 4, side-by-side only). The strip shows one tab per group (leader = first pane). No new Platform API: each pane is its own `pty_create`. Rejected: a recursive split tree (more state, no requirement).
- **10B-D4 LSP providers ignore models the server does not know** (`sync.isOpen(model)`), so diff/compare/in-memory models never produce requests. Rename keeps its own handling.
- **10B-D5 Keys:** `terminal.split` = `Ctrl+Shift+5` (VS Code's key, free in all schemes), `git.createPatch` = `Ctrl+Alt+Shift+P`, `git.compareClipboard` = `Ctrl+Alt+Shift+C` (no Rider/VS defaults exist for these).
- **10B-D6 Hunk staging deferred** (not enough budget to do it safely; see REMAINING §1) rather than a file-level imitation.

## D125 — Monaco's global hover-delegate factory is re-pinned after every diff editor (10C)
`setHoverDelegateFactory` is process-global and each `StandaloneCodeEditor` constructor overwrites it with the instantiation service it received; diff-editor inner editors receive a *child* service that is disposed with the diff. `Lazy` caches thrown errors, so the first tooltip/suggest widget after a diff view dies permanently. Deep-importing Monaco internals was rejected (untyped, fragile across versions); creating and disposing a plain editor (global service, never disposed) is public API, ~1 ms and only happens when a diff view opens. Code: `editor/monaco/hoverPin.ts`.

## D126 — Hunk staging builds the *patch from the selected hunks applied to the index text* (10C)
Hunk headers copied verbatim would carry wrong new-side offsets once earlier hunks are skipped. `applyHunks` produces the partial text and `buildPatch(base → partial)` renumbers everything; `git apply --recount` is kept as belt and braces. The patch is written to `.git/KEKENIK_PATCH` (like the commit message file) instead of stdin, so no ProcessService change is needed and Persian paths/content are byte-exact. Unstaging single hunks and line-level staging stay out of scope (REMAINING §1).

---
# AGENT 09A - Tauri foundation decisions

- **D-09A-1 Window built in code from config.** `tauri.conf.json` holds the window (`create:false`, 1360x860, min 960x600, undecorated, shadow, hidden, `#17181a`); `window.rs` calls `WebviewWindowBuilder::from_config(...)` because only the builder can set `data_directory` (WebView2 profile inside `data/webview`).
- **D-09A-2 Readiness handshake.** The window is hidden until the frontend calls `app_ready` (after listeners exist and two rAFs / 150 ms). Rust also flushes queued CLI paths there, so no startup argument is lost. An 8 s watchdog shows the window if the frontend never answers.
- **D-09A-3 Release profile** (`opt-level=2, lto=false, codegen-units=16, panic=abort, strip, no debug, no incremental`). Target machines are weak and CI minutes matter: `lto=false` + 16 CGUs cut link/compile time by several minutes at a few % runtime cost; `opt-level=2` (not 3) shrinks code and compile time with negligible loss because the app is IO/WebView bound; `panic=abort` removes unwinding tables (smaller exe) - a panic hook writes the message to the log first; `strip` + no debuginfo keep the exe small; `incremental=false` because CI builds from scratch and incremental data bloats the cache.
- **D-09A-4 CI scope.** No installer/MSI/NSIS, signing, GitHub Release, tests, lint, clippy or fmt in the workflow: they add minutes without helping to obtain the portable exe, which is the deliverable. They can be added as separate workflows.
- **D-09A-5 Job Object.** `KILL_ON_JOB_CLOSE`; the app assigns itself (covers every descendant, including WebView2) and each spawned child explicitly. Closing the handle is left to the OS, so crashes and Task-Manager kills also clean up. `taskkill /T /F` is used for user-initiated tree kills.
- **D-09A-6 No Recycle Bin.** The `trash` crate pulls a large `windows` feature set (compile time/RAM). `toTrash` is accepted and ignored; deletion is permanent (documented in README-portable.txt).
- **D-09A-7 Binary file IO bypasses JSON.** `fs_read_bytes` returns `ipc::Response` (ArrayBuffer); `fs_write_bytes` receives the raw body with `path` (URI-encoded) and `atomic` headers. Atomic write = temp file in the same directory + fsync + rename, refuses read-only targets, copies permissions, retries rename on sharing violations.
- **D-09A-8 Errors** are strings `CODE: operation path: os error` (CODE = ENOENT/EEXIST/ENOTDIR/EISDIR/ENOTEMPTY/EINVAL/EPERM); the TS clients rebuild `FsError` from them. Symlinks/junctions are reported as the kind of their target (only dangling links are `symlink`) so the Explorer can expand them.
- **D-09A-9 Watching.** notify 8, recursive, one debounce thread per watcher (120 ms quiet / 500 ms max), per-path coalescing (created+deleted vanishes, rename pairs become `renamed`), directory-timestamp noise dropped, defaults ignore `node_modules`, `bin`, `obj`, `.vs`, `.git/objects`, `.git/lfs` plus the caller's globs (`**/x/**` is reduced to the segment `x`; globs with `*` are skipped). Max 16 watchers.
- **D-09A-10 Events.** One shared coalescer (`events.rs`): 24 ms window, 64 KB slices, queue depth 32 (back-pressure), base64. The TS side keeps ONE `listen()` per event name (`EventRouter`) and routes by resource id; it unlistens when the last route disappears. The frontend chooses resource ids so routes exist before the resource starts (no lost first output); output that arrives before the first subscriber is replayed (4 MB cap).
- **D-09A-11 Store.** One JSON file per key, injective Windows-safe names (upper-case `X` -> `^x`, other bytes -> `%XX`, reserved device names prefixed), 8 MB cap, in-memory cache, corrupt files renamed `*.corrupt-*`.
- **D-09A-12 Window state is native**, in `data/settings/native-window-state.json` (physical px, restored before show, clamped to existing monitors, debounced 400 ms). The frontend `window.state` key from `app/windowState.ts` is still written but not used for geometry.
- **D-09A-13 Native file drop vs HTML5 DnD.** On Windows, Tauri's drag-drop handler (needed for real paths) disables in-page HTML5 drag & drop (tab reordering, Explorer moves). Setting `advanced.nativeFileDrop` (default on, restart) lets users pick; Rust reads it from the persisted settings before creating the webview. Drops: Welcome -> open anything; workspace open -> files open as tabs, a folder/solution switches workspace.
- **D-09A-14 `__TAURI_INTERNALS__`** (double underscores) is the real v2 global and what the existing `getPlatform()` checks; the brief's `TAURI_INTERNALS` is the same thing.
- **D-09A-15 CSP.** Exactly the brief's CSP. vite-plugin-singlefile inlines JS/CSS, so Tauri's automatic hash injection is relied on for `script-src`; `style-src` is excluded from modification (`dangerousDisableAssetCspModification`) so `'unsafe-inline'` keeps working for Monaco/xterm runtime `<style>` tags. NuGet goes through native HTTP, so no remote hosts in `connect-src`.
- **D-09A-16 Title bar.** Existing toolbar reused (drag regions, 46x40 caption buttons, #E81123 close). Tauri's drag script already toggles maximize on double-click, so the toolbar's own `onDoubleClick` is disabled under Tauri (two toggles would cancel). The Welcome screen had no toolbar, so a slim `NativeTitleBar` is rendered there (Tauri only).
- **D-09A-17 Executable name.** `[[bin]] name = "KekenikCode"` + `mainBinaryName` => `KekenikCode.exe` regardless of the cargo package name.
- **D-09A-18 Search/PTY/LSP** stay on the web demos (`demo.pty/lsp/search` from `createWebPlatform()` on its own unseeded in-memory FS): search therefore does NOT see the real disk yet (09B).


# AGENT 09B - native PTY, LSP host, search

- **D-09B-1 portable-pty 0.9** for ConPTY: the smallest maintained dependency that wraps CreatePseudoConsole/ResizePseudoConsole and spawns the child attached to it. Its API is blocking, so each session uses two plain threads (reader, waiter) instead of async wrappers; the reader feeds the shared coalescer through `block_on(stream.send())`, which keeps the bounded-queue back-pressure (full queue -> reader blocks -> ConPTY blocks the shell).
- **D-09B-2 One exit event, after the data.** waiter: `wait()` -> 250 ms drain grace -> drop the master (closes the pseudo console, which is what gives the reader EOF on Windows) on a helper thread -> flush the coalescer -> remove from registries -> emit `pty://exit` + `pty://state`. `pty_dispose` suppresses all of it.
- **D-09B-3 Ordering is a client duty.** Tauri runs async commands concurrently, so the TS clients keep exactly one `pty_write` / `lsp_send` in flight per session (coalescing keystrokes per tick). Rust takes a per-session mutex, so frames are never interleaved.
- **D-09B-4 LSP events batch.** One `lsp://message` per stdout read carrying `messages: string[]`; stderr uses the byte coalescer. Frame errors are `lsp://error` events, never fatal.
- **D-09B-5 Framing is a pure module** (`lsp_frame.rs`) with a hard header limit (8 KB) and body limit (64 MB). Oversized bodies are skipped while streaming (never buffered).
- **D-09B-6 Host-side shutdown** mirrors the client: the frontend `LspClient.shutdown()` already sends `shutdown`+`exit`; the host detects a sent `exit` and only waits; otherwise it performs the handshake itself. Restart/back-off stays in `LanguageServerManager` (existing, tested) - a crashed host session is simply replaced by a new `lsp_start`.
- **D-09B-7 Roslyn from nuget.org.** `Microsoft.CodeAnalysis.LanguageServer.win-x64` is published on nuget.org (v5.0.0-1.25277.114 at the time of writing, net9.0, `rollForward: Major`). Version = last entry of the flat-container index (pinned fallback when offline); only `content/LanguageServer/win-x64/**` minus `*.pdb|*.xml` is extracted (~157 MB packed -> much less unpacked). Valid install = marker file `.kekenik-installed` + dll; never re-downloaded. csharp-ls is the fallback for machines with only .NET < 9 and is installed with `dotnet tool install --tool-path`.
- **D-09B-8 Search engine** = `ignore` (walk + .gitignore, no parent/global ignore files, `require_git(false)`), `regex` (no look-around: whole-word is verified after the match), `globset` (`literal_separator`, slash-less globs match any path segment like `platform/glob.ts`). One blocking worker per search; at most 8 concurrent. Default skips: `.git`, and with `respectGitignore`: `bin obj node_modules .vs .idea`, root `packages/` next to a `.sln`, `data/cache`. `.vscode` is searched (it holds useful settings).
- **D-09B-9 Context menus.** A bubble-phase `contextmenu` listener on `window` (so React/Monaco handlers run first and menus they open stay untouched) suppresses the WebView2 menu everywhere except inputs, textareas, selects, contenteditable, xterm's textarea and `.kk-native-menu`. Shift+right-click opens the inspector only in dev builds.
- **D-09B-10 Tauri platform no longer builds the web platform.** The browser preview is unchanged (`getPlatform()` still picks it); only the demo LSP transport is imported for the explicit `demo` server choice.


# AGENT 09B-3 - build fixes, final review, remaining polish

- **D-09B3-1 No two modules whose names differ only by letter case.** `src/ui/contextMenu.ts` (store + imperative API) and `src/ui/ContextMenu.tsx` (the React host) coexisted. Linux resolves `@/ui/ContextMenu` to the `.tsx`; Windows (case-insensitive) matched `contextMenu.ts` first and the CI build failed with `"ContextMenuHost" is not exported by "src/ui/contextMenu.ts"`. The store was renamed to `src/ui/menuStore.ts` (all imports updated; `ContextMenu.tsx` keeps the component). `scripts/check-case-collisions.mjs` runs in the workflow before the build so this class of error is reported in one line.
- **D-09B3-2 `icon.icns` removed from `tauri.conf.json`.** The file never existed (Windows-only target, `bundle.active=false`); the Windows resource compiler only needs `icons/icon.ico`. An `.icns` can be added back when a macOS build exists.
- **D-09B3-3 Search Everywhere rows have a context menu** (`features/search/resultMenu.ts`: Open/Run, Copy File Name, Copy Path, Reveal in File Manager, Copy Name). The row used `onMouseDown` for activation, which also fired for the right button, so a right-click would have executed the result; it is now restricted to `button === 0`.

## Language-server environment variables (D-09B2-3, documented here because the code comments point to it)
Applied by `features/lsp/provisioning/serverEnv.ts` to both profiles; layers: base -> memory (only when `lsp.memoryCapMb > 0`) -> user overrides (`lsp.extraEnv`, `NAME=value` per line, `NAME=` removes). The hexadecimal values are what the .NET runtime expects for `DOTNET_*` GC settings (no `0x` prefix).

| variable | value | justification |
|---|---|---|
| `DOTNET_GCHeapHardLimit` | cap MB in hex (default 1536 MB = `60000000`) | The only setting that makes the runtime refuse to grow past a budget: the GC collects harder and finally throws OutOfMemory inside the server instead of paging the whole laptop. Too small a value (< ~600 MB for big solutions) makes Roslyn unstable, hence the generous default and the setting. |
| `DOTNET_GCConserveMemory` | `7` | 0-9 trade-off: more compacting of fragmented gen2 blocks for a smaller working set, at some CPU cost. 7 is aggressive but not the maximum. |
| `DOTNET_gcServer` | `0` | Workstation GC. Server GC creates a heap and thread per core and keeps much more memory; always wrong on an old 4 GB laptop. |
| `DOTNET_GCgen0MaxBudget` | `600000` (6 MB) | A small gen0 budget keeps the young generation in cache and the working set low; cost: more, cheap gen0 collections. Not applied without a cap (unlimited = user wants speed). |
| `DOTNET_TieredPGO` | `0` | PGO instruments hot methods first (extra JIT work and memory) to optimise later; for a language server the steady-state gain is small compared to the memory it costs on a weak CPU. |
| `DOTNET_TC_QuickJitForLoops` | `1` | Keeps quick JIT (with on-stack replacement) for methods that contain loops, so start-up is fast and no fully optimised code is produced for cold paths. |
| `DOTNET_NOLOGO`, `DOTNET_CLI_TELEMETRY_OPTOUT`, `DOTNET_SKIP_FIRST_TIME_EXPERIENCE` | `1` | No banners / telemetry / first-run extraction in a portable, offline-friendly tool (csharp-ls spawns MSBuild/`dotnet` helpers). |
| `MSBUILDDISABLENODEREUSE` | `1` | MSBuild would leave worker nodes (`dotnet.exe`) alive after design-time builds; with this set nothing outlives the server and the "no orphan processes" check passes. |
| `KEKENIK_LS_MEMORY_CAP_MB` | cap | Informational only (status display); not read by .NET. |


## 10E-D1 — Never send `"params": null` (2026-12-18)
JSON-RPC allows omitting `params`; `null` is invalid for StreamJsonRpc/System.Text.Json (Roslyn) and kills the server process. `JsonRpcConnection` omits the field for `null`/`undefined`. Other servers (csharp-ls, OmniSharp, the demo worker) accept the omission. No Platform signature changed.

## 10E-D2 — XAML-caused generation failures are not retried automatically (2026-12-18)
If any MSBuild output line is `*.xaml(l,c): … MC####`, the generator stops after the current strategy and remembers (project → signature of XAML path+mtime). Auto triggers skip while the signature is unchanged; manual actions always run. Rationale: weak hardware; a heavier strategy cannot fix malformed markup; the previous behaviour spent ~10 s CPU per trigger and re-toasted each time.

## 10E-D3 — `Name` + `x:Name` on one element is an error (2026-12-18)
WPF fails the markup compile (MC3024), so it is severity `error` regardless of the “Duplicate names” setting, reported on the plain `Name` attribute, with a quick fix removing it (x:Name is kept because it is the only form valid for non-FrameworkElement objects).

## 10E-D4 — Debug keys disambiguated by context, not by `enabled` (2026-12-18)
`findConflicts()` only understands `when`. F8/Shift+F8 keep both meanings (Rider) using `debugPaused`. VS Code scheme: `xaml.wrapWith` Ctrl+Alt+W; `git.createPatch` has no default key there (Ctrl+Alt+Shift+P is Search Everywhere).

## 10D-D1 — Pull diagnostics per identifier (2026-12-17)
Roslyn registers `textDocument/diagnostic` once per source identifier and returns only that source for a request. The client pulls every registered identifier (except enc/HotReload/Xaml/WorkspaceDocumentsAndProject/TaskList), keeps the results per (document, identifier) and publishes the merged list. Alternatives (single request without identifier) return nothing unless `fullSolution` is configured.

## 10D-D2 — Rider color scheme as data (2026-12-17)
One table (`riderScheme.ts`) drives both semantic token types and lexical Monarch tokens so C# and XAML look identical. User changes are stored as differences from the defaults (`editor.semanticScheme`, per scheme kind). Light/Darcula defaults are our own hue mapping — Rider's light values were not supplied.

## 10D-D3 — Spawn failure is not a cancellation (2026-12-17)
`startTask` resolves with `error`; `BuildService` maps it to a failed build so the user sees the “Failed to start …” line in the Build window instead of “Build cancelled”.

## 15A-D1 — Deliver protocol groundwork without enabling an unsafe debugger (2026-12-17)
This is a **partial** implementation, not an operational debugger. DapClient uses the existing whole-message transport interface (native framing is Content-Length/UTF-8 in Rust), request correlation, capabilities, timeout/cancellation, events, and error replies to unsupported reverse requests. The standalone fake adapter is explicitly a browser/demo protocol fixture; it never runs .NET. Real debug actions stay disabled/placeholder because launch, lifecycle and breakpoint UI are not implemented. Settings are reserved, not operational. No Rust was modified and no vsdbg integration or download was added.

## 15A-D2 — Handshake and verification boundary
The DAP overview https://microsoft.github.io/debug-adapter-protocol/overview specifies initialize before launch/attach, then initialized before configuration, and allows launch/attach responses to wait for configurationDone. The helper subscribes before launch, does not wait for launch before configuration, and gates optional requests on capabilities. Samsung's README https://github.com/Samsung/netcoredbg confirms DAP support; it does **not** establish all launch argument names. Those remain unverified; do not assume `program`, dotnet-host arguments, terminal handling or attach behavior work on Windows without checking netcoredbg source/docs and a real trace. The fake adapter confirms only a scripted protocol path, not runtime compatibility.

## 15A-D3 — Native transport caveat and memory limits
`platform/tauri/lsp.ts` stop invokes `lsp_shutdown`; `src-tauri/src/lsp.rs` sends JSON-RPC `shutdown`/`exit` and can wait multiple grace periods. This is not a DAP disconnect and cannot guarantee a three-second adapter tree kill. Implement a protocol-neutral immediate disposal/kill or an explicitly DAP-aware stop before enabling real sessions; check child/debuggee cleanup. The framed start path does not call the LSP `serverEnv` memory-cap builder; Rust process defaults apply only to dotnet executables, not netcoredbg. Existing inherited OS environment can still contain DOTNET_GC* and cannot currently be cleared via this transport. Verify and address this before real integration. Discovery validates candidate executables but is not connected to UX; selection and status still need implementation. Search next to dotnet is not implemented.

## 15A-D4 — Preview and build boundary
The cleanup report was absent, so retain existing browser demos and add a clearly labeled simulated DAP preview, not a fake claim of real debugging. Vite allows the Arena `.e2b.app` preview host; the preview server binds explicitly to 0.0.0.0 only when invoked with `--host`. On this 2 GiB sandbox the unmodified initial production build and subsequent builds were killed during bundling; even the existing documented GOGC workaround did not succeed here. No build configuration was weakened or desktop single-file packaging changed to conceal this. Run the production build on a machine with sufficient memory before release.

## 15A-D5 — Continued 15A: source-verified netcoredbg handshake and launch (2026-12-17)
Supersedes the “no real session” portion of 15A-D1: a first implementation is now connected, but **not tested with a real Windows adapter**. The Samsung source `src/protocols/vscodeprotocol.cpp` (https://github.com/Samsung/netcoredbg/blob/master/src/protocols/vscodeprotocol.cpp) emits `initialized` immediately after the initialize response, possibly *before* launch, so `DapClient` remembers that event and the helper subscribes without missing it. `launch` is still sent before configurationDone. The same source accepts `program`, `args`, `env`, `cwd`, `stopAtEntry`, `justMyCode`, and `enableStepFiltering`; executable `program` is run as-is. For a DLL target the implementation sends the configured dotnet executable as program and the DLL as its first argument, instead of relying on the adapter's hardcoded `dotnet` PATH lookup. Attach uses numeric `processId`. These are source observations, not a Windows integration result.

## 15A-D6 — Cleanup, ordering, and remaining safety limits
For serverId `debug-adapter` the TS native wrapper skips LSP shutdown and invokes the existing `lsp_dispose` after a DAP disconnect (2.5-second request timeout); that Rust command kills the process tree. No Rust was changed. Wait for a pending spawn before disposal so stop during startup does not immediately orphan it. The host's queue and OS tree kill are not a proven hard three-second end-to-end bound; adapter crashes and detached debuggees still need Windows inspection. The debug launch passes an empty adapter environment and never calls the language-server memory-cap builder. Inherited `DOTNET_GC*` variables from the parent OS environment are not removed by the current contract; this remains an explicit limitation.

## 15A-D7 — UI and deliberate limitations
Breakpoints are persisted per workspace, synchronized per file, and shown in a dedicated glyph margin; execution location uses a line highlight and arrow. Git/diagnostic line-number and margin decorations remain intact, though combined glyph overlap must be checked on device. The DAP console uses the existing virtual ANSI ConsoleView; variables use a lazy but **not virtualized** recursive tree. Set Variable uses a prompt, not inline editing. The attach picker is a basic tasklist-backed PID prompt, not a polished process browser. `runInTerminal` is explicitly unsupported (advertised false and reverse requests receive errors); selecting integrated terminal warns instead of pretending stdin works. Multi-target selection is a prompt, not persisted beyond restart of the current session. Output browser detection is chunk-based. Conditional/hit/log UI, inline values and advanced features remain 15B work.

Rider F8/Shift+F8 conflict with build error navigation: build navigation is disabled while paused, so step over/out take precedence. VS/VS Code F5 starts/continues, F9 toggles breakpoints, F10/F11/Shift+F11 step; Ctrl+Shift+F5 restarts debugger and Ctrl+F5 remains Run/Rerun. VS/VS Code retain their existing Shift+F5 Stop mapping. Browser preview is scripted and never executes .NET.

# 15B decisions (2026-12-17)

## 15B-D1 — Data tips are a React popup driven by editor mouse events, not `registerHoverProvider`
Monaco hover widgets render markdown only: no expandable tree, no pinning, no “Add to Watches” buttons. The popup uses `onMouseMove` (150 ms debounce, evaluation cancelled on move, hidden after 350 ms unless the pointer is over it). It still follows the spec’s gating: paused only, `debug.hoverEvaluate`, Ctrl in Power Save, no strings/comments/keywords/calls. Evaluating only identifier/member/index chains keeps side effects away from *our* side, but netcoredbg may still run getters (see table).

## 15B-D2 — Evaluate dialog uses a `<textarea>`
A second Monaco instance costs ~10–15 MB heap on the target laptops, would not have the project’s C# context anyway, and the façade makes no cheap “light editor”. Ctrl+Enter, history and result tree need no highlighting.

## 15B-D3 — Capability gating, with netcoredbg’s source-verified capabilities as the idle default
UI fields (condition, hit count, log message, function breakpoints, exception conditions) are shown only when supported. Until a session reports capabilities, `NETCOREDBG_CAPS` (read from the adapter’s source) is used; the live set replaces it and is persisted. A breakpoint carrying a log message is **not sent** to an adapter without log points (sending it would stop execution — wrong, and silent). Client-side log-point emulation via conditions was rejected: it would have to run side-effecting expressions on every hit. Hit counts likewise cannot be emulated safely.

## 15B-D4 — “Log and continue” vs “Suspend”
DAP log points never stop; “log and stop” cannot be expressed with one breakpoint, so the choice is exclusive (a condition/hit count can still apply to a log point where supported).

## 15B-D5 — Evaluation staleness via an epoch counter
`useDebug.epoch` bumps on every stop, continue, frame switch, variable edit and format change. Every async evaluation records it and is discarded on mismatch; watches refresh on epoch change; hover caches are keyed by epoch. No polling anywhere.

## 15B-D6 — Mute, run-to-cursor and force run share one planner
`planSource()` builds the per-file set from the store each time (muted → empty, temp target appended, force → only the temp target). The store is never modified for these modes, so nothing is lost if the adapter dies mid-run.

## 15B-D7 — Stopping an attached session detaches
`disconnect{terminateDebuggee:false}` for attach sessions (Rider behaviour) — killing a production process by pressing Stop would be hostile. Restart is disabled for attached sessions.

## 15B-D8 — `.npmrc` node heap 3072 → 1200 MB
The container has 2 GiB RAM; the old cap let V8 grow until the kernel killed the build while inlining the 7 MB single-file bundle. With 1200 MB `npm run build` completes in ~25 s here. If a future bundle needs more, raise it again or use `GOGC=20 GOMAXPROCS=1`.

## 15B adapter behaviour table (netcoredbg)
| Behaviour | Status |
|---|---|
| Capabilities reported: conditional bps, function bps, setVariable, setExpression, exceptionInfo, exceptionFilterOptions, cancel, terminate | ✅ read from `vscodeprotocol.cpp` (master) |
| Exception filters: `all`, `user-unhandled` (label equals id; UI shows friendly names) | ✅ source |
| `supportsHitConditionalBreakpoints`, `supportsLogPoints`, `supportsEvaluateForHovers`, `supportsValueFormattingOptions`, data bps, gotoTargets, stepInTargets | ✅ source: **not reported** → UI hidden / client-side fallback / ❌ |
| `evaluate` ignores `context` and `format`; implicit function calls are allowed | ✅ source |
| Conditional breakpoint syntax and runtime behaviour (C# expression), unverified-until-load reporting | ⏭ device |
| `exceptionInfo` after `stopped` with `reason: "exception"`: details.message / typeName / stackTrace shape | ⏭ device |
| `setExceptionBreakpoints.filterOptions[].condition` semantics | ⏭ device |
| `setFunctionBreakpoints` name syntax (`Namespace.Class.Method`, overloads, generics) | ⏭ device |
| Output category used for debugger/log messages (`console` vs `stdout`) | ⏭ device |
| Attach to elevated process error text; attach to non-.NET process | ⏭ device |
| `cancel` of an in-flight `evaluate` | ⏭ device |
| `setBreakpoints` for a not-yet-loaded module → later `breakpoint` events flip `verified` | ⏭ device (15A handles the event) |

## 15B keymap resolutions
Rider scheme: Evaluate Alt+F8, Breakpoints Ctrl+Shift+F8, Edit Breakpoint Ctrl+Alt+Shift+F8, Attach Ctrl+Alt+F5, Force Run to Cursor Ctrl+Alt+F9 (Run to Cursor stays Alt+F9, Stop stays Ctrl+F2 via `run.stop`). VS scheme: Evaluate (QuickWatch) Shift+F9 — Shift+F9 is “Debug” only in the Rider scheme, so no clash; Breakpoints Ctrl+Alt+B (Go to Implementation uses it only in Rider); Attach Ctrl+Alt+P. VS Code scheme: Evaluate / Breakpoints / Attach unbound (palette and menus) because the natural keys collide with problem navigation. Each action lists `keys.vs` / `keys.vscode` explicitly so Rider keys never leak into the other schemes.

---

# Agent 16 decisions — XAML x:Name ↔ code-behind

## D16-1 — Which MSBuild targets generate the markup code (read from the dotnet/wpf `Microsoft.WinFX.targets`, main branch)
* `MarkupCompilePass1` (condition: `@(Page)`/`@(ApplicationDefinition)` non-empty) runs the `MarkupCompilePass1` task; with `DesignTimeBuild=true` or `BuildingProject!=true` it sets `ContinueOnError` (“intellisense-only compile”) and adds the task's `GeneratedCodeFiles` to `@(Compile)`.
* `MarkupCompilePass1DependsOn` is **not defined** in that file → `-t:MarkupCompilePass1` alone has no resolved `@(ReferencePath)`. Strategy **a** therefore runs `ResolveReferences;MarkupCompilePass1`.
* For design-time builds the file prepends `DesignTimeMarkupCompilation` to `CoreCompileDependsOn` (when `DesignTimeBuild` or `BuildingInsideVisualStudio` is true); that target calls `MarkupCompilePass1` through `CallTarget`. Roslyn's BuildHost (`ProjectBuildManager`) uses `DesignTimeBuild, BuildingProject=false, BuildProjectReferences=false, ProvideCommandLineArgs, SkipCompilerExecution` → strategy **a2** reproduces that with `-t:Compile`.
* Consequence/risk: `CallTarget` item changes are not visible to the calling target in the same build, so a design-time project load can create the files without compiling them in. Unverifiable here (no .NET SDK/Windows); mitigated by verification + escalation + the editor fallback and recorded in the report (`serverPickedUp`). ⏭ device.
* The generated file name (`.g.i.cs` vs `.g.cs`) depends on the task's design-time mode; both are accepted everywhere.
* `--disable-build-servers` is a `dotnet build/restore` option; for `dotnet msbuild` the equivalents `-nodeReuse:false`, `DOTNET_CLI_USE_MSBUILD_SERVER=0`, `MSBUILDDISABLENODEREUSE=1` are used instead.

## D16-2 — Filtering at the diagnostics store, not only at the Monaco marker
The hook (`registerDiagnosticTransform`) lives in `setDiagnostics`, so Problems, counters, Explorer decorations and editor markers agree. Raw items are kept (`getRawDiagnostics`) — that is how the layer “steps aside” (it never needs to be told the server learned the names) and how generation is verified. A throwing transform falls back to the raw list.

## D16-3 — Downgrade to Hint, never delete
Default mode `hint` keeps the original text plus “generated at build from XAML — regenerate to refresh”; a real typo in a *non-XAML* name stays an error. Matching needs the diagnostic code (message-only fallback only for the English CS0103 text), a quoted identifier from the XAML name set and, for CS1061/CS0117, the code-behind class as the first quoted type.

## D16-4 — `stale` is informational
The markup compiler may leave an identical generated file untouched, so “gen mtime < XAML mtime” cannot be a trigger on its own (it would rebuild on every launch). Triggers use *missing file / missing field* and the *signature* (names+types+modifiers+handlers) of the XAML. After a verified run the XAML mtime is remembered in memory.

## D16-5 — Server awareness heuristic
Completion/hover of the fallback hide when `inspection.ok && server ready && nothing suppressed in this file`. Monaco cannot see other providers' items, so duplicates are avoided by this state rather than by label comparison. Definition stays on (goes to XAML, the server's answer would land in `obj/`).

## D16-6 — Lazy loading
Only settings, actions, the status widget and the (cheap) diagnostics transform are eager. Name maps, providers, the generation service and triggers load when a `.xaml` / `.xaml.cs` document opens (or a `.cs` document once the XAML host exists). A C# file outside a WPF project never loads the XAML host.

## D16-7 — Demo backends
The browser preview has a simulated markup compile (`simMarkup.ts`, `dotnet msbuild -t:…MarkupCompilePass1|Compile` and `dotnet build` of UseWPF projects write `obj/Debug/<tfm>/*.g.i.cs`) and a demo-server rule (CS0103 for undeclared `<id>.Content`-style uses and `InitializeComponent` in `*.xaml.cs`; the demo scan now indexes `obj/**/*.g(.i).cs`). This lets the whole flow (inspection, generation, notification, verification, fallback) run in the preview; it proves our logic, not MSBuild's.

## D17-1 — Marker pipeline is the only path to Monaco markers
Producers publish untouched markers (`markerPipeline.publish(owner, model, markers, origins)`); the pipeline keeps its own raw copy per model and projects it (source → per-code → group → visibility → level → de-dup/cap). Rationale: toggling a setting must be instant and reversible without re-querying servers; the `DiagnosticsStore` stays the raw truth for the Problems window. We take a `model` (not a URI) because `setModelMarkers` needs it and producers already hold it. Debounce 100 ms, only attached models are projected (others lazily on attach) — no polling.

## D17-2 — Per-code override wins over group rules
The brief lists the stages as 2 = per-code, 3 = group but also says “group rules apply before per-code overrides (per-code wins)”. Implemented as: if a code has an override, it is used and the group rule is skipped; otherwise the first matching group applies (group order = precedence, so IDE0051 is “Unused code”, not “Code style”).

## D17-3 — Redraw customised squiggles through an inline decoration layer
Monaco's `squiggly-error|warning|info|hint` are empty overlay divs, so `text-decoration` cannot be applied to them. Instead of re-implementing markers, customised categories disable the native SVG (CSS `!important`) and a per-editor layer adds `inlineClassName: kk-dx-<cat>` on the marker ranges (read from `getModelMarkers`, i.e. exactly what the pipeline published). Categories with the native look generate nothing and have zero overhead. Unnecessary/Deprecated use Monaco's own inline classes (CSS only).

## D17-4 — Overview/minimap marks via theme colors, gutter glyphs via own decorations
Overview ruler and minimap marks are canvas-drawn from theme colors, so they are merged into `defineThemes` (`appearance/themeColors.ts`, empty by default). Monaco draws no glyph for markers, so gutter glyphs are our own decorations (and `glyphMargin` is switched on only while a glyph category is enabled).

## D17-5 — Settings storage: sparse JSON blobs + declarative scalars
Per-category styles are one sparse custom setting (`diagnostics.styles`, deviations only) so “modified”, reset and export are exact and defaults can change safely; scalars are normal definitions. Overrides/groups/sources/level are workspace-capable; blob settings are merged per key across app + workspace layers (workspace wins) in `config.ts` because the store's own layering replaces whole values. No schema bump was necessary (new keys, defaults == previous look); the key prefix `diagnostics.` is versioned implicitly by the validators in `resolveStyles`.

## D17-6 — Instant-apply panels
The new pages write directly to the settings store (like the Keymap page) so the live preview and the real editors update instantly; they do not use the dialog's staged draft. Cancel therefore does not revert them (each row has its own reset; “Reset all” is on Presets).

## D17-7 — Highlighting level is memory-light and session-only
Stored per Monaco model URI in a zustand map containing only deviations from the default level. “Syntax only” hides all diagnostics (Roslyn syntax errors are not distinguishable client-side).

## D17-8 — .editorconfig writer is pure + preview
`editorconfig.ts` is a pure text transformer (CRLF/LF, BOM kept by the dialog, unrelated lines untouched) with an LCS diff preview; the dialog states that this changes real compiler behavior and offers an LSP restart (existing `lsp.restart`), because Roslyn re-reads .editorconfig only through its file watcher.

## D10F-1 — Diagnostic tags are whitelisted (1, 2) at the producer and again in the pipeline
LSP `DiagnosticTag` only defines Unnecessary = 1 and Deprecated = 2, but Roslyn adds Visual Studio extension tags. The old “not 1 ⇒ Deprecated” mapping struck ordinary errors through. `sanitizeTags` is the single whitelist (producer adapters call it; `markerPipeline.apply` enforces it for every owner, including future ones). Unknown tags are dropped, never mapped.

## D10F-2 — Data tips are anchored to the line, hide late, switch slowly, swap only on success
A tip the user cannot reach is worthless. Anchor under the expression's line (no gap), hide delay 800 ms, 450 ms dwell before switching to another expression while a tip is shown, new value evaluated in the background and swapped in only on success (a failing expression keeps the visible tip; Rider-like “nothing for un-evaluable hovers” applies only to the first tip). Monaco's native hover widget is still not used (cannot host a tree / pin).



## Agent 18 — Inlay hints fix + CodeLens (improvement series 1/14)

**Environment:** no `docs/CLEANUP_REPORT.md` → demo backends still exist; nothing could be run against a real Roslyn LS here (no .NET, no Windows). Everything below is verified by type-checking, reading the Roslyn source and unit-style checks of the pure helpers (`scanXaml`, `maskCs`); server behaviour is *assumed* where marked ⏭.

### D-IH1 Root cause of “inlay hints do nothing / settings change nothing” (verified by code reading)
Checked in the order requested:
1. *Server support:* Roslyn LS advertises `inlayHintProvider` statically (resolveProvider) → supported. csharp-ls: **not verified** (⏭ — the new Language Features view shows the real `initialize` result on the device). Unsupported servers now get a permanent message (Settings page, status-widget menu + tooltip) and the labelled built-in “basic hints”.
2. *Client capability/registration:* `textDocument.inlayHint` + `workspace.inlayHint.refreshSupport` were already advertised; the provider was registered after `initialize`. Conversion looked right (Monaco `InlayHintKind` Type=1/Parameter=2 equal LSP's; positions 1-based via `fromLspPos`). Added: label-part commands, resolve textEdits, visible-range handling, never-before-ready, cancel handling.
3. **The actual bug:** Roslyn only returns hints for categories it learned through `workspace/configuration`. The profile answered those requests from `ctx.settings`, the **launch-time snapshot** (`ProfileContext` is built once in `LanguageServerManager.launch`). After a settings change we sent `didChangeConfiguration`, Roslyn asked again and received the *same stale answers*, so no toggle ever reached the server. Fix: `LspClient.liveCtx()` re-reads `getLspSettings()` (+ inlay/codelens settings inside `roslynOptions`) for every configuration request; `LanguageServerManager.pushConfiguration()` sends `didChangeConfiguration` and, 700 ms later (after Roslyn's round trip), fires `inlayHint/semanticTokens/diagnostic/codeLens` refreshes. It is triggered only when `JSON(roslynOptions)` really changed (`externalSettingsChanged`, debounced 250 ms; covers inlay/codelens/power-save changes).
4. Secondary: Monaco's `inlayHints` option was never set by the app → now built in `buildEditorOptions` (so Power Save / large-file mode / model switches cannot override it; `MonacoHost` re-applies on every settings change to all mounted editors).
5. Secondary: `client.isReady` only became true on Roslyn's `projectInitializationComplete`; the 180 s status fallback did not set it. Now the fallback also calls `signalReady()` (otherwise hints/lenses would be withheld forever on a server that never sends the signal).

### D-IH2 Roslyn configuration keys (all in `lsp/profiles/roslynConfig.ts`)
Section = `<csharp|visual_basic>|<group>.<option>` for per-language options (Roslyn `DidChangeConfigurationNotificationHandler.GenerateFullNameForOption`, read from GitHub main). Values arrive as `JToken.ToString()` and are parsed by the option serializer, so JSON booleans are fine. Keys `inlay_hints.dotnet_enable_inlay_hints_for_{parameters,literal_parameters,indexer_parameters,object_creation_parameters,other_parameters}`, `…dotnet_suppress_inlay_hints_for_parameters_that_{differ_only_by_suffix,match_argument_name,match_method_intent}`, `…csharp_enable_inlay_hints_for_{types,implicit_variable_types,lambda_parameter_types,implicit_object_creation,collection_expressions}` are confirmed by the documented `csharp|inlay_hints` block (Zed docs, mirrors Roslyn). `code_lens.dotnet_enable_references_code_lens` / `…_tests_code_lens` follow the vscode-csharp mapping: **⏭ not verified** — the diagnostics view lists every requested section (with `UNKNOWN` for those we answer `null`) to prove them on device. foreach/deconstruction hints do not exist in Roslyn LS options → not offered.
Behaviour change: former single setting “parameter hints only for literals” is now the four category toggles (literals on; object creation / indexers / other off by default = same effective default). Old `lsp.inlay*` / `lsp.codeLens` values are no longer read (not migrated; defaults are equivalent or more useful).

### D-IH3 Settings storage
New declarative defs live under `inlay.*` (`features/inlay/settings.ts`) and `codelens.*` (`features/codelens/settings.ts`) and are registered with the settings registry (pages Editor ▸ Inlay Hints / CodeLens render the generated rows below a custom banner + live preview). Server-only rows are hidden (not greyed) while the server has no inlay support — the registry has no “disabled” row state. Power Save: `disableInPowerSave` (default on) per feature, read from `system.powerSave` (the old `POWER_SAVE_OVERLAY` entries for `lsp.inlay*`/`lsp.codeLens` were removed, the overrides are now user-visible settings).

### D-IH4 Not done / limitations (honest)
- “Hide inlay hints on the selected line”: Monaco gives hints no per-line class → not implemented (setting not exposed).
- Opacity is folded into the inlay colors (`color-mix`) because the hints' CSS class names are generated; colors are applied through `--vscode-editorInlayHint-*` variables scoped by `.vs-dark`/`.vs` editor classes ⏭ verify on device.
- Re-fetch after edits: Monaco's controller already re-requests (debounced) on content changes; the adapter only adds debounced refresh for settings/server refresh to avoid double requests.
- Basic hints (P2) use the CsIndex *parser* (`parseCs`) over **open documents** only (not unopened project files) with a regex call scanner; heuristics, no type info.

### D-CL1 CodeLens architecture
`codelens/registry.ts` (`CodeLensContributor { id, title, settingKey, enabledWhen?, languages, provide, resolve? }`, `codeLensRegistry.register/refresh`), `provider.ts` (ONE Monaco provider merging enabled contributors; debounce-by-delay so Monaco's cancel drops superseded requests; per-key resolved cache with TTL; resolve modes visible/hover(on click)/eager(4 parallel); `maxPerFile`; refresh-on-save keeps the last result moved by tracked decorations while the doc is dirty), `commands.ts` (client command table; `registerCodeLensCommand(id, handler)` is the extension point), `classify.ts` (CsIndex parser → symbol kind/accessibility for target filters, generated/test-file filters), contributors: `lsp` (textDocument/codeLens + resolve; test lenses hidden unless a handler for the command id is registered — Test Explorer should call `registerCodeLensCommand('dotnet.test.run'|'dotnet.test.debug', …)` or register its own contributor), `implementations` (interfaces/abstract members, `textDocument/implementation` on resolve), `git` (blame, off by default), `wpf-codebehind`, `wpf-handlers`, `wpf-bindings` (off by default). The old `lsp.codeLens` adapter in `adapters/symbols.ts` was removed. Disabled contributors are never called; Power Save / size gates return before any request.
Limitations: separator text is replaced via CSS (best effort); Monaco's lens alignment/“compact” line gap cannot be changed (compact = smaller text) → no alignment setting exposed; dimmed zero counts are impossible (single-lens styling) → zero lenses read “0 references” or are hidden. ❌ Lenses inside `.xaml` files (x:Key usages, inferred ViewModel) were not built.

### D-LF1 Language Features diagnostics
`lsp/featureTelemetry.ts` (ring of 20 requests per feature recorded centrally in `LspClient.request`, provider records written by `registerAdapters`, ≤300 configuration sections) → `lsp/diagnostics/featureReport.ts` → `LanguageFeaturesView` as a 4th Output source in Services; action `lsp.showFeatureDiagnostics`; “Copy report” button.


## Agent 19 — Debugger data tips, breakpoint visuals, Protocol Log

**Environment:** no `docs/CLEANUP_REPORT.md` → demo backends still exist (the fake DAP adapter now verifies breakpoints late through `breakpoint` events, labelled DEMO ONLY). No Windows, no .NET and no browser in the build sandbox: everything is type-checked and built; pure helpers (`tipGeometry`) were executed in Node; UI behaviour is **not exercised** (⏭ device checklist). Root causes below were found by **code reading**, not by a live event trace (a temporary trace could not be run), so they are “identified defects”, not “reproduced on Windows”.

### D19-1 Data tip vanished — causes found in the old `dataTip.ts` / `DataTipHost.tsx`
1. The popup opened in a *loading* state and was **removed when `evaluate` failed** (keywords, type names, out-of-scope locals) → “opens and disappears immediately” (the owner hovered keywords).
2. Leaving the token armed an 800 ms hide timer, but **every other token crossed on the way to the popup** re-armed a 450 ms “switch” timer that evaluated and swapped/closed the tip under the pointer; a late evaluation could replace the tip while the pointer was already inside it.
3. `useDebug.subscribe` closed the tip on every `epoch` bump, and `refresh → selectFrame` bumps it again right after a stop.
4. `cancelEvaluations('hover')` is a prefix match and also killed pinned tips' `hover:pinN` channels.
Rewrite: evaluate first, show on success only; one close timer + convex-hull safe zone (token ∪ popup); a window-level watcher only while open; pinned channels renamed `pinN`.

### D19-2 Portal + constant key + `position: fixed`
The tip is portalled into `document.body` (no ancestor `overflow`/`transform` can clip or re-base it), has pointer events, and keeps one React key so updates never unmount it.

### D19-3 Monaco hover is switched off, not intercepted
Per-provider interception is impossible (Monaco merges providers internally). While a tip is pending/open the editor's `hover.enabled` is set to `off` (previous value restored), hideHover is triggered. Trade-off: no documentation hover on the *same editor* during that moment; given back when evaluation fails or the tip closes.

### D19-4 Breakpoint visuals — causes
* The old model drew every breakpoint that was not `verified` as a hollow outline; `verified` is only set by an adapter, so **before any session every breakpoint was hollow**. New model (docs/DEBUGGER_UI.md): “valid” (filled) without session, “unverified” (gray hollow) only while a session runs.
* `engine.ts` (diagnostics appearance) switched `glyphMargin` **off** again when diagnostic gutter glyphs were disabled → breakpoint glyphs could vanish. It no longer writes `false`.
* Fixed-size glyph with `margin: 3px 0 0 3px` → misaligned for other line heights/DPI. Now centred pseudo-elements.
* Breakpoint line tracking used decoration index == breakpoint index; with fold-header drawing that would move the wrong breakpoint, so tracking now uses a separate invisible decoration set.

### D19-5 “Unverified forever” — matching
Events were matched **only** by `adapterId`. If the adapter does not return ids in `setBreakpoints` answers, or reports ids that differ, nothing ever matched. Now: id, then normalised `source.path` (`debugPathKey`: `\\`/`/`, drive-letter case, `\\?\` prefix) + line (sent or moved line); `stopped.hitBreakpointIds` also verify. Moved lines are applied and the original is remembered (`requestedLine`) for the tooltip. **Assumed, not verified:** netcoredbg includes `id` in `setBreakpoints` answers and sends `breakpoint` events with `reason: "changed"` when it binds pending breakpoints; the Protocol Log is the tool to confirm this on the device (checklist item 12).

### D19-6 Protocol Log replaces the old “DAP trace” tab and the “DAP Preview (Demo)” tool window
Removed: `DemoPanel.tsx`, tool window `debugProtocolDemo`, action `debug.protocolDemo`, the `state.trace` string and `appendTrace`. Capture lives in `dapLog.ts` (ring + 12 M-char ceiling, no timers while no viewer is mounted; the viewer is notified at most every 150 ms). Capture is parsed on arrival (JSON.parse of every message — only while enabled). stderr = the transport's `onLog(line, 'stderr')` stream only. Also removed as dead code: `features/stub.ts` and `shell/PlaceholderToolWindow.tsx` (no importers).

### D19-7 Pinned tips are floating, not line-anchored
Pins keep their screen position (draggable) instead of following the line on scroll — simpler and never detached from the pointer; they are dimmed while re-evaluating after each stop.

### D19-8 Not done
Dragging a breakpoint glyph to another line; keymap entries for the Protocol Log action (menu / palette only).


## Agent 20 decisions
### D20-1 Storage layout and addressing
`<appData>/history/<wsHash>/<pathHash>/{manifest.json,<rev>.bin}` plus `<wsHash>/index.json`. `wsHash` = hash of the normalised workspace root (`_external` for files outside it), `pathHash` = cyrb53 of `normalizeKey(path)` (folder names only; the manifest stores the real path). The per-workspace **index** exists so “Recent Changes” and “Recover deleted” do not open thousands of manifests; it is written debounced (4 s) and atomically. Content hash is SHA-256 (WebCrypto) with a cyrb53 fallback.
### D20-2 Never on the typing path
Triggers only enqueue. The single serial queue runs jobs via `requestIdleCallback` (timeout 800 ms); only snapshots that protect a running operation are urgent. Save passes the written bytes (no re-read).
### D20-3 Baseline revision
The first save of a file with no history would otherwise only contain the *edited* text. On the first clean→dirty transition we read the disk content and store it as “Original”.
### D20-4 Deletion = marker revision
A deletion adds a revision with `deleted:true` and no blob; retention never removes the newest real version, so “Recover Deleted Files…” always has something to restore.
### D20-5 Git hook is a wrapper of `getService().exec`
One place covers every Git UI. It snapshots files from the cached `git status` (≤ 400, non-deleted) plus open buffers. Rename/move is recorded as deletion marker under the old path + snapshot under the new path (folders: markers only).
### D20-6 Journal ≠ history
Recovery entries are one JSON per dirty buffer, deleted on save/dispose; they hold the *unsaved* text, history holds saved states. Disk-change detection uses mtime+size, not a hash (reading the file at every journal write would defeat the idle design).
### D20-7 Exit decision in one module
`recovery/windowLifecycle.requestExit()` replaces the inline confirm in `platform/tauri/shell.ts`: dirty + hot exit remember → flush journal and close without asking; dirty + `system.confirmExit` → the same Save / Don’t Save / Cancel dialog as tab close; confirmation disabled → close and discard (the user turned the prompt off). The handler always calls `preventDefault()` and destroys the window itself.
### D20-8 Cleanup design
Preview and apply run `dotnet format` per step (whitespace / style / analyzers / all) through `DotnetService.exec` (cancellable, bounded ring buffer, low-memory env: `MSBUILDDISABLENODEREUSE`, `DOTNET_CLI_USE_MSBUILD_SERVER=0`, `UseSharedCompilation=false`). Text steps are done by us (model edit when open, disk otherwise) because they are trivial and exact; LSP steps need the server’s document, so they only run on open documents (documented in the dialog). Without a project for the path only `whitespace --folder` is attempted.
### D20-9 Keymap conflict
`Ctrl+Alt+Shift+L` was the CodeLens toggle in all three schemes. Cleanup Code gets it (Rider/VS Code, as requested); the CodeLens toggle moves to `Ctrl+Alt+Shift+Y`. VS uses its own `Ctrl+K Ctrl+E`. Show History `Alt+Shift+H`, Recent Changes `Alt+Shift+C` in all schemes (no conflicts found by grep).
### D20-10 Format on save
`saveService` now runs registered formatters when either the legacy `editor.formatOnSave` or `format.onSave !== 'off'`. The LSP formatter is a registered pre-save formatter bounded to 3 s per step; `dotnetFormatWhitespace` runs after the save (debounced 2 s, one at a time) and reloads only a clean document. Recommended: `lsp`.
### D20-11 Demo backend
`dotnet format` is simulated in `simDotnet.ts` (trailing whitespace only, documented report shape) so preview/apply can be exercised in the browser preview. Clearly labelled “simulated” in its output.


## Agent 21 decisions (Test Explorer)
### D21-1 Module map
`types/store/filter/listTests/trx/stackLinks/scan/selfChecks` are pure (Node-checkable); `staticDiscovery/discovery/resultsStore/runner/debugTest/commands/scopes/runConfig/editorIntegration` touch the platform; UI = `TestsPanel/TestDetails/StatusIcon/StatusWidget/tests.css`. `register.ts` only registers metadata; everything else is dynamically imported on first use (panel, first C# document, action).
### D21-2 CsIndex mapping
The prompt’s “CsIndex” is `features/xaml/project/csindex`; it is WPF-project-bound, so static discovery calls its parser (`parseCs`) directly per file (quick regex pre-filter, bounded walk, yields every 12 files). Nested types get VSTest-style `Outer+Inner` names.
### D21-3 Matching real names to static entries
xUnit lists FQNs, NUnit/MSTest list bare method names (assumed, ⏭). Match order: exact id → unique `.suffix` → unique bare name. Static entries not in the real list are dropped only if at least one static entry matched (otherwise naming did not align and dropping would empty the tree).
### D21-4 Filters
Methods `FullyQualifiedName=`, theories `~` base name (per brief), classes/namespaces `~Ns.Class.` (trailing dot avoids prefix collisions). Escapes `\ ( ) & | = ! ~`; comma → `%2C` (assumed). Long selections are split into several runs below 6000 characters.
### D21-5 One run at a time
The queue is global and sequential (not only per project) — safer on weak machines, still satisfies “one run per project”.
### D21-6 Debug flow
`VSTEST_HOST_DEBUG=1`, first `Process Id: N` line → `DebugSession.start(undefined, pid)`; no PID within `tests.debugTimeoutSec` → host killed. Disabled when the `debug.attach` action is missing or the platform is the browser demo (no native adapter). After the process dies the attached session is stopped (detach).
### D21-7 Persistence
`<appData>/cache/tests/<cyrb53(project)>/state.json` (results + cached `--list-tests`) and `runs/*.trx` (newest `tests.keepRuns` kept). Results are debounced-saved after each run and restored on discovery without re-running.
### D21-8 Editor
Lens contributor id `tests` (setting `codelens.tests`); handlers `dotnet.test.run|debug` registered with the CodeLens command table, which keeps the server’s own test lenses hidden (they use other ids). Gutter glyph uses the right glyph-margin lane to coexist with breakpoints. Failure markers are errors, owner `tests`, at the first stack frame with a source path.
### D21-9 Run configuration
New `RunConfigType` `dotnet-tests`: `projectPath` (empty = all test projects) and `args` = raw filter. `RunService.run` and `DebugSession.start` delegate to `tests/runConfig.ts`.

## Agent 22 — MSBuild editing, Project Properties, IntelliSense, launchSettings
### D22-1 Own range-preserving scanner instead of the DOMParser
`project/parse/xml.ts` (DOMParser) drops source positions and the XAML parser is XAML-specific, so `msbuildxml/scan.ts` is a ~220-line tolerant scanner (never throws, returns issues). Every edit and IntelliSense feature uses it; the DOM parser stays for model loading (agent 4) untouched.
### D22-2 Interface mapping
Spec names → code: DotnetService.supportedTfms() ✔ same; “prompt 20 Local History” = `features/history/hooks.ts › historyHooks.beforeOperation`; “agent 4 evaluation” = `ProjectModel.properties` (hover) + our own `provenance.ts` (per-property origin needs file attribution the evaluator does not keep); “NuGet window services” = `NuGetService`/`NuGetApi`; run-config re-read = `reloadProject()` after each launchSettings write (configs are derived from the project model).
### D22-3 Tool window, not an editor tab
Editor tabs are path-based (`groupsStore.TabModel.path`); a virtual tab would touch tabs, session restore and the editor island. The properties editor is therefore a lazy bottom tool window (`project-properties`, mounted only while visible). Launch settings is a page of the same window.
### D22-4 Conditional groups are never edited silently
`setProperty` only matches unconditional groups/elements; a value that lives only in a conditional group produces a new unconditional property (the UI badge says “conditional — not editable here”). Explicit `condition` option targets/creates the exact group.
### D22-5 Open buffers are patched, not overwritten
When the file is open the edit is a minimal `pushEditOperations` (undoable). A clean buffer is saved with `saveDoc({raw:true})` (skips trim/final-newline so formatting is untouched); a dirty buffer stays dirty and a toast says so.
### D22-6 Language id `msbuild` with its own Monarch grammar
Highlights `$()/@()/%()` and keeps XML token names so existing themes apply. Registration is try/catch-guarded in `registerLanguages` so a grammar mistake cannot break Monaco loading. Extensions moved from `xml` to `msbuild` in `languageRegistry` (no other code keyed on `xml` for these files — grepped).
### D22-7 JSON schema helpers without a JSON worker
`jsonEdit.ts` is a ~290-line JSONC scanner/editor shared by the form editor and the completion provider. The completion/hover providers are registered on `json` but answer only for launchSettings.json / global.json, and only start after such a file is opened.
### D22-8 Catalog honesty
The property catalog (~210) contains only properties I am confident exist; invented placeholder entries were removed during review. Docs are one-liners written from memory of the MSBuild/SDK docs, not fetched — verify wording before publishing.
### D22-9 Diagnostics sink
Markers go through `markerPipeline` only; wiring into `DiagnosticsStore` (Problems panel) was not done (needs its Diagnostic shape; recorded as 🟡 in PROGRESS).

## Agent 23 decisions (Publish Wizard & .resx)
* **Interface mapping** (prompt → code): “MSBuild XML editor from prompt 22” = `features/project/msbuildxml/editor.ts` (`MsbuildXmlEditor`) + `io.ts` (`writeFileText`/`editProjectFile`); “ProcessService” = `platform().process`; “DotnetService low-memory flags” = `DotnetService.flags()`; “existing MSBuild parser” = `BuildAccumulator`; “agent 4's namespace algorithm” = `computeNamespace()`; there is no custom-editor API, so one was added (below).
* **Custom editor = overlay, not a new tab type.** `.resx` stays an ordinary document (tabs, sessions, Local History, dirty tracking keep working); `ResxOverlay` is rendered over the still-mounted Monaco host. XML view = hide the overlay. Cost: the hidden Monaco model exists too (small for resx). Alternative (separate tab kind) would have touched tab/session/save code for little gain.
* **Grid writes go through `writeFileText`** (Local History snapshot, Monaco-model-aware, BOM kept) with a debounced autosave (0.8 s, setting) rather than per-keystroke writes; unmount flushes. Chosen so each snapshot is a meaningful state and weak disks are not hammered.
* **Own range-preserving resx scanner** instead of DOMParser/serialiser: serialising would reformat the header/schema and lose comments' exact bytes. Edits touch only value/comment/name ranges.
* **Zip via PowerShell `ZipFile.CreateFromDirectory`**, not a JS zip and not `Compress-Archive` (reasons in docs/PUBLISH.md): lowest memory in our process, forward-slash entries.
* **Explicit `-r`/`--self-contained` are passed together with `-p:PublishProfile`** so a profile that lacks them (or a restore mismatch) cannot silently produce a different layout; `-p:Version` is always global.
* **Trimming for WPF/WinForms is disabled in the UI and an error in validation** (SDK ids NETSDK1168/1175 quoted from documentation, unverified here).
* **`Kk*` properties** in the pubxml for Kekenik-only options (extra files, version, zip) rather than a sidecar file: one file per profile; MSBuild ignores unknown properties. Visual Studio keeps them on re-save (unverified).
* **x:Static completion reads the `.resx` directly, CsIndex is not touched.** CsIndex parsing of a generated Designer is irrelevant for key lists and would not work before the Designer exists; the contributor is synchronous, so a per-project cache is warmed asynchronously (first request may be empty). Whether CsIndex already indexes `*.Designer.cs` was not checked (no exclusion was found by grep).
* **Designer output** replicates the VS 2022 `StronglyTypedResourceBuilder` layout (block namespace, `Runtime Version` header). Collision policy (`_` prefix) is ours; the real generator reports an error. Resource base name = designer namespace + resx file name (matches SDK manifest naming for the default layout; custom `LogicalName`/`DependentUpon` setups are not modelled).
* **New `.resx` template without the XSD schema** (resheaders only): `ResXResourceReader` and VS accept it; the neutral's header is copied verbatim for culture files, so projects with the full header stay consistent.
* **Unused-resource scan is textual and capped** (8 000 files / 2 MB each / only pairs of known Designer classes kept in memory).
* **Settings default CSV delimiter = semicolon + BOM** (Excel with Persian/European regional settings).

## Agent 25A — XamlPreviewHost decisions
* **Separate .NET process, not in-process rendering.** A webview cannot render WPF; the owner has the SDK/runtime. Framework-dependent (`--self-contained false`, ≈0.3 MB, `RollForward=Major`) so any newer desktop runtime (e.g. 11) works and the ZIP stays small. WinExe + `AttachConsole` only for `--selftest` (no console flash when spawned without CREATE_NO_WINDOW).
* **Framing = the LSP `Content-Length` framing already implemented in `src-tauri/src/lsp_frame.rs`** → 25B can reuse the Rust/TS framing code. Flat JSON with `type` discriminator, numeric `id` (a string id is rejected).
* **Newest wins per kind** (render vs hitTest). A queued hitTest must neither cancel a queued render nor mark the running render stale (found by re-reading the first version).
* **Plain `Uid="kkN"` instead of `x:Uid="kkN"`.** Both set `UIElement.Uid` (x:Uid is aliased to it by `UidPropertyAttribute`); the plain attribute needs no `x` prefix declaration and no alias handling. A user `x:Uid`/`Uid` is mapped and never replaced. If the parser ever rejects Uid, the loader retries once without uids (warning). Only UIElement types get one (`Setter`, `Style`, brushes do not), decided by reflection on the resolved type.
* **XamlReader "restrictive" mode rejected** after reading `RestrictiveXamlXmlReader` in dotnet/wpf: it is an *allow-list* (primitives, `DependencyObject`s in `System.Windows.*`, ResourceDictionary, StaticResourceExtension) and would reject Style, Setter, Binding, x:Static, x:Uid. Untrusted workspaces get a text-level deny-list instead (ObjectDataProvider, XmlDataProvider, XamlReader, Process, …). It is a mitigation, **not** a sandbox; documented as such.
* **Edit-map preprocessing instead of a DOM rewrite.** Edits are applied to the original text and every parser (line, col) is mapped back by offset; this keeps the user's formatting, works on malformed XAML (tolerant scanner) and survives multi-line attribute removal.
* **Private resource dictionary, temporarily merged into Application.Resources during parsing.** WPF resolves `{StaticResource}` at parse time through the logical tree being built and Application scope only; an external dictionary cannot be injected otherwise. It is removed right after `Load` (try/finally) and attached to the host `Border` for dynamic lookups, implicit styles and templates. Converting every StaticResource to Dynamic was rejected: `Binding.Converter` and other non-DP properties reject DynamicResource.
* **Merged dictionaries are lifted out and flattened.** They are loaded by the host with its own preprocessing (works for dictionaries with `x:Class`/events and for file URIs) in document order into the private dictionary (later wins). Precedence differs slightly from nested WPF semantics; acceptable for previews.
* **Missing resource ⇒ retry with {DynamicResource}** (max 12 attempts), not a crash and not a hard failure; missing *converters* remain errors.
* **Unknown types become placeholders** (Border/Grid/TextBlock) with only layout attributes kept; third-party/local controls render as red boxes of the right size until phase 2 assemblies are available. Keyed resources of unknown types are removed and their references turned dynamic.
* **Window is never shown**: content is moved into a Border; its resources are shared with a `ContentPresenter`; chrome is not drawn (Width/Height are treated as the content size, like the Blend artboard).
* **Phase 2 safety**: both `loadAssemblies` and `trusted` are required; path allow-list (projectDir/assemblyDirs); shadow copies in %TEMP% so `bin\` is never locked; no collectible ALC (WPF's XAML type cache would pin it anyway) → changed assembly ⇒ `restart:true`.
* **Memory**: GC after every render (RenderTargetBitmap leak mitigation), previous tree released at the *start* of the next render (so hitTest keeps working), restart after 150 renders or 700 MB, caches bounded (16 dictionaries, 3 temp PNGs, 5 000 elements), no timers except the per-render watchdog.
* **CI**: setup-dotnet 8.0.x + `dotnet publish` both `continue-on-error: true`; the packaging step copies the output only if `XamlPreviewHost.exe` exists, so a host failure can never block the main artifact (documented in README-portable.txt and BUILD.md). `EnableWindowsTargeting=true` in the csproj lets the host compile on non-Windows machines (used for the verification above).
* **No src-tauri/TypeScript change** in this part (no new settings yet: the declarative settings, actions, keymaps and menus belong to 25B where the UI exists).


## Agent 25B — XAML Preview tool window & editor integration (series part 9/14)

* **D-25B-1 Framing in TypeScript.** The brief says “reuse the framing code used for LSP/DAP”; that code lives in **Rust** (`platform/tauri/lsp.ts` only moves whole messages), while the host is spawned through the generic `ProcessService`. A 90-line `FrameDecoder`/`encodeFrame` (`preview/frames.ts`, chunk-list based, 64 MB / 8 KB limits as in the protocol) was written instead of adding Rust commands (no `src-tauri` change). Verified by `scripts/xaml-preview-checks.ts`.
* **D-25B-2 Interface mapping.** Brief → code: `ProcessService.spawn` ✔ (`ProcessHandle.write/onStdout/onStderr/onExit`, raw bytes), `DialogService.saveAs + fs.writeBytes` ✔, “diagnostics pipeline” = `markerPipeline.publish(owner, model, markers)` (owner `xaml-preview`), `ResourceIndex` = `WpfProject.res` (`scanLive`, `resolveSource`, `appFile`), project model = `getRuntime().projectFor(path)`, Structure window = `features/search/panels/StructurePanel` (generic symbol list; hover is reported through `preview/bridge.ts`, selecting a row moves the caret → caret sync), Services window gets a node, XAML tab/Explorer/editor context menus edited in place.
* **D-25B-3 Background is CSS.** The host is always asked for `background:"transparent"`; checker/white/dark are painted behind the `<img>`. Switching is instant (no re-render) and *Copy/Save* keep alpha. The protocol's `background` field stays available for a future “render with background” export.
* **D-25B-4 No workspace-trust feature exists** in this code base, so assembly loading is gated by `xaml.preview.loadAssemblies` (default off) **plus** a one-time per-workspace confirmation (`preview/trust.ts`, KeyValueStore key `xaml.preview.assemblyTrust:<root>`). `trusted:false, loadAssemblies:false` is sent explicitly otherwise so the host's sandbox deny-list applies. If a trust service arrives, change `isAssemblyTrusted` only.
* **D-25B-5 Latest-wins in the client, not only in the host.** One render in flight + one waiting (replacing the older waiting one). The host's own cancel logic is a second line of defence. Bounded memory on weak machines (one PNG in flight).
* **D-25B-6 Lazy host / `restart` hint.** On `restart:true` the host is *stopped* after the result is delivered and started lazily by the next render (instead of an immediate restart) — no process sits idle after a hint.
* **D-25B-7 Runtime-missing detection** = early exit before the handshake (stderr / exit code patterns, otherwise a precise “exited while starting (code N); most often the .NET 8+ Desktop Runtime is missing” message). `DOTNET_DISABLE_GUI_ERRORS=1` is set so the apphost cannot pop a modal dialog — **assumed hostfxr behaviour, verify on device**.
* **D-25B-8 “Open in new tab” = Split Preview.** A true editor-tab custom view would need a new tab kind in the groups store. The P2 *Split Preview* (right-docked pane inside the editor group, same pattern as the resx overlay) was implemented instead and the toolbar button is labelled accordingly.
* **D-25B-9 Hidden ⇒ idle.** The controller attaches listeners only while a preview view is mounted; hiding the last view cancels timers, clears markers and starts the idle-stop timer (`xaml.preview.idleStopMinutes`). Refresh “While typing” is downgraded to “On save” in Power Save and large-file mode.
* **D-25B-10 Dependency re-render** is driven by the editor's *saved* transition (`docEvents.dirtyChanged`) against the dependency set of the last request (App.xaml + merged dictionaries from the ResourceIndex). Files changed on disk outside the editor do **not** trigger a refresh (⏭ could use the workspace watcher).
* **D-25B-11 Test seam.** `PreviewHostClient.setTransportFactory` exists only for `scripts/xaml-preview-checks.ts`; production never calls it.
* **D-25B-12 Settings category** `Editor ▸ XAML Preview` (own page with *Test host* / *Restart* / *Forget trust* + generated rows).

## Agent 26 — Postfix templates, Bookmarks, MVVM refactorings (series part 10/14)
* **D26-1 Interface mapping.** Brief → code: Monaco `CompletionItemProvider` ✔; “CsIndex/hover cache” for type knowledge ✘ — CsIndex lives inside the WPF runtime (`WpfProject.cs`) and has no per-file query API, and hover is async; postfix therefore uses *file-local heuristics* (`exprKind.ts`) and ranks unknown types lower. The MVVM engine creates its **own** `CsIndex` per request (cached by text) so it works for every C# file, not only WPF projects. Project info: `useProjects` models (`nullable`, `implicitUsings`, `packageRefs`), nearest project by directory prefix. Package add: `NuGetService.install` (CPM aware). Glyph “column agreed in prompt 19” → Monaco glyph-margin lanes (breakpoints Left, bookmarks Right).
* **D26-2 Postfix replacement.** Item range = `.partial` only (Monaco item ranges must be single-line); the expression is deleted by `additionalTextEdits` and re-inserted inside the snippet. This supports multi-line expressions and gives tab stops without a trigger command (`InsertAsSnippet`). A command is used only by `.sel` (select the expression). Assumption to verify on device: Monaco applies `additionalTextEdits` that end exactly where the item range starts without cancelling the snippet.
* **D26-3 Postfix tokens.** `$EXPR$ $END$ $LEN$ $name$`; `$LEN$` resolves to Length/Count when known, else a `Length|Count` choice. A bare `}` is not escaped in snippet text (only `\` and `$`), `}` is escaped inside placeholders. User templates override built-ins with the same key; stored as `custom` JSON + dedicated panel (the generated JSON textarea stays as a raw editor).
* **D26-4 Keymap resolution.** F11 (Rider) / Ctrl+K Ctrl+K (VS) / `Ctrl+K Ctrl+Alt+K` (VS Code). The extension-style `Ctrl+Alt+K` is taken by `git.commitWindow` in the VS and VS Code tables, so it is not stolen. Shift+F11 = Show Bookmarks in Rider only (step-out in VS / VS Code). Numbered chords and `Ctrl+digit` only in the Rider table (`Ctrl+digit` switches editor groups in VS Code). Next/Previous = `Ctrl+Shift+F2` / `Ctrl+Alt+Shift+F2` (no existing binding uses them).
* **D26-5 Bookmark storage.** `platform.store` key `bookmarks:v1:<normalized root>`, 600 ms debounce + `registerFlush`; cap 500 (toggle refuses with a toast). Moved lines are written back 250 ms after edits (event driven, no timers otherwise). Explorer rename/move hooks sit beside the existing breakpoint hooks in `explorer/fileOps.ts`.
* **D26-6 Search Everywhere.** `ALL_ORDER` in `search/controller.ts` became a mutable exported array so features can add providers; bookmarks are on the All tab only (a dedicated tab would need SeTab/UI changes).
* **D26-7 MVVM planners = offers.** `listOffers` runs every planner and offers only those that return an edit; `compute` re-runs the planner at apply time on the fresh buffer ⇒ idempotent and no stale offsets after the async dialogs / package restore. Preview = confirmation dialog with the list of changes (Monaco code actions have no native preview).
* **D26-8 MVVM conventions.** INPC plumbing is appended at the end of the class (`protected virtual OnPropertyChanged`, `protected bool SetProperty`; `private` in sealed classes); known base classes (`ObservableObject`, `ViewModelBase`, `BindableBase`, …) are assumed to provide the plumbing. Property → `[ObservableProperty]`: the field takes the property's place, is renamed to `_lowerCamel(Name)` with in-class references renamed on a comment/string-masked copy; non-generator attributes become `[property: …]`. Without the toolkit the command action emits an `ICommand` property and a separate action creates `RelayCommand.cs` (block namespace, WPF `CommandManager`).
* **D26-9 Resource rules.** No timers, nothing loaded before the first C# model; MVVM lightbulb skipped in Power Save (auto trigger) and for files > 400 KB; postfix scan bounded to 4 000 chars and 500 KB files. No `src-tauri` changes, CI untouched.
* **D26-10 Verified vs assumed.** Verified under node (esbuild bundle of the pure modules): 43 postfix checks, 48 MVVM checks; `tsc --noEmit` and `npm run build` pass. **Assumed / not run in a browser:** Monaco behaviour of the completion ranges, lightbulb invocation of the registered command, glyph-lane rendering and CSS badges, keymap chord parsing of `Ctrl+F11 1`, drag-and-drop in the tool window, NuGet install flow, RelayCommand.cs creation.

## Agent 28 — Visual .editorconfig, WPF Assets, Dependencies
* **D28-1 Environment.** No `docs/CLEANUP_REPORT.md` ⇒ demo backends still exist, but none were extended: the new features use the real platform services and degrade (messages) when `dotnet`/network are absent. The browser preview cannot run `dotnet list package`; the UI shows the explained failure.
* **D28-2 Interface mapping.** Prompt “EditorConfig resolver (agent 2)” = `editor/io/editorconfig.ts` (`EditorConfigResolver`, lower-casing, no origin tracking) → origin tracking needed line numbers and case-preserved values, so `ecEffective.ts` re-implements the chain walk on top of the *same exported* `globToRegexSource` (identical glob semantics). “MSBuild editor (prompt 22)” = `MsbuildXmlEditor` + `editProjectFile`. “LSP refresh hook” = FS watcher → `didChangeWatchedFiles` (nothing to add). “Diagnostics appearance table” = action `diagnostics.openSettings` (linked, data not shared: the appearance table is about squiggle rendering, not severities).
* **D28-3 Minimal-diff text edits instead of a parse/serialise model** for .editorconfig (`ecModel.ts`): the format is line-oriented; touching only the edited lines is the only way to guarantee comments/spacing/EOL/BOM identity. Write path = `writeFileText` (history snapshot, model edit, save only if the buffer was clean).
* **D28-4 Catalog policy.** Only keys documented by Microsoft that the author was sure about are in `catalog*.ts` (≈130). Uncertain ones were left out on purpose: `dotnet_style_prefer_collection_expression` (value set not certain), `csharp_style_allow_*_experimental` family, `csharp_space_*` rarely used variants, language-specific VB options. Unlisted keys are never touched and show up only as optional “unknown key” hints. “Default” badges exist only where the documented default is known; the “Microsoft defaults” preset is generated from them with `silent` severity.
* **D28-5 Raw stays default**; Visual is opt-in per file or by setting (spec: “Raw is the normal editor”).
* **D28-6 Build action semantics.** SDK-style WPF: default `None` glob covers every file, so Resource/Content/EmbeddedResource are written as `None Remove` + `<Action Include>` (what VS writes). **Assumed from SDK documentation, not verified on a Windows machine.** Legacy (non-SDK) projects get only the Include.
* **D28-7 Thumbnails** are object URLs of ≤64 px PNGs (not data URIs) so a 300-entry LRU stays small; dimensions come from file headers (PNG/GIF/BMP/JPEG/ICO/WebP; SVG from attributes). Hover previews use `data:` URIs because Monaco’s Markdown renderer only accepts those for local images (CSP `img-src data:` is already allowed).
* **D28-8 Dependency data.** `dotnet list package --format json` shape is taken from Microsoft docs (SDK ≥ 7.0.200) and parsed tolerantly (case-insensitive keys, all fields optional). **Not verified against an installed SDK here** (no .NET in this sandbox). A `Consolidate`/`Update` always goes through `NuGetService.update` (existing, CPM-aware) instead of a second edit path.
* **D28-9 Graph layout** is in-house (no library): Tarjan SCC → edges inside an SCC are drawn but excluded from layering → longest-path layers → ≤4 barycenter sweeps (stops early at 0 crossings). Rendering is one SVG string (`graphToSvgBody`) shared by the view (event delegation on `data-id`) and the export, so the picture and the export can’t diverge.
* **D28-10 Resource rules.** Everything lazy: overlay = one regex for other files; hover provider registered on the first XAML/C# tab; drop listeners only while the Assets window is mounted; no timers anywhere (the match counter yields with `setTimeout(0)` per 8 000 files and is cancelled on unmount); checks are manual with timeout/cancel/8 MB cap; Power Save: hover off, match counts only for the selected section.

## Agent 24 — Hot Reload & Binding Errors
* **D24-1 Interface mapping.** Prompt names → code: run-session machinery = `features/run/runService.ts` (`RunService`, `planRun`); settings registry = `features/settings/registry.ts` (`registerSettings` + `SettingDefinition`, read with `getSetting`); status bar = `statusBarWidgets.register`; tool window = `toolWindows.register`; debug console tap = `debug/session.ts` `hook()` (DAP `output`); XAML DataContext inference (X2) = `xaml/project/core/dataContext.ts` (`dataContextAt`, `bindingParts`); “Create property” quick-fix = `xaml/x3/refactor/bindingFix.ts` run through `x3/monaco/runner.ts`; Local History = `history/service.ts` `snapshotPaths`.
* **D24-2 Hot Reload is a flag on the normal run path**, not a second runner: `RunConfig.hotReload` / `RunService.run(cfg, {hotReload})` only swap the plan (`dotnet watch run …`, no prebuild) and attach the watch state machine, so stop = tree kill, tabs, env, history and the Services window behave as for `dotnet run`. Restart = `RunService.rerun` (new session of the same config, keeps the hot flag).
* **D24-3 All `dotnet watch` text in one table** (`hotreload/patterns.ts`), watch-prefixed rules only match lines that start with “dotnet watch” so application output cannot fake a state; compile-error and rude-edit-prompt rules are the only unprefixed ones. A pre-filter skips app lines that contain neither “error” nor the prompt. Strings are from documentation (⏭ verify).
* **D24-4 Rude edits.** Default = `--non-interactive` + `DOTNET_WATCH_RESTART_ON_RUDE_EDIT=1` (documented behavior: restart without a prompt); the status item shows “restarting automatically”. “Ask” mode keeps watch interactive and answers `y`/`n` via stdin — offered because the spec wants Restart / Rebuild-when-ready; unverified on device, so not the default. “Rebuild when ready” = answer `n` (keep running) and restart later from the status menu.
* **D24-5 XAML is detected, not assumed.** After a XAML save we wait `xamlDetectMs` (2.5 s) for watch output; if watch reacted we do nothing (double restarts avoided), otherwise apply `xamlChangeBehavior`. The learned value is per session (status tooltip) — persistence across sessions was rejected because it can change with SDK updates.
* **D24-6 Save trigger.** `autosaveAfterDelay` re-uses the editor’s `autosaveDelay` value but with its own timer that exists only while a watch session is live and only saves *dirty* docs matching `cs|xaml|razor|cshtml|css|js` under a live project (never the user’s global autosave mode, never clean files). `manual` = action only.
* **D24-7 Debug interplay** is enforced in `unavailableReason()` (both in the action and in `RunService.run`), with a visible explanation; the run-widget item is disabled and states why in its label (menu items have no tooltip field).
* **D24-8 Binding output route.** ConsoleTraceListener (stdout) is the primary route because the Run console already captures stdout and it works for Run without a debugger; DAP `output` events are a feature-detected bonus. The inserted code is guarded by `#if DEBUG`, placed before `base.OnStartup` (a `StartupUri` window is created inside it), idempotent via `DataBindingSource` detection.
* **D24-9 Grouping/dedupe key** `kind|path|Element.Property|dataItemType` (target `Name` excluded so the same pattern on two instances collapses). Ignore patterns store the key in `bindingErrors.ignored`. Verbose WPF trace chatter is dropped by default (`noise`).
* **D24-10 Linking** reuses the parsed XAML of the WPF project service instead of reading files; confidence thresholds High ≥ 9 / Medium ≥ 6 (max natural score 14). DataContext inference can throw on exotic markup — swallowed per binding.
* **D24-11 Number meanings are not trusted.** Kind classification prefers message text, falls back to numbers; explanations are keyed by number for display only.
* **D24-12 Demo.** No `docs/CLEANUP_REPORT.md` ⇒ demo backends exist: `platform/web/simWatch.ts` prints a canned, labeled `dotnet watch` transcript including two binding traces so widget/panel are exercisable in the browser preview. It is not a model of real watch behavior.
* **D24-13 Template leftovers.** `src/utils/cn.ts` (imports packages that are not dependencies) came from the empty starter template, not from the project; removed so `tsc` is clean.


## Agent 27 — Decompiler, External Tools, Scratch files (series part 11/14)
- **D27-1 Virtual documents are cache files.** Editor tabs/documents are path-based (`groupsStore`, `documents.ts`). Instead of a parallel URI-keyed document system, `kk-metadata://…` URIs are a *logical* handle (Monaco model for peek + editor-opener hook) that maps to a read-only file under `<data>/cache/decompiled`. Read-only comes from `isVirtualReadOnly(path)` (registered metas, the cache folder, Roslyn `/MetadataAsSource/`). Cost: file IO per document; benefit: tabs, session, find, folding, status bar all work unchanged.
- **D27-2 Server-specific strings** (`csharp/metadata`, `workspace/textDocumentContent`, `experimental.csharp.metadataUris`) are kept in `decompile/metadata.ts` (`METADATA_REQUESTS`) and `lsp/clientCapabilities.ts`, not in adapters; profile interface untouched to avoid changing both profiles blind. Requests are tried in order and failures fall through (no server detection needed).
- **D27-3 Roslyn:** `navigate_to_decompiled_sources` was hard-coded `false`; it now follows `decompile.serverFirst` (default on). Assumption: Roslyn then returns `file:` URIs in a `MetadataAsSource` temp folder. If Roslyn instead returns `csharp:` URIs, the same `csharp/metadata`/`textDocumentContent` path applies. Unverified.
- **D27-4 ILSpy fallback resolves types from hover text + usings** because LSP gives no assembly identity for an empty definition result. Candidates are verified by actually running `ilspycmd -t` (bounded by `decompile.maxCandidates`) instead of scanning all assemblies. Reference-pack DLLs are mapped to runtime implementations (they only contain stubs).
- **D27-5 Decompiled cache files are not sent to the language server** (`DocumentSync`): avoids diagnostics for generated code and extra memory. Consequence: no server navigation inside decompiled text (documented limitation).
- **D27-6 External tool argument safety:** split first, expand second; spawn with argv; no `cmd /c`. “Through shell” = PowerShell with single-quoted literals (the only quoting scheme without special cases); terminal mode types a line, quoting per profile.
- **D27-7 External tool storage as two `custom` settings** (app and workspace scope) so import/export, reset and workspace overrides of the settings system apply; a dedicated page renders the table. Dynamic actions `externalTool.<id>` are re-registered when either value changes.
- **D27-8 `startCustomRun`** added to `runService.ts` (generic Run-window session) instead of faking `RunConfig`s; used by external tools (output mode) and scratch runs.
- **D27-9 Extension points added:** `explorer/menus.ts › registerExplorerMenuContributor`, `editor/ui/docBars.tsx › registerDocBar` (banners above an editor).
- **D27-10 Scratch strategy B is never assumed:** SDK major ≥ 10 plus a probe run per SDK version, cached in the KeyValueStore. Strategy A comments out real `#:` lines because a normal build rejects them.
- **D27-11 UTF-8 for Persian output** in strategy A via a generated module initializer; strategy B cannot be altered without touching the user’s file (documented).
- **D27-12 Explorer view “Scratches”** is rendered before the “no workspace” empty state so scratches work without an open solution.

## Agent 10G decisions

- **D10G-1 Problems from in-process analysers** go through `problems/extra.ts` (zustand, keyed owner → path), not `DiagnosticsStore`: that store is re-projected into Monaco markers by the LSP adapter, and the .csproj / scratch producers already publish markers through `markerPipeline` (duplicate squiggles otherwise). `ProblemSource` gained `'project' | 'scratch'`; the Problems row prefixes any non-LSP source.
- **D10G-2 XAML Preview key in the VS scheme** is `Ctrl+Alt+Shift+V` because VS owns `Ctrl+Alt+P` (Attach to Process, already bound to `debug.attach`). Rider / VS Code keep `Ctrl+Alt+P`.
- **D10G-3 Unstage hunk without a reverse flag:** `buildUnstagePatch` produces a forward patch from the index text to “HEAD plus the hunks that stay staged”, so `GitOp.applyPatch` keeps its signature (no `-R`).
- **D10G-4 Go to Related keys:** `Ctrl+Alt+Home` (JetBrains “Related Symbol”) / `Ctrl+Alt+Shift+Home` for code-behind, same in all three schemes (no conflicts per audit).


## Agent 10H — Completion pass, new icon, New ▸ resx / File
* **D10H-1 Icon pipeline.** The supplied 1254² transparent PNG is the single source; every size is a Lanczos *down*-scale (the 1024² master is the largest output, so nothing is up-scaled). Output set mirrors Tauri's `tauri icon` desktop set (PNG 32/64/128/256/512, Square*Logo, StoreLogo, `.ico`, `.icns`) produced with ImageMagick + a tiny Node ICNS writer (PNG-in-ICNS chunks `ic07…ic14`); no new dependency. The title-bar mark uses the 64² PNG (crisp at 22 px on 2× displays); the favicon is a 4 KB data URI so the single-file build stays self-contained. `tauri.conf.json` puts `icons/icon.png` first because Tauri's default window icon on non-Windows is the first PNG in the list.
* **D10H-2 resx templates live in the template library** (JSON + text asset) instead of a bespoke command, so they get the New-item dialog, collision check, namespace-independent rendering, legacy-csproj update + Undo, and appear in Settings ▸ File and Code Templates for free. The header text is a copy of `features/resx/template.ts::NEW_RESX` (kept in sync by the check: both contain `text/microsoft-resx`). Culture companions are *options* (`if:` files) rather than separate templates, defaulting to Persian only.
* **D10H-3 “File” template** is a normal template with `extension: ''` and the new optional flag `anyExtension` (affects only validation text/placeholder). Missing extension = warning, not error: `Makefile`, `LICENSE`, `Dockerfile` are legitimate.
* **D10H-4 Top-level New ▸ entries** `config.resx`, `config.resxSet`, `general.file` are shown next to “Folder” and filtered from the Config/Other submenus to avoid duplicates (`TOP_LEVEL` in `explorer/menus.ts`).
* **D10H-5 Vite SSR self-check runner** (`scripts/run-vite-check.mjs`) instead of extending the esbuild runner with a glob plugin.

## Agent 10I
* **D10I-1 Multi-line trigger:** a search is multi-line when the pattern contains a line break (typed with Shift+Enter) or, in regex mode, an `\n`/`\r` escape. No extra toggle — keeps single-line searches on the fast per-line path. CRLF is folded to LF for matching, so one pattern works on both line-ending styles.
* **D10I-2 Structure “Inherited” source:** the language server's type hierarchy (`prepareTypeHierarchy` + `supertypes`) plus the base file's document symbols, instead of a new LSP request; bounded (4 levels, 12 base types), computed only while the checkbox is on and the Structure window is mounted. Overridden and private members are not repeated.
* **D10I-3 Contrast:** accessibility wins over the exact Rider token values for secondary text: dark `--text-2` `#9a9ea5`, light `--text-2` `#5f6371`, light `--warn` `#a96a00` (WCAG AA on every surface). Syntax colours (Rider scheme) untouched.
* **D10I-4 Browser harness:** see PROGRESS ▸ 10I; `jsdom` for `scripts/audit.mjs` is installed with `npm i --no-save` (package.json untouched).


## Agent 29
* **D29-1 Interface mapping:** “CsIndex” = `getRuntime().allProjects()[].cs` (`WpfRuntime`/`CsIndex`), with a bounded text-scan fallback for DbContexts; “DotnetService” = `src/features/dotnet/service.ts`; “TaskRunner” = `startTask`; “virtual-document mechanism” = `decompile/virtualDocs.ts` + `metadata.ts`; “prompt 22 editor” = `project/msbuildxml` (`editProjectFile`).
* **D29-2 Generated node** is a lazily loaded `generated` NodeKind below each project; files are ordinary `file` nodes with `data.generated` so open/reveal/search keep working; modification paths (menu, delete, rename) are filtered. Scan is name-based and bounded; it never reads contents.
* **D29-3 Read-only** is decided by a pure path classifier added to `isVirtualReadOnly` (setting `generated.readOnly`), not by a per-file registry, so Go to Definition / search results / recent files are read-only too. `DecompiledBar` skips these paths; `GeneratedBar` owns the banner.
* **D29-4 Watching:** the workspace watcher ignores `obj`; a dedicated watcher per *expanded* Generated node (max 3) + a hook on finishing build/run/restore tasks, both throttled, stopped on workspace change.
* **D29-5 Emit toggle** keeps the output under `obj/` (`$(BaseIntermediateOutputPath)Generated`) to avoid double compilation; disabling removes the path only if unchanged. Pure `planEmit` is separate from the UI so it is Node-checkable.
* **D29-6 Server-generated documents:** strings live in `generated/serverDocs.ts` (profile-style), merged into `METADATA_REQUESTS`; assumed Roslyn names, unverified; failure is silent (location dropped).
* **D29-7 EF tool resolution:** portable `--tool-path` first (no global state), then `dotnet ef`; `--json` only if `migrations list --help` mentions it; text parsing is the fallback and tolerates `(Pending)` markers.
* **D29-8 EF secrets:** connection strings never persisted, never logged (masked), only in memory; Drop Database always needs two confirmations; other destructive confirmations follow `ef.confirmDestructive`.
* **D29-9 EF runner** reuses `startTask`; commands are argument arrays (no shell quoting); migrations folder is snapshotted to Local History before commands that write files; list refresh after success.
* **D29-10 Rust:** new `system_process_stats` with its own `System` (CPU deltas), flat tree rows, no threads; TS falls back to `memory()` if the command is missing. Not compiled here (no cargo) — documented in RUST_NOTES.
* **D29-11 Sampler lifetime = panel lifetime** (hidden windows unmount) with a `setTimeout` chain, ring buffers sized from interval × window, warm-up sample dropped, history kept after the process exits and when the window is re-opened for the same target.
* **D29-12 Debuggee PID** from the DAP `process` event (`debug/session.ts` one-line hook + `performance/debugPid.ts`), falling back to the PID box; netcoredbg behaviour ⏭.
* **D29-13 dotnet-counters** mode is probed (`monitor --format` → JSON lines; else `collect` + tail with 2 MB rotation; else table parsing); counts are treated as per-interval values and accumulated for totals; units normalised to MB.
* **D29-14 Keys** (all three schemes): `Ctrl+Alt+Shift+G` generated code for class, `+E` Entity Framework, `+M` Performance Monitor; no collisions found in the scheme tables (`+P` is git patch).
* **D29-15 Demo:** `platform/web/simEf.ts` (labelled) simulates install/list/add/remove/update/script/drop; `WebSystem.processStats` returns synthetic numbers named “(demo)”.


## Agent 30
* **D30-1 Interface mapping:** “DotnetService/TaskRunner” = `features/dotnet/service.ts` + `taskRunner.startTask`; “PtyService” = `platform.pty` (used by `terminalStore`); “LanguageServerManager” = `features/lsp/LanguageServerManager.ts`; “DebugSession” = `features/debug/session.ts`; “Preview host” = `features/xaml/preview/hostClient.ts`; “ExternalTools” = `features/externalTools/runner.ts`; “settings store” = `state/settings.store.ts` (trust keys read from `appValues`); no CLEANUP_REPORT.md exists, so demo backends remain (the demo workspace is trusted automatically in the browser preview; `?restricted` turns that off).
* **D30-2 Guard at the platform object, fail-closed.** Instead of sprinkling checks over ~25 call sites that spawn programs (and missing the 26th), `installTrustGuards` wraps `platform.process/pty/lsp` and only lets an allow-list of harmless programs through while restricted. Explicit `requireTrust`/`checkTrust` calls exist where a nicer message or no retry loop matters (terminals, LSP launch, debugger, preview host, external tools, actions).
* **D30-3 Git while restricted:** hooks and fsmonitor are disabled with `-c` on every call (hooksPath → a non-existent folder) instead of asking per commit; commits succeed without hooks and a one-time notice says so. Reason: no modal in the commit flow, no way to forget to ask, hooks are the main git execution vector.
* **D30-4 Trust settings are app-layer only** (`appValues`), so a workspace settings file cannot grant trust.
* **D30-5 `startupPrompt`:** `always` = prompt until trusted; `untrustedOnly` = prompt only for folders without a remembered decision (`trust.restrictedPaths`); `never` = silent Restricted Mode.
* **D30-6 New Project** adds its new folder to the trusted list and runs `dotnet new` inside `runWithTrustBypass` (no workspace is open at that moment, so everything would be refused).
* **D30-7 Updates:** SHA-256 via `certutil` (no new Rust crate, small attack surface in Rust); download reuses `lsp_install::download`; the helper is PowerShell because it must outlive the exe, can be read by the owner, and needs no extra binary; the helper breaks away from the app’s kill-on-close job (`JOB_OBJECT_LIMIT_BREAKAWAY_OK` + explicit flag). Version source of truth for the UI = `src/app/version.ts` (package.json says 0.0.0 and must not be edited).
* **D30-8 Spell checker:** nspell + inline worker; English bundled as raw text (a dynamic import inside an iife worker breaks the build: “UMD and IIFE output formats are not supported for code-splitting builds”); results go through `markerPipeline` as a new owner `spell` (hint by default, so the pipeline’s visibility/underline settings apply); underline style is not a spell-specific option.
* **D30-9 Verified vs assumed:** verified = `tsc`, `vite build`, `scripts/agent30-checks.ts` (trust matching, allow-list, semver, manifest, tokenizer: all pass), nspell + the bundled English dictionary in Node (185 ms, ≈16 MB heap, suggestions work). Assumed = everything native (Rust compiled? no), PowerShell helper behaviour, Persian dictionary behaviour in nspell, all UI in a real browser/WebView2 (not exercised in this run).

## Agent 10J (2026-12-23)

* **D10J-1 — Load failures are a first-class state, not a log line.** The language server's own log is the only place Roslyn reports that a project could not be loaded; `lsp/loadHealth.ts` parses it. Alternatives rejected: asking Roslyn (`workspace/diagnostic`) per project (no reliable signal), running `dotnet restore` on every open (slow on weak hardware, runs package code). Cascading semantic errors in a failed project are *replaced by one explaining hint* rather than silently dropped, so the user is never left with a clean-looking but unanalysed file.
* **D10J-2 — Auto-restore is on by default but guarded.** Runs once per distinct failure set, only in trusted workspaces (restore executes MSBuild targets from packages) and not in Power Save Mode; a failure is explained and never retried silently. A user-facing on/off setting is deferred (REMAINING).
* **D10J-3 — Reflection beats hand-written catalogs.** The built-in catalog stays (it has docs and works in the browser/demo), grows by 80 common types, and on Windows is *merged additively* with what `XamlPreviewHost.exe --dump-catalog` reflects from the installed WPF and (trusted workspaces only) the project's build output. Chosen over a second protocol message so it also works while the preview is closed, and over a Roslyn-based approach (Roslyn knows only referenced metadata, not xmlns mappings/attached-property conventions).
* **D10J-4 — Preview degrades property-by-property.** One property WPF rejects must not blank a whole valid page: the attribute is blanked in the original text (offset-preserving) with a warning, at most 8 per document.
* **D10J-5 — `src/utils/cn.ts` deleted** (template leftover importing packages that are not dependencies; nothing used it).
* **User-facing explanation of the SkiaSharp message** (for the report): *“Package SkiaSharp, version X was not found. It might have been deleted since NuGet restore”* means `obj/project.assets.json` still lists the package but it is no longer in `%USERPROFILE%\.nuget\packages` (cache cleaned, restore interrupted, or a very long path). Fix: `dotnet restore` (now automatic); if it fails the version may not exist on any configured feed (check `NuGet.Config`, VPN/offline, or change the `PackageReference`).

## Agent 31 (Tool window sidebar: choose which icons are shown)

* **D31-1 Interface mapping.** The prompt's `layout.sidebar` / `stripeConfig` / `ToolWindowDescriptor` / shared `ContextMenu` map to: `state/layout.store.ts` (`stripeConfig`, `sidebar:{version,pending}`), `shell/toolWindows.ts`, `ui/ContextMenu.tsx` + `ui/menuStore.ts`. No `CLEANUP_REPORT.md` exists ⇒ demo backends exist; none were needed (the feature is pure UI + persisted layout).
* **D31-2 Pure model in `state/sidebar.ts`.** All rules (placement, move, step, presets, migration, overflow) are functions without React/stores, so they are checked under node (`scripts/agent31-checks.ts`, 25 checks) and the UI stays thin.
* **D31-3 Sparse config + defaults rule.** `stripeConfig` stores only entries the user (or the migration) touched; everything else derives from the descriptor (`defaultVisible` default **false**). This makes the “future windows are hidden by default” rule automatic. Moves renumber (and thereby make explicit) only the destination slot.
* **D31-4 Anchor vs stripe slot.** `anchor` still decides where the panel opens; the left stripe's lower group also lists `bottom`-anchored windows (it did before). “Move to ▸ Left bottom” = anchor `left`, group `bottom` (a stripe position, not a split panel); “Bottom” = anchor `bottom`. `anchorOf(id)` replaces every `descriptor.anchor` read in the store/host so moved windows open on the right side.
* **D31-5 Temporary icons are derived** (`hidden && active`), not stored: nothing to clean up, impossible to leak an icon.
* **D31-6 Migration never removes.** Pre-update layouts get `legacyConfig` (all visible, old order preserved) + a pending flag; the dialog's Esc / Keep Current just stamp the version. A user who never answers keeps everything and is asked again next start (version stays 0 on disk).
* **D31-7 Workspace override** = one hidden workspace-scope setting (`sidebar.workspaceVisible`, string[]) instead of a second full layout. Menu/page edits go to the override while it exists; “Use app-wide sidebar” clears it. `autoPresetByProjectKind` (default off) writes the WPF preset into it once per workspace when no override exists. The other `sidebar.*` options are workspace-overridable settings too.
* **D31-8 ContextMenu extensions** (shared component, restyle-safe: classes `.menu-header/.menu-filter/.menu-sticky` in `sidebar.css`): `keepOpenOnClick` + builder re-run in place (`refreshMenu`), `header`, `pinned`, `sticky:'bottom'` (footer outside the scroll area so it is reachable in a 768-px-high window), optional filter field (input focus, printable keys stay in the field, arrows/Enter/Esc still navigate). The “initial highlight” effect no longer depends on `items`, otherwise every toggle would reset the highlight.
* **D31-9 Overflow without measuring.** Capacity = floor((height − 48)/(button+gap)) − 1 (slot for the overflow button); a single ResizeObserver on the `<nav>`; state is set only when the observed height changes. Open windows are never moved into the overflow.
* **D31-10 Hover-to-reveal is CSS only** (6 px hot edge, the stripe overlays instead of resizing the islands; `:hover`/`:focus-within`/drag keep it open). No JS timers.
* **D31-11 Reset Layout (`window.resetLayout`) no longer touches stripe order/visibility** (it only reset the old `stripeOrder`); use “Sidebar: Reset to Default”. Chosen so “Reset Layout” cannot hide icons the user chose.
* **D31-12 Find Action titles** of `toolWindow.toggle.<id>` changed from “Toggle X Tool Window” to “Tool Window: X” (old wording kept as alias) to match the requested “Tool Window: Git”.
* **D31-13 Shortcut text** in menus = real binding of the active keymap (`getKeybindingLabel`), falling back to `Alt+<shortcutIndex>`. Note: Usages, TODO and Structure share `shortcutIndex: 7` (pre-existing); not changed here.
* **D31-14 Verified vs assumed.** Verified: `tsc --noEmit`, `npm run build`, node self-checks (25), a jsdom smoke run of the real App (stripe contents by default, menu opens with 27 windows + 7 headers + filter + sticky footer, toggle keeps the menu open and updates check + icon, hide shows the Undo toast, filter narrows, Esc closes, temporary icon appears/disappears, icon menu sections, move to right stripe, “All Tool Windows” has no checkboxes, migration dialog renders). NOT verified (no real browser/Windows here): pixel layout, drag & drop, ResizeObserver overflow, hover-to-reveal, 125–200 % DPI, WebView2 behaviour, persistence across a real restart — all in WINDOWS_TEST_CHECKLIST “Agent 31”.


## Agent 32 — UI overhaul: context menus, components, tokens (improvement series)

* **D32-1 — Environment.** No `docs/CLEANUP_REPORT.md` ⇒ demo backends and `#/dev/*` routes still exist, so a gallery route `#/dev/ui-kit` was added. No Rust change. No Windows, no working browser (Chromium downloaded, system libs missing) ⇒ visual results are code-verified only; every visual claim in PROGRESS is 🟡/⏭.
* **D32-2 — Keep the legacy token names.** ~30 feature CSS files use `--bg-menu`, `--hover`, `--selection`, `--border`…; they stay as aliases/roles in the theme files, new roles are additive (`--bg-popup`, `--border-strong`, `--accent-text`, `--focus-ring`, `--scrim`, `--elev`). Hover/pressed/selection became **translucent** so one token works on islands, menus, inputs and tabs (JS readers of `--selection` — terminal theme — only need a CSS color and get one).
* **D32-3 — Default accent `#3574f0` → `#3370e6`.** White text on the old blue measured 4.28:1 (fails AA); the new one 4.56:1. Rider's exact hue is not required (“don't copy JetBrains assets”). `--accent-text` is a separate role for text/links on surfaces. Presets were chosen/darkened so white or black text reaches ≥ 4.5:1 and `readableOn()` picks the better one for custom colors.
* **D32-4 — Hairlines: real borders, not `box-shadow: 0 0 0 1px`.** The brief suggested shadow hairlines. In Chromium borders are snapped to whole device pixels (stay crisp at 125/150 %), a 1 px spread shadow is anti-aliased and looks blurry at fractional DPI. Menus/popups/dialogs use `border` + one `--elev` shadow; separators are `border-top` rather than a 1 px-high background. Window zoom (`appearance.zoom`) can still blur; unchanged.
* **D32-5 — Scrollbars:** removed the global `scrollbar-width`/`scrollbar-color` because in Chromium ≥ 121 they disable `::-webkit-scrollbar` styling (hover growth and rounded 10 px thumbs are impossible with them). Firefox is not a target.
* **D32-6 — Submenus are siblings, not children.** `MenuPanel` returns `<><div.menu/>{submenu panel}</>`. A `position: fixed` descendant of an element with `contain`/`transform` is positioned against that element, which is why the old code could not animate or contain the menu. Key events no longer bubble from a submenu to its parent (the parent was already stopping propagation); focus moves explicitly (`onCloseSelf` → parent focus).
* **D32-7 — Hover bridge = safe triangle + grace timer** (pointer origin recorded while on the row that owns the open submenu; entering another row inside the triangle (origin, near-top, near-bottom corner of the submenu) delays the switch ≤ 280 ms; entering the submenu cancels it). Cheaper and more predictable than a full-height invisible bridge element.
* **D32-8 — Auto filter threshold.** The filter field now appears automatically above 12 selectable **top-level** items (spec) instead of only when a call site asked; `options.filter === false` opts out. Menus are limited to ~12 top-level entries by lint, so in practice it appears for tool-window lists, Go To lists and dropdowns.
* **D32-9 — Auto-clean + icon guess run in the store, not at call sites** (`prepare()` in `menuStore.ts`) so all ~150 sites benefit without edits. Cost: O(n) per open, no layout reads. Icons are guessed only for items with neither `icon` nor `symbol` and without a check state; explicit icons win. Shortcut hints are **not** guessed (would be wrong in context-dependent menus).
* **D32-10 — `hideWhenDisabled` + `ui.menus.showDisabled`.** `dim` (default) keeps disabled items visible except those flagged rarely useful; `hide` removes all disabled items (and then empty groups/submenus).
* **D32-11 — Native `<select>` replacement by a drop-in `Dropdown`** (parses `<option>` children, calls `onChange({target:{value}})`) so the 26 call sites changed by one tag name + one import; `Select` (options API, used by Settings) shares the implementation. Labels containing `&` are escaped for the mnemonic parser; `dynamic: true` skips lint for data labels.
* **D32-12 — Label lint fixes were automatic** (`fixLabel`) over every `label: '…'` literal in menu-building files: 53 literals changed (Title Case, `...`→`…`, trailing punctuation). Some are not menu items (column headers, option labels) — acceptable; tests in `scripts/` that compare old strings were not updated (CI runs none).
* **D32-13 — Icon stroke:** `absoluteStrokeWidth` 1.5 px for all lucide glyphs (was 1.6 scaled ⇒ ≈ 1.07 px at 16 px). Callers that pass an explicit `strokeWidth` (e.g. 2 for check marks) get that many absolute pixels.
* **D32-14 — `ui.animations` composes with the older flag:** effective `none` when Power Save or `appearance.reduceMotion` is on; otherwise the setting (`reduced` = fades only, shorter durations).
* **D32-15 — Tabs/trees/status bar/toast were restyled in CSS only** (indicator, line-height for Persian names, density heights); no behavior changes. The `.kk-tab.active::after` indicator can collide with the drop marker `.kk-tab.drop-after::after` on the active tab (cosmetic, only while dragging onto the active tab's right edge).


## Agent 11 (editing intelligence)

* **D11-1 — Complex (deferred) completion edits are resolved *into* the Monaco item.** Roslyn lists override/partial items with a no-op edit and returns the real edit as the client command `roslyn.client.completionComplexEdit` on `completionItem/resolve`. Monaco captures the replace range at item creation and runs `command` after inserting, so the adapter (a) detects deferred items (listed edit equals the text already in the range and differs from the filter text), (b) on resolve mutates `insertText` (snippet + KeepWhitespace, caret = `$0`) and turns "text before the word that the real edit also replaces" (`override `) into a synchronous `additionalTextEdits` deletion — Monaco then applies everything in one undo step; (c) if the user accepts before resolve finished, the item's command `kk.lsp.completionAccepted` applies the same edit to the live document (non-atomic undo, aborts if the user typed in between). Alternative rejected: intercepting Enter/Tab with private Monaco widget internals (no mouse/commit-character coverage, fragile).
* **D11-2 — One accept pipeline, no second completion engine.** `completion.ts` stays the only provider; finishing logic (`()`, `<>`, `;`) is the same mechanism (resolve-time bake, accept-time fallback). Commit characters `( < ; ) [` are removed from items we finish, otherwise the commit character would be typed on top of the inserted suffix.
* **D11-3 — Callable/generic knowledge comes from completion metadata.** Roslyn's list item has no signature; the resolved documentation's first ```csharp block (or `detail`/`labelDetails`) is parsed (`parseSignature`). Unknown signature ⇒ caret inside `()`. Extension receivers (`this T x`) are not arguments; a generic method gets `<>` only if a type parameter does not occur in its parameter list (otherwise inference works).
* **D11-4 — Semicolon only for statement-start member chains.** A small lexical context scanner (`csScan.ts`, reusing `postfix/csLex`) classifies `{` (type/namespace/block/lambda/initializer) and the statement prefix; `;` is added only when the prefix is empty or a `a.b<T>(x).` chain, the innermost scope is a code block, and the rest of the line is empty or `}`. This is a context check, not a formatter and not a regex formatter. Known limitation: interpolation holes are treated as string content.
* **D11-5 — Smart Enter assumes Allman braces** (matches the requested behaviour and Rider's C# default). `csharp_new_line_before_open_brace` from `.editorconfig` is *not* read yet; users can turn the feature off (`editor.smartEnter`). Registered as one global Monaco keybinding (`kk.smartEnter`, `when: … editorLangId == 'csharp' && !suggestWidgetVisible …`) because `editor.addCommand` bindings are global and would stack per editor group. Fallback must call `trigger('keyboard','type','\n')` — any other source skips Monaco's auto-indent.
* **D11-6 — On-type formatting goes through the existing LSP `textDocument/onTypeFormatting`.** Monaco `formatOnType` was never enabled, so the existing provider never ran; it is now enabled from `editor.formatOnSemicolon`. For C# only `;` and `}` are sent (newline is owned by Smart Enter/Monaco), requests are skipped inside strings/comments/`for(;;)`/unbalanced parens, returned edits outside the finished statement/block are dropped, duplicates for one keystroke are ignored. Pasted text never triggers it (Monaco semantics).
* **D11-7 — `<>` pairing is a custom, heuristic, tracked pairing** (only the `>` we inserted is typed-over/backspaced). Pairs only after a PascalCase identifier in type positions (declaration, `new`, `is/as`, `typeof(`, nested type arguments, declaration parameter lists); never in comparison-like contexts.
* **D11-8 — Signature help keeps its existing setting** (`diagnostics.display.parameterHints`); no duplicate setting was added.
* **D11-9 — No new runtime dependency.** Bundle effect: +6.8 KB gzip on the single-file build (2,722.00 → 2,728.78 kB). Test tooling (`playwright-core`) lives outside the project (scratch dir) and is not in package.json.
* **D11-10 — Baseline repair:** `features/tests/testsService.ts` (orphaned legacy file, no importers) failed `tsc`; it now adapts `TrxTest` locally.
* **D11-11 — E2E harness caveat:** in Vite dev mode `monaco-editor` must be excluded from `optimizeDeps` (core.ts imports contributions by relative path → two Monaco copies otherwise, and no suggest widget). The production build is unaffected.

## Plugin platform program — Agent 01

* **PP01-1 — Workflows are validated before they are pushed.** `scripts/validate-workflows.mjs` (devDependency `yaml`) + `actionlint` in the first CI job. Reason: an invalid workflow file yields a run with zero jobs that looks like an ordinary failure (this hid the fact that `ci-check` never tested anything on `main`).
* **PP01-2 — `tsc --noEmit` has no accepted baseline.** Dead `xaml/preview/controller.ts` deleted; CI fails on any error.
* **PP01-3 — Unit tests use vitest 4.0.18 (exact pin), explicit imports, node environment, alias `@`.** Specs live in `tests/` or next to the code as `*.test.ts`. The esbuild-based `scripts/*-checks.ts` suites stay as they are (they run the app code with fake platforms) and are part of `npm run verify`.
  * **Update (maintenance): pinned to vitest 4.1.12 and vite 7.3.8** (exact) for the dev-server and `@vitest/mocker` advisories. 4.1.x had been avoided because it crashed the npm 10.9.9 installer; with 4.1.12 that did not reproduce (`ci`, `install`, install without a lockfile and the in-place upgrade all succeed on npm 10.8.2 and 10.9.9).
  * **Accepted `npm audit` findings:** (a) `dompurify` 3.4.17 — Monaco vendors its own copy (`esm/vs/base/browser/dompurify/`), so an npm `overrides` entry would silence the audit without changing the shipped code; the advisories need `SAFE_FOR_TEMPLATES`, which neither Monaco nor the app enables. Re-check on the next Monaco release. (b) `parse5` via `jsdom` 26 — test-only; no patched 7.x exists and the fix is a major `jsdom` upgrade.
* **PP01-4 — Build provenance without touching `vite.config.ts`.** `src/app/buildStamp.ts` (committed with neutral defaults) is overwritten by `scripts/stamp-build.mjs` in CI before building; About shows `branch @ sha`. The stamped file is never committed.
* **PP01-5 — Agents never store the GitHub token.** Authentication through `http.extraheader` / `Authorization` header only; `scripts/gh-ci.mjs` for the Actions API.

## PP02 — Plugin platform core (Agent 02)
* **PP02-1 HostEnv seam.** `src/plugins/{host,sandbox,packaging,storage,contributions}` never import application code; the app binds through `HostEnv` (`plugins/app/appEnv.ts`). Why: whole platform unit-testable in Node, no Monaco/DOM in logic.
* **PP02-2 `state.json` is the only commit point** (atomic write); unreferenced folders are garbage removed at startup; staging purged. Why: crash safety without a journal.
* **PP02-3 Contributions on enable, code on activate.** Declared commands are palette stubs that activate on first use. Why: `onCommand` activation and a command palette that works before any code is loaded.
* **PP02-4 Tier C = blob worker running prelude + plugin factory (no eval)**; host side reuses the Tier A context so permissions and disposal have one implementation. A worker is not a perfect boundary — see SECURITY.md.
* **PP02-5 Language registry stays in `features/editor/languages`**, made dynamic with unchanged built-in behaviour (characterization tests first); user `files.associations` may override built-ins; Monaco language ids are never unregistered.

## PP03 — Plugin Manager UI (Agent 03)
* **PP03-1 Safe Markdown = `marked` tokens → React**, never `innerHTML`; policy (links, images, size, nesting) in one pure module with an XSS corpus. Why: README/changelog come from untrusted packages; CSP alone is not a design.
* **PP03-2 Page is lazy, startup cost = `register.ts` + a null-rendering status widget**; actions `import()` their implementation. Why: startup budget.
* **PP03-3 Marketplace is a seam (`PluginCatalogSource`)**; the UI exists and is tested against a fake source, but tabs appear only when a source is registered. Why: no placeholder UI, Agent 05 plugs in without touching the page.
* **PP03-4 Optimistic toggle with rollback + actionable toast** (reason, Copy diagnostics with `C:\Users\<user>` masked). Why: host calls can take seconds (activation) and fail for understandable reasons.


## PP04 — Built-in feature migration
* **PP04-1 Registration scope.** Registries `track()` their disposers into the active scope; a plugin's `activate` wraps the feature's `register()` in it. Chosen over editing hundreds of `registerX(...)` calls; leaks are caught by the golden "dispose all ⇒ core-only snapshot" test.
* **PP04-2 Golden registry snapshot.** `tests/golden/registries.main.json` is the equivalence oracle (generated from `main`'s registration path before the migration). It is also Agent 10's regression oracle.
* **PP04-3 Eager, sequential startup for built-ins; plugin host before layout hydration.** The sidebar migration reads the tool-window registry, so migrated tool windows must be registered before `hydrateLayout`; activation order is the old import order (`BUILTIN_ORDER`).
* **PP04-4 Order is data.** Tool-window and status-widget order are pinned in `shell/registrationOrder.ts`; `listActions()` uses first-registration rank, so disabling/enabling never reorders menus.

## PP05 — Marketplace, install pipeline, SDK (Agent 05)
* **PP05-1 Registry = static JSON on GitHub, one file per plugin, generated index.** Zero backend; PR review is the moderation process; CI downloads and *reads* (never runs) every referenced asset. Bundled snapshot (`registry/index.json`, lazy `?raw` import) makes the Marketplace non-empty offline.
* **PP05-2 One parser for app and CI.** `src/plugins/catalog/registry.ts` is bundled by esbuild into `build-registry.mjs`/`verify-registry.mjs`; the JSON Schemas are editor aids whose agreement with the parser is test-proven.
* **PP05-3 Verify before open.** SHA-256 (constant-time) of the staged bytes vs the registry, then the hardened reader, then manifest ⇔ entry equality (id/version/kind/permissions/engines). Updates that add permissions never install silently.
* **PP05-4 No Rust change.** Packages are staged as `<data>/cache/updates/plugin-<id>-<version>.zip` through the existing `update_download`; the browser preview (no `updater`) can only use local registry folders (copied via `fs`).
* **PP05-5 Merge, never override.** Same id in several registries → several results (`<id>@<registry>` keys, registry badge); “verified” only from the trusted default registry.
* **PP05-6 Recommendations never use the network** (cache/snapshot only); the single automatic request is the optional, throttled update check ≥ 30 s after start.
* **PP05-7 CLI is one committed bundle** (`tools/kplugin/kplugin.mjs`, built from TS with the app's own validators; CI fails if stale). Scaffolded projects carry a copy so their release workflow needs no install.

## PP06 — GLSL engine front-end (Agent 06)
* **PP06-1 Words are classified after preprocessing.** `#version`/`#extension` decide what is a keyword (`sample` is an identifier in 330, `float16_t` only with the extension), so the lexer emits identifiers and `postPass.ts` classifies once the final target is known. Cost: one extra Map lookup per identifier.
* **PP06-2 Trivia is raw text on the next token (`leading`), directives are single tokens with `children`.** Exact round-trip (`printTokens(lex(s)) === s`) is a tested invariant; structured trivia is produced lazily by `splitTrivia`.
* **PP06-3 Macro output is positioned at the outermost call site; arguments keep their own position.** Diagnostics and AST ranges land in text the user wrote; `SourceMap.resolve` exposes the origin chain.
* **PP06-4 One diagnostic per mistake.** The parser deduplicates per token index and never lets the expression parser swallow sync tokens (`; } ) ,`) or a keyword that starts the next line — this is what keeps completion-while-typing (`vec3 c = a.` + more code) usable.
* **PP06-5 The oracle is the Khronos compiler.** All 53 valid fixtures are accepted by `glslangValidator`, and every invalid fixture that we reject is rejected by it too (two documented exceptions). The test skips itself without the binary; CI downloads `glslang-main-linux-x86_64-release.zip` (`main-tot`).
* **PP06-6 Functions are one symbol with an overload list**; interface-block *type* names have their own namespace; members of unnamed blocks are ordinary names of the enclosing scope.

## PP07 — GLSL semantics and language service (Agent 07)
* **PP07-1 The checker reuses the binder.** Names are resolved once; the checker adds types per symbol and per expression id.
* **PP07-2 Built-ins are compact text tables expanded on first use**, with one availability mini-language shared by functions, variables, layouts and snippets.
* **PP07-3 glslang is the arbiter.** Most overloads are compiled by it in CI; where it accepts what a strict reading rejects, we warn instead of erroring.
* **PP07-4 Include fragments are lenient** (no `#version`, no `main`): unknown names are warnings.
* **PP07-5 The formatter only edits white space**, which guarantees token preservation and gives range / on-type formatting by filtering edits.


## Plugin platform — Agent 08 (GLSL editor integration)
* **PP08-1 Convert in the worker.** The server returns Monaco-shaped ranges, so the main thread needs no engine and no file texts, and the adapters are testable in node.
* **PP08-2 Providers go straight to Monaco**, tracked in `ctx.subscriptions`; `ctx.languages.*` lacks several provider kinds.
* **PP08-3 `lang-glsl` is appended at the end of the modifier legend** (not among the leading language modifiers) so existing bit positions do not change; theme rules for it are ordered accordingly.
* **PP08-4 Vulkan is inferred from Vulkan-only constructs** when nothing else chooses the API, so Vulkan shaders do not open full of errors.
* **PP08-5 Target choices live in `.kekenik/shader-targets.json`** (no `.editorconfig` keys): one place, one precedence list.
* **PP08-6 Real Monaco under jsdom** is the acceptance harness (`vitest.config.ts` inlines `monaco-editor`).

## Agent PP09 — shader toolchain and preview
* PP09-1: validate a temp copy, not `--stdin` (no way to close stdin); cwd = shader folder, `-I.`. No Rust change.
* PP09-2: pin glslang 16.7.0 (release asset) and a SPIRV-Tools CI artifact with SHA-256; no trust-on-first-use. SPIRV-Cross / glslc are bring-your-own.
* PP09-3: Restricted Mode runs no tool (follows the trust guard; no extra consent path).
* PP09-4: tool paths are read from application settings only.
* PP09-5: external markers have their own owner; the controller gained `markerFilter` / `republish` for de-duplication.
* PP09-6: preview line numbers are remapped by prelude offset, not `#line`.

## Agent 11 — desktop-only product code
* The web platform keeps files, search, settings and HTTP; process, PTY and LSP report "desktop only". Simulations that pretend to work are not shipped.
* Pure checks live in `tests/`, never behind product commands.

## Agent 11b — historical docs are annotated, not rewritten
The relay logs (`PROGRESS`, `DECISIONS`, `TAURI_HANDOFF`, `COMPLETION_PLAN`, `REMAINING`, `wpf-roadmap/HANDOFF-W*`) describe material
removed by the final cleanup. Each got one note at the top; only current reference docs had their lines corrected. Rewriting logs would
destroy the history they exist to keep.

## LSP startup race (agent/lsp-startup)

- Documents are withheld until `workspace/projectInitializationComplete` (see ARCHITECTURE ▸ Language intelligence). Requests are held rather than answered empty, because one-shot callers (breadcrumbs, File Structure) do not retry. The status stays `indexing` meanwhile.
- The fixed 180 s fallback became idle-based (180 s of silence, 15 min cap): a large solution restoring on a slow PC can legitimately exceed 180 s. The numbers are estimates, not measured on a device.
- File-based programs are disabled whenever real projects are loaded. In such a workspace a scratch / loose `.cs` file is no longer analysed as a file-based program.
- Diagnostics report: cancelled/superseded requests are `cancelled`, not errors; unanswered configuration keys are `server default` (a `null` answer is valid). This replaces the `UNKNOWN` label mentioned earlier.
- `RazorDynamicFileInfoProvider not initialized` is logged at `log` level while no Razor document is open (exact text, ignoring `[context]` prefixes).

- **Roslyn package switch (supersedes D-09B-7).** `Microsoft.CodeAnalysis.LanguageServer.win-x64` stopped at 5.0.0-1.25277.114, whose compiler reports false MVVMTK0041 / CS9248 on .NET 10/11 projects. The server now comes from `roslyn-language-server.win-x64` (.NET 10+ runtime). Installs older than 5.13 are ignored and replaced automatically.
