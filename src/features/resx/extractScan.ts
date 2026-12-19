/** Pure scanners used by “Extract to resource” (no editor or platform imports, so they are unit-checkable in Node). */
import { unescapeXml } from './resxDoc';

export interface Candidate { kind: 'cs' | 'xaml'; start: number; end: number; value: string; /** XAML: attribute name. */ attr?: string }

const unescapeCs = (s: string): string => s.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{1,4}|.)/g, (_, g: string) => {
  if (g[0] === 'u' || (g[0] === 'x' && g.length > 1)) return String.fromCharCode(parseInt(g.slice(1), 16));
  return ({ n: '\n', r: '\r', t: '\t', '0': '\0', '\\': '\\', '"': '"', "'": "'" } as Record<string, string>)[g] ?? g;
});

/** Finds the regular or verbatim string literal covering `offset` on its line (interpolated and raw strings are not extractable). */
export function findCsLiteral(text: string, offset: number): Candidate | null {
  const ls = text.lastIndexOf('\n', offset - 1) + 1;
  let le = text.indexOf('\n', offset);
  if (le < 0) le = text.length;
  const line = text.slice(ls, le);
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '/' && line[i + 1] === '/') break;
    if (c === "'") { i = line[i + 1] === '\\' ? line.indexOf("'", i + 3) : i + 2; if (i < 0) break; continue; }
    if (c !== '"' && !((c === '@' || c === '$') && (line[i + 1] === '"' || line.slice(i + 1, i + 3) === '$"' || line.slice(i + 1, i + 3) === '@"'))) continue;
    let j = i;
    let verbatim = false;
    let interp = false;
    while (line[j] === '@' || line[j] === '$') { if (line[j] === '@') verbatim = true; else interp = true; j++; }
    if (line.startsWith('"""', j)) return null;
    const q = j;
    let k = q + 1;
    for (; k < line.length; k++) {
      if (verbatim) { if (line[k] === '"') { if (line[k + 1] === '"') { k++; continue; } break; } } else if (line[k] === '\\') k++;
      else if (line[k] === '"') break;
    }
    if (k >= line.length) return null;
    const a = ls + i;
    const b = ls + k + 1;
    if (offset >= a && offset <= b) {
      if (interp) return null;
      const raw = line.slice(q + 1, k);
      return { kind: 'cs', start: a, end: b, value: verbatim ? raw.replace(/""/g, '"') : unescapeCs(raw) };
    }
    i = k;
  }
  return null;
}

const ATTRS = 'Content|Text|Header|ToolTip|Title|Watermark|PlaceholderText|Label|Description';
/** Finds a text-like attribute value (`Content="Save"`) covering `offset`; markup extensions and empty values are skipped. */
export function findXamlText(text: string, offset: number): Candidate | null {
  const ls = text.lastIndexOf('\n', offset - 1) + 1;
  let le = text.indexOf('\n', offset);
  if (le < 0) le = text.length;
  const re = new RegExp(`(?<![\\w:.])(${ATTRS})\\s*=\\s*"([^"{][^"]*)"`, 'g');
  const line = text.slice(ls, le);
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const a = ls + m.index;
    const b = a + m[0].length;
    if (offset >= a && offset <= b && m[2].trim()) return { kind: 'xaml', start: b - m[2].length - 1, end: b - 1, value: unescapeXml(m[2]), attr: m[1] };
  }
  return null;
}

export function candidateAt(path: string, text: string, offset: number): Candidate | null {
  if (/\.xaml$/i.test(path)) return findXamlText(text, offset);
  if (/\.cs$/i.test(path)) return findCsLiteral(text, offset);
  return null;
}

/** Namespace prefix for `ns` in the XAML root tag (existing or a new `res`, `res1` …) plus the edit that declares it. */
export function xmlnsFor(text: string, ns: string): { prefix: string; edit: { offset: number; text: string } | null } {
  const rootStart = text.search(/<(?![?!])[A-Za-z]/);
  const rootEnd = rootStart < 0 ? -1 : text.indexOf('>', rootStart);
  if (rootEnd < 0) return { prefix: 'res', edit: null };
  const tag = text.slice(rootStart, rootEnd);
  const decl = /xmlns:([\w.-]+)\s*=\s*"clr-namespace:([^;"]+)(?:;[^"]*)?"/g;
  const taken = new Set<string>();
  for (let m = decl.exec(tag); m; m = decl.exec(tag)) { if (m[2].trim() === ns) return { prefix: m[1], edit: null }; taken.add(m[1]); }
  for (const m of tag.matchAll(/xmlns:([\w.-]+)\s*=/g)) taken.add(m[1]);
  let prefix = 'res';
  for (let i = 1; taken.has(prefix); i++) prefix = `res${i}`;
  const lastDecl = [...tag.matchAll(/xmlns(?::[\w.-]+)?\s*=\s*"[^"]*"/g)].pop();
  const at = lastDecl ? rootStart + lastDecl.index + lastDecl[0].length : tag.endsWith('/') ? rootEnd - 1 : rootEnd;
  const lineStart = text.lastIndexOf('\n', rootStart + (lastDecl?.index ?? 0)) + 1;
  const indent = /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return { prefix, edit: { offset: at, text: lastDecl ? `${eol}${indent}xmlns:${prefix}="clr-namespace:${ns}"` : ` xmlns:${prefix}="clr-namespace:${ns}"` } };
}

