# DECOMPILE (Agent 27)

Library / framework code navigation. Code: `src/features/decompile/`.

## Flow of “Go to Definition” into library code
1. The language server answers `textDocument/definition`.
   - **csharp-ls**: with the client capability `experimental.csharp.metadataUris = true` (added in `lsp/clientCapabilities.ts`) it returns `csharp:/…/decompiled/<Symbol>.cs`. `metadata.ts` fetches the text with `csharp/metadata` (`{ textDocument: { uri } }` → `{ source }`), then LSP 3.18 `workspace/textDocumentContent` as second try. Request names live in `METADATA_REQUESTS`.
   - **Roslyn** (`Microsoft.CodeAnalysis.LanguageServer`): `navigation.dotnet_navigate_to_decompiled_sources` is now driven by `decompile.serverFirst` (was hard-coded `false`). Roslyn answers with a normal `file:` URI inside a `…/MetadataAsSource/…` temp folder; that path is opened read-only (no request needed).
2. `rewriteMetadataLocations` writes server text to `<data>/cache/decompiled/s-<hash>/<Name>.cs`, registers it as a read-only virtual document and creates a Monaco model with the URI `kk-metadata://server/<hash>/<Name>.cs` (peek widgets need a model). The editor opener (`navigation.ts`) maps `kk-metadata:` URIs to the tab for the cache file.
3. **ILSpy fallback** (`fallback.ts`): if the server returned nothing and `decompile.ilspyFallback` is on:
   1. caret word + `textDocument/hover` text → candidate full type names (`typeCandidates`: declaration keywords, qualified member signatures, C# keyword aliases, `using` directives, implicit usings, LINQ extension heuristics, generic arity → `` `n``);
   2. owning project → `dotnet msbuild <proj> -nologo -t:ResolveAssemblyReferences -getItem:ReferencePath` (needs an SDK that knows `-getItem`), else `obj/project.assets.json` + NuGet folders; no project → newest shared runtimes;
   3. reference-pack / NuGet `ref/` DLLs are swapped for the **implementation** assembly (`Microsoft.NETCore.App`, `Microsoft.WindowsDesktop.App` — WPF — or the package’s `lib/`), because reference assemblies contain no bodies;
   4. candidates are ranked (assembly name = namespace prefix, `System.Private.CoreLib`, same top-level namespace); at most `decompile.maxCandidates` `ilspycmd -t <Type> <dll>` runs are tried; results are cached.
4. The text opens in a **read-only tab** (`documents.ts` asks `isVirtualReadOnly(path)`); a banner (“Decompiled with ILSpy — not editable”) offers Copy, Save as…, Open in ILSpy (when the GUI path is configured). The caret is placed on the member (text search, `findMemberLine`).

Editor tabs are path-based (see DECISIONS), therefore virtual documents are materialised as cache files. They are **not** sent to the language server (`DocumentSync` skips the cache folder), so navigation inside decompiled text is text-based only — except that Go to Definition inside it uses the ILSpy fallback again.

## ilspycmd
- Package id `ilspycmd`; installed with `dotnet tool install ilspycmd --tool-path "<data>/tools/ilspycmd"` (Install / Update actions, progress dialog, classified errors: already installed, SDK too old, offline). Recent ilspycmd versions need a recent SDK; pin an older version in `decompile.ilspyVersion`.
- Located via `decompile.ilspyPath` → `<data>/tools/ilspycmd` → PATH → `~/.dotnet/tools`.
- Flags used (from the published help of ilspycmd 8–11): `-t`, `-l c -l i -l s -l d -l e`, `-p -o`, `-r`, `-lv`. `--languageversion` is only passed if `ilspycmd --help` contains it. **Listing output format is parsed tolerantly and must be verified on a device** (`parseTypeList`).
- One process at a time (promise chain), timeout (`decompile.timeoutSec`), output cap (24 MB), cancel kills the tree (*Cancel Running Decompilation*, dialog Cancel).

## Actions (Tools ▸ Decompiler)
Decompile Type… (type picker for the first project’s references), Decompile Assembly… (file picker, type list with filter, **Export as Project…** = `-p -o`), Go to Definition (Decompile with ILSpy) (Navigate menu, editor context menu), Open in ILSpy, Install/Update ILSpy Command-Line Tool, Cancel, Clear Decompiled Source Cache. Explorer: `.dll/.exe` file node and NuGet package node → **Decompile…**. Assemblies larger than `decompile.confirmAssemblyMb` need an explicit “Continue anyway”.

## Cache
`<data>/cache/decompiled/<fnv1a(dll path|size|mtime)>/<Type>.cs`; LRU via `_lru.json`; trimmed to `decompile.cacheMaxMb` every 15 writes and by the Clear action.

## Limits / not done
Member-level decompilation (`-m`), IL view, go-to-definition *inside* decompiled text through the server, outline via `CsIndex` (P2), SourceLink/embedded sources, `.exe` single-file bundles. Extension-method receivers are guessed (LINQ only).
