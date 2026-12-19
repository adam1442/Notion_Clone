/**
 * Spell worker: Hunspell-compatible lookups through nspell. Created lazily by spellService (inline blob worker, so the
 * single-file build keeps working). The bundled English dictionary is a raw-text import; nspell only parses it when `load` is requested.
 */
import nspell, { type NSpell } from 'nspell';
import enAff from './dict/en.aff?raw';
import enDic from './dict/en.dic?raw';
import { lookupForms, scriptOfLang, type Script, type WorkerReply, type WorkerRequest } from './langs';

interface Loaded { sp: NSpell; script: Script }
const dicts = new Map<string, Loaded>();

const ctx = self as unknown as { postMessage(m: WorkerReply): void; onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null };

function bundled(lang: string): { aff: string; dic: string } {
  if (lang !== 'en') throw new Error(`No bundled dictionary for "${lang}".`);
  return { aff: enAff, dic: enDic }; // static import: an inline (iife) worker cannot code-split
}

/** Heuristic: nspell keeps every stem plus its flag table in plain objects (~100 B per entry) next to the source text. */
const estimate = (aff: string, dic: string): number => dic.split('\n').length * 100 + (aff.length + dic.length) * 2;

const handlers: { [K in WorkerRequest['t']]: (m: Extract<WorkerRequest, { t: K }>) => Promise<WorkerReply> | WorkerReply } = {
  async load(m) {
    if (!dicts.has(m.lang)) {
      const src = m.aff !== undefined && m.dic !== undefined ? { aff: m.aff, dic: m.dic } : bundled(m.lang);
      dicts.set(m.lang, { sp: nspell(src.aff, src.dic), script: scriptOfLang(m.lang) });
      return { t: 'loaded', id: m.id, lang: m.lang, estBytes: estimate(src.aff, src.dic) };
    }
    return { t: 'loaded', id: m.id, lang: m.lang, estBytes: 0 };
  },
  check(m) {
    const group = [...dicts.values()].filter((d) => d.script === m.script);
    if (group.length === 0) return { t: 'checked', id: m.id, bad: [], covered: false };
    const bad: string[] = [];
    for (const w of m.words) {
      const ok = lookupForms(w).some((f) => group.some((d) => d.sp.correct(f)));
      if (!ok) bad.push(w);
    }
    return { t: 'checked', id: m.id, bad, covered: true };
  },
  suggest(m) {
    const out: string[] = [];
    for (const d of dicts.values()) {
      if (d.script !== m.script) continue;
      for (const s of d.sp.suggest(m.word)) if (!out.includes(s)) out.push(s);
      if (out.length >= m.limit) break;
    }
    return { t: 'suggested', id: m.id, list: out.slice(0, m.limit) };
  },
  unload(m) {
    dicts.delete(m.lang);
    return { t: 'unloaded', id: m.id };
  },
};

ctx.onmessage = (e) => {
  const m = e.data;
  const h = handlers[m.t] as (x: WorkerRequest) => Promise<WorkerReply> | WorkerReply;
  Promise.resolve()
    .then(() => h(m))
    .then((r) => ctx.postMessage(r), (err: unknown) => ctx.postMessage({ t: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) }));
};
