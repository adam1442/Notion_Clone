# XAML project intelligence (agent X2)

XAML only becomes useful when it understands the project: view models, resources, code-behind. There is no Roslyn in a browser
(and the real server costs hundreds of MB), so X2 adds a **lightweight, in-process C# declaration index** plus a **resource index**, and plugs
project-aware providers into the X1 language service. Source: `src/features/xaml/project/`.

```
csindex/     tokenizer.ts (tolerant, literal/comment aware) · parserBase/parserMembers/parser.ts (declarations only) · toolkit.ts (CommunityToolkit.Mvvm emulation)
             builtins.ts (framework type table) · csIndex.ts (per-project, incremental, partial merge) · typeQuery.ts (TypeQuery API)
resources/   resourceIndex.ts (scan + scope rules + merged dictionaries) · preview.ts (colour/number previews, swatch emoji) · systemResources.ts
core/        project.ts (WpfProject = CsIndex + TypeQuery + ResourceIndex + XAML texts) · xtypes.ts · bindingPath.ts · dataContext.ts · markupWalk.ts
providers/   completeTypes/completeBinding/completeEvents (contributors) · diagnostics · hover · navigation (symbolAt/definitions) · references (find usages, rename plans)
             related.ts (Go to Related) · outline.ts (Structure) · contribute.ts (registration) · envRegistry.ts
runtime/     service.ts (files → index, idle slices, overlays, watchers, Power Save) · bridge.ts (Monaco providers) · edits.ts (offset edits → WorkspaceEdit, createHandler)
             actions.ts (Go to Related) · ui.tsx (status widget + rename preview) · settings.ts · stats.ts
tests/checks/xaml/project/   harness and self-checks (not shipped)
```
Headless run of the whole suite: `node scripts/xaml-project-checks.mjs` (esbuild bundle).

## Extension points added to X1 (additive, documented)
* `service/hooks.ts`: `serviceHooks.register({ id, hover?, diagnose?, symbols? })`, and `docKeys` (the key a document was parsed under = Monaco model URI).
* `CompletionEntry.additionalEdits` (extra edits, e.g. `xmlns:`), `CompletionEntry.command` (`xaml.createHandler`).
* `completionContributors` (X1) is used for xmlns, types, x:Class, DataType, binding paths, resources, TemplateBinding, event handlers.

## Project types as catalog types

Completion, value completion, `Setter`/`Trigger`, property elements, diagnostics, hover and semantic tokens read **catalog** types only. Project types reach them through an overlay, not through separate providers:

* `core/typeAdapter.ts`: one C# type → one `CatalogType` with its *own* members (CLR and dependency properties with value kinds and enums, read-only DPs, events including routed ones, `RegisterAttached` + `Get`/`Set`, `[ContentProperty]`, XML doc summaries, `[Obsolete]`, `[EditorBrowsable(Never)]`). Inheritance is the catalog's normal `base` walk down to the framework type. A partial class without a base class takes it from the root element of the XAML file whose `x:Class` matches (WPF states the base only in the generated `.g.cs`; `obj/` is not indexed). The root may be prefixed (a framework, project or library base); binding paths (`TypeQuery.implicit`) see the same base. A `*.xaml.cs` class whose XAML is not known counts as "unresolved base": no unknown-member diagnostics.
* `core/projectCatalog.ts`: `ProjectCatalog`, one per `WpfProject` and shared catalog. Project xmlns URIs map to namespace ids `cs:<CLR ns>[|…]`; types are adapted lazily and cached until `CsIndex.version` (or the shared catalog `version`) changes. It never writes to the shared catalog. A project enum that reuses a catalog enum's name with other members is keyed by its full name.
* **Precedence**: source wins over reflected (`--dump-catalog`) data for the same type; reflected data only fills gaps, and supplies types the index does not have.
* **Refresh**: reflection runs on XAML start, on "reload catalogs", on a workspace switch (the old project layer is dropped at once) and 1.5 s after the last successful build or rebuild (`reflect/refresh.ts`). Unchanged outputs cost a folder stat walk; see `XAML_CATALOG.md` for the layer rules.
* **Scoping**: `ServiceHook.catalog(doc, catalog)` gives the language service the owning project's overlay; `envFor` does the same for providers (`env.cat`). `resolveXType` asks the C# index first, then the catalog.
* **Conservative diagnostics**: an unresolved base, a member-generating attribute (`[DependencyProperty]` generators) or an unfinished scan makes the type open: no unknown-member reports.
* Project attached properties are offered with their prefix (`local:Owner.Name`), never unprefixed. Attached *events* and attribute-name go-to-definition are not modelled.

