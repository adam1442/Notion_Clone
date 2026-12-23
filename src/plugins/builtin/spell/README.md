# Spell Checker

Spelling check for comments, strings, identifiers, XAML text and Markdown (Hunspell dictionaries, Persian supported).

Reports misspellings as normal diagnostics from the source "Spelling". The dictionary worker is only loaded after you switch the checker on and is released again when you switch it off or disable this plugin.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Toggle Spell Checker | `spell.toggle` | Ctrl+Alt+Shift+J |
| Check Spelling Now | `spell.checkNow` | — |

## Settings

Settings ▸ Editor ▸ Spelling.

## Turning it off

Settings ▸ Plugins ▸ search "Spell Checker" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Off by default. English is bundled; other languages need Hunspell files under `data\dictionaries\<lang>`. Not active in Power Save Mode or in large files.
