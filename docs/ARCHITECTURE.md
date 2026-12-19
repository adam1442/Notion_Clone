# ARCHITECTURE

## Layers
```
UI (shell/, ui/, features/*)           React components, CSS variables
   │  selectors only
Stores & services (state/, actions/)   zustand stores, action registry, context keys
   │  platform() / platformReady
Platform contract (platform/types.ts)  web: platform/web/*   desktop: platform/tauri (agent 9)
```
`core/` (Emitter, DisposableStore, debounce/throttle, CancellationToken, Deferred, idle + visible-interval helpers) is used by every layer.

## Boot flow
`page.tsx` → `IdeRoot` (client, `ssr:false`) → `App`: renders the shell immediately with default state. After first paint `bootstrapAsync()` creates the platform, seeds the demo workspace (web only) and hydrates persisted stores (layout, settings). Nothing blocks first paint.

## Registration pattern
`app/bootstrap.ts` imports every `features/<name>/register.ts` (one line per feature). A feature registers what it contributes:
```ts
toolWindows.register({ id, title, icon, anchor, stripeGroup, defaultSize, category, defaultVisible?, description?, shortcutIndex?, component: () => import('./Panel'), headerActions?, viewSwitcher? });
registerAction({ id, title, category, defaultKeys?, when?, run });
statusBarWidgets.register({ id, title, align, priority, component });
setEditorIslandComponent(EditorArea);            // agent 2
```
Alt+<shortcutIndex> toggle actions are generated for every tool window in `coreActions.ts` (they run after the feature imports).

### Adding a tool window
> **Sidebar rule (Agent 31):** `category` is required; `defaultVisible` defaults to **false** — a new tool window does NOT get a stripe icon unless it sets `defaultVisible: true` (reserve that for day-one windows). It stays reachable via Alt+N, View ▸ Tool Windows, Find Action and “⋯ All Tool Windows”. Never read `descriptor.anchor` to find where a window is — users can move windows: use `anchorOf(id)` from `layout.store`. See `docs/SIDEBAR.md`.

1. `features/<name>/register.ts`: `toolWindows.register({...})` with a lazy `component`.
2. The component can call `useToolWindow()` (descriptor access). It is mounted only while visible and unmounted when hidden.
3. Add `import '@/features/<name>/register';` to `app/bootstrap.ts`. Done — stripes, Alt shortcuts, persistence and the View ▸ Tool Windows menu pick it up.

## ContextMenu API (`ui/menuStore.ts`, `ui/ContextMenu.tsx`)
```ts
interface MenuItem { id; label; icon?; shortcut?; disabled?; checked?; danger?; submenu?: MenuItem[]; separator?: true; run?() }
showContextMenu(event, items)        // at pointer (prevents default)
showMenuBelow(element, items)        // dropdown for buttons
useContextMenu(items | (e) => items) // returns an onContextMenu handler
menuSeparator(id)  menuHeader(id, label)
// Agent 31 additions: MenuItem.keepOpenOnClick / header / pinned / sticky:'bottom'; showContextMenu(e, items | () => items, { filter?: { placeholder, minItems } });
// a builder function is re-run in place after each keepOpenOnClick item (refreshMenu()).
```
Behaviour: viewport clamping, submenu on hover after 150 ms, ←/→/↑/↓/Home/End/Enter/Esc, type-ahead, closes on outside pointerdown / blur / scroll / resize. `ContextMenuHost` is mounted once in `App`.

