# Plugin API v1 — contract for Agents 03–09

Source of truth: `src/plugins/api/types.ts` (no app imports). **Coordinates: 1-based line and column, columns in UTF-16 code units, `Range.end` exclusive** (same as Monaco and the repo's LSP layer).

## Entry point
```ts
export interface PluginModule<TMonaco = never> {
  needsMonaco?: boolean;                       // Tier A: host loads Monaco lazily and passes ctx.monaco
  activate(ctx: PluginContext<TMonaco>): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}
```
Tier C: CommonJS style — `exports.activate = function (ctx) { … }` in the file named by `main`.

## `ctx`
`subscriptions` (add disposables) · `manifest` · `extensionPath` · `storage {get,set,delete,keys}` (async, 5 MiB) · `log {info,warn,error}` · `monaco?` (Tier A) ·
`commands {register(id, fn), execute(id, …args)}` (ids `<pluginId>.*` for non-built-ins; permission `editor.commands`) ·
`settings {get(key), onDidChange(key, cb)}` (own namespace `plugin.<id>.<key>`) ·
`window {showInformation/Warning/Error(msg, ...actions) → Promise<string|undefined>, statusBar.createItem({id, alignment, priority})}` (`ui.statusBar`) ·
`workspace {rootPath, readFile(path)}` (`workspace.read` + trusted workspace + inside root) ·
`languages {registerLanguage, register{Completion,Hover,SignatureHelp,Definition,Reference,Rename,DocumentSymbol,FoldingRange,SelectionRange,DocumentSemanticTokens,CodeAction,DocumentFormatting,InlayHints,Color,DocumentHighlight}Provider(selector, provider), createDiagnosticCollection(name)}` (`editor.language`) ·
`editor {onDidOpenDocument, onDidChangeDocument, onDidCloseDocument, getActiveDocument()}` (`editor.language` for Tier C).
`selector` = language id, array of ids, or `'*'`. Providers receive an immutable `TextDocument {uri, path, languageId, version, lineCount, getText(), lineAt(line)}` and a `CancellationToken`, and return plain DTOs (see the file).

## Host-side surface for the other agents (facade `src/plugins/index.ts` + `getPluginHost()`)
```ts
usePluginStore                         // zustand: { plugins: PluginRecord[], ready }  (selectors: selectPlugins, selectPlugin(id), selectActiveCount, selectNeedsReload)
host.list() / get(id) / getLog(id)     // PluginRecord {id, manifest, status, enabled, source, version, previousVersion, pinned, reason, requiresReload, consent, dependents, lastError, recentFailures}
host.install(bytes, {source?, consent?, enable?}) → PluginRecord          // throws PluginError(code)
host.installFromFolder(path, {watch?})                                    // developer mode, hot reload
host.uninstall(id, {keepData?, cascade?}) · enable(id) · disable(id, {cascade?}) → {disabled, dependents}
host.activate(id) · deactivate(id) · reload(id) · rollback(id) · setPinned(id, bool)
host.trigger({type: …}) · workspaceChanged() · registerBuiltin(descriptor) (before start) · onDidChange
PluginError.code: not-found | invalid-package | incompatible | code-plugins-disabled | consent-required | builtin-protected | has-dependents | activation-timeout | activation-failed | dependency | safe-mode
readKPlugin / writeKPlugin / validateManifest / pluginIdProblem        // src/plugins/packaging/* (Agent 05 imports these; they are DOM-free)
registerLanguage / setFileAssociations / listLanguageConflicts          // features/editor/languages/languageRegistry
remapSemanticTokens / ExtraTokenTypes                                   // src/plugins/semantic.ts (Agent 08)
recommendationMatches(manifest, path)                                   // src/plugins/host/activation.ts (Agent 05 "suggest plugin")
```
Settings added: `plugins.allowCodePlugins` (bool, default off), `plugins.safeMode`, `files.associations` (hidden in the form until Agent 03 builds an editor for it).
Built-in descriptor: `BuiltinPlugin {manifest, load(), assets {icon, readme, files?}}` → add to `src/plugins/builtin/catalog.ts`.

## Smart typing

`ctx.languages.registerSmartTyping(languageId, options)` (permission `editor.language`) enables Smart Enter, smart `;` and call parentheses for a C-like language. See [SMART_TYPING.md](../SMART_TYPING.md).
