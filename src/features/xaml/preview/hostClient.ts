import { isTrusted } from '@/features/trust/trustCore';
import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { join } from '@/platform/path';
import { patchHost, usePreviewHost } from './hostStore';
import { runtimeHelp, runtimeMessage, wpfMajorOfHello } from './runtimeCheck';
import { CANCELLED, MIN_PROTOCOL_VERSION, PROTOCOL_VERSION, type DiagnosticsResult, type HelloInfo, type HitTestResult, type ListFontsResult, type RenderRequest, type RenderResult } from './protocol';
import { pvEnabled, pvHostPath, pvIdleMinutes, pvTimeoutSeconds } from './settings';
import { spawnTransport, type HostTransport } from './transport';

const log = createLogger('xaml.preview');
export const HELLO_TIMEOUT_MS = 40_000;
/** The first render of a host process (JIT, WPF themes, fonts) is very slow on weak PCs. */
export const COLD_RENDER_TIMEOUT_MS = 60_000;
const MAX_RETRIES = 3;
/** How long a new, render-less host waits for a first render to show up before it counts as idle. */
export const FONT_IDLE_GRACE_MS = 3_000;
const STDERR_KEEP = 4096;

export type StartFailure = 'missing' | 'runtime' | 'start' | 'protocol' | 'disabled' | 'exited' | 'timeout';
export class PreviewError extends Error {
  constructor(readonly kind: StartFailure, message: string) {
    super(message);
  }
}

interface Pending { resolve(v: unknown): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout>; type: string }

const exists = async (p: string): Promise<boolean> => {
  try {
    return (await platform().fs.stat(p)) !== null;
  } catch {
    return false;
  }
};

/** setting → <exeDir>/tools/xaml-preview/ → none. */
export async function locateHost(): Promise<string | null> {
  const custom = pvHostPath();
  if (custom && (await exists(custom))) return custom;
  try {
    const info = await platform().system.info();
    const p = join(info.exeDir, 'tools', 'xaml-preview', 'XamlPreviewHost.exe');
    if (await exists(p)) return p;
  } catch { /* no system info */ }
  return null;
}

function classify(code: number | null, stderr: string): PreviewError {
  const tail = stderr.trim().slice(-600);
  const runtimeLike = /\.NET|framework|hostfxr|hostpolicy|runtime/i.test(tail) || code === -2147450749 || code === 0xe0434352 || code === -2147450730 || code === -2147450748;
  if (runtimeLike) return new PreviewError('runtime', `${runtimeMessage(usePreviewHost.getState().targetMajor)}${tail ? `\n\n${tail}` : ''}`);
  return new PreviewError('start', `The preview host exited while starting (exit code ${code ?? 'unknown'}). Most often the .NET Desktop Runtime is missing or the exe is blocked by antivirus.${tail ? `\n\n${tail}` : ''}`);
}

/** Single-instance client of XamlPreviewHost: lifecycle, request correlation, latest-wins render queue, restarts, idle stop. */
export class PreviewHostClient {
  private t: HostTransport | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private starting: Promise<HelloInfo> | null = null;
  private hello: HelloInfo | null = null;
  private stderr = '';
  private stopping = false;
  /** This process has answered a render (later renders get the normal timeout). */
  private warm = false;
  private renderSlotWaiters: (() => void)[] = [];
  private visible = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly waiting = new Map<string, { req: RenderRequest; resolve(r: RenderResult): void }>();
  private readonly sessions = new Set<string>();
  private pumping = false;
  private consecutiveFailures = 0;
  private readonly restartedCbs = new Set<(byUser?: boolean) => void>();
  private factory: (() => Promise<HostTransport>) | null = null;

  constructor(factory?: () => Promise<HostTransport>) {
    this.factory = factory ?? null;
  }

  /** Test seam (scripts/xaml-preview-checks.ts): replaces process spawning. */
  setTransportFactory(f: (() => Promise<HostTransport>) | null): void {
    this.factory = f;
  }

