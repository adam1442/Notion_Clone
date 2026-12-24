import { xamlConfiguration } from '@/features/xaml/highlight/monarch';
import { parseXaml } from '@/features/xaml/parser/parse';
import type { XamlDocument } from '@/features/xaml/parser/types';
import { applyEdits, isTypingCandidate, planTyping, resolveCarets, TYPING_ALL_ON, typingNeedsParse, type Edit, type PlannedCaret, type TypingSettings } from '@/features/xaml/service/typing';
import { TagPairSync, touchesNameToken, type TextChange } from '@/features/xaml/tagSync';

/**
 * Typing simulator (pure TS, no Monaco). Emulates what Monaco hands to the XAML layer for each keystroke and then runs the SAME
 * pure planners the adapter runs (`service/typing.ts`, `tagSync.ts`), in the same order (tag-name edit → TagPairSync, otherwise
 * the typing planner), applying their edits as part of the same undo step.
 *
 * Simplifications versus real Monaco (the real-Monaco run is `#/dev/xaml-typing`, see docs/XAML_TYPING.md):
 *  - Auto-closing pairs come from `xamlConfiguration.autoClosingPairs` + `autoCloseBefore`; `notIn: ['comment']` is evaluated with the
 *    XAML parser's comment ranges, `notIn: ['string']` with CDATA ranges (Monarch's "string" tokens inside attribute values are not
 *    modelled — in Monaco `attribute.value` is a plain "other" token).
 *  - `autoClosingOvertype` = 'always', `autoClosingDelete` = 'always', `autoSurround` = languageDefined (`" ' { <`), and Monaco's rule "no
 *    quote auto-close right after a word character" are modelled. `<!--` → `-->` is modelled.
 *  - Enter = line break + indentation of the current line, plus `xamlConfiguration.onEnterRules` (None / Indent / IndentOutdent) with a
 *    4-space indent unit. Format-on-type and snippets are not modelled.
 *  - Undo: every keystroke (including the planner's / sync's edits) is ONE undo step. In Monaco this holds because the adapter uses
 *    `executeEdits`, which pushes no undo stop; the dev route asserts it against the real editor.
 *  - IME composition, paste and drag-drop are not modelled (the adapter ignores multi-character insertions anyway).
 *  - Cursors: plain carets and ranges; multi-cursor typing is supported for character keys, backspace and Enter.
 */

export interface Sel {
  a: number;
  h: number;
}

interface Snap {
  text: string;
  sels: Sel[];
}

export interface BufferOptions {
  typing?: TypingSettings;
  tagPairSync?: boolean;
  autoPairs?: boolean;
  eol?: '\n' | '\r\n';
  indentUnit?: string;
}

interface Op {
  start: number;
  end: number;
  text: string;
  /** Caret offset inside `text` after the keystroke, and optionally a selection end (surround). */
  caret: number;
  selEnd?: number;
}

const PAIRS = (xamlConfiguration.autoClosingPairs ?? []) as { open: string; close: string; notIn?: string[] }[];
const BEFORE = new Set((xamlConfiguration.autoCloseBefore ?? ';:.,=}])> \n\t').split(''));
const SURROUND = new Map<string, string>([['"', '"'], ["'", "'"], ['{', '}'], ['<', '>']]);
const CLOSERS = new Set(PAIRS.map((p) => p.close).filter((c) => c.length === 1));
const isWord = (c: string): boolean => /[\w\u0080-\uFFFF]/.test(c);

export class Buffer {
  text: string;
  sels: Sel[];
  readonly opts: Required<BufferOptions>;
  readonly undoStack: Snap[] = [];
  /** Slowest keystroke / parse time seen (ms). */
  maxMs = 0;
  lastMs = 0;
  private ver = 0;
  private readonly sync = new TagPairSync();

