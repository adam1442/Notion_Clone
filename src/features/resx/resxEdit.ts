import { escapeAttr, escapeXml, findEntry, headerOf, parseResx, type ResxDoc } from './resxDoc';

/** Pure text → text edits. Every function reparses its input, so a batch is just a fold over the text. */
export type InsertOrder = 'alphabetical' | 'file';

const toEol = (s: string, eol: string): string => s.replace(/\r?\n/g, eol);
const lineStart = (text: string, at: number): number => text.lastIndexOf('\n', at - 1) + 1;
const cmp = (a: string, b: string): number => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

export function setValue(text: string, name: string, value: string): string {
  const d = parseResx(text);
  const e = findEntry(d, name);
  if (!d.ok || !e || !e.isString || !e.hasValue) return text;
  let out = text.slice(0, e.valueStart) + toEol(escapeXml(value), d.eol) + text.slice(e.valueEnd);
  if (!e.preserve && /^\s|\s$/.test(value)) out = out.slice(0, e.nameEnd + 1) + ' xml:space="preserve"' + out.slice(e.nameEnd + 1);
  return out;
}

export function setComment(text: string, name: string, comment: string): string {
  const d = parseResx(text);
  const e = findEntry(d, name);
  if (!d.ok || !e || e.comment === comment) return text;
  if (e.hasComment) {
    if (comment) return text.slice(0, e.commentStart) + toEol(escapeXml(comment), d.eol) + text.slice(e.commentEnd);
    const tag = text.lastIndexOf('<comment', e.commentStart);
    const ls = lineStart(text, tag);
    const own = /^[ \t]*$/.test(text.slice(ls, tag));
    const closeEnd = text.indexOf('</comment>', e.commentEnd) + '</comment>'.length;
    const nl = own ? text.slice(closeEnd).match(/^[ \t]*\r?\n/) : null;
    return text.slice(0, own ? ls : tag) + text.slice(closeEnd + (nl ? nl[0].length : 0));
  }
  if (!comment || e.end - e.start < 8 || !text.startsWith('</data>', e.end - 7)) return text;
  const close = e.end - 7;
  const ls = lineStart(text, close);
  const pad = /^[ \t]*$/.test(text.slice(ls, close)) ? ls : close;
  return text.slice(0, pad) + `${d.indent}${d.indent}<comment>${toEol(escapeXml(comment), d.eol)}</comment>${d.eol}` + text.slice(pad);
}

export function newEntryXml(d: ResxDoc, name: string, value: string, comment: string): string {
  const i = d.indent;
  const e = d.eol;
  const c = comment ? `${i}${i}<comment>${toEol(escapeXml(comment), e)}</comment>${e}` : '';
  return `${i}<data name="${escapeAttr(name)}" xml:space="preserve">${e}${i}${i}<value>${toEol(escapeXml(value), e)}</value>${e}${c}${i}</data>${e}`;
}

export function addEntry(text: string, name: string, value: string, comment: string, order: InsertOrder = 'alphabetical'): string {
  const d = parseResx(text);
  if (!d.ok || findEntry(d, name)) return text;
  const xml = newEntryXml(d, name, value, comment);
  let at = lineStart(text, d.rootClose);
  if (!/^[ \t]*$/.test(text.slice(at, d.rootClose))) {
    // `</root>` shares a line with content: break the line first.
    return text.slice(0, d.rootClose) + d.eol + xml + text.slice(d.rootClose);
  }
  if (order === 'alphabetical') {
    const strings = d.entries.filter((e) => e.isString);
    let prev: (typeof strings)[number] | undefined;
    for (const e of strings) if (cmp(e.name, name) <= 0) prev = e;
    if (prev) {
      const after = text.indexOf('\n', prev.end);
      at = after < 0 ? at : after + 1;
    } else if (strings[0]) at = lineStart(text, strings[0].start);
  }
  return text.slice(0, at) + xml + text.slice(at);
}

export function removeEntry(text: string, name: string): string {
  const d = parseResx(text);
  const e = findEntry(d, name);
  if (!d.ok || !e) return text;
  const ls = lineStart(text, e.start);
  const s = /^[ \t]*$/.test(text.slice(ls, e.start)) ? ls : e.start;
  const nl = text.slice(e.end).match(/^[ \t]*\r?\n/);
  return text.slice(0, s) + text.slice(e.end + (nl && s === ls ? nl[0].length : 0));
}

export function renameEntry(text: string, oldName: string, newName: string): string {
  const d = parseResx(text);
  const e = findEntry(d, oldName);
  if (!d.ok || !e || findEntry(d, newName)) return text;
  return text.slice(0, e.nameStart) + escapeAttr(newName) + text.slice(e.nameEnd);
}

/** Skeleton for a new culture file: the neutral file's header block verbatim + `</root>`. */
export function cultureSkeleton(neutralText: string): string {
  const d = parseResx(neutralText);
  const head = d.ok ? headerOf(d) : '';
  return `${head}${head && !head.endsWith('\n') ? d.eol : ''}</root>${d.eol}`;
}
