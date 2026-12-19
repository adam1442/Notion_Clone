/**
 * Tolerant, range-preserving XML scanner for MSBuild files. The DOMParser used by the project loader loses source
 * positions, so every minimal-diff edit and every IntelliSense feature is built on this scanner instead. It never
 * throws: malformed input yields a best-effort tree plus a list of issues.
 */

export interface XAttr {
  name: string;
  value: string;
  /** Range of the whole `name="value"` text. */
  start: number;
  end: number;
  /** Range of the raw value (between the quotes). */
  valueStart: number;
  valueEnd: number;
  quote: string;
}

export type XType = 'element' | 'comment' | 'text' | 'cdata' | 'pi' | 'doctype';

export interface XNode {
  type: XType;
  start: number;
  /** Exclusive end of the whole node (after the closing tag / `/>`). */
  end: number;
  name: string;
  lname: string;
  attrs: XAttr[];
  /** End of the element name inside the start tag. */
  nameEnd: number;
  /** End of the last attribute (or of the name) — where new attributes are inserted. */
  attrsEnd: number;
  /** Index just after the `>` of the start tag. */
  openEnd: number;
  selfClosing: boolean;
  /** Index of `</` of the end tag, -1 when self-closing or never closed. */
  closeStart: number;
  closed: boolean;
  children: XNode[];
  parent?: XNode;
}

export interface XmlIssue { message: string; start: number; end: number }
export interface XmlScan { top: XNode[]; root?: XNode; issues: XmlIssue[] }

const ENT: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function decodeXml(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (m, g: string) => {
    if (g[0] === '#') {
      const cp = g[1] === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
    }
    return ENT[g] ?? m;
  });
}

