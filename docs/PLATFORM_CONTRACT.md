# PLATFORM CONTRACT

Source of truth: `src/platform/types.ts`. UI code obtains the platform through `platform()` / `platformReady` (`src/app/services.ts`) and **never** imports `@tauri-apps/*` directly. Agent 9 implements `src/platform/tauri/index.ts` (`createTauriPlatform(): Platform`) in Rust-backed form; the web build uses `src/platform/web/*`.

## Conventions
- **Paths**: absolute, forward slash, upper-case drive letter: `C:/Users/me/proj`. Rust converts at the boundary. Compare/keys with `normalizeKey()` (lower-case on Windows, NFC). `path.ts`: `join, dirname, basename, extname, relative, isUnder, toFileUri, fromFileUri, normalizeKey, normalize, isRoot, isWindowsPath`.
- **File URIs**: `file:///C:/dir/%D9%86…`; every non-ASCII byte is percent-encoded (Persian names!), the drive colon stays literal. `fromFileUri` also accepts `file:///c%3A/…`.
- **Errors**: `FsError` with `code` ∈ `ENOENT | EEXIST | ENOTDIR | EISDIR | ENOTEMPTY | EINVAL | EPERM`.
- **Watching**: `watch()` delivers *batches* (coalesced, ≤ ~30 ms). Renames carry `oldPath`. Directory operations emit a single change for the top path.
- **Bytes first**: file IO is `Uint8Array`; text helpers live in `platform/fsUtils.ts` (`readText`, `writeText`).
- **Git and `dotnet` are TypeScript layers over `ProcessService`** (justification: keeps the Rust side thin and generic; the web demo swaps the entire layer with fakes).
- **LSP**: `LspTransport` moves one JSON-RPC message per `send` / `onMessage`; `Content-Length` framing belongs to the host.
- **Process semantics**: `spawn` streams stdout/stderr chunks; `run` buffers and supports `timeoutMs`; `which` resolves via PATH(EXT). `killTreeOnExit` / `kill(true)` must terminate the whole process tree (Windows job object).
- **Memory**: `SystemService.memory()` reports app + child process memory for the status-bar indicator.

## Web implementations (behaviour)
| Service | Web behaviour |
|---|---|
| fs | `MemoryFs` (Map tree, mtimes, real coalesced watchers) |
| process | `FakeProcess`: simulated `dotnet` (version/SDKs/info, build, run, test, new, restore, package commands over MemoryFs — `platform/web/simDotnet.ts`), everything else exit 127; fake PIDs |
| pty | `SimulatedShell` (agent 5): pwsh/powershell/cmd/git-bash profiles, line editing, built-ins + simulated dotnet/git; `PtyHandle.pid` optional |
| lsp | `DemoLspHost` stub (agent 3) |
| search | `MemorySearch` over MemoryFs (regex, whole word, include/exclude globs, `.gitignore`) |
| system | `capabilities` all false; `memory()` uses `performance.memory` when available |
| dialog | `window.prompt` |
| window | no-ops (`setTitle` sets `document.title`) |
| http | `fetch` |
| store | `localStorage` with `kekenik:` prefix |

_Agent 10A: no Platform signature changed. Additive, non-Platform: `EncodeResult.substituted?` (editor/io/encoding.ts)._


## AGENT 09B additions
* `LanguageServerHost.provisioner?: LspProvisioner` (`status`, `install`, `cancel`; types `LspServerId`, `LspInstallStatus`, `LspInstallState`). Present only on the native platform.
* Native semantics: `PtyHandle.write/resize/kill` are fire-and-forget (ordered per session); `PtyHandle.onData` delivers UTF-8 decoded text (streaming decoder); `LspTransport.stop()` = shutdown handshake + dispose and never triggers `onExit`; `SearchService` streams batches and honours `AbortSignal` by `search_cancel`.


_Agent 27: no Platform signature changed. Additive, non-Platform: `LspService.rawRequest`, `startCustomRun`, `registerExplorerMenuContributor`, `registerDocBar`._

_Agent 10I: additive optional member `SearchQuery.multiline?: boolean` (whole-file matching; `SearchMatch.length` counts a line break as one character, `preview` is the first line). Backends that ignore it only find single-line matches. No signature changed._
