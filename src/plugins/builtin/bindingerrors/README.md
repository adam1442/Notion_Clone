# WPF Binding Errors

Collects WPF data-binding errors from the debug output and shows them in a tool window with a status-bar badge.

Parses `System.Windows.Data Error:` lines produced by the running app, groups them and links them to the XAML. Adds a helper code action for App.xaml.cs.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| WPF Binding Errors | `bindingErrors` | — |
| Enable WPF Binding Error Output | `wpf.enableBindingErrorOutput` | — |
| Binding Errors | `bindingErrors.open` | — |
| Binding Errors: Clear | `bindingErrors.clear` | — |
| Binding Errors: Run Parser Self-Checks | `bindingErrors.runSelfChecks` | — |

## Settings

Settings ▸ Tools ▸ Binding Errors.

## Turning it off

Settings ▸ Plugins ▸ search "WPF Binding Errors" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Only useful for WPF projects started from the IDE.