  constructor(text: string, caret: number | number[] | Sel[] = 0, opts: BufferOptions = {}) {
    this.text = text;
    this.sels = typeof caret === 'number' ? [{ a: caret, h: caret }] : (caret as (number | Sel)[]).map((c) => (typeof c === 'number' ? { a: c, h: c } : c));
    this.opts = { typing: opts.typing ?? TYPING_ALL_ON, tagPairSync: opts.tagPairSync ?? true, autoPairs: opts.autoPairs ?? true, eol: opts.eol ?? '\n', indentUnit: opts.indentUnit ?? '    ' };
  }

  /** `abc|def` → caret at the marker (use `‸` if the text itself contains `|`). */
  static marked(src: string, opts?: BufferOptions): Buffer {
    const i = src.indexOf('|');
    return new Buffer(src.slice(0, i) + src.slice(i + 1), i, opts);
  }

  /** `⟦sel⟧` marks a selection, `|` a caret. */
  static from(src: string, opts?: BufferOptions): Buffer {
    const a = src.indexOf('⟦');
    if (a >= 0) {
      const t = src.replace('⟦', '');
      const h = t.indexOf('⟧');
      return new Buffer(t.replace('⟧', ''), [{ a, h }], opts);
    }
    return Buffer.marked(src, opts);
  }

  /** Plays keys: `\n` Enter, `\b` Backspace, `\x7f` Delete, `\x1a` Undo, anything else is typed. */
  play(keys: string): this {
    for (const ch of keys) {
      if (ch === '\n') this.enter();
      else if (ch === '\b') this.backspace();
      else if (ch === '\x7f') this.del();
      else if (ch === '\x1a') this.undo();
      else this.type(ch);
    }
    return this;
  }

  /** Text with `|` at the caret (or `⟦…⟧` around a selection). */
  result(): string {
    const s = this.sels[0];
    if (s.a === s.h) return this.marked();
    const lo = Math.min(s.a, s.h);
    const hi = Math.max(s.a, s.h);
    return `${this.text.slice(0, lo)}⟦${this.text.slice(lo, hi)}⟧${this.text.slice(hi)}`;
  }

  get caret(): number {
    return this.sels[0].h;
  }

  marked(): string {
    const c = this.caret;
    return `${this.text.slice(0, c)}|${this.text.slice(c)}`;
  }

  setCaret(...offsets: number[]): this {
    this.sels = offsets.map((o) => ({ a: o, h: o }));
    return this;
  }

  select(a: number, h: number): this {
    this.sels = [{ a, h }];
    return this;
  }

  parse = (t: string): XamlDocument => parseXaml(t, ++this.ver);

  // ───────────── keystrokes ─────────────

  type(ch: string): this {
    const ops: (Op | null)[] = this.sels.map((s) => this.typeOp(s, ch));
    this.commit(ops);
    return this;
  }

  typeChars(s: string): this {
    for (const ch of s) {
      if (ch === '\n') this.enter();
      else this.type(ch);
    }
    return this;
  }

  backspace(n = 1): this {
    for (let k = 0; k < n; k++) {
      this.commit(
        this.sels.map((s) => {
          const lo = Math.min(s.a, s.h);
          const hi = Math.max(s.a, s.h);
          if (lo !== hi) return { start: lo, end: hi, text: '', caret: 0 };
          if (lo === 0) return null;
          const prev = this.text[lo - 1];
          const next = this.text[lo];
          if (this.opts.autoPairs && next !== undefined && PAIRS.some((p) => p.open === prev && p.close === next)) return { start: lo - 1, end: lo + 1, text: '', caret: 0 };
          const w = lo >= 2 && /[\uDC00-\uDFFF]/.test(prev) && /[\uD800-\uDBFF]/.test(this.text[lo - 2]) ? 2 : prev === '\n' && this.text[lo - 2] === '\r' ? 2 : 1;
          return { start: lo - w, end: lo, text: '', caret: 0 };
        }),
      );
    }
    return this;
  }

