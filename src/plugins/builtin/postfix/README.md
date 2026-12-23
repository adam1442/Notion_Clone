# Postfix Templates

C# postfix completion such as `expr.if`, `expr.foreach`, `expr.var`.

Adds a Monaco completion provider for postfix templates. Nothing is loaded until the first C# document is opened.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Postfix Templates: Run Self-Tests | `postfix.runSelfTests` | — |

## Settings

Settings ▸ Editor ▸ Postfix Templates.

## Turning it off

Settings ▸ Plugins ▸ search "Postfix Templates" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

C# only. Disabling removes the provider immediately.
