# Entity Framework Tools

Entity Framework Core migrations, DbContext and database commands in a tool window.

Wraps `dotnet ef` for adding / removing migrations, updating the database and generating scripts, with a tool window and Explorer entries for projects.

## Commands and shortcuts

Find them with **Search Everywhere ▸ Actions** (Ctrl+Shift+A). Shortcuts shown are the default Rider scheme and can be changed in Settings ▸ Keymap.

| Command | Action id | Default shortcut |
|---|---|---|
| Entity Framework | `ef.open` | Ctrl+Alt+Shift+E |
| Entity Framework: Add Migration… | `ef.addMigration` | — |
| Entity Framework: Remove Last Migration | `ef.removeMigration` | — |
| Entity Framework: Update Database… | `ef.updateDatabase` | — |
| Entity Framework: Generate SQL Script… | `ef.script` | — |
| Entity Framework: Drop Database… | `ef.dropDatabase` | — |
| Entity Framework: Scaffold DbContext from Database… | `ef.scaffold` | — |
| Entity Framework: Refresh Migrations | `ef.refresh` | — |
| Entity Framework: Install / Update dotnet-ef Tool | `ef.installTool` | — |
| Entity Framework: Run Parser Self-Checks | `ef.selfChecks` | — |

## Settings

Settings ▸ Tools ▸ Entity Framework.

## Turning it off

Settings ▸ Plugins ▸ search "Entity Framework Tools" and switch it off. Everything this plugin added (commands, menu entries, tool windows, status-bar widgets, settings pages, listeners) is removed immediately and comes back when you switch it on again. Your settings values and key bindings are kept.

## Known limits

Needs the `dotnet-ef` tool installed. The window is lazy and costs nothing until opened.
