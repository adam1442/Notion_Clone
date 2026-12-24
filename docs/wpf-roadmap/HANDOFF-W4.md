# HANDOFF W4 — independent preview per editor tab, design-surface features, low-memory behaviour

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

Suites: `node scripts/run-wpf-roadmap-checks.mjs` → new line **"W4 preview sessions / budget / isolate" = 124 assertions** (`scripts/xaml-preview-sessions-checks.ts`, fake host + fake documents, headless). C#: `dotnet test tools/XamlPreviewHost.Tests` → **172 pass** (155 + 17 new `ViewOverridesTests`); `dotnet build tools/XamlPreviewHost -c Release` → 0 warnings / 0 errors. `npx tsc --noEmit` → 0 errors (baseline 0). **`npm run build` — UNVERIFIED in this sandbox.** `vite build` gets through `✓ 4412 modules transformed` (so every module resolves and compiles) and is then killed in the chunk-render stage (`JSON.parse` heap exhaustion / OS OOM-kill) with `--max-old-space-size` 1536, 1700 and 1900, with and without `--minify false`. The **unmodified W3 zip fails identically** here (baseline log: heap OOM at 1536) although W3 reported a 29 s build, so the box available to W4 had less usable memory than W3's; no stray dotnet servers were running (`free` showed 1.8 GB free). Next agent: re-run `dotnet build-server shutdown; NODE_OPTIONS=--max-old-space-size=1700 npm run build` first thing and compare with the baseline.
Note: the `xaml core` suite has a wall-clock perf assertion (`parse 5004 lines < 20 ms`) that flaps when the box is busy (22.6 ms once while dotnet/tsc ran in parallel; passes when run alone) — unrelated to W4.

## Findings U1–U6 → verdicts
| # | Verdict | What was done |
|---|---|---|
| U1 one global state | **VERIFIED + FIXED** (grep: `usePreview(` now only exists in `project/runtime/ui.tsx`, an unrelated store of the same name) | `controller.ts` and the global store are **deleted**. `sessions.ts` (registry `key → SessionState`, `useSession(path, selector)`, patches replace one session object only), `manager.ts` (`SessionManager`), `scheduler.ts`, `runtime.ts` (default env + singleton `sessionManager`, `overrideSessionManager` for the dev route). No compatibility shim was needed (all users migrated). `store.ts` keeps only types + pure helpers. |
| U2 per-file view settings | **FIXED** | `viewPrefs.ts` (sanitise/migrate/LRU 200/workspace-relative key, injected store) persisted under `xaml.preview.views:<root>`; layout (mode/orientation/pane sizes) via the tiny eager `split.ts`. |
| U3 global selection/caret | **FIXED** | caret/hover/selected/outline uids are session fields; the single caret listener feeds only the session of the edited file. |
| U4 unmanaged images | **FIXED** | `imageBudget.ts` live/cold/gone, 48 MB decoded cap (setting `xaml.preview.imageCapMb`, 16 MB in Power Save), URL revoke on replace/evict/close, leak test with a counting `URL` api. |
| U5 design-surface gaps | **PARTLY** | done: `Code | Split | Design` switch, stacked/side-by-side, breadcrumb, zoom-to-element, isolate, flow/culture/theme switches, keyboard, context menu. **Not done:** inspector (`inspect`), margin/padding/grid overlays, design→source edits, RTL layout of the toolbar, visual QA (see "Not done"). |
| U6 keep | **KEPT** | click→source, source→preview, latest-wins, idle stop, crash restart, trust, marker pipeline (`OWNER`), Power-Save downgrades, demo renderer. |

## What changed (files)
New in `src/features/xaml/preview/`: `viewPrefs.ts`, `imageBudget.ts`, `scheduler.ts`, `isolate.ts` (plan + unshift + breadcrumb), `sessions.ts`, `manager.ts`, `runtime.ts`, `prefsShared.ts`, `viewMath.ts`, `pin.ts`, `Crumbs.tsx`, `LayoutSwitch.tsx`, `dev/SessionsDev.tsx`. Rewritten: `store.ts`, `split.ts`, `PreviewSplit.tsx`, `SplitPane.tsx`, `PreviewView.tsx`, `Panel.tsx`, `Canvas.tsx`, `Toolbar.tsx`, `exportImage.ts`, `register.ts` (actions `xaml.preview.layout.{code,split,design}`, `xaml.preview.orientation.toggle`, rename hook), `settings.ts` (+`imageCapMb`), `protocol.ts` (`flowDirection`, `language`, `theme`). Elsewhere: `EditorService.onDidRenameFile` (fired before the old doc is disposed), `ServicesPanel` (sessions + per-session ms/KB), `App.tsx` (`#/dev/xaml-preview`). C#: `ViewOverrides.cs`, `Dto.cs`, `Renderer.cs`, `HostServer.cs` (capabilities).

