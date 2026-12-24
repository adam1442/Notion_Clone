import { parseXaml } from '@/features/xaml/parser/parse';
import type { XamlAttribute, XamlDocument, XamlElement } from '@/features/xaml/parser/types';
import { TYPING_ALL_ON } from '@/features/xaml/service/typing';
import { Buffer } from './buffer';

/**
 * Round-trip properties P1–P6 of the typing harness. Each property takes a well-formed fixture, destroys one syntactic piece,
 * re-types it through the simulator and expects the original (or a precisely computed variation) back.
 */
export interface CaseResult {
  fixture: string;
  prop: string;
  ok: boolean;
  detail?: string;
  ms: number;
}

const sample = <T,>(list: T[], max: number): T[] => {
  if (list.length <= max) return list;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(list[Math.floor((i * list.length) / max)]);
  return out;
};

const show = (s: string, at: number): string => JSON.stringify(s.slice(Math.max(0, at - 30), at + 40));
const firstDiff = (a: string, b: string): number => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

function expectText(got: string, want: string): string | null {
  if (got === want) return null;
  const d = firstDiff(got, want);
  return `text differs at ${d}: got ${show(got, d)} want ${show(want, d)}`;
}

const closed = (doc: XamlDocument): XamlElement[] => doc.elements.filter((e) => e.endTag && e.endTagName && !e.selfClosing && e.name.full);
const wellFormedCount = (t: string): number => parseXaml(t, 0).diagnostics.filter((d) => d.severity === 'error').length;

export interface PropOptions {
  perFixture: number;
  perFixtureAttrs: number;
}

