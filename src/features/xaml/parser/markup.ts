import type { Range } from './types';

export interface MarkupArg {
  /** Text of the argument (quotes removed for quoted strings). */
  text: string;
  range: Range;
  quoted: boolean;
  nested: MarkupExtension | null;
}

export interface MarkupParam {
  name: string;
  nameRange: Range;
  /** Offset of `=` or -1 when the parameter has no `=` yet. */
  equalsOffset: number;
  value: MarkupArg | null;
}

export interface MarkupExtension {
  /** Name as written (`Binding`, `x:Static`). */
  name: string;
  nameRange: Range;
  /** From `{` to `}` (or to the end of the input when not closed). */
  range: Range;
  positional: MarkupArg[];
  named: MarkupParam[];
  /** Directly nested extensions, in source order. */
  nested: MarkupExtension[];
  closed: boolean;
  /** The attribute text this tree was parsed from and the absolute offset of its first character. */
  source: string;
  base: number;
}

export type MarkupContextKind = 'name' | 'paramName' | 'paramValue' | 'positional' | 'none';

export interface MarkupContext {
  kind: MarkupContextKind;
  ext: MarkupExtension;
  param?: MarkupParam;
  /** Text typed so far for the token under the caret. */
  prefix: string;
  /** Absolute range covering the typed token (end = caret). */
  replace: Range;
  /** Index of the positional argument (kind `positional`) or the count so far (kind `paramName`). */
  argIndex: number;
  /** True when a bare positional argument is still valid here (`{Binding |`). */
  positionalAllowed: boolean;
}

const isWsCh = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\u00a0';

/** `{}` at the very start escapes the value: it is literal text, not a markup extension. */
export function isEscapedMarkup(raw: string): boolean {
  return raw.startsWith('{}');
}

/** True if the attribute text is a markup extension (starts with `{` and is not the `{}` escape). */
export function isMarkupValue(raw: string): boolean {
  return raw.charCodeAt(0) === 123 && !isEscapedMarkup(raw);
}

interface Cursor {
  src: string;
  base: number;
}

function skipWs(src: string, i: number): number {
  while (i < src.length && isWsCh(src[i])) i++;
  return i;
}

function readQuoted(src: string, i: number): { end: number; text: string; closed: boolean } {
  const q = src[i];
  let j = i + 1;
  let text = '';
  while (j < src.length) {
    const c = src[j];
    if (c === '\\' && j + 1 < src.length) {
      text += src[j + 1];
      j += 2;
      continue;
    }
    if (c === q) return { end: j + 1, text, closed: true };
    text += c;
    j++;
  }
  return { end: j, text, closed: false };
}

/** Reads a bare token up to a separator. `stopAtEquals` is used for names (positional vs. named detection). */
function readBare(src: string, i: number, stopAtEquals: boolean): number {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\' && j + 1 < src.length) {
      j += 2;
      continue;
    }
    if (depth === 0 && (c === ',' || c === '}' || (stopAtEquals && c === '='))) break;
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    j++;
  }
  return j;
}

function parseExt(cur: Cursor, pos: number): { ext: MarkupExtension; end: number } {
  const { src, base } = cur;
  let i = pos + 1;
  i = skipWs(src, i);
  const ns = i;
  while (i < src.length && !isWsCh(src[i]) && src[i] !== '}' && src[i] !== ',' && src[i] !== '=' && src[i] !== '{') i++;
  const ext: MarkupExtension = {
    name: src.slice(ns, i),
    nameRange: { start: base + ns, end: base + i },
    range: { start: base + pos, end: base + i },
    positional: [],
    named: [],
    nested: [],
    closed: false,
    source: src,
    base,
  };
  const readValueArg = (at: number): { arg: MarkupArg; end: number } => {
    const c = src[at];
    if (c === '{' && src[at + 1] !== '}') {
      const r = parseExt(cur, at);
      ext.nested.push(r.ext);
      return { arg: { text: src.slice(at, r.end), range: { start: base + at, end: base + r.end }, quoted: false, nested: r.ext }, end: r.end };
    }
    if (c === '"' || c === "'") {
      const q = readQuoted(src, at);
      return { arg: { text: q.text, range: { start: base + at, end: base + q.end }, quoted: true, nested: null }, end: q.end };
    }
    let from = at;
    if (src.startsWith('{}', at)) from = at + 2; // escape marker inside a value
    const e = readBare(src, from, false);
    let te = e;
    while (te > at && isWsCh(src[te - 1])) te--;
    return { arg: { text: src.slice(at, te), range: { start: base + at, end: base + te }, quoted: false, nested: null }, end: e };
  };

  for (;;) {
    i = skipWs(src, i);
    if (i >= src.length) break;
    const c = src[i];
    if (c === '}') {
      ext.closed = true;
      i++;
      break;
    }
    if (c === ',') {
      i++;
      continue;
    }
    if (c === '{' || c === '"' || c === "'") {
      const r = readValueArg(i);
      ext.positional.push(r.arg);
      i = r.end;
      continue;
    }
    const tokStart = i;
    const tokEnd = readBare(src, i, true);
    let te = tokEnd;
    while (te > tokStart && isWsCh(src[te - 1])) te--;
    const after = skipWs(src, tokEnd);
    if (src[after] === '=' && tokEnd < src.length) {
      const eq = after;
      const vs = skipWs(src, eq + 1);
      const param: MarkupParam = { name: src.slice(tokStart, te), nameRange: { start: base + tokStart, end: base + te }, equalsOffset: base + eq, value: null };
      if (vs < src.length && src[vs] !== ',' && src[vs] !== '}') {
        const r = readValueArg(vs);
        param.value = r.arg;
        i = r.end;
      } else i = vs;
      ext.named.push(param);
    } else if (te > tokStart) {
      ext.positional.push({ text: src.slice(tokStart, te), range: { start: base + tokStart, end: base + te }, quoted: false, nested: null });
      i = tokEnd;
    } else i = tokEnd + 1; // stray '=' etc.
  }
  ext.range = { start: base + pos, end: base + i };
  return { ext, end: i };
}