## VirtualTree API (`ui/VirtualTree.tsx`)
Row height 24 px, windowed; only visible rows are mounted.
```tsx
<VirtualTree<T>
  roots={T[]} getId={(n)=>string} getChildren={(n)=>T[]|undefined}   // must be referentially stable
  renderRow={(ctx)=>ReactNode}            // ctx: { node,id,depth,expanded,expandable,selected,focused,index } — wrap in useCallback
  renderEditor? editingId?                // inline edit slot (rendered instead of renderRow for that id)
  renderDecorations?                      // right-aligned decorations
  version?                                // bump after mutating data in place
  defaultExpandedIds? selectedIds? onSelectionChange?(ids, focusedId)
  onExpandedChange?(node, expanded)       // lazy-load hook
  onActivate?(node)                       // Enter / double-click (double-click also toggles)
  onContextMenu?(node|null, e)
  getTypeAheadText? onDragStart?(nodes,e) onDragOver?(node,e) onDrop?(node,e)
  ariaLabel ref={VirtualTreeHandle}       // scrollToId, focusId, expand, collapse, setExpanded, collapseAll, getExpanded, focus
/>
```
Keyboard: arrows, Home/End, PageUp/Down, Left/Right (collapse/expand, parent/child), Enter, Space, Ctrl+A, Shift+arrows (range), Ctrl+click (toggle), type-ahead. `VirtualList` shares `useVirtualWindow` (single-select, same keys). See DECISIONS D10.

## Other primitives
`Splitter` (pointer capture, snapping, double-click reset, keyboard), `Popup` (anchored, portal), `Dialog` (focus trap, Esc, Enter = primary button), `TooltipHost` (`data-tooltip`, `data-tooltip-shortcut`, `data-tooltip-side`), `ToastHost` + `notify()`, `Tabs` (pointer reorder, middle-click close, wheel scroll), `Button/IconButton/Input/Checkbox/Select`.

## Performance rules (enforced in review)
1. **No hidden component mounting** — tool windows render only while visible.
2. **Zustand selectors only** (`useStore(s => s.x)`); never subscribe to a whole store.
3. `React.memo` for rows (VirtualTree/VirtualList rows are memoized; pass stable renderers).
4. **No layout thrashing** — read layout (getBoundingClientRect/offsetWidth) in one `useLayoutEffect`, write after; scroll handlers are rAF-throttled.
5. **CSS `contain: layout paint`** on islands.
6. **No timers while the window is hidden** — use `setVisibleInterval` / `onVisibilityChange` (`core/async.ts`).
7. No `backdrop-filter`, blur, large shadows or animated gradients.

## Roadmap
1 Foundation (done) · 2 Monaco editor core · 3 LSP client + demo server · 4 Project system + Explorer + templates · 5 Terminal, Run/Build, Problems, NuGet · 6 Git · 7 Search, navigation, actions/keymap/menus · 8 Settings, Welcome, New Project, performance · 9 Tauri/Rust, native window, context-menu polish, GitHub Action.

## Dev routes
`#/dev/ui` — UI kit playground (50 050-row tree, list, menus, dialog, popup, toasts, tabs, path round-trip, icon gallery).


## Editor (agent 2) — `src/features/editor/`
`register.ts` plugs a lazy `EditorArea` into the editor island and registers status widgets + `editor.*` actions. `service/` = groups store (pure), documents (models, view-state LRU, EditorConfig), save/autosave, external changes, session, and the `EditorService` façade. `monaco/` = the only Monaco importer (`loader.ts`), slim `core.ts`, themes, semantic legend, PersianAwareness, context menu model. `languages/` = grammars, registry, live templates. `io/` = encodings + EditorConfig. Dev route: `#/dev/semantic`. Fixture: `docs/fixtures/persian.cs`.


