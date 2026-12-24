import { isWs, parseXaml } from '../parser/parse';
import { elementAt, inStartTag } from '../parser/queries';
import type { Range, XamlAttribute, XamlDocument, XamlElement } from '../parser/types';

/**
 * Pure (Monaco-free) planner for XAML "smart typing". The Monaco adapter (`monacoAdapter.watchTyping`) and the headless
 * typing simulator (`tests/checks/xaml/typing`, `scripts/xaml-typing-checks.ts`) call the SAME functions, so what the tests prove is
 * what the editor runs.
 *
 * Input is always the document AFTER the keystroke was applied (including Monaco's own auto-closing pairs) and the caret
 * right after the typed text. Output is a list of replacement edits (post-keystroke offsets) plus the final caret.
 *
 * | typed   | context                                            | result (| = caret)                                  | setting                       |
 * |---------|----------------------------------------------------|---------------------------------------------|-------------------------------|
 * | `>`     | ends a start tag that has no end tag               | `<Name>|</Name>` (prefixed / generic /      | xaml.autoCloseTags            |
 * |         | NOT: self-closing, in a value / `{…}` / comment,   | property-element names too)                 |                               |
 * |         | end tag present, or a misspelled end tag follows   |                                             |                               |
 * | `</`    | nearest enclosing element without an end tag       | `</Name>|` (elements whose end tag exists   | autoCloseTags +               |
 * |         | (parse tree of the text WITHOUT the half `</`)     | after the caret are skipped)                | xaml.typing.endTagOnSlash     |
 * | `/`     | inside a start tag, after whitespace / closing     | `… />|`; `>` already following: the caret   | xaml.typing.selfClose         |
 * |         | quote / tag name; not in a value                   | just moves over it                          |                               |
 * | `=`     | after an attribute name, no quote follows          | `Name="|"` + re-trigger suggestions         | xaml.typing.equalsQuotes      |
 * | `{`     | first char of an attribute value                   | no edit; re-trigger suggestions             | xaml.typing.braceSuggest      |
 * | Enter   | inside a start tag after at least one attribute    | new line aligned with the first attribute   | xaml.typing.alignAttributes   |
 *
 * These mirror Rider / Visual Studio. Everything Monaco does natively (auto-pair of `"` `'` `{` `[` `(`, overtype, delete-pair,
 * `<!--` → `-->`, `onEnterRules`) is untouched.
 */

export interface Edit {
  start: number;
  end: number;
  text: string;
}

export type TypingKind = 'closeTag' | 'completeEndTag' | 'selfClose' | 'equalsQuotes' | 'braceSuggest' | 'alignAttributes';

export interface TypingPlan {
  kind: TypingKind;
  edits: Edit[];
  /** Caret after THIS plan's edits were applied (post-edit coordinates, as if no other plan existed). */
  caret: number;
  /** Re-open the suggest widget. */
  retrigger?: boolean;
}

export interface TypingSettings {
  closeTag: boolean;
  completeEndTag: boolean;
  selfClose: boolean;
  equalsQuotes: boolean;
  braceSuggest: boolean;
  alignAttributes: boolean;
}

export const TYPING_ALL_ON: TypingSettings = { closeTag: true, completeEndTag: true, selfClose: true, equalsQuotes: true, braceSuggest: true, alignAttributes: true };

/** What Monaco told us: the inserted text and the caret right after it (for `{}` pairs: between the braces). */
export interface TypedChange {
  offset: number;
  text: string;
}

const LT = 60;
const GT = 62;
const SLASH = 47;
const EQ = 61;

const ENTER_RE = /^\r?\n[ \t]*$/;

/** Cheap pre-filter so ordinary typing costs nothing. */
export const isTypingCandidate = (text: string): boolean => text === '>' || text === '/' || text === '=' || text === '{' || text === '{}' || (text.length < 200 && ENTER_RE.test(text));

const inRanges = (list: Range[], o: number): boolean => {
  for (const r of list) if (o > r.start && o < r.end) return true;
  return false;
};

