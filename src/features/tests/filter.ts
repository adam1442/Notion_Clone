/**
 * VSTest `--filter` expression builders (pure). Syntax per Microsoft docs: `Property=value`, `Property~contains`,
 * clauses joined with `|` / `&`; the characters `\ ( ) & | = ! ~` inside a value are escaped with a backslash.
 * Commas (generic type arguments) are written `%2C` — ASSUMED from the dotnet/sdk docs, verify on device (checklist).
 */
const SPECIAL = /[\\()&|=!~]/g;

export const escapeFilterValue = (s: string): string => s.replace(SPECIAL, (c) => `\\${c}`).replace(/,/g, '%2C');

export function unescapeFilterValue(s: string): string {
  return s.replace(/%2C/g, ',').replace(/\\([\\()&|=!~])/g, '$1');
}

/** `Ns.Class.Method(1, 2)` → `Ns.Class.Method`. */
export function baseName(n: string): string {
  const i = n.indexOf('(');
  return (i < 0 ? n : n.slice(0, i)).trim();
}

export const exactClause = (fqn: string): string => `FullyQualifiedName=${escapeFilterValue(fqn)}`;
export const prefixClause = (fqn: string): string => `FullyQualifiedName~${escapeFilterValue(fqn)}`;
/** Trailing dot keeps `Ns.Calc` from also selecting `Ns.CalcExtra`. */
export const classClause = (cls: string): string => `FullyQualifiedName~${escapeFilterValue(cls)}.`;
export const namespaceClause = (ns: string): string => `FullyQualifiedName~${escapeFilterValue(ns)}.`;
/** Theories: `~` with the base name (rows have parameter suffixes in their FQN). */
export const testClause = (t: { id: string; theory: boolean }): string => (t.theory ? prefixClause(baseName(t.id)) : exactClause(t.id));

export function joinClauses(clauses: readonly string[]): string {
  return [...new Set(clauses)].join('|');
}

/** Windows limits a command line to ~32k characters; very long selections are split into several runs. */
export function chunkClauses(clauses: readonly string[], maxLen = 6000): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  let len = 0;
  for (const c of new Set(clauses)) {
    if (cur.length && len + c.length + 1 > maxLen) {
      out.push(cur.join('|'));
      cur = [];
      len = 0;
    }
    cur.push(c);
    len += c.length + 1;
  }
  if (cur.length) out.push(cur.join('|'));
  return out;
}

/** Display form for "Copy filter" / "Run in terminal" (cmd.exe-safe double quotes). */
export const quoteFilter = (f: string): string => `"${f.replace(/"/g, '\\"')}"`;

/** Returns the list of failed checks (empty = all pass). Executed in Node during development and by the Dev page. */
export function filterSelfChecks(): string[] {
  const bad: string[] = [];
  const eq = (name: string, got: string, want: string): void => {
    if (got !== want) bad.push(`${name}: got «${got}» want «${want}»`);
  };
  eq('method', testClause({ id: 'N.C.M', theory: false }), 'FullyQualifiedName=N.C.M');
  eq('theory', testClause({ id: 'N.C.M(1, 2)', theory: true }), 'FullyQualifiedName~N.C.M');
  eq('class', classClause('N.C'), 'FullyQualifiedName~N.C.');
  eq('namespace', namespaceClause('N.Sub'), 'FullyQualifiedName~N.Sub.');
  eq('nested', testClause({ id: 'N.O+I.M', theory: false }), 'FullyQualifiedName=N.O+I.M');
  eq('escape specials', escapeFilterValue('a(b)&c|d=e!f~g\\h'), 'a\\(b\\)\\&c\\|d\\=e\\!f\\~g\\\\h');
  eq('escape comma', escapeFilterValue('List<int,string>.M'), 'List<int%2Cstring>.M');
  eq('roundtrip', unescapeFilterValue(escapeFilterValue('X(a,b)&|=!~\\')), 'X(a,b)&|=!~\\');
  eq('join dedupe', joinClauses(['A=1', 'B~2', 'A=1']), 'A=1|B~2');
  eq('base', baseName('N.C.M(a: 1, b: "x")'), 'N.C.M');
  eq('base plain', baseName('N.C.M'), 'N.C.M');
  const many = Array.from({ length: 400 }, (_, i) => `FullyQualifiedName=Some.Long.Namespace.Class${i}.Method${i}`);
  const chunks = chunkClauses(many, 6000);
  if (chunks.length < 2 || chunks.some((c) => c.length > 6100)) bad.push(`chunk: ${chunks.length} chunks, max ${Math.max(...chunks.map((c) => c.length))}`);
  if (chunks.join('|').split('|').length !== 400) bad.push('chunk: clause count changed');
  eq('persian', escapeFilterValue('تست.کلاس.روش'), 'تست.کلاس.روش');
  return bad;
}