## Language intelligence (agent 3) — `src/features/lsp/`
```
Monaco models ──► DocumentSync ─┐   didOpen / incremental didChange (offset-descending) / didSave / didClose
Monaco providers ◄─ adapters/* ◄┤   LspClient (JSON-RPC 2.0 via rpc/jsonrpc.ts, capabilities, progress, dynamic registration)
FS watcher ──► watchers.ts ─────┘   └─► LspTransport = platform.lsp.createTransport('native' | 'demo')
ServerProfile (profiles/roslyn | csharpLs | demo) → launch, initializationOptions, afterInitialized, settings(section), legend map
LanguageServerManager → stopped → starting → initializing → indexing → ready (→ crashed / restarting, 3 retries, 1/2/4 s backoff)
```
- **Lazy start**: `register.ts` listens to `docEvents.opened`; the server (and the demo Web Worker, adapters, watcher) starts with the first `csharp`/`razor` model (or on workspace open when `lsp.startMode = on-workspace-open`). `LanguageServerManager.{ensureStarted, restart, stop}`.
- **Stores** (all in `stores/`): `useDiagnostics` / `DiagnosticsStore` (`files`, `counts`, `getDiagnostics(uriOrPath)`, `subscribeDiagnostics(uri|'*', cb)`, `worstSeverityForPath(path)` — files and directories, cached per store version, for Explorer decorations); `useLanguageServerStatus` (`state, progressMessage, pid, startedAt, serverName, capabilities`); `lspLogStore` + `useLspLog` (5 000-line ring, `lines()`, `text()`, `onAppend`); `symbolStore` (latest documentSymbol answers per URI).
- **Service API** (`service.ts`, 1-based line/column): `LspService.documentSymbols(path)`, `workspaceSymbols(query, token)`, `findReferences(path, pos)`, `definitionsAt / implementationsAt / typeDefinitionsAt`, `prepareRename`, `rename(path,pos,newName)`, `codeActionsAt(path, span, only?)` (→ `{title, kind, isPreferred, run()}`), `organizeImports(path?)`. `roslynEvents.projectNeedsRestore` (profiles/roslyn.ts) fires when Roslyn asks for a restore (agent 5 → DotnetService).
- **WorkspaceEdit**: `applyWorkspaceEdit(edit, {label, verb, toast})` — open tabs via `pushEditOperations` (one undo stop per model), closed files via FS (encoding/BOM/EOL preserved), create/rename/delete resource ops, toast with **Undo**. Monaco's standalone bulk-edit service only handles text edits in existing models, so rename/code actions are applied by us (the rename provider returns an empty Monaco edit).
- **Settings**: `LSP_SETTING_DEFS` (`settings.ts`) for agent 8, values under `lsp.*` in the settings store, typed through `getLspSettings()`.
- **Semantic legend**: `semanticLegend.ts` maps server legends (Roslyn custom names + standard LSP) onto agent 2's normalized legend; tokens are remapped (and re-delta-encoded) per response; full/delta/range supported.
- **Demo Server** (`demo/`): `DemoTransport` (main thread, feeds files from the virtual FS) + `demoServer.worker.ts` (real JSON-RPC, heuristic features, “(demo server)” footers). Dev route **`#/dev/lsp`**: state, capabilities, traffic, latency histogram, legend mapping, log, self-tests (JSON-RPC loopback, conversions with Persian/emoji, text edits, multi-cursor change ordering against real Monaco models). Console hook `globalThis.__kekenik` (monaco, LspService, LanguageServerManager, lspLogStore) appears once a server started.

## Session 2 notes (LSP layer)
- `features/lsp/adapters/commands.ts` — executes server commands; reference lenses become Find Usages at the lens position.
- `LspClient.requestPartial(method, params, onPartial)` — streamed results (`partialResultToken`).
- `applyWorkspaceEdit.ts` exports `undoLastWorkspaceEdit()`; action `lsp.undoLastWorkspaceEdit`.
- `LspService`: `prepareCallHierarchy / incomingCalls / outgoingCalls / prepareTypeHierarchy / supertypes / subtypes` → `HierarchyItem`.
- Host: `src/app/{layout,page,IdeRoot}.tsx` (Next.js, client-only SPA), `src/app/api/health/route.ts`.


## Project system & Explorer (agent 4)
See `docs/PROJECT_SYSTEM.md`. Dev route `#/dev/project` (self-checks, namespace playground, 100 000-file generator).


## Terminal, Run/Build, Problems, NuGet, Services (agent 5)
See `docs/RUN_BUILD.md` (action ids, TaskRunner, parser formats, settings, simulated backends). Dev route `#/dev/dotnet`.


