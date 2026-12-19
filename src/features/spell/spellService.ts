/**
 * Spell service: lazy worker, dictionary loading (bundled English + user-provided Hunspell dictionaries from
 * data/dictionaries/<lang>/<lang>.aff|.dic), bounded per-word cache, user dictionaries, idle unload.
 * Nothing here runs until the spell checker is enabled and an editor asks for a check.
 */
import { create } from 'zustand';
import { platform } from '@/app/services';
import { join } from '@/platform/path';
import { getSetting } from '@/features/settings/api';
import { useSettings } from '@/state/settings.store';
import { isSafeLang, scriptOfLang, type Script, type WorkerReply, type WorkerRequest } from './langs';

export type DictState = 'loading' | 'ready' | 'error';
export interface DictInfo { state: DictState; estBytes: number; error?: string; lastUsed: number }
interface SpellState { dicts: Record<string, DictInfo> }
export const useSpellState = create<SpellState>(() => ({ dicts: {} }));

const CACHE_MAX = 20000;
const cache = new Map<string, boolean>(); // `${script}:${word}` → misspelled?
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { ok(r: WorkerReply): void; fail(e: Error): void }>();
let idleTimer: ReturnType<typeof setTimeout> | null = null;
const loading = new Map<string, Promise<void>>();

type Req = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

async function ensureWorker(): Promise<Worker> {
  if (worker) return worker;
  const { default: W } = await import('./spell.worker?worker&inline');
  const w = new W();
  w.onmessage = (e: MessageEvent<WorkerReply>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.t === 'error') p.fail(new Error(e.data.message));
    else p.ok(e.data);
  };
  w.onerror = (e) => { for (const p of pending.values()) p.fail(new Error(e.message || 'The spell worker crashed.')); pending.clear(); };
  worker = w;
  return w;
}

async function send(req: Req): Promise<WorkerReply> {
  const w = await ensureWorker();
  const id = ++seq;
  return new Promise<WorkerReply>((ok, fail) => {
    pending.set(id, { ok, fail });
    w.postMessage({ ...req, id });
  });
}

const patch = (lang: string, d: Partial<DictInfo>): void => {
  const base: DictInfo = { state: 'loading', estBytes: 0, lastUsed: Date.now() };
  useSpellState.setState((s) => ({ dicts: { ...s.dicts, [lang]: { ...base, ...s.dicts[lang], ...d } } }));
};

const dictRoot = async (): Promise<string> => join((await platform().system.info()).appDataDir, 'dictionaries');

/** Languages that have a folder with both files under data/dictionaries/. */
export async function listUserDictionaries(): Promise<string[]> {
  try {
    const root = await dictRoot();
    const fs = platform().fs;
    const dirs = (await fs.readDir(root)).filter((e) => e.kind === 'dir' && isSafeLang(e.name));
    const ok: string[] = [];
    for (const d of dirs) {
      const names = (await fs.readDir(d.path).catch(() => [])).map((e) => e.name.toLowerCase());
      if (names.includes(`${d.name.toLowerCase()}.aff`) && names.includes(`${d.name.toLowerCase()}.dic`)) ok.push(d.name);
    }
    return ok;
  } catch { return []; }
}

export function loadLanguage(lang: string): Promise<void> {
  const known = useSpellState.getState().dicts[lang];
  if (known?.state === 'ready') return Promise.resolve();
  const running = loading.get(lang);
  if (running) return running;
  const job = (async () => {
    patch(lang, { state: 'loading', error: undefined });
    try {
      let aff: string | undefined;
      let dic: string | undefined;
      if (lang !== 'en') {
        if (!isSafeLang(lang)) throw new Error(`“${lang}” is not a valid dictionary folder name.`);
        const dir = join(await dictRoot(), lang);
        const fs = platform().fs;
        const dec = new TextDecoder('utf-8');
        aff = dec.decode(await fs.readBytes(join(dir, `${lang}.aff`)));
        dic = dec.decode(await fs.readBytes(join(dir, `${lang}.dic`)));
        if (!/^\s*SET\s+UTF-?8/im.test(aff)) throw new Error('Only UTF-8 Hunspell dictionaries are supported (the .aff file must declare “SET UTF-8”).');
      }
      const r = await send({ t: 'load', lang, aff, dic });
      patch(lang, { state: 'ready', estBytes: r.t === 'loaded' ? r.estBytes : 0, lastUsed: Date.now() });
      cache.clear();
    } catch (e) {
      patch(lang, { state: 'error', error: e instanceof Error ? e.message : String(e) });
    } finally { loading.delete(lang); }
  })();
  loading.set(lang, job);
  return job;
}

