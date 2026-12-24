# HANDOFF W2 — XAML language core: modern WPF syntax, context-aware IntelliSense, better catalog

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

Suites: `node scripts/run-wpf-roadmap-checks.mjs` (all PASS; new line "W2 modern XAML core" = **306 assertions**, `scripts/xaml-w2-checks.ts`).
Probe (before/after table below): `node scripts/run-ts-check.mjs scripts/xaml-w2-probe.ts`.

## What changed (per file)
| File | Change |
|---|---|
| `catalog/schema.ts` | `PropDef`: `since`, `shorthandSince`, `attachedFor{children,descendants,types,whenAttribute,relevant}`, `target`, `isDP`, `readOnlyDP`, `obsolete`, `hidden`, new `kind`s (`gridLengthList`, `cornerRadius`, `point`, `size`, `rect`, `duration`, `geometry`); `CatalogType`: `since`, `common`, `obsolete`, `hidden`; `WpfVersion`, `wpfMajorOf`. All optional → old JSON/user catalogs keep working. |
| `catalog/dsl.ts` | DSL v2: `+Type` (extend, never overwrite), `@common`, `@since`, `@shorthand`, `@kind`, `@for target= children= descendants types= rel=`, `@rodp`, `@readonly`, `since=` type flag. `compileDsl(src, ns, enums, existing)`. |
| `catalog/data/modern.ts` (new, lazy chunk) | .NET 9/10 surface (ThemeMode, Grid shorthand kind, accent colours, Fluent), applicability rules for every attached property (taken from the dotnet/wpf getters, see table in `docs/XAML_CATALOG.md`), read-only DPs (IsMouseOver, IsPressed, HasItems, …), per-type `@common` sets (≈ 45 types), 40 new types (InkCanvas, FlowDocument{ScrollViewer,PageViewer,Reader}, DocumentViewer, Thumb, Track, TickBar, ResizeGrip, AdornerDecorator, TaskbarItemInfo, ThumbButtonInfo, WindowChrome, JumpList/JumpTask/JumpPath, Table*, List/ListItem, Floater, Figure, BlockUIContainer, WebBrowser), `Slider.IsMoveToPointEnabled`, DataGrid `RowDetails*`, `ListView.View`. gzip of the source: 5.0 KB. |
| `catalog/data/enums.ts`, `ext.ts`, `catalog/index.ts` | enums (ThemeMode, DataGridRowDetailsVisibilityMode, …), `SystemColors` statics merged (AccentColor*, Light1-3, Dark1-3 + Key forms), blend directives (IsHidden, IsLocked, DesignStyle…), loader imports `modern`. |
| `service/gridLength.ts` (new) | `parseGridLengthList` (converter grammar), `gridDefinitionsOf(grid, axis)` (both forms, used by diagnostics, refactors, completion), `expandedXml`. |
| `service/attached.ts` (new) | **`isAttachedApplicable(cat, ownerProp, element, parent)`** (+ `attachedApplicability` with reason, `attachedParent`, `isAttachedRelevant`, `attachedApplicableToType`). |
| `service/wpfVersion.ts` (new) | `wpfMajorFromTfms`, `setWpfMajorResolver`, **`resolveWpfMajorFor(path)`** (for W3), `setWpfMajorOverride` (tests), `newerThanProject`. Registered by `project/runtime/service.ts` (uses new `ProjectInfo.tfms`). |
| `service/fonts.ts` (new) | `registerFontProvider(() => string[])` + static fallback (W3 extension point). |
| `service/complete.ts` | `completeAttributes` rewritten: per-type common sets, groups (Common → Layout → Appearance → Behavior → Data → Events → Attached → Directives → xmlns → not-applicable), "from <DeclaringType>" detail, attached filtering, explicit `Owner.` typing shows all with ⚠, shorthand entries + snippet, read-only DPs excluded, `d:Background/Visibility/ItemsSource/Text…`, version ⚠. `<Owner.|` property-element completion (D4). `CAP` 300 → 900 (see bug below). |
| `service/completeValues.ts` | Grid shorthand per-token completion (presets, units, counts), `Grid.Row/Column(Span)` = 0…n-1 / remaining cells, TargetType propagation (Setter/Trigger/Condition/EventTrigger, read-only DPs, `TargetName`/`SourceName`, attached filtered by target), `mc:Ignorable`, Fluent pack URIs, image-only `Source`, `Panel.ZIndex`/`Canvas.*` hints, font provider. |
| `service/resolve.ts` | `setterTargetType` handles `Style.Triggers`, `{x:Type}`, `BasedOn={StaticResource}` chains (in-document, cycle-safe), `DataType`, `TargetName`; `templateNames`. |
| `service/diagnostics.ts` | new codes `xaml.gridShorthandInvalid`, `xaml.gridShorthandDuplicate`, `xaml.featureNeedsNet<N>` (hint when project unknown), `xaml.attachedNotApplicable`; `xaml.gridIndex` understands both forms. |
| `service/hover.ts`, `service/types.ts`, `settings.ts` | hover for shorthand (grammar + expanded XML), applicability, "requires .NET N"; settings `xaml.diagnostics.gridShorthand|attachedNotApplicable|featureNeedsNet`, `xaml.preferGridShorthand`; `CompletionEntry.deprecated` (→ `CompletionItemTag.Deprecated` in `monacoAdapter.ts`). |
| `x3/refactor/grid.ts`, `registry.ts`, `types.ts`, `x3/settings.ts` | `xaml.gridToShorthand` ("Convert Grid definitions to shorthand", only when every definition has just Width/Height, no comments; `explain()` gives the reason otherwise), `xaml.gridExpandShorthand`, add/insert understand both forms and honour `preferGridShorthand` (`auto` = project TFM ≥ net10). |
| `x3/snippets/xamlSnippets.ts`, `x3/monaco/providers.ts` | Grid snippets written in shorthand when preferred. |
| `reflect/reflectCatalog.ts`, `service/values.ts` | value kinds CornerRadius/Point/Size/Rect/Duration/TimeSpan/KeyTime/Geometry + validators wired into `invalidValues`. |
| `tools/XamlPreviewHost/Host/CatalogDump.cs` | emits `attachedFor` (from the getter's `AttachedPropertyBrowsable*` via `CustomAttributeData`), `target` (getter parameter), `isDP`, `readOnlyDP` (public DP field with `ReadOnly`), `obsolete`; skips `[EditorBrowsable(Never)]` getters. JSON stays backward compatible. |
| `dev/selfChecksService.ts` | test catalog now includes `EXTRA` + `MODERN`; one old expectation changed on purpose (Button no longer lists `Grid.Row`/`Canvas.Left`; a new case asserts they appear inside a Grid). |
| `scripts/xaml-w2-checks.ts`, `scripts/xaml-w2-probe.ts`, `run-wpf-roadmap-checks.mjs` | suite, probe, runner line. |

## Probe table (before = original zip, after = this tree)
```
BEFORE
StackPanel>Button attrs: total                                 204
  attached (Owner.Prop) offered                                77
  has Grid.Row / DockPanel.Dock / Canvas.Left                  true/true/true
Grid attrs: total                                              179
  ColumnDefinitions / RowDefinitions offered                   false/false
  d:DataContext offered (prefix declared, nothing typed)       yes
Grid ColumnDefinitions="|" values                              {StaticResource } {DynamicResource } {Binding }
Trigger Property list: total                                   142
  has IsMouseOver / IsPressed                                  false/false
<Window.| total                                                237
  Window.Resources / TaskbarItemInfo offered                   true/false
  global types leaked (Button)                                 yes
Window ThemeMode offered                                       no
Grid.Column=5 with ColumnDefinitions="*,*" → xaml.gridIndex    NOT reported
Grid.Column="|" values                                         (none)

AFTER
StackPanel>Button attrs: total                                 177
  attached (Owner.Prop) offered                                50
  has Grid.Row / DockPanel.Dock / Canvas.Left                  false/false/false
Grid attrs: total                                              154
  ColumnDefinitions / RowDefinitions offered                   true/true
  d:DataContext offered (prefix declared, nothing typed)       yes
Grid ColumnDefinitions="|" values                              Auto * 2* 1* 3* 24
Trigger Property list: total                                   150
  has IsMouseOver / IsPressed                                  true/true
<Window.| total                                                42
  Window.Resources / TaskbarItemInfo offered                   true/true
  global types leaked (Button)                                 no
Window ThemeMode offered                                       yes
  d:Background / d:Visibility offered                          true/true
Grid.Column=5 with ColumnDefinitions="*,*" → xaml.gridIndex    reported
Grid.Column="|" values                                         0,1
```
Attached noise: `StackPanel > Button` 204 → 177 attributes; attached 77 → 50 (the 50 left are real `DependencyObject`-target properties: ToolTipService, AutomationProperties, KeyboardNavigation, TextElement, …). `<Window.|` 237 element types → 42 property elements.
Evidence that D1–D5, D8 failed before: the BEFORE column (D6/D7 are new API surface: grouping/common sets/`registerFontProvider`; their tests cannot even compile against the old tree).

## VERIFIED / UNVERIFIED
| Claim | Status |
|---|---|
| W2 suite 306/306; core 198 + project 85 + x3 45 + preview (8 known Linux-only failures) + case-collisions + W1 typing 4999: unchanged / PASS | **VERIFIED** (`node scripts/run-wpf-roadmap-checks.mjs`) |
| `npx tsc --noEmit`: 0 errors (baseline 0) | **VERIFIED** |
| Latency: parse+complete on a 1 605-line document P50 ≈ 2 ms, **P95 6–10 ms**, max 18 ms; completion only (parsed doc cached) P95 ≈ 1 ms; retained heap after 400 completions + GC 0.0–0.2 MB (budget 30 ms / 5 MB) | **VERIFIED** (suite prints it; note: 1 605 lines, not 2 000) |
| C# `CatalogDump.cs` compiles (`dotnet build tools/XamlPreviewHost -c Release`, .NET 8 SDK on Linux, 0 warnings/errors) | **VERIFIED (compile only)** |
| C# runs and the dumped JSON carries `attachedFor`/`readOnlyDP`/`obsolete`; dump time/size with the new fields | **UNVERIFIED (needs Windows)** → checklist W2 |
| `npm run build` | **UNVERIFIED in this sandbox**: Vite transforms all 4 394 modules, then the process is OOM-killed (2 GB box). The **unmodified W1 zip dies identically** (heap abort at 1.2 GB, `NODE_OPTIONS` 1000/1400/1536 tried, also `--minify false`). tsc is clean and the transform stage succeeded. Re-run on a machine with ≥ 3 GB. |
| Lazy catalog chunk growth | source of `modern.ts` = 5 061 B gzip (the DSL text; types are compiled at load) — **estimate**, not read from the build output |
| Real WPF behaviour of shorthand on net10, Fluent/ThemeMode, lightbulb UI, strike-through | **UNVERIFIED (needs Windows/WebView2)** → checklist |

## Known bugs / limits / not done (honest list)
* **Bug found + fixed**: completion answers were cut at `CAP = 300`; with ≈ 360 catalog types the element list lost its tail (`local:`/extra-catalog types) in production. Now 900.
* Project-aware value filters of WP-C (Command ⇒ only ICommand members, Style ⇒ TargetType-compatible, ItemsSource ⇒ collection-typed, SelectedItem ⇒ item type) are **not done**: `project/providers/completeBinding.ts` already ranks converters/styles/commands but does not filter.
* WP-A.4: outline/`Structure` still only lists `<Grid.ColumnDefinitions>` children (diagnostics, refactors and completion use both forms).
* WP-E: no MetadataLoadContext/NuGet reflection, no ContentProperty/WhitespaceSignificant/Ambient/DictionaryKey in the dump, no enum member docs; value kinds are validated only for reflected props (not for the hand-written DSL, to avoid false positives).
* `RefactorAction.explain()` exists (reason a convert is blocked) but no menu entry renders it yet.
* `since` exists for types/props only (not enum members/statics); `SystemColors.AccentColor*` are listed without ⚠.
* No dev route for the W2 suites (headless only).
* `Style BasedOn` chains resolve inside the same document only (not through the resource index).
* `<Grid.Children>`-style property elements are treated as "children of Grid" (valid XAML) although the spec text called it "not a thing".

## Next-agent notes
* W3: call `resolveWpfMajorFor(pathOrModelUri)` (service/wpfVersion.ts) for runtime/polyfill decisions; install fonts with `registerFontProvider(() => names)` (service/fonts.ts).
* Adding catalog data: edit `catalog/data/modern.ts` (DSL header in `catalog/dsl.ts`); every `@for`/`@rodp` line is asserted in the suite ("all @for owners exist").
* Do not call `completeAttributes` with a 4-arg signature expecting the old attached list: attached entries are filtered; use the typed `Owner.` prefix to list all.