export function runProperties(fixtures: { id: string; text: string }[], o: PropOptions, onCase?: (r: CaseResult) => void): CaseResult[] {
  const results: CaseResult[] = [];
  const noSlash = { ...TYPING_ALL_ON, completeEndTag: false };
  const record = (fixture: string, prop: string, f: () => string | null): void => {
    const t0 = performance.now();
    let detail: string | null;
    try {
      detail = f();
    } catch (e) {
      detail = `threw ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`;
    }
    const r: CaseResult = { fixture, prop, ok: detail === null, detail: detail ?? undefined, ms: performance.now() - t0 };
    results.push(r);
    onCase?.(r);
  };

  for (const fx of fixtures) {
    const text0 = fx.text;
    const doc = parseXaml(text0, 1);
    const baseErrors = wellFormedCount(text0);
    const els = closed(doc);
    const id = fx.id;

    for (const el of sample(els, o.perFixture)) {
      const et = el.endTag as { start: number; end: number };
      const endText = text0.slice(et.start, et.end);
      const lbl = `<${el.name.full}>@${el.range.start}`;
      const without = text0.slice(0, et.start) + text0.slice(et.end);

      // P1a — retype the whole `</Name>` char by char (`</` completion off)
      record(id, `P1a end tag typed in full ${lbl}`, () => expectText(new Buffer(without, et.start, { typing: noSlash }).typeChars(endText).text, text0));
      // P1b — only `</` and let auto-complete finish
      record(id, `P1b "</" completes ${lbl}`, () => {
        const b = new Buffer(without, et.start).typeChars('</');
        return expectText(b.text, text0) ?? (b.caret === et.end ? null : `caret ${b.caret} want ${et.end}`);
      });

      // P2a — delete the `>` of the start tag and retype it: the (existing) end tag is NOT duplicated
      const gt = el.startTag.end - 1;
      if (text0[gt] === '>') {
        const w2 = text0.slice(0, gt) + text0.slice(gt + 1);
        record(id, `P2a ">" retyped, end tag exists ${lbl}`, () => {
          const b = new Buffer(w2, gt).type('>');
          return expectText(b.text, text0) ?? (b.caret === gt + 1 ? null : `caret ${b.caret} want ${gt + 1}`);
        });
        // P2b — delete `>` AND the end tag: `>` re-creates the end tag exactly once, right after the caret
        const sameNameAncestor = (() => {
          for (let p = el.parent; p; p = p.parent) if (p.name.full === el.name.full) return true;
          return false;
        })();
        if (!sameNameAncestor && et.start > gt) {
          const w3 = text0.slice(0, gt) + text0.slice(gt + 1, et.start) + text0.slice(et.end);
          const want = `${text0.slice(0, gt + 1)}</${el.name.full}>${text0.slice(gt + 1, et.start)}${text0.slice(et.end)}`;
          record(id, `P2b ">" re-creates end tag once ${lbl}`, () => {
            const b = new Buffer(w3, gt).type('>');
            const n = (b.text.match(new RegExp(`</${el.name.full.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*>`, 'g')) ?? []).length;
            const n0 = (text0.match(new RegExp(`</${el.name.full.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*>`, 'g')) ?? []).length;
            return expectText(b.text, want) ?? (n === n0 ? null : `end tag count ${n} want ${n0}`) ?? (b.caret === gt + 1 ? null : `caret ${b.caret} want ${gt + 1}`);
          });
        }
      }

      // P4 — rename the pair by editing one name (both directions)
      const S = el.name.range;
      const E = (el.endTagName as { range: { start: number; end: number } }).range;
      const edit = (at: 'S' | 'E', rel: number, ins: string, rm: number): string => {
        const a = (at === 'S' ? S : E).start + rel;
        const mirror = (at === 'S' ? E : S).start + rel;
        const parts = [
          { s: a, e: a + rm },
          { s: mirror, e: mirror + rm },
        ].sort((x, y) => y.s - x.s);
        let t = text0;
        for (const p of parts) t = t.slice(0, p.s) + ins + t.slice(p.e);
        return t;
      };
      const nlen = S.end - S.start;
      const renameChecks: [string, () => Buffer, string][] = [
        ['append at start name', () => new Buffer(text0, S.end).type('Z'), edit('S', nlen, 'Z', 0)],
        ['append at end name', () => new Buffer(text0, E.end).type('Z'), edit('E', nlen, 'Z', 0)],
        ['insert mid start name', () => new Buffer(text0, S.start + Math.floor(nlen / 2)).type('Q'), edit('S', Math.floor(nlen / 2), 'Q', 0)],
        ['insert mid end name', () => new Buffer(text0, E.start + Math.floor(nlen / 2)).type('Q'), edit('E', Math.floor(nlen / 2), 'Q', 0)],
      ];
      if (nlen > 1) {
        renameChecks.push(['backspace start name', () => new Buffer(text0, S.end).backspace(), edit('S', nlen - 1, '', 1)]);
        renameChecks.push(['backspace end name', () => new Buffer(text0, E.end).backspace(), edit('E', nlen - 1, '', 1)]);
        renameChecks.push(['delete forward start name', () => new Buffer(text0, S.start).del(), edit('S', 0, '', 1)]);
      }
      for (const [what, mk, want] of renameChecks) {
        record(id, `P4 ${what} ${lbl}`, () => {
          const b = mk();
          const bad = expectText(b.text, want);
          if (bad) return bad;
          if (wellFormedCount(b.text) > baseErrors) return 'rename made the document ill-formed';
          if (!b.undo() || b.text !== text0) return 'not a single undo step';
          return null;
        });
      }
      // P4 — select the LOCAL part (after the prefix) and type a replacement char by char
      {
        const loc = el.name.localRange;
        const rel = loc.start - S.start;
        const rep = 'Renamed';
        const want = (() => {
          const parts = [
            { s: S.start + rel, e: S.end },
            { s: E.start + rel, e: E.end },
          ].sort((x, y) => y.s - x.s);
          let t = text0;
          for (const p of parts) t = t.slice(0, p.s) + rep + t.slice(p.e);
          return t;
        })();
        record(id, `P4 replace local part from start tag ${lbl}`, () => expectText(new Buffer(text0).select(loc.start, loc.end).typeChars(rep).text, want));
        const eloc = E.end - (loc.end - loc.start);
        record(id, `P4 replace local part from end tag ${lbl}`, () => expectText(new Buffer(text0).select(eloc, E.end).typeChars(rep).text, want));
      }
    }

    // P3 — self-closing tags: delete `/>`, type `/`
    for (const el of sample(
      doc.elements.filter((e) => e.selfClosing && text0.slice(e.startTag.end - 2, e.startTag.end) === '/>'),
      o.perFixture,
    )) {
      const s = el.startTag.end - 2;
      const w = text0.slice(0, s) + text0.slice(s + 2);
      if (!/^[ \t]*(\r?\n|<|>|$)/.test(w.slice(s))) continue; // text follows on the same line: no completion by design
      record(id, `P3 "/" restores "/>" <${el.name.full}>@${el.range.start}`, () => {
        const b = new Buffer(w, s).type('/');
        return expectText(b.text, text0) ?? (b.caret === s + 2 ? null : `caret ${b.caret} want ${s + 2}`);
      });
    }

    // P5 — attributes
    const attrs: XamlAttribute[] = doc.elements.flatMap((e) => e.attributes).filter((a) => a.hasEquals && a.quote && a.terminated && !a.isNamespaceDecl);
    for (const a of sample(attrs, o.perFixtureAttrs)) {
      const eq = a.equalsOffset;
      const fe = a.fullRange.end;
      const w = text0.slice(0, eq) + text0.slice(fe);
      const lbl = `${a.name.full}@${a.name.range.start}`;
      record(id, `P5a "=" inserts quotes ${lbl}`, () => {
        const b = new Buffer(w, eq).type('=');
        return expectText(b.text, `${text0.slice(0, eq)}=""${text0.slice(fe)}`) ?? (b.caret === eq + 2 ? null : `caret ${b.caret} want ${eq + 2}`);
      });
      const raw = a.raw;
      const balanced = (() => {
        let c = 0;
        for (const ch of raw) {
          if (ch === '{' || ch === '(' || ch === '[') c++;
          if (ch === '}' || ch === ')' || ch === ']') c--;
          if (c < 0) return false;
        }
        return c === 0 && (raw.split("'").length - 1) % 2 === 0 && !/["\n\r]/.test(raw) && !/[})\]]"|\{\}/.test(raw);
      })();
      if (balanced && a.quote === '"') {
        record(id, `P5b value typed after "=" gives original ${lbl}`, () => {
          const b = new Buffer(w, eq).type('=').typeChars(`${raw}"`);
          return expectText(b.text, text0) ?? (b.caret === fe ? null : `caret ${b.caret} want ${fe}`);
        });
      }
      record(id, `P5c "=" with an existing value is a no-op ${lbl}`, () => {
        const w2 = text0.slice(0, eq) + text0.slice(eq + 1);
        return expectText(new Buffer(w2, eq).type('=').text, text0);
      });
      record(id, `P5d attribute retyped by name ${lbl}`, () => {
        const ns = a.name.range.start;
        const w3 = text0.slice(0, ns) + text0.slice(fe);
        const b = new Buffer(w3, ns).typeChars(`${a.name.full}=`);
        return expectText(b.text, `${text0.slice(0, ns)}${a.name.full}=""${text0.slice(fe)}`);
      });
    }
  }
  return results;
}
