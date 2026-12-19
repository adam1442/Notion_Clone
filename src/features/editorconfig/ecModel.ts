/**
 * Line-based `.editorconfig` model with minimal-diff edits.
 * Every function takes the current text and returns the new text; lines that are not touched stay byte-identical
 * (own line terminators, comments, blank lines, BOM, odd spacing). Nothing is ever re-serialised.
 */
export interface EcEntry { key: string; lkey: string; value: string; line: number }
export interface EcSection {
  glob: string;
  /** Line index of the `[glob]` header. */
  header: number;
  /** First line of the block (header + directly attached comment lines above it). */
  start: number;
  /** Exclusive end of the block (start of the next block). */
  end: number;
  entries: EcEntry[];
  /** Line index of the last entry, or the header when empty. */
  lastLine: number;
}
export interface EcDoc {
  lines: string[];
  eol: '\r\n' | '\n';
  bom: boolean;
  root: { line: number; value: boolean } | null;
  sections: EcSection[];
}

const BOM = '\uFEFF';
const HEADER = /^\s*\[(.*)\]\s*(?:[#;].*)?$/;
const ENTRY = /^\s*([^\s=:#;[][^=:]*?)\s*[=:]\s*(.*)$/;

export const splitLines = (text: string): string[] => (text ? text.split(/(?<=\n)/) : []);
const body = (l: string): string => l.replace(/\r?\n$/, '');
const isComment = (l: string): boolean => /^\s*[#;]/.test(l);
const isBlank = (l: string): boolean => body(l).trim() === '';
const hasTerm = (l: string): boolean => l.endsWith('\n');

export function detectEol(text: string): '\r\n' | '\n' {
  let crlf = 0;
  let lf = 0;
  for (let i = text.indexOf('\n'); i >= 0 && crlf + lf < 400; i = text.indexOf('\n', i + 1)) (text[i - 1] === '\r' ? crlf++ : lf++);
  return crlf > lf ? '\r\n' : '\n';
}

export function cleanValue(raw: string): string {
  return raw.replace(/\s+[#;].*$/, '').trim();
}

export function parseEc(text: string): EcDoc {
  const lines = splitLines(text);
  const doc: EcDoc = { lines, eol: detectEol(text), bom: text.startsWith(BOM), root: null, sections: [] };
  let cur: EcSection | null = null;
  lines.forEach((raw, i) => {
    const l = body(raw);
    if (!l.trim() || isComment(l)) return;
    const h = HEADER.exec(l);
    if (h) {
      let start = i;
      while (start > 0 && isComment(lines[start - 1]) && (!cur || start - 1 > cur.lastLine)) start--;
      cur = { glob: h[1], header: i, start, end: lines.length, entries: [], lastLine: i };
      doc.sections.push(cur);
      return;
    }
    const e = ENTRY.exec(l);
    if (!e) return;
    const entry: EcEntry = { key: e[1].trim(), lkey: e[1].trim().toLowerCase(), value: cleanValue(e[2]), line: i };
    if (cur) {
      cur.entries.push(entry);
      cur.lastLine = i;
    } else if (entry.lkey === 'root') doc.root = { line: i, value: entry.value.toLowerCase() === 'true' };
  });
  doc.sections.forEach((s, k) => { s.end = doc.sections[k + 1]?.start ?? lines.length; });
  return doc;
}

function replaceValue(line: string, value: string): string {
  const term = line.slice(body(line).length);
  const m = /^(\s*[^=:]*[=:]\s*)(.*?)((?:\s+[#;].*)?)$/.exec(body(line));
  return m ? `${m[1]}${value}${m[3]}${term}` : line;
}

function insertAt(lines: string[], at: number, add: string[]): void {
  if (at === 0 && lines[0]?.startsWith(BOM) && add.length) {
    lines[0] = lines[0].slice(1);
    add[0] = BOM + add[0];
  }
  lines.splice(at, 0, ...add);
}

/** Inserts `add` after index `at - 1`, fixing a missing final terminator without adding one to the new last line. */
function appendAfter(lines: string[], at: number, add: string[], eol: string): void {
  const atEnd = at === lines.length;
  if (atEnd && at > 0 && !hasTerm(lines[at - 1])) {
    lines[at - 1] += eol;
    const last = add.length - 1;
    add[last] = add[last].replace(/\r?\n$/, '');
  }
  insertAt(lines, at, add);
}

const sectionOf = (doc: EcDoc, glob: string): EcSection | undefined => doc.sections.find((s) => s.glob === glob);

export function addSection(text: string, glob: string): string {
  const doc = parseEc(text);
  const lines = doc.lines.slice();
  const add: string[] = [];
  const lastNonEmpty = lines.length ? lines[lines.length - 1] : null;
  if (lastNonEmpty !== null && !isBlank(lastNonEmpty)) add.push(doc.eol);
  add.push(`[${glob}]${doc.eol}`);
  if (lastNonEmpty !== null && !hasTerm(lastNonEmpty)) lines[lines.length - 1] += doc.eol;
  insertAt(lines, lines.length, add);
  return lines.join('');
}

export function setKey(text: string, glob: string, key: string, value: string): string {
  let doc = parseEc(text);
  let sec = sectionOf(doc, glob);
  if (!sec) {
    text = addSection(text, glob);
    doc = parseEc(text);
    sec = sectionOf(doc, glob) as EcSection;
  }
  const lk = key.toLowerCase();
  const lines = doc.lines.slice();
  const ex = [...sec.entries].reverse().find((e) => e.lkey === lk);
  if (ex) {
    if (ex.value === value) return text;
    lines[ex.line] = replaceValue(lines[ex.line], value);
    return lines.join('');
  }
  const ref = sec.entries[sec.entries.length - 1];
  const spaced = ref ? /\s[=:]\s/.test(body(lines[ref.line])) || !/[^\s][=:][^\s]/.test(body(lines[ref.line])) : true;
  appendAfter(lines, sec.lastLine + 1, [spaced ? `${key} = ${value}${doc.eol}` : `${key}=${value}${doc.eol}`], doc.eol);
  return lines.join('');
}

/** Removes every line that sets `key` (case-insensitive) inside the section. */
export function removeKey(text: string, glob: string, key: string): string {
  const doc = parseEc(text);
  const sec = sectionOf(doc, glob);
  if (!sec) return text;
  const lk = key.toLowerCase();
  const drop = new Set(sec.entries.filter((e) => e.lkey === lk).map((e) => e.line));
  if (!drop.size) return text;
  return doc.lines.filter((_, i) => !drop.has(i)).join('');
}

export function removeKeysWithPrefix(text: string, glob: string, prefix: string): string {
  const doc = parseEc(text);
  const sec = sectionOf(doc, glob);
  if (!sec) return text;
  const p = prefix.toLowerCase();
  const drop = new Set(sec.entries.filter((e) => e.lkey.startsWith(p)).map((e) => e.line));
  return drop.size ? doc.lines.filter((_, i) => !drop.has(i)).join('') : text;
}

export function setRoot(text: string, on: boolean): string {
  const doc = parseEc(text);
  const lines = doc.lines.slice();
  if (doc.root) {
    if (doc.root.value === on) return text;
    lines[doc.root.line] = replaceValue(lines[doc.root.line], String(on));
    return lines.join('');
  }
  if (!on) return text;
  let at = 0;
  while (at < lines.length && (isComment(lines[at]) || isBlank(lines[at]))) at++;
  const first = doc.sections[0];
  if (first) at = Math.min(at, first.start);
  const add = [`root = true${doc.eol}`];
  if (at < lines.length && !isBlank(lines[at])) add.push(doc.eol);
  if (at >= lines.length && at > 0 && !hasTerm(lines[at - 1])) lines[at - 1] += doc.eol;
  insertAt(lines, at, add);
  return lines.join('');
}

export function renameSection(text: string, index: number, glob: string): string {
  const doc = parseEc(text);
  const sec = doc.sections[index];
  if (!sec || sec.glob === glob) return text;
  const lines = doc.lines.slice();
  lines[sec.header] = lines[sec.header].replace(/\[.*\]/, () => `[${glob}]`);
  return lines.join('');
}

export function deleteSection(text: string, index: number): string {
  const doc = parseEc(text);
  const sec = doc.sections[index];
  if (!sec) return text;
  const lines = doc.lines.slice();
  lines.splice(sec.start, sec.end - sec.start);
  return lines.join('');
}

export function duplicateSection(text: string, index: number, glob: string): string {
  const doc = parseEc(text);
  const sec = doc.sections[index];
  if (!sec) return text;
  const lines = doc.lines.slice();
  let stop = sec.end;
  while (stop > sec.header + 1 && isBlank(lines[stop - 1])) stop--;
  const copy = lines.slice(sec.header, stop).map((l) => (hasTerm(l) ? l : l + doc.eol));
  copy[0] = copy[0].replace(/\[.*\]/, () => `[${glob}]`);
  const atEnd = sec.end === lines.length;
  const add = atEnd && stop === sec.end ? [doc.eol, ...copy] : stop < sec.end && atEnd ? [...copy] : [...copy, doc.eol];
  appendAfter(lines, sec.end, add, doc.eol);
  return lines.join('');
}

export function moveSection(text: string, index: number, delta: -1 | 1): string {
  const doc = parseEc(text);
  const a = doc.sections[index];
  const b = doc.sections[index + delta];
  if (!a || !b) return text;
  const [lo, hi] = index < index + delta ? [a, b] : [b, a];
  const lines = doc.lines.slice();
  const first = lines.slice(lo.start, lo.end);
  let second = lines.slice(hi.start, hi.end);
  if (second.length && !hasTerm(second[second.length - 1])) second[second.length - 1] += doc.eol;
  if (second.length && !isBlank(second[second.length - 1])) second = [...second, doc.eol];
  lines.splice(lo.start, hi.end - lo.start, ...second, ...first);
  return lines.join('');
}

/** Section index → entry map (last occurrence wins), lower-cased keys. */
export function effectiveEntries(sec: EcSection): Map<string, EcEntry> {
  const m = new Map<string, EcEntry>();
  for (const e of sec.entries) m.set(e.lkey, e);
  return m;
}

/** Merges the sections/entries of `other` into `text` (existing keys are overwritten only when `overwrite`). */
export function mergeText(text: string, other: string, overwrite: boolean): { text: string; added: number; changed: number } {
  const o = parseEc(other);
  let out = text;
  let added = 0;
  let changed = 0;
  for (const s of o.sections) {
    for (const e of effectiveEntries(s).values()) {
      const cur = parseEc(out).sections.find((x) => x.glob === s.glob);
      const ex = cur ? effectiveEntries(cur).get(e.lkey) : undefined;
      if (ex && (!overwrite || ex.value === e.value)) continue;
      out = setKey(out, s.glob, e.key, e.value);
      if (ex) changed++; else added++;
    }
    if (!s.entries.length && !parseEc(out).sections.some((x) => x.glob === s.glob)) out = addSection(out, s.glob);
  }
  if (o.root?.value && !parseEc(out).root) out = setRoot(out, true);
  return { text: out, added, changed };
}
