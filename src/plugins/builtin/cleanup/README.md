# Code Cleanup

Run `dotnet format`, organise usings and format on save for C# code.

Cleanup for a file, folder, project or solution, with an optional step on save. Takes a Local History snapshot before bigger operations.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Cleanup Code… | `cleanup.show` | Ctrl+Alt+Shift+L |
| Run Default Cleanup Profile on File | `cleanup.silent` | — |

## Settings

Settings ▸ Editor ▸ Code Cleanup.

## Turning it off

Settings ▸ Plugins ▸ search "Code Cleanup" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Needs the .NET SDK for `dotnet format`.