export const encodeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const encodeAttr = (s: string): string => encodeText(s).replace(/"/g, '&quot;');

const isWs = (c: string | undefined): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';

function mk(type: XType, start: number, end: number): XNode {
  return { type, start, end, name: '', lname: '', attrs: [], nameEnd: start, attrsEnd: start, openEnd: end, selfClosing: false, closeStart: -1, closed: true, children: [] };
}

export function scanXml(text: string): XmlScan {
  const issues: XmlIssue[] = [];
  const top: XNode[] = [];
  const stack: XNode[] = [];
  const n = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const add = (node: XNode): void => {
    const p = stack[stack.length - 1];
    if (p) { node.parent = p; p.children.push(node); } else top.push(node);
  };
  const raw = (type: XType, open: string, close: string, what: string): void => {
    const j = text.indexOf(close, i + open.length);
    if (j < 0) { issues.push({ message: `Unterminated ${what}`, start: i, end: n }); add(mk(type, i, n)); i = n; return; }
    add(mk(type, i, j + close.length));
    i = j + close.length;
  };

  while (i < n) {
    if (text[i] !== '<') {
      const j = text.indexOf('<', i);
      const e = j < 0 ? n : j;
      add(mk('text', i, e));
      i = e;
      continue;
    }
    if (text.startsWith('<!--', i)) { raw('comment', '<!--', '-->', 'comment'); continue; }
    if (text.startsWith('<![CDATA[', i)) { raw('cdata', '<![CDATA[', ']]>', 'CDATA section'); continue; }
    if (text.startsWith('<?', i)) { raw('pi', '<?', '?>', 'processing instruction'); continue; }
    if (text.startsWith('<!', i)) { raw('doctype', '<!', '>', 'declaration'); continue; }
    if (text[i + 1] === '/') {
      const j = text.indexOf('>', i);
      const name = text.slice(i + 2, j < 0 ? n : j).trim();
      let idx = stack.length - 1;
      while (idx >= 0 && stack[idx].name !== name) idx--;
      if (idx < 0) {
        issues.push({ message: `Unexpected closing tag </${name}>`, start: i, end: j < 0 ? n : j + 1 });
      } else {
        for (let k = stack.length - 1; k > idx; k--) {
          const u = stack[k];
          u.closed = false;
          u.end = i;
          issues.push({ message: `Element <${u.name}> is not closed`, start: u.start, end: u.openEnd });
        }
        const el = stack[idx];
        el.closeStart = i;
        el.end = j < 0 ? n : j + 1;
        stack.length = idx;
      }
      i = j < 0 ? n : j + 1;
      continue;
    }
    // start tag
    let j = i + 1;
    while (j < n && !isWs(text[j]) && text[j] !== '/' && text[j] !== '>') j++;
    const name = text.slice(i + 1, j);
    if (!name) {
      issues.push({ message: 'Invalid "<"', start: i, end: i + 1 });
      add(mk('text', i, i + 1));
      i++;
      continue;
    }
    const el = mk('element', i, i);
    el.name = name;
    el.lname = name.toLowerCase();
    el.nameEnd = j;
    el.attrsEnd = j;
    let ended = false;
    while (j < n) {
      while (j < n && isWs(text[j])) j++;
      if (j >= n) break;
      if (text[j] === '>') { j++; ended = true; break; }
      if (text.startsWith('/>', j)) { el.selfClosing = true; j += 2; ended = true; break; }
      const as = j;
      while (j < n && !isWs(text[j]) && text[j] !== '=' && text[j] !== '>' && !text.startsWith('/>', j)) j++;
      if (j === as) { j++; continue; }
      const an = text.slice(as, j);
      let k = j;
      while (k < n && isWs(text[k])) k++;
      if (text[k] === '=') {
        k++;
        while (k < n && isWs(text[k])) k++;
        const q = text[k];
        if (q === '"' || q === "'") {
          let ve = text.indexOf(q, k + 1);
          if (ve < 0) { issues.push({ message: `Unterminated attribute value of "${an}"`, start: as, end: n }); ve = n; }
          el.attrs.push({ name: an, value: decodeXml(text.slice(k + 1, ve)), start: as, end: Math.min(ve + 1, n), valueStart: k + 1, valueEnd: ve, quote: q });
          j = Math.min(ve + 1, n);
        } else {
          const vs = k;
          while (k < n && !isWs(text[k]) && text[k] !== '>' && !text.startsWith('/>', k)) k++;
          issues.push({ message: `Attribute "${an}" value must be quoted`, start: as, end: k });
          el.attrs.push({ name: an, value: text.slice(vs, k), start: as, end: k, valueStart: vs, valueEnd: k, quote: '' });
          j = k;
        }
      } else {
        issues.push({ message: `Attribute "${an}" has no value`, start: as, end: j });
        el.attrs.push({ name: an, value: '', start: as, end: j, valueStart: j, valueEnd: j, quote: '' });
      }
      el.attrsEnd = j;
    }
    if (!ended) issues.push({ message: `Start tag <${name}> is not terminated`, start: i, end: n });
    el.openEnd = j;
    el.end = j;
    add(el);
    if (!el.selfClosing && ended) stack.push(el);
    else if (!ended) el.closed = false;
    i = j;
  }
  for (const u of stack) {
    u.closed = false;
    u.end = n;
    issues.push({ message: `Element <${u.name}> is not closed`, start: u.start, end: u.openEnd });
  }
  const root = top.find((x) => x.type === 'element');
  return { top, root, issues };
}

export const elementChildren = (el: XNode, name?: string): XNode[] => {
  const want = name?.toLowerCase();
  return el.children.filter((c) => c.type === 'element' && (!want || c.lname === want));
};

export const attrOf = (el: XNode, name: string): XAttr | undefined => {
  const want = name.toLowerCase();
  return el.attrs.find((a) => a.name.toLowerCase() === want);
};

/** Decoded text of an element (CDATA unwrapped, trimmed). */
export function innerText(text: string, el: XNode): string {
  if (el.selfClosing || el.closeStart < 0) return '';
  let s = text.slice(el.openEnd, el.closeStart);
  const m = /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(s);
  s = m ? m[1] : decodeXml(s);
  return s.trim();
}

/** Deepest element whose start tag or content contains `offset`. */
export function elementAt(scan: XmlScan, offset: number): XNode | undefined {
  let found: XNode | undefined;
  const walk = (list: XNode[]): void => {
    for (const c of list) {
      if (c.type !== 'element' || offset < c.start || offset > c.end) continue;
      found = c;
      walk(c.children);
      return;
    }
  };
  walk(scan.top);
  return found;
}

export const pathOf = (el: XNode): string[] => {
  const out: string[] = [];
  for (let c: XNode | undefined = el; c; c = c.parent) out.unshift(c.name);
  return out;
};
