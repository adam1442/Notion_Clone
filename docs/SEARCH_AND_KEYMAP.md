# Search, navigation, actions, keymaps & menus (agent 7)

Code: `src/actions/` (registry, keys, keymap, hotkeys, menus) and `src/features/search/` (providers, popups, Find, panels).
Dev routes: `#/dev/search` (fuzzy self-checks, 100 k benchmark, live Search Everywhere metrics), `#/dev/keymap` (scheme switch, key tester, simulated Persian layout + chords, conflicts, overrides, export/import).

## Action system
```ts
interface ActionDescriptor {
  id; title; category; icon?;
  defaultKeys?: string[];                         // legacy (Rider flavour), still honoured as fallback
  keys?: Partial<Record<'rider'|'vs'|'vscode', string[]>>;
  when?: string;                                  // context-key expression
  enabled?(ctx); checked?(ctx); aliases?: string[];
  menu?: { path: string[]; order: number; group?: string };
  run(ctx: ActionContext, args?: unknown): void | Promise<void>;
}
registerAction(a) · executeAction(id, args?, source) · getKeybindingLabel(id) · contributeMenu({path, order, group, actionId | label+build})
```
Context keys (`actions/contextKeys.ts`, expressions support `&& || ! == != ()` and keys such as `toolWindowFocus:git-log`):
`editorFocus, editorReadonly, hasEditor, explorerFocus, terminalFocus, hasWorkspace, hasSolution, languageServerReady, inGitRepo, debuggingActive (always false), popupOpen, searchEverywhereOpen, toolWindowFocus:<id>`.
`hasEditor` is true when any tab is active; menus evaluate `editorFocus` as `hasEditor` because the editor is never focused while a menu is open.

