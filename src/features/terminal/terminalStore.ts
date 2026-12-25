import { checkTrust } from '@/features/trust/trustCore';
import { create } from 'zustand';
import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { uid } from '@/core/ids';
import { notify } from '@/state/notifications.store';
import { dirname } from '@/platform/path';
import type { PtyHandle, ShellProfile } from '@/platform/types';
import { useProjects } from '@/features/project/projectStore';
import { getSetting, parseEnvLines } from '../dotnet/toolSettings';

const log = createLogger('terminal');

export interface TermTab {
  id: string;
  title: string;
  customTitle: boolean;
  /** Tabs sharing a `group` are panes of one split terminal tab (the first in `tabs` order leads the group). */
  group: string;
  profileId: string;
  cwd: string;
  status: 'starting' | 'running' | 'exited';
  exitCode?: number | null;
  pid?: number;
}

interface TermState {
  tabs: TermTab[];
  activeId?: string;
  shells: ShellProfile[];
}
export const useTerminals = create<TermState>(() => ({ tabs: [], shells: [] }));

export const MAX_PANES = 4;
/** Panes of the group that `id` belongs to, in order. */
export function groupOf(tabs: TermTab[], id: string | undefined): TermTab[] {
  const g = tabs.find((t) => t.id === id)?.group;
  return g ? tabs.filter((t) => t.group === g) : [];
}

/** Output sink of a live xterm view (set while the xterm instance exists). */
type Sink = (data: string) => void;
const sinks = new Map<string, Sink>();
const ptys = new Map<string, PtyHandle>();
/** Output received while no xterm instance exists (bounded, newest wins) — the “detached buffer”. */
const pending = new Map<string, string[]>();
const pendingChars = new Map<string, number>();
const MAX_PENDING_CHARS = 512 * 1024;
const exitListeners = new Set<(id: string) => void>();

export const getPty = (id: string): PtyHandle | undefined => ptys.get(id);
export const onTerminalExit = (cb: (id: string) => void): (() => void) => {
  exitListeners.add(cb);
  return () => exitListeners.delete(cb);
};

const patch = (id: string, p: Partial<TermTab>): void => useTerminals.setState((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...p } : t)) }));

const closeListeners = new Set<(id: string) => void>();
/** A tab was closed (from any UI): the view layer releases its xterm instance and snapshot. */
export const onTerminalClose = (cb: (id: string) => void): (() => void) => {
  closeListeners.add(cb);
  return () => closeListeners.delete(cb);
};
const hasTab = (id: string): boolean => useTerminals.getState().tabs.some((t) => t.id === id);

function deliver(id: string, data: string): void {
  if (!hasTab(id)) return; // late output of a closed tab must not be buffered forever
  const sink = sinks.get(id);
  if (sink) return sink(data);
  const q = pending.get(id) ?? [];
  q.push(data);
  let n = (pendingChars.get(id) ?? 0) + data.length;
  while (n > MAX_PENDING_CHARS && q.length > 1) n -= q.shift()!.length;
  pending.set(id, q);
  pendingChars.set(id, n);
}

/** Attaches an xterm writer; flushes anything buffered while detached. */
export function attachSink(id: string, sink: Sink): () => void {
  sinks.set(id, sink);
  const q = pending.get(id);
  if (q?.length) sink(q.join(''));
  pending.delete(id);
  pendingChars.delete(id);
  return () => {
    if (sinks.get(id) === sink) sinks.delete(id);
  };
}

export async function loadShells(): Promise<ShellProfile[]> {
  if (useTerminals.getState().shells.length) return useTerminals.getState().shells;
  let shells: ShellProfile[] = [];
  try {
    shells = await platform().pty.detectShells();
  } catch (err) {
    log.warn('shell detection failed', err);
  }
  try {
    // User-defined profiles (Settings ▸ Tools ▸ Terminal).
    const custom = await platform().store.get<ShellProfile[]>('terminal.customProfiles');
    if (Array.isArray(custom)) shells = [...shells, ...custom.filter((c) => c && typeof c.id === 'string' && typeof c.command === 'string' && !shells.some((s) => s.id === c.id))];
  } catch (err) {
    log.warn('custom shell profiles failed', err);
  }
  useTerminals.setState({ shells });
  return shells;
}

async function defaultCwd(): Promise<string> {
  const d = useProjects.getState().descriptor;
  if (d?.rootDir) return d.rootDir;
  try {
    return (await platform().system.info()).homeDir;
  } catch {
    return '/';
  }
}