## Limited IntelliSense note

The XAML status widget names, once per document, the types whose members are incomplete and why (`project/limitedTypes.ts`): **not indexed yet** (the first scan is running, or Power Save has not read the type), **not built** (a library namespace with no known types: build the solution so it can be reflected; needs the companion host and a trusted workspace), **unresolved base** (a base class found neither in source nor in the catalog). The tooltip lists all of them. Misspelled names in a known namespace are left to diagnostics.

## Index design

* **Source generators** are emulated from syntax (`csindex/toolkit.ts`): CommunityToolkit.Mvvm `[ObservableProperty]` / `[RelayCommand]`, partial `[GeneratedDependencyProperty]` properties, and DependencyPropertyGenerator's class attributes `[DependencyProperty<T>("Name")]` / `("Name", typeof(T))`, `[AttachedDependencyProperty<T, TTarget>("Name")]`, `[RoutedEvent("Name", …)]`. Types using generators stay "open": no unknown-member diagnostics.
* **Generic base classes**: type arguments are substituted into inherited members (`VmBase<Customer>.Item` is a `Customer`).
* **`global using`** namespaces and aliases apply project-wide.
* **When**: only after the first XAML file opens in a project whose `ProjectModel.kind === 'wpf'` or `UseWPF=true`. Never at startup.
* **What**: owning project + `ProjectReferences` (setting) from `fileIndex.files()`; `bin/`/`obj/` skipped; files > 1 MB skipped; at most `xaml.project.maxIndexedFiles` (3 000) C# files; XAML first, then C#.
* **How**: async read → `parseCs` (tokens → declarations; bodies are skipped, only `DataContext = …` assignments in member bodies are kept) in slices of ≤ 8 ms with `requestIdleCallback` between slices; cancellable per job.
* **Incremental**: `setFile(path, text, stamp)` re-parses one file and re-merges only the type names it declared before/after; open Monaco models overlay disk (300 ms debounce); the workspace watcher feeds disk changes (200 ms debounce); every index change is coalesced into one diagnostics refresh (250 ms).
* **Memory**: identifiers are interned, no token arrays are kept, XAML texts stay (small), parsed XAML trees are dropped for closed files (`WpfProject.trim`), everything is released on workspace change.
* **Power Save**: no background indexing. The code-behind of the open XAML is read, plus the types the document references (prefixed elements, attached properties, `prefix:Type` in values, `x:Class`), found by file name (`Foo.cs`, `Foo.xaml`, `Foo.xaml.cs`, `Foo.*.cs`; `AssemblyInfo.cs` for custom xmlns URIs) with their base classes and property types — at most 32 files per request and 200 per project (`runtime/onDemand.ts`). A name is looked up once, so typing without new references reads nothing. A type declared in a differently named file is not found. Absence-based diagnostics stay off (`ready = false`).
* **Tolerance**: namespaces (block + file-scoped), usings (static/alias/global), attributes (incl. `[assembly: …]`), generics, nullable, tuples, indexers, expression-bodied members, operators, records with primary constructors, enums, delegates, nested types, partial merge, raw/verbatim/interpolated strings, `#` directives. Offsets are UTF-16 (Persian identifiers and ZWNJ round-trip).
* **Open types**: a type is *open* when a base class cannot be resolved in the index or the builtin table. Diagnostics never claim a member is missing on an open type; unresolved `I…` interfaces on classes are ignored (they cannot add bindable members).

## DataContext inference (`core/dataContext.ts`)
Walk from the element outwards; at each node, first match wins (nearest wins over stronger-but-farther):
1. runtime `DataContext` — `<X.DataContext><local:Vm/></X.DataContext>`, `DataContext="{StaticResource key}"` (resource element type), `DataContext="{Binding …}"` (source type); anything else ⇒ unknown;
2. `d:DataContext="{d:DesignInstance Type=local:Vm}"` / `{d:DesignInstance local:Vm}` / `{d:DesignInstance {x:Type …}}` (`d:DesignData` ⇒ unknown);
3. `DataTemplate`/`HierarchicalDataTemplate` `DataType` / `x:DataType` (`{x:Type …}` or plain);
4. inline `DataTemplate` without `DataType`: item type of the owner's `ItemsSource="{Binding …}"` (`ItemTemplate`, `CellTemplate`, `CellEditingTemplate`; `ContentTemplate` ⇒ type of `Content` binding);
5. `ControlTemplate`/`Style` ⇒ unknown (bindings resolve against the templated control);
6. after the root: code-behind of the `x:Class` partial — `DataContext = new Vm()`, `this.DataContext = …`, local `var vm = new Vm()`, constructor parameter / field / property, `…GetService<Vm>()` style generic calls.
Per binding the *source* can differ: `ElementName` (named element; the root with `x:Class` is the code-behind type), `RelativeSource` (`Self`, `AncestorType`), `Source={StaticResource …}`.
Paths: segments split on `.`; `[i]` ⇒ element type; `(Attached.Prop)` and `/` stop the analysis silently; catalog types (ElementName to a `Border`…) use catalog properties and are always open.

