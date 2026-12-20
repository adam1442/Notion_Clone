# EDITOR INTELLIGENCE PLAN (Agent 11)

Status legend: ✅ implemented + wired + verified (evidence below) · ⚠ partial · ⏭ needs the real C# server / desktop run.
"Emulated server" = `tools/e2e/fakeRoslyn.ts`, a protocol emulation modelled on dotnet/roslyn `CompletionResultFactory.cs`. **No check in this phase ran against the real Roslyn server** (none is available in the agent sandbox); every ✅ for server-dependent behaviour is therefore "✅ against the emulation, ⏭ real-server retest" (see TAURI_HANDOFF ▸ Agent 11).

## Architecture inventory (what existed)
| Area | File |
|---|---|
| Editor creation | `features/editor/ui/MonacoHost.tsx` (one editor per group), options in `editorSettings.ts` |
| LSP → Monaco completion | `features/lsp/adapters/completion.ts` (single provider per server; registered by `lsp/adapters/index.ts`) |
| On-type formatting | `features/lsp/adapters/formatting.ts` (registered, but Monaco `formatOnType` was never enabled → never fired) |
| Signature help | `features/lsp/adapters/hover.ts › signatureAdapter` (+ `diagnostics.display.parameterHints` setting) |
| C# language config (pairs/indent/onEnter) | `features/editor/languages/csharp.ts` |
| Other C# completion providers | `postfix/provider.ts` (postfix templates), `scratch/directives.ts`, `languages/snippets.ts` (live templates) — all additive, none conflict |

## Reproduction / root cause (P0 override)
Roslyn lists *complex-edit* items (override, partial methods) with a **no-op** `textEdit` (replaces the typed word `ons` with `ons`) and delivers the real edit only in `completionItem/resolve` as the client command `roslyn.client.completionComplexEdit` with `[doc, TextEdit, isSnippet, newPositionOffset]`.
`completion.ts` copied the listed no-op edit and forwarded the resolved command to the server (`workspace/executeCommand`), which does not implement it → accepting `OnStartup` inserted/kept `ons` (looked like "nothing / deleted characters"). Additionally Monaco captures an item's replace range at creation and applies `command` *after* insertion, so a resolve result arriving later can never change the insertion, and the `override` keyword (which the real edit replaces) lies outside the word range.
Fix (see D11-1…): detect deferred items, fold the resolve result into the Monaco item before acceptance (additional edit deletes `override `, text becomes a KeepWhitespace snippet with `$0`), and fall back to an accept command that applies the edit to the live document if the user accepted before resolve finished.

