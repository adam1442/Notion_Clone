# Local History

Automatic snapshots of saved and changed files with a history viewer, labels and restore.

Listens to saves, first edits and external changes, stores snapshots on disk and lets you compare and restore them.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Show Local History | `history.show` | Alt+Shift+H |
| Show Local History for Selection | `history.showSelection` | — |
| Recent Changes (Local History) | `history.recent` | Alt+Shift+C |
| Recover Deleted Files… | `history.recoverDeleted` | — |
| Put Local History Label… | `history.putLabel` | — |

## Settings

Settings ▸ Editor ▸ Local History.

## Turning it off

Settings ▸ Plugins ▸ search "Local History" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Disabling stops new snapshots, including the automatic ones before Explorer deletes, Git operations and workspace edits; existing snapshots stay on disk and reappear when the plugin is enabled again.
