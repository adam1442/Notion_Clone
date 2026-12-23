# Hot Reload

Run with `dotnet watch` and apply C# / XAML edits to the running app.

Adds *Run with Hot Reload*, *Apply Changes* and a status-bar widget showing the state of the watch session.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Hot Reload | `hotReload` | — |
| Run with Hot Reload (dotnet watch) | `run.hotReload` | Ctrl+Alt+Shift+F10 |
| Apply Hot Reload Changes | `hotReload.apply` | Ctrl+Alt+Shift+F9 |
| Hot Reload: Restart (Rebuild) | `hotReload.restart` | — |
| Hot Reload: Run Pattern Self-Checks | `hotReload.runSelfChecks` | — |

## Settings

Settings ▸ Build, Execution, Deployment ▸ Hot Reload.

## Turning it off

Settings ▸ Plugins ▸ search "Hot Reload" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Needs the .NET SDK on PATH. Active sessions are not interrupted by disabling the plugin; the actions simply disappear.
