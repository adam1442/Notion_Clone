# Hello Language (sample)

Sample plugin for the Kekenik Code marketplace: syntax highlighting, brackets and a snippet for .hello files.

Adds syntax highlighting, bracket rules and a snippet for `.hello` files. No code runs (a *declarative* plugin).

## Develop

1. Settings ▸ Plugins ▸ Settings: turn on **Plugin developer mode**.
2. Run **Developer: Load Plugin from Folder…** and pick this folder — edits reload automatically.
3. `node tools/kplugin/kplugin.mjs validate .` and `… pack .` to build the `.kplugin`.
