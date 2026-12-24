# Resource Files (.resx)

Resx editor integration: designer generation, extract-to-resource and string lookups.

Generates strongly-typed `.Designer.cs`, extracts string literals to resources and offers `x:Static` completion in XAML.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Generate Resource Designer (.Designer.cs) | `resx.generateDesigner` | — |
| Resources: Toggle Grid / XML View | `resx.toggleView` | Ctrl+Alt+Shift+G |
| Find Missing Translations… | `resx.findMissing` | — |
| Find Unused Resources (best-effort)… | `resx.findUnused` | — |
| Extract String to Resource… | `resx.extractToResource` | — |

## Settings

Settings ▸ Tools.

## Turning it off

Settings ▸ Plugins ▸ search "Resource Files (.resx)" and switch it off. The commands, menus, windows and settings are removed immediately; editor hooks that cannot be unloaded live need a window reload, and the Plugin Manager shows "Restart required". Your settings values and key bindings are kept.

## Known limits

Language hooks installed into the editor stay active until the window is reloaded, so toggling this plugin asks for a restart.