export const totalEstimatedBytes = (): number => Object.values(useSpellState.getState().dicts).reduce((a, d) => a + (d.state === 'ready' ? d.estBytes : 0), 0);

function touch(): void {
  const now = Date.now();
  useSpellState.setState((s) => ({ dicts: Object.fromEntries(Object.entries(s.dicts).map(([k, v]) => [k, v.state === 'ready' ? { ...v, lastUsed: now } : v])) }));
  if (idleTimer) clearTimeout(idleTimer);
  const mins = getSetting<number>('spell.unloadMinutes');
  if (mins > 0) idleTimer = setTimeout(unloadAll, mins * 60_000); // one timer, re-armed on use: not polling
}

/** Terminates the worker: every dictionary's memory is released at once. */
export function unloadAll(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.fail(new Error('unloaded'));
  pending.clear();
  loading.clear();
  cache.clear();
  useSpellState.setState({ dicts: {} });
}

const cacheKey = (script: Script, w: string): string => `${script}:${w}`;

/** Words (already normalised) that no loaded dictionary of their script accepts. Unknown scripts / no dictionary → nothing flagged. */
export async function findMisspelled(words: readonly string[], script: Script): Promise<Set<string>> {
  const bad = new Set<string>();
  const todo: string[] = [];
  for (const w of new Set(words)) {
    const c = cache.get(cacheKey(script, w));
    if (c === undefined) todo.push(w);
    else if (c) bad.add(w);
  }
  for (let i = 0; i < todo.length; i += 400) {
    const chunk = todo.slice(i, i + 400);
    const r = await send({ t: 'check', script, words: chunk });
    if (r.t !== 'checked') continue;
    if (!r.covered) return bad; // no dictionary for this script yet: do not cache, do not flag
    const set = new Set(r.bad);
    if (cache.size > CACHE_MAX) cache.clear();
    for (const w of chunk) { const miss = set.has(w); cache.set(cacheKey(script, w), miss); if (miss) bad.add(w); }
  }
  touch();
  return bad;
}

export async function suggestFor(word: string, script: Script, limit = 5): Promise<string[]> {
  try {
    const r = await send({ t: 'suggest', script, word, limit });
    return r.t === 'suggested' ? r.list : [];
  } catch { return []; }
}

export const loadedScripts = (): Set<Script> => new Set(Object.entries(useSpellState.getState().dicts).filter(([, d]) => d.state === 'ready').map(([l]) => scriptOfLang(l)));

/* ───────────── user dictionaries (app + workspace) and “ignore in file” ───────────── */
const fileIgnore = new Map<string, Set<string>>();

export function userWords(): Set<string> {
  const s = new Set<string>();
  for (const k of ['spell.userWords', 'spell.workspaceWords']) for (const w of getSetting<string[]>(k)) if (w.trim()) s.add(w.trim().toLowerCase());
  return s;
}

export function addUserWord(word: string, scope: 'app' | 'workspace'): void {
  const key = scope === 'app' ? 'spell.userWords' : 'spell.workspaceWords';
  const cur = useSettings.getState();
  const list = (scope === 'app' ? cur.appValues[key] : cur.workspaceValues[key]) as string[] | undefined;
  const next = Array.from(new Set([...(Array.isArray(list) ? list : []), word.toLowerCase()])).sort();
  cur.setValue(key, next, scope);
}

export function ignoreInFile(uri: string, word: string): void {
  const s = fileIgnore.get(uri) ?? new Set<string>();
  s.add(word.toLowerCase());
  fileIgnore.set(uri, s);
}
export const ignoredInFile = (uri: string): ReadonlySet<string> | undefined => fileIgnore.get(uri);
export const forgetFile = (uri: string): void => void fileIgnore.delete(uri);
