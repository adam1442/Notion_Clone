# XAML catalog (agent X1)

The XAML language service has no .NET reflection (a browser cannot load assemblies). Everything it knows about types is **data**:
the built-in WPF catalog (`src/features/xaml/catalog/data/*.ts`, ≈ 270 types, authored in a compact DSL — see `catalog/dsl.ts`) plus any
number of **extra catalogs** you drop into the workspace. The schema is `src/features/xaml/catalog/schema.ts`.

## Where extra catalogs are read from
1. `<workspace>/.kekenik/xaml-catalog/*.json` (always)
2. every file/folder listed in the setting `xaml.catalog.extraPaths` (relative paths are resolved against the workspace root)

Files are loaded when the first XAML file opens, when the workspace changes and on the action **XAML: Reload Extra Catalogs**.
At most 50 files, 2 MB each. Invalid files are reported in one warning toast and skipped; nothing else is affected.
Do not bundle third-party catalogs with the IDE — they live in the user's workspace.

## File format
```jsonc
{
  "name": "MaterialDesignThemes (excerpt)",
  // prefix → URI pairs offered by xmlns completion
  "xmlns": { "md": "http://materialdesigninxaml.net/winfx/xaml/themes" },
  "types": [
    {
      "name": "Card",
      "ns": "http://materialdesigninxaml.net/winfx/xaml/themes",   // the xmlns URI (or "clr-namespace:Foo.Bar", optionally ";assembly=Name")
      "base": "ContentControl",          // a built-in type or another type of this file; omit for none
      "kind": "control",                 // element|panel|control|shape|brush|transform|animation|template|resource|ext|enum|other
      "contentProperty": "Content", "contentKind": "single",   // single | multiple | text
      "doc": "A card surface with elevation.",
      "props": {
        "UniformCornerRadius": { "type": "double", "kind": "double", "doc": "Corner radius." },
        "Elevation": { "type": "string", "values": ["Dp0", "Dp1", "Dp2"] },
        "Hint": { "type": "string", "attached": true }          // attached property owned by this type
      },
      "events": { "Opened": { "args": "RoutedEventArgs" } }
    },
    {
      "name": "ColorZoneExtension", "ns": "http://materialdesigninxaml.net/winfx/xaml/themes",
      "kind": "ext", "isMarkupExtension": true, "positional": ["Mode"],
      "props": { "Mode": { "type": "string", "values": ["Light", "Dark"] } }
    }
  ],
  "enums": { "PackIconKind": ["Home", "Account"] },               // use as "enum": "PackIconKind" in a PropDef
  "statics": { "Colors": ["Red"] },                               // members offered after {x:Static Colors.
  "directives": { "http://example.com/ns": { "Flag": { "type": "bool", "kind": "bool" } } }
}
```
`PropDef`: `type` (simple name; `T[]` = collection of `T`), `attached`, `enum`, `values`, `kind` (`brush|thickness|gridlength|double|bool|color|font|uri|string|int` — enables value validation/hints), `doc`.
`CatalogType.strict` makes unknown members of that type a *warning* instead of a hint.

## What it unlocks
element and attribute completion (including `md:` prefixed names and attached properties `md:HintAssist.Hint`), value completion from `values`/`enum`,
hover documentation, markup-extension parameters, and diagnostics: unknown members are never errors; invalid values are only reported for props with a `kind` or `enum`.
A type whose `base` is not in any catalog disables schema warnings for that element (we cannot know its members).

## Authoring tips
* Accuracy beats volume: leave a property out rather than guess; unknown attributes only produce a *hint*.
* Put `ns` exactly as written in `xmlns:`. For `clr-namespace:` URIs, two assemblies may share a CLR namespace: an `xmlns` without `;assembly=` sees the types of all of them, one with `;assembly=A` sees A's (and entries that name no assembly).
* Reload with the action after editing; open XAML files are re-validated automatically.

## W2 additions (all optional fields — older catalogs keep working)
`PropDef`: `since` / `shorthandSince` (`net9.0`…), `attachedFor` (`children[]`, `descendants`, `types[]`, `whenAttribute`, `relevant[]`), `target` (type of the getter's first parameter), `isDP`, `readOnlyDP` (offered in `Trigger/Condition Property`, never as an attribute), `obsolete` (strike-through), `hidden` (excluded), `kind` ∈ `gridLengthList | cornerRadius | point | size | rect | duration | geometry` besides the old ones. `CatalogType`: `since`, `common[]` (attribute names offered first), `obsolete`, `hidden`.

Attached-property rules (`service/attached.ts`): `target` must be a base of the element (DependencyObject/IInputElement never filter); `attachedFor.types` (ForType); `attachedFor.children` = direct children of the listed owner types (`descendants` = any depth, e.g. `ToolBar.OverflowMode`); parents that cannot be judged (unknown/third-party types, templates, resources, a property element that is not a UIElement collection, a UserControl/Page root) never filter and never produce diagnostics. `relevant[]` is a completion-only heuristic (ScrollViewer.* on items controls, …).

Reflection dump (`--dump-catalog`): passed DLLs and their dependencies (searched only in the folders of the passed DLLs) are read into memory, so build output is not locked; every skipped assembly or type is logged to stderr. `attachedFor`/`target` come from the Get method's `AttachedPropertyBrowsableForChildren|ForType|WhenAttributePresent` attributes (read as `CustomAttributeData`), `readOnlyDP` from a public `XProperty` field whose `DependencyProperty.ReadOnly` is true.

Source of the hand-written rules: getter signatures in dotnet/wpf (Grid/DockPanel/Canvas/InkCanvas → `UIElement` + ForChildren; Panel.ZIndex, Grid.IsSharedSizeScope → `UIElement`; ToolBar.OverflowMode → ForChildren(IncludeDescendants); Selector.IsSelected → ForChildren; SpellCheck.* → `TextBoxBase`; JumpList.JumpList → `Application`; ToolTipService/ContextMenuService/Validation/KeyboardNavigation/RenderOptions/InputMethod/TextSearch → ForType(DependencyObject)).

## Reflected data: layers

Reflection output is not merged into the catalog permanently. It is held in two named layers over the built-in and user data (`Catalog.setLayer`): `reflect:wpf` (the installed runtime) and `reflect:project` (the current workspace's build output, trusted workspaces only). A layer is replaced as a whole (new build), removed (workspace switch, untrusted workspace, no output DLLs) and left alone when its key (host, runtime, DLL paths/times/sizes) is unchanged. A dump that finishes after the workspace changed is discarded.
