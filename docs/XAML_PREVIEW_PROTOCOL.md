# XAML Preview Host — protocol, pipeline, limits (agent 25A, series part 8/14)

`tools/XamlPreviewHost` is a small WPF companion process (`net8.0-windows`, `RollForward=LatestMajor` since W3, framework-dependent, ≈0.3 MB).
It renders XAML with the **real WPF engine** and returns a PNG, an element map and a source map. The editor integration is part 25B.
It runs **only while a preview is open** (no permanent RAM cost), shows no window, and never writes to stdout except framed messages.

Location in the portable ZIP: `tools\xaml-preview\XamlPreviewHost.exe` (built by an optional CI step with `continue-on-error: true`).
Needs a .NET *desktop* runtime ≥ 8 (any newer major works).

## 1. Transport

stdin/stdout, **LSP-style framing** (identical to what the editor already speaks to language servers):

```
Content-Length: <bytes>\r\n
\r\n
<UTF-8 JSON, exactly <bytes> bytes>
```

* One flat JSON object per frame, camelCase, discriminated by `type` (`hello | render | hitTest | shutdown`). `id` is a **number** echoed in the response.
* Max frame 64 MB, max header block 8 KB. Garbage → the host logs to stderr and exits (the editor restarts it).
* stderr = bounded log (256 KB, then truncated). Spawn with `CREATE_NO_WINDOW` (the exe is a WinExe, no console flash anyway).
* The host exits when stdin closes, on `shutdown`, or when it is stuck (see watchdog).

## 2. Messages

### hello → `{type:"hello", id, ok, version, runtime, wpfVersion, protocol:1, pid}`

### render

Request (all optional except one of `xamlText` / `xamlPath`):

| field | meaning |
|---|---|
| `xamlText` | the (possibly unsaved) buffer. If both are given, `xamlPath` only supplies the base directory |
| `xamlPath` | file on disk; its folder resolves relative resource references |
| `projectDir` | project root: resolves `/rooted` and `pack://application:,,,/…` references, locates `App.xaml` |
| `appXamlPath` | override of `projectDir\App.xaml` (its `Application.Resources` are loaded) |
| `resourceDictionaries` | extra dictionaries (absolute paths, max 64), loaded after App.xaml, later wins |
| `loadAssemblies`, `trusted`, `assemblyPaths`, `assemblyDirs` | phase 2, see §5. **Both flags must be true**, otherwise nothing is loaded |
| `assemblyState` | only when `loadAssemblies` is false: `off` \| `untrusted` \| `notBuilt`. Used to word warnings; grants nothing |
| `sourceTypes`, `sourceBuffers`, `projectDirs` | project controls that may be expanded from source, see §4a |
| `width`, `height` | layout size in DIPs (override document size) |
| `dpi` | 48…384, default 96. Pixels = DIPs × dpi/96 |
| `background` | `transparent` (default) \| `white` \| `dark` \| `checker` |
| `options` | see below |

`options`: `promoteDesignAttributes` (true), `tolerateUnknownTypes` (true), `assignUids` (true), `pngInlineLimitKb` (192),
`tempDir`, `restartAfterRenders` (150), `restartWorkingSetMb` (450), `timeoutMs` (10 000, 1 000…120 000), `maxElements` (5 000),
`designDataContext` (true), `flush` (true).

Response:

```jsonc
{ "type":"render","id":7,"ok":true,
  "pngBase64":"…"            // or "pngPath" (PNG > pngInlineLimitKb and options.tempDir given; the host keeps the last 3 files)
  "pixelWidth":640,"pixelHeight":360,"dpi":96,"scale":1,         // scale = pixels per DIP
  "layoutWidth":640,"layoutHeight":360,"rootType":"Window",
  "elements":[{"uid":"kk3","type":"TextBlock","name":"tb","x":16,"y":16,"w":120,"h":18,"parentUid":"kk2"}],   // DIPs, relative to the captured root
  "elementsTruncated":true,                                       // only when the element cap was hit
  "sourceMap":[{"uid":"kk3","startLine":22,"startCol":9,"endLine":22,"endCol":75,"tagEndLine":22,"tagEndCol":60}],  // ORIGINAL text, 1-based, end exclusive
  "warnings":["…"],"elapsedMs":84,
  "sourceFiles":["C:/ws/App/Views/Card.xaml"],                    // §4a: files read (or tried); saving one should re-render
  "placeholders":[{"name":"Badge","reason":"unresolved"}],        // §4a: project types still shown as placeholders
  "restart":true,"hint":"restart: …" }                            // optional lifecycle hint
```

