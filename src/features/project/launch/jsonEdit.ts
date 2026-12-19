/**
 * Tiny tolerant JSON-with-comments scanner and minimal-diff editor (launchSettings.json, global.json).
 * Ranges are kept so edits touch only the changed property; comments, trailing commas, indentation and EOL survive.
 */
import { detectEol, lineIndent, lineStart } from '../msbuildxml/format';

export type JKind = 'object' | 'array' | 'string' | 'number' | 'literal' | 'error';
export interface JProp { key: string; keyStart: number; keyEnd: number; start: number; end: number; value: JNode }
export interface JNode {
  kind: JKind;
  start: number;
  end: number;
  props: JProp[];
  items: JNode[];
  value?: unknown;
  closed: boolean;
}
export interface JScan { root?: JNode; errors: { message: string; start: number; end: number }[] }

export function scanJson(text: string): JScan {
  const errors: JScan['errors'] = [];
  const n = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const mk = (kind: JKind, start: number): JNode => ({ kind, start, end: start, props: [], items: [], closed: true });
  const skip = (): void => {
    while (i < n) {
      const c = text[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') i++;
      else if (c === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; }
      else if (c === '/' && text[i + 1] === '*') { const j = text.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; }
      else break;
    }
  };
  const str = (): JNode => {
    const s = i++;
    while (i < n && text[i] !== '"' && text[i] !== '\n') { if (text[i] === '\\') i++; i++; }
    const node = mk('string', s);
    if (text[i] === '"') { i++; } else { node.closed = false; errors.push({ message: 'Unterminated string', start: s, end: Math.min(i, n) }); }
    node.end = Math.min(i, n);
    try { node.value = JSON.parse(text.slice(s, node.end)); } catch { node.value = text.slice(s + 1, node.end - (node.closed ? 1 : 0)); }
    return node;
  };
  const val = (): JNode => {
    skip();
    const c = text[i];
    const s = i;
    if (c === '{') {
      const o = mk('object', s);
      i++;
      for (;;) {
        skip();
        if (i >= n) { o.closed = false; errors.push({ message: 'Unclosed object', start: s, end: n }); break; }
        if (text[i] === '}') { i++; break; }
        if (text[i] === ',') { i++; continue; }
        if (text[i] !== '"') { errors.push({ message: 'Property name expected', start: i, end: i + 1 }); i++; continue; }
        const k = str();
        skip();
        if (text[i] === ':') i++; else errors.push({ message: "':' expected", start: i, end: i + 1 });
        const v = val();
        o.props.push({ key: String(k.value ?? ''), keyStart: k.start, keyEnd: k.end, start: k.start, end: v.end, value: v });
        skip();
        if (text[i] !== ',' && text[i] !== '}' && i < n && text[i] !== '"') { errors.push({ message: "',' expected", start: i, end: i + 1 }); i++; }
      }
      o.end = Math.min(i, n);
      return o;
    }
    if (c === '[') {
      const a = mk('array', s);
      i++;
      for (;;) {
        skip();
        if (i >= n) { a.closed = false; errors.push({ message: 'Unclosed array', start: s, end: n }); break; }
        if (text[i] === ']') { i++; break; }
        if (text[i] === ',') { i++; continue; }
        const before = i;
        a.items.push(val());
        if (i === before) i++;
      }
      a.end = Math.min(i, n);
      return a;
    }
    if (c === '"') return str();
    const m = /^(-?\d+(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 40));
    if (m) {
      i += m[0].length;
      const node = mk(/^[-\d]/.test(m[0]) ? 'number' : 'literal', s);
      node.end = i;
      node.value = JSON.parse(m[0]);
      return node;
    }
    const bad = mk('error', s);
    if (i < n) { errors.push({ message: 'Value expected', start: i, end: i + 1 }); i++; }
    bad.end = i;
    return bad;
  };
  skip();
  const root = i < n ? val() : undefined;
  skip();
  if (i < n) errors.push({ message: 'Unexpected content after the root value', start: i, end: n });
  return { root, errors };
}

export function toValue(node: JNode): unknown {
  if (node.kind === 'object') { const o: Record<string, unknown> = {}; for (const p of node.props) o[p.key] = toValue(p.value); return o; }
  if (node.kind === 'array') return node.items.map(toValue);
  return node.value;
}

export function parseJsonc(text: string): unknown {
  const r = scanJson(text);
  return r.root ? toValue(r.root) : undefined;
}

export interface JsonContext {
  path: string[];
  /** 'key' = a property name is being typed/expected, 'value' = after a colon. */
  position: 'key' | 'value' | 'none';
  /** Keys already present in the enclosing object. */
  siblings: string[];
  /** Property whose value contains the offset (value position). */
  key?: string;
  node?: JNode;
}

export function jsonContextAt(text: string, offset: number): JsonContext {
  const scan = scanJson(text);
  const path: string[] = [];
  if (!scan.root) return { path, position: 'none', siblings: [] };
  let node: JNode = scan.root;
  for (let depth = 0; depth < 32; depth++) {
    if (node.kind === 'object') {
      const siblings = node.props.map((p) => p.key);
      if (offset <= node.start || (node.closed && offset >= node.end)) return { path, position: 'none', siblings, node };
      const hit = node.props.find((p) => offset >= p.start && offset <= p.end + (p.value.kind === 'error' ? 1 : 0));
      if (!hit) return { path, position: 'key', siblings, node };
      if (offset <= hit.keyEnd) return { path, position: 'key', siblings: siblings.filter((s) => s !== hit.key), node };
      if (hit.value.kind === 'object' || hit.value.kind === 'array') {
        if (offset > hit.value.start && (offset < hit.value.end || !hit.value.closed)) { path.push(hit.key); node = hit.value; continue; }
      }
      return { path, position: 'value', siblings, key: hit.key, node: hit.value };
    }
    if (node.kind === 'array') {
      const it = node.items.find((x) => offset >= x.start && offset <= x.end);
      if (it && (it.kind === 'object' || it.kind === 'array')) { path.push('[]'); node = it; continue; }
      return { path: [...path, '[]'], position: 'value', siblings: [], node: it };
    }
    break;
  }
  return { path, position: 'none', siblings: [] };
}

// ───────────────────────────── editing

interface Edit { start: number; end: number; text: string }
const apply = (text: string, edits: Edit[]): string => [...edits].sort((a, b) => b.start - a.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), text);

