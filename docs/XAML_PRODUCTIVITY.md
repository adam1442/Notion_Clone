# XAML productivity (agent X3)

Source: `src/features/xaml/x3/`. Everything below `format/`, `colors/`, `refactor/` (except `bindingFix`/`designData`, which use X2) and `templates/mergeDictionary.ts` is Monaco-free and runs headless:
`node scripts/xaml-x3-checks.mjs` (45 checks, same suite as the dev routes `#/dev/xaml-format` and `#/dev/xaml-colors`).

```
colors/    named.ts (141 WPF colors) · model.ts (#RGB/#ARGB/#RRGGBB/#AARRGGBB parse+format, Monaco conversion, findXamlColors) · csColors.ts (opt-in C#)
format/    options.ts · common.ts (whitespace modes, markup normalizer, attribute ordering) · emit.ts (serializer) · verify.ts (equivalence net) · index.ts (formatXaml / formatXamlRange)
refactor/  types.ts (Change/Plan/RefIO/RefactorAction) · util.ts · resources.ts (xmlns + resource insertion) · wrap.ts · convert.ts · extract.ts · xmlns.ts · grid.ts
           designData.ts · bindingFix.ts · registry.ts (REFACTOR_ACTIONS, availableActions)
monaco/    runner.ts (ctx builder, dialogs, WorkspaceEdit) · providers.ts (colors, formatting, code actions, snippets) · install.ts · refactorThis.ts
snippets/  xamlSnippets.json (29) · C# snippets live in editor/languages/snippets.json (16 added, visible in Settings ▸ Live Templates)
templates/ mergeDictionary.ts (App.xaml merge) · postCreate.ts (Themes/Generic.xaml, "Add to App.xaml" offer)
explorer/  model.ts · actions.ts · Panel.tsx  (tool window `wpfResources`)
```

## Names in this repo vs. the prompt
Prompt "agent 2 snippet store JSON" → `features/editor/languages/snippets.json`; "agent 4 template system" → `features/project/templates/`; "agent 8 Code Style page" → settings category `['Editor','Code Style','XAML']`; "agent 7 Refactor This" → `features/search/navPopups.ts#showRefactorThis`; "ResourceIndex events" → `WpfRuntime.onDidChange`.

## Colors
WPF is **ARGB** (`#80FF0000` = alpha 0x80, red). Monaco `IColor` is 0..1 per channel with an explicit alpha, so the alpha-first conversion happens only in `colors/model.ts` (checked in `colors` group: alpha order, short forms, Monaco round trip). Applies to `Color`, `Background`, `Foreground`, `Fill`, `Stroke`, `BorderBrush`, any `*Brush`, `GradientStop.Color`, `Setter Value` whose `Property` is brush-typed, `ColorAnimation From/To/By`. Picking writes `#RRGGBB` when the original had no alpha and alpha is FF, `#AARRGGBB` otherwise, a name when the original was a name and the new value has one. Recomputation is throttled to one run per 300 ms per model; large-file/disabled documents are skipped (`featuresOn`). C# (`xaml.colors.csharp`, default off): `Color.FromRgb/FromArgb`, `"#…"` on lines mentioning Color/Brush, `Brushes.Name`.

## Formatter rules (`xaml.format.*`)
* Parser-based, refuses documents with syntax errors. Root text, comments, CDATA, prolog are copied verbatim; line ending style is preserved (CRLF stays CRLF); BOM kept.
* **Whitespace-significant elements are never re-flowed**: any element with direct text/CDATA, `xml:space="preserve"`, and TextBlock/Span/Bold/Italic/Underline/Hyperlink/Paragraph/Run/Floater/Figure/AccessText/`String` with inline content. Only their start tags are normalized; content is byte-identical (Persian text, ZWNJ included).
* Attributes: more than `attributesPerLineThreshold` (2) or longer than `maxLineLength` (120) → one per line; first attribute stays on the tag line (`keepFirstAttributeOnSameLine`) and the rest align under it. Order profile `default`: `x:Class`, `xmlns`, `xmlns:x`, other `xmlns:*` A–Z, `mc:Ignorable`, `x:Key`, `x:Name/Name`, `Grid.*`/`DockPanel.*`/`Canvas.*`/`Panel.*`, layout, appearance, font, content, behavior, others A–Z, events last. `alphabetical` and `off` (source order) exist. **Caution:** XAML applies attributes in order; reorder with care for order-sensitive properties.
* Markup extensions: `{Binding Path=A,Mode=TwoWay}` → `{Binding Path=A, Mode=TwoWay}`; quoted strings, `{}` escapes and `'`-delimited attributes untouched.
* `<Foo></Foo>` → `<Foo />` (`selfCloseEmptyElements`, `spaceBeforeSelfClose`), blank lines ≤ `maxBlankLines` (1), trailing comments stay on their line.
* Safety net: before/after are parsed and compared as a canonical tree (names, attributes as a set with normalized markup spacing, comments, CDATA, text, significant whitespace). A mismatch aborts the edit and shows a warning toast.
* Entry points: Monaco document/range formatting (so `code.reformat` = Ctrl+Alt+L in the Rider scheme, Shift+Alt+F in VS Code, Ctrl+K Ctrl+D in VS), action `xaml.format`, optional format-on-save (`xaml.format.onSave`, uses the save-formatter hook).

