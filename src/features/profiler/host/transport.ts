import { platform } from '@/app/services';
import { dirname } from '@/platform/path';
import type { ProcessHandle } from '@/platform/types';
import { MAX_LINE_BYTES } from './protocol';
import type { HostCommand } from './locate';

/** One bidirectional JSON-lines pipe to a profiler host (real process or a test fake). */
export interface HostTransport {
  readonly pid: number | undefined;
  send(json: string): void;
  onMessage(cb: (line: string) => void): void;
  onStderr(cb: (text: string) => void): void;
  onExit(cb: (code: number | null, reason?: string) => void): void;
  /**
   * Ends the host process only, never its children: an app it launched belongs to the user.
   * `graceMs` lets a host that is shutting down exit by itself first (it may still be saving a recording).
   */
  kill(graceMs?: number): Promise<void>;
}

/** Splits stdout bytes on '\n'. Works on bytes so a multi-byte character may be split across chunks. */
export class LineDecoder {
  private parts: Uint8Array[] = [];
  private size = 0;
  private readonly utf8 = new TextDecoder('utf-8');

  constructor(private readonly maxBytes = MAX_LINE_BYTES) {}

  push(chunk: Uint8Array): string[] {
    const out: string[] = [];
    let start = 0;
    for (;;) {
      const nl = chunk.indexOf(10, start);
      const piece = chunk.subarray(start, nl < 0 ? chunk.length : nl);
      if (this.size + piece.length > this.maxBytes) {
        this.reset();
        throw new Error(`The profiler sent a line longer than ${this.maxBytes} bytes.`);
      }
      if (nl < 0) {
        if (piece.length) { this.parts.push(piece.slice()); this.size += piece.length; }
        return out;
      }
      const line = new Uint8Array(this.size + piece.length);
      let at = 0;
      for (const p of this.parts) { line.set(p, at); at += p.length; }
      line.set(piece, at);
      this.parts = [];
      this.size = 0;
      const text = this.utf8.decode(line).replace(/\r$/, '');
      if (text) out.push(text);
      start = nl + 1;
    }
  }

  reset(): void { this.parts = []; this.size = 0; }
}

export class ProcessTransport implements HostTransport {
  private readonly decoder = new LineDecoder();
  private readonly text = new TextDecoder('utf-8');
  private msg: (l: string) => void = () => undefined;
  private err: (t: string) => void = () => undefined;
  private exit: (c: number | null, r?: string) => void = () => undefined;
  private tail: Promise<unknown> = Promise.resolve();
  private done = false;
  private gone: () => void = () => undefined;
  private readonly exited = new Promise<void>((resolve) => { this.gone = resolve; });

  constructor(private readonly h: ProcessHandle) {
    h.onStdout((chunk) => {
      try {
        for (const line of this.decoder.push(chunk)) this.msg(line);
      } catch (e) {
        this.finish(null, e instanceof Error ? e.message : String(e));
        void this.kill();
      }
    });
    h.onStderr((chunk) => this.err(this.text.decode(chunk, { stream: true })));
    h.onExit((code) => { this.gone(); this.finish(code); });
  }

  get pid(): number | undefined { return this.h.pid; }

  private finish(code: number | null, reason?: string): void {
    if (this.done) return;
    this.done = true;
    this.exit(code, reason);
  }

  send(json: string): void {
    this.tail = this.tail.then(() => this.h.write(`${json}\n`)).catch(() => undefined);
  }

  onMessage(cb: (l: string) => void): void { this.msg = cb; }
  onStderr(cb: (t: string) => void): void { this.err = cb; }
  onExit(cb: (c: number | null, r?: string) => void): void { this.exit = cb; }

  async kill(graceMs = 0): Promise<void> {
    if (graceMs > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const exitedInTime = await Promise.race([
        this.exited.then(() => true),
        new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), graceMs); }),
      ]);
      clearTimeout(timer);
      if (exitedInTime) return;
    }
    // `false`: a tree kill (taskkill /T) would also close the app the user launched through the profiler.
    try { await this.h.kill(false); } catch { /* already gone */ }
  }
}

/**
 * `DOTNET_DISABLE_GUI_ERRORS` keeps the apphost from showing a modal “.NET required” dialog. No roll-forward here
 * (ProfilerHost.csproj has `RollForward`): a launched app would inherit it. See `LaunchedTarget.ApplyEnvironment`.
 */
export const SPAWN_ENV: Record<string, string> = { DOTNET_DISABLE_GUI_ERRORS: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1', DOTNET_GCConserveMemory: '5' };

export async function spawnTransport(cmd: HostCommand): Promise<HostTransport> {
  const h = await platform().process.spawn({ command: cmd.command, args: cmd.args, cwd: dirname(cmd.path), killTreeOnExit: false, env: SPAWN_ENV });
  return new ProcessTransport(h);
}
