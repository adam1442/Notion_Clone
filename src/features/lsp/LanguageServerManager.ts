import { isTrusted } from '@/features/trust/trustCore';
import { platformReady } from '@/app/services';
import { Emitter } from '@/core/events';
import { createLogger } from '@/core/log';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { dirname, join } from '@/platform/path';
import type { LspTransport, Platform } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { installEditorOpener } from './adapters/navigation';
import { registerAdapters } from './adapters';
import { DocumentSync } from './DocumentSync';
import { roslynOptions } from './profiles/roslynConfig';
import { clearProviders } from './featureTelemetry';
import { debounce } from '@/core/async';
import { useSettings } from '@/state/settings.store';
import { LspClient } from './LspClient';
import { chooseProfile, type ProfileContext, type ServerProfile } from './profiles';
import { provisionServer } from './provision';
import { getLspSettings, onLspSettingsChanged, type LspSettings } from './settings';
import { lspLogStore } from './stores/logStore';
import { patchServerStatus, getServerStatus } from './stores/statusStore';
import { symbolStore } from './stores/symbolStore';
import { trafficStore } from './stores/trafficStore';
import type { DotnetInfo, WorkspaceDescriptor } from './types';
import { startFileWatcher } from './watchers';

const log = createLogger('lsp.manager');
const MAX_RETRIES = 3;
/**
 * Ready fallback, so a server that never sends its ready signal cannot block documents forever: give up after this much
 * silence (no log / progress), and never wait longer than the hard cap. A large solution restoring on a slow PC keeps
 * logging, so it is not cut off after a fixed 3 minutes.
 */
const READY_IDLE_MS = 180_000;
const READY_MAX_MS = 900_000;

async function detectDotnet(platform: Platform, path: string): Promise<DotnetInfo> {
  if (!platform.system.capabilities.nativeLsp) return { available: false, sdks: [] };
  const exe = path || (await platform.process.which('dotnet'));
  if (!exe) return { available: false, sdks: [] };
  try {
    const r = await platform.process.run({ command: exe, args: ['--list-sdks'], timeoutMs: 8000 });
    const sdks = r.stdout.split(/\r?\n/).filter(Boolean);
    // Runtimes decide whether Roslyn LS (net9.0) can run; a failure here only means "unknown" (SDK majors are used instead).
    let runtimes: string[] | undefined;
    try {
      const rt = await platform.process.run({ command: exe, args: ['--list-runtimes'], timeoutMs: 8000 });
      if (rt.code === 0) runtimes = rt.stdout.split(/\r?\n/).filter(Boolean);
    } catch {
      runtimes = undefined;
    }
    return { available: r.code === 0, dotnetPath: exe, sdks, runtimes };
  } catch {
    return { available: true, dotnetPath: exe, sdks: [] };
  }
}