## Feature table
| ID | Feature | Status | Root cause / work | Prio | Approach | Verification |
|---|---|---|---|---|---|---|
| 2.1 | Override completion (OnStartup) | ✅ (emulated server) ⏭ real | no-op textEdit + unhandled `roslyn.client.completionComplexEdit` | P0 | `intelligence/complexEdit.ts`, `acceptance.ts`, `completion.ts` | E2E: Enter/Tab/mouse × (resolved, accepted-before-resolve) → exact text, caret, `base.OnStartup(e);` once, ONE undo (resolved path); 6 unit checks |
| 2.1b | Accept consistency | ✅ | all paths end in Monaco `_insertSuggestion` + one command | P0 | per-item state (`ItemState`) | E2E above + CreateWindow via Enter/Tab/mouse |
| 2.2 | Auto parentheses | ✅ (emulated) | metadata only after resolve | P0 | `completionPlan.ts › parseSignature/planFinish` (label/detail/resolved ```csharp block; overloads; optional params) | E2E 11 cases; 25 unit cases |
| 2.2b | Auto semicolon | ✅ (emulated) | needs statement context | P0 | `csScan.ts` scope + `isChainPrefix` | E2E: no `;` in expression/arg/return/if; unit cases |
| 2.3 | Generic brackets | ✅ (emulated) | `List<>` labels, doc `class …List<T>` | P1 | types: always `<$1>`; methods only when a type parameter is absent from the parameter list (inference) | E2E: List, new Dictionary, StringBuilder, GetRequiredService<>, Select |
| 2.4 | Smart Enter | ✅ | brace on header line not restructured; `{}` rule missing for initializers | P0 | `smartEnter.ts` (pure) + one global keybinding `kk.smartEnter` + csharp `IndentOutdent` rule | E2E 6 cases + undo + setting off; 18 unit cases |
| 2.5 | Format on `;` | ✅ wiring (emulated) ⏭ real formatting | Monaco `formatOnType` was off | P0 | enable `formatOnType`, scope guard `onType.ts` (skip `for(;;)`, strings, comments, unbalanced; keep only edits inside the statement), duplicate-keystroke guard | E2E: edit applied, caret kept, exactly 1 request, none in for/string/paste/setting-off |
| A | Delimiters | ✅ | Monaco pairs + `<>` custom | P1 | `autoClosing*: always`, `angle.ts` + `attach.ts` (tracked `>` only) | E2E: ( ) overtype, Backspace pair, " pair/overtype, `<>` pair/overtype/Backspace, no pair for `i<`, `if (Count<`, paste |
| B | Smart indentation | ⚠ | Monaco `autoIndent: full/keep` toggle + existing indentationRules + new onEnter rule; tab/space size from model options (.editorconfig) | P1 | setting `smartIndent` | indirectly via Smart Enter cases; no separate typing-`}` outdent test |
| C | Popup behaviour | ⚠ | commit chars `( < ; )` removed for items we finish (would duplicate); `suggestSelection: recentlyUsedByPrefix`, `filterGraceful`; incomplete lists were already forwarded | P1 | `trimCommitChars` | unit; commit-character typing not E2E-tested; no flicker measurement |
| D | Signature help | ⚠ | existing adapter + existing setting; Agent 11 only triggers `editor.action.triggerParameterHints` after a completion that leaves the caret inside `()` | P1 | `completion.ts` | not exercised E2E (emulation has no signatureHelp) |
| E | Smart Backspace/undo/paste | ⚠ | pair delete ✅, paste no-pair ✅, resolved-path undo = 1 step ✅; **fallback path (accepted before resolve) is 2+ undo steps** | P1 | — | E2E |
| F | Imports | ⚠ | duplicate `using` edits dropped (`dropDuplicateUsings`), import edits otherwise applied by Monaco | P1 | `complexEdit.ts` | unit only (emulation has no unimported items) |
| S | Settings | ✅ | 7 settings in `editor.*` ("Editing intelligence"), live (no restart) | — | `editorSettings.ts`, `intelligence/settings.ts` | E2E toggles autoParens/autoSemicolon/autoGenerics/smartEnter/autoBraceCompletion/formatOnSemicolon |

## Final tally
Completed (✅): 2.1, 2.1b, 2.2, 2.2b, 2.3, 2.4, 2.5 (wiring), A, S = 9 (server-dependent ones against the emulation only).
Partial (⚠): B, C, D, E, F = 5. Blocked on the real server/desktop (⏭): real-Roslyn retest of 2.1–2.5, formatting quality for 2.5.

## How to run the tests
```
node scripts/run-vite-check.mjs scripts/editor-intel-checks.ts          # 105 pure unit checks
# Browser E2E (real Monaco in headless Chromium, emulated server). One-time setup outside the project:
#   mkdir /tmp/pw && cd /tmp/pw && npm i playwright-core && npx playwright-core install chromium-headless-shell
#   (sandbox without root: extract the missing shared libs from Debian .debs into a dir and put it on LD_LIBRARY_PATH — see REMAINING.md tip)
PW_DIR=/tmp/pw node scripts/editor-intel-e2e.mjs                         # 91 checks
```
Results of the final run: unit 105/105, E2E 91/91, `tsc --noEmit` clean, `npm run build` OK.
