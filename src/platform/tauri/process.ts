import type { ProcessHandle, ProcessService, SpawnOptions, Unsubscribe } from '../types';
import { base64ToBytes, bytesToBase64, EventRouter, invoke, newId } from './core';

interface BytesPayload { id: string; data: string }
interface ExitPayload { id: string; code: number | null }

const stdoutRouter = new EventRouter<BytesPayload>('process://stdout');
const stderrRouter = new EventRouter<BytesPayload>('process://stderr');
const exitRouter = new EventRouter<ExitPayload>('process://exit');

const BACKLOG_LIMIT = 4 * 1024 * 1024;

/** Delivers chunks to subscribers; output that arrives before the first subscriber is replayed to it. */
class ByteChannel {
  private readonly subs = new Set<(c: Uint8Array) => void>();
  private backlog: Uint8Array[] | null = [];
  private backlogBytes = 0;

  push(c: Uint8Array): void {
    if (this.subs.size > 0) {
      for (const s of [...this.subs]) s(c);
    } else if (this.backlog) {
      this.backlog.push(c);
      this.backlogBytes += c.length;
      while (this.backlogBytes > BACKLOG_LIMIT && this.backlog.length > 1) this.backlogBytes -= this.backlog.shift()!.length;
    }
  }

  subscribe(cb: (c: Uint8Array) => void): Unsubscribe {
    const first = this.subs.size === 0;
    this.subs.add(cb);
    if (first && this.backlog) {
      const pending = this.backlog;
      this.backlog = null;
      for (const c of pending) cb(c);
    }
    return () => void this.subs.delete(cb);
  }
}

class NativeProcess implements ProcessHandle {
  pid?: number;
  readonly out = new ByteChannel();
  readonly err = new ByteChannel();
  readonly exited: Promise<number | null>;
  private exitCode: number | null | undefined;
  private readonly exitSubs = new Set<(c: number | null) => void>();
  private resolveExit!: (c: number | null) => void;

  constructor(readonly id: string) {
    this.exited = new Promise((r) => (this.resolveExit = r));
  }

  /** Called once by the exit event. */
  finish(code: number | null): void {
    if (this.exitCode !== undefined) return;
    this.exitCode = code;
    this.resolveExit(code);
    for (const s of [...this.exitSubs]) s(code);
    this.exitSubs.clear();
  }

  async write(data: Uint8Array | string): Promise<void> {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    await invoke<void>('process_write_stdin', { id: this.id, data: bytesToBase64(bytes) });
  }

  async kill(tree = true): Promise<void> {
    await invoke<void>('process_kill', { id: this.id, tree });
  }

  onStdout(cb: (chunk: Uint8Array) => void): Unsubscribe {
    return this.out.subscribe(cb);
  }

  onStderr(cb: (chunk: Uint8Array) => void): Unsubscribe {
    return this.err.subscribe(cb);
  }

  onExit(cb: (code: number | null) => void): Unsubscribe {
    if (this.exitCode !== undefined) {
      const code = this.exitCode;
      queueMicrotask(() => cb(code));
      return () => undefined;
    }
    this.exitSubs.add(cb);
    return () => void this.exitSubs.delete(cb);
  }
}

const toRust = (o: SpawnOptions & { timeoutMs?: number }) => ({
  command: o.command,
  args: o.args ?? [],
  cwd: o.cwd,
  env: o.env ?? {},
  killTreeOnExit: o.killTreeOnExit ?? false,
  timeoutMs: o.timeoutMs,
});

export class TauriProcess implements ProcessService {
  async spawn(o: SpawnOptions): Promise<ProcessHandle> {
    // The id is chosen here so the routes exist before the first byte can be produced.
    const id = newId('p');
    const proc = new NativeProcess(id);
    const offs = await Promise.all([
      stdoutRouter.add(id, (p) => proc.out.push(base64ToBytes(p.data))),
      stderrRouter.add(id, (p) => proc.err.push(base64ToBytes(p.data))),
      exitRouter.add(id, (p) => {
        proc.finish(p.code);
        offs.forEach((off) => off()); // the exit event is emitted after both streams were flushed
      }),
    ]);
    try {
      const r = await invoke<{ id: string; pid: number }>('process_spawn', { id, options: toRust(o) });
      proc.pid = r.pid;
    } catch (e) {
      offs.forEach((off) => off());
      throw e;
    }
    return proc;
  }

  run(o: SpawnOptions & { timeoutMs?: number }): Promise<{ code: number | null; stdout: string; stderr: string }> {
    return invoke('process_run', { options: toRust(o) });
  }

  async which(cmd: string): Promise<string | null> {
    return (await invoke<string | null>('process_which', { command: cmd })) ?? null;
  }

  async disposeAll(): Promise<void> {
    await invoke<void>('process_dispose_all').catch(() => undefined);
  }
}
