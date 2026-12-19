# XAML Preview (agent 25B, series part 9/14)

The preview shows the **real WPF rendering** of the active `.xaml` file next to the code. It is driven by the companion host
`tools\xaml-preview\XamlPreviewHost.exe` (agent 25A, protocol: `docs/XAML_PREVIEW_PROTOCOL.md`). Code: `src/features/xaml/preview/`.

## Using it
| Do | How |
|---|---|
| Open | **Ctrl+Alt+P** (Rider / VS Code; VS: Ctrl+Alt+Shift+V because VS binds Ctrl+Alt+P to Attach to Process), View ▸ Tool Windows ▸ *Preview XAML*, tab / editor / Explorer context menu ▸ *Preview XAML*, the right-hand “XAML Preview” stripe button |
| Split next to the editor (P2) | toolbar ▸ columns button, or View ▸ *XAML Preview: Toggle Split Preview*. The pane docks on the right of the editor body (drag the grip to resize) |
| Refresh | toolbar ▸ Refresh, or the refresh mode: **On save** (default; also when App.xaml / a merged dictionary used by the file is saved), **While typing** (debounce 800 ms; treated as On save in Power Save Mode and for large files), **Manual** |
| Zoom / pan | Fit / 100 % / 200 % / custom; **Ctrl+wheel** zooms around the pointer, wheel pans, drag pans. 100 % = one image pixel per device pixel (DPI-correct, `image-rendering: pixelated` above 175 %) |
| Background | checkerboard / white / dark / transparent — applied **in CSS behind the picture** (the host always renders transparent), so switching is instant and *Copy image / Save PNG* keep transparency |
| Size / DPI | “From XAML” (Width/Height or `d:DesignWidth/DesignHeight` of the root; otherwise the default preset), *Auto size to content*, presets 1280×720 / 1920×1080 / 1024×768 / 800×600, custom, orientation toggle, DPI 100/125/150/200 % |
| Overlays | hovered element outline + label (`Type #name`), all element bounds, grid lines, crosshair with DIP/pixel coordinates |
| Preview → source | click selects the element's whole source range; **Ctrl+click** selects only the opening tag; **double-click** selects the `Text/Content/Header/Title/Watermark/ToolTip` value |
| Source → preview | the caret's element is outlined green (100 ms debounce); hovering a node in the **Structure** window outlines it orange |
| Export | Copy image, Save PNG… (`DialogService.saveAs` + `writeBytes`) |
| Host | Restart host (toolbar / action), Stop host, *Test host* (Settings ▸ Editor ▸ XAML Preview) |

Errors: the host's XAML error (kind, message, **original** line:col) appears in the list under the picture (click = go to source) and as an editor marker
(owner `xaml-preview`, source “XAML Preview”) through the diagnostics pipeline; warnings (missing resources, unresolved types, removed event handlers …)
are listed below. The previous picture stays visible (dimmed) while a render fails; “Rendering…” / “Out of date” / “Host offline” are small badges (no flicker: the
old image is replaced only when the new one arrives).

## Settings (`xaml.preview.*`, Settings ▸ Editor ▸ XAML Preview)
`enabled`, `hostPath` (+ *Test host*), `autoOpen` (default off), `idleStopMinutes` (5), `refresh`, `debounceMs`, `defaultSize`, `defaultDpi`, `defaultBackground`,
`overlays`, `maxRenderSize`, `designPromotion`, `imageThresholdKb`, `loadAssemblies` (off).

## Host lifecycle
* Located via `xaml.preview.hostPath` → `<exeDir>\tools\xaml-preview\XamlPreviewHost.exe` → “not found” message (never a generic error).
* Started lazily by the first render, **single instance**, spawned with `killTreeOnExit` (job object) and `DOTNET_DISABLE_GUI_ERRORS=1`; framed stdio (`frames.ts`).
* Handshake `hello` (20 s) + protocol check. Early exit / handshake failure → “Install the .NET 8+ Desktop Runtime” card with the copyable command
  `winget install Microsoft.DotNet.DesktopRuntime.8` and a download link.
* **Latest wins**: at most one render in flight and one waiting; a newer request replaces (and cancels) the waiting one. Client timeout = `timeoutMs + 5 s`; a timeout kills the host (next render starts a fresh one).
* The host's `restart:true` hint (render count, working-set, changed assembly) is honoured *after* the result is shown: the host is stopped and starts again on the next render.
* Unexpected exit → automatic restart (500 ms, 1 s, 2 s; max 3 — then “Restart host” is required); `retries` resets after a successful render.
* **Idle stop**: when no preview view is visible the host is stopped after `idleStopMinutes`. Nothing (listeners, timers, caret tracking) runs while the preview is hidden.
* Services window ▸ *XAML Preview*: PID, working set (from the 5 s memory poll, only while Services is visible), renders, auto-restarts, Restart / Stop.

## Project assemblies (opt-in, trust-gated)
`xaml.preview.loadAssemblies` (default **off**, experimental). When on, the first render per workspace asks: *“Loading project assemblies runs project code in the
preview process”* (choice stored per workspace; Settings page has *Forget assembly trust*). Only then `loadAssemblies:true, trusted:true, assemblyPaths, assemblyDirs`
are sent. The DLL is the newest `bin\{Debug,Release}\<tfm>\<Assembly>.dll|.exe`, else `dotnet msbuild -getProperty:TargetPath`. If none exists the panel offers **Build then preview**.
Without the opt-in the request carries `loadAssemblies:false, trusted:false`, so the host strips `ObjectDataProvider`, `XamlReader`, … (see protocol §4).

## Limitations (by design of the host)
* **No live code-behind**: `x:Class` is removed, event handlers never run, constructors / `DataContext` set in C# do not exist (use `d:DataContext` / `d:DesignInstance` with assemblies loaded).
* Events are stripped; `Loaded` never fires.
* Third-party / project controls are red placeholders **unless** assemblies are loaded.
* Window chrome (title bar, border, icon) is not drawn; only the content.
* Animations are frozen (nothing starts); `MediaElement`, web content, `http(s)` images are removed.
* Max 4096 px per side (the host lowers DPI and warns), 5000 elements in the element map.
* Unsaved edits **are** rendered (the editor buffer is sent), but source positions come from the buffer at render time: click-to-source on an “Out of date” picture may be off until the next render.
* Typing-mode refresh and the preview itself are disabled/relaxed on weak settings: Power Save Mode and large-file mode downgrade *While typing* to *On save*.

## Browser preview (demo)
Without a native platform a **demo renderer** (canvas, crude vertical layout, badge “demo renderer”) answers instead of the host so the window, zoom/pan, click-to-source,
caret sync and error mapping can be exercised. It is **not WPF** and is never used on the desktop build.

## Dev check
`node scripts/run-ts-check.mjs scripts/xaml-preview-checks.ts` — framing, element/source maps, latest-wins queue, restart hint, crash restart, runtime-missing and protocol-mismatch handling with a fake host (verified, see PROGRESS).
