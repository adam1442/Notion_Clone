# HANDOFF W1 — XAML typing layer

> **Historical document.** Demo workspaces, simulated browser backends, `#/dev/*` pages and ad-hoc check scripts mentioned below no longer exist; see `docs/BUILD.md` and `npm run verify` for the current way to check the product.

## What changed (per file)
| File | Change |
|---|---|
| `src/features/xaml/service/typing.ts` (new) | Pure planner: `planTyping`, `planCloseTag`, `planCompleteEndTag`, `planSelfClose`, `planEqualsQuotes`, `planBraceSuggest`, `planEnter`, lexical filters (`typingNeedsParse`, `insideTagLexical`), `applyEdits`, `resolveCarets` (multi-cursor). Behaviour table in the header comment. |
| `src/features/xaml/tagSync.ts` (new) | `TagPairSync` (stateful) / `planTagSync`: mirrors tag-name edits into the partner name from the *previous* parse; remembers empty names after "delete whole name". |
| `src/features/xaml/monacoAdapter.ts` | `watchAutoClose` (focus + `setTimeout`) **replaced** by `watchTyping` (microtask, editor found by selections, multi-cursor, undo-merged); new `installLinkedEditingOption` (turns Monaco's `linkedEditing` on for XAML models only); `installProviders(host, lang)` takes a language id; linked-editing `wordPattern` = `XAML_WORD_PATTERN`. |
| `src/features/xaml/service/structure.ts` | `autoCloseEdit` is now a thin wrapper over the planner (API unchanged). `linkedNameRanges` unchanged (boundaries, prefix, property elements, comments/CDATA, self-closing, missing end tag are now covered by tests). |
| `src/features/xaml/highlight/monarch.ts` | `wordPattern` → `XAML_WORD_PATTERN` (`[\w.:\-\u00C0-\uFFFF]+`), `autoCloseBefore` includes quotes (so `{` inside `""` pairs). |
| `src/features/xaml/settings.ts`, `service/types.ts` | New settings `xaml.linkedEditing`, `xaml.typing.{tagPairSync,endTagOnSlash,selfClose,equalsQuotes,braceSuggest,alignAttributes}` (Settings ▸ Editor ▸ XAML ▸ Typing); `XamlSettings` got 7 fields. |
| `src/features/xaml/host.ts` | uses `watchTyping`; installs the linked-editing option and re-applies it when settings change. |
| `src/features/xaml/dev/typing/*` (new) | `buffer.ts` (simulator), `props.ts` (P1–P5 over all fixtures), `scenarios.ts`, `edgeFixtures.ts` (43), `realCases.ts` (shared with real Monaco), `TypingDev.tsx` (`#/dev/xaml-typing`). |
| `src/app/App.tsx` | route `#/dev/xaml-typing` (before `#/dev/xaml`). |
| `scripts/xaml-typing-checks.ts`, `scripts/run-wpf-roadmap-checks.mjs`, `scripts/xaml-typing-real.mjs` (new) | headless suite, all-suites runner, headless-Chromium runner of the dev route. |
| `docs/XAML_TYPING.md`, `docs/WINDOWS_TEST_CHECKLIST.md`, `docs/PROGRESS.md`, `docs/wpf-roadmap/*` | documentation. |

## Findings (E1–E6 re-checked)
* E1 confirmed in real Monaco: `linkedEditing` was off, nothing could rename. Now on for XAML. Native alone is **not enough** (debounce window, provider `null` mid-rename, no multi-cursor) → `TagPairSync` ships (both on by default).
* E2 fixed: no focus/timeout dependency. E3 fixed: `/` in a start tag, `=` quotes, misspelled end tag, value/comment/CDATA guards. E4: `wordPattern` aligned with the name grammar; onEnter regexes verified for `.` and `:`. E5/E6: covered by edit-sequence tests and the half-typed `</` before `</Grid>` cases.
* Bug found by the harness and fixed: typing a fresh end tag `</Grid.Row>` next to an ancestor `Grid` would rename the ancestor (half-typed end tag pairs with it) → only complete end tags are mirrored into.
* Bug found by the harness: backspacing a whole name left `<>`/`</>` that the parser cannot pair → `TagPairSync` remembers the empty names.

## VERIFIED / UNVERIFIED
| Claim | Status |
|---|---|
| Planner + simulator: 4999 checks (≈4870 generated P1–P5 cases over 104 fixtures incl. CRLF twins, 100+ scenarios, fuzz, mutation-sensitive) | **VERIFIED** (`node scripts/run-ts-check.mjs scripts/xaml-typing-checks.ts`) |
| Same 32 keystroke scenarios in a REAL Monaco 0.58 editor (all pass, incl. native linked editing, single undo step, option on/off per language, Ctrl+/ behaviour) | **VERIFIED** (headless Chromium 161 on Linux, `scripts/xaml-typing-real.mjs`) |
| `tsc --noEmit` 0 errors before and after; `npm run build` OK; existing suites identical to baseline (core 198, project 85, x3 45, case-collisions OK; preview suite 8 failures that need the Windows host — same before W1) | **VERIFIED** |
| Behaviour inside WebView2 on Windows (focus, IME, real keyboard, undo merging with the OS key repeat) | **UNVERIFIED** — manual steps: `docs/WINDOWS_TEST_CHECKLIST.md` ▸ "WPF roadmap W1" |
| Multi-cursor behaviour in real Monaco | **UNVERIFIED** (simulator only) |
| IME composition / paste of a single `>` | **UNVERIFIED** (paste of exactly one `>`/`/`/`=` is treated as typing) |
| 1 MB documents: structural keystrokes 75–130 ms (parse bound); plain 0 ms | measured, > 40 ms target for those keys — default `xaml.maxFileSizeKB` = 500 |

## Known bugs / limits
See `docs/XAML_TYPING.md` ▸ Known limits (typed `"` after auto `=""` overtypes; same-name ancestor ambiguity when deleting `>` + end tag; parse-bound latency on huge files; Ctrl+/ wraps the selection once).
Idea if latency matters: a lexical tag-stack scan (names only) instead of the tree for documents > 200 KB.

## Instructions for W2
1. `curl -sL -o in.zip <URL> && unzip -q in.zip -d proj`, `npm ci`, read this file and `docs/XAML_TYPING.md`.
2. Run `node scripts/run-wpf-roadmap-checks.mjs` first (expect PASS on every line; preview suite shows "8 known Linux-only failures").
3. Append your suites to `scripts/run-wpf-roadmap-checks.mjs`. Do not touch `typing.ts`/`tagSync.ts` semantics without re-running the typing suite and the real-Monaco route.
4. To reuse the real-Monaco harness: add cases to `dev/typing/realCases.ts` (they run in both the simulator and the browser) and run `scripts/xaml-typing-real.mjs` (setup in its header; chromium needs the Debian libs listed in docs/XAML_TYPING.md if the box is bare: libnspr4, libnss3, libatk1.0-0, libatk-bridge2.0-0, libdbus-1-3, libxcomposite1, libxdamage1, libxfixes3, libxrandr2, libgbm1, libxkbcommon0, libasound2, libatspi2.0-0 extracted with `dpkg -x` and put on `LD_LIBRARY_PATH`).
