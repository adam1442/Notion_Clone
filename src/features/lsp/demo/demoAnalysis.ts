// DEMO — heuristic. Regex-level "analysis" of C# used by the demo server. It exists to exercise the LSP client stack.
import { IDENT, lex, lineStarts, positionAt, rangeOf, splitLines, type Rng } from './demoText';

export type DeclKind = 'namespace' | 'class' | 'struct' | 'interface' | 'enum' | 'record' | 'method' | 'constructor' | 'property' | 'field' | 'enumMember';
export interface Decl {
  name: string;
  kind: DeclKind;
  uri: string;
  line: number;
  col: number;
  endLine: number;
  container?: string;
  ns?: string;
  detail: string;
  doc?: string;
  isStatic: boolean;
  isAsync: boolean;
  returnType?: string;
  params: { name: string; type: string }[];
  header: string;
}
export const TYPE_KINDS: ReadonlySet<DeclKind> = new Set(['class', 'struct', 'interface', 'enum', 'record']);

const MODS = '(?:(?:public|private|protected|internal|static|virtual|override|abstract|sealed|async|readonly|const|extern|unsafe|new|partial|required|volatile|file)\\s+)*';
const TYPE = '[\\p{L}\\p{N}_.]+(?:<[^;(){}]*?>)?(?:\\[[,\\s]*\\])*\\??';
const RE = {
  ns: /^\s*namespace\s+([\w.]+)\s*(;|\{)?/,
  type: new RegExp(`^\\s*${MODS}(class|struct|interface|enum|record(?:\\s+(?:class|struct))?)\\s+(${IDENT})`, 'u'),
  ctor: new RegExp(`^\\s*${MODS}(${IDENT})\\s*\\(([^)]*)\\)\\s*(?::|\\{|=>|$)`, 'u'),
  method: new RegExp(`^\\s*(${MODS})(${TYPE})\\s+(${IDENT})\\s*(?:<[^>()]*>)?\\s*\\(([^)]*)\\)`, 'u'),
  prop: new RegExp(`^\\s*(${MODS})(${TYPE})\\s+(${IDENT})\\s*(?:\\{|=>)`, 'u'),
  field: new RegExp(`^\\s*(${MODS})(${TYPE})\\s+(${IDENT})\\s*(?:=|;)`, 'u'),
};
const NOT_TYPES = new Set(['return', 'new', 'else', 'throw', 'using', 'await', 'yield', 'var', 'if', 'while', 'for', 'foreach', 'switch', 'case', 'goto']);

function splitParams(s: string): { name: string; type: string }[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '<' || ch === '(' || ch === '[') depth++;
    if (ch === '>' || ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => {
    const t = p.replace(/\s*=.*$/, '').replace(/\[[^\]]*\]\s*/g, '').trim().split(/\s+/);
    return { name: t[t.length - 1] ?? '', type: t.slice(0, -1).filter((w) => !/^(this|ref|out|in|params)$/.test(w)).join(' ') };
  });
}

function docAbove(lines: string[], i: number): string | undefined {
  const out: string[] = [];
  for (let k = i - 1; k >= 0; k--) {
    const t = lines[k].trim();
    if (t.startsWith('///')) out.unshift(t.slice(3).trim());
    else if (!t.startsWith('[')) break;
  }
  if (!out.length) return undefined;
  const x = out.join(' ');
  const summary = /<summary>([\s\S]*?)<\/summary>/.exec(x)?.[1] ?? x.replace(/<[^>]+>/g, ' ');
  const params = Array.from(x.matchAll(/<param name="([^"]+)">([\s\S]*?)<\/param>/g), (m) => `\n\n*${m[1]}* — ${m[2].replace(/<[^>]+>/g, '').trim()}`).join('');
  return summary.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() + params;
}

interface Scope {
  decl: Decl | null;
  depth: number;
  type: boolean;
  isEnum: boolean;
}

