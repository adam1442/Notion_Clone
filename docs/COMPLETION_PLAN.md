# COMPLETION PLAN (Agent 10D, 2026-12-17)

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

Source: bug report from a real Windows portable build (first desktop run). All items are core flows → priority 1.

| id | owner agent | item | status | priority | est. calls | blocked-by | verification plan |
|---|---|---|---|---|---|---|---|
| W1 | 4/8 | Welcome “Open” button does nothing (`workspace.open` ignored a missing `path`) | 🟡 fixed in code | 1 | 2 | Windows retest | click Open → native file dialog (sln/slnx/slnf/csproj) → workspace opens; “Open Folder” button added next to it |
| W2 | 5 | New solution / new project / add project: `Failed to start 'dotnet.exe': Cannot read properties of undefined (reading 'out')` | 🟡 fixed in code | 1 | 2 | Windows retest | root cause: `taskRunner.startTask` passed the unbound `handle.onStdout` (NativeProcess uses `this.out`). Now wrapped in arrows |
| W3 | 5 | Run → “Building … Build cancelled.” without error | 🟡 fixed in code | 1 | 2 | Windows retest | same root cause as W2; additionally a spawn failure is no longer reported as “cancelled” (`buildService.runOne`) |
| W4 | 4/8 | New Project into an open solution could only target the solution root (no `src`/`tests`) | 🟡 fixed in code | 1 | 3 | Windows retest | dialog has Location (+Browse) and a “Solution folder” select listing sub-folders; Explorer ▸ folder ▸ New Project… pre-fills that folder; `dotnet sln add` mirrors the directory as a solution folder |
| W5 | 3 | No errors/warnings/suggestions from Roslyn in the editor | 🟡 fixed in code | 1 | 6 | real Roslyn | root cause: Roslyn registers pull diagnostics **dynamically, one provider per identifier** (DocumentCompilerSyntax/Semantic, DocumentAnalyzer*, …). The adapter only existed when a static provider was present at start and only pulled one identifier. Now: always created, pulls every registered identifier, merges per document, re-pulls on registration/ready/refresh |
| W6 | 3 | Requests issued while the solution loads time out (60 s) and are never retried | 🟡 mitigated | 1 | 1 | real Roslyn | on `projectInitializationComplete` the client fires refresh for semanticTokens/inlayHint/codeLens/diagnostic so editors re-request |
| W7 | 8/5 | Terminal font settings missing | ✅ | 2 | 3 | – | Settings ▸ Tools ▸ Terminal: font family, size, line height, weight, cursor style/blink; applies live to open terminals (+refit) |
| W8 | 2/3 | C#/XAML semantic colors identical to JetBrains Rider (file supplied by the user) | 🟡 | 2 | 4 | visual check on Windows | `monaco/riderScheme.ts`: exact hex values of “C# JetBrains Rider Dark” (class C191FF, struct/enum C9A26D, interface DBB93D italic, method 39CC8F, property/field 83D6DE, keyword 6C95EB, string C9A26D, number E371AA, comment 606060 italic, …) + italic for static/readonly/abstract; same entries drive XAML |
| W9 | 8 | Rider-style color scheme editor in Settings | ✅ | 2 | 3 | – | Settings ▸ Editor ▸ Color Scheme: scheme select, grouped entry list, Bold/Italic/Underline, foreground picker + hex, per-entry Reset, scheme reset, clickable live preview (C# + XAML); persisted in store `editor.semanticScheme`; open editors repaint immediately |

## Agent 10E (2026-12-18) — Project Load report of PaintApp.Wpf

| id | owner agent | item | status | priority | est. calls | blocked-by | verification plan |
|---|---|---|---|---|---|---|---|
| E1 | 16 | Root cause of invisible x:Name: `Name`+`x:Name` on one element (MC3024), IDE gave no hint | ✅ (diagnostic + report + quick fix) | 1 | 8 | – | self-checks 85/85 + `scripts/sim-mc3024-check.mjs`; Windows retest of the quick fix |
| E2 | 16 | Generation retried 5× / 3 strategies for an unchanged broken XAML | ✅ | 1 | 2 | – | cache keyed by XAML mtime signature; Windows: edit XAML → a retry happens |
| E3 | 3 | LS crashed on shutdown (`params:null`) | ✅ code, ⏭ Windows retest | 1 | 2 | Windows | `scripts/rpc-null-params-check.mjs` |
| E4 | 3 | documentSymbol warning spam while solution loads | ✅ | 2 | 1 | – | guard() classification |
| E5 | 10A | keymap conflicts (audit asserts failed) | ✅ | 2 | 3 | – | `node scripts/audit.mjs` 68/0 |
| E6 | 2/8 | `debuggingActive` context key never set | ✅ | 2 | 1 | – | tsc + audit |
| E7 | 1 | `src/utils/cn.ts` broke `tsc` | ✅ | 1 | 1 | – | `npx tsc --noEmit` |
| E8 | 4–10D | All 🟡 “needs Windows retest” items (W1–W9, Agent 16 P0–P2) | 🟡/⏭ unchanged | – | – | Windows + Roslyn | docs/WINDOWS_TEST_CHECKLIST.md |

## Agent 10F (2026-12-19) — two user-reported bugs

| id | owner agent | item | status | priority | est. calls | blocked-by | verification plan |
|---|---|---|---|---|---|---|---|
| F1 | 3/17 | Text of errors/warnings/suggestions struck through, cannot be disabled (foreign LSP tags mapped to Deprecated) | ✅ | 1 | 6 | Windows retest with real Roslyn | `scripts/diag-tags-check.ts` 12/12; checklist 10F |
| F2 | 5 (debug) | Debug data tip vanishes when the pointer moves toward it | ✅ code / 🟡 not clicked in a browser | 1 | 6 | browser / Windows run | checklist 10F: hover → move into tip → expand tree |
| F3 | 10A | Spot-audit of ✅ claims | ✅ no false claims found | 2 | 3 | – | audit 68/0, xaml 198/198 + 85/85, mc3024 4/4, rpc OK, DAP demo OK |
| F4 | all | Remaining ❌/🟡/⏭ | unchanged | – | – | Windows, Roslyn, netcoredbg, real servers | docs/REMAINING.md |


## Agent 10G (2026-12-20)

| id | owner agent | item | status | priority | est. calls | blocked-by | verification plan |
|---|---|---|---|---|---|---|---|
| G1 | 10A | keymap conflict VS `Ctrl+Alt+P` (debug.attach vs xaml.preview.open) — a ✅ claim that was false | ✅ | 1 | 2 | – | `node scripts/audit.mjs` 0 FAIL |
| G2 | 10A | audit harness aborted on a deleted module | ✅ | 1 | 3 | – | audit runs to the end |
| G3 | 22 | .csproj diagnostics missing from Problems | ✅ | 2 | 4 | – | browser: invalid Nullable + duplicate TargetFramework listed |
| G4 | 27 | external diff tool not reachable from Git window | ✅ (⏭ real tool) | 2 | 2 | Windows | browser: menu item present |
| G5 | 27 | scratch diagnostics not in Problems | 🟡 | 3 | 1 | dotnet on Windows | types only |
| G6 | X2 | Tab menu Go to Related; keymap for Go to Related / Code-Behind | ✅ | 3 | 2 | – | browser: menu + Ctrl+Alt+Home |
| G7 | 22 | Alt+Enter precedence | ✅ | 2 | 1 | – | browser: Explorer → Alt+Enter opens Project Properties |
| G8 | 8 | Terminal GPU toggle “missing” | ✅ already present | 3 | 1 | – | browser: Settings search “GPU” |
| G9 | 6 | Unstage single hunk | ✅ logic / 🟡 dialog | 2 | 4 | – | hunk-git-check 32/0 with real git |
| G10 | all | everything else ❌/🟡/⏭ | unchanged | – | – | Windows, Roslyn, netcoredbg | docs/REMAINING.md |

## Agent 10H (2026-12-21) — icon swap + New ▸ resx / File + completion

| id | owner agent | item | status | priority | est. calls | blocked-by | verification plan |
|---|---|---|---|---|---|---|---|
| H1 | 9/shell | Replace app icon with the user's artwork in every size/format | ✅ | 1 | 4 | Windows build to see the exe icon | `identify` on all files; ico has 7 sizes; icns chunks ic07–ic14; build inlines title-bar PNG |
| H2 | 4/8 | New ▸ Resource File (.resx) | ✅ | 1 | 3 | – | `scripts/newitem-checks.ts` |
| H3 | 4/8 | New ▸ Localized Resource Set (.resx + cultures) | ✅ | 1 | 2 | – | `scripts/newitem-checks.ts` (default fa; fa+ar+en = 4 files) |
| H4 | 4/8 | New ▸ File… (user types name with any extension, none appended) | ✅ | 1 | 2 | – | `scripts/newitem-checks.ts` (verbatim name, warning w/o extension, dotfiles, empty blocks Create) |
| H5 | 10G note | Static `Ctrl+Alt+P` hint in XAML tab/context menu and wrong hint on Refresh | ✅ | 3 | 2 | – | `shortcutOf()`; tsc |
| H6 | 10A | `scripts/audit.mjs` re-run | 🟡 | 2 | 0 | `jsdom` not installed (package.json frozen) | run locally with `npm i -D jsdom` outside the agent sandbox |
| H7 | all | Remaining ❌/🟡/⏭ | unchanged | – | – | Windows, Roslyn, netcoredbg | docs/REMAINING.md |

## Agent 10I (2026-12-22) — remaining items doable in the web preview

| id | owner agent | item | status | priority | est. calls | blocked-by | verification plan |
|---|---|---|---|---|---|---|---|
| I0 | 10 | Build/startup health | ✅ green on arrival | 1 | 2 | – | `tsc`, `npm run build`, Chromium boot: 0 console errors |
| I1 | 7 | Multi-line Find / Replace | ✅ (preview) · ⏭ native Rust | 2 | 10 | Rust `search_core` line matcher | `scripts/multiline-checks.ts` 15/15 + Chromium replace flow |
| I2 | 7 | Structure “Inherited” | ✅ | 2 | 6 | – | Chromium: `Shapes.cs` → Circle lists Shape members |
| I3 | 10A | Contrast audit | ✅ (tokens) | 3 | 3 | – | `scripts/contrast-audit.mjs` ALL PASS |
| I4 | 2/3 | Rename across files + Ctrl+Z (“not exercised in a browser”) | ✅ | 1 | 2 | – | Chromium F2 → 2 files → Ctrl+Z restores |
| I5 | 8 | Analyzer-by-analyzer toggles | 🟡 reachable via Diagnostics Codes/Groups, not clicked | 3 | – | – | next run: click-test |
| I6 | 6 | Line-level selection inside a hunk | ❌ not started | 3 | 8 | – | see REMAINING |
| I7 | 5 | Unit tests grouped by class + debug test | ❌ / ⏭ debug | 3 | – | netcoredbg | see REMAINING |

## Agent 10J (2026-12-23) — real-world report: multi-project solutions, false errors, XAML preview/completion

| id | owner agent | item | status | priority | est. calls | blocked-by | verification plan |
|---|---|---|---|---|---|---|---|
| J0 | 10 | Build health on arrival (`tsc` failed: leftover `src/utils/cn.ts`) | ✅ | 1 | 2 | – | `tsc`, `npm run build` |
| J1 | 3/5 | Project fails to load (NETSDK1064 missing package) → bogus errors everywhere, never explained | 🟡 | 1 | 8 | real Roslyn | `agent10j-checks.ts` with the report's log lines; checklist 10J-1/2 |
| J2 | 3 | Auto-restore + server/XAML reload after a failed load; `projectNeedsRestore` was never handled | 🟡 / ⏭ | 1 | 4 | real dotnet | checklist 10J-1 |
| J3 | 16 | XAML code generation never restored when `project.assets.json` existed but the package was missing | 🟡 / ⏭ | 1 | 2 | Windows | checklist 10J-1 |
| J4 | 3 | Semantic tokens not registered (Roslyn advertises only `range`) | 🟡 / ⏭ | 1 | 2 | real Roslyn | checklist 10J-2 |
| J5 | 3 | documentSymbol sent for non-code files (“Failed to get language”) | 🟡 | 2 | 1 | – | tsc |
| J6 | 8 | “Illegal value for lineNumber” in an event listener | 🟡 (guarded, not reproduced) | 2 | 2 | – | log line now carries a stack |
| J7 | X1 | XAML completion missing many tags/properties | ✅ built-in +80 types / 🟡 reflection | 1 | 8 | Windows host rebuild | `agent10j-checks.ts`; checklist 10J-3 |
| J8 | 25 | Preview fails on valid pages (one rejected property = no picture) | 🟡 / ⏭ | 1 | 3 | Windows host rebuild | checklist 10J-4 |
| J9 | X2 | Multi-project XAML index: transitive refs, stale projects after workspace switch | 🟡 | 1 | 3 | – | xaml-project-checks 85/85; checklist 10J-5 |
| J10 | 3 | 60 s request timeouts after solution load (MrTerrain) | ❌ needs server trace | 2 | – | real Roslyn | REMAINING |
