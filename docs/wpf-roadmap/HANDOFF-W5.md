# HANDOFF W5 — Rider-class WPF inspections, C# 14/15 + .NET 11 readiness, hardening, acceptance pack (final agent)

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

Suites: `node scripts/run-wpf-roadmap-checks.mjs` → all PASS, 7 new lines (**279 new assertions**): C# index 49 · Monarch 16 · inspections+fixes 177 · project inspections/C# 15 VMs 13 · SDK/runtime logic 24 · duplicate ids · perf budgets. `npx tsc --noEmit`: **0 errors** (baseline 0).

## What changed
| Area | Files | Change |
|---|---|---|
| **WP-A C# 14/15 index** | `csindex/{types,parserBase,parser,csIndex,typeQuery}.ts` | `TypeKind 'union'` (`union Pet(Cat, Dog);`, generic, block form; `cases[]`; synthesised `Value : object?`), `closed` modifier (indexed as abstract class, `isClosed`), `extension<T>(Recv r) where … { … }` blocks → members carry `extensionOf` (receiver text), are **not** members of the static class, and appear on the receiver type (and everything derived from it) via `CsIndex.extensionMembersFor` + `TypeQuery.membersOfAll`; extension indexers; `field`, `with(...)`, partial ctor/event, `?.x = …`, labeled `break/continue`, `#:` directives verified to parse (bodies are brace-skipped). `resKeys` = `FindResource("K")`/`Resources["K"]`/`SetResourceReference` strings per C# file. |
| WP-A.2 Monarch | `editor/languages/csharp.ts` | `union` (before `Name(`/`Name<`/`Name{`), `closed` (before a type modifier/keyword), `extension` (block header only), `[with(` as keywords; identifiers with those names stay identifiers. Tested with the real Monarch compiler (`scripts/run-ts-check.mjs` now bundles deep `monaco-editor/…` imports; only the bare `monaco-editor` import is external). |
| WP-A.3 LangVersion | `project/properties/fields.ts`, `msbuildxml/catalog/{propsA,items}.ts` | `15.0`, `14.0`, `latestMajor` added (verified against learn.microsoft.com ▸ configure-language-version, 2026). No C# diagnostics added in TS. |
| **WP-B inspections** | `xaml/inspections/inspections.ts` (new), `service/diagnostics.ts`, `service/types.ts`, `settings.ts` | 8 document-local rules, codes `xaml.virtualizationKiller`, `xaml.redundantAttribute` (faded), `xaml.simplifyThickness`, `xaml.redundantContainer`, `xaml.emptyText`, `xaml.gridOverlap`, `xaml.duplicateSetter`, `xaml.styleBasedOnCycle`, `xaml.expandedEmptyElement` (default off). Settings `xaml.inspections.<id>` (off/hint/warning/error, shown in Settings ▸ XAML ▸ Diagnostics). Power Save (`XamlSettings.lowPower`) drops emptyText/gridOverlap/expandedEmpty and the project-wide rule. Catalog-optional (name based without it). |
| WP-B project rule | `inspections/unusedResources.ts`, `project/providers/diagnostics.ts`, `project/runtime/service.ts` | `xaml.unusedResource` (hint): `x:Key` never used by `{Static/DynamicResource}` in any project XAML nor `FindResource("K")`/`Resources["K"]` in C#; implicit styles never reported; off until the project is `ready` and in Power Save. |
| WP-B fixes | `x3/refactor/inspectionFixes.ts` (new), `bindingFix.ts`, `registry.ts` | Alt+Enter: remove redundant attribute / simplify thickness / remove redundant container (reuses Unwrap) / remove virtualization-killing attribute / **remove wrapping ScrollViewer** / **use VirtualizingStackPanel** / remove `Name` when `x:Name` exists (the gap noted in `docs/REMAINING.md`) / remove overridden Setter / remove empty TextBlock / **safe-delete unused resource**; intentions: collapse ⇄ expand empty element, **Set Mode=TwoWay**, **Add StringFormat/FallbackValue/TargetNullValue**, **Convert Click handler to Command binding** (adds `[RelayCommand]` or an `ICommand` property to the detected view model, otherwise only rewrites XAML and warns); **Create command in ViewModel** (`xaml.createViewModelCommand`; "Create property" is no longer offered for `Command=`). `vmInsertChange`, `commandLines`, `usesToolkit` exported from `bindingFix.ts`. |
| WP-C/D logic | `features/dotnet/sdkRuntime.ts` (new), `project/newItem.ts` | Pure parsers: `parseSdks` (previews, paths, noise), `pickSdk` (highest stable; preview only if nothing else), `sdkInfoFrom`, `dotnetNewFramework` (null when no SDK), `parseRuntimes`, `desktopRuntimeCheck(tfms, stdout)` (per `-windows` TFM; unknown list ⇒ never warns), `sdkNewerThanServer`. `newItem.ts` uses it: **no more hard-coded `11.0.100` claim**; `global.json` creation throws a clear message when no SDK is installed. |
| WP-E | `scripts/perf-wpf-budget.ts`, `scripts/check-ids.mjs`, runner | See numbers below. `check-ids` (duplicate `xaml.*` setting/action ids): 101 ids, no duplicates. |