/**
 * Parses an attribute value that starts with `{`. `raw` is the (undecoded) text between the quotes and `base` the
 * absolute offset of its first character. Incomplete input (`{Binding Path=`) still yields a node with `closed = false`.
 */
export function parseMarkup(raw: string, base = 0): MarkupExtension | null {
  if (!isMarkupValue(raw)) return null;
  return parseExt({ src: raw, base }, 0).ext;
}

function lastNonWs(src: string): string {
  for (let i = src.length - 1; i >= 0; i--) if (!isWsCh(src[i])) return src[i];
  return '';
}

/** Cursor context inside a markup extension, derived by parsing the text up to the caret (so partial input works). */
export function contextAt(root: MarkupExtension, offset: number): MarkupContext | null {
  const rel = offset - root.base;
  if (rel <= 0 || rel > root.source.length) return null;
  const head = root.source.slice(0, rel);
  const trunc = parseMarkup(head, root.base);
  if (!trunc) return null;
  let cur: MarkupExtension = trunc;
  for (;;) {
    const inner = cur.nested.length ? cur.nested[cur.nested.length - 1] : null;
    if (inner && !inner.closed && inner.range.end === offset) cur = inner;
    else break;
  }
  const none = (): MarkupContext => ({ kind: 'none', ext: cur, prefix: '', replace: { start: offset, end: offset }, argIndex: 0, positionalAllowed: false });
  if (cur.closed) return none();
  const curHead = head.slice(cur.range.start - root.base);
  const last = lastNonWs(curHead);
  const hasItems = cur.positional.length + cur.named.length > 0;
  if (offset <= cur.nameRange.end && !isWsCh(head[rel - 1] ?? '')) {
    return { kind: 'name', ext: cur, prefix: cur.name, replace: { start: cur.nameRange.start, end: offset }, argIndex: 0, positionalAllowed: false };
  }
  const empty: Range = { start: offset, end: offset };
  if (!hasItems) return { kind: 'paramName', ext: cur, prefix: '', replace: empty, argIndex: 0, positionalAllowed: true };
  const lastNamed = cur.named.length ? cur.named[cur.named.length - 1] : null;
  const lastPos = cur.positional.length ? cur.positional[cur.positional.length - 1] : null;
  const namedEnd = lastNamed ? Math.max(lastNamed.value?.range.end ?? 0, lastNamed.equalsOffset + 1, lastNamed.nameRange.end) : -1;
  const posEnd = lastPos ? lastPos.range.end : -1;
  if (last === ',') return { kind: 'paramName', ext: cur, prefix: '', replace: empty, argIndex: cur.positional.length + cur.named.length, positionalAllowed: cur.named.length === 0 };
  if (last === '=' && lastNamed) return { kind: 'paramValue', ext: cur, param: lastNamed, prefix: '', replace: empty, argIndex: 0, positionalAllowed: false };
  if (lastNamed && namedEnd >= posEnd) {
    const v = lastNamed.value;
    if (v && v.range.end === offset && !(v.nested && v.nested.closed) && !(v.quoted && v.text !== '' && head.endsWith(head[v.range.start - root.base]) && v.range.end - v.range.start > 1)) {
      return { kind: 'paramValue', ext: cur, param: lastNamed, prefix: v.text, replace: { start: v.range.start, end: offset }, argIndex: 0, positionalAllowed: false };
    }
    if (!v && lastNamed.equalsOffset < 0 && lastNamed.nameRange.end === offset) {
      return { kind: 'paramName', ext: cur, param: lastNamed, prefix: lastNamed.name, replace: { start: lastNamed.nameRange.start, end: offset }, argIndex: cur.positional.length + cur.named.length - 1, positionalAllowed: cur.named.length === 1 };
    }
    return none();
  }
  if (lastPos && posEnd === offset && !lastPos.nested && !lastPos.quoted) {
    const named = cur.named.length > 0; // a positional argument cannot follow a named one: it is a parameter name being typed
    return { kind: named ? 'paramName' : 'positional', ext: cur, prefix: lastPos.text, replace: { start: lastPos.range.start, end: offset }, argIndex: cur.positional.length - 1, positionalAllowed: !named };
  }
  return none();
}

export interface MarkupHit {
  ext: MarkupExtension;
  part: 'name' | 'paramName' | 'paramValue' | 'positional' | 'other';
  param?: MarkupParam;
  arg?: MarkupArg;
}

/** Hit-test on a fully parsed tree (hover, semantic tokens); descends into nested extensions. */
export function markupHitAt(ext: MarkupExtension, offset: number): MarkupHit | null {
  if (offset < ext.range.start || offset > ext.range.end) return null;
  for (const n of ext.nested) {
    const h = markupHitAt(n, offset);
    if (h) return h;
  }
  if (offset >= ext.nameRange.start && offset <= ext.nameRange.end) return { ext, part: 'name' };
  for (const p of ext.named) {
    if (offset >= p.nameRange.start && offset <= p.nameRange.end) return { ext, part: 'paramName', param: p };
    if (p.value && offset >= p.value.range.start && offset <= p.value.range.end) return { ext, part: 'paramValue', param: p, arg: p.value };
  }
  for (const a of ext.positional) if (offset >= a.range.start && offset <= a.range.end) return { ext, part: 'positional', arg: a };
  return { ext, part: 'other' };
}
