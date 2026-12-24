// Scripted `ProcessService` double and helpers. The script sees each spawn and decides output, files and timing.
import { MemoryFs } from '@/platform/web/memoryFs';
import type { ProcessHandle, ProcessService, SpawnOptions } from '@/platform/types';

export interface Script {
  stdout?: string;
  stderr?: string;
  code?: number;
  delayMs?: number;
  /** Never exits until killed. */
  hang?: boolean;
  /** Killing does not produce an exit event. */
  unkillable?: boolean;
}

export type Handler = (o: SpawnOptions) => Script | Promise<Script>;

const encode = (s: string): Uint8Array => new TextEncoder().encode(s);

export class FakeProcessService implements ProcessService {
  readonly calls: SpawnOptions[] = [];
  readonly killed: SpawnOptions[] = [];
  running = 0;
  maxRunning = 0;
  path: Record<string, string> = {};

  constructor(public handler: Handler = () => ({})) {}

  async spawn(o: SpawnOptions): Promise<ProcessHandle> {
    this.calls.push(o);
    const script = await this.handler(o);
    this.running++;
    this.maxRunning = Math.max(this.maxRunning, this.running);
    const out: ((c: Uint8Array) => void)[] = [];
    const err: ((c: Uint8Array) => void)[] = [];
    let done = false;
    let resolve!: (c: number | null) => void;
    const exited = new Promise<number | null>((r) => (resolve = r));
    const finish = (code: number | null): void => {
      if (done) return;
      done = true;
      this.running--;
      resolve(code);
    };
    if (!script.hang) {
      setTimeout(() => {
        if (script.stdout) out.forEach((cb) => cb(encode(script.stdout!)));
        if (script.stderr) err.forEach((cb) => cb(encode(script.stderr!)));
        finish(script.code ?? 0);
      }, script.delayMs ?? 0);
    }
    return {
      id: String(this.calls.length),
      write: async () => undefined,
      kill: async () => {
        this.killed.push(o);
        if (!script.unkillable) finish(null);
      },
      onStdout: (cb) => (out.push(cb), () => undefined),
      onStderr: (cb) => (err.push(cb), () => undefined),
      onExit: () => () => undefined,
      exited,
    };
  }

  async run(): Promise<{ code: number | null; stdout: string; stderr: string }> {
    throw new Error('the toolchain must use spawn (timeouts, caps and cancellation)');
  }

  async which(cmd: string): Promise<string | null> {
    return this.path[cmd] ?? null;
  }
}

export async function memory(files: Record<string, string | Uint8Array> = {}): Promise<MemoryFs> {
  const fs = new MemoryFs();
  for (const [path, content] of Object.entries(files)) {
    const data = typeof content === 'string' ? encode(content) : content;
    await fs.mkdir(path.slice(0, path.lastIndexOf('/')), true);
    await fs.writeBytes(path, data);
  }
  return fs;
}

export const readText = async (fs: MemoryFs, path: string): Promise<string> => new TextDecoder().decode(await fs.readBytes(path));

/** The value following a flag, or null. */
export const argAfter = (args: readonly string[], flag: string): string | null => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
