# XAML typing behaviours (W1)

Typing in `.xaml` must feel like Rider / Visual Studio **and** be provable. Everything is split into pure planners (testable without
Monaco) and a thin Monaco adapter.

| Piece | File | Notes |
|---|---|---|
| Typing planner | `src/features/xaml/service/typing.ts` | `planTyping(doc, {offset,text}, settings)` → `{edits, caret, retrigger}`; `service.autoClose` is a wrapper (`structure.ts`) |
| Tag-pair rename fallback | `src/features/xaml/tagSync.ts` | `TagPairSync` (stateful, one per model) |
| Monaco glue | `src/features/xaml/monacoAdapter.ts` | `watchTyping`, `installLinkedEditingOption`, `typingSettings` |
| Language config | `src/features/xaml/highlight/monarch.ts` | `wordPattern` = `XAML_WORD_PATTERN`, `autoCloseBefore` |
| Settings | `src/features/xaml/settings.ts`, `service/types.ts` | `xaml.autoCloseTags`, `xaml.linkedEditing`, `xaml.typing.*` |
| Simulator + properties | `src/features/xaml/dev/typing/*`, `scripts/xaml-typing-checks.ts` | headless |
| Real-Monaco route | `#/dev/xaml-typing` (`dev/typing/TypingDev.tsx`) | same cases as the simulator (`realCases.ts`) |

## Behaviour table (what the planner does)

| Typed | Context | Result (`|` caret) | Setting |
|---|---|---|---|
| `>` | ends a start tag that has no end tag | `<Name>|</Name>` (prefixed, generic, property-element names too) | `xaml.autoCloseTags` |
| `>` | NOT: self-closing, inside a value / `{…}` / comment / CDATA, end tag already present, or a *misspelled* end tag follows (mid-rename) | plain `>` | |
| `</` | nearest enclosing element **without** an end tag (parsed from the text without the half-typed `</`, so a following `</Grid>` is not mistaken for it); elements whose end tag exists after the caret are skipped | `</Name>|` | `xaml.autoCloseTags` + `xaml.typing.endTagOnSlash` |
| `/` | inside a start tag after whitespace, a closing quote or the tag name; not in a value; only the end of the tag follows | `… />|`; if `>` already follows the caret just moves over it | `xaml.typing.selfClose` |
| `=` | after an attribute name, no quote follows (an attribute `Width= Height="3"` counts as "no value") | `Name="|"` + suggest re-trigger | `xaml.typing.equalsQuotes` |
| `{` | first character of an attribute value | keeps Monaco's `{}` pair, re-triggers suggest (markup extensions) | `xaml.typing.braceSuggest` |
| Enter | inside a start tag after ≥ 1 attribute (not inside a value) | new line indented to the first attribute's column (tabs of the first line are kept) | `xaml.typing.alignAttributes` |
| name edit | caret in a start- or end-tag name whose partner exists | same edit mirrored into the partner (prefix, owner part, property part) | `xaml.linkedEditing` (native) + `xaml.typing.tagPairSync` (fallback) |

Native Monaco behaviour that stays: `{}` `[]` `()` `""` `''` pairs (+ overtype, delete-pair; `autoCloseBefore` now also contains quotes so `{`
inside `""` pairs), `<!--` → `-->`, surround-with, `onEnterRules` (Enter between `<A>|</A>` indents; regexes verified for `Grid.RowDefinitions`,
`local:Foo`, `my-ns:Fancy-Control.Content`).

## Why both native linked editing and TagPairSync
Real-Monaco evidence (`#/dev/xaml-typing`, Monaco 0.58, headless Chromium 161):
* The option `linkedEditing` is **off by default**; `installLinkedEditingOption` turns it on for XAML models only (other languages keep `false`, asserted).
* Native alone works **after** the provider debounce (case "native linked editing alone (provider debounce awaited)").
* Native alone does **not** work when you type right after moving the caret into the name (case "…documents the provider debounce": only one half is renamed), and the provider answers `null` as soon as the names differ.
* `TagPairSync` mirrors from the text *before* the edit (names still equal) in a microtask, so it covers that window, backspace-the-whole-name-then-retype (it remembers the two empty names), and end→start renames. With both on, a warmed-up provider causes no double mirroring (cases "no double mirroring").
* Native linked editing does not support multi-cursor; `TagPairSync` mirrors per cursor (simulator-verified only).
* Both can be switched off independently.

