# Writing a plugin — 15-minute tutorial

You need Node 20 and a checkout of this repository (the CLI lives in `tools/kplugin/`). Nothing is installed globally.

```bash
node tools/kplugin/kplugin.mjs init ../hello --template declarative-language --publisher "Me" --name "Hello"
cd ../hello
node tools/kplugin.mjs validate .        # exactly the rules the IDE applies
node --test test/                        # the scaffolded test runs validate
```

Templates (`templates/plugins/*`): `declarative-language`, `snippets`, `code-hello`, `code-language-server-lite`.

## Part 1 — a declarative language plugin (5 min, no code)
1. Open `plugin.json`. `kind: "declarative"` plugins contain **no JavaScript**; they contribute data: `languages`, `grammars` (Monarch JSON), `languageConfigurations`, `snippets`, `commands` (aliases of existing actions), `configuration`, `statusBarItems`, … (full list: [MANIFEST.md](MANIFEST.md)).
2. Edit `syntaxes/<lang>.monarch.json` (keywords, strings, comments) and `snippets/<lang>.json`.
3. Settings ▸ Tools ▸ Plugins ▸ **Plugin developer mode** → on. Run **Developer: Load Plugin from Folder…** (Find Action) and pick the folder. Open a `.<lang>` file: the status bar shows your language. Edit the grammar → it reloads by itself; manifest/grammar errors appear live in Settings ▸ Plugins ▸ *your plugin* ▸ **Runtime**. **Developer: Reload Plugin** and **Developer: Open Plugin Log** are in Find Action too.
4. `recommendations.fileExtensions` makes the IDE suggest your plugin to users who open such files without a handler.

## Part 2 — a code plugin (10 min)
`kplugin init ../hello-code --template code-hello`. `kind: "code"` plugins run in a **sandboxed worker** (no DOM, network, file system, `eval`):
```js
exports.activate = function (ctx) {                      // ctx: see packages/plugin-sdk/index.d.ts (PluginContext)
  ctx.subscriptions.push(ctx.commands.register('me.hello.hello', () => ctx.window.showInformation('Hello!')));
};
```
* Declare **every** permission you use (`editor.commands`, `editor.language`, `ui.statusBar`, `workspace.read`, …). Users see them in the install dialog; the host enforces them.
* Activation is lazy: `activationEvents: ["onCommand:…" | "onLanguage:…" | "onFileExtension:.x" | "onStartup" …]`.
* Users must enable **Allow code plugins** (Settings ▸ Plugins ▸ Settings) and confirm the permissions. Developers loading a folder only need the global switch.
* `code-language-server-lite` shows completion + hover providers (positions are 1-based).
* Typing in your editor: point a `tsconfig`/JSDoc at `packages/plugin-sdk/index.d.ts` (see its README). `plugin.json` has a JSON Schema: `packages/plugin-sdk/schema/plugin.schema.json`.

## Package and ship
```bash
node tools/kplugin.mjs pack . --out dist     # → dist/<id>-<version>.kplugin  (+ size, sha256)
```
Install it from **Settings ▸ Plugins ▸ Install from file…** to test the real package. Then publish: [PUBLISHING.md](PUBLISHING.md). Limits: package ≤ 5 MiB, icon SVG/PNG, README required, paths relative and case-insensitively unique (Windows).