  /** Fired after an automatic restart finished (the controller re-renders). */
  onRestarted(cb: (byUser?: boolean) => void): () => void {
    this.restartedCbs.add(cb);
    return () => void this.restartedCbs.delete(cb);
  }

  get running(): boolean {
    return this.t !== null && this.hello !== null;
  }

  /** The preview window became visible / hidden. Hidden for N minutes ⇒ the host is stopped (no permanent RAM cost). */
  setVisible(v: boolean): void {
    this.visible = v;
    this.armIdleTimer();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  /** (Re)starts the countdown while nobody looks at a preview; a host started or used while hidden must not live forever. */
  private armIdleTimer(): void {
    this.clearIdleTimer();
    if (this.visible || !this.t || this.stopping || this.pending.size > 0) return;
    this.idleTimer = setTimeout(() => void this.stop('idle'), Math.max(1, pvIdleMinutes()) * 60_000);
  }

  ensureStarted(): Promise<HelloInfo> {
    if (this.hello && this.t) return Promise.resolve(this.hello);
    this.starting ??= this.start().finally(() => (this.starting = null));
    return this.starting;
  }

  private async start(): Promise<HelloInfo> {
    if (!pvEnabled()) {
      patchHost({ state: 'disabled', message: 'XAML preview is disabled in Settings ▸ Editor ▸ XAML Preview.', help: undefined });
      throw new PreviewError('disabled', 'XAML preview is disabled.');
    }
    if (!isTrusted()) {
      // Loading the project's assemblies into the preview host executes workspace code.
      patchHost({ state: 'disabled', message: 'Restricted Mode — the XAML preview loads your project’s assemblies. Trust this workspace to enable it.', help: undefined });
      throw new PreviewError('disabled', 'XAML preview needs a trusted workspace.');
    }
    this.stopping = false;
    patchHost({ state: usePreviewHost.getState().retries > 0 ? 'restarting' : 'starting', message: undefined, help: undefined });
    let transport: HostTransport;
    try {
      if (this.factory) {
        transport = await this.factory();
      } else {
        const exe = await locateHost();
        if (!exe) {
          const msg = 'XamlPreviewHost.exe was not found. Expected <app folder>\\tools\\xaml-preview\\XamlPreviewHost.exe, or set the path in Settings ▸ Editor ▸ XAML Preview.';
          patchHost({ state: 'missing', message: msg, help: undefined });
          throw new PreviewError('missing', msg);
        }
        patchHost({ path: exe });
        transport = await spawnTransport(exe);
      }
    } catch (e) {
      if (e instanceof PreviewError) throw e;
      const msg = `Could not start the preview host: ${e instanceof Error ? e.message : String(e)}`;
      patchHost({ state: 'failed', message: msg });
      throw new PreviewError('start', msg);
    }
    this.t = transport;
    this.warm = false;
    this.stderr = '';
    transport.onMessage((j) => this.onMessage(j));
    transport.onStderr((s) => {
      this.stderr = (this.stderr + s).slice(-STDERR_KEEP);
    });
    transport.onExit((code, reason) => this.onExit(transport, code, reason));
    try {
      const h = await this.request<HelloInfo & { ok: boolean }>({ type: 'hello', protocol: PROTOCOL_VERSION }, HELLO_TIMEOUT_MS);
      if (!(h.protocol >= MIN_PROTOCOL_VERSION && h.protocol <= PROTOCOL_VERSION)) throw new PreviewError('protocol', `The preview host speaks protocol ${h.protocol}, this editor supports ${MIN_PROTOCOL_VERSION}–${PROTOCOL_VERSION}. Update XamlPreviewHost.exe.`);
      this.hello = h;
      this.consecutiveFailures = 0;
      patchHost({ state: 'ready', pid: h.pid || transport.pid, version: h.version, runtime: h.runtime, wpf: h.wpfVersion, protocol: h.protocol, capabilities: h.capabilities ?? [], wpfMajor: wpfMajorOfHello(h), message: undefined, help: undefined, startedAt: Date.now() });
      this.armIdleTimer();
      log.info(`preview host ready: ${h.version} on ${h.runtime} (pid ${h.pid})`);
      return h;
    } catch (e) {
      const err = e instanceof PreviewError ? e : e instanceof Error && /timed out/i.test(e.message) ? new PreviewError('timeout', 'The preview host did not answer the handshake in time.') : classify(null, this.stderr);
      this.t = null;
      void transport.kill();
      this.consecutiveFailures++;
      const state = err.kind === 'runtime' ? 'runtimeMissing' : 'failed';
      patchHost({ state, message: err.message, help: err.kind === 'runtime' ? runtimeHelp(usePreviewHost.getState().targetMajor) : undefined, pid: undefined });
      throw err;
    }
  }

  private onMessage(json: string): void {
    let m: { id?: number; type?: string };
    try {
      m = JSON.parse(json) as { id?: number; type?: string };
    } catch {
      return;
    }
    const p = m.id !== undefined ? this.pending.get(m.id) : undefined;
    if (!p || m.id === undefined) return;
    this.pending.delete(m.id);
    clearTimeout(p.timer);
    p.resolve(m);
    this.armIdleTimer();
  }

  private onExit(t: HostTransport, code: number | null, reason?: string): void {
    if (this.t !== t) return;
    this.t = null;
    const wasReady = this.hello !== null;
    this.hello = null;
    this.clearIdleTimer();
    this.releaseRenderSlot();
    patchHost({ pid: undefined });
    const err = reason ? new PreviewError('exited', `Preview host protocol error: ${reason}`) : wasReady || this.stopping ? new PreviewError('exited', 'The preview host exited.') : classify(code, this.stderr);
    this.failPending(err);
    if (this.stopping) return void patchHost({ state: 'stopped' });
    if (!wasReady) return; // start() reports its own failure
    log.warn(`preview host exited unexpectedly (code ${code ?? '?'})`);
    this.scheduleRetry();
  }

  private scheduleRetry(): void {
    const n = usePreviewHost.getState().retries + 1;
    if (n > MAX_RETRIES || !this.visible) {
      patchHost({ state: n > MAX_RETRIES ? 'failed' : 'stopped', message: n > MAX_RETRIES ? 'The preview host keeps crashing (3 automatic restarts failed). Press “Restart host”.' : undefined });
      return;
    }
    patchHost({ state: 'restarting', retries: n });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.ensureStarted().then(() => this.restartedCbs.forEach((cb) => cb())).catch(() => this.scheduleRetry());
    }, 500 * 2 ** (n - 1));
  }

  private failPending(err: Error): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
      this.pending.delete(id);
    }
  }

  private request<T>(msg: { type: string } & Record<string, unknown>, timeoutMs: number): Promise<T> {
    const t = this.t;
    if (!t) return Promise.reject(new PreviewError('exited', 'The preview host is not running.'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${msg.type} timed out after ${timeoutMs} ms`));
        this.armIdleTimer();
      }, timeoutMs);
      this.clearIdleTimer();
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer, type: msg.type });
      t.send(JSON.stringify({ ...msg, id }));
    });
  }

  /** v2 host? (sessions, listFonts, diagnostics need it; a v1 host ignores unknown fields, so everything degrades to the implicit session.) */
  private get v2(): boolean {
    return (this.hello?.protocol ?? 1) >= 2;
  }

  hasCapability(c: string): boolean {
    return this.v2 && (this.hello?.capabilities ?? []).includes(c);
  }

  /** Sessions that were rendered at least once; survives host crashes/restarts (the host state is rebuilt by the next render of each). */
  sessionIds(): string[] {
    return [...this.sessions];
  }

  /**
   * Per-session latest wins: a newer render of the SAME session cancels the waiting one; different sessions never cancel each other.
   * One render is in flight at a time; `active` sessions are served before `background` ones.
   */
  render(req: RenderRequest): Promise<RenderResult> {
    const key = req.sessionId ?? '';
    if (req.sessionId) this.sessions.add(req.sessionId);
    return new Promise((resolve) => {
      this.waiting.get(key)?.resolve(CANCELLED);
      this.waiting.delete(key); // re-insert: Map order = recency
      this.waiting.set(key, { req, resolve });
      void this.pump();
    });
  }

  private nextWaiting(): [string, { req: RenderRequest; resolve(r: RenderResult): void }] | null {
    let background: [string, { req: RenderRequest; resolve(r: RenderResult): void }] | null = null;
    for (const e of this.waiting) {
      if (e[1].req.priority !== 'background') return e;
      background ??= e;
    }
    return background;
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        const n = this.nextWaiting();
        if (!n) break;
        this.waiting.delete(n[0]);
        n[1].resolve(await this.renderNow(n[1].req));
      }
    } finally {
      this.pumping = false;
      this.releaseRenderSlot();
    }
  }

  private releaseRenderSlot(): void {
    for (const r of this.renderSlotWaiters.splice(0)) r();
  }

  /**
   * The host has ONE STA thread and the client's render timer runs while a request is queued, so nothing optional may go before the
   * first render of a process. Resolves once that render answered, or when the host stayed idle for a grace period.
   */
  private async afterFirstRender(t: HostTransport): Promise<void> {
    if (this.warm) return;
    await new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, FONT_IDLE_GRACE_MS);
      this.renderSlotWaiters.push(done);
    });
    while (!this.warm && this.t === t && (this.pumping || this.waiting.size > 0)) await new Promise<void>((r) => this.renderSlotWaiters.push(r));
  }

  private async renderNow(req: RenderRequest): Promise<RenderResult> {
    try {
      await this.ensureStarted();
      const normal = pvTimeoutSeconds() * 1000;
      const timeoutMs = req.options?.timeoutMs ?? (this.warm ? normal : Math.max(COLD_RENDER_TIMEOUT_MS, normal));
      const { sessionId, priority, ...v1 } = { ...req, options: { ...req.options, timeoutMs } };
      // The host runs its own watchdog with `timeoutMs`; the extra 5 s lets its answer arrive first.
      const r = await this.request<RenderResult>({ type: 'render', ...(this.v2 ? { ...v1, sessionId, priority } : v1) }, timeoutMs + 5_000);
      if (!r.cancelled) {
        this.warm = true;
        this.releaseRenderSlot();
      }
      this.consecutiveFailures = 0;
      patchHost({ renders: usePreviewHost.getState().renders + 1, lastMs: r.elapsedMs, retries: 0 });
      if (r.restart) {
        log.info(`host asked for a restart: ${r.hint ?? ''}`);
        // Changed assemblies: the shown picture is stale, so ask for a new render (which starts a fresh host).
        // Memory restarts only stop it (re-rendering could loop); the next render starts it again.
        const stale = r.hint?.startsWith('restart: project assemblies') === true;
        setTimeout(() => void this.stop('restart-hint').then(() => { if (stale) this.restartedCbs.forEach((cb) => cb()); }), 0);
      }
      return r;
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      const timedOut = /timed out/i.test(err.message) || (err instanceof PreviewError && err.kind === 'timeout');
      if (/timed out/i.test(err.message)) void this.kill('timeout'); // stuck host: next render starts a fresh one
      return { ok: false, offline: true, error: { kind: timedOut ? 'timeout' : 'offline', message: err.message } };
    }
  }

  async hitTest(x: number, y: number, sessionId?: string): Promise<HitTestResult | null> {
    if (!this.t || !this.hello) return null;
    try {
      return await this.request<HitTestResult>({ type: 'hitTest', x, y, ...(this.v2 && sessionId ? { sessionId } : {}) }, 1500);
    } catch {
      return null;
    }
  }

  /** Forgets a session (waiting render is cancelled) and, on a v2 host, frees its visual tree. */
  async closeSession(sessionId: string): Promise<boolean> {
    this.sessions.delete(sessionId);
    this.waiting.get(sessionId)?.resolve(CANCELLED);
    this.waiting.delete(sessionId);
    if (!this.t || !this.hello || !this.v2) return true;
    try {
      const r = await this.request<{ ok: boolean }>({ type: 'closeSession', sessionId }, 3000);
      return r.ok;
    } catch {
      return false;
    }
  }

  /** Cancels a queued/running request by id, or every request of a session. No-op (false) on a v1 host. */
  async cancel(target: { targetId?: number; sessionId?: string }): Promise<boolean> {
    if (!this.t || !this.hello || !this.v2) return false;
    try {
      return (await this.request<{ ok: boolean }>({ type: 'cancel', ...target }, 3000)).ok;
    } catch {
      return false;
    }
  }

  /** Installed fonts as the host sees them; null when no v2 host is running (never starts one). */
  async listFonts(o: { projectDir?: string; refresh?: boolean } = {}): Promise<ListFontsResult | null> {
    const t = this.t;
    if (!t || !this.hello || !this.hasCapability('listFonts')) return null;
    await this.afterFirstRender(t);
    if (this.t !== t) return null;
    try {
      const r = await this.request<ListFontsResult>({ type: 'listFonts', ...o, priority: 'background' }, 30_000);
      return r.ok ? r : null;
    } catch {
      return null;
    }
  }

  /** Preview Diagnostics (user triggered, so the host may be started). null = host unavailable or too old. */
  async diagnostics(o: { fonts?: string[]; projectDir?: string } = {}): Promise<DiagnosticsResult | null> {
    try {
      await this.ensureStarted();
    } catch {
      return null;
    }
    if (!this.hasCapability('diagnostics')) return null;
    try {
      return await this.request<DiagnosticsResult>({ type: 'selfDiagnostics', ...o }, 60_000);
    } catch {
      return null;
    }
  }

  getHello(): HelloInfo | null {
    return this.hello;
  }

  /** Graceful stop (shutdown message, then kill). */
  async stop(reason = 'stop'): Promise<void> {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const t = this.t;
    if (!t) return void patchHost({ state: usePreviewHost.getState().state === 'disabled' ? 'disabled' : 'stopped', pid: undefined });
    log.info(`stopping preview host (${reason})`);
    this.stopping = true;
    try {
      await this.request({ type: 'shutdown' }, 800);
    } catch { /* kill below */ }
    await this.kill(reason);
  }

  private async kill(reason: string): Promise<void> {
    const t = this.t;
    this.stopping = true;
    this.t = null;
    this.hello = null;
    this.clearIdleTimer();
    this.releaseRenderSlot();
    this.failPending(new PreviewError('exited', `The preview host was stopped (${reason}).`));
    if (t) await t.kill();
    patchHost({ state: 'stopped', pid: undefined });
  }

  /** User-triggered: resets the retry budget and starts a fresh host. */
  async restart(): Promise<void> {
    await this.stop('restart');
    patchHost({ retries: 0, message: undefined });
    this.consecutiveFailures = 0;
    try {
      await this.ensureStarted();
      this.restartedCbs.forEach((cb) => cb(true));
    } catch { /* state/message already published */ }
  }

  /** Settings “Test host”: starts the host if needed and returns its hello (no render). */
  async test(): Promise<{ ok: boolean; text: string }> {
    try {
      const h = await this.ensureStarted();
      return { ok: true, text: `Host ${h.version} · ${h.runtime} · WPF ${h.wpfVersion} · protocol ${h.protocol} · pid ${h.pid}` };
    } catch (e) {
      return { ok: false, text: e instanceof Error ? e.message : String(e) };
    }
  }

  /** App exit: synchronous best effort (the job object kills the tree anyway). */
  dispose(): void {
    this.stopping = true;
    if (this.t) void this.t.kill();
  }
}

export const previewHost = new PreviewHostClient();
if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => previewHost.dispose());
