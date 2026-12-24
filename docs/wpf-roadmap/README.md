# WPF roadmap — relay of five agents (W1 … W5)

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

Goal: turn Kekenik Code into a Rider-class WPF IDE. Each agent reads the newest `HANDOFF-W*.md` first, appends its suites to
`scripts/run-wpf-roadmap-checks.mjs` and its manual steps to `docs/WINDOWS_TEST_CHECKLIST.md` under "WPF roadmap W<n>".

| Agent | Topic | Status |
|---|---|---|
| W1 | Reliable XAML typing (auto-close, `/>`, `=""`, tag-pair rename), typing simulator + real-Monaco dev route | ✅ done — see [HANDOFF-W1.md](HANDOFF-W1.md), [../XAML_TYPING.md](../XAML_TYPING.md) |
| W2 | XAML language core: Grid shorthand, parent/type/TargetType-aware completion, TFM gating, catalog | ✅ done — see [HANDOFF-W2.md](HANDOFF-W2.md) |
| W3 | Real-WPF preview engine: LatestMajor runtime + TFM banner, installed fonts (`listFonts`, `xaml.fontNotInstalled`), Grid-shorthand/ThemeMode polyfills, protocol v2 (sessions/cancel), Preview Diagnostics | ✅ done — see [HANDOFF-W3.md](HANDOFF-W3.md) |
| W4 | Per-document preview sessions (registry, scheduler, image budget, per-file persistence), `Code | Split | Design`, breadcrumb/isolate/zoom-to, flow/culture/theme switches, keyboard + context menu | ✅ done (inspector/overlays/design edits **not** done) — see [HANDOFF-W4.md](HANDOFF-W4.md), [../XAML_PREVIEW.md](../XAML_PREVIEW.md) |
| W5 | C# 14/15-tolerant declaration index, 10 Rider-class inspections + Alt+Enter fixes, SDK/runtime logic, perf budgets, acceptance pack | ✅ done (see list of gaps) — [HANDOFF-W5.md](HANDOFF-W5.md), [ACCEPTANCE.md](ACCEPTANCE.md) |

Runner: `node scripts/run-wpf-roadmap-checks.mjs` (all headless suites; since W3 the preview suite passes completely). C#: `dotnet test tools/XamlPreviewHost.Tests` (172 tests). Build tip: `dotnet build-server shutdown` before `npm run build` on a 2 GB box.

## ROADMAP COMPLETE (W5) — original complaints → status
Legend: **VERIFIED** = headless tests pass here; **needs Windows** = logic tested, real behaviour must be checked with [ACCEPTANCE.md](ACCEPTANCE.md); **Not done** = see HANDOFF-W5 §Not done.

| Complaint | Status |
|---|---|
| `/` auto-close / `/>` in all contexts, tag rename both directions | Done — VERIFIED (W1, 4 999 assertions) + needs Windows (real Monaco typing) |
| Attached properties filtered by parent; `Window.` property elements; Trigger properties; `d:` attributes | Done — VERIFIED (W2, 306) |
| Grid shorthand completion / diagnostics / convert | Done — VERIFIED (W2) |
| New .NET 9/10 members + TFM warnings | Done — VERIFIED (W2) |
| Preview independent per tab, zoom/split per file | Done — VERIFIED headless (W4, 124) + needs Windows |
| Installed fonts (per-user + system), Preview Diagnostics | Done — needs Windows (W3) |
| Runtime banner with .NET 8 + 11 | Done — needs Windows (W3) |
| Grid shorthand / ThemeMode / RTL / culture render | Done — needs Windows (W3/W4) |
| .NET 11 / C# 15 in the editor and index (`union`, `closed`, extension blocks, `field`, `with(...)`) | Done — VERIFIED (W5, 49 + 16) ; Roslyn diagnostics needs Windows |
| `LangVersion` 14.0/15.0 | Done — VERIFIED against MS docs |
| .NET 11 project creation / build / run / hot reload / debug | Logic Done (SDK/runtime parsers) — needs Windows; **wizard TFM wiring and `net11.0-windows` WPF project template: Not done** |
| Smart WPF features (Rider-class inspections, Alt+Enter, MVVM glue) | Done for virtualization, redundant attrs/containers, duplicate Name/Setter, BasedOn cycles, unused resources, Click→Command, Create command/property, binding intentions — VERIFIED (177 + 13); navigation extras / nested binding-path completion / DynamicResource hint: **Not done** |
| Weak PCs / low resources | Done — perf budgets met headless (proxies); Power Save trims inspections; real Task-Manager numbers needs Windows |
| `npm run build` | **UNVERIFIED in the 2 GB sandbox** (unmodified W4 dies identically); tsc 0 errors |

What remains (priority): see HANDOFF-W5 §"Not done". Runner: `node scripts/run-wpf-roadmap-checks.mjs` (16 suites).
