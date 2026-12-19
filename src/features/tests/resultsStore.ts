import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { readText, writeText } from '@/platform/fsUtils';
import { join } from '@/platform/path';
import { getSetting } from '@/features/settings/api';
import { useTests } from './store';
import type { TestResult } from './types';

const log = createLogger('tests');

/** cyrb53 — short stable folder name for a project path. */
export function hashPath(s: string): string {
  const str = s.replace(/\\/g, '/').toLowerCase();
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

let root: string | null = null;
async function testsRoot(): Promise<string> {
  if (!root) root = join((await platform().system.info()).appDataDir, 'cache', 'tests');
  return root;
}
export const projectDir = async (project: string): Promise<string> => join(await testsRoot(), hashPath(project));

interface Saved { v: 1; savedAt: number; results: Record<string, TestResult>; list?: { stamp: string; names: string[] } }

const cap = (s: string | undefined, max: number): string | undefined => (s && s.length > max ? `${s.slice(0, max)}\n… output truncated (${s.length - max} more characters)` : s);

/** Applies the per-test output cap and the retained-results cap (newest first). */
export function trimResults(results: Record<string, TestResult>): Record<string, TestResult> {
  const maxOut = Math.max(1, getSetting<number>('tests.maxOutputKb') || 64) * 1024;
  const maxN = Math.max(100, getSetting<number>('tests.maxStoredResults') || 5000);
  const list = Object.entries(results);
  if (list.length > maxN) list.sort((a, b) => b[1].at - a[1].at).length = maxN;
  const out: Record<string, TestResult> = {};
  for (const [k, r] of list) out[k] = { ...r, stdout: cap(r.stdout, maxOut), message: cap(r.message, maxOut), stack: cap(r.stack, maxOut), rows: r.rows?.slice(0, 500) };
  return out;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Debounced save of the results that belong to `project`. */
export function scheduleSave(project: string): void {
  clearTimeout(timers.get(project));
  timers.set(project, setTimeout(() => void saveNow(project), 1500));
}

async function readSaved(project: string): Promise<Saved | null> {
  try {
    const p = join(await projectDir(project), 'state.json');
    if (!(await platform().fs.stat(p))) return null;
    const s = JSON.parse(await readText(platform().fs, p)) as Saved;
    return s.v === 1 ? s : null;
  } catch (err) {
    log.warn('tests state unreadable', err);
    return null;
  }
}

export async function saveNow(project: string, list?: Saved['list']): Promise<void> {
  try {
    const prev = list ? undefined : await readSaved(project);
    const mine: Record<string, TestResult> = {};
    for (const [k, v] of Object.entries(useTests.getState().results)) if (k.startsWith(`${project}::`)) mine[k] = v;
    const dir = await projectDir(project);
    await platform().fs.mkdir(dir, true);
    const data: Saved = { v: 1, savedAt: Date.now(), results: trimResults(mine), list: list ?? prev?.list };
    await writeText(platform().fs, join(dir, 'state.json'), JSON.stringify(data));
  } catch (err) {
    log.warn('tests state not saved', err);
  }
}

/** Restores last results (no re-run). Keys of tests that no longer exist are simply never displayed. */
export async function restoreResults(project: string): Promise<void> {
  const s = await readSaved(project);
  if (s) useTests.setState((st) => ({ results: { ...s.results, ...st.results } }));
}

export async function cachedList(project: string, stamp: string): Promise<string[] | null> {
  const s = await readSaved(project);
  return s?.list && s.list.stamp === stamp ? s.list.names : null;
}

/** Keeps the newest `tests.keepRuns` TRX files of a project, deletes the rest. */
export async function pruneRuns(project: string): Promise<void> {
  try {
    const keep = Math.max(1, getSetting<number>('tests.keepRuns') || 5);
    const dir = join(await projectDir(project), 'runs');
    const fs = platform().fs;
    const files = (await fs.readDir(dir)).filter((e) => /\.trx$/i.test(e.name)).sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const f of files.slice(keep)) await fs.remove(f.path).catch(() => undefined);
  } catch { /* directory does not exist yet */ }
}

export async function runsDir(project: string): Promise<string> {
  const d = join(await projectDir(project), 'runs');
  await platform().fs.mkdir(d, true);
  return d;
}