## Resource scope rules (`resources/resourceIndex.ts`)
`visibleAt(file, offset, mode)`: own `X.Resources` of the element and each ancestor (nearest first) → root → `Application.Resources` of `App.xaml`. Inside one dictionary own entries beat merged ones, later `MergedDictionaries` beat earlier ones. `Source` forms: `Themes/A.xaml` (relative to the containing file), `/Themes/A.xaml` (project root), `pack://application:,,,/Themes/A.xaml`, `pack://application:,,,/Assembly;component/Themes/A.xaml` (assembly = owning or referenced project; any other assembly ⇒ scope *incomplete*). Merge cycles are cut. `static` mode applies load order: entries of the live file that end after the usage are *forward references*. Implicit keys: `Style TargetType`, `DataTemplate DataType`, `x:Key="{x:Type T}"`. Fallback: dictionaries not merged into the scope are listed as “(project-wide)”, ranked last; an incomplete scope only produces hints.

## Diagnostics (codes)
`wpf.resourceNotFound` (warning for StaticResource), `wpf.resourceForward`, `wpf.bindingPath` (hint by default, only on fully resolved, closed chains), `wpf.elementName`, `wpf.converterType`, `wpf.handlerMissing` (quick fix creates it), `wpf.classNotFound`, `wpf.unknownLocalType`, `wpf.unknownNamespace`, `wpf.duplicateMerged` (info), `wpf.mergeCycle`. Built-in X1 “unknown element/property/attribute” hints are kept for a project type only when its whole base chain is resolved and the first scan finished; otherwise they are suppressed. Settings: `xaml.project.bindingDiagnostics`, `xaml.project.resourceDiagnostics`.

## Event handlers
Completion on an event attribute lists compatible methods of the `x:Class` partial (`(object, XArgs)`) and `<New> Name_Event` (name = `x:Name or Type` + `_` + event, made unique). Accepting runs `xaml.createHandler`: `planHandlerInsertion` re-parses the target file, finds the class body (block or file-scoped namespace), keeps EOL (CRLF/LF), indent unit (tabs/spaces) and blank-line rhythm, adds `using System.Windows[.Input|.Controls];` (sorted, `System` first) only when neither the file, global usings, implicit usings nor the namespace provide it, uses `async void` + `await Task.CompletedTask;` for `…Async` names, and goes through `applyWorkspaceEdit` (open model = one undo step, closed file = FS with encoding/BOM kept).

## Navigation / refactoring
F12 / hover / references / rename (F2, with preview dialog) for: types, `x:Class`, `x:Name` (+ `ElementName`, `x:Reference`, `TargetName`, `SourceName`, `Storyboard.TargetName`), `x:Key` (+ Static/DynamicResource, `BasedOn`), event handlers, binding path segments, `Source=` dictionaries, `DataType`/`TargetType`/`{x:Type}`/`d:DesignInstance`. Renames: x:Name (XAML refs + C# identifier hits in the code-behind), event handler (XAML + method declaration + identifier hits), x:Key (all XAML refs + C# string literals; only literals on `FindResource`/`Resources[…]` lines are pre-selected). The preview lists files and occurrences with checkboxes; applying is one WorkspaceEdit.

## Action ids / commands
`xaml.goToRelated` (Navigate menu + editor context menu), `xaml.goToCodeBehind`, `xaml.goToViewModel`, `xaml.goToResourceDictionary`, `xaml.rebuildProjectIndex`, Monaco command `xaml.createHandler`.

## Settings
`xaml.project.enabled`, `.maxIndexedFiles`, `.bindingDiagnostics`, `.resourceDiagnostics`, `.owningProjectOnly`, `.includeReferencedProjects` (Editor ▸ XAML ▸ Project intelligence). Status bar widget “WPF index: N types, M resources” (click ▸ Rebuild).