/** Lexical check (no parse): is `offset` inside a start/end tag (after its `<`, before its `>`, quotes respected)? True when unsure. */
export function insideTagLexical(text: string, offset: number): boolean {
  const lt = text.lastIndexOf('<', offset - 1);
  if (lt < 0) return false;
  if (offset - lt > 20000) return true;
  let q = 0;
  for (let i = lt + 1; i < offset; i++) {
    const c = text.charCodeAt(i);
    if (q) {
      if (c === q) q = 0;
    } else if (c === 34 || c === 39) q = c;
    else if (c === GT) return false;
  }
  return true;
}

/** Cheap lexical filter that keeps ordinary typing (and `>` / `/` / `=` in text content) from paying for a parse. */
export function typingNeedsParse(text: string, ch: TypedChange): boolean {
  const t = ch.text;
  if (t === '>') {
    const lt = text.lastIndexOf('<', ch.offset - 2);
    if (lt < 0) return false;
    const c = text.charCodeAt(lt + 1);
    return c !== SLASH && c !== 33 && c !== 63;
  }
  if (t === '/') return text.charCodeAt(ch.offset - 2) === LT || insideTagLexical(text, ch.offset - 1);
  if (t === '=' || t === '{' || t === '{}') return insideTagLexical(text, ch.offset - 1);
  return insideTagLexical(text, ch.offset);
}

/** The attribute value of `el` that contains offset `p` (strictly inside the quotes), if any. */
function valueAt(el: XamlElement, p: number): XamlAttribute | undefined {
  for (const a of el.attributes) if (a.hasEquals && p >= a.valueRange.start && p < a.valueRange.end) return a;
  return undefined;
}

function nextNonSpace(text: string, from: number): number {
  let i = from;
  while (i < text.length && isWs(text.charCodeAt(i))) i++;
  return i;
}

// ───────────────────────────── `>` ─────────────────────────────

/** True when an end tag that matches no open element follows inside the (recovered) range of `cand` — a mid-rename typo. */
function misspelledEndTagFollows(doc: XamlDocument, cand: XamlElement): boolean {
  const lo = cand.startTag.end;
  const hi = cand.range.end;
  for (const d of doc.diagnostics) {
    if (d.code !== 'xml.unexpectedEndTag' || d.range.start < lo || d.range.start >= hi) continue;
    if (cand.children.some((c) => d.range.start >= c.range.start && d.range.start < c.range.end)) continue;
    return true;
  }
  return false;
}

export function planCloseTag(doc: XamlDocument, offset: number): TypingPlan | null {
  const text = doc.text;
  if (text.charCodeAt(offset - 1) !== GT || text.charCodeAt(offset - 2) === SLASH) return null;
  if (inRanges(doc.comments, offset - 1) || inRanges(doc.cdata, offset - 1)) return null;
  const el = elementAt(doc, offset - 1);
  const cand = el && el.startTag.end === offset ? el : doc.elements.find((e) => e.startTag.end === offset);
  if (!cand || cand.selfClosing || cand.startTagUnterminated || cand.endTag || !cand.name.full) return null;
  if (text.startsWith(`</${cand.name.full}`, offset)) return null;
  if (misspelledEndTagFollows(doc, cand)) return null;
  return { kind: 'closeTag', edits: [{ start: offset, end: offset, text: `</${cand.name.full}>` }], caret: offset };
}

// ───────────────────────────── `</` ─────────────────────────────

