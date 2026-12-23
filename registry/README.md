# Kekenik Code plugin registry

A static, server-less registry: JSON files in this folder, served through `raw.githubusercontent.com`.

| Path | What |
|---|---|
| `plugins/<id>.json` | **One file per plugin — the only thing authors submit (pull request).** |
| `index.json` | Generated (`npm run registry:build`); the app downloads this file. It is also bundled into the app as the offline snapshot. |
| `schema/*.json` | JSON Schemas for editors (`registry-plugin`, `registry-index`). The app's parser (`src/plugins/catalog/registry.ts`) is the authority. |
| `samples/hello/` | Source of the sample plugin released as `plugin-sample-v1`. |
| `samples/update-registry/index.json` | A *second* registry that offers sample v1.0.1 — for testing updates (see docs/plugins/HANDOFF.md, Windows script). |

Publishing: see [docs/plugins/PUBLISHING.md](../docs/plugins/PUBLISHING.md). Format: [docs/plugins/REGISTRY.md](../docs/plugins/REGISTRY.md).

```bash
npm run registry:build            # validate + regenerate index.json
npm run registry:verify           # download every release asset, check size/sha256, open it with the hardened reader
node scripts/verify-registry.mjs --offline registry/plugins/my.plugin.json   # schema only
```

Until this branch is merged, the default URL (`…/main/registry/index.json`) does not exist and the app shows its bundled snapshot.
To test a branch, add `https://raw.githubusercontent.com/adam1442/Notion_Clone/feature/plugin-platform/registry/index.json` under
Settings ▸ Tools ▸ Plugins ▸ *Additional plugin registries*, or a local folder containing `index.json`.
