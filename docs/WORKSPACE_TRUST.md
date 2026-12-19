# Workspace Trust (agent 30)

**What it is:** a gate that stops *accidental* execution of code that ships inside a folder you just opened (MSBuild targets, analyzers, source generators, test hosts, scripts, Git hooks, preview assemblies). **What it is not:** a sandbox. A trusted folder can do anything you can; an untrusted one is only prevented from being *started by this app*.

## Model
* State lives in `src/features/trust/trustCore.ts` (`useTrust`: `trusted`, `reason`, `matched`). Recomputed synchronously when the open folder or the **app-level** trust settings change.
* A folder is trusted when: Workspace Trust is off (`security.workspaceTrust.enabled = false`), or its root equals / lies under an entry of `trust.trustedPaths` (**longest-prefix match**, case-insensitive for drive-letter and UNC paths, never matches sibling prefixes such as `D:\Projects2`), or (browser preview only) it is the demo workspace `C:/Demo/…` (add `?restricted` to the URL to try Restricted Mode in the preview).
* Trust settings are read from the **app** settings layer only (`appValues`). A workspace settings file cannot grant trust.
* No folder open (single-file open / Welcome screen) = untrusted for execution features. Creating a project from the New Project wizard trusts the new folder and runs `dotnet new` under `runWithTrustBypass` (the only bypass; scoped to that call).
* Settings: `security.workspaceTrust.enabled` (default on), `security.workspaceTrust.startupPrompt` = `always` (prompt each time until trusted) | `untrustedOnly` (prompt only for folders you have not decided on; decisions are remembered in `trust.restrictedPaths`) | `never` (open untrusted folders in Restricted Mode without asking), `trust.trustedPaths`, `trust.restrictedPaths`.
* UI: first-open dialog (**Trust this folder** / **Trust parent folder (D:\Projects)** — only when the parent is not a drive root / **Open in Restricted Mode**; Esc = Restricted), banner under the toolbar, status-bar badge, Settings ▸ Security ▸ Workspace Trust (list, add, browse, “Trust all in…”, remove, forget decisions), File ▸ Trust Workspace… / Switch Workspace to Restricted Mode / Manage Trusted Folders….
* Every entry path (menu, drag & drop, CLI arguments, session restore, Welcome recent list) ends in `activateWorkspace`, which awaits `resolveTrustForOpen(root)` **before** anything is loaded.

## Enforcement (service layer)
`installTrustGuards(platform)` (called from `app/services.ts` before `platform()` is usable) replaces the live platform’s services:

| Service | Restricted behaviour |
|---|---|
| `process.spawn/run` | **fail-closed allow-list** by program name: `git` (hardened, see below), `dotnet` with exactly `--version/--info/--list-sdks/--list-runtimes/--help/-h` or `new list/search`, `where`, `which`, `certutil -hashfile`, `reg query`. Everything else (dotnet build/run/test/publish/ef/watch, msbuild, powershell, netcoredbg, ILSpy, preview host, external tools, scratch runs, test hosts…) throws `TrustError`. This covers `startTask`/`DotnetService`/`TaskRunner`, EF, hot reload, debugger adapter, publish post-actions, decompiler. |
| `pty.create` | throws (terminals). |
| `lsp.createTransport(native).start` | throws (the demo transport of the browser preview is exempt). `LanguageServerManager.launch` checks first and parks in `stopped` with an explanation (no retry loop). Trusting restarts it automatically. |
| Debug session, XAML preview host, External tools | explicit `requireTrust`/`checkTrust` for a clear message (the process guard is the backstop). |
| Actions | `setActionGate` (registry) greys out and refuses build/run/debug/test/EF/hot-reload/terminal/scratch-run/preview actions with the consistent “Requires a trusted workspace” toast and a **Trust…** button. |

**Git in Restricted Mode:** read-only views work. Every git call gets `-c core.hooksPath=<data>/cache/no-hooks -c core.fsmonitor=false`, so repository hooks and fsmonitor never run. A commit therefore proceeds **without hooks** (equivalent to `--no-verify`); a one-time toast says so. (Decision D30-3: simpler and safer than a per-commit prompt.)

## Limits (honest list)
* Enforcement is in the TypeScript service layer. The Rust commands (`process_spawn` …) do not know about trust; the webview is our own code, but a bug or an XSS in it would bypass the gate.
* The allow-list is by program *name*. `git` can still be steered by repository config: `core.sshCommand`, `core.editor`, `diff.external`/`textconv`, clean/smudge filters, `credential.helper`, `core.pager` are **not** neutralised. `dotnet --info` honours `global.json` SDK selection.
* Removing trust takes effect immediately for anything started afterwards; programs that are already running (terminal, language server, debuggee) keep running until closed/restarted.
* Editing files, search, settings, syntax highlighting, Git read-only views stay available. The Roslyn/csharp-ls language server (which loads analyzers) is **not** started, so semantic features are off in Restricted Mode.
* The trust list is stored unencrypted in the app settings file; anyone who can edit it can trust folders.

## Windows checklist
See `docs/WINDOWS_TEST_CHECKLIST.md` ▸ Agent 30.