Failure: `{ok:false, error:{kind, message, line?, col?}, warnings}`. `line/col` are positions in the **original** text (mapped back through the
preprocessing edits). `kind`: `xml | parse | type | resource | assembly | unsupported | timeout | cancelled | oom | internal | argument`.
Cancelled requests: `{ok:false, cancelled:true, error:{kind:"cancelled"}}`.

Notes for clients
* `uid` values are **not unique** when an element lives inside a template that is instantiated several times (all instances share the uid and map to the template source).
  A user-written `x:Uid`/`Uid` is used as the uid as-is (first occurrence wins).
* Elements that are not visible (`Collapsed`/`Hidden`) and their subtrees are not listed.
* The editor draws the PNG at `pixelWidth × pixelHeight`; element/hit-test coordinates ×`scale` = image pixels.

### hitTest `{type:"hitTest", id, x, y}` → `{ok, uid, chain:[innermost … outermost]}`
`x,y` in DIPs of the rendered root (image pixel ÷ `scale`). Uses `VisualTreeHelper.HitTest` on the retained tree of the **last** render, falls back to the
smallest element rectangle containing the point (transparent panel areas are invisible to WPF hit testing). Chain contains only uids that exist in the source map.

### shutdown → `{type:"shutdown", ok:true}` then the process exits.

## 3. Request scheduling, watchdog, memory

* One STA dispatcher renders **one request at a time**. A newer `render` cancels queued (not started) older `render`s; a newer `hitTest` cancels queued `hitTest`s.
  A running render is not interrupted but checks for a newer queued render between phases and then answers `cancelled`.
* References to another machine (`\\server\share`, `//server`, `file://server`) are dropped with a warning before any file access (attributes, property element text, dictionaries, fonts, source types). Only the share the previewed project itself lives on is allowed. `pack://application:,,,` is unaffected.
* Temp pictures (`pngPath`) are deleted on shutdown (a response with `restart:true` carries `pngBase64` instead); the editor removes leftovers older than 5 minutes when it first creates the temp folder.
* WPF never opens a referenced picture file itself: it loads a copy from `%TEMP%/kk-xaml-images/<pid>` (keyed by path, time and size), so the file is not locked and a changed picture is picked up. After a released tree the host only starts background collections (every 10 releases or +150 MB working set).
* stdin/stdout carry frames only. After opening the raw streams the host points `Console.Out` at stderr (first 64 K characters) and `Console.In` at an empty reader, so loaded project code cannot corrupt the protocol.
* Watchdog: each render has `timeoutMs`. On expiry the response `{error.kind:"timeout", restart:true}` is sent; if the dispatcher is still stuck 1.5 s later the process exits (code 4).
* Memory guard: the working set after the first render is the baseline. The response carries `restart:true` when the working set exceeds `max(restartWorkingSetMb, baseline + 200 MB)`, or after `restartAfterRenders` renders if it also grew by 50 MB or more. The editor should restart the host
  *after* showing that result. The previous visual tree is released and the GC forced at the start of every render.
* `restart:true` is also sent when a loaded project assembly changed on disk (loaded assemblies cannot be unloaded).

## 4. Preprocessing (text level, offsets preserved through an edit map)

The tolerant tag scanner (`XmlScanner`) never throws; edits are non-overlapping replacements on the original text. Parser line/col are mapped back via `EditMap`.

