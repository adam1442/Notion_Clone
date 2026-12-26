# XAML Preview (agent 25B; per-document sessions since W4)

The preview shows the **real WPF rendering** of the active `.xaml` file next to the code. It is driven by the companion host
`tools\xaml-preview\XamlPreviewHost.exe` (agent 25A, protocol: `docs/XAML_PREVIEW_PROTOCOL.md`). Code: `src/features/xaml/preview/`.

## Sessions — one preview per file (W4)
Every `.xaml` file has its **own preview session** (`sessions.ts`, key = normalised path): picture, element map, errors/warnings, selection/hover/caret, zoom + pan, size/DPI/orientation, background, overlays, theme/flow/culture, isolate state, split layout. Two tabs never share a picture, zoom or selection.
* **Roles** — a *split pane* is bound to its own editor tab; the **tool window** either *follows the active editor* (default) or is *pinned* to a file (header button). A file shown in a pane and in the tool window uses ONE session (one render).
* **Lifecycle** (`manager.ts`, `SessionManager`; the old `previewController` singleton and the global `usePreview` store are gone): views `attach(path, role)` (ref-counted). A session nobody shows is **suspended**: typing timer dropped, queued/in-flight request cancelled (also on the host with `cancel`), picture released. Closing the tab (document disposed) → `closeSession` on the host, URL revoked, state dropped. Renaming moves state + picture + saved settings (`EditorService.onDidRenameFile`) and the host slot is re-created by the next render. A file edited while hidden re-renders when shown again (buffer version); an unchanged one re-uses its cached PNG (no render). The host keeps at most one hidden session's visual tree: hiding another one closes the older host session (a click after resume then uses the editor's own hit test).
* **Scheduling** (`scheduler.ts`): one render in flight (the host is single threaded); the **active editor first**, then the other visible panes FIFO; latest wins per session; after 3 consecutive active picks a waiting background session is served (no starvation). Saving `App.xaml`/a merged dictionary re-renders only the visible sessions whose `deps` contain it (hidden dependants become dirty); a host crash re-renders visible sessions only.
* **Per-file persistence** (`viewPrefs.ts`): view settings + layout are stored in the workspace-scoped store key `xaml.preview.views:<workspace root>`, entries keyed by workspace-relative path, **LRU capped at 200**, sanitised on read (unknown/missing/invalid fields fall back to the defaults — see `scripts/xaml-preview-sessions-checks.ts`). Pan is not persisted.
* **Memory** (`imageBudget.ts`): only visible sessions hold an object URL (*live*); hidden ones keep the compressed PNG (*cold*, ≤ 16 MB total, LRU) or nothing. Live pictures are capped at **48 MB decoded estimate** (`width × height × 4`, setting `xaml.preview.imageCapMb`, 16 MB in Power Save); the focused editor's picture is never the victim, so a single 8K picture may exceed the cap. Every URL is revoked on replace/evict/close (replaced ones after 1 s so the `<img>` swaps without flicker). Services window ▸ XAML Preview shows sessions, decoded MB and per-session render ms / PNG KB.
* **Timers/listeners**: no timer exists while nothing is visible; while sessions exist there are exactly two subscriptions (document disposed, file saved); the visible-view listeners (active editor, content, structure hover, caret, host restart) exist only while at least one view is mounted.