export const terminals = {
  async create(opts: { profileId?: string; cwd?: string; size?: { cols: number; rows: number }; splitFrom?: string } = {}): Promise<string | null> {
    if (!checkTrust('Terminal')) return null;
    const shells = await loadShells();
    const src = opts.splitFrom ? useTerminals.getState().tabs.find((t) => t.id === opts.splitFrom) : undefined;
    if (src && groupOf(useTerminals.getState().tabs, src.id).length >= MAX_PANES) return null;
    const want = opts.profileId ?? src?.profileId ?? (getSetting<string>('terminal.defaultProfile') || undefined);
    const profile = shells.find((s) => s.id === want) ?? shells[0];
    if (!profile) return null;
    const id = uid('term');
    const cwd = opts.cwd ?? src?.cwd ?? (await defaultCwd());
    const n = useTerminals.getState().tabs.filter((t) => t.profileId === profile.id).length;
    const base = profile.name;
    useTerminals.setState((s) => ({ tabs: [...s.tabs, { id, title: n ? `${base} (${n + 1})` : base, customTitle: false, group: src?.group ?? id, profileId: profile.id, cwd, status: 'starting' }], activeId: id }));
    try {
      const pty = await platform().pty.create({ shell: profile.command, args: profile.args, cwd, env: parseEnvLines(getSetting<string>('terminal.env')), cols: opts.size?.cols ?? 100, rows: opts.size?.rows ?? 24, utf8: getSetting<boolean>('terminal.forceUtf8') });
      if (!hasTab(id)) {
        void pty.kill(); // closed while the shell was still starting: do not leave an orphan process
        return null;
      }
      ptys.set(id, pty);
      pty.onData((d) => deliver(id, d));
      pty.onExit((code) => {
        ptys.delete(id);
        patch(id, { status: 'exited', exitCode: code });
        deliver(id, `\r\n\u001b[2m[Process exited${code != null ? ` with code ${code}` : ''}]\u001b[0m\r\n`);
        exitListeners.forEach((l) => l(id));
      });
      patch(id, { status: 'running', pid: pty.pid });
    } catch (err) {
      patch(id, { status: 'exited', exitCode: 1 });
      const msg = err instanceof Error ? err.message : String(err);
      deliver(id, `\u001b[31mFailed to start ${profile.command}: ${msg}\u001b[0m\r\n`);
      const missing = /ENOENT|not found|cannot find|No such file/i.test(msg);
      notify({
        kind: 'error',
        title: missing ? `Shell not found: ${profile.name}` : `Terminal could not start (${profile.name})`,
        message: missing ? `${profile.command} does not exist or the working directory is gone. Pick another profile in Settings ▸ Terminal.` : msg,
        timeoutMs: 8000,
      });
    }
    return id;
  },

  /** Opens a new tab at `path` (a file's directory is used for files). */
  async openAt(path: string, isFile = false): Promise<string | null> {
    return terminals.create({ cwd: isFile ? dirname(path) : path });
  },

  /** Adds a pane (same shell and cwd) next to `id`. Returns null when the group is full. */
  split(id?: string): Promise<string | null> {
    const from = id ?? useTerminals.getState().activeId;
    return from ? terminals.create({ splitFrom: from }) : terminals.create();
  },

  /** Closes every pane of the tab group that `id` leads/belongs to. */
  closeGroup(id: string): void {
    for (const t of groupOf(useTerminals.getState().tabs, id)) terminals.close(t.id);
  },

  setActive(id: string): void {
    useTerminals.setState({ activeId: id });
  },

  rename(id: string, title: string): void {
    const t = title.trim();
    patch(id, t ? { title: t, customTitle: true } : { customTitle: false });
  },

  close(id: string): void {
    ptys.get(id)?.kill();
    ptys.delete(id);
    sinks.delete(id);
    pending.delete(id);
    pendingChars.delete(id);
    exitListeners.forEach((l) => l(id));
    closeListeners.forEach((l) => l(id));
    useTerminals.setState((s) => {
      const closing = s.tabs.find((t) => t.id === id);
      const tabs = s.tabs.filter((t) => t.id !== id);
      if (s.activeId !== id) return { tabs };
      const sibling = closing ? tabs.filter((t) => t.group === closing.group).pop() : undefined;
      return { tabs, activeId: (sibling ?? tabs[tabs.length - 1])?.id };
    });
  },

  write(id: string, data: string): void {
    ptys.get(id)?.write(data);
  },

  resize(id: string, cols: number, rows: number): void {
    ptys.get(id)?.resize(cols, rows);
  },
};