  del(n = 1): this {
    for (let k = 0; k < n; k++) {
      this.commit(
        this.sels.map((s) => {
          const lo = Math.min(s.a, s.h);
          const hi = Math.max(s.a, s.h);
          if (lo !== hi) return { start: lo, end: hi, text: '', caret: 0 };
          if (lo >= this.text.length) return null;
          const w = this.text[lo] === '\r' && this.text[lo + 1] === '\n' ? 2 : 1;
          return { start: lo, end: lo + w, text: '', caret: 0 };
        }),
      );
    }
    return this;
  }

  enter(): this {
    this.commit(
      this.sels.map((s) => {
        const lo = Math.min(s.a, s.h);
        const hi = Math.max(s.a, s.h);
        const ls = this.text.lastIndexOf('\n', lo - 1) + 1;
        const lineBefore = this.text.slice(ls, lo);
        const le = this.text.indexOf('\n', hi);
        const lineAfter = this.text.slice(hi, le < 0 ? undefined : le).replace(/\r$/, '');
        const keep = /^[ \t]*/.exec(lineBefore)?.[0] ?? '';
        const eol = this.opts.eol;
        for (const r of xamlConfiguration.onEnterRules ?? []) {
          if (!r.beforeText.test(lineBefore) || (r.afterText && !r.afterText.test(lineAfter))) continue;
          if (r.action.indentAction === 2) {
            const mid = `${eol}${keep}${this.opts.indentUnit}`;
            return { start: lo, end: hi, text: `${mid}${eol}${keep}`, caret: mid.length };
          }
          if (r.action.indentAction === 1) {
            const t = `${eol}${keep}${this.opts.indentUnit}`;
            return { start: lo, end: hi, text: t, caret: t.length };
          }
          break;
        }
        const t = `${eol}${keep}`;
        return { start: lo, end: hi, text: t, caret: t.length };
      }),
    );
    return this;
  }

  undo(): boolean {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.text = s.text;
    this.sels = s.sels;
    return true;
  }

  // ───────────── internals ─────────────

  private tokenIn(offset: number, kinds: string[] | undefined): boolean {
    if (!kinds?.length) return false;
    const d = this.parse(this.text);
    if (kinds.includes('comment') && d.comments.some((r) => offset > r.start && offset < r.end)) return true;
    if (kinds.includes('string') && d.cdata.some((r) => offset > r.start && offset < r.end)) return true;
    return false;
  }

  private typeOp(s: Sel, ch: string): Op | null {
    const lo = Math.min(s.a, s.h);
    const hi = Math.max(s.a, s.h);
    if (lo !== hi) {
      const close = SURROUND.get(ch);
      if (close && this.opts.autoPairs) {
        const inner = this.text.slice(lo, hi);
        return { start: lo, end: hi, text: ch + inner + close, caret: 1, selEnd: 1 + inner.length };
      }
      return { start: lo, end: hi, text: ch, caret: ch.length };
    }
    const next = this.text[lo] ?? '';
    if (this.opts.autoPairs) {
      if (CLOSERS.has(ch) && next === ch) return { start: lo, end: lo, text: '', caret: 1 }; // overtype ("always")
      const before = this.text.slice(Math.max(0, lo - 3), lo) + ch;
      for (const p of PAIRS) {
        const single = p.open.length === 1;
        if (single ? p.open !== ch : !before.endsWith(p.open)) continue;
        const lineStart = this.text.lastIndexOf('\n', lo - 1) + 1;
        const prevCh = lo > lineStart ? this.text[lo - 1] : '';
        const quote = p.open === '"' || p.open === "'";
        if (quote && prevCh && isWord(prevCh)) continue; // Monaco: no auto-close of quotes right after a word character
        if (next !== '' && next !== '\r' && !BEFORE.has(next)) continue;
        if (this.tokenIn(lo, p.notIn)) continue;
        return { start: lo, end: lo, text: ch + p.close, caret: 1 };
      }
    }
    return { start: lo, end: lo, text: ch, caret: ch.length };
  }

