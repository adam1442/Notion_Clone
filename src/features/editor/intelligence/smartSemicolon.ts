import { scan } from './csScan';

/** Remove `remove` characters at `at` (an existing `;`), then type `;` at `at`. */
export interface SemicolonMove { at: number; remove: number }

/**
 * Rider-style `;`: pressed just before the closing brackets of a statement it goes to the end of that statement
 * (`Foo(Bar(x|))` → `Foo(Bar(x));|`), and an existing `;` there is typed over. `offset` is the caret *before* `;` is inserted.
 * Returns null → type `;` normally (strings, comments, `for`/`if` headers, initializers, text after the closers).
 */
export function planSemicolon(text: string, offset: number): SemicolonMove | null {
  let end = text.indexOf('\n', offset);
  if (end < 0) end = text.length;
  const m = /^([ \t]*[)\]][ \t)\]]*)?([ \t]*;)?(?=[ \t]*(?:\}|\/\/|\r?$))/.exec(text.slice(offset, end));
  if (!m || (!m[1] && !m[2])) return null;
  const s = scan(text, offset);
  if (s.state !== 'code') return null;
  let i = s.stack.length - 1;
  const expected: string[] = [];
  for (; i >= 0 && s.stack[i].ch !== '{'; i--) {
    if (s.stack[i].ctrl) return null;
    expected.push(s.stack[i].ch === '(' ? ')' : ']');
  }
  const closers = (m[1] ?? '').replace(/[ \t]/g, '');
  // The closers on this line must close exactly what is open; otherwise the statement continues on a later line.
  if (closers !== expected.join('')) return null;
  if (i >= 0 && s.stack[i].kind === 'initializer') return null;
  const at = offset + (m[1]?.trimEnd().length ?? 0);
  return { at, remove: m[2] ? offset + m[0].length - at : 0 };
}