## Using it
| Do | How |
|---|---|
| Open | **Ctrl+Alt+P** (Rider / VS Code; VS: Ctrl+Alt+Shift+V), View ▸ Tool Windows ▸ *Preview XAML*, editor/tab context menu ▸ *Preview XAML* |
| **Code \| Split \| Design** | segmented control at the top-right of every `.xaml` editor tab; actions `xaml.preview.layout.code/.split/.design`; `xaml.preview.split` toggles Code⇄Split. *Split* docks the pane right (side-by-side) or below (stacked: `xaml.preview.orientation.toggle` or the toolbar button); *Design* hides the editor (Monaco stays alive) and shows the surface full size. Drag the grip to resize; mode, orientation and sizes are remembered per file |
| Refresh | toolbar ▸ Refresh; modes **On save** (default; also when a dependency is saved), **While typing** (debounce 800 ms; treated as On save in Power Save Mode and for large files), **Manual** (saves, builds and host restarts only mark the picture out of date). A render that is running when you type or save is finished and shown (marked out of date), then one follow-up is queued. A request identical to the last one (text, view settings, unsaved buffers, dependency times) is not rendered again; Refresh, a host restart and a finished build always render |
| Zoom / pan | Fit / 100 % / 200 % / custom; **Ctrl+wheel** zooms around the pointer, wheel/drag pans. Keyboard (surface focused): `+` `-` zoom, `0` fit, `1` 100 %, arrows pan (Shift = faster), `Esc` clears the selection, `Tab`/`Shift+Tab` cycle through the elements stacked under the last pointer position |
| Background / Size / DPI / Overlays | as before (CSS background, “From XAML”, presets, custom, orientation, DPI; hover outline, all bounds, grid lines, crosshair) — now **per file** |
| **View** ▸ Theme / Flow / Language | **Flow Direction** (default/LTR/RTL) and **Language/Culture** (`en-US`, `fa-IR`, `ar-SA`, `he-IL`, custom BCP-47) are sent with every render of that session (host capability `viewOverrides`; older hosts ignore them). **Theme** (default/light/dark Fluent) is disabled with an explanatory label unless the host announces `viewOverrides`; it needs WPF 9+ |
| Breadcrumb | `Window › Grid › StackPanel › Button#Save` for the selected (or caret) element: click = select + reveal in the editor; **Zoom to** centres/zooms to the element; **Isolate** renders only that element as the root (inherited `xmlns`, `mc:Ignorable` kept, `x:Class` blanked; App.xaml / merged dictionaries still apply; resources declared on ancestors in the same file are **not** carried over); *◂ Isolated … show all* returns |
| Context menu on the picture | Go to XAML, Copy Element XAML, Copy as Image, Isolate Element, Show in Structure |
| Preview → source | click selects the element's range; **Ctrl+click** the opening tag only; **double-click** a `Text/Content/Header/Title/Watermark/ToolTip` value; **Alt+click** repeatedly cycles through overlapping elements |
| Source → preview | the caret's element is outlined green **in the session of the edited file only**; hovering a Structure node outlines it orange in that file's session |
| Export | Copy image / Save PNG… (of the shown file) |

Errors: grouped under a title by kind (XML syntax, XAML parse, unknown type, font, I/O…), with the **original** exception type/detail, *Copy error* and *Copy diagnostic report…* (opens Preview Diagnostics). Click = go to source; also an editor marker (owner `xaml-preview`). The **last good picture stays, dimmed**, with a “Last good picture” badge. Warnings-only results are never shown as errors; a warning containing `line N, column M` (or `(N,M)`) links to that position.

## Settings (`xaml.preview.*`, Settings ▸ Editor ▸ XAML Preview)
`enabled`, `hostPath` (+ *Test host*), `autoOpen` (default off), `idleStopMinutes` (5), `refresh`, `debounceMs`, `defaultSize`, `defaultDpi`, `defaultBackground`,
`overlays`, `imageCapMb` (48), `maxRenderSize`, `designPromotion`, `imageThresholdKb`, `loadAssemblies` (off).

## Host lifecycle
* Located via `xaml.preview.hostPath` → `<exeDir>\tools\xaml-preview\XamlPreviewHost.exe` → “not found” message (never a generic error).
* Started lazily by the first render, **single instance**, spawned with `killTreeOnExit` (job object) and `DOTNET_DISABLE_GUI_ERRORS=1`; framed stdio (`frames.ts`).
* Handshake `hello` (20 s) + protocol check. Early exit / handshake failure → “Install the .NET 8+ Desktop Runtime” card with the copyable command
  `winget install Microsoft.DotNet.DesktopRuntime.8` and a download link.
