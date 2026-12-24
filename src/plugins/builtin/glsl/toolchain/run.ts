// One way to start an external tool: argument arrays (never a shell), a timeout that kills the process tree, an
// output cap, cancellation and a global concurrency limit.
import type { ProcessHandle, ProcessService } from '@/platform/types';

export const DEFAULT_TIMEOUT_MS = 20_000;
export const DEFAULT_MAX_OUTPUT = 1024 * 1024;
/** How long to wait for the exit event after a kill before giving up on it. */
const KILL_GRACE_MS = 2_000;

export interface ToolRun {
  command: string;
  args: string[];
  cwd?: string;
  timeoutMs?: number;
  maxBytes?: number;
  signal?: AbortSignal;
  /** The shader behind a temporary input file, for links in the output log. */
  sourcePath?: string;
}

export interface ToolResult {
  code: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  timedOut: boolean;
  cancelled: boolean;
  /** The process could not be started (missing file, Restricted Mode, …). */
  error: string | null;
  ms: number;
}

export type RunListener = (run: ToolRun, result: ToolResult) => void;

class Capture {
  private readonly chunks: Uint8Array[] = [];
  private size = 0;
  truncated = false;

  constructor(private readonly max: number) {}

  push(chunk: Uint8Array): void {
    const room = this.max - this.size;
    if (chunk.length > room) this.truncated = true;
    if (room <= 0) return;
    const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
    this.chunks.push(part);
    this.size += part.length;
  }

  text(): string {
    const all = new Uint8Array(this.size);
    let at = 0;
    for (const chunk of this.chunks) {
      all.set(chunk, at);
      at += chunk.length;
    }
    return new TextDecoder().decode(all).replace(/\r\n/g, '\n');
  }
}

const empty = (patch: Partial<ToolResult>): ToolResult => ({ code: null, stdout: '', stderr: '', truncated: false, timedOut: false, cancelled: false, error: null, ms: 0, ...patch });

export class ToolRunner {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly process: () => ProcessService,
    private readonly onFinished: RunListener = () => undefined,
    private readonly limit = 2,
  ) {}

  async run(run: ToolRun): Promise<ToolResult> {
    if (!(await this.acquire(run.signal))) return empty({ cancelled: true });
    try {
      const result = await this.execute(run);
      this.onFinished(run, result);
      return result;
    } finally {
      this.release();
    }
  }

  private acquire(signal?: AbortSignal): Promise<boolean> {
    if (signal?.aborted) return Promise.resolve(false);
    if (this.active < this.limit) {
      this.active++;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const start = (): void => {
        signal?.removeEventListener('abort', abort);
        this.active++;
        resolve(true);
      };
      const abort = (): void => {
        const index = this.waiting.indexOf(start);
        if (index >= 0) this.waiting.splice(index, 1);
        resolve(false);
      };
      this.waiting.push(start);
      signal?.addEventListener('abort', abort, { once: true });
    });
  }

  private release(): void {
    this.active--;
    this.waiting.shift()?.();
  }

  private async execute(run: ToolRun): Promise<ToolResult> {
    const started = Date.now();
    let handle: ProcessHandle;
    try {
      handle = await this.process().spawn({ command: run.command, args: run.args, cwd: run.cwd, killTreeOnExit: true });
    } catch (e) {
      return empty({ error: e instanceof Error ? e.message : String(e), ms: Date.now() - started });
    }
    const out = new Capture(run.maxBytes ?? DEFAULT_MAX_OUTPUT);
    const err = new Capture(run.maxBytes ?? DEFAULT_MAX_OUTPUT);
    const offOut = handle.onStdout((c) => out.push(c));
    const offErr = handle.onStderr((c) => err.push(c));
    let timedOut = false;
    let cancelled = false;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    let forced!: (code: null) => void;
    const abandoned = new Promise<null>((resolve) => (forced = resolve));
    const kill = (): void => {
      void handle.kill(true).catch(() => undefined);
      giveUp ??= setTimeout(() => forced(null), KILL_GRACE_MS);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, run.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const abort = (): void => {
      cancelled = true;
      kill();
    };
    run.signal?.addEventListener('abort', abort, { once: true });
    if (run.signal?.aborted) abort();
    try {
      const code = await Promise.race([handle.exited, abandoned]);
      return {
        code,
        stdout: out.text(),
        stderr: err.text(),
        truncated: out.truncated || err.truncated,
        timedOut,
        cancelled,
        error: null,
        ms: Date.now() - started,
      };
    } finally {
      clearTimeout(timer);
      if (giveUp) clearTimeout(giveUp);
      run.signal?.removeEventListener('abort', abort);
      offOut();
      offErr();
    }
  }
}

/** One sentence for a run that did not finish normally, else null. */
export function failureOf(tool: string, r: ToolResult): string | null {
  if (r.error) return `${tool} could not be started: ${r.error}`;
  if (r.cancelled) return `${tool} was cancelled.`;
  if (r.timedOut) return `${tool} did not finish in time and was stopped.`;
  return null;
}
