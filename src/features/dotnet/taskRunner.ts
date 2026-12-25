import { detachString } from '@/core/strings';
import { create } from 'zustand';
import { platform } from '@/app/services';
import type { CancellationToken } from '@/core/async';
import { createLogger } from '@/core/log';
import { uid } from '@/core/ids';
import type { ProcessHandle } from '@/platform/types';
import { notify } from '@/state/notifications.store';

const log = createLogger('task');

/* ------------------------------------------------------------------ bounded line buffer */

/** Bounded line buffer: keeps the newest `max` lines and counts what was dropped. */
export class LineRing {
  private buf: string[] = [];
  private head = 0;
  dropped = 0;
  total = 0;

  constructor(readonly max: number) {}

  push(line: string): void {
    this.total++;
    this.buf.push(line);
    if (this.buf.length - this.head > this.max) {
      this.head++;
      this.dropped++;
      if (this.head > this.max) {
        this.buf = this.buf.slice(this.head);
        this.head = 0;
      }
    }
  }

  get length(): number {
    return this.buf.length - this.head;
  }

  at(i: number): string {
    return this.buf[this.head + i];
  }

  lines(): string[] {
    return this.head === 0 ? this.buf.slice() : this.buf.slice(this.head);
  }

  /** Lines prefixed with a truncation notice when older output was dropped. */
  linesWithNotice(): string[] {
    const l = this.lines();
    return this.dropped > 0 ? [`… ${this.dropped} earlier line(s) were dropped (buffer limit ${this.max}) …`, ...l] : l;
  }

  clear(): void {
    this.buf = [];
    this.head = 0;
    this.dropped = 0;
    this.total = 0;
  }
}

/* ------------------------------------------------------------------ decoding & line splitting */

/** UTF-8 stream decoder; a chunk that is not valid UTF-8 (OEM/ANSI code page output) falls back to windows-1252. */
export class FallbackDecoder {
  private utf8 = new TextDecoder('utf-8', { fatal: true });
  private legacy: TextDecoder | null = null;

  decode(chunk: Uint8Array): string {
    try {
      return this.utf8.decode(chunk, { stream: true });
    } catch {
      this.utf8 = new TextDecoder('utf-8', { fatal: true });
      try {
        this.legacy ??= new TextDecoder('windows-1252');
      } catch {
        this.legacy = new TextDecoder('utf-8');
      }
      return this.legacy.decode(chunk);
    }
  }

  flush(): string {
    try {
      return this.utf8.decode();
    } catch {
      return '';
    }
  }
}

/** Splits text into lines across chunk boundaries. A lone `\r` means “overwrite”: only the text after it is kept. */
export class LineSplitter {
  private pending = '';

  push(text: string, emit: (line: string) => void): void {
    const data = this.pending + text;
    let start = 0;
    for (let i = 0; i < data.length; i++) {
      if (data.charCodeAt(i) === 10) {
        emit(cleanLine(data.slice(start, i)));
        start = i + 1;
      }
    }
    this.pending = data.slice(start);
    if (this.pending.length > 64 * 1024) {
      emit(cleanLine(this.pending));
      this.pending = '';
    }
  }

  flush(emit: (line: string) => void): void {
    if (this.pending) emit(cleanLine(this.pending));
    this.pending = '';
  }
}

function cleanLine(raw: string): string {
  let s = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
  const i = s.lastIndexOf('\r');
  if (i >= 0 && i < s.length - 1) s = s.slice(i + 1);
  // Consumers keep lines (ring buffers, diagnostics, URLs) long after the output chunk is gone.
  return detachString(s);
}

/* ------------------------------------------------------------------ registry (feeds the Services window) */

export type TaskKind = 'build' | 'run' | 'restore' | 'test' | 'nuget' | 'dotnet' | 'other';

export interface ActiveTask {
  id: string;
  label: string;
  kind: TaskKind;
  pid?: number;
  startedAt: number;
  commandLine: string;
}

interface TaskRegistry {
  tasks: ActiveTask[];
}
export const useActiveTasks = create<TaskRegistry>(() => ({ tasks: [] }));
const cancelers = new Map<string, () => Promise<void>>();

export const taskRegistry = {
  list: (): ActiveTask[] => useActiveTasks.getState().tasks,
  cancel: (id: string): Promise<void> => cancelers.get(id)?.() ?? Promise.resolve(),
  cancelAll: (): Promise<void[]> => Promise.all(Array.from(cancelers.values()).map((c) => c())),
};

/* ------------------------------------------------------------------ TaskRunner */

