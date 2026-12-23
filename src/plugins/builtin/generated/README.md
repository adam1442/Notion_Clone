# Generated Sources

Browse source-generator output and show the generated half of a partial class.

Adds *Show Generated Code for This Class*, a "Generated" group in the Explorer and the toggle for `EmitCompilerGeneratedFiles`.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Show Generated Code for This Class | `generated.showForClass` | Ctrl+Alt+Shift+G |
| Emit Generated Files (toggle in project)… | `generated.toggleEmit` | — |
| Refresh Generated Files | `generated.refresh` | — |
| Generated Sources: Run Self-Checks | `generated.selfChecks` | — |

## Settings

Settings ▸ Tools ▸ Generated Sources.

## Turning it off

Settings ▸ Plugins ▸ search "Generated Sources" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Needs a successful build with generators that emit files.
