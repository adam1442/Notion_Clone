# Cleanup plan (Agent 11)

Evidence: import greps over `src`, `tests`, `scripts`, `tools`; `scripts/find-unreferenced.mjs` (noisy, `register.ts`
files are loaded dynamically); `scripts/verify.mjs` and the workflows for what actually runs.
Baseline on `12a6919`: vitest 4102 passed / 324 skipped; 63 test files.

## REMOVE
| What | Why |
|---|---|
| `src/demo/**`, demo seeding, "Open Demo …" actions and menu entries, Welcome demo file list | browser demo only |
| web `demoLsp`, `fakeProcess`, `simulatedShell`, `sim*`; `lsp/demo/**`, demo LSP profile, `git/fake`, XAML `demoHost`, demo debug session + `DemoPanel`, "simulate build error" | simulation layers |
| `app/DevUi.tsx`, `features/dev/**`, `features/**/dev/*.tsx`, `#/dev/*` routes | dev-only pages |
| `*.runSelfChecks` / `*.runSelfTests` palette actions and buttons | smoke tests shipped as product commands (checks move to `tests/`) |
| agent check scripts, probes, smoke/e2e harnesses, `tools/e2e/**` | not invoked by package.json, workflows or suites |
| `docs/fixtures/**`, sample shaders and sample `.kplugin` files, `registry/samples/**`, the sample registry entry, `make-sample-plugins.mjs` | manual-test material |

## KEEP (with reason)
* The 16 WPF roadmap suites, the vitest suites and the gate scripts named in the brief.
* Unwired but real feature regression suites: `bpsync-check`, `diag-tags-check`, `expression-check`,
  `ec-assets-deps-checks`, `editor-intel-checks`, `msbuild-xml-checks`, `multiline-checks`, `newitem-checks`,
  `provisioning-checks`, `resx-publish-checks`.
* Pure check modules from `src/**/dev` and `selfChecks*`: **moved** to `tests/checks/**` (coverage kept, not shipped).
* XAML/WPF samples and the fake DAP adapter: **moved** to `tests/fixtures/` (inputs of kept suites).
* Minimal browser platform (`memoryFs`, `memorySearch`, `store`, `system`, "unavailable" process/pty/LSP): unit
  tests, `multiline-checks`, `npm run dev`.
* `templates/`, project/item templates, `tools/XamlPreviewHost*`, `docs/theme-examples` (used by `docs/THEMES.md`).
* History docs (relay files move to `docs/history/plugin-program/`).

## REVIEW (kept: developer tooling)
`find-unreferenced`, `feature-graph`, `menu-lint-scan`, `report-size`, `generate-glsl-docs`, `build-kplugin-cli`.
