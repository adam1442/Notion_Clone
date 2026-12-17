import type { PtyHandle, PtyOptions, PtyService, ShellProfile, Unsubscribe } from '../types';
import { base64ToBytes, EventRouter, invoke, newId } from './core';

interface DataPayload { id: string; data: string }
interface ExitPayload { id: string; code: number | null }
interface ErrorPayload { id: string; message: string }

// ONE native listener per event name (EventRouter), fan-out by session id; unlistened with the last session.
const dataRouter = new EventRouter<DataPayload>('pty://data');
const exitRouter = new EventRouter<ExitPayload>('pty://exit');
const errorRouter = new EventRouter<ErrorPayload>('pty://error');

/** Output that arrives before the first subscriber is replayed to it (bounded, newest wins). */
const BACKLOG_CHARS = 1024 * 1024;

const live = new Set<NativePty>();

class NativePty implements PtyHandle {
  pid?: number;
  private readonly decoder = new TextDecoder('utf-8'); // streaming: multi-byte characters may span events
  private readonly dataSubs = new Set<(d: string) => void>();
  private readonly exitSubs = new Set<(c: number | null) => void>();
  private backlog: string[] | null = [];
  private backlogChars = 0;
  private exitCode: number | null | undefined;
  private offs: Unsubscribe[] = [];
  // writes are coalesced per tick and sent one at a time, so keystrokes can never be reordered
  private pendingInput = '';
  private writing = false;
  private lastSize = '';

  constructor(readonly id: string) {}

  /** Registers the event routes; resolves once the native listeners are active (before the shell exists). */
  async attach(): Promise<void> {
    this.offs = await Promise.all([
      dataRouter.add(this.id, (p) => this.pushData(this.decoder.decode(base64ToBytes(p.data), { stream: true }))),
      errorRouter.add(this.id, (p) => this.pushData(`\r\n\u001b[31m[terminal error] ${p.message}\u001b[0m\r\n`)),
      exitRouter.add(this.id, (p) => this.finish(p.code)),
    ]);
    live.add(this);
  }

  detach(): void {
    this.offs.forEach((off) => off());
    this.offs = [];
    live.delete(this);
  }

  private pushData(text: string): void {
    if (!text) return;
    if (this.dataSubs.size > 0) {
      for (const s of [...this.dataSubs]) s(text);
      return;
    }
    if (!this.backlog) return;
    this.backlog.push(text);
    this.backlogChars += text.length;
    while (this.backlogChars > BACKLOG_CHARS && this.backlog.length > 1) this.backlogChars -= this.backlog.shift()!.length;
  }

  private finish(code: number | null): void {
    if (this.exitCode !== undefined) return;
    this.pushData(this.decoder.decode()); // flush a dangling partial character
    this.exitCode = code;
    this.detach(); // the exit event is emitted after the last data event
    for (const s of [...this.exitSubs]) s(code);
    this.exitSubs.clear();
  }

  write(data: string): void {
    if (this.exitCode !== undefined || !data) return;
    this.pendingInput += data;
    if (!this.writing) {
      this.writing = true;
      queueMicrotask(() => void this.flushInput());
    }
  }

  private async flushInput(): Promise<void> {
    try {
      while (this.pendingInput && this.exitCode === undefined) {
        const data = this.pendingInput;
        this.pendingInput = '';
        await invoke<void>('pty_write', { id: this.id, data }).catch(() => undefined); // session ended mid-write
      }
    } finally {
      this.writing = false;
    }
  }

  resize(cols: number, rows: number): void {
    if (this.exitCode !== undefined) return;
    const c = Math.max(1, Math.floor(cols));
    const r = Math.max(1, Math.floor(rows));
    const key = `${c}x${r}`;
    if (key === this.lastSize) return;
    this.lastSize = key;
    void invoke<void>('pty_resize', { id: this.id, cols: c, rows: r }).catch(() => undefined);
  }

  kill(): void {
    if (this.exitCode !== undefined) return;
    void invoke<void>('pty_kill', { id: this.id }).catch(() => undefined); // the exit event follows and detaches
  }

  onData(cb: (d: string) => void): Unsubscribe {
    const first = this.dataSubs.size === 0;
    this.dataSubs.add(cb);
    if (first && this.backlog) {
      const pending = this.backlog;
      this.backlog = null;
      for (const t of pending) cb(t);
    }
    return () => void this.dataSubs.delete(cb);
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

export class TauriPty implements PtyService {
  async create(o: PtyOptions): Promise<PtyHandle> {
    const id = newId('t'); // chosen here so the routes exist before the first byte can be produced
    const pty = new NativePty(id);
    await pty.attach();
    try {
      const r = await invoke<{ id: string; pid: number }>('pty_create', {
        id,
        options: { shell: o.shell, args: o.args ?? [], cwd: o.cwd, env: o.env ?? {}, cols: o.cols, rows: o.rows, utf8: o.utf8 ?? true },
      });
      pty.pid = r.pid;
    } catch (e) {
      pty.detach();
      throw e;
    }
    return pty;
  }

  detectShells(): Promise<ShellProfile[]> {
    return invoke<ShellProfile[]>('pty_detect_shells');
  }

  /** Window reload / shutdown: kills every session. */
  async disposeAll(): Promise<void> {
    for (const p of [...live]) p.detach();
    await invoke<void>('pty_dispose_all').catch(() => undefined);
  }
}
