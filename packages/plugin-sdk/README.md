# @kekenik/plugin-sdk

TypeScript definitions (`index.d.ts`) and the `plugin.json` JSON Schema (`schema/plugin.schema.json`) for **Kekenik Code plugin API v1**.

* `index.d.ts` is **generated** from `src/plugins/api/types.ts` by `node scripts/build-sdk.mjs` (CI runs `--check`).
* `schema/plugin.schema.json` is hand-maintained; `src/plugins/__tests__/authoring.test.ts` proves that it agrees with the IDE's validator on a fixture corpus.
* The package is laid out for publishing but is **not published**. Use it by path:

```jsonc
// tsconfig.json of a code plugin
{ "compilerOptions": { "types": [], "paths": { "@kekenik/plugin-sdk": ["../Notion_Clone/packages/plugin-sdk/index.d.ts"] } } }
```

```js
// main.js  (JSDoc typing)
/** @param {import('@kekenik/plugin-sdk').PluginContext} ctx */
exports.activate = function (ctx) { /* … */ };
```

Editor support for `plugin.json`: add `"$schema": "./node_modules/@kekenik/plugin-sdk/schema/plugin.schema.json"` (or the relative path to this file) — unknown top-level fields such as `$schema` are ignored by the IDE.

See `docs/plugins/AUTHORING.md`.
