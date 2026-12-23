# External Tools

Configure external programs, run them with macros and put them in menus.

Each configured tool becomes an action (`externalTool.<id>`), optionally in Tools ▸ External Tools, the Explorer and editor context menus. Includes *Compare with External Diff Tool*.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Configure External Tools… | `externalTools.manage` | — |
| Run Last External Tool | `externalTools.rerun` | — |
| Compare Current File with External Tool… | `externalTools.compare` | — |

## Settings

Settings ▸ Tools ▸ External Tools.

## Turning it off

Settings ▸ Plugins ▸ search "External Tools" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Workspace-defined tools ask for trust before they run.
