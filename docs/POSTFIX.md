# Postfix templates (agent 26)

`expr.` + a template key in a C# file offers templates in the completion list (`src/features/postfix/`).

## How it works
* `register.ts` — nothing is loaded until the first `csharp` model opens; then `provider.ts` registers **one** Monaco completion provider (trigger `.`).
* `exprScan.ts` — tolerant backwards scan from the dot (bounded to 4 000 chars): identifiers (Unicode, so Persian names work), `a.b`, `?.`, `!`, calls with balanced parentheses, generics `a.b<C>(d)`, indexers `[e]`, string / verbatim / interpolated / char / number literals, `(parenthesized)`, `this` / `base`, `new X(...)`, `await x`, and chains continued on following lines. `csLex.ts` decides whether the dot is inside a comment / string (setting).
* **Replacement mechanics.** Monaco requires a single-line item range, so the item range is only `.partial`; the expression is removed with an `additionalTextEdits` entry (start of expression → dot). The snippet text contains the expression, so tab stops and re-indentation work and multi-line expressions are fine (the base indentation is stripped from continuation lines because Monaco re-adds it). `filterText` is `.key`, `sortText` is `~postfix…` so language-server items come first (type-matching templates before “type unknown” ones).
* `exprKind.ts` — cheap type knowledge: literals, comparison operators, well-known method names (`Any`, `Where`, `ToList`, …) and the nearest declaration of the identifier in the same file. Known-not-applicable templates are hidden (setting “Hide templates that cannot apply”); unknown type ⇒ offered, ranked lower.

## Built-in templates
`.if .else .not .null .notnull .foreach .for .forr .while .var .return .throw .await .using .lock .new .cw .arg .try .sel .par .is .as .cast .typeof .nameof`
(`.sel` removes `.sel` and *selects* the whole expression so you can surround / wrap it; `.for`/`.forr` use `Length`, `Count` or offer a `Length|Count` choice when the type is unknown; `.var` suggests a name from the expression: `repo.GetItems()` → `items`.)

## User templates
Settings ▸ Editor ▸ Postfix Templates: toggles for built-ins (with live example for a sample expression), user template editor (key, description, applicable-when `any|bool|enumerable|nullable`, body with live example), import (merge / replace) and export (clipboard), reset, “Run self-tests”. Stored as JSON in `postfix.userTemplates`:
```json
[{ "key": "ifnull", "description": "if (x is null)", "template": "if ($EXPR$ is null)\n{\n\t$END$\n}", "applicableWhen": "nullable" }]
```
Tokens: `$EXPR$` expression · `$END$` final caret · `$LEN$` Length/Count · `$name$` editable placeholder (same name = mirrored; default text = the name). A user key overrides a built-in with the same key.

## Settings
`postfix.enabled`, `postfix.disableInCommentsAndStrings`, `postfix.disableInPowerSave`, `postfix.typeAware`, `postfix.maxFileKB`, `postfix.disabledBuiltIns`, `postfix.userTemplates`.

## Limits
Comments inside argument lists are not skipped by the scanner; a string literal nested in an interpolation hole `$"{a["x"]}"` confuses the lexer; types are heuristics (no semantic model); `1.5.` style number dots are treated as member chains.
Self-tests: action **Postfix Templates: Run Self-Tests** (43 checks; also run under node during development).
