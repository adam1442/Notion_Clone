import { scan } from './csScan';

/** Identifiers after which `Ident<` starts a type argument list (declaration / type position). */
const TYPE_POSITION_KEYWORDS = new Set([
  'new', 'public', 'private', 'protected', 'internal', 'static', 'readonly', 'const', 'override', 'virtual', 'abstract', 'sealed', 'async', 'partial',
  'out', 'ref', 'in', 'params', 'is', 'as', 'class', 'struct', 'interface', 'record', 'where', 'yield', 'await', 'extern', 'unsafe', 'volatile', 'required',
]);
const IDENT_CHAR = /[\p{L}\p{N}_]/u;

/**
 * Should typing `<` right after an identifier auto-insert `>`? True only in *type* positions (declarations, `new T<`, `is T<`,
 * `typeof(T<`, nested `<A<`, parameter lists of declarations). False for comparisons such as `if (Count<`, `x = Count<`, `i<n`.
 * `offset` is the caret offset *after* the typed `<`. Heuristic by design; it errs on the side of not pairing.
 */
export function shouldPairAngle(text: string, offset: number): boolean {
  if (text[offset - 1] !== '<') return false;
  const at = offset - 1;
  if (at < 1 || !IDENT_CHAR.test(text[at - 1])) return false;
  if (offset < text.length && IDENT_CHAR.test(text[offset])) return false;
  let identStart = at;
  while (identStart > 0 && IDENT_CHAR.test(text[identStart - 1])) identStart--;
  if (!/[\p{Lu}]/u.test(text[identStart])) return false; // type names are PascalCase; `i<n`, `count<5` are comparisons
  const s = scan(text, identStart);
  if (s.state !== 'code') return false;
  const top = s.stack[s.stack.length - 1];
  const p = s.masked.slice(s.stmtStart, identStart).trim();
  if (top && top.ch === '{' && (top.kind === 'initializer') && p === '') return false;
  if (p === '') return !top || top.ch === '{';
  // Member generic call (`services.GetService<`). Conditions stay unpaired; a space typed next removes the `>` anyway.
  if (p.endsWith('.')) return !/^(?:(?:else\s+)?if|while|return)\b|[&|!<>]/.test(p) && !/(?:^|[^=!<>])==/.test(p);
  const last = /([\p{L}\p{N}_]+)$/u.exec(p)?.[1];
  if (last && TYPE_POSITION_KEYWORDS.has(last)) return true;
  if (/(?:typeof|nameof|default|sizeof)\s*\($/.test(p)) return true;
  // Nested type arguments: `Dictionary<string, List<` — an unmatched `<` that follows an identifier.
  if (/[<,]$/.test(p)) {
    let depth = 0;
    for (let i = p.length - 1; i >= 0; i--) {
      if (p[i] === '>') depth++;
      else if (p[i] === '<' && (depth-- <= 0) && i > 0 && IDENT_CHAR.test(p[i - 1])) return true;
      else if (';{}()'.includes(p[i])) break;
    }
    // A later parameter of a declaration: `void Foo(int a, List<`.
    return p.endsWith(',') && /^(?:[\w<>[\],.?]+\s+)+[\p{L}\p{N}_]+\s*\([^()=]*,$/u.test(p);
  }
  // Parameter list of a declaration: `void Foo(List<`, `public Foo(Dictionary<`.
  if (p.endsWith('(')) return /^(?:[\w<>[\],.?]+\s+)+[\p{L}\p{N}_]+\s*\($/u.test(p) || /^(?:[\w<>[\],.?]+\s+)*[\p{L}\p{N}_]+\s*\(.*[\p{L}\p{N}_]\s*,\s*$/u.test(p);
  return false;
}
