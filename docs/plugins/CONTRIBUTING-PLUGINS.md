# Contributing plugins and registry changes

* Plugin authors: [AUTHORING.md](AUTHORING.md) → [PUBLISHING.md](PUBLISHING.md).
* Changes to the platform: run `npm run verify` (tsc, case collisions, WPF suites, vitest), `npm run test:templates`, and — when you touch `src/plugins/api/types.ts` or `tools/kplugin/src` — `node scripts/build-sdk.mjs` / `node scripts/build-kplugin-cli.mjs` (CI fails on stale generated files).
* Registry PRs touch only `registry/plugins/<id>.json`; never edit `registry/index.json` by hand.
* Security issues in a published plugin: open an issue; maintainers can set `deprecated` and remove the entry (already-installed copies stay until the user uninstalls — there is no remote kill switch by design).
