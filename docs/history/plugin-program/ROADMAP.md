# Plugin platform program — roadmap

Eleven agents work **sequentially** on branch `feature/plugin-platform` (never `main`). Each agent reads `HANDOFF.md`, does its part, pushes, appends its section to
`HANDOFF.md`, and updates the table below. The old prototype branch `feature/plugin-system-opengl-shaders` is a read-only reference
(`git show origin/feature/plugin-system-opengl-shaders:<path>`); it is **not** built upon.

| # | Title | Status | Last commit | CI (`ci-check`) / portable build |
|---|---|---|---|---|
| 01 | Baseline / CI repair / test & verify tooling | ✅ done | `272322b` (+ docs) | ci-check [51427710232](https://github.com/adam1442/Notion_Clone/actions/runs/51427710232) ✔ · portable [51427808128](https://github.com/adam1442/Notion_Clone/actions/runs/51427808128) ✔ |
| 02 | Plugin host core | ✅ done | `8c56503` (+ docs) | ci-check [51435196541](https://github.com/adam1442/Notion_Clone/actions/runs/51435196541) ✔ · portable [51435288496](https://github.com/adam1442/Notion_Clone/actions/runs/51435288496) ✔ |
| 03 | Plugin Manager UI | ✅ done | `44cd732` (+ docs) | ci-check [51442308665](https://github.com/adam1442/Notion_Clone/actions/runs/51442308665) ✔ · portable [51443099808](https://github.com/adam1442/Notion_Clone/actions/runs/51443099808) ✔ |
| 04 | Built-in feature migration | ✅ done (18 plugins; high-risk group deferred, see MIGRATION.md) | `8857dd1` (+ docs) | ci-check [51447866989](https://github.com/adam1442/Notion_Clone/actions/runs/51447866989) ✔ · portable [51447856941](https://github.com/adam1442/Notion_Clone/actions/runs/51447856941) ✔ |
| 05 | Marketplace, install pipeline & SDK | ✅ done (see HANDOFF for CI evidence and gaps) | `599b5da` (+ docs) | ci-check [51453063919](https://github.com/adam1442/Notion_Clone/actions/runs/51453063919) ✔ · registry [51453063761](https://github.com/adam1442/Notion_Clone/actions/runs/51453063761) ✔ · portable [51453131818](https://github.com/adam1442/Notion_Clone/actions/runs/51453131818) ✔ |
| 06 | GLSL front-end (lexer / preprocessor / parser / binder) | ✅ done (see HANDOFF for CI evidence and gaps) | `a4fe123` (+ docs) | ci-check [51460654881](https://github.com/adam1442/Notion_Clone/actions/runs/51460654881) ✔ · portable [51460874809](https://github.com/adam1442/Notion_Clone/actions/runs/51460874809) ✔ |
| 07 | GLSL semantics (catalog, type checker, diagnostics, language-service logic) | ✅ done (see HANDOFF for gaps and perf misses) | `308c512` (+ docs) | ci-check [51471019202](https://github.com/adam1442/Notion_Clone/actions/runs/51471019202) ✔ · portable [51471028206](https://github.com/adam1442/Notion_Clone/actions/runs/51471028206) ✔ |
| 08 | GLSL editor integration (Monaco, worker, highlighting, UX) | ✅ done (not run on Windows; see HANDOFF) | `606fd34` (+ docs) | ci-check [51477300675](https://github.com/adam1442/Notion_Clone/actions/runs/51477300675) ✔ · portable [51477297450](https://github.com/adam1442/Notion_Clone/actions/runs/51477297450) ✔ |
| 09 | Shader toolchain & live preview | ✅ done (not run on Windows / GPU; see HANDOFF) | `7479734` (+ docs) | see HANDOFF |
| 10 | Final QA / hardening / portable build | 🟡 commits only, no handoff section | `04e4656`…`12a6919` | see `WINDOWS_TEST_SCRIPT.md` |
| 11 | Cleanup & merge (only after the human approves the portable build) | ✅ | e24bb6d | PR #3 merged; main CI and portable build green |

Legend: ⬜ not started · ⏳ in progress · ✅ done and pushed with green CI.

## Ground rules every agent inherits

* Verification ladder: `npm run verify` (≈40 s) before each push; `npm run verify:ci` (adds the build — needs ≥ 4 GB, so in the 2 GB sandbox let the `linux` CI job do it).
* CI: `node scripts/gh-ci.mjs …` — see `CI_TOOLS.md`. After editing a workflow run `npm run lint:workflows`.
* Baseline numbers to compare against: `BASELINE.md` (bundle 9,424.01 kB, `tsc` 0 errors). Findings and deferred issues: `AUDIT.md`.
* Security note from the audit (B06): `platform().http` has no host allow-list — plugin-originated network access needs its own permission layer.
