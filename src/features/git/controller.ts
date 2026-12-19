import { historyHooks } from '@/features/history/hooks';
import { create } from 'zustand';
import { platform, platformReady } from '@/app/services';
import { CancellationTokenSource, debounce, onVisibilityChange, setVisibleInterval } from '@/core/async';
import { Emitter } from '@/core/events';
import { useSettings } from '@/state/settings.store';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { CliGitService } from './cli/CliGitService';
import { FakeGitService } from './fake/FakeGitService';
import { getGitSettings } from './settings';
import type { GitService, OpState, RefsResult, RemoteInfo, StashEntry, StatusResult } from './types';

export interface GitState {
  ready: boolean;
  workspaceRoot: string | null;
  roots: string[];
  root: string | null;
  status: StatusResult | null;
  op: OpState;
  refs: RefsResult | null;
  remotes: RemoteInfo[];
  stashes: StashEntry[];
  busy: string | null;
  autoUno: boolean;
  demo: boolean;
}

export const useGit = create<GitState>(() => ({
  ready: false, workspaceRoot: null, roots: [], root: null, status: null, op: { kind: null, conflicts: 0 }, refs: null, remotes: [], stashes: [], busy: null, autoUno: false, demo: false,
}));

/** `status` fires after every status refresh, `head` when HEAD/branches/refs changed, `ops` after our own mutations. */
export const gitEvents = { status: new Emitter<void>(), head: new Emitter<void>() };

let svc: GitService | null = null;
export function getService(): GitService {
  if (!svc) {
    const s: GitService = platform().system.capabilities.nativeFs ? new CliGitService() : new FakeGitService();
    const exec = s.exec.bind(s);
    // Local History: snapshot working-tree files before operations that can overwrite them (never blocks on failure).
    s.exec = async (root, op, token) => {
      await historyHooks.beforeGit(root, op.t);
      return exec(root, op, token);
    };
    svc = s;
  }
  return svc;
}
export const currentRoot = (): string | null => useGit.getState().root;
const isCancel = (e: unknown): boolean => e instanceof Error && e.message === 'Cancelled';

/* ───────── refresh policy: focus, debounced FS events, after own ops. No timers unless auto-fetch is on. ───────── */
let statusSrc: CancellationTokenSource | null = null;
let statusSeq = 0;

export async function refreshStatus(): Promise<void> {
  const root = currentRoot();
  if (!root) return;
  statusSrc?.cancel();
  const src = (statusSrc = new CancellationTokenSource());
  const mine = ++statusSeq;
  const s = getGitSettings();
  const untracked = s.statusMode === 'normal' || (s.statusMode === 'auto' && !useGit.getState().autoUno);
  try {
    const [status, op] = await Promise.all([getService().status(root, { untracked, token: src.token, cap: s.changeCap }), getService().opState(root)]);
    if (mine !== statusSeq) return;
    if (untracked && s.statusMode === 'auto' && status.elapsedMs > 2000) {
      useGit.setState({ autoUno: true });
      notify({ kind: 'warning', title: 'Git status is slow', message: `Status took ${(status.elapsedMs / 1000).toFixed(1)} s; untracked files are now hidden (-uno). Change “Status mode” in Settings to undo.`, timeoutMs: 9000 });
    }
    useGit.setState({ status, op });
    gitEvents.status.fire();
  } catch (e) {
    if (!isCancel(e)) useGit.setState({ status: null });
  }
}

export async function refreshRefs(): Promise<void> {
  const root = currentRoot();
  if (!root) return;
  try {
    const [refs, remotes, stashes] = await Promise.all([getService().refs(root), getService().remotes(root), getService().stashes(root)]);
    if (root === currentRoot()) useGit.setState({ refs, remotes, stashes });
    gitEvents.head.fire();
  } catch {
    /* repo may be mid-operation; next refresh retries */
  }
}

export async function refreshAll(): Promise<void> {
  await Promise.all([refreshStatus(), refreshRefs()]);
}

