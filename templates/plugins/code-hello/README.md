# __NAME__

__DESCRIPTION__

A **code** plugin (Tier C): runs in a sandboxed worker, needs *Allow code plugins* and consent to `editor.commands`.

Run **Say Hello** from Find Action.

## Develop and package

Load this folder with **Developer: Load Plugin from Folder…** (code plugins must be allowed in Settings ▸ Plugins), edit, and watch it reload.
`node tools/kplugin.mjs validate .` checks the manifest; `node tools/kplugin.mjs pack .` builds the `.kplugin` file.