## Git integration (agent 6) — `src/features/git/`
```
UI  commit/ (Commit window)  log/ (Git window: Log, Console, Stash)  ui/ (Branches popup, VCS + status widgets, ChangedFilesView, prompts)
    dialogs/ (Push, Identity, Resolve, Merge, Compare, Init/Clone)  editor/ (gutter, blame, conflicts)  decorations.ts
      │ uses  ops.tsx (runOp / commit / push / pull flows, toasts)  branchActions.tsx  diffSources.ts
controller.ts  zustand `useGit` (roots, root, status, op, refs, remotes, stashes) + refresh policy + `gitEvents`
      │ getService()
GitService (types.ts)  ── CliGitService (cli/: runner.ts queue + console ring, ops.ts, CliGitService.ts) → platform().process.spawn('git')
                      └─ FakeGitService (fake/: fakeData, fakeWorktree, FakeGitService) when !capabilities.nativeFs — labelled DEMO
parsers/ (pure) status · log · refs · diff · blame        graph/layout.ts (pure lane assignment)        settings.ts (GIT_SETTING_DEFS)
```
- **Entry points**: `register.ts` registers the Commit (left, Alt+0) and Git (bottom, Alt+9) tool windows, the status-bar widget, actions, Explorer decorations (`registerDecorationProvider({id:'git'})`) and the editor contribution. `GitHost` (Branches popup + `DiffOverlay`) is mounted once in `App`. The toolbar `VcsWidget` is re-exported from `features/git/ui/VcsWidget`.
- **Diff viewer API** (editor feature): `EditorService.openDiff(left: DiffSide, right: DiffSide, opts?: { title?, sideBySide?, ignoreWhitespace? })`, `DiffSide = { label, text, path, workingPath? }`. A side with `workingPath` is editable and shares the live document (Ctrl+S saves); others are read-only temporary models. `DiffView` (embeddable) lives in `features/editor/ui/DiffView.tsx`; `diffStore.ts` holds the single overlay request.
- **For agent 8**: `CloneRepositoryDialog` (+ `showCloneDialog`, `showInitDialog`) in `dialogs/InitCloneDialogs.tsx`; `GIT_SETTING_DEFS` (`git.*`, same shape as `LSP_SETTING_DEFS`) exported from `features/git/register.ts` / `settings.ts`; `getGitSettings()` typed accessor.
- **Actions**: `git.branches (Alt+` / Ctrl+Shift+`) git.commitWindow (Ctrl+K) git.update (Ctrl+T) git.push (Ctrl+Shift+K) git.fetch git.newBranch (Ctrl+Alt+N) git.init git.clone git.resolveConflicts git.annotate git.historySelection` plus the Explorer-dispatched `git.addPath git.rollbackPath git.historyPath git.annotatePath diff.compareWith`.
- **Dev route** `#/dev/git`: 35 parser/graph/diff self-checks and the visual graph topologies. Node harness (real git + fake service): `docs/fixtures/git-smoke/` (see PROGRESS).


## Search, navigation, actions, keymaps (agent 7)
See `docs/SEARCH_AND_KEYMAP.md`. Entry points: `actions/keymap/keymap.ts` (schemes, overrides, labels), `actions/hotkeys.ts` (capture-phase dispatcher, chords, double Shift), `actions/menuModel.ts` (main menu), `features/search/boot.ts` (registration + async start, called from `app/bootstrap.ts`), `features/search/SearchHost.tsx` (single popup host mounted in `App`).


