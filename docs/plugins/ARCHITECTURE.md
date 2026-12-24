# Plugin platform — architecture (Agent 02)

```
src/plugins/
  api/            PUBLIC API v1 (types only, zero app imports → later the SDK)       docs/plugins/API.md
  semver.ts       strict semver + ranges (no dependency)
  packaging/      manifest + contribution validators, .kplugin reader/writer, SVG/PNG/regex guards
  storage/        PluginRepository (installed/, state.json, staging/, data/), PluginDataStore (quota)
  contributions/  applyContributions(): manifest → registries (through HostEnv), CommandBinder
  sandbox/        rpc.ts, prelude.worker.js (runs in the Worker), workerRuntime.ts (host side), providerProxy.ts
  host/           PluginHost (lifecycle), context.ts (the gated PluginContext), env.ts (HostEnv), store.ts (zustand)
  app/            the ONLY files that touch the application: appEnv.ts, monacoBridge.ts, statusItems.tsx, boot.ts
  register.ts     tiny, imported by bootstrap: settings + `startPluginHost()` (dynamic import of app/boot)
  index.ts        narrow facade for the rest of the application (usePluginStore, types, getPluginHost)
  builtin/catalog.ts   static catalog of Tier A plugins (empty until Agents 04/08)
```

## Layering rule
`host/`, `sandbox/`, `packaging/`, `storage/`, `contributions/` import **no application module** except `@/core/*` and
`@/platform/{path,types}` (all DOM-free). Everything the host needs from the app is the single `HostEnv` interface
(`host/env.ts`). Therefore the whole platform runs — and is tested — in plain Node with a `FakeEnv`
(`src/plugins/__tests__/helpers.ts`). `app/appEnv.ts` binds `HostEnv` to the real registries
(`registerAction`, settings registry, notifications, status bar, documents, languageRegistry, Monaco bridge).

## Tiers
| Tier | kind | code | how it runs |
|---|---|---|---|
| A | `builtin` | bundled TS, `load()` = dynamic import | in the main thread, full API, `ctx.monaco` if `needsMonaco` |
| B | `declarative` | none | contributions only; status goes `resolved → active` directly |
| C | `code` | JS in the package | blob Web Worker, RPC (`sandbox/`), capabilities = declared ∩ consented |

## Lifecycle (host/types.ts, tested)
`discovered → resolved → disabled | incompatible | blocked | enabled-inactive`; `enabled-inactive → activating → active → deactivating → enabled-inactive`; `error`.
* **Contributions outlive activation**: they are applied when the plugin is *enabled* (`settle()`), disposed when it is disabled/uninstalled/reloaded. Declared commands are palette stubs that activate the plugin on first run (`CommandBinder`).
* **Activation** is lazy (events in `host/activation.ts`), dependencies first, 10 s timeout, serialised per plugin (`serial()`).
* **Leak-proofing**: every `ctx.*` registration is tracked in a host-owned `DisposableStore`; deactivate/disable disposes it regardless of what the plugin did (test: `leakyModule`).
* **Error budget**: 3 failures / 10 min ⇒ auto-disable + notification with “Re-enable”. Permission violations count as failures.
* **Dependencies**: `extensionDependencies` → blocked when missing/mismatching; `disable()` returns `{disabled:false, dependents}` unless `cascade`.
* **Safe mode**: setting `plugins.safeMode` or the file `<plugins>/SAFE_MODE` ⇒ only `core` built-ins.
* **Startup**: `startPluginHost()` is called after `hydrateSettings`, imports the host chunk dynamically, activates `onStartup` plugins in idle time. With an empty catalog and no installed plugins it costs one dynamic import.

## Making the editor dynamic
* `languageRegistry.ts` keeps every old export/behaviour (36 characterization tests) and adds `registerLanguage`, `setFileAssociations`, `onDidChangeLanguages`, `listLanguages`, `listLanguageConflicts`.
* Resolution order: user association → built-in tables → plugin file names → plugin extensions (with `contentSniffer`, first 4 KiB, never on binary) → plugin `firstLine` markers → `plaintext`. Between plugins the first-installed wins; conflicts are logged and listed.
* `documents.ts`: `redetectOpenLanguages()` runs on every language change, skips files whose language was chosen by hand (`markManualLanguage`), switches models with `setModelLanguage` and clears `plugin:*` markers.
* Monaco (`app/monacoBridge.ts`) registers lazily through `onMonacoLoaded` (new in `monaco/loader.ts`; it never forces a load). **Monaco cannot unregister a language id**: on disable we dispose tokenizer, configuration and providers; the id stays known and open models fall back to `plaintext`.
* Semantic tokens: `semantic.ts` re-encodes a plugin legend onto the shared append-only legend (`remapSemanticTokens`, `ExtraTokenTypes`) — helper for Agent 08.

## Not done here (by design)
Settings UI (Agent 03), feature migration (04), registry/marketplace/network (05), the “Load plugin from folder” command (05; the API `installFromFolder` exists), theme use of `semanticTokenScopes`, rendering of `fileIcons` in the explorer (registry `plugins/fileIcons.ts` exists, wiring is Agent 03/04).
