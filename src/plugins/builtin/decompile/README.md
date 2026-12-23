# Decompiler

Go to definition into referenced assemblies with ILSpy-style decompilation.

Opens decompiled C# for types from referenced DLLs in read-only editors with a banner, and adds Explorer / editor menu entries.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Decompile Type… | `decompile.type` | — |
| Decompile Assembly… | `decompile.assembly` | — |
| Go to Definition (Decompile with ILSpy) | `decompile.goToDefinition` | — |
| Install ILSpy Command-Line Tool | `decompile.install` | — |
| Update ILSpy Command-Line Tool | `decompile.update` | — |
| Cancel Running Decompilation | `decompile.cancel` | — |
| Clear Decompiled Source Cache | `decompile.clearCache` | — |
| Open in ILSpy | `decompile.openInIlspy` | — |

## Settings

Settings ▸ Tools ▸ Decompiler.

## Turning it off

Settings ▸ Plugins ▸ search "Decompiler" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Uses the external decompiler command line configured in settings; nothing is bundled.
