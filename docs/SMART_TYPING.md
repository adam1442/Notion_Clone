# Smart typing (Rider-style editing)

Code: `src/features/editor/intelligence/`. Language behaviour is selected by a **profile** (`profiles.ts`), so C#,
the built-in GLSL plugin and third-party plugins share one implementation.

## What it does
| Typed / pressed | Result |
|---|---|
| Accept a method | `()` added. Caret inside when some overload takes arguments, after `)` otherwise |
| Accept a `void` method as a statement | `;` added too (also `await X()` returning plain `Task`). Results that can be chained get no `;` |
| Method used as a value (`ForEach(Console.WriteLine)`, `Click += OnClick`, `nameof`) | name only |
| Accept a generic type / method | `<>` added when the type arguments cannot be inferred; typing `>` moves over it |
| Enter after `{` | brace moves to its own line (type, method, `if`, `else`, lambda, initializer) |
| `;` before closing brackets | jumps to the end of the statement, then the statement is formatted by the language server |
| Ctrl+Shift+Enter | Complete Current Statement: closes brackets, adds `;` or a `{ }` body |
| Tab before `)` `]` `>` or a quote | moves past it |

Settings: Editor → *Editing intelligence* (each behaviour has a switch).

## Using it from a plugin
Needs the `editor.language` permission. The features assume C-like syntax (`{}`, `;`, `//`, `/* */`, quoted strings).

```js
ctx.languages.registerSmartTyping('my-lang', {
  braceStyle: 'allman',   // or 'keep' (K&R)
  angleBrackets: false,   // pair `<>` in type positions
  // smartEnter, smartSemicolon, callParentheses default to true
});
```

Completion providers need no extra work: a `function` / `method` / `constructor` item without snippet syntax gets its
parentheses automatically. Put the signature in `detail` (`void draw(int count)`) so the caret position and `;` are
exact. Items with `insertTextFormat: 'snippet'` are never rewritten.

## Notes for maintainers (verified against roslyn-language-server 5.13)
- List items carry no signature; `completionItem/resolve` is much slower for framework / package symbols than for
  project symbols. `()` / `<>` are therefore baked in when the item is listed (`applyProvisional`) and only refined
  (caret, `;`, type arguments) once the signature arrives (`anchorProvisional`). Never make `()` wait for resolve.
- Resolve documentation is Markdown: the signature is in a ` ```csharp ` block, everything outside it is escaped
  (`\(\+&nbsp;19&nbsp;overloads\)`).
- Extension methods list substituted type arguments (`IEnumerable<int>.Count<int>()`).
- On CRLF documents, on-type re-indentation edits start at the end of the previous line.
- Server-dependent formatting needs the language server to be running; without it only the local behaviour applies.