function unitOf(text: string, root: JNode | undefined): string {
  const p = root?.props[0];
  if (p) { const ind = lineIndent(text, p.start); if (ind && text.slice(lineStart(text, p.start), p.start) === ind) return ind; }
  return '  ';
}

/** JSON text for `value` whose continuation lines are indented by `indent`. */
function ser(value: unknown, indent: string, unit: string, eol: string): string {
  return JSON.stringify(value, null, unit).split('\n').join(eol + indent);
}

function nextComma(text: string, from: number, limit: number): number {
  let i = from;
  while (i < limit) {
    const c = text[i];
    if (c === ',') return i;
    if (c === '/' && text[i + 1] === '/') { while (i < limit && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { const j = text.indexOf('*/', i + 2); i = j < 0 ? limit : j + 2; continue; }
    if (c !== ' ' && c !== '\t' && c !== '\r' && c !== '\n') return -1;
    i++;
  }
  return -1;
}

function nest(path: string[], value: unknown): unknown {
  return path.reduceRight<unknown>((acc, k) => ({ [k]: acc }), value);
}

function insertProp(text: string, obj: JNode, key: string, value: unknown, unit: string, eol: string): string {
  const baseIndent = lineIndent(text, obj.start);
  const last = obj.props[obj.props.length - 1];
  const indent = last ? lineIndent(text, last.start) : baseIndent + unit;
  const body = `${JSON.stringify(key)}: ${ser(value, indent, unit, eol)}`;
  if (!last) {
    const inner = text.slice(obj.start + 1, obj.closed ? obj.end - 1 : obj.end);
    if (!inner.trim()) return apply(text, [{ start: obj.start + 1, end: obj.start + 1 + inner.length, text: `${eol}${indent}${body}${eol}${baseIndent}` }]);
    return apply(text, [{ start: obj.start + 1, end: obj.start + 1, text: `${eol}${indent}${body},` }]);
  }
  const limit = obj.closed ? obj.end - 1 : obj.end;
  const comma = nextComma(text, last.end, limit);
  const lineEnd = text.indexOf('\n', last.end);
  const rest = text.slice(last.end, lineEnd < 0 ? text.length : lineEnd);
  const hasLineComment = /\/\/|\/\*/.test(rest);
  if (comma >= 0) return apply(text, [{ start: comma + 1, end: comma + 1, text: `${eol}${indent}${body},` }]);
  if (hasLineComment && lineEnd >= 0 && lineEnd < limit) {
    const eolStart = text[lineEnd - 1] === '\r' ? lineEnd - 1 : lineEnd;
    return apply(text, [{ start: last.end, end: last.end, text: ',' }, { start: eolStart, end: eolStart, text: `${eol}${indent}${body}` }]);
  }
  return apply(text, [{ start: last.end, end: last.end, text: `,${eol}${indent}${body}` }]);
}

/** Sets `path` to `value`, creating missing objects. Never rewrites untouched parts. */
export function setJsonProperty(text: string, path: string[], value: unknown): string {
  const eol = detectEol(text);
  const scan = scanJson(text);
  if (!scan.root || scan.root.kind !== 'object') {
    if (text.trim() === '' || !scan.root) return `${JSON.stringify(nest(path, value), null, 2).split('\n').join(eol)}${eol}`;
    return text;
  }
  const unit = unitOf(text, scan.root);
  let obj = scan.root;
  for (let k = 0; k < path.length; k++) {
    const prop = obj.props.find((p) => p.key === path[k]);
    const last = k === path.length - 1;
    if (!prop) return insertProp(text, obj, path[k], nest(path.slice(k + 1), value), unit, eol);
    if (last) {
      const indent = lineIndent(text, prop.start);
      const next = ser(value, indent, unit, eol);
      return text.slice(prop.value.start, prop.value.end) === next ? text : apply(text, [{ start: prop.value.start, end: prop.value.end, text: next }]);
    }
    if (prop.value.kind !== 'object') {
      return apply(text, [{ start: prop.value.start, end: prop.value.end, text: ser(nest(path.slice(k + 1), value), lineIndent(text, prop.start), unit, eol) }]);
    }
    obj = prop.value;
  }
  return text;
}

function findProp(scan: JScan, path: string[]): { prop: JProp; parent: JNode } | undefined {
  let obj = scan.root;
  for (let k = 0; obj && obj.kind === 'object' && k < path.length; k++) {
    const prop = obj.props.find((p) => p.key === path[k]);
    if (!prop) return undefined;
    if (k === path.length - 1) return { prop, parent: obj };
    obj = prop.value;
  }
  return undefined;
}

export function removeJsonProperty(text: string, path: string[]): string {
  const scan = scanJson(text);
  const hit = findProp(scan, path);
  if (!hit) return text;
  const { prop, parent } = hit;
  const limit = parent.closed ? parent.end - 1 : parent.end;
  const idx = parent.props.indexOf(prop);
  const comma = nextComma(text, prop.end, limit);
  const edits: Edit[] = [];
  let end = comma >= 0 ? comma + 1 : prop.end;
  let start = prop.start;
  if (text.slice(lineStart(text, start), start).trim() === '') start = lineStart(text, start);
  const after = /^[ \t]*\r?\n/.exec(text.slice(end));
  if (after && start === lineStart(text, prop.start)) end += after[0].length;
  edits.push({ start, end, text: '' });
  if (comma < 0 && idx > 0) {
    const prev = parent.props[idx - 1];
    const pc = nextComma(text, prev.end, prop.start);
    if (pc >= 0) edits.push({ start: pc, end: pc + 1, text: '' });
  }
  return apply(text, edits);
}

export function renameJsonProperty(text: string, path: string[], newKey: string): string {
  const hit = findProp(scanJson(text), path);
  return hit ? apply(text, [{ start: hit.prop.keyStart, end: hit.prop.keyEnd, text: JSON.stringify(newKey) }]) : text;
}

/** Swaps the value texts of two adjacent properties (reorder); comments and commas stay where they are. */
export function moveJsonProperty(text: string, objPath: string[], key: string, delta: -1 | 1): string {
  const scan = scanJson(text);
  let obj = scan.root;
  for (const k of objPath) obj = obj?.props.find((p) => p.key === k)?.value;
  if (!obj || obj.kind !== 'object') return text;
  const i = obj.props.findIndex((p) => p.key === key);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= obj.props.length) return text;
  const [a, b] = i < j ? [obj.props[i], obj.props[j]] : [obj.props[j], obj.props[i]];
  const ta = text.slice(a.start, a.end);
  const tb = text.slice(b.start, b.end);
  return apply(text, [{ start: a.start, end: a.end, text: tb }, { start: b.start, end: b.end, text: ta }]);
}
