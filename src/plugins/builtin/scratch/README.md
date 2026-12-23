# Scratch Files

Scratch files and runnable C# scratch programs, with a console window and Search Everywhere integration.

Create throw-away files of any kind, run C# scratch programs (generated project or `dotnet run file.cs`), promote a scratch to a real project file, and find scratches in Search Everywhere.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| New Scratch File… | `scratch.new` | — |
| New Runnable C# Scratch | `scratch.newProgram` | — |
| Run Scratch | `scratch.run` | — |
| Stop Scratch | `scratch.stop` | — |
| Scratch: Insert Header (#:package / #:property) | `scratch.insertHeader` | — |
| Promote Scratch to Project File… | `scratch.promote` | — |
| Show Scratch Console | `scratch.showConsole` | — |
| Reveal Scratches Folder | `scratch.reveal` | — |
| Clean Up Scratch Build Cache | `scratch.clearCache` | — |
| Check “dotnet run file.cs” Support | `scratch.checkFileBased` | — |

## Settings

Settings ▸ Tools ▸ Scratch Files.

## Turning it off

Settings ▸ Plugins ▸ search "Scratch Files" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Running C# scratches needs a .NET SDK. Strategy B (`dotnet run file.cs`) needs SDK 10 or newer and is verified at runtime.
