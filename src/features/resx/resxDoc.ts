/**
 * Range-preserving .resx scanner. The text is never re-serialised: every entry remembers the offsets of its
 * name attribute, <value> and <comment> inner text, so an edit touches only those bytes (header block, schema,
 * comments, ordering, BOM and EOL stay identical).
 */
export interface ResxEntry {
  name: string;
  value: string;
  comment: string;
  type: string;
  mimetype: string;
  /** Plain string entry (no type / mimetype, or System.String). Everything else is shown read-only. */
  isString: boolean;
  /** Whole `<data …>…</data>` element. */
  start: number;
  end: number;
  nameStart: number;
  nameEnd: number;
  hasValue: boolean;
  valueStart: number;
  valueEnd: number;
  hasComment: boolean;
  commentStart: number;
  commentEnd: number;
  preserve: boolean;
}

export interface ResxDoc {
  text: string;
  entries: ResxEntry[];
  eol: '\n' | '\r\n';
  /** One indentation unit (first <data> line indentation, default two spaces). */
  indent: string;
  /** Offset of `</root>`; -1 when the file is not a resx document. */
  rootClose: number;
  ok: boolean;
  error?: string;
}

const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function unescapeXml(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (m, g: string) => {
    if (g[0] !== '#') return NAMED[g] ?? m;
    const code = g[1] === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
    try { return String.fromCodePoint(code); } catch { return m; }
  });
}

export const escapeXml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escapeAttr = (s: string): string => escapeXml(s).replace(/"/g, '&quot;');

function decodeInner(raw: string): string {
  const m = /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(raw);
  return (m ? m[1] : unescapeXml(raw)).replace(/\r\n?/g, '\n');
}

export function detectEol(text: string): '\n' | '\r\n' {
  let crlf = 0;
  let lf = 0;
  for (let i = text.indexOf('\n'); i >= 0 && crlf + lf < 200; i = text.indexOf('\n', i + 1)) {
    if (text[i - 1] === '\r') crlf++;
    else lf++;
  }
  return crlf >= lf && crlf > 0 ? '\r\n' : crlf === 0 && lf === 0 ? '\r\n' : '\n';
}

export function parseResx(text: string): ResxDoc {
  const eol = detectEol(text);
  const mk = text.replace(/<!--[\s\S]*?-->/g, (m) => ' '.repeat(m.length));
  const rootClose = mk.lastIndexOf('</root>');
  if (rootClose < 0 || !/<root[\s>]/.test(mk)) return { text, entries: [], eol, indent: '  ', rootClose: -1, ok: false, error: 'Not a .resx document (no <root> element).' };
  const entries: ResxEntry[] = [];
  const re = /<data\b([^>]*)>/g;
  let indent = '';
  for (let m = re.exec(mk); m; m = re.exec(mk)) {
    const attrs = m[1];
    const selfClose = attrs.trimEnd().endsWith('/');
    const base = m.index + 5;
    const openEnd = m.index + m[0].length;
    const nm = /\bname\s*=\s*(["'])/.exec(attrs);
    if (!nm) continue;
    const nameStart = base + nm.index + nm[0].length;
    const nameEnd = text.indexOf(nm[1], nameStart);
    if (nameEnd < 0) continue;
    const closeIdx = selfClose ? openEnd : mk.indexOf('</data>', openEnd);
    if (closeIdx < 0) continue;
    const end = selfClose ? openEnd : closeIdx + 7;
    const body = mk.slice(openEnd, closeIdx);
    const type = /\btype\s*=\s*"([^"]*)"/.exec(attrs)?.[1] ?? '';
    const mimetype = /\bmimetype\s*=\s*"([^"]*)"/.exec(attrs)?.[1] ?? '';
    const e: ResxEntry = {
      name: unescapeXml(text.slice(nameStart, nameEnd)), value: '', comment: '', type, mimetype,
      isString: (!type || /^System\.String\b/.test(type)) && !mimetype,
      start: m.index, end, nameStart, nameEnd, hasValue: false, valueStart: -1, valueEnd: -1, hasComment: false, commentStart: -1, commentEnd: -1,
      preserve: /xml:space\s*=\s*"preserve"/.test(attrs),
    };
    const inner = (tag: string): { s: number; e: number } | null => {
      const o = new RegExp(`<${tag}(?:\\s[^>]*)?>`).exec(body);
      if (!o) return null;
      const s = openEnd + o.index + o[0].length;
      const c = mk.indexOf(`</${tag}>`, s);
      return c < 0 ? null : { s, e: c };
    };
    const v = inner('value');
    if (v) { e.hasValue = true; e.valueStart = v.s; e.valueEnd = v.e; e.value = decodeInner(text.slice(v.s, v.e)); }
    const c = inner('comment');
    if (c) { e.hasComment = true; e.commentStart = c.s; e.commentEnd = c.e; e.comment = decodeInner(text.slice(c.s, c.e)); }
    if (!indent) {
      const ls = text.lastIndexOf('\n', m.index) + 1;
      const lead = text.slice(ls, m.index);
      if (/^[ \t]*$/.test(lead)) indent = lead;
    }
    entries.push(e);
    re.lastIndex = Math.max(re.lastIndex, end);
  }
  return { text, entries, eol, indent: indent || '  ', rootClose, ok: true };
}

export const findEntry = (doc: ResxDoc, name: string): ResxEntry | undefined => doc.entries.find((e) => e.name === name);

/** Text before the first <data> element: BOM, XML declaration, comment, schema and resheaders. */
export function headerOf(doc: ResxDoc): string {
  const first = doc.entries[0];
  const cut = first ? doc.text.lastIndexOf('\n', first.start) + 1 : doc.text.lastIndexOf('\n', doc.rootClose) + 1;
  return doc.text.slice(0, Math.max(0, cut));
}