export function planCompleteEndTag(doc: XamlDocument, offset: number): TypingPlan | null {
  const text = doc.text;
  if (text.charCodeAt(offset - 1) !== SLASH || text.charCodeAt(offset - 2) !== LT) return null;
  // Parse the text WITHOUT the half-typed `</` (same length, blanked) so it cannot be mistaken for an end tag.
  const cleaned = `${text.slice(0, offset - 2)}  ${text.slice(offset)}`;
  const cd = parseXaml(cleaned, doc.version);
  if (inRanges(cd.comments, offset - 2) || inRanges(cd.cdata, offset - 2)) return null;
  for (let e = elementAt(cd, offset); e; e = e.parent) {
    if (e.startTagUnterminated || !e.name.full) continue;
    if (e.endTag) continue; // its end tag already exists after the caret
    const t = `${e.name.full}>`;
    if (text.startsWith(t, offset)) return null;
    return { kind: 'completeEndTag', edits: [{ start: offset, end: offset, text: t }], caret: offset + t.length };
  }
  return null;
}

// ───────────────────────────── `/` inside a start tag ─────────────────────────────

export function planSelfClose(doc: XamlDocument, offset: number): TypingPlan | null {
  const text = doc.text;
  const p = offset - 1;
  if (text.charCodeAt(p) !== SLASH || text.charCodeAt(p - 1) === LT) return null;
  const el = elementAt(doc, p);
  if (!el || !inStartTag(el, p)) return null; // (a `>` already following makes the tag self-closing: handled below as "move over")
  if (valueAt(el, p)) return null;
  const prev = text.charCodeAt(p - 1);
  const afterName = el.name.range.end === p;
  if (!(afterName || isWs(prev) || prev === 34 || prev === 39)) return null;
  // `<A | Foo="1"` + `/`: only complete when nothing but the end of the tag follows on this line
  let q = offset;
  while (q < text.length && (text.charCodeAt(q) === 32 || text.charCodeAt(q) === 9)) q++;
  const nx = text.charCodeAt(q);
  if (q < text.length && nx !== 10 && nx !== 13 && nx !== LT && nx !== GT) return null;
  if (text.charCodeAt(offset) === GT) return { kind: 'selfClose', edits: [], caret: offset + 1 };
  return { kind: 'selfClose', edits: [{ start: offset, end: offset, text: '>' }], caret: offset + 1 };
}

// ───────────────────────────── `=` ─────────────────────────────

export function planEqualsQuotes(doc: XamlDocument, offset: number): TypingPlan | null {
  const text = doc.text;
  const p = offset - 1;
  if (text.charCodeAt(p) !== EQ) return null;
  const el = elementAt(doc, p);
  if (!el || !inStartTag(el, p) || valueAt(el, p)) return null;
  const attr = el.attributes.find((a) => a.hasEquals && a.equalsOffset === p);
  if (!attr || !attr.name.full) return null;
  const q = nextNonSpace(text, offset);
  const c = text.charCodeAt(q);
  if (c === 34 || c === 39) return null; // a value already exists
  if (q < text.length && c !== GT && c !== SLASH && c !== LT) {
    // `Width=| Height="3"` → the next token is another attribute, not a bare value
    if (!/^[\w.:\-\u0080-\uFFFF]+\s*=/.test(text.slice(q, q + 120))) return null;
  }
  return { kind: 'equalsQuotes', edits: [{ start: offset, end: offset, text: '""' }], caret: offset + 1, retrigger: true };
}

// ───────────────────────────── `{` at value start ─────────────────────────────

export function planBraceSuggest(doc: XamlDocument, offset: number): TypingPlan | null {
  const p = offset - 1;
  if (doc.text.charCodeAt(p) !== 123) return null;
  const el = elementAt(doc, p);
  if (!el || !inStartTag(el, p)) return null;
  if (!el.attributes.some((x) => x.quote && x.valueRange.start === p)) return null;
  return { kind: 'braceSuggest', edits: [], caret: offset, retrigger: true };
}

// ───────────────────────────── Enter ─────────────────────────────