/** Walks up from a file to find the solution (highest .sln/.slnx), else the nearest project, else its folder. */
export async function inferWorkspace(platform: Platform, hintPath: string): Promise<WorkspaceDescriptor> {
  const ws = useWorkspace.getState();
  if (ws.root && ws.kind !== 'none') return { root: ws.root, entryFile: ws.entryFile, kind: ws.kind, name: ws.name };
  let dir = dirname(hintPath);
  let sln: { dir: string; file: string } | null = null;
  let proj: { dir: string; file: string } | null = null;
  for (let i = 0; i < 12; i++) {
    const names = (await platform.fs.readDir(dir).catch(() => [])).map((e) => e.name);
    const s = names.find((n) => /\.(slnx|sln)$/i.test(n));
    const p = names.find((n) => /\.csproj$/i.test(n));
    if (s) sln = { dir, file: join(dir, s) };
    if (p && !proj) proj = { dir, file: join(dir, p) };
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  const pick = sln ?? proj;
  const kind = sln ? 'solution' : proj ? 'project' : 'folder';
  return { root: pick?.dir ?? dirname(hintPath), entryFile: pick?.file, kind, name: pick ? (pick.file.split('/').pop() ?? '').replace(/\.[^.]+$/, '') : '' };
}

/** One language server per workspace: lazy start, lifecycle state machine, crash backoff, clean shutdown. */
class Manager {
  readonly onDidStart = new Emitter<LspClient>();
  readonly onDidStop = new Emitter<void>();
  client: LspClient | null = null;
  profile: ServerProfile | null = null;
  transport: LspTransport | null = null;
  private sync: DocumentSync | null = null;
  private adapters: { dispose(): void } | null = null;
  private offWatch: (() => void) | null = null;
  private session = 0;
  private retries = 0;
  private starting: Promise<void> | null = null;
  private lastHint = '';
  private offSettings: (() => void) | null = null;
  private offExternal: (() => void) | null = null;
  private lastCfg = '';
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readyTimer: ReturnType<typeof setTimeout> | null = null;

  get running(): boolean {
    return this.client !== null;
  }

  /** Starts the server if needed (idempotent). `hintPath` locates the workspace when none is open. */
  ensureStarted(hintPath?: string): Promise<void> {
    if (hintPath) this.lastHint = hintPath;
    const st = getServerStatus().state;
    if (this.client || this.starting || st === 'restarting') return this.starting ?? Promise.resolve();
    if (st === 'crashed') return Promise.resolve();
    return this.startNow();
  }

  private startNow(): Promise<void> {
    const run: Promise<void> = this.launch().finally(() => {
      if (this.starting === run) this.starting = null;
    });
    this.starting = run;
    return run;
  }

  async restart(): Promise<void> {
    await this.stop();
    this.retries = 0;
    patchServerStatus({ retries: 0, error: undefined });
    await this.ensureStarted();
  }

  async stop(): Promise<void> {
    this.session++;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.starting = null; // a launch still in flight belongs to the old session and aborts by itself
    await this.teardown(true);
    patchServerStatus({ state: 'stopped', pid: undefined, progressMessage: undefined, startedAt: undefined, capabilities: undefined });
  }

  private async launch(): Promise<void> {
    const mySession = ++this.session;
    if (!isTrusted()) {
      // Restricted Mode: Roslyn / csharp-ls load analyzers and source generators from the workspace. No retry loop; trusting restarts us.
      patchServerStatus({ state: 'stopped', error: 'Restricted Mode — trust this workspace to start the C# language server.' });
      return;
    }
    patchServerStatus({ state: this.retries ? 'restarting' : 'starting', error: undefined });
    try {
      const platform = await platformReady;
      if (!platform.system.capabilities.nativeLsp) {
        patchServerStatus({ state: 'stopped', error: 'The C# language server needs the desktop app.' });
        return;
      }
      const settings = getLspSettings();
      const workspace = await inferWorkspace(platform, this.lastHint);
      const dotnetInfo = await detectDotnet(platform, settings.dotnetPath);
      // auto: Roslyn LS when a .NET 10+ runtime is installed (or a server folder is configured), else csharp-ls.
      const profile = chooseProfile(settings.server, dotnetInfo, settings.roslynPath);
      if (settings.server === 'auto' && profile.id === 'csharp-ls' && dotnetInfo.available) {
        lspLogStore.append('info', 'Roslyn LS needs the .NET 10 (or newer) runtime, which was not found. Using csharp-ls instead.');
      }
      const sysInfo = await platform.system.info();
      // Desktop: make sure the server exists in data/tools (download/extract with progress); a no-op in the browser.
      const installedPath = await provisionServer(platform, profile, settings, dotnetInfo.dotnetPath, dotnetInfo.sdks.length > 0, () => void this.restart());
      if (mySession !== this.session) return;
      const effective: LspSettings = installedPath ? (profile.id === 'roslyn' ? { ...settings, roslynPath: installedPath } : { ...settings, csharpLsPath: installedPath }) : settings;
      const ctx: ProfileContext = { workspace, settings: effective, dotnetInfo, logDir: join(sysInfo.appDataDir, 'lsp-logs') };
      lspLogStore.append('info', `Starting ${profile.displayName} for ${workspace.root} (${workspace.kind})`);
      patchServerStatus({ serverId: profile.id, serverName: profile.displayName, state: 'starting' });
      const transport = platform.lsp.createTransport();
      this.transport = transport;
      this.profile = profile;
      transport.onLog((line, stream) => lspLogStore.append(stream === 'stderr' ? 'stderr' : 'info', line));
      transport.onExit((code) => this.handleExit(mySession, code));
      await transport.start(profile.buildLaunch(ctx));
      if (mySession !== this.session) return void (await transport.stop());
      patchServerStatus({ state: 'initializing', pid: transport.pid(), startedAt: Date.now() });

      const client = new LspClient(transport, profile, ctx);
      this.client = client;
      client.conn.traceTraffic = settings.traceTraffic || trafficStore.enabled;
      client.conn.onTraffic.event((e) => {
        trafficStore.push(e);
        if (settings.traceTraffic) lspLogStore.append('trace', `${e.dir === 'out' ? '→' : '←'} ${e.json.slice(0, 400)}`);
      });
      client.conn.onLatency.event((s) => trafficStore.sample(s));
      client.onProgress.event(() => patchServerStatus({ progressMessage: client.progressSummary() }));
      // Also true after a crash, which tears down without starting a new session.
      const stale = (): boolean => mySession !== this.session || this.client !== client;
      await client.initialize();
      if (stale()) return;
      patchServerStatus({ state: 'indexing', capabilities: client.capabilities });
      const monaco = await loadMonaco();
      if (stale()) return;
      installEditorOpener(monaco);
      await profile.afterInitialized(client, ctx);
      if (stale()) return;
      if (profile.readySignal === 'immediate') client.signalReady();
      const sync = new DocumentSync(monaco, client, new Set(profile.languages));
      this.sync = sync;
      this.adapters = registerAdapters(monaco, client, sync, profile.languages, getLspSettings);
      const offWatch = await startFileWatcher(client, workspace.root);
      if (stale()) return offWatch();
      this.offWatch = offWatch;
      this.offSettings ??= onLspSettingsChanged((n, o) => this.settingsChanged(n, o));
      this.lastCfg = JSON.stringify(roslynOptions(getLspSettings()));
      const ext = debounce(() => this.externalSettingsChanged(), 250);
      this.offExternal ??= useSettings.subscribe((st, prev) => {
        if (st.values !== prev.values) ext();
      });
      this.onDidStart.fire(client);
      // Documents go to the server only now: opened during the solution load, Roslyn treats them as loose files.
      client.whenReady(() => {
        if (stale()) return;
        this.clearReadyTimer();
        sync.start();
        client.releaseDocumentRequests();
        this.retries = 0;
        patchServerStatus({ state: 'ready', progressMessage: undefined, retries: 0 });
        lspLogStore.append('info', 'Language server ready');
      });
      if (!client.isReady) this.armReadyFallback(client);
    } catch (e) {
      if (mySession !== this.session) return;
      const msg = e instanceof Error ? e.message : String(e);
      log.error('launch failed', e);
      lspLogStore.append('error', `Failed to start language server: ${msg}`);
      await this.teardown(false);
      this.fail(msg);
    }
  }

  private armReadyFallback(client: LspClient): void {
    const since = Date.now();
    client.lastActivity = since;
    const check = (): void => {
      const left = Math.min(client.lastActivity + READY_IDLE_MS, since + READY_MAX_MS) - Date.now();
      if (left > 0) {
        this.readyTimer = setTimeout(check, left);
        return;
      }
      lspLogStore.append('warn', 'The server did not report that the project finished loading; continuing anyway.');
      client.signalReady();
    };
    this.readyTimer = setTimeout(check, READY_IDLE_MS);
  }

  private clearReadyTimer(): void {
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.readyTimer = null;
  }

  private handleExit(session: number, code: number | null): void {
    if (session !== this.session) return;
    lspLogStore.append('error', `Language server exited unexpectedly (code ${String(code)})`);
    void this.teardown(false).then(() => this.fail(`Exited with code ${String(code)}`));
  }

  private fail(message: string): void {
    this.retries++;
    if (this.retries <= MAX_RETRIES) {
      const delayMs = 1000 * 2 ** (this.retries - 1);
      patchServerStatus({ state: 'restarting', error: message, retries: this.retries, pid: undefined });
      const s = this.session;
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (s === this.session && !this.client && !this.starting) void this.startNow();
      }, delayMs);
      return;
    }
    patchServerStatus({ state: 'crashed', error: message, pid: undefined, progressMessage: undefined });
    notify({
      kind: 'error', title: 'C# language server stopped', message, timeoutMs: 0,
      actions: [{ label: 'Restart', run: () => void this.restart() }],
    });
  }

  private async teardown(graceful: boolean): Promise<void> {
    const { client, transport } = this;
    this.client = null;
    this.transport = null;
    this.clearReadyTimer();
    this.offWatch?.();
    this.offWatch = null;
    this.adapters?.dispose();
    this.adapters = null;
    this.sync?.dispose();
    this.sync = null;
    symbolStore.clear();
    clearProviders();
    if (client) {
      if (graceful) await client.shutdown().catch(() => undefined);
      else client.dispose();
    }
    await transport?.stop().catch(() => undefined);
    this.onDidStop.fire();
  }

  private settingsChanged(n: LspSettings, o: LspSettings): void {
    if (!this.client) return;
    const restartKeys: (keyof LspSettings)[] = ['server', 'roslynPath', 'csharpLsPath', 'dotnetPath', 'memoryCapMb', 'extraEnv', 'logLevel'];
    if (restartKeys.some((k) => n[k] !== o[k])) {
      notify({ kind: 'info', title: 'Language server settings changed', message: 'Restart to apply.', actions: [{ label: 'Restart', run: () => void this.restart() }], timeoutMs: 8000 });
      return;
    }
    this.client.conn.traceTraffic = n.traceTraffic || trafficStore.enabled;
    this.lastCfg = JSON.stringify(roslynOptions(n));
    this.pushConfiguration();
  }

  /** Server-relevant `inlay.*` / `codelens.*` / power-save changes: re-send the configuration only when the answers would differ. */
  private externalSettingsChanged(): void {
    if (!this.client) return;
    const sig = JSON.stringify(roslynOptions(getLspSettings()));
    if (sig === this.lastCfg) return;
    this.lastCfg = sig;
    this.pushConfiguration();
  }

  /**
   * Tells the server its configuration changed (it re-requests workspace/configuration — answered from LIVE settings,
   * see LspClient.liveCtx) and, once that round trip had time to complete, asks the editors to re-request hints/lenses.
   */
  pushConfiguration(): void {
    const client = this.client;
    if (!client) return;
    client.notify('workspace/didChangeConfiguration', { settings: null });
    setTimeout(() => {
      if (this.client === client) (['inlayHint', 'semanticTokens', 'diagnostic', 'codeLens'] as const).forEach((k) => client.onRefresh.fire(k));
    }, 700);
  }
}

export const LanguageServerManager = new Manager();
