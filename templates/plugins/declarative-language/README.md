# __NAME__

__DESCRIPTION__

Adds syntax highlighting, bracket rules and a snippet for `.__LANG__` files. No code runs (a *declarative* plugin).

## Develop

1. Settings ▸ Plugins ▸ Settings: turn on **Plugin developer mode**.
2. Run **Developer: Load Plugin from Folder…** and pick this folder — edits reload automatically.
3. `node tools/kplugin/kplugin.mjs validate .` and `… pack .` to build the `.kplugin`.
