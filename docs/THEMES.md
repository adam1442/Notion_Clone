# Themes

Everything about the look of Kekenik Code comes from JSON files. Themes live next to the program, one folder per theme
(the same idea as VS Code extensions):

```
KekenikCode.exe
data/
  themes/
    islands-dark/theme.json      <- written on the first start
    islands-light/theme.json     <- written on the first start
    my-theme/theme.json          <- yours
```

* On the first start, when `data/themes` does not exist (or contains no theme folder), it is created and the two default
  themes are written into it. Existing themes are never overwritten automatically
  (**Settings ▸ Appearance & Behavior ▸ Themes ▸ Restore default themes** writes them again on request).
* The folder name is the theme id. Pick the theme in **Settings ▸ Appearance & Behavior ▸ Themes** (setting `appearance.theme`;
  `system` follows the OS and uses `appearance.systemDarkTheme` / `appearance.systemLightTheme`).
* The folder is watched: save `theme.json` and the running IDE repaints (chrome, icons, editor, syntax colors).
  Invalid files are listed under *Problems* on the Themes page; the previous look stays.
* Files may contain `//` and `/* */` comments and trailing commas.

Built-in themes: `islands-dark`, `islands-light`, `firouzeh-night`, `ember-forge`. A built-in that has no folder in `data/themes`
(for example after an update) is still listed; **Restore default themes** writes all of them.

## File format

```jsonc
{
  "name": "My Theme",
  "type": "dark",                 // "dark" | "light"  - required. Selects the icon variant, Monaco base theme and color-scheme
  "extends": "islands-dark",      // optional. Only list what differs. Default: the built-in theme of the same type
  "author": "me", "description": "...", "version": 1,

  "icons": {
    "variant": "auto",            // auto (= type) | dark | light
    "colorMap": { "#6C707E": "#8A93A6" }   // recolor the icon set: any #RRGGBB used by the SVGs -> new color
  },

  "ui": { "accent": "#3370e6", "bg-editor": "#1e1f22" },   // every CSS custom property of the app, without "--"

  "editor": {
    "colors": { "editor.background": "#1E1F22" },          // Monaco workbench colors
    "palette": { "keyword": "#CF8E6D" },                   // base syntax roles shared by all languages
    "scheme":  { "class": "C191FF", "interface": "DBB93D/i" },   // Rider-style semantic roles (RRGGBB, /i italic, /b bold)
    "tokenColors": [                                         // raw lexical (Monarch) rules, like VS Code
      { "scope": ["comment", "comment.doc"], "settings": { "foreground": "#606060", "fontStyle": "italic" } }
    ],
    "semanticTokenColors": {                                  // Roslyn / XAML semantic tokens
      "class": "#C191FF",
      "method.static": { "fontStyle": "italic" },
      "*.deprecated": { "strikethrough": true }
    },
    "languages": {                                            // the same two blocks, only for one file type
      "xaml":   { "semanticTokenColors": { "class": "#E8BF6A" }, "tokenColors": [{ "scope": "tag", "settings": { "foreground": "#E8BF6A" } }] },
      "csharp": { "semanticTokenColors": { "method": { "foreground": "#39CC8F", "bold": true } } },
      "json":   { "tokenColors": [{ "scope": "string.key", "settings": { "foreground": "#9876AA" } }] }
    }
  }
}
```

### `ui`
Any CSS custom property can be set (also your own). The ones the IDE uses: `accent`, `accent-fg`, `accent-hover`, `accent-pressed`, `accent-subtle`, `accent-soft`, `accent-text`, `bg-canvas`, `bg-editor`, `bg-tool`, `bg-toolbar`, `bg-popup`, `bg-raised`, `bg-menu`, `bg-input`, `text`, `text-2`, `text-disabled`, `text-inverse`, `border`, `border-subtle`, `border-strong`, `hover`, `pressed`, `selection`, `selection-inactive`, `focus-ring`, `stripe-active`, `tab-active`, `error`, `warn`, `ok`, `info`, `tooltip-bg`, `scrollbar`, `scrollbar-hover`, `scrim`, `elev`, `menu-shadow`, `git-add`, `git-del`, `git-mod`, `link`, `git-add`, `git-del`, `git-mod`, `link`.
Values may use `var(--other)` and `color-mix()`. Non-color tokens (`r-control`, `font-ui`, `row-h` …, see `src/styles/tokens.css`)
can be overridden the same way. `appearance.accent` (Settings) still overrides `accent` at runtime.