  private commit(ops: (Op | null)[]): void {
    const live = ops.map((o, i) => ({ o, i })).filter((x): x is { o: Op; i: number } => x.o !== null);
    const prev: Snap = { text: this.text, sels: this.sels.map((s) => ({ ...s })) };
    // overtype-only keystrokes just move carets
    const asc = [...live].sort((x, y) => x.o.start - y.o.start);
    let shift = 0;
    const carets: Sel[] = this.sels.map((s) => ({ ...s }));
    const changes: TextChange[] = [];
    const pieces: { start: number; end: number; text: string }[] = [];
    for (const { o, i } of asc) {
      const at = o.start + shift;
      carets[i] = { a: at + o.caret, h: at + (o.selEnd ?? o.caret) };
      if (o.selEnd !== undefined) carets[i] = { a: at + o.caret, h: at + o.selEnd };
      if (o.text !== '' || o.end > o.start) changes.push({ offset: o.start, removed: o.end - o.start, text: o.text });
      pieces.push({ start: o.start, end: o.end, text: o.text });
      shift += o.text.length - (o.end - o.start);
    }
    const typed = applyEdits(this.text, pieces).text;
    if (!changes.length) {
      // pure caret movement (overtype)
      this.sels = carets;
      return;
    }
    // carets of untouched cursors (an op === null) keep their (mapped) place
    this.sels.forEach((s, i) => {
      if (ops[i] === null) {
        const m = applyEdits(this.text, pieces).map;
        carets[i] = { a: m(s.a), h: m(s.h) };
      }
    });
    let text = typed;
    const t0 = performance.now();
    // 1) tag-name edit → TagPairSync;  2) otherwise typing planner  (same order as the Monaco adapter)
    const nameEdit = this.opts.tagPairSync && changes.every((c) => touchesNameToken(prev.text, c));
    if (nameEdit) {
      const out = this.sync.plan(prev.text, this.parse, changes);
      if (out) {
        const ap = applyEdits(text, out);
        text = ap.text;
        for (const c of carets) {
          c.a = ap.map(c.a);
          c.h = ap.map(c.h);
        }
      }
    } else {
      this.sync.reset();
    }
    if (!nameEdit && changes.every((c) => isTypingCandidate(c.text))) {
      const evs = asc.filter((x) => x.o.text !== '' || x.o.end > x.o.start).map((x) => ({ offset: carets[x.i].h - (x.o.selEnd !== undefined ? 0 : 0), text: x.o.text }));
      if (evs.some((ev) => typingNeedsParse(text, ev))) {
        const doc = this.parse(text);
        const planned: PlannedCaret[] = evs.map((ev) => ({ at: ev.offset, plan: planTyping(doc, ev, this.opts.typing) }));
        if (planned.some((p) => p.plan)) {
          const res = resolveCarets(planned);
          if (res) {
            const ap = applyEdits(text, res.edits as Edit[]);
            text = ap.text;
            const idx = asc.filter((x) => x.o.text !== '' || x.o.end > x.o.start).map((x) => x.i);
            idx.forEach((ci, k) => (carets[ci] = { a: res.carets[k], h: res.carets[k] }));
            asc.forEach((x) => {
              if (!idx.includes(x.i)) {
                carets[x.i] = { a: ap.map(carets[x.i].a), h: ap.map(carets[x.i].h) };
              }
            });
          }
        }
      }
    }
    this.lastMs = performance.now() - t0;
    this.maxMs = Math.max(this.maxMs, this.lastMs);
    this.undoStack.push(prev);
    this.text = text;
    this.sels = carets;
  }
}

/** Types `s` (`\n` = Enter) at the caret(s). */
export function typeChars(b: Buffer, s: string): Buffer {
  return b.typeChars(s);
}