| rule | detail |
|---|---|
| Uid | `Uid="kkN"` is inserted after the element name of every **UIElement** start tag (type resolved by reflection; placeholders count). Existing `x:Uid`/`Uid` is never replaced, only mapped. Plain `Uid` is used instead of `x:Uid` (same property; no dependency on the `x` prefix) |
| removed | `x:Class`, `x:Subclass`, `x:ClassModifier`, `x:FieldModifier`; every **event attribute** (decided by reflection on the element type — CLR event, `…Event` routed-event field, `Add…Handler` — with a known-events fallback list; attached events `Mouse.MouseEnter` too); `<EventSetter>` elements; the XML declaration (the stream is re-encoded as UTF-8) |
| kept | `mc:Ignorable="d"` and all other `d:` attributes (ignorable) |
| d: promotion | `d:Text/Content/ItemsSource/Width/Height` become real attributes when the real one is absent and the value is not `{d:SampleData}/{d:DesignInstance}/{d:DesignData}`; `d:DataContext` only when it is a plain value. `d:DesignWidth/DesignHeight` on the root give the default layout size |
| resource URIs | `Source/UriSource/ImageSource/Icon` values ending in an image/xaml extension (or `pack://`) are resolved (relative to the file, to `projectDir`, `pack://application:,,,/[Asm;component/]path`) and rewritten to `file:///`. Not found → attribute removed + warning. `http(s)` → removed (no network). `MediaElement/WebBrowser/Frame` `Source` removed. `FontFamily="/Fonts/#Vazir"` is rewritten to an absolute `file:///…/Fonts/#Vazir` |
| merged dictionaries | `<ResourceDictionary Source="…"/>` children are **lifted out**, loaded by the host (own preprocessing, cache) and merged into the private dictionary in document order (flattened) |
| missing resources | `{StaticResource K}` for a key the parser cannot find is turned into `{DynamicResource K}` and the render retried (warning, not a crash). Binding `Converter` is not a dependency property, so a missing *converter* is still an error |
| unknown types | elements whose xmlns/type cannot be resolved (custom controls, third-party libraries — unless assemblies are loaded) become placeholders: `Border` (empty) / `Grid` (has children) / `TextBlock` (has text) with a red tint, keeping only layout attributes (`Width Height Min/Max* Margin alignment Visibility Opacity FlowDirection Background Name Grid.* DockPanel.Dock Canvas.* Panel.ZIndex`). Their property elements are removed (`.Resources` is kept), keyed resources of unknown types are removed (references become dynamic), `Style/Template TargetType="local:X"` is removed, attributes using unresolved prefixes and markup extensions of unknown types are removed — each with a warning |
| sandbox | when the workspace is **not trusted** (`trusted:false`): `ObjectDataProvider, XmlDataProvider, XamlReader, XamlWriter, Process, ProcessStartInfo, WebBrowser, SoundPlayerAction, WindowsFormsHost, Assembly, AppDomain, Activator` elements are removed. (WPF's built-in "restrictive" reader is an allow-list that rejects `Style/Setter/Binding/x:Static`, so it cannot be used.) |

## 4a. Source expansion (UserControls and custom controls without a build)

A project type that the type resolver cannot find (loading off, untrusted, not built, or newer than the loaded build) is expanded from
its source instead of becoming a placeholder. Nothing is compiled or executed; the files go through §4 (no `x:Class`, no events, same
sandbox when untrusted). Older hosts ignore the three request fields.

| request field | content |
|---|---|
| `sourceTypes` | ≤2000 × `{type, assembly, kind, base?, file, theme?, root}`. `type` = CLR full name; `kind` = `userControl` (`file` = its `.xaml`) or `control` (`file` = the declaring `.cs`, `base` = simple name of the first framework base class, `theme` = the project's `Themes/Generic.xaml`); `root` = its project directory |
| `sourceBuffers` | `[{path, text}]` unsaved editor buffers; used instead of the file on disk |
| `projectDirs` | directories source files may be read from, in addition to `projectDir`. A file (including every merged dictionary, links followed) outside them is refused |

* Matching: `clr-namespace:` xmlns + element name (+ `assembly=` when written; otherwise the referring file's project wins). XmlnsDefinition URIs are not matched.
* The usage element becomes the framework base element (`UserControl` for user controls); it keeps the usage-site attributes of that base class, its `Uid` and its source range. Attributes and property elements that only exist in project code are dropped with a warning. Expanded content has no uids, so a click selects the usage element.
* UserControl: its XAML with its own resources and merged dictionaries. Layout values of its root (`Width`, `Height`, `Margin`, alignment, min/max) move to the usage element unless set there. Content written at the usage site replaces the control's content.
* Custom control: the default style of `Themes/Generic.xaml` and its merged dictionaries, re-targeted to the base class. `TemplateBinding`, `Setter` and `Trigger` on properties the base class does not have are dropped (warning). Without a style, a base class with its own look keeps it; a bare `Control`/`ContentControl` shows a placeholder.
* Limits: nesting ≤8, cycles stop with a placeholder, ≤200 expanded files and ≤4 M characters per render, ≤512 K characters per file.
* `placeholders[].reason`: `unresolved | undeclaredPrefix | cycle | depth | size | unreadable | noStyle`.
* Restart: after `restart:true` with hint `restart: project assemblies changed` the editor stops the host **and renders again**; it also renders again after a successful build when the preview uses (or waits for) project assemblies.

## 5. Hosting, resources, layout, capture

* Root `Window`: never shown. Its `Content` is moved into a `ContentPresenter` inside a `Border`; `Window.Resources`, `Background` (default `WindowBrush`), fonts, `Foreground`, `FlowDirection`, `Language`, `Padding`, a local `DataContext` and `Width/Height` (default 800×450, or `SizeToContent` → measured) are carried over. `Title`, `Icon`, chrome are not drawn. The window object is closed after the render.
* `Page`: same (size from `WindowWidth/Height`). Other `FrameworkElement` roots (UserControl, panels, controls): hosted in the `Border`; size = `Width/Height` or `d:DesignWidth/DesignHeight`, else measured (fallback 300×300 with a warning).
* `ResourceDictionary` / `Application` (App.xaml) roots: rendered as a **resource gallery** (swatches for brushes/colors, type names for the rest, ≤150 rows). `DataTemplate` roots: rendered with an empty data object.
* Resources: App.xaml `Application.Resources` (its xmlns declarations are copied to a synthetic `<ResourceDictionary>`), then `resourceDictionaries`, are loaded into one private `ResourceDictionary` which becomes `Resources` of the host `Border`. **While the document is parsed that dictionary is temporarily merged into the host process' own `Application.Resources`** (parse-time `{StaticResource}` lookups only see Application scope) and removed right after the load; it is never persistent. Parsed dictionaries are cached (≤16, validated by file time+length).
* Layout: `Measure → Arrange → UpdateLayout`, then one dispatcher pump at `Background` priority (`options.flush`) and `UpdateLayout` again. `Loaded` events do not fire (the tree is not in a PresentationSource); storyboards/triggers on `Loaded` therefore never start (nothing animates); `MediaElement` is not loaded; images load from files only.
* Capture: `RenderTargetBitmap(Pbgra32, dpi)` → `PngBitmapEncoder`. Background drawn first. Caps: 4 096 px per side (DPI is lowered, warning) and 4 096 DIPs layout; `OutOfMemoryException` → `oom` + restart hint.

## 6. Phase 2 — project assemblies (experimental, opt-in)

`loadAssemblies:true` **and** `trusted:true` are both required. Otherwise a warning is returned and nothing is loaded.
* Only files under `projectDir` or `assemblyDirs` are accepted (full-path prefix check); everything else is refused with a warning.
* A native file in `assemblyPaths` (the .NET apphost `App.exe`) is replaced by the `App.dll` next to it; without one it is reported as not a .NET assembly.
* The `*.dll` of `assemblyDirs` (≤8, after the folders of `assemblyPaths`, which win) supply dependencies. A dependency that cannot be resolved is reported by name (`Missing assembly 'X'`).
* Warnings about unresolved types name the actual reason (setting off, workspace not trusted, not built, load error, or not found in the loaded assemblies).
* **Framework pack URIs** (`PresentationFramework`, `.Fluent`, `.Aero`, `.Aero2`, `.AeroLite`, `.Classic`, `.Luna`, `.Royale`, `PresentationCore`, `WindowsBase`, `System.Windows.Controls.Ribbon`; exact names) work even when assemblies are off and are never mapped to project files. Every other external pack URI needs loaded assemblies. Fluent needs WPF 9+.
* Assemblies are loaded with `Assembly.LoadFrom` from a **shadow copy** (`%TEMP%\kk-xp-asm-<pid>\dN\`, all `*.dll` of the directory, ≤400 files / 300 MB) so `bin\` is never locked.
  A default-context `AssemblyResolve` handler resolves dependencies **only** from those shadow copies. Stale folders of dead host processes are swept at the next start.
* Loaded assemblies feed the type resolver: `xmlns:local="clr-namespace:X"` without `assembly=` is rewritten to `…;assembly=<Name>` when a loaded assembly contains the namespace; `XmlnsDefinition` URIs of third-party libraries are registered; unresolved elements stop being placeholders.
* `d:DataContext="{d:DesignInstance Type=local:Vm}"` on the root: the type is instantiated if it is non-abstract with a **public parameterless constructor** (exceptions are caught and reported as warnings; the render watchdog is the time limit) and assigned as `DataContext` of the host.
* `pack://application:,,,/Other.Assembly;component/…` dictionary references that are not files in the project are left untouched in this mode (WPF resolves them through the loaded assembly's BAML resources). **Assumed, not verified:** `Application.ResourceAssembly` is the host exe, so application-relative packs (`pack://application:,,,/Themes/X.xaml`) are only supported when the file exists in the project (they are rewritten to `file:///`).
* Loading executes project code (static constructors, view-model constructors). A loaded assembly stays loaded until the process ends; a changed file ⇒ `restart:true`.

## 7. `--selftest`

`XamlPreviewHost.exe --selftest [--out <dir>]` renders a built-in sample (a `Window` with `x:Class`, event handlers, an `EventSetter`, `d:` attributes,
Persian RTL text, an unknown custom control and a missing resource) on a checker background and writes `selftest.png` + `selftest.json`, printing the JSON to the parent console
(a WinExe attaches to its parent's console with `AttachConsole`). Exit code 0 = PNG written.
Expected: the PNG shows the title text in blue, the design text line, the Persian line right-aligned, a bordered box, a red-tinted placeholder (≈160×28) and two buttons;
`warnings` contains the unknown-type placeholder, the removed `EventSetter` is silent, and the missing `MissingBrush` warning.

## 8. Limitations

* **No code-behind**: `x:Class` is removed, event handlers never run, `InitializeComponent`/constructor logic/`DataContext` assignments in C# do not exist. Bindings show nothing unless a design `DataContext`/`d:` value is supplied.
* **Third-party controls and local types** need phase 2 (assemblies) — otherwise placeholders.
* Window-specific: no chrome, no `WindowStyle`, `Topmost`, `Owner`, `Title`; `AllowsTransparency`/`WindowChrome` styling is not applied (only the content is rendered).
* DPI: DIP-based layout at the requested dpi; the process is DPI-unaware by manifest, so system DPI never changes results. Text uses grayscale AA on transparent backgrounds.
* Marking-up features that need a live tree (`Loaded`, `Visibility` triggers driven by events, `VisualStateManager` transitions, animations, `MediaElement`, `WebBrowser`) do not run.
* Markup extensions of unresolved types (`{local:Foo}`) and attached properties of unknown owners are removed with a warning; `x:Static` of project types needs assemblies.
* Images are read from files; they may stay locked until the next GC (the host forces a GC after each render).

## 9. Verified vs assumed

Verified on the build machine (Linux, .NET SDK 8.0.428, `EnableWindowsTargeting`; **no Windows, no WPF runtime**):
* ✅ `dotnet build -c Release` of the host: 0 errors, 0 warnings. `dotnet publish -r win-x64 --self-contained false` produces `XamlPreviewHost.exe/.dll/.runtimeconfig.json` (`rollForward: Major`, `TieredPGO: false`, `System.GC.Concurrent: false`, invariant globalization).
* ✅ Framing + JSON DTOs (round trip, two frames in one stream, garbage rejection) and the whole preprocessor (scanner, uid assignment incl. user `x:Uid`, event/`x:Class`/`EventSetter` removal, placeholders, property-element removal, keyed-resource removal, merged-dictionary lifting, http removal, sandbox deny-list, error-offset mapping incl. Persian text) — run in a throw-away console harness with stubbed WPF types (the harness is not part of the repo).

**Assumed / unverified (needs Windows):** everything that touches the WPF runtime:
1. `Uid="kkN"` is accepted by `XamlReader.Load` on every UIElement, including inside templates (and is carried into template instances).
2. Parse-time `{StaticResource}` finds keys through the temporarily merged `Application.Resources`; `Application` can be created without `App.xaml` and without a `Window`.
3. Moving `Window.Content` into the host, sharing `Window.Resources` with a second owner, and `Window.Close()` on a never-shown window do not throw (errors are caught and ignored).
4. `Dispatcher.Invoke(Background)` from inside a dispatcher callback pumps the queue safely (re-entrancy is guarded by `busy`).
5. `XamlParseException.LineNumber/LinePosition` point at the element/attribute (the mapping is exact to the processed text; ±1 column differences are possible).
6. `RenderTargetBitmap` of an un-parented, laid-out `Border` renders text, templates and `ClearType` fallbacks correctly; memory returns after `GC.Collect`.
7. Hit-testing an un-parented tree works.
8. Phase 2: `LoadFrom` + `AssemblyResolve` resolves dependencies and BAML `pack://…;component/` dictionaries; XmlnsDefinition resolution; `d:DesignInstance` creation.
9. `AttachConsole` prints `--selftest` output into the parent console (the JSON file is always written).
10. `ObjectDataProvider`-style deny-list is a text-level mitigation, **not a sandbox**: `x:Static` can read any static property of loaded types, and trusted mode runs arbitrary project code.

## 10. Build

```
dotnet build tools/XamlPreviewHost -c Release
dotnet publish tools/XamlPreviewHost -c Release -r win-x64 --self-contained false -p:PublishSingleFile=false -o dist-portable/tools/xaml-preview
```
CI: `actions/setup-dotnet@v4` (8.0.x, no prerelease) + the publish step, both `continue-on-error: true`; the packaging step copies `dist-portable/tools/xaml-preview` into `tools\xaml-preview` of the ZIP if `XamlPreviewHost.exe` exists.
A build on a non-Windows machine needs `-p:EnableWindowsTargeting=true` (already set in the csproj).


## 8. Protocol v2 (W3) — additive, negotiated, v1 stays valid

**Negotiation.** The client's `hello` carries `protocol: 2`. The host answers `min(client, 2)` (a client that sends nothing is v1 and gets `1`, so an old editor keeps working). The v2 client accepts any host protocol in `1…2`; a v1 host has no `capabilities`, and the client then strips `sessionId`/`priority` and reports `listFonts`/`diagnostics`/`cancel` as unavailable (`null`/`false`, never an error).

`hello` response (v2 additions): `capabilities: ['sessions','cancel','priority','listFonts','diagnostics','themeMode','gridShorthandPolyfill','errorDetail','viewOverrides']` (W4: `inspect` was advertised by W3 but never implemented — removed; see §11 for the status of the inspector), `minProtocol`, `wpfMajor` (the WPF major the host REALLY runs on), `processArch`, `workingSetMb`.

**Sessions.** `render`, `hitTest`, `closeSession`, `cancel` take an optional `sessionId` (string); every response echoes it. The host keeps one `SessionState` per id (visual tree, uid set, element map; LRU-bounded at 6 sessions, the evicted tree is disposed); resource-dictionary caches stay global. Absent `sessionId` = the implicit v1 session `""`.
* **Latest wins is per session**: a new `render` replaces *queued* renders of the same session only; a running render is aborted only by a newer render of the same session (or `cancel`). Different sessions never cancel each other. One render is in flight at a time (single STA dispatcher).
* `priority: 'active' | 'background'` — queued active requests are served before queued background ones (no preemption of the running one).
* `closeSession {sessionId}` → `{ok, sessionCount, hint:'closed'|'unknown session'}`; frees the tree immediately.
* `cancel {targetId?}` or `cancel {sessionId?}` → queued matches are answered at once with `{ok:false, cancelled:true, error.kind:'cancelled'}`, the running one stops at its next checkpoint; the `cancel` itself is answered `{ok:true, hint:'N queued and M running request(s) cancelled'}`.
* Responses of `render` also carry `sessionCount` and `workingSetMb`. Default memory guard `restartWorkingSetMb` is now **450 MB** (was 700) for 4 GB machines.
* After a host crash the editor keeps its session id list (`previewHost.sessionIds()`); the host state is rebuilt by re-rendering each session.

**listFonts** `{refresh?, projectDir?}` → `{families:[{name, localizedNames?, isSymbol?, isMonospace?, source:'system'|'user'|'project', faces:[{weight,style,stretch}]}], signature, elapsedMs, notes?}`. `signature` = SHA-1 (16 hex) of the font folders' file counts + newest mtimes, the HKCU/HKLM font registry value counts and the project font files — the editor's persisted cache key. `source:'user'` = per-user fonts WPF did not list itself (read from `%LOCALAPPDATA%\Microsoft\Windows\Fonts` + HKCU font registry); the preprocessor then rewrites a plain `FontFamily="X"` to `file:///…/#X`.

**selfDiagnostics** `{fonts?:[names], projectDir?}` → `{diagnostics:[{section,key,value,status}], probes:[{font,width,baselineWidth,applied,resolved,note}]}`; the same report is printed by `XamlPreviewHost.exe --diagnostics [--font "Name"]…`. A probe is `applied` when its width differs from the fallback width **or** the resolved glyph typeface belongs to the requested family (Segoe UI normally is the fallback, so width alone would report it as missing). Per-user fonts that WPF does not list are reported with status `info`: the preview rewrites a plain `FontFamily` name in the previewed XAML to the font file (not in merged resource dictionaries, code, or the probe itself).

**Render options (v2).** `options.gridShorthand: 'auto'|'always'|'never'` (auto = expand `ColumnDefinitions="…"` only when WPF < 10), `options.emulateWpfMajor` (act like an older WPF for polyfills/themes; self-tests).

**Errors.** `error.kind` gains `font | io | host`; `error.exceptionType` and `error.detail` ("Type: message ← Type: message") carry the ORIGINAL exception chain verbatim. `ThemeMode` (root Window or App.xaml Application) is mapped to a Fluent dictionary merged at the lowest precedence when WPF ≥ 9 (`Light`→`Fluent.Light.xaml`, `Dark`→`Fluent.Dark.xaml`, `System`→`Fluent.xaml`), otherwise a warning and Aero2.

## 11. W4 additions — view overrides (capability `viewOverrides`)

`render` accepts three optional string fields (anything else/invalid is ignored; a bad value never fails a render):

| field | values | effect on the host root (`HostRoot.Outer`, so it inherits down the tree) |
|---|---|---|
| `flowDirection` | `ltr` \| `rtl` | `FlowDirection` |
| `language` | BCP-47 tag (`fa-IR`, `en-US`, `zh-Hans-CN`) | `Language = XmlLanguage.GetLanguage(tag)` (culture of `StringFormat`, date/number bindings, localized font names). An invalid tag adds a warning. |
| `theme` | `light` \| `dark` | forces the Fluent theme (WPF 9+) and wins over the document's `ThemeMode`; on WPF < 9 a warning says the default Aero2 theme is used |

Normalisation is WPF-free (`Rendering/ViewOverrides.cs`, unit-tested: `XamlPreviewHost.Tests/ViewOverridesTests.cs`). The editor sends the fields only when the session's switch is not “default”, and the toolbar disables the **Theme** switch unless the host announced `viewOverrides` (a v1/v2 host without it simply ignores the fields).

Sessions are addressed by `kk:<normalised path>` (one per XAML file, created lazily by its first render, `closeSession` on tab close/delete, re-created after a rename).

**Isolate element** is purely client side (no protocol change): `xamlText` = the original text with everything outside the element replaced by whitespace (so every source position stays valid) and the inherited `xmlns`/`mc:Ignorable` inserted into the element's start tag; the editor undoes the column shift of that one line when it maps the source map/error back.

**Inspector (`inspect`) — NOT implemented.** The planned request/response (uid → type, name, `ActualWidth/Height`, `Margin/Padding/Alignment`, `Grid.Row/Column`, `DataContext` type, value source per set property via `DependencyPropertyHelper.GetValueSource`) is left for a later agent; the capability name `inspect` is reserved for it.
