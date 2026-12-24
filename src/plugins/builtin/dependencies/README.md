# Dependencies

NuGet dependency graph, vulnerable / outdated / deprecated package checks.

A tool window with the project and package dependency graph and checks backed by `dotnet list package`.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Show Dependencies (Project Graph & Package Health) | `dependencies.show` | Ctrl+Alt+Shift+D |
| Cancel Package Check | `dependencies.cancelCheck` | — |

## Settings

Settings ▸ View ▸ Tool Windows.

## Turning it off

Settings ▸ Plugins ▸ search "Dependencies" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Needs the .NET SDK and network access for vulnerability data.