## Settings, resources & polish (agent 8)
**Settings.** `features/settings/`: `registry.ts` (`registerSettings(defs)`, `registerSettingsPage({path, load})`, `buildTree()`), `definitions.ts` (agent 8's own sections + `POWER_SAVE_OVERLAY`), `adapters.ts` (`adaptLegacy` converts the per-agent lists `EDITOR_SETTING_DEFS`, `LSP_SETTING_DEFS`, `GIT_SETTING_DEFS`, `ALL_TOOL_SETTING_DEFS`, `SEARCH_SETTING_DEFS`; each feature's `register.ts` calls it), `api.ts` (`getSetting`, `useSetting`, `onDidChange`, `setSetting`, `resetSetting`, `exportSettings/importSettings`), `dialogStore.ts` (`openSettings('editor.font' | 'editor.fontSize')`).
`state/settings.store.ts` holds the layers: `appValues` < `workspaceValues` < Power-Save `overlay`; **`useSettings.values` is the effective map** that every older module already reads, so layering is transparent. Persistence: key `settings` (`{schemaVersion: 2, values}`, migration in `migrateSettings`), workspace layer `settings.ws:<root>`, debounced 500 ms, flushed on hide/unload (`state/persist.ts#flushPersistence`).
To add a setting: `registerSettings([{ key, type, default, title, category: ['Editor','General'], scope: 'app' }])` in your `register.ts` — it appears in the dialog, search, reset, export/import and “Settings: …” entries of Search Everywhere. Custom page: `registerSettingsPage({ path, load: () => import('./MyPage') })` (default export component; use `useDraft()` for staged values).
**Resources.** `features/resources/`: `monitor.ts` (adaptive polling, 120 samples, LS-cap warning), `resourceActions.ts` (`freeMemory`, `registerCacheDropper(name, fn)` — features should register caches here), `idle.ts`, `powerSave.ts`, `preload.ts`, `perf.ts` (marks), `MemoryWidget.tsx`.
**Polish.** `ui/ErrorBoundary.tsx` (islands, tool windows, dialogs, settings pages), `app/globalErrors.ts`, `state/notifications.store.ts` (`group`, `doNotShowAgain`, max 3 balloons), `app/windowState.ts`, `state/sessionCap.ts`, `features/about/` (About, Shortcuts, Startup Profiler), `features/welcome/` (Welcome, New Solution).
**Scripts.** `node scripts/check-bundle.mjs` (multi-chunk report build + budgets), `node scripts/gen-buildinfo.mjs` (About credits; run before release), `node scripts/smoke-ui.mjs` (jsdom + Vite SSR smoke test, needs `npm i --no-save jsdom`).


## XAML language core (agent X1) — `src/features/xaml/`
```
parser/    tolerant tokenizer+tree builder (parse.ts), markup-extension parser + contextAt (markup.ts), LineIndex, nodeAt/namespaceScope (queries.ts)
catalog/   schema.ts, dsl.ts (compact authoring format), data/*.ts (lazy), catalog.ts (inheritance, enums, statics), index.ts (catalogFor, extras)
service/   Monaco-free XamlLanguageService: parse/context/complete/hover/diagnose/symbols/folding/selection/linkedEditing/semanticTokens/autoClose
           contributors.ts = `completionContributors.register({ id, match(ctx), provide(ctx) })` — the X2/X3 extension point
highlight/ Monarch grammar (markup-extension aware) registered by languages/registerLanguages.ts
monacoAdapter.ts, host.ts, catalogLoader.ts   thin Monaco providers + per-model controllers (markers + DiagnosticsStore), lazy
register.ts  settings + status widget + "first xaml model → import('./host')"
dev/       #/dev/xaml (fixtures, AST dump, context inspector, 196 self-checks). Headless run: `node scripts/xaml-checks.mjs`
```
Language id `xaml` (`.xaml`); `.axaml` stays `xml` with a status-bar banner. Avalonia/MAUI/WinUI roots → generic mode (`catalogFor`). Extra catalogs: docs/XAML_CATALOG.md.
`EditorService.registerLanguageSymbolSource(lang, src)` (new) routes breadcrumbs/Structure per language; the LSP-backed source still serves everything else.

## XAML project intelligence (agent X2) — `src/features/xaml/project/`
See docs/XAML_PROJECT.md. Data flow: `fileIndex` (agent 4) → `runtime/service.ts` (idle slices, overlays of open Monaco models, watcher) → `WpfProject` (`CsIndex` + `TypeQuery` + `ResourceIndex` + XAML texts) → providers registered through X1's `completionContributors` and the new `serviceHooks` (hover/diagnose/symbols) → Monaco bridge (definition, references, rename + preview, quick fix, `xaml.createHandler`). Everything below `providers/` and `core/` is Monaco-free and runs headless (`node scripts/xaml-project-checks.mjs`).