* **Latest wins per session** (protocol v2): one render in flight in total, a newer request of the same session replaces the waiting one and cancels the running one; different sessions never cancel each other. A v1 host degrades to one implicit session. Client timeout = `timeoutMs + 5 s`; a timeout kills the host (next render starts a fresh one). The editor sends `timeoutMs` = 60 s for the first render of a host process and `xaml.preview.timeoutSeconds` (default 20) afterwards; the hello timeout is 40 s. After 2 timeouts in a row a preview is no longer re-rendered automatically until Retry. `listFonts` is sent with `priority: "background"` and only after the first render of a host process answered (or the host stayed idle 3 s), so it never delays that render.
* The host's `restart:true` hint (render count, working-set, changed assembly) is honoured *after* the result is shown: the host is stopped and starts again on the next render.
* Unexpected exit → automatic restart (500 ms, 1 s, 2 s; max 3 — then “Restart host” is required); `retries` resets after a successful render.
* **Idle stop**: when no preview view is visible the host is stopped after `idleStopMinutes`. No timer runs while the preview is hidden (see *Sessions* for the two cheap subscriptions that remain while sessions exist).
* Services window ▸ *XAML Preview*: PID, working set (from the 5 s memory poll, only while Services is visible), renders, auto-restarts, Restart / Stop.

## Project controls without a build

With assembly loading off (the default), untrusted, not built, or for a control newer than the last build, the preview expands your
UserControls from their XAML and your custom controls from `Themes/Generic.xaml` (protocol §4a). Nothing is built or executed. Code-behind
does not run, so properties and content set in C# are missing. Saving a used control file re-renders the parent; unsaved edits of open
control files are used at the next render. While placeholders remain, the preview shows one action (build, load assemblies, confirm) or
says why neither helps. Not covered: XmlnsDefinition URIs, `Style TargetType="local:X"` written in your own document or App.xaml.
While the project is not indexed (Power Save Mode) controls are found by file name (`Name.xaml`, `Name.cs`).

## Project assemblies (opt-in, trust-gated)
`xaml.preview.loadAssemblies` (default **off**, experimental). When on, the first render per workspace asks: *“Loading project assemblies runs project code in the
preview process”* (choice stored per workspace; Settings page has *Forget assembly trust*). Only then `loadAssemblies:true, trusted:true, assemblyPaths, assemblyDirs`
are sent. The assembly is the newest output in `bin\\{Debug,Release}\\<tfm>[\\<rid>]`; inside one folder `<Assembly>.dll` always wins and `.exe` is used only
when there is no dll (.NET Framework), because on .NET the `.exe` is the native apphost. Fallback: `dotnet msbuild -getProperty:TargetPath`. If none exists the panel offers **Build then preview**.
For a **class library**, `assemblyDirs` also gets the output folders (≤3) of workspace projects that reference it, so NuGet dependencies are found; each such project needs its own assembly confirmation.
Without the opt-in the request carries `loadAssemblies:false, trusted:false`, so the host strips `ObjectDataProvider`, `XamlReader`, … (see protocol §4).

## Limitations (by design of the host)
* **No live code-behind**: `x:Class` is removed, event handlers never run, constructors / `DataContext` set in C# do not exist (use `d:DataContext` / `d:DesignInstance` with assemblies loaded).
* Events are stripped; `Loaded` never fires.
* Third-party controls are red placeholders **unless** assemblies are loaded. Project controls are shown from source (below).
* Window chrome (title bar, border, icon) is not drawn; only the content.
* Animations are frozen (nothing starts); `MediaElement`, web content, `http(s)` images are removed.
* Max 4096 px per side (the host lowers DPI and warns), 5000 elements in the element map.
* Unsaved edits **are** rendered (the editor buffer is sent), but source positions come from the buffer at render time: click-to-source on an “Out of date” picture may be off until the next render.
* Typing-mode refresh and the preview itself are disabled/relaxed on weak settings: Power Save Mode and large-file mode downgrade *While typing* to *On save*.

## Without the desktop app
The preview needs the native host; a browser build has no renderer.

## Dev checks
* `node scripts/run-ts-check.mjs scripts/xaml-preview-sessions-checks.ts` — sessions, scheduler, image budget, persistence, isolate/breadcrumb, leak counts (W4, 124 assertions).
* `node scripts/run-ts-check.mjs scripts/xaml-preview-checks.ts` — framing, element/source maps, latest-wins queue, restart hint, crash restart, runtime-missing and protocol-mismatch handling with a fake host (verified, see PROGRESS).
