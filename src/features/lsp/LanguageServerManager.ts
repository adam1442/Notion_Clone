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
const READY_FALLBACK_MS = 180_000;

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
    this.starting = this.launch().finally(() => (this.starting = null));
    return this.starting;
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
    await this.teardown(true);
    patchServerStatus({ state: 'stopped', pid: undefined, progressMessage: undefined, startedAt: undefined, capabilities: undefined });
  }

  simulateCrash(): void {
    (this.transport as { simulateCrash?: () => void } | null)?.simulateCrash?.();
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
      // auto: Roslyn LS when a .NET 9+ runtime is installed (or a server folder is configured), else csharp-ls.
      const profile = chooseProfile(settings.server, dotnetInfo, settings.roslynPath);
      if (settings.server === 'auto' && profile.id === 'csharp-ls' && dotnetInfo.available) {
        lspLogStore.append('info', 'Roslyn LS needs the .NET 9 (or newer) runtime, which was not found. Using csharp-ls instead.');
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
      const ready = new Promise<void>((resolve) => {
        client.onReady.event(resolve);
        // A server that never sends its ready signal must not block hints/lenses forever.
        setTimeout(() => { client.signalReady(); resolve(); }, READY_FALLBACK_MS);
      });
      await client.initialize();
      if (mySession !== this.session) return;
      patchServerStatus({ state: 'indexing', capabilities: client.capabilities });
      const monaco = await loadMonaco();
      installEditorOpener(monaco);
      await profile.afterInitialized(client, ctx);
      if (profile.readySignal === 'immediate') client.signalReady();
      this.sync = new DocumentSync(monaco, client, new Set(profile.languages));
      this.adapters = registerAdapters(monaco, client, this.sync, profile.languages, getLspSettings);
      this.sync.start();
      this.offWatch = await startFileWatcher(client, workspace.root);
      this.offSettings ??= onLspSettingsChanged((n, o) => this.settingsChanged(n, o));
      this.lastCfg = JSON.stringify(roslynOptions(getLspSettings()));
      const ext = debounce(() => this.externalSettingsChanged(), 250);
      this.offExternal ??= useSettings.subscribe((st, prev) => {
        if (st.values !== prev.values) ext();
      });
      this.onDidStart.fire(client);
      void ready.then(() => {
        if (mySession !== this.session) return;
        this.retries = 0;
        patchServerStatus({ state: 'ready', progressMessage: undefined, retries: 0 });
        lspLogStore.append('info', 'Language server ready');
      });
    } catch (e) {
      if (mySession !== this.session) return;
      const msg = e instanceof Error ? e.message : String(e);
      log.error('launch failed', e);
      lspLogStore.append('error', `Failed to start language server: ${msg}`);
      await this.teardown(false);
      this.fail(msg);
    }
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
