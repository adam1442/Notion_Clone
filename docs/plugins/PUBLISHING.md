# Publishing a plugin to the registry

1. **Release.** Tag your repository `v1.2.3`. The scaffolded `.github/workflows/release.yml` validates, packs, uploads `<id>-<version>.kplugin` as a **GitHub release asset** and prints the registry entry. (Any HTTPS host works; GitHub releases are recommended — stable URLs, no auth.)
2. **Entry.** `node tools/kplugin.mjs registry-entry . --url <asset URL> > my.publisher.plugin.json` — contains id, publisher, categories, keywords, inline SVG icon (≤ 64 KiB), `latest`, and the version with **sha256 + size + permissions + engines**. Review it by hand.
3. **Pull request** to `adam1442/Kekenik-Code` adding **only** `registry/plugins/<id>.json` (new version of an existing plugin: add an object to `versions` and bump `latest`; never edit published versions — a changed hash is treated as tampering).
4. **CI (`registry` workflow)** runs: schema validation (the app's own parser), then downloads each asset, checks size + sha256, opens it with the hardened reader and requires **id, version, kind, permissions and engines to equal the entry**. Plugin code is never executed. After merge to `main` the index is regenerated (`registry/index.json`).
5. **Review checklist for maintainers**
   * Identity: `publisher.name` plausible; `verified` stays `false` unless maintainers have verified the author (ownership of the repository **and** a signed commit/issue from the publisher account).
   * Declarative: grammars/regexes sane (the host also guards against catastrophic regexes), no surprising `commands` aliases.
   * Code (Tier C): read `main.js` *in the released asset* (not just the repo); permissions minimal and justified; no obfuscation/minified blobs without sources; no network attempts (the sandbox has none); `process.spawn`/`workspace.write` need a written reason in the PR.
   * README accurate; license present; icon is the plugin's own.
   * Size ≤ 5 MiB; version is semver; `engines.kekenik` range honest.
6. **Updating** = a new PR with the new version. Users see it within 6 h (index cache) via *Check for Plugin Updates* or the daily automatic check. **Deprecating**: add `"deprecated": { "reason": "…", "replacedBy": "other.id" }`.

Local / company registries: any folder with an `index.json` (same schema; `url` of a version may be a path relative to the folder) — add it under *Additional plugin registries*.
