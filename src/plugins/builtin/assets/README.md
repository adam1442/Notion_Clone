# WPF Asset Browser

Images, fonts and resources of a WPF project, with hover previews and drag-and-drop into XAML.

A tool window listing project assets with thumbnails and build actions, an image hover preview in XAML / C# strings, and *Insert Image Source*.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Show WPF Assets Window | `assets.show` | Ctrl+Alt+Shift+A |
| Insert Image Source from Project Assets… | `assets.insertImage` | — |

## Settings

Settings ▸ View ▸ Tool Windows.

## Turning it off

Settings ▸ Plugins ▸ search "WPF Asset Browser" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Thumbnails are decoded lazily and capped (see settings).