### `editor.colors`
Monaco color ids (63 are set by the default themes). See the VS Code "Theme Color" reference for all ids.

### `editor.palette`
Base syntax colors, used by every language: `plain`, `keyword`, `string`, `number`, `comment`, `docTag`, `preproc`, `type`, `iface`, `enumT`, `method`, `prop`, `escape`, `tag`, `attrName`, `attrValue`, `excluded`, `error`.

### `editor.scheme`
Rider-style roles, each applying to the semantic token **and** the lexical fallback that is shown before the language server answers: `namespace`, `class`, `struct`, `interface`, `enum`, `delegate`, `typeParameter`, `method`, `extensionMethod`, `property`, `field`, `enumMember`, `constant`, `event`, `label`, `parameter`, `local`, `keyword`, `operator`, `punctuation`, `string`, `escape`, `regex`, `number`, `attribute`, `preprocessor`, `excluded`, `comment`, `docComment`, `docTag`, `xamlTag`, `xamlPrefix`, `xamlAttr`, `xamlAttached`, `xamlDirective`, `xamlValue`, `xamlMarkupExt`.
These are the entries edited in *Settings ▸ Editor ▸ Color Scheme* (those edits are stored per theme and layered on top of the file).

### `tokenColors`
`scope` is a Monaco token name or prefix (`keyword`, `keyword.control`, `string.escape`, `comment.doc.tag`, `attribute.name`…); several scopes can share a rule.
`settings`: `foreground`, `fontStyle` (`bold italic underline strikethrough`) or the booleans `bold` / `italic` / `underline` / `strikethrough`.
`languages: ["csharp"]` on a rule (or the rule being inside `editor.languages.<id>`) restricts it to those file types.
Rules are applied in order; later rules win.

### `semanticTokenColors`
Keys are `type` or `type.modifier[.modifier]`; `*` matches every type. A value is a color string or `{ foreground, fontStyle, bold, italic, underline, strikethrough }`.

* types: `namespace class struct enum interface typeParameter delegate record method extensionMethod function property field event enumMember constant parameter variable local label keyword controlKeyword operator overloadedOperator string stringEscape number comment xmlDocComment xmlDocTag xmlDocAttribute xmlDocString regexComment regexCharacterClass regexAnchor regexQuantifier regexGrouping regexAlternation regexText regexEscape preprocessor excludedCode xamlPrefix xamlMarkupExtension xamlAttachedProperty`
* modifiers: `deprecated static abstract async readonly`
* language ids with semantic highlighting: `csharp`, `razor`, `xaml` (every semantic token carries a `lang-<id>` modifier, so a `languages.xaml.semanticTokenColors` entry only touches XAML files).

### Languages
`languages` accepts every language id of the editor (`csharp razor xaml json xml msbuild markdown yaml ini html css javascript typescript sql powershell bat shell dockerfile sln editorconfig gitignore`).
For `tokenColors` the id is translated to the token postfix Monarch appends to the language's tokens (`.cs`, `.xaml`, `.json` …).

## Icons

The file / project / code-symbol / toolbar icons are the JetBrains Rider set (`src/assets/icons/rider`, light and dark variants) plus a few
generated ones (`src/assets/icons/custom`: debugger buttons, Markdown / YAML / solution icons …). The theme's `type` (or `icons.variant`) chooses the variant;
`icons.colorMap` recolors it. `scripts/import-rider-icons.mjs` re-imports the curated subset from the original pack and `scripts/gen-custom-icons.mjs` regenerates the custom ones.

## Example

`docs/theme-examples/darcula/theme.json` is a complete theme that `extends` Islands Dark and only lists its differences. Copy the folder into `data/themes`.