## Design notes the next agent needs
* **Everything outside the manager is injected** (`ManagerEnv`: `DocSource`, `HostPort`, `build`, settings, KV store, URL api) — build tests/dev routes with a fake env (see the test rig).
* `attach(path, 'split'|'tool')` is ref-counted; sessions live until the **document is disposed** (`docEvents.disposed`) — hidden sessions are cheap (state + cold PNG ≤ 16 MB total). Two subscriptions exist while sessions exist (disposed, saved), visible-view listeners only while a view is mounted.
* Host session id = `kk:<normalizeKey(path)>`; `priority` = `active` for the focused editor's file else `background`; the manager serialises (one in flight) so the host queue never holds more than one.
* Isolate = `planIsolate(text, offset)`: padded text keeps all positions; only the start-tag line shifts (`IsolateShift`, undone by `unshiftSpan/Error`). Ancestor-local resources are **not** copied.
* `useSession(path, selector)` must return primitives/stable refs (use `useSessionView` for the view-settings bundle).
* **Fixed a W3 inconsistency:** the host advertised capability `inspect` without implementing it; it now advertises `viewOverrides` instead (`inspect` is reserved).

## Acceptance criteria
| Criterion | Status |
|---|---|
| Two `.xaml` tabs show different pictures/zoom/size/selection | **VERIFIED** headless (section 1 of the suite); UI click-through **UNVERIFIED** (dev route `#/dev/xaml-preview`, no browser here) |
| switching/closing/renaming leaves no stale state; reopen restores settings | **VERIFIED** headless (sections 4, 6, 7) |
| no leaked timers/listeners/URLs after 100 cycles | **VERIFIED** — suite prints `timers 0→0, object URLs 0→0, doc listeners 0→0` |
| memory cap with 4096² pictures | **VERIFIED** — 3 visible 4096² sessions ⇒ 1 live picture (64 MB est. = the focused one; cap exemption documented), 2 cold, 1 URL |
| singleton gone | **VERIFIED** (`grep -rn "previewController\|usePreview(" src` → only the unrelated `project/runtime/ui.tsx`) |

## Not done / UNVERIFIED (be honest)
* **Not implemented:** read-only inspector + `inspect` host message (WP-C3), margin/padding & grid-definition overlays (C4), design→source edits (C5), `pngPath` + file-URL lazy decode (the Tauri asset-protocol scope is not known; big images still travel as base64 or are read with `fs.readBytes`), RTL layout of the toolbar and dark/light visual QA against DESIGN_SPEC (WP-D), per-element "Copy as image".
* **UNVERIFIED (needs Windows/browser):** every React component (Toolbar, Canvas keyboard/context menu, Crumbs, LayoutSwitch, SplitPane stacked/design modes — `tsc` and `vite build` only), the C# `FlowDirection`/`Language`/`Theme` application (unit tests cover only the normalisers), whether `Fluent.*.xaml` theme forcing looks right, the Services-window rows. No screenshots were taken (no Chromium, not attempted). Manual steps: `docs/WINDOWS_TEST_CHECKLIST.md` → "WPF roadmap W4".
* Known limitation: the Persian IDE toolbar still renders LTR; the `Language` override changes culture-dependent formatting only when the XAML does not set its own `Language`/`xml:lang`.

## Notes for W5
* C# files are opened through the same `EditorService`; nothing in W4 depends on the C# index. If W5 adds code-behind rename/move refactorings, call `EditorService.renameFile(old, new)` — the preview session follows automatically (no extra hook needed).
* A `partial class` rename → rename the `.xaml` through `renameFile`, not by deleting + creating, otherwise the session (and saved view settings) is dropped.
* The project system can add `deps` knowledge cheaply: `BuiltRequest.deps` is the only coupling (`manager.onSaved`).
* Reserved protocol names: capability `inspect`; request `inspect {uid, sessionId}`.
