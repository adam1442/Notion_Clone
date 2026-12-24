# Kekenik Code plugin registry

A static, server-less registry: JSON files in this folder, served through `raw.githubusercontent.com`.

| Path | What |
|---|---|
| `plugins/<id>.json` | **One file per plugin — the only thing authors submit (pull request).** |
| `index.json` | Generated (`npm run registry:build`); the app downloads this file. It is also bundled into the app as the offline snapshot. |
| `schema/*.json` | JSON Schemas for editors (`registry-plugin`, `registry-index`). The app's parser (`src/plugins/catalog/registry.ts`) is the authority. |

Publishing: see [docs/plugins/PUBLISHING.md](../docs/plugins/PUBLISHING.md). Format: [docs/plugins/REGISTRY.md](../docs/plugins/REGISTRY.md).

```bash
npm run registry:build            # validate + regenerate index.json
npm run registry:verify           # download every release asset, check size/sha256, open it with the hardened reader
node scripts/verify-registry.mjs --offline registry/plugins/my.plugin.json   # schema only
```

The registry has no published plugins yet, so the Marketplace is empty until the first submission is merged.
To test a registry before it is merged, add its `index.json` URL, or a local folder containing `index.json`, under
Settings ▸ Tools ▸ Plugins ▸ *Additional plugin registries*.