export const scheduleRefresh = debounce(() => void refreshStatus(), 400);
const scheduleRefs = debounce(() => void refreshRefs(), 600);

function relevantFsChange(path: string, ignored: readonly string[]): { status: boolean; refs: boolean } {
  const p = path.replace(/\\/g, '/');
  const gi = p.indexOf('/.git/');
  if (gi >= 0 || p.endsWith('/.git')) {
    const rest = p.slice(gi + 6);
    if (rest.endsWith('.lock') || rest.startsWith('objects/') || rest.startsWith('logs/') || rest.startsWith('lfs/')) return { status: false, refs: false };
    const refs = rest.startsWith('refs/') || rest === 'HEAD' || rest === 'packed-refs';
    return { status: rest === 'HEAD' || rest === 'index' || /(MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|rebase-)/.test(rest) || rest.startsWith('refs/'), refs };
  }
  const segs = p.split('/');
  if (segs.some((s) => ignored.includes(s))) return { status: false, refs: false };
  return { status: true, refs: false };
}

let unwatch: (() => void) | null = null;
let offFocus: (() => void) | null = null;
let offFetch: (() => void) | null = null;

async function startWatching(dir: string): Promise<void> {
  unwatch?.();
  unwatch = null;
  const p = await platformReady;
  const un = await p.fs.watch(dir, (batch) => {
    const ignored = getGitSettings().ignoredFolders.split(',').map((x) => x.trim()).filter(Boolean);
    let st = false;
    let rf = false;
    for (const c of batch) {
      const r = relevantFsChange(c.path, ignored);
      st ||= r.status;
      rf ||= r.refs;
    }
    if (st) scheduleRefresh();
    if (rf) scheduleRefs();
  });
  unwatch = un;
}

function applyAutoFetch(): void {
  offFetch?.();
  offFetch = null;
  const s = getGitSettings();
  if (!s.autoFetch) return;
  offFetch = setVisibleInterval(() => {
    const root = currentRoot();
    if (root && !useGit.getState().busy && useGit.getState().remotes.length > 0) void getService().exec(root, { t: 'fetch' }).then(() => refreshAll()).catch(() => undefined);
  }, Math.max(1, s.autoFetchIntervalMin) * 60_000);
}

export async function discover(dir: string | null): Promise<void> {
  await platformReady;
  statusSrc?.cancel();
  if (!dir) {
    unwatch?.();
    useGit.setState({ ready: true, workspaceRoot: null, roots: [], root: null, status: null, refs: null, remotes: [], stashes: [], op: { kind: null, conflicts: 0 } });
    gitEvents.status.fire();
    return;
  }
  const service = getService();
  const roots = await service.discoverRoots(dir).catch(() => [] as string[]);
  useGit.setState({ ready: true, workspaceRoot: dir, roots, root: roots[0] ?? null, status: null, refs: null, remotes: [], stashes: [], demo: service.demo, autoUno: false, op: { kind: null, conflicts: 0 } });
  void startWatching(dir);
  if (roots[0]) await refreshAll();
  else gitEvents.status.fire();
}

export function selectRoot(root: string): void {
  useGit.setState({ root, status: null, refs: null });
  void refreshAll();
}

let started = false;
/** Subscribes to workspace changes, window focus and auto-fetch settings. Idempotent; no polling timers by default. */
export function startGit(): void {
  if (started) return;
  started = true;
  useWorkspace.subscribe((s, prev) => {
    if (s.root !== prev.root) void discover(s.root ?? null);
  });
  const r0 = useWorkspace.getState().root;
  if (r0) void discover(r0);
  window.addEventListener('focus', () => {
    if (currentRoot()) scheduleRefresh();
  });
  onVisibilityChange((v) => {
    if (v && currentRoot()) scheduleRefresh();
  });
  useSettings.subscribe((s, prev) => {
    if (s.values !== prev.values) {
      applyAutoFetch();
      scheduleRefresh();
    }
  });
  applyAutoFetch();
}
