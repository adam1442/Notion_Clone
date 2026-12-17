import { create } from 'zustand';
import { platform } from '@/app/services';
import { looksLikeAuthFailure } from '../parsers/diff';
import { getGitSettings } from '../settings';
import { GitError, type Cancellable, type CommandLogEntry } from '../types';

/* ───────────── Command log (ring buffer, feeds the Console tab) ───────────── */
const RING = 500;
interface ConsoleState {
  entries: CommandLogEntry[];
}
export const useGitConsole = create<ConsoleState>(() => ({ entries: [] }));
let seq = 0;

function logStart(cwd: string, command: string, quiet: boolean): number {
  const id = ++seq;
  const e: CommandLogEntry = { id, time: Date.now(), cwd, command, code: null, ms: 0, stderr: '', running: true, quiet };
  useGitConsole.setState((s) => ({ entries: s.entries.length >= RING ? [...s.entries.slice(s.entries.length - RING + 1), e] : [...s.entries, e] }));
  return id;
}

function logEnd(id: number, code: number | null, ms: number, stderr: string): void {
  useGitConsole.setState((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, code, ms, stderr: stderr.slice(0, 4000), running: false } : e)) }));
}

export function clearGitConsole(): void {
  useGitConsole.setState({ entries: [] });
}

/* ───────────── Per-repository queue: reads parallel (≤3), writes exclusive ───────────── */
export const MAX_PARALLEL_READS = 3;

export class RepoQueue {
  private readers = 0;
  private writer = false;
  private q: { write: boolean; start: () => void }[] = [];

  run<T>(write: boolean, fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.q.push({
        write,
        start: () => {
          fn()
            .then(resolve, reject)
            .finally(() => {
              if (write) this.writer = false;
              else this.readers--;
              this.pump();
            });
        },
      });
      this.pump();
    });
  }

  get pending(): number {
    return this.q.length;
  }

  private pump(): void {
    while (this.q.length > 0) {
      const n = this.q[0];
      if (!n) return;
      if (n.write) {
        if (this.writer || this.readers > 0) return;
        this.writer = true;
      } else {
        if (this.writer || this.readers >= MAX_PARALLEL_READS) return;
        this.readers++;
      }
      this.q.shift();
      n.start();
    }
  }
}

const queues = new Map<string, RepoQueue>();
export function queueFor(root: string): RepoQueue {
  let q = queues.get(root);
  if (!q) {
    q = new RepoQueue();
    queues.set(root, q);
  }
  return q;
}

/* ───────────── Process execution ───────────── */
export interface RunOpts {
  write?: boolean;
  /** Read-only status poll: adds --no-optional-locks and hides the entry from the default console view. */
  quiet?: boolean;
  token?: Cancellable;
  timeoutMs?: number;
  maxBytes?: number;
  env?: Record<string, string>;
  onStderr?(text: string): void;
}

export interface RawResult {
  code: number | null;
  stdout: Uint8Array;
  stderr: string;
}

export const GLOBAL_ARGS = ['-c', 'core.quotepath=false', '-c', 'color.ui=false', '-c', 'gc.auto=0', '-c', 'i18n.logOutputEncoding=UTF-8', '-c', 'core.safecrlf=false'];
export const BASE_ENV: Record<string, string> = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LC_ALL: 'C', LANG: 'C.UTF-8', LANGUAGE: 'C', GIT_PAGER: 'cat', GIT_EDITOR: 'true', GIT_SEQUENCE_EDITOR: 'true' };

export function buildArgs(args: readonly string[], quiet: boolean): string[] {
  return [...(quiet ? ['--no-optional-locks'] : []), ...GLOBAL_ARGS, ...args];
}

export function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const c of chunks) n += c.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

const decoder = new TextDecoder('utf-8');
export const decodeUtf8 = (b: Uint8Array): string => decoder.decode(b);

async function spawnGit(cwd: string, args: string[], o: RunOpts): Promise<RawResult> {
  const exe = getGitSettings().executablePath || 'git';
  const full = buildArgs(args, !!o.quiet);
  const id = logStart(cwd, `git ${args.join(' ')}`, !!o.quiet);
  const started = performance.now();
  if (o.token?.isCancellationRequested) {
    logEnd(id, null, 0, 'cancelled');
    throw new GitError('Cancelled', '', null);
  }
  const h = await platform().process.spawn({ command: exe, args: full, cwd, env: { ...BASE_ENV, ...o.env }, killTreeOnExit: true });
  const out: Uint8Array[] = [];
  const err: string[] = [];
  let bytes = 0;
  const max = o.maxBytes ?? 64 * 1024 * 1024;
  let aborted: string | null = null;
  const kill = (why: string): void => {
    if (aborted) return;
    aborted = why;
    void h.kill(true);
  };
  h.onStdout((c) => {
    bytes += c.length;
    if (bytes > max) return kill('Output too large');
    out.push(c);
  });
  h.onStderr((c) => {
    const t = decodeUtf8(c);
    if (err.join('').length < 200_000) err.push(t);
    o.onStderr?.(t);
  });
  const offCancel = o.token?.onCancellationRequested(() => kill('Cancelled'));
  const timer = setTimeout(() => kill('Timed out'), o.timeoutMs ?? 120_000);
  let code: number | null;
  try {
    code = await h.exited;
  } finally {
    clearTimeout(timer);
    offCancel?.();
  }
  const stderr = err.join('');
  logEnd(id, code, Math.round(performance.now() - started), aborted ?? stderr);
  if (aborted) throw new GitError(aborted, stderr, code, false, `git ${args.join(' ')}`);
  return { code, stdout: concatChunks(out), stderr };
}

/** Runs git through the per-repo queue. Never throws for a non-zero exit (callers decide); throws on cancel/timeout/spawn failure. */
export function gitRun(root: string, args: string[], o: RunOpts = {}): Promise<RawResult> {
  return queueFor(root).run(!!o.write, () => spawnGit(root, args, o));
}

/** Convenience: stdout as text, throws GitError (with auth detection) on non-zero exit unless the code is in `ok`. */
export async function gitText(root: string, args: string[], o: RunOpts & { ok?: number[] } = {}): Promise<string> {
  const r = await gitRun(root, args, o);
  const okCodes = o.ok ?? [0];
  if (r.code === null || !okCodes.includes(r.code)) {
    const msg = r.stderr.trim().split('\n').filter(Boolean).slice(-3).join('\n') || `git exited with code ${String(r.code)}`;
    throw new GitError(msg, r.stderr, r.code, looksLikeAuthFailure(r.stderr), `git ${args.join(' ')}`);
  }
  return decodeUtf8(r.stdout);
}
