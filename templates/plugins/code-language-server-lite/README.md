# __NAME__

__DESCRIPTION__

A "language server lite": completion and hover providers for `.__LANG__` files, computed in a sandboxed worker (no real language server process).

## Develop and package

Load this folder with **Developer: Load Plugin from Folder…** (code plugins must be allowed in Settings ▸ Plugins), edit, and watch it reload.
`node tools/kplugin.mjs validate .` checks the manifest; `node tools/kplugin.mjs pack .` builds the `.kplugin` file.
