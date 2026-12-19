/** Converts a postfix template + the scanned expression into a Monaco snippet string. Pure (no Monaco import). */
export interface SnippetInput {
  template: string;
  expr: string;
  /** Leading whitespace of the line the expression starts on (Monaco re-adds it to every snippet line, so it is stripped from continuation lines). */
  baseIndent: string;
  /** Known Length / Count, or null for “let the user choose”. */
  len: 'Length' | 'Count' | null;
  /** Default texts of named placeholders (`name` → `items`). */
  names?: Record<string, string>;
}

const escSnippet = (s: string): string => s.replace(/[\$}]/g, '\$&');
/** Plain snippet text only needs `\\` and `$` escaped (a bare `}` is fine outside placeholders). */
const escText = (s: string): string => s.replace(/[\$]/g, '\$&');
const KEYWORDS = new Set(['abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'checked', 'class', 'const', 'continue', 'decimal', 'default', 'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'false', 'finally', 'fixed', 'float', 'for', 'foreach', 'goto', 'if', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace', 'new', 'null', 'object', 'operator', 'out', 'override', 'params', 'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed', 'short', 'sizeof', 'static', 'string', 'struct', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe', 'ushort', 'using', 'virtual', 'void', 'volatile', 'while']);

/** `repo.GetItems()` → `items`, `new Foo()` → `foo`, anything odd → `value`. */
export function suggestName(expr: string): string {
  const m = /([\p{L}_][\p{L}\p{N}_]*)\s*(?:<[^()]*>)?(?:\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])*\s*$/u.exec(expr.trim());
  let n = m?.[1] ?? '';
  n = n.replace(/^(?:Get|Create|Build|Find|Load|Fetch|Read|Parse|New|Make)(?=[A-Z])/, '').replace(/Async$/, '');
  if (!n) return 'value';
  n = n[0].toLowerCase() + n.slice(1);
  return KEYWORDS.has(n) || n === 'this' ? 'value' : n;
}

export function buildSnippet(i: SnippetInput): string {
  const exprLines = i.expr.replace(/\r\n/g, '\n').split('\n');
  const expr = exprLines.map((l, k) => (k > 0 && i.baseIndent && l.startsWith(i.baseIndent) ? l.slice(i.baseIndent.length) : l)).join('\n');
  const slots = new Map<string, number>();
  let next = 0;
  let endDone = false;
  let out = '';
  let last = 0;
  const re = /\$([A-Za-z_][A-Za-z0-9_]*)\$/g;
  for (let m = re.exec(i.template); m; m = re.exec(i.template)) {
    out += escText(i.template.slice(last, m.index));
    last = m.index + m[0].length;
    const name = m[1];
    if (name === 'EXPR') out += escText(expr);
    else if (name === 'END') { out += endDone ? '' : '$0'; endDone = true; }
    else if (name === 'LEN' && i.len) out += i.len;
    else {
      const first = !slots.has(name);
      if (first) slots.set(name, ++next);
      const slot = slots.get(name) as number;
      if (!first) out += `$${slot}`;
      else out += name === 'LEN' ? `\${${slot}|Length,Count|}` : `\${${slot}:${escSnippet(i.names?.[name] ?? name)}}`;
    }
  }
  return out + escText(i.template.slice(last));
}