## XAML productivity (agent X3) — `src/features/xaml/x3/`
See docs/XAML_PRODUCTIVITY.md (module map, refactoring catalog, formatter rules, action ids, settings). Entry points: `x3/register.ts` (eager: settings, actions, status widget, `wpfResources` tool window; called from `xaml/register.ts`), `x3/monaco/install.ts` (lazy, called by `xaml/host.ts` next to X2's bridge), dev routes `#/dev/xaml-format` / `#/dev/xaml-colors`, headless `node scripts/xaml-x3-checks.mjs`.
**Next host:** the repo root is a Next.js shell (`src/app/page.tsx` redirects to `public/ide/index.html`); the IDE source is in `ide/` — see DECISIONS X3-D1.

## XAML code-behind support (agent 16)
`features/xaml/codebehind/` — see `docs/XAML_CODEBEHIND.md`. Diagnostics post-processing hook: `registerDiagnosticTransform` in `lsp/stores/diagnosticsStore.ts` (raw list via `getRawDiagnostics`).


## Inlay hints & CodeLens (agent 18)
- `features/inlay/`: `settings.ts` (declarative `inlay.*`, `getInlaySettings`, `inlayGate`), `monacoOptions.ts` (Monaco `inlayHints` option, merged in `editorSettings.buildEditorOptions`), `appearance.ts` (CSS variables), `basicHints.ts` (built-in fallback), `state.ts` (server support store), `Preview.tsx` (synthetic live preview, shared with CodeLens), `InlayHintsPage.tsx`. The LSP provider is `lsp/adapters/inlayHints.ts`; Roslyn option keys are in `lsp/profiles/roslynConfig.ts`.
- `features/codelens/`: registry + provider + commands + contributors (see DECISIONS D-CL1). Extension API: `codeLensRegistry.register(contributor)`, `registerCodeLensCommand(id, handler)`.
- `lsp/featureTelemetry.ts` + `lsp/diagnostics/*`: request ring buffers, provider records, configuration log and the Language Features view.


## Safety net (agent 20) — `features/history`, `features/recovery`, `features/cleanup`
See `docs/SAFETY_NET.md`. Hooks other features may call: `historyHooks.beforeOperation(label, paths)` (awaitable snapshot before a risky change), `saveEvents.afterSave`, `externalEvents`, `windowLifecycle.requestExit()`. Dialogs are mounted by one `SafetyHost` (lazy, renders nothing when closed); state in `history/uiStore.ts`.

## Postfix, bookmarks, MVVM refactorings (agent 26)
`features/postfix/` (completion provider, lazy on the first C# model), `features/bookmarks/` (store + gutter + tool window + Search Everywhere provider via the mutable `ALL_ORDER`/`PROVIDERS` of `search/controller.ts`), `features/mvvm/` (pure planners `inpc.ts` / `toolkit.ts` / `engine.ts` over `model.ts` + a private `CsIndex`; Monaco glue in `provider.ts` / `apply.ts`). Pure modules have no Monaco/React imports and are bundled and run under node for the self-checks. See `docs/POSTFIX.md`, `docs/BOOKMARKS.md`, `docs/MVVM_REFACTORINGS.md`.


## Agent 27 extension points
- `registerExplorerMenuContributor(id, fn)` (`features/explorer/menus.ts`): append items to the Explorer node context menu.
- `registerDocBar(id, Component)` (`features/editor/ui/docBars.tsx`): bars above an editor (decompiled banner, scratch bar). Components return `null` when not applicable.
- `startCustomRun(opts)` (`features/run/runService.ts`): Run-window session for an arbitrary process.
- `LspService.rawRequest(method, params)`: custom / metadata JSON-RPC requests.
- `features/decompile/virtualDocs.ts`: read-only virtual documents (`kk-metadata://` ↔ cache file).
