# Performance Monitor

Live CPU and memory of the running app and `dotnet-counters` based GC metrics.

A tool window with live charts. The sampler exists only while the window is mounted.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Performance Monitor | `performance.open` | Ctrl+Alt+Shift+M |
| Performance Monitor: Copy History as CSV | `performance.copyCsv` | — |
| Performance Monitor: Pause / Resume Sampling | `performance.togglePause` | — |
| Performance Monitor: Run Counter Parser Self-Checks | `performance.selfChecks` | — |

## Settings

Settings ▸ Tools ▸ Performance Monitor.

## Turning it off

Settings ▸ Plugins ▸ search "Performance Monitor" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

`dotnet-counters` is optional and detected at runtime.
