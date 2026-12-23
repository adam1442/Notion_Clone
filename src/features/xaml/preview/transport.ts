import { platform } from '@/app/services';
import { dirname } from '@/platform/path';
import type { ProcessHandle } from '@/platform/types';
import { encodeFrame, FrameDecoder } from './frames';

/** One bidirectional JSON message pipe to a preview host (real process or the browser demo). */
export interface HostTransport {
  readonly demo: boolean;
  readonly pid: number | undefined;
  send(json: string): void;
  onMessage(cb: (json: string) => void): void;
  onStderr(cb: (text: string) => void): void;
  onExit(cb: (code: number | null, reason?: string) => void): void;
  kill(): Promise<void>;
}

class ProcessTransport implements HostTransport {
  readonly demo = false;
  private readonly decoder = new FrameDecoder();
  private readonly text = new TextDecoder('utf-8');
  private msg: (j: string) => void = () => undefined;
  private err: (t: string) => void = () => undefined;
  private exit: (c: number | null, r?: string) => void = () => undefined;
  private tail: Promise<unknown> = Promise.resolve();
  private done = false;

  constructor(private readonly h: ProcessHandle) {
    h.onStdout((chunk) => {
      try {
        for (const m of this.decoder.push(chunk)) this.msg(m);
      } catch (e) {
        // Garbage on stdout: the protocol is broken, drop the process (the client restarts it).
        this.decoder.reset();
        this.finish(null, e instanceof Error ? e.message : String(e));
        void this.kill();
      }
    });
    h.onStderr((chunk) => this.err(this.text.decode(chunk, { stream: true })));
    h.onExit((code) => this.finish(code));
  }

  get pid(): number | undefined {
    return this.h.pid;
  }

  private finish(code: number | null, reason?: string): void {
    if (this.done) return;
    this.done = true;
    this.exit(code, reason);
  }

  send(json: string): void {
    const frame = encodeFrame(json);
    this.tail = this.tail.then(() => this.h.write(frame)).catch(() => undefined);
  }

  onMessage(cb: (json: string) => void): void { this.msg = cb; }
  onStderr(cb: (t: string) => void): void { this.err = cb; }
  onExit(cb: (c: number | null, r?: string) => void): void { this.exit = cb; }

  async kill(): Promise<void> {
    try {
      await this.h.kill(true);
    } catch { /* already gone */ }
  }
}

/**
 * `DOTNET_ROLL_FORWARD=LatestMajor`: with .NET 8 AND 10/11 installed the apphost's `RollForward=Major` keeps .NET 8 (Microsoft: "roll forward to the
 * next higher major only if the requested major is missing"), so Grid shorthand / ThemeMode would not work. The csproj also says LatestMajor; the
 * env var wins for hosts built before that change.
 */
export const SPAWN_ENV: Record<string, string> = { DOTNET_DISABLE_GUI_ERRORS: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1', DOTNET_ROLL_FORWARD: 'LatestMajor' };

/**
 * Spawns the host with framed stdio. `DOTNET_DISABLE_GUI_ERRORS=1` keeps the apphost from showing a modal “.NET required” dialog when the
 * desktop runtime is missing (the message then goes to stderr and the process exits) — assumed behaviour of hostfxr, verify on device.
 */
export async function spawnTransport(exe: string): Promise<HostTransport> {
  const h = await platform().process.spawn({
    command: exe, args: [], cwd: dirname(exe), killTreeOnExit: true,
    env: SPAWN_ENV,
  });
  return new ProcessTransport(h);
}
