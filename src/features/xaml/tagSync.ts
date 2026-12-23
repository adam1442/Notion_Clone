import { isNameChar } from './parser/parse';
import { elementAt } from './parser/queries';
import type { XamlDocument, XamlElement, XamlName } from './parser/types';
import type { Edit } from './service/typing';

/**
 * TagPairSync — deterministic fallback for Monaco's native linked editing (see docs/XAML_TYPING.md).
 *
 * Native linked editing only starts mirroring ~200 ms AFTER the caret entered a name (it asks the provider with a debounce) and
 * the provider answers `null` as soon as the two names differ, so "arrow into the tag name and type immediately" renames only one
 * half. This planner works from the text BEFORE the edit (where both names are still equal) and mirrors the edit into the partner
 * name at the same relative position — which also makes prefix (`local:Foo`) and property-element (`Grid.Row…`) renames work.
 *
 * Pure and Monaco-free; the adapter applies the returned edits in a microtask.
 */

/** A text change in PREVIOUS-text coordinates. */
export interface TextChange {
  offset: number;
  removed: number;
  text: string;
}

const NAME_TEXT = /^[\w.:\-\u0080-\uFFFF]*$/;

/** True when the change lies inside one tag-name token (`<Na|me`, `</Na|me`) of `prev` and inserts only name characters. */
export function touchesNameToken(prev: string, c: TextChange): boolean {
  if (!NAME_TEXT.test(c.text) || c.removed > 200) return false;
  let a = c.offset;
  while (a > 0 && isNameChar(prev.charCodeAt(a - 1))) a--;
  const b0 = c.offset + c.removed;
  let b = b0;
  while (b < prev.length && isNameChar(prev.charCodeAt(b))) b++;
  // the removed span itself must consist of name characters
  for (let i = c.offset; i < b0; i++) if (!isNameChar(prev.charCodeAt(i))) return false;
  const before = prev.charCodeAt(a - 1);
  if (a === b0 && b === b0 && c.removed === 0 && c.text === '') return false;
  if (before === 60) return true; // `<Name`
  return before === 47 && prev.charCodeAt(a - 2) === 60; // `</Name`
}

interface Orphan {
  /** Offsets (current text) of the EMPTY start-tag and end-tag names (`<|>` … `</|>`), left behind by deleting a whole name. */
  s: number;
  e: number;
}

/**
 * Stateful planner (one per model). Mirrors name edits; remembers the two empty names that a "delete the whole name" leaves behind
 * (`<>` … `</>` cannot be paired by the parser) so that the first character typed into either one is mirrored too.
 */
export class TagPairSync {
  private orphan: Orphan | null = null;

  reset(): void {
    this.orphan = null;
  }

  /**
   * `parsePrev` parses `prev` lazily (only when a change touches a tag name). Result edits are in POST-change coordinates, ready to be
   * applied after the user's change; null when nothing should be mirrored.
   */
  plan(prev: string, parsePrev: (text: string) => XamlDocument, changes: TextChange[]): Edit[] | null {
    const orphan = this.orphan;
    this.orphan = null;
    if (orphan && changes.length === 1) {
      const c = changes[0];
      if (c.removed === 0 && c.text !== '' && NAME_TEXT.test(c.text) && (c.offset === orphan.s || c.offset === orphan.e)) {
        const other = c.offset === orphan.s ? orphan.e : orphan.s;
        const at = other > c.offset ? other + c.text.length : other;
        return [{ start: at, end: at, text: c.text }];
      }
    }
    let doc: XamlDocument | null = null;
    const used = new Set<number>();
    const mirrored: { start: number; end: number; text: string; el: XamlElement; c: TextChange }[] = [];
    for (const c of changes) {
      if (!touchesNameToken(prev, c)) continue;
      doc ??= parsePrev(prev);
      const el = elementAt(doc, c.offset);
      if (!el || el.selfClosing || !el.endTag || !el.endTagName || el.name.full !== el.endTagName.full || used.has(el.id)) continue;
      // a half-typed `</Gri` can "close" an ancestor of the same name: only mirror into a COMPLETE end tag (`</Name  >`)
      if (prev.charCodeAt(el.endTag.end - 1) !== 62 || el.endTag.end - 1 < el.endTagName.range.end) continue;
      const S = el.name.range;
      const E = el.endTagName.range;
      const end = c.offset + c.removed;
      const inS = c.offset >= S.start && end <= S.end;
      const inE = c.offset >= E.start && end <= E.end;
      if (!inS && !inE) continue;
      const from = inS ? S : E;
      const to = inS ? E : S;
      const rel = c.offset - from.start;
      if (prev.slice(to.start + rel, to.start + rel + c.removed) !== prev.slice(c.offset, end)) continue;
      used.add(el.id);
      mirrored.push({ start: to.start + rel, end: to.start + rel + c.removed, text: c.text, el, c });
    }
    if (!mirrored.length) return null;
    const out: Edit[] = [];
    for (const m of mirrored) {
      let shift = 0;
      let clash = false;
      for (const c of changes) {
        const cEnd = c.offset + c.removed;
        if (cEnd <= m.start) shift += c.text.length - c.removed;
        else if (c.offset < m.end) clash = true;
      }
      if (clash) continue;
      const edit = { start: m.start + shift, end: m.end + shift, text: m.text };
      out.push(edit);
      // the whole name was deleted: remember the two empty names
      const nameLen = m.el.name.range.end - m.el.name.range.start;
      if (changes.length === 1 && m.c.text === '' && m.c.removed === nameLen && nameLen > 0) {
        const map = (x: number): number => {
          const x1 = m.c.offset + m.c.removed <= x ? x - m.c.removed : x;
          return edit.end <= x1 ? x1 + edit.text.length - (edit.end - edit.start) : x1;
        };
        this.orphan = { s: map(m.el.name.range.start), e: map((m.el.endTagName as XamlName).range.start) };
      }
    }
    return out.length ? out : null;
  }
}

/** Stateless convenience wrapper (no empty-name memory). */
export const planTagSync = (prev: string, parsePrev: (text: string) => XamlDocument, changes: TextChange[]): Edit[] | null => new TagPairSync().plan(prev, parsePrev, changes);
