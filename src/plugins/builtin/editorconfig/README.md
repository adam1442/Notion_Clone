# EditorConfig Visual Editor

A form-based editor for `.editorconfig` files including naming rules.

Toggle between the raw text and a visual editor for `.editorconfig`; settings include opening files in the visual editor by default.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Toggle Visual / Raw .editorconfig Editor | `editorconfig.toggleVisual` | Ctrl+Alt+Shift+E |
| Open .editorconfig in Visual Editor | `editorconfig.openVisual` | — |
| Create .editorconfig for This Solution… | `editorconfig.createForSolution` | — |

## Settings

Settings ▸ Tools.

## Turning it off

Settings ▸ Plugins ▸ search "EditorConfig Visual Editor" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

The text editor always remains available.