Guards: only a *complete* end tag (`</Name >`) is mirrored into (a half-typed `</Gri` can pair with an ancestor of the same name), self-closing and
commented/CDATA text are never touched, inserted text must be name characters.

## Adapter design (`watchTyping`)
`model.onDidChangeContent` (Monaco 0.58 has no `editor.onDidType`) → quick lexical filters (no parse for ordinary typing, `=`/`/`/`{`/Enter in text content) → microtask →
planner → `editor.executeEdits('xaml.typing', …)` on the editor whose selections match the change (no focus requirement). Ignored: undo/redo/flush, multi-character
insertions (paste, completion items), our own edits. `executeEdits` pushes no undo stop, so keystroke + planned edit are one undo step (asserted in real Monaco: "rename is ONE undo step", "`>` auto end tag is ONE undo step").

## Running the checks
```
node scripts/run-ts-check.mjs scripts/xaml-typing-checks.ts     # simulator: ~5000 generated cases + scenarios + differential realCases (≈2 s)
node scripts/run-wpf-roadmap-checks.mjs                          # every suite of the roadmap
npm run build && NODE_PATH=/tmp/pw/node_modules PLAYWRIGHT_BROWSERS_PATH=/tmp/pw/browsers node scripts/xaml-typing-real.mjs   # real Monaco, headless
```
Properties (each over ~100 fixtures: demo samples, dev fixtures, WPF templates, 43 hand-written edge fixtures + CRLF twins): P1 end tag retyped in full / via `</`;
P2 `>` retyped never duplicates the end tag, and re-creates it exactly once when it was deleted too; P3 `/>` restored; P4 rename (6 gestures × both directions, ill-formedness
and single-undo asserted); P5 `=` quotes / no-op with existing value / value typed char by char / attribute retyped; plus scenario tables (S-*) and a random structural-typing fuzz.
Mutation check: disabling the mirroring or the end-tag guard turns P4/S-rename/S-typing red.

`#/dev/xaml-typing`: open it in the desktop app (or a browser) and read the PASS/FAIL table; `document.body.dataset.typingDone` is `pass`/`fail` for automation.

## Simulator simplifications (also in `dev/typing/buffer.ts` header)
Monarch "string" tokens inside attribute values are not modelled (`notIn: ['string']` only sees CDATA); `<!--` pairing, overtype ("always"), delete-pair, surround,
word-char rule for quotes and `autoCloseBefore` are. Enter = EOL + current indentation + `onEnterRules` with a 4-space unit. No IME, paste, snippets, format-on-type.
Differences are caught by running the same `realCases.ts` in real Monaco.

## Known limits
* Planned keystrokes that need the tree (`>` that closes a tag, `</`, a name edit) parse the document: 1 MB ≈ 130 ms (`>`) / 75 ms (rename) on the 2-CPU sandbox; plain keystrokes cost 0 ms and `=`/`/`/`{`/Enter in text content ≈ 0.5 ms. XAML features are off above `xaml.maxFileSizeKB` (500 by default), so the default worst case is about half of that.
* After the automatic `=""` a user who types `"` anyway overtypes the closing quote (same as Visual Studio).
* Deleting a start-tag `>` **and** its end tag in a document where an ancestor has the same name cannot be repaired by `>` (the parser pairs `</Grid>` with the innermost `Grid`).
* `Ctrl+/` on XAML (no line-comment token): Monaco wraps the **selection** in one `<!-- … -->` (not per line) and a second press unwraps it — observed in real Monaco and recorded in the dev route.
