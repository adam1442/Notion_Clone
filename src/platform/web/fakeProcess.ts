import { Emitter } from '@/core/events';
import { uid } from '@/core/ids';
import type { FileSystemService, ProcessHandle, ProcessService, SpawnOptions } from '../types';
import { runSimDotnet } from './simDotnet';
import { simRegistry } from './simRegistry';

const enc = new TextEncoder();
const dec = new TextDecoder();

class FakeHandle implements ProcessHandle {
  readonly id = uid('proc');
  readonly pid: number;
  readonly exited: Promise<number | null>;
  private readonly out = new Emitter<Uint8Array>();
  private readonly err = new Emitter<Uint8Array>();
  private readonly exit = new Emitter<number | null>();
  private done = false;
  private resolveExit!: (c: number | null) => void;
  killed = false;

  constructor(label: string) {
    this.pid = simRegistry.register(label, 55 * 1024 * 1024);
    this.exited = new Promise((r) => {
      this.resolveExit = r;
    });
  }

  stdout(s: string): void {
    if (!this.done) this.out.fire(enc.encode(s));
  }
  stderr(s: string): void {
    if (!this.done) this.err.fire(enc.encode(s));
  }
  finish(code: number | null): void {
    if (this.done) return;
    this.done = true;
    simRegistry.unregister(this.pid);
    this.exit.fire(code);
    this.resolveExit(code);
  }

  async write(): Promise<void> {}
  async kill(): Promise<void> {
    this.killed = true;
    this.finish(null);
  }
  onStdout = this.out.event;
  onStderr = this.err.event;
  onExit = this.exit.event;
}

/**
 * Web stand-in for `ProcessService`. `dotnet` is SIMULATED (see `simDotnet.ts`): version/SDK queries plus canned
 * build/run/test/new/restore/package output driven by the in-memory file system. Everything else exits 127.
 */
export class FakeProcess implements ProcessService {
  constructor(private readonly fs: FileSystemService) {}

  async spawn(o: SpawnOptions): Promise<ProcessHandle> {
    const h = new FakeHandle(`${o.command} ${o.args.slice(0, 2).join(' ')}`.trim());
    const cmd = o.command.toLowerCase().replace(/\\/g, '/').replace(/\.exe$/, '').split('/').pop() ?? '';
    setTimeout(() => {
      if (cmd !== 'dotnet' && cmd !== 'dotnet-ef') {
        h.stderr(`'${o.command}' is not available in the web demo.\n`);
        h.finish(127);
        return;
      }
      void runSimDotnet(cmd === 'dotnet-ef' ? ['ef', ...o.args] : o.args, (o.cwd ?? 'C:/Demo/SampleSolution').replace(/\\/g, '/'), this.fs, {
        out: (s) => h.stdout(s),
        cancelled: () => h.killed,
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      }).then((code) => h.finish(h.killed ? null : code), (err: unknown) => {
        h.stderr(`${err instanceof Error ? err.message : String(err)}\n`);
        h.finish(1);
      });
    }, 0);
    return h;
  }

  async run(o: SpawnOptions & { timeoutMs?: number }): Promise<{ code: number | null; stdout: string; stderr: string }> {
    const h = await this.spawn(o);
    let stdout = '';
    let stderr = '';
    h.onStdout((c) => (stdout += dec.decode(c)));
    h.onStderr((c) => (stderr += dec.decode(c)));
    const timer = o.timeoutMs ? setTimeout(() => void h.kill(), o.timeoutMs) : null;
    const code = await h.exited;
    if (timer) clearTimeout(timer);
    return { code, stdout, stderr };
  }

  async which(cmd: string): Promise<string | null> {
    return /^dotnet(\.exe)?$/i.test(cmd) ? 'C:/Program Files/dotnet/dotnet.exe' : null;
  }
}