/** `offset` = caret after the inserted line break + Monaco's auto-indent. Re-indents the new line to the first attribute's column. */
export function planEnter(doc: XamlDocument, offset: number): TypingPlan | null {
  const text = doc.text;
  let ws = offset;
  while (ws > 0 && (text.charCodeAt(ws - 1) === 32 || text.charCodeAt(ws - 1) === 9)) ws--;
  const nlEnd = ws; // start of the new line's indentation
  if (text.charCodeAt(nlEnd - 1) !== 10) return null;
  const nlPos = text.charCodeAt(nlEnd - 2) === 13 ? nlEnd - 2 : nlEnd - 1; // where the line break begins
  const el = elementAt(doc, nlPos);
  if (!el || !inStartTag(el, nlPos) || valueAt(el, nlPos)) return null;
  const first = el.attributes[0];
  if (!first || first.fullRange.end > nlPos) return null;
  const at = first.name.range.start;
  const ls = text.lastIndexOf('\n', at - 1) + 1;
  let lead = ls;
  while (lead < at && (text.charCodeAt(lead) === 32 || text.charCodeAt(lead) === 9)) lead++;
  const indent = text.slice(ls, lead) + ' '.repeat(at - lead);
  if (text.slice(nlEnd, offset) === indent) return null;
  return { kind: 'alignAttributes', edits: [{ start: nlEnd, end: offset, text: indent }], caret: nlEnd + indent.length };
}

// ───────────────────────────── dispatcher ─────────────────────────────

export function planTyping(doc: XamlDocument, ch: TypedChange, s: TypingSettings): TypingPlan | null {
  const t = ch.text;
  if (t === '>') return s.closeTag ? planCloseTag(doc, ch.offset) : null;
  if (t === '/') {
    if (doc.text.charCodeAt(ch.offset - 2) === LT) return s.completeEndTag ? planCompleteEndTag(doc, ch.offset) : null;
    return s.selfClose ? planSelfClose(doc, ch.offset) : null;
  }
  if (t === '=') return s.equalsQuotes ? planEqualsQuotes(doc, ch.offset) : null;
  if (t === '{' || t === '{}') return s.braceSuggest ? planBraceSuggest(doc, ch.offset) : null;
  if (ENTER_RE.test(t)) return s.alignAttributes ? planEnter(doc, ch.offset) : null;
  return null;
}

// ───────────────────────────── applying plans (shared by the adapter and the simulator) ─────────────────────────────

/** Applies non-overlapping edits; `map` converts an offset of the old text into the new text. */
export function applyEdits(text: string, edits: Edit[]): { text: string; map(offset: number, bias?: 'left' | 'right'): number } {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  let out = text;
  for (let i = sorted.length - 1; i >= 0; i--) out = out.slice(0, sorted[i].start) + sorted[i].text + out.slice(sorted[i].end);
  return {
    text: out,
    map(offset, bias = 'right') {
      let o = offset;
      for (const e of sorted) {
        if (e.end < offset || (e.end === offset && (e.start < e.end || bias === 'right'))) o += e.text.length - (e.end - e.start);
        else if (e.start < offset && offset < e.end) o += e.start + e.text.length - offset;
      }
      return o;
    },
  };
}

export interface PlannedCaret {
  /** Caret before the plan (post-keystroke coordinates). */
  at: number;
  plan: TypingPlan | null;
}

/** Final caret offsets (post-edit coordinates) of several cursors planned independently. Null when edits overlap. */
export function resolveCarets(carets: PlannedCaret[]): { edits: Edit[]; carets: number[] } | null {
  const owned: { e: Edit; owner: number }[] = [];
  carets.forEach((c, i) => c.plan?.edits.forEach((e) => owned.push({ e, owner: i })));
  owned.sort((a, b) => a.e.start - b.e.start);
  for (let i = 1; i < owned.length; i++) if (owned[i].e.start < owned[i - 1].e.end) return null;
  const out = carets.map((c, i) => {
    const anchor = c.plan?.edits.length ? c.plan.edits[0].start : c.at;
    let shift = 0;
    for (const o of owned) if (o.owner !== i && o.e.end <= anchor) shift += o.e.text.length - (o.e.end - o.e.start);
    return (c.plan ? c.plan.caret : c.at) + shift;
  });
  return { edits: owned.map((o) => o.e), carets: out };
}