## Numbers (headless Linux, 2 CPUs, Node 20) — proxies, not Windows measurements
| Measure | Result | Budget |
|---|---|---|
| parse+diagnostics 500 / 2 000 / 10 000 lines (P95) | 38 / 41.6 / 227 ms | 150 / 150 / 900 |
| completion, parsed doc cached @2 000 (P95) | 1.6 ms | 30 |
| parse+complete cold @2 000 (P95, 60 runs after warm-up) | ≤ 30 ms (one un-warmed run: 31.5 ms → warm-up added) | 30 |
| C# index, 1 000 synthetic VM files | 255 ms wall / 419 ms CPU | 4 000 |
| C# parse of a 5 000-line file | W4 tree 8.34 ms · W5 tree 9.66 and 7.95 ms (two runs, ±15 % noise; W5 adds one `includes('Resource')` + regex per file) | < +10 % — **inconclusive within noise** |
| heap delta after the whole perf run | ≈ 88 MB (no forced GC) | — |
Inspections cost is inside "diagnostics" (all rules are one pass over `doc.elements`).

## VERIFIED / UNVERIFIED
| Claim | Status |
|---|---|
| All headless suites pass; tsc 0 errors; each inspection has ≥ 4 positive + ≥ 4 negative cases and **zero findings on 28 shipped XAML documents** (fixtures, sample project, templates) | **VERIFIED** (runner) |
| `npm run build` | **UNVERIFIED — sandbox limit.** `vite build` transforms 4 416 modules, then dies (SIGKILL at heap ≤ 1700 MB, V8 heap abort in `JSON.parse` at 1100/1450 MB). The **unmodified W4 tree dies identically** (tested here, heap 1700). W3 got through once on a quieter box. Run on a ≥ 3 GB machine. `scripts/check-bundle.mjs` therefore **not run** (needs a build); no bundle delta to report. |
| Rust, Tauri, WebView2 behaviour, lightbulb UI of the new actions, Settings page rendering of `xaml.inspections.*` | **UNVERIFIED (Windows/WebView2)** → ACCEPTANCE §4 |
| Roslyn LS ↔ SDK 11 compatibility rule | **UNVERIFIED.** `api.nuget.org/v3-flatcontainer/microsoft.codeanalysis.languageserver.win-x64/index.json` lists a single version (`5.0.0-1.25277.114`): the LS is not published on nuget.org's main feed (dotnet-tools Azure feed), so the rule could not be read from package metadata. `sdkNewerThanServer()` exists but is **not wired** to a UI message. |
| `dotnet new -f net11.0` wiring in the project wizard | **NOT DONE** (logic `dotnetNewFramework` + tests only; `dotnet/commands.ts` already accepts `framework`). |
| Desktop Runtime status-bar warning for the project's TFM | **NOT DONE as UI** (logic + tests in `desktopRuntimeCheck`; W3's preview banner already covers the preview runtime). |

## Not done (budget) — in priority order for a successor
1. WP-B 3: StaticResource→DynamicResource (theme swap) hint, BasedOn *missing* (only cycles), colour/size extraction polish (existing `xaml.extractResource` untouched/unchecked).
2. WP-B 5 (re-verify Extract UserControl end-to-end, wrap/unwrap exist untouched), WP-B 6 (Go to ViewModel reliability, usages grouping, Structure grid cells), WP-B 7 (nested/generic binding paths `Items[0].Name`, `/` syntax — **not verified, not extended**).
3. WP-C: `net11.0-windows` WPF *project* template (+ `ThemeMode`, Generic Host variant); item templates for Window/UserControl/ResourceDictionary(+VM/Toolkit) already exist and were not changed.
4. WP-E leftovers: preview-session registry timing, TODO/`as any` sweep, `menu-lint-scan` reports 1 pre-existing issue (`preview/Toolbar.tsx` "Culture tag…", W4).
5. Virtualization: `Auto` Grid rows around a list are not detected (only ScrollViewer, vertical StackPanel, attributes, ItemsPanel).

## Design notes
* Precision rules worth keeping: redundant `Grid.Row="0"` is ignored when a sibling uses another explicit row (readability); styled elements are never "redundant"; a vertical StackPanel around one child is only flagged inside another vertical StackPanel (elsewhere it changes layout); list virtualization needs `ItemsSource` or ≥ 20 inline items and stops at templates, fixed `Height`/`MaxHeight`, and `VerticalScrollBarVisibility="Disabled"`.
* Extension-block members are stored on the declaring static class (`extensionOf` set) but filtered out of its own member list; `CsIndex.extensionMembersFor(simpleReceiverName)` is cached per index version.