## Refactoring catalog (Monaco code actions + Refactor This + context menu ▸ Refactor ▸ XAML)
| Action id | What it does |
|---|---|
| `xaml.wrapWithGrid/StackPanel/Border/ScrollViewer/Viewbox` | wraps the element at the caret or contiguous siblings in the selection; a single wrapped element hands its `Grid.*/DockPanel.*/Canvas.*` attributes to the wrapper (multi-sibling wraps warn) |
| `xaml.unwrap` | removes a single-child container (Grid, StackPanel, Border, ScrollViewer, Viewbox, DockPanel, WrapPanel, Canvas, UniformGrid, Decorator), re-indents the child, moves attached properties to the child (dropped wrapper attributes are reported) |
| `xaml.convertAttributeToElement` / `xaml.convertElementToAttribute` | `Content="x"` ↔ `<Button.Content>x</Button.Content>`; simple single-line values, markup extensions allowed |
| `xaml.extractResource` | brush/color/Thickness/CornerRadius/double/string/FontFamily → resource with key prompt, destination quick pick (element, file, App.xaml, existing dictionaries), Static/Dynamic per setting; adds `xmlns:sys` when needed |
| `xaml.extractStyle` | moves the configured visual attributes of an element into `<Style x:Key TargetType>` setters and rewrites the element to `Style="{StaticResource …}"` |
| `xaml.addMissingXmlns` / `xaml.removeUnusedXmlns` / `xaml.sortXmlns` (`xaml.fixXmlns` picker) | well-known prefixes (x, d, mc, sys, local) or project types resolved through X2's CsIndex; unused removal keeps the `d`/`mc:Ignorable` pair consistent; sort = default, x, A–Z |
| `xaml.addMissingGridDefinitions`, `xaml.insertGridDefinitions`, `xaml.normalizeGridLengths` | rows/columns for `Grid.Row/Column(+Span)` beyond the definitions; prompt for count or `Auto,*,100`; `1*`→`*`, `auto`→`Auto` |
| `xaml.generateName` | proposes `SaveButton` from Content/Text/Header/Title (or `Button1`), unique per file |
| `xaml.addDesignDataContext` | needs X2: ViewModel inferred from code-behind → `d:DataContext="{d:DesignInstance Type=local:Vm, IsDesignTimeCreatable=False}"`, adds `xmlns:d/mc` and `mc:Ignorable` |
| `xaml.createViewModelProperty` | needs X2: unresolved binding path segment → member in the ViewModel following its style (CommunityToolkit `[ObservableProperty]`/`[RelayCommand]`, `SetProperty` pattern, `OnPropertyChanged(nameof())` pattern, else auto-property); type guessed from the target property |

Every action is a pure function `plan(ctx, io) → Change[]` (offset edits, possibly in several files) applied through `applyWorkspaceEdit` (one undo step, toast for multi-file). Re-parse safety is asserted by the `refactor` checks.

## Other action ids
`xaml.format`, `xaml.wrapWith` (Ctrl+Alt+T Rider/VS Code, Ctrl+K Ctrl+S VS), `xaml.unwrap`, `xaml.convertAttributeToElement` (toggles both directions), `xaml.extractResource`, `xaml.extractStyle`, `xaml.fixXmlns`, `xaml.generateName`, `wpf.openResourceExplorer`; internal Monaco command `xaml.x3.run`. Main menu: Refactor ▸ XAML… items, View ▸ Tool Windows ▸ Open WPF Resources, Code ▸ Reformat Code. Status bar “XAML ▾”: toggles for colors, diagnostics, format-on-save.

## Settings
`xaml.format.{attributesPerLineThreshold,maxLineLength,keepFirstAttributeOnSameLine,attributeOrder,normalizeMarkupExtensions,selfCloseEmptyElements,spaceBeforeSelfClose,maxBlankLines,onSave}` (Editor ▸ Code Style ▸ XAML; indent size/style come from the model, i.e. EditorConfig), `xaml.colors.{enabled,csharp}`, `xaml.refactor.{styleProperties,resourceReference,extractDestination,gridDefaultLength}`.

## Snippets / templates / Resource Explorer
* XAML snippets (29) appear only where an element may start (`<gr` or `gr` in content) and `window/usercontrol/page/resourcedictionary` only in an empty document. C# WPF snippets: propn, inpc, propdp, propa, routedevent, relaycommand, vm, obsprop, obscmd, converter, multiconverter, behavior, attachedbehavior, valrule, dispatcher, ctrlprop (fully qualified names, no namespace wrapper).
* New ▸ templates (WPF projects): ViewModel (flavor from package refs: CommunityToolkit.Mvvm → `TOOLKIT`, Prism → `PRISM`, ReactiveUI → `REACTIVEUI`, else INPC), View + ViewModel, Window with ViewModel, Value/Multi-Value Converter, Behavior, Custom Control (+ `Themes/Generic.xaml` create/merge), Attached Property, Resource Dictionary Colors/Styles/Converters. After creating a dictionary the IDE offers “Add to App.xaml” (`planMergeDictionary`: re-parsed before writing).
* Resource Explorer (`wpfResources`, right stripe, lazy): dictionary/type grouping, search, type filter, swatches, usage counts (`{Static|DynamicResource}` scan), “unused only” report (labelled “may be referenced dynamically”), Go to Definition (double click), Find Usages, Rename (opens the definition and runs X2's rename), Copy `{StaticResource Key}`, Delete (confirms, warns when used). Refreshes on `WpfRuntime.onDidChange` (300 ms debounce).
