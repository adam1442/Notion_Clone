# COMPLETION PLAN (Agent 10D, 2026-12-17)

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

