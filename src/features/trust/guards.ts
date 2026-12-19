/**
 * Service-layer enforcement of Workspace Trust. `installTrustGuards(platform)` replaces the process / pty / lsp
 * services of the live platform object with guarded wrappers, so EVERY caller (build, run, test, EF, debugger,
 * external tools, scratch, XAML preview host, decompiler, …) is covered — not only menu handlers.
 *
 * Fail-closed: in Restricted Mode a process may only start when it is on the short allow-list below
 * (read-only `git`, SDK discovery, `where`, certutil hashing for updates). Git is additionally hardened so that
 * repository-controlled hooks / fsmonitor never run.
 */
import { basename, join } from '@/platform/path';
import type { LanguageServerHost, LspTransport, Platform, ProcessService, PtyService, SpawnOptions } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { isTrusted, notifyRestricted, requireTrust, startTrustTracking, TrustError } from './trustCore';

const cmdName = (c: string): string => basename(c).toLowerCase().replace(/\.(exe|cmd|bat|com)$/, '');
const DOTNET_SAFE = new Set(['--version', '--info', '--list-sdks', '--list-runtimes', '--help', '-h']);
const NEW_LIST = new Set(['list', '--list', '-l', 'search', '--search']);
const HOOKING = /^(commit|merge|rebase|push|pull|checkout|switch|cherry-pick|am|revert|gc)$/;

/** Pure: may this program start while the workspace is restricted? */
export function allowedWhenRestricted(o: { command: string; args: string[] }): boolean {
  const n = cmdName(o.command);
  const a = o.args;
  switch (n) {
    case 'git': return true; // hardened by `hardenGit`
    case 'where': case 'which': return true;
    case 'dotnet': return (a.length === 1 && DOTNET_SAFE.has(a[0])) || (a[0] === 'new' && a.slice(1).some((x) => NEW_LIST.has(x)));
    case 'certutil': return a[0] === '-hashfile';
    case 'reg': return (a[0] ?? '').toLowerCase() === 'query';
    default: return false;
  }
}

let hookNoticeShown = false;

async function hardenGit<T extends SpawnOptions>(p: Platform, o: T): Promise<T> {
  const info = await p.system.info();
  const none = join(info.appDataDir, 'cache', 'no-hooks'); // intentionally non-existent: git finds no hooks there
  const sub = o.args.find((x) => !x.startsWith('-') && !x.includes('=') && !/[\\/]/.test(x));
  if (!hookNoticeShown && sub && HOOKING.test(sub)) {
    hookNoticeShown = true;
    notify({ kind: 'info', title: 'Git hooks were not run', message: 'Restricted Mode disables the repository’s Git hooks. Trust the workspace to run them.', group: 'git', timeoutMs: 6000 });
  }
  return { ...o, args: ['-c', `core.hooksPath=${none}`, '-c', 'core.fsmonitor=false', ...o.args] } as T;
}

export function installTrustGuards(p: Platform): void {
  startTrustTracking();
  const proc = p.process;
  const gate = async <T extends SpawnOptions>(o: T): Promise<T> => {
    if (isTrusted()) return o;
    if (!allowedWhenRestricted(o)) {
      const what = `Running ${cmdName(o.command)}`;
      notifyRestricted(what);
      throw new TrustError(what);
    }
    return cmdName(o.command) === 'git' ? hardenGit(p, o) : o;
  };
  const guardedProcess: ProcessService = {
    which: (c) => proc.which(c),
    spawn: async (o) => proc.spawn(await gate(o)),
    run: async (o) => proc.run(await gate(o)),
  };
  p.process = guardedProcess;

  const pty = p.pty;
  const guardedPty: PtyService = {
    detectShells: () => pty.detectShells(),
    create: async (o) => { requireTrust('Terminal'); return pty.create(o); },
  };
  p.pty = guardedPty;

  const lsp = p.lsp;
  const guardedLsp: LanguageServerHost = {
    provisioner: lsp.provisioner,
    createTransport(kind) {
      const t = lsp.createTransport(kind);
      if (kind === 'demo') return t;
      const wrapped: LspTransport = {
        start: async (l) => { requireTrust('The C# language server'); return t.start(l); },
        send: (j) => t.send(j),
        onMessage: (cb) => t.onMessage(cb),
        onLog: (cb) => t.onLog(cb),
        onExit: (cb) => t.onExit(cb),
        stop: () => t.stop(),
        pid: () => t.pid(),
      };
      return wrapped;
    },
  };
  p.lsp = guardedLsp;
}
