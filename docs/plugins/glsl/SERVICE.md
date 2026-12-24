# GLSL language service (Agent 07)

`src/plugins/builtin/glsl/engine/` stays pure TypeScript (no Monaco/DOM/React/app imports, enforced by
`__tests__/enginePurity.test.ts`), so it runs in node and in a Web Worker. Agent 08 only adapts these results to Monaco.

```
analyzeSemantics(text, options) = analyze() (Agent 06) + check() (engine/checker) → SemanticModel
service functions (engine/service/index.ts): (model, offset | range, options) → plain data
```

## Entry point

```ts
import { analyzeSemantics } from '…/glsl/engine/service';

const model = analyzeSemantics(text, {
  documentKey,            // file path: also used to infer the stage when target.stage is absent
  target: { api, stage },  // optional; `#version` / `#extension` in the file override
  resolver,               // synchronous include resolver (see ENGINE.md)
  severity: { GLSL6007: 'off', GLSL6xxx: 'hint' },
  requireMain,            // default: file has #version and a known stage
});
model.analysis     // AnalysisResult (tokens, AST, symbols, inactive ranges …)
model.semantic     // CheckContext: expressions (nodeId → type/lvalue/constant value), symbolTypes, calls, conversions, functions, resources, callGraph, localSize
model.diagnostics  // front-end + semantic, severities applied; `data` carries details for fixes
```

All offsets are UTF-16 offsets into the document. `Range = {start,end}`, `TextEdit = {start,end,text}`,
`Location = Range & {file}` (`file` = document key or resolved include id). Apply edits with `applyEdits` (same-offset
insertions keep their array order). The service never throws on broken input (fuzzed).

## Functions

| function | returns |
|---|---|
| `completionsAt(model, offset, {listIncludes?, recency?})` | `{replaceStart, replaceEnd, items: {label, kind, detail?, documentation?, insertText, isSnippet, sortText, deprecated}[]}` — already sorted; the editor does fuzzy filtering |
| `hoverAt(model, offset)` | `{range, contents: markdown[]} \| null` |
| `signatureAt(model, offset)` | `{signatures: {label, parameters: [start,end][], documentation}[], activeSignature, activeParameter} \| null` |
| `definitionAt` / `declarationAt` / `typeDefinitionAt(model, offset)` | `Location \| null` |
| `referencesAt(model, offset, includeDeclaration?)` | `Location[]` (by symbol, not text) |
| `documentHighlights(model, offset)` | `{start,end,kind:'read'\|'write'}[]` |
| `prepareRename(model, offset)` | `{ok:true, range, name} \| {ok:false, reason}` |
| `renameAt(model, offset, newName)` | `{ok:true, edits: Record<file, TextEdit[]>} \| {ok:false, reason}` |
| `callHierarchy(model, offset)` | `{item, callers, callees} \| null` |
| `documentSymbols(model)` | hierarchical `{name, kind, detail, range, selectionRange, children, entry?}[]` |
| `workspaceSymbols(models, query)` | subsequence search, `{name, kind, detail, container, location}[]` |
| `foldingRanges`, `selectionRanges(model, offset)`, `inactiveRanges` | ranges (selection: innermost first) |
| `semanticTokens(model, range?)` | `{tokens: {start,length,line,column,type,modifiers}[], data: Uint32Array}`; legend `TOKEN_TYPES`, `TOKEN_MODIFIERS` |
| `inlayHints(model, range?, {parameter?, conversion?, layout?, localSize?, define?, arrayLength?})` | `{offset,label,kind,before}[]` (a category set to `false` is hidden) |
| `colors(model)`, `colorPresentations(model, range, rgba)` | colour decorators and the replacement edit |
| `codeActions(model, range)` | `{title, kind, edits, diagnosticCode?, preferred?}[]` — quick fixes plus refactorings and `source` actions |
| `quickFixes(model, diagnostic)` | fixes of one diagnostic |
| `format(text, options)`, `formatRange(text, range, options)`, `formatOnType(text, offset, ch, options)` | formatted text / edits; `optionsFromEditorConfig(values)` |
| `analyzeProgram(models)` | cross-stage diagnostics `{file, code, message, range, severity}[]` |
| `explain(code)` | Markdown explanation |

## Notes for the adapter (Agent 08)

* Token types are engine names; map them onto `src/features/editor/monaco/semanticLegend.ts` in the adapter
  (`inactive` comment tokens and `inactiveRanges` are both available; use one).
* `insertText` with `isSnippet` uses `${n:name}` / `$0` / `${1|a,b|}` (Monaco snippet syntax).
* Cache one `SemanticModel` per document version; every function except the `format*` family is cheap on it
  (tables are built lazily on first use and cached).
* Includes must be pre-read by the host (the resolver is synchronous). `listIncludes` supplies `#include` completion.
* `analyzeProgram` expects the models of one program (the host decides the grouping, e.g. same base name); each model's
  `documentKey` is echoed back in `file`.
* Actions can change the target (e.g. "Port to Vulkan"): re-analyse with the new API.

## Performance (2 CPU Linux sandbox, node 20, best of 5, 5 000 lines)

front-end ≈ 69 ms · front-end + checker ≈ 122 ms · warm completion ≈ 13–16 ms · semantic tokens ≈ 58 ms ·
hover < 1 ms · inlay hints ≈ 10 ms · outline ≈ 4 ms · formatting 10 000 lines ≈ 150 ms.
The cold path (analyse + first completion, incl. building the catalog) is ≈ 205–225 ms, above the 120 ms target:
run analysis in a Worker.

## Known limits / false-positive risks

* `GLSL6001` (uninitialised) is flow-insensitive on purpose: it misses cases, it should not invent them.
* `[[…]]` attributes are consumed by the parser and not validated; the formatter keeps them as written tokens.
* Unknown vendor built-ins: see CATALOG.md “Not modelled”.
* Macro-generated code: rename is refused when the name occurs in a macro body; hints/colours are textual-position based.
* `colors` and the legacy→modern / Vulkan / ES conversions are textual-AST hybrids: review the diff (undo restores).
* `formatOnType`/`formatRange` compute the whole document's edits and filter them.