export interface TaskOptions {
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  label?: string;
  kind?: TaskKind;
  /** Ring-buffer size (default 20 000 lines). */
  maxLines?: number;
  token?: CancellationToken;
  onLine?(line: string, stream: 'stdout' | 'stderr'): void;
}

export interface TaskResult {
  code: number | null;
  cancelled: boolean;
  durationMs: number;
  /** True when the ring buffer dropped lines. */
  truncated: boolean;
  /** Set when the process could not be started. */
  error?: string;
}

export interface TaskHandle {
  id: string;
  ring: LineRing;
  pid(): number | undefined;
  write(data: string): Promise<void>;
  cancel(): Promise<void>;
  done: Promise<TaskResult>;
}

export const DEFAULT_MAX_LINES = 20000;

/** Spawns a process through `ProcessService`, streams decoded lines, bounds memory and supports tree-kill cancellation. */
export function startTask(o: TaskOptions): TaskHandle {
  const id = uid('task');
  const ring = new LineRing(o.maxLines ?? DEFAULT_MAX_LINES);
  const startedAt = Date.now();
  let handle: ProcessHandle | null = null;
  let cancelled = false;
  let resolveDone!: (r: TaskResult) => void;
  const done = new Promise<TaskResult>((r) => (resolveDone = r));
  const commandLine = [o.command, ...o.args].join(' ');

  const finish = (code: number | null, error?: string): void => {
    cancelers.delete(id);
    useActiveTasks.setState((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }));
    resolveDone({ code, cancelled, durationMs: Date.now() - startedAt, truncated: ring.dropped > 0, error });
  };

  const cancel = async (): Promise<void> => {
    cancelled = true;
    try {
      await handle?.kill(true);
    } catch (err) {
      log.warn(`kill failed for ${o.label ?? o.command}`, err);
    }
  };
  cancelers.set(id, cancel);
  useActiveTasks.setState((s) => ({ tasks: [...s.tasks, { id, label: o.label ?? o.command, kind: o.kind ?? 'other', startedAt, commandLine }] }));
  o.token?.onCancellationRequested(() => void cancel());

  void (async () => {
    try {
      handle = await platform().process.spawn({ command: o.command, args: o.args, cwd: o.cwd, env: o.env, killTreeOnExit: true });
      if (cancelled) {
        await handle.kill(true);
      }
      const pid = handle.pid;
      useActiveTasks.setState((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, pid } : t)) }));
      const attach = (stream: 'stdout' | 'stderr', subscribe: (cb: (c: Uint8Array) => void) => () => void): (() => void) => {
        const dec = new FallbackDecoder();
        const split = new LineSplitter();
        const emit = (line: string): void => {
          ring.push(line);
          try {
            o.onLine?.(line, stream);
          } catch (err) {
            log.error('onLine handler threw', err);
          }
        };
        subscribe((chunk) => split.push(dec.decode(chunk), emit));
        return () => {
          split.push(dec.flush(), emit);
          split.flush(emit);
        };
      };
      // Arrow wrappers keep `this` bound: the native handle's methods read `this.out` / `this.err`.
      const live = handle;
      const flushOut = attach('stdout', (cb) => live.onStdout(cb));
      const flushErr = attach('stderr', (cb) => live.onStderr(cb));
      const code = await handle.exited;
      flushOut();
      flushErr();
      finish(code);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      ring.push(`Failed to start '${o.command}': ${msg}`);
      o.onLine?.(`Failed to start '${o.command}': ${msg}`, 'stderr');
      if (/ENOENT|not found|cannot find|No such file/i.test(msg)) {
        const exe = (o.command.split(/[\\/]/).pop() ?? o.command).replace(/\.(exe|cmd|bat)$/i, '');
        notify({
          kind: 'error',
          title: `${exe} not found`,
          message: exe === 'dotnet' ? 'Install the .NET SDK (https://dotnet.microsoft.com/download) or set Settings ▸ Build, Execution ▸ .NET ▸ dotnet path.' : `'${o.command}' could not be started. Check that it is installed and on PATH.`,
          timeoutMs: 9000,
        });
      }
      finish(null, msg);
    }
  })();

  return {
    id,
    ring,
    pid: () => handle?.pid,
    write: async (data) => {
      await handle?.write(data);
    },
    cancel,
    done,
  };
}

/** Convenience: run to completion and return the captured (bounded) lines. */
export async function runTask(o: TaskOptions): Promise<TaskResult & { lines: string[] }> {
  const h = startTask(o);
  const r = await h.done;
  return { ...r, lines: h.ring.lines() };
}
