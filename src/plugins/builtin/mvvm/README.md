# MVVM Refactorings

INotifyPropertyChanged, CommunityToolkit.Mvvm and command refactorings for C# view models.

Code actions and commands that implement INotifyPropertyChanged, convert properties to `[ObservableProperty]`, create `[RelayCommand]` members and ObservableCollection properties.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| MVVM Refactorings: Run Self-Checks | `refactor.mvvm.runSelfChecks` | — |

## Settings

Settings ▸ Refactor ▸ MVVM.

## Turning it off

Settings ▸ Plugins ▸ search "MVVM Refactorings" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Works on C# source text; needs no language server. Disabling removes the code-action provider and the commands.