### Keymap
* Strokes: `Ctrl+Alt+Shift+<Key>`; chords are space separated (`Ctrl+K Ctrl+C`); `DoubleShift` is the special double-Shift binding. Aliases are normalised (`ArrowRight`→`Right`, `Backquote`→`` ` ``, `Cmd/Win`→`Meta`, which is ignored outside macOS).
* Matching is by `KeyboardEvent.code` first (works on a Persian layout), `key` as fallback. AltGr and IME composition are ignored.
* Resolution order for an action in scheme S: user override diff → `SCHEME_TABLES[S][id]` → `action.keys[S]` → `action.defaultKeys` (fallback dropped in VS/VS Code when it clashes with a scheme-defined key or chord prefix).
* Persisted under the KeyValueStore key `keymap.overrides`: `{ "scheme": "rider"|"vs"|"vscode", "overrides": { "<scheme>": { "<actionId>": { "added": ["Ctrl+Alt+K"], "removed": ["Ctrl+K"] } } } }` (same shape as `exportKeymap()` / `importFile()`, plus `version: 1`).
* API for the Settings UI (agent 8): `useKeymap` (`scheme, overrides, setScheme, addBinding, removeBinding, resetAction, resetAll, importFile`), `bindingsOf(id)`, `baseBindings(id, scheme)`, `findConflicts(scheme)`, `getKeybindingLabel(id)`, `SCHEME_TABLES`, `SCHEME_TITLES`, `exportKeymap()`.
* Chords: 2 s timeout, Esc cancels, status bar shows “(Ctrl+K) was pressed. Waiting for second keystroke…”. An exact match that is also a prefix of a longer chord waits for the second stroke.
* Documented gaps are in the header comments of `schemeVs.ts` / `schemeVsCode.ts` (e.g. no VS Code “Search Everywhere”, “Generate”, “Type Declaration”; Alt+1…9 tool-window keys are identical in all schemes).

### Action id catalogue (this agent)
| area | ids |
|---|---|
| Search | `search.everywhere` (Shift Shift), `search.findAction` (Ctrl+Shift+A), `search.findInFiles` (Ctrl+Shift+F), `search.replaceInFiles` (Ctrl+Shift+R), `search.openFindWindow`, `search.clearResults` |
| Navigate | `nav.gotoFile` (Ctrl+Shift+N), `nav.gotoClass` (Ctrl+N), `nav.gotoSymbol` (Ctrl+Alt+Shift+N), `nav.recentFiles` (Ctrl+E), `nav.recentLocations` (Ctrl+Shift+E), `nav.back/forward` (Ctrl+Alt+Left/Right), `nav.lastEditLocation` (Ctrl+Shift+Backspace), `nav.fileStructure` (Ctrl+F12), `nav.switcher` / `nav.switcherBack` (Ctrl+Tab), `nav.gotoDeclaration` (Ctrl+B, F12), `nav.gotoImplementation` (Ctrl+Alt+B), `nav.gotoTypeDeclaration` (Ctrl+Shift+B), `usages.find` (Alt+F7) |
| Code / Refactor | `code.rename` (Shift+F6, F2), `refactor.this` (Ctrl+Alt+Shift+T), `code.generate` (Alt+Insert), `code.contextActions` (Alt+Enter), `code.reformat` (Ctrl+Alt+L), `refactor.extractMethod/introduceVariable/inline/moveType` |
| Edit | `edit.comment` (Ctrl+/), `edit.commentBlock`, `edit.duplicateLine` (Ctrl+D), `edit.deleteLine` (Ctrl+Y), `edit.moveLineUp/Down` (Alt+Shift+Up/Down), `edit.extendSelection/shrinkSelection` (Ctrl+W / Ctrl+Shift+W), `edit.find` (Ctrl+F), `edit.replace` (Ctrl+R), `edit.undo/redo/cut/copy/paste/selectAll` (display-only keys) |
| View / Window / App | `view.zoomIn/zoomOut/zoomReset`, `view.distractionFree`, `view.fullScreen`, `view.mainMenuToolbar`, `tools.todo`, `window.closeAllTabs`, `window.resetLayout`, `file.newSolution`, `app.settings` (delegates to `settings.open` when agent 8 registers it), `app.keyboardShortcuts`, `app.about`, `app.exit`, `keymap.scheme.rider|vs|vscode` |
| Other agents (unchanged) | `editor.save/saveAll/closeTab/nextTab/previousTab/goToLine`, `toolWindow.toggle.<id>` (Alt+N), `view.hideAllToolWindows`, `run.*`, `build.*`, `git.*`, `lsp.*`, `terminal.*`, `workspace.*` … |

### Main menu
`buildMainMenuItems()` → File, Edit, View, Navigate, Code, Refactor, Build, Run, Tools, Git, Window, Help (hamburger, cascading `ContextMenu`). Setting `ui.mainMenuSeparateToolbar` swaps the hamburger for a classic bar (`MenuBar.tsx`, Alt+F/E/V/N/C/R/B/R/T/G/W/H mnemonics). Open Recent reads `state/recentWorkspaces.store.ts` (`{ path, name, kind, lastOpened, pinned }`, max 30, persisted as `recentWorkspaces`, filled automatically when a workspace opens — agent 8's Welcome screen can read/pin/remove).

## Search Everywhere
Tabs All | Classes | Files | Symbols | Actions | Text. Query syntax: fuzzy/camel-hump (`FCS`), `name:line[:col]`, `src/App/Prog` (path), `*` ignored, smart-case bonus, Persian/Arabic variants folded on both sides. Tab / Shift+Tab switch tabs, Ctrl+P toggles the `<pre>` preview, Esc closes.

```ts
interface SearchProvider { id; tab; label;
  search(query: string, signal: AbortSignal, onBatch: (complete current results: SearchResult[]) => void, opts: { includeNonProject: boolean; session: AbortSignal }): Promise<void> }
registerActionSearchSource(() => [{ id, title, category?: 'Settings', aliases?, run() }])   // agent 8: “Settings: …” entries in Find Action
```
Providers: files (FileIndex + letter-bag masks, two-pass), classes/symbols (`LspService.workspaceSymbols` + lazy local type index), actions (registry + usage counters `actions.usage`), text (`SearchService.findInFiles`, 500 cap). 60 ms debounce, abort on every keystroke/close.

## Find in Files / Replace
`useFind` store (`find/findStore.ts`): options (case, words, regex, Persian variants, mask `*.cs,*.razor,!*.g.cs`, scope Everywhere/Project/Solution/Directory/Open Files/Modified Files, respect .gitignore), streaming with 100 ms UI flush, cap 20 000 (setting `search.maxResults`), files > 2 MB skipped (`search.maxFileSizeMb`, forwarded as `SearchQuery.maxFileSize`), per-row text trimmed to 300 chars around the match. Replace: dry-run dialog → `applyWorkspaceEdit` → Undo toast. Settings definitions for agent 8: `SEARCH_SETTING_DEFS` (`features/search/settings.ts`).

## Tool windows
`find` (Alt+3), `usages`, `todo` (Alt+6), `structure` (right, Alt+8 — Alt+7 is taken by an Explorer view). Panels mount only while visible.

## Performance rules (enforced here)
1. Nothing scans the disk while the popup is closed (the type-index scan stops with the session signal; FileIndex is agent 4's).
2. Providers are cancelled on query change/close; result arrays are bounded; no per-row React state; popups unmount on close.
3. Fuzzy matching: see `fuzzy.ts` header and D85; measured numbers are in PROGRESS.md.

## Debugger actions (15B)
`debug.evaluate` (Rider Alt+F8 / VS Shift+F9), `debug.viewBreakpoints` (Ctrl+Shift+F8 / VS Ctrl+Alt+B), `debug.editBreakpoint` (Ctrl+Alt+Shift+F8), `debug.attach` (Ctrl+Alt+F5 / VS Ctrl+Alt+P), `debug.forceRunToCursor` (Ctrl+Alt+F9). VS Code scheme: unbound, available from Find Action and the Run menu. Rationale in DECISIONS.md “15B keymap resolutions”.