export function scanDecls(uri: string, text: string): Decl[] {
  const lines = splitLines(text);
  const masked = splitLines(lex(text).masked);
  const decls: Decl[] = [];
  const scopes: Scope[] = [];
  let depth = 0;
  let pending: { decl: Decl | null; type: boolean; isEnum: boolean } | null = null;
  let fileNs: string | undefined;
  let blockNs: string | undefined;
  for (let i = 0; i < masked.length; i++) {
    const line = masked[i];
    const orig = lines[i];
    const top = scopes[scopes.length - 1];
    const inType = !pending && !!top?.type;
    const nsNow = blockNs ?? fileNs;
    const mk = (name: string, kind: DeclKind, col: number, extra: Partial<Decl> = {}): Decl => {
      const d: Decl = {
        name, kind, uri, line: i, col, endLine: i, container: top?.decl?.name, ns: nsNow, detail: orig.trim().replace(/\s*(\{.*|=>.*)$/, '').replace(/;$/, ''),
        doc: docAbove(lines, i), isStatic: /\bstatic\b/.test(orig) || /\bconst\b/.test(orig), isAsync: /\basync\b/.test(orig), params: [], header: orig, ...extra,
      };
      decls.push(d);
      return d;
    };
    let m: RegExpExecArray | null;
    if (!pending && (m = RE.ns.exec(line))) {
      if (m[2] === ';') fileNs = m[1];
      else {
        blockNs = m[1];
        pending = { decl: mk(m[1], 'namespace', line.indexOf(m[1], m.index)), type: false, isEnum: false };
      }
    } else if (!pending && (inType || !top || !top.decl || top.decl.kind === 'namespace') && (m = RE.type.exec(line))) {
      const kw = m[1].split(/\s+/)[0] as 'class' | 'struct' | 'interface' | 'enum' | 'record';
      const d = mk(m[2], kw === 'record' ? 'record' : kw, line.indexOf(m[2], m.index + m[0].length - m[2].length - 1));
      const ctorParams = new RegExp(`${m[2]}\\s*\\(([^)]*)\\)`, 'u').exec(line);
      if (ctorParams && kw === 'record') {
        d.params = splitParams(ctorParams[1]);
        for (const p of d.params) decls.push({ ...d, name: p.name, kind: 'property', col: line.indexOf(p.name, ctorParams.index), container: d.name, detail: `${p.type} ${p.name}`, doc: undefined, params: [], header: orig });
      }
      pending = { decl: d, type: true, isEnum: kw === 'enum' };
      const one = /\{(.*)\}/.exec(line);
      if (kw === 'enum' && one) for (const em of one[1].matchAll(new RegExp(IDENT, 'gu'))) if (!/^\d/.test(em[0])) decls.push({ ...d, name: em[0], kind: 'enumMember', col: line.indexOf('{') + 1 + em.index, container: d.name, detail: `${d.name}.${em[0]}`, doc: undefined, header: orig });
    } else if (inType && top?.isEnum) {
      const em = new RegExp(`^\\s*(${IDENT})\\s*(?:=[^,]*)?,?\\s*$`, 'u').exec(line);
      if (em) mk(em[1], 'enumMember', line.indexOf(em[1]), { detail: `${top.decl?.name}.${em[1]}` });
    } else if (inType) {
      let d: Decl | null = null;
      if ((m = RE.ctor.exec(line)) && m[1] === top.decl?.name) d = mk(m[1], 'constructor', line.indexOf(m[1]), { params: splitParams(m[2]) });
      else if ((m = RE.method.exec(line)) && !NOT_TYPES.has(m[2]) && !NOT_TYPES.has(m[3])) d = mk(m[3], 'method', line.lastIndexOf(m[3], line.indexOf('(')), { returnType: m[2], params: splitParams(m[4]) });
      else if ((m = RE.prop.exec(line)) && !NOT_TYPES.has(m[2])) d = mk(m[3], 'property', line.indexOf(m[3], m.index + m[1].length + m[2].length), { returnType: m[2] });
      else if ((m = RE.field.exec(line)) && !NOT_TYPES.has(m[2]) && (m[1].length > 0 || top.decl?.kind !== 'class')) d = mk(m[3], 'field', line.indexOf(m[3], m.index + m[1].length + m[2].length), { returnType: m[2] });
      if (d && d.kind !== 'field' && !/;\s*$/.test(line) && !/=>/.test(line)) pending = { decl: d, type: false, isEnum: false };
      else if (d && d.kind === 'method' && /=>/.test(line)) d.endLine = i;
    }
    for (const ch of line) {
      if (ch === '{') {
        depth++;
        scopes.push({ decl: pending?.decl ?? null, depth, type: pending?.type ?? false, isEnum: pending?.isEnum ?? false });
        pending = null;
      } else if (ch === '}') {
        const s = scopes.pop();
        if (s?.decl) s.decl.endLine = i;
        if (s?.decl?.kind === 'namespace') blockNs = undefined;
        depth--;
      } else if (ch === ';' && pending && !pending.type) {
        if (pending.decl) pending.decl.endLine = i;
        pending = null;
      }
    }
  }
  for (const d of decls) if (d.endLine < d.line) d.endLine = d.line;
  return decls;
}

// ---------- semantic tokens ----------
export const DEMO_LEGEND = {
  tokenTypes: ['namespace name', 'class name', 'struct name', 'interface name', 'enum name', 'record class name', 'method name', 'property name', 'field name', 'enum member name', 'local name', 'parameter name', 'keyword - control', 'string - escape character'],
  tokenModifiers: ['static', 'deprecated', 'abstract', 'async', 'readonly'],
};
const T = Object.fromEntries(DEMO_LEGEND.tokenTypes.map((t, i) => [t, i])) as Record<string, number>;
const CONTROL = new Set(['if', 'else', 'for', 'foreach', 'while', 'do', 'return', 'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'await', 'yield', 'goto', 'default']);
const TYPE_TOKEN: Record<string, string> = { class: 'class name', struct: 'struct name', interface: 'interface name', enum: 'enum name', record: 'record class name', namespace: 'namespace name' };

export function semanticTokens(text: string, all: Decl[], lineFrom = 0, lineTo = Infinity): number[] {
  const { masked, strings } = lex(text);
  const starts = lineStarts(text);
  const types = new Map<string, Decl>();
  const members = new Map<string, Decl>();
  for (const d of all) (TYPE_KINDS.has(d.kind) ? types : d.kind === 'namespace' ? new Map() : members).set(d.name, d);
  const params = new Set<string>();
  for (const d of all) if (d.kind === 'method' || d.kind === 'constructor') d.params.forEach((p) => params.add(p.name));
  const locals = new Set<string>();
  for (const m of masked.matchAll(new RegExp(`\\b(?:var|int|string|bool|double|long|char|float|decimal|object|[\\p{Lu}][\\p{L}\\p{N}_<>,.?]*)(?:\\[\\])?\\s+(${IDENT})\\s*(?=[=;])`, 'gu'))) locals.add(m[1]);
  for (const m of masked.matchAll(new RegExp(`\\bforeach\\s*\\([^)]*?\\s(${IDENT})\\s+in\\b`, 'gu'))) locals.add(m[1]);
  const toks: [number, number, number, number, number][] = [];
  const add = (off: number, len: number, type: number, mods = 0): void => {
    const p = positionAt(starts, off);
    if (p.line >= lineFrom && p.line <= lineTo) toks.push([p.line, p.character, len, type, mods]);
  };
  for (const m of masked.matchAll(new RegExp(IDENT, 'gu'))) {
    const w = m[0];
    const off = m.index;
    const prev = masked[off - 1];
    const after = masked.slice(off + w.length).match(/^\s*(\(|<|\.|=>)?/)?.[1];
    if (CONTROL.has(w)) add(off, w.length, T['keyword - control']);
    else if (types.has(w) && prev !== '@') add(off, w.length, T[TYPE_TOKEN[types.get(w)?.kind ?? 'class']], types.get(w)?.isStatic ? 1 : 0);
    else if (params.has(w) && prev !== '.') add(off, w.length, T['parameter name']);
    else if (locals.has(w) && prev !== '.') add(off, w.length, T['local name']);
    else if (members.has(w) && (prev === '.' || after === '(' || /^\s*(\{|=>|=|;)/.test(masked.slice(off + w.length, off + w.length + 4)))) {
      const d = members.get(w) as Decl;
      add(off, w.length, T[d.kind === 'method' || d.kind === 'constructor' ? 'method name' : d.kind === 'property' ? 'property name' : d.kind === 'enumMember' ? 'enum member name' : 'field name'], (d.isStatic ? 1 : 0) | (d.isAsync ? 8 : 0));
    }
  }
  for (const [s, e, verbatim] of strings) {
    if (verbatim) continue;
    for (const m of text.slice(s, e).matchAll(/\\(?:u[0-9a-fA-F]{4}|[nrt0\\"'abfv])/g)) add(s + m.index, m[0].length, T['string - escape character']);
  }
  toks.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const data: number[] = [];
  let pl = 0;
  let pc = 0;
  for (const [l, c, len, t, mods] of toks) {
    data.push(l - pl, l === pl ? c - pc : c, len, t, mods);
    pl = l;
    pc = c;
  }
  return data;
}

// ---------- diagnostics ----------
export interface DemoDiag {
  range: Rng;
  severity: 1 | 2 | 3 | 4;
  code: string;
  message: string;
  source: string;
  tags?: number[];
}
const USING_HINTS: Record<string, RegExp> = {
  'System.Linq': /\.(Select|Where|OrderBy|OrderByDescending|ToList|ToArray|Sum|Any|First|FirstOrDefault|Count|Max|Min|Distinct|GroupBy)\s*\(/,
  'System.Collections.Generic': /\b(List|Dictionary|HashSet|IEnumerable|IAsyncEnumerable|Queue|Stack|KeyValuePair)\s*</,
  System: /\b(Console|String|Math|DateTime|Guid|Exception|Func|Action|Environment|Convert|TimeSpan)\b/,
  'System.Threading.Tasks': /\b(Task|ValueTask)\b/,
  'System.Threading': /\b(CancellationToken|Thread|Timeout|Interlocked)\b/,
  'System.IO': /\b(File|Path|Directory|Stream|StreamReader|StreamWriter)\b/,
  'System.Text': /\b(StringBuilder|Encoding)\b/,
};

export function unusedUsings(text: string, all: Decl[]): { line: number; ns: string }[] {
  const { masked } = lex(text);
  const lines = masked.split(/\r\n|\r|\n/);
  const out: { line: number; ns: string }[] = [];
  const body = lines.filter((l) => !/^\s*(global\s+)?using\s+[\w.]+\s*;/.test(l)).join('\n');
  lines.forEach((l, line) => {
    const m = /^\s*using\s+([\w.]+)\s*;/.exec(l);
    if (!m) return;
    const hint = USING_HINTS[m[1]];
    const declared = all.filter((d) => d.ns === m[1] && TYPE_KINDS.has(d.kind));
    const used = hint ? hint.test(body) : declared.length ? declared.some((d) => new RegExp(`(?<![\\p{L}\\p{N}_])${d.name}(?![\\p{L}\\p{N}_])`, 'u').test(body)) : true;
    if (!used) out.push({ line, ns: m[1] });
  });
  return out;
}

export function diagnose(text: string, all: Decl[]): DemoDiag[] {
  const { masked } = lex(text);
  const starts = lineStarts(text);
  const lines = splitLines(text);
  const mlines = splitLines(masked);
  const out: DemoDiag[] = [];
  const stack: { ch: string; off: number }[] = [];
  const pair: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  for (let i = 0; i < masked.length; i++) {
    const ch = masked[i];
    if ('([{'.includes(ch)) stack.push({ ch, off: i });
    else if (pair[ch]) {
      if (stack.length && stack[stack.length - 1].ch === pair[ch]) stack.pop();
      else out.push({ range: rangeOf(starts, i, i + 1), severity: 1, code: ch === '}' ? 'CS1022' : 'CS1026', message: ch === '}' ? 'Type or namespace definition, or end-of-file expected' : `Unexpected '${ch}'`, source: 'demo' });
    }
  }
  for (const s of stack) out.push({ range: rangeOf(starts, s.off, s.off + 1), severity: 1, code: s.ch === '{' ? 'CS1513' : 'CS1026', message: s.ch === '{' ? '} expected' : `${s.ch === '(' ? ')' : ']'} expected`, source: 'demo' });
  const nextCode = (i: number): string => {
    for (let k = i + 1; k < mlines.length; k++) if (mlines[k].trim()) return mlines[k].trim();
    return '}';
  };
  mlines.forEach((l, i) => {
    const t = l.trimEnd();
    const s = t.trim();
    if (!s || /[;{}(,:=+\-*/&|?.<>\[]$/.test(s) || /^(\[|#|\/\/|case\b|default\b|else\b|do\b|try\b|finally\b|get\b|set\b)/.test(s)) return;
    const open = (t.match(/\(/g) ?? []).length - (t.match(/\)/g) ?? []).length;
    if (open !== 0 || /=>$/.test(s) || /^(if|for|foreach|while|switch|catch|lock|using|namespace|public|private|protected|internal|static|class|struct|record|enum|interface|abstract|sealed|partial|async|override|virtual|readonly|const)\b/.test(s) && !/=\s*[^=]/.test(s)) return;
    const stmt = /^(return|var|throw|await|break|continue)\b/.test(s) || /^[\p{L}\p{N}_.<>\[\]?]+\s+[\p{L}_][\p{L}\p{N}_]*\s*=[^=>]/u.test(s) || /^[\p{L}\p{N}_.]+\s*\(.*\)$/u.test(s);
    if (stmt && !/^[.?:+\-&|]|^\{/.test(nextCode(i))) out.push({ range: rangeOf(starts, starts[i] + t.length, starts[i] + t.length), severity: 1, code: 'CS1002', message: '; expected', source: 'demo' });
  });
  for (const u of unusedUsings(text, all)) out.push({ range: { start: { line: u.line, character: 0 }, end: { line: u.line, character: lines[u.line].length } }, severity: 4, code: 'CS8019', message: `Unnecessary using directive 'using ${u.ns};'`, source: 'demo', tags: [1] });
  lines.forEach((l, i) => {
    const m = /\/\/\s*(TODO\b.*)/.exec(l);
    if (m) out.push({ range: { start: { line: i, character: m.index + m[0].indexOf('TODO') }, end: { line: i, character: l.length } }, severity: 4, code: 'TODO', message: m[1], source: 'demo' });
  });
  return out;
}

// ---------- formatting / folding ----------
export function formatLineEdits(text: string, indent: string): { line: number; from: number; to: number; text: string }[] {
  const { masked } = lex(text);
  const lines = splitLines(text);
  const ml = splitLines(masked);
  const edits: { line: number; from: number; to: number; text: string }[] = [];
  let depth = 0;
  let paren = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const m = ml[i];
    const insideComment = m.trim() === '' && raw.trim() !== '';
    const lead = /^\s*/.exec(raw)?.[0].length ?? 0;
    if (raw.trim() !== '') {
      const t = m.trim();
      const dedent = /^[}\])]/.test(t) ? 1 : 0;
      const want = insideComment && /^\s*(\*|\/\*)/.test(raw) ? indent.repeat(Math.max(0, depth)) + (raw.trim().startsWith('*') ? ' ' : '') : indent.repeat(Math.max(0, depth - dedent) + (paren > 0 && !dedent ? 1 : 0));
      if (raw.slice(0, lead) !== want && !(raw.trim().startsWith('#'))) edits.push({ line: i, from: 0, to: lead, text: want });
      const trail = raw.length - raw.trimEnd().length;
      if (trail > 0) edits.push({ line: i, from: raw.length - trail, to: raw.length, text: '' });
    }
    for (const ch of m) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      else if (ch === '(') paren++;
      else if (ch === ')') paren--;
    }
  }
  return edits;
}

export function foldingRanges(text: string): { startLine: number; endLine: number; kind?: string }[] {
  const { masked } = lex(text);
  const ml = splitLines(masked);
  const lines = splitLines(text);
  const out: { startLine: number; endLine: number; kind?: string }[] = [];
  const stack: number[] = [];
  ml.forEach((l, i) => {
    for (const ch of l) {
      if (ch === '{') stack.push(i);
      else if (ch === '}') {
        const s = stack.pop();
        if (s !== undefined && i - 1 > s - (ml[s].trim() === '{' ? 1 : 0)) out.push({ startLine: ml[s].trim() === '{' && s > 0 ? s - 1 : s, endLine: i - 1 });
      }
    }
  });
  const runs = (re: RegExp, kind: string): void => {
    for (let i = 0; i < lines.length; i++) {
      if (!re.test(lines[i])) continue;
      let j = i;
      while (j + 1 < lines.length && re.test(lines[j + 1])) j++;
      if (j > i) out.push({ startLine: i, endLine: j, kind });
      i = j;
    }
  };
  runs(/^\s*using\s/, 'imports');
  runs(/^\s*\/\/\//, 'comment');
  const regions: number[] = [];
  lines.forEach((l, i) => {
    if (/^\s*#region\b/.test(l)) regions.push(i);
    else if (/^\s*#endregion\b/.test(l) && regions.length) out.push({ startLine: regions.pop() as number, endLine: i, kind: 'region' });
  });
  return out;
}

/** Base types of a declaration header: `class A<T> : B, IC<T> where T : new()` → `['B', 'IC']` (generic args and namespaces stripped). */
export function baseTypeNames(header: string, name: string): string[] {
  const at = header.indexOf(name);
  let rest = at >= 0 ? header.slice(at + name.length) : header;
  rest = rest.replace(/\bwhere\b[\s\S]*$/, '').replace(/\{[\s\S]*$/, '');
  let depth = 0;
  let out = '';
  for (const ch of rest) {
    if (ch === '<' || ch === '(') depth++;
    if (ch === '>' || ch === ')') depth--;
    else if (depth === 0) out += ch;
  }
  const colon = out.indexOf(':');
  if (colon < 0) return [];
  return out
    .slice(colon + 1)
    .split(',')
    .map((t) => t.trim().split('.').pop() ?? '')
    .filter((t) => t.length > 0 && /^[\p{L}_]/u.test(t));
}
