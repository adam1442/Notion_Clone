import { requireTrust } from '@/features/trust/trustCore';
import { setDebugPid } from '@/features/performance/debugPid';
import type { LspTransport } from '@/platform/types';
import { tapDebugOutput, tapDebugStart } from '../bindingErrors/tap';
import { platform, platformReady } from '@/app/services';
import { dirname } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { getSetting, onDidChange } from '@/features/settings/api';
import { BuildService } from '@/features/build/buildService';
import { selectedConfig, type RunConfig } from '@/features/run/configStore';
import { EditorService } from '@/features/editor/service/EditorService';
import { modelFor } from '@/features/project/projectStore';
import { FakeDebugAdapter, FAKE_CAPS } from '../../../tests/fixtures/fakeDebugAdapter';
import { discoverAdapter, selectAdapter } from './discovery';
import { DapClient } from './dapClient';
import { configureSession } from './handshake';
import { breakpointsReady, useBreakpoints } from './breakpoints';
import { applyBreakpointEvent, applyExceptions, applyFunctions, applyResults, markHit, planSource, sourcePaths, type AdapterBreakpoint, type SourcePlan, type TempTarget } from './bpSync';
import { fromAdapterPath, debugPathKey, toAdapterPath } from './paths';
import { resolveLaunch } from './target';
import { beginDapSession, captureDap, captureStderr, wireDapLog } from './dapLog';
import { explainError, parseEnv, valueFormatArgs } from './format';
import { appendOutput, pushRepl, useDebug, type Caps, type ExceptionDetails, type Frame, type Scope, type Thread, type Variable } from './state';

let transport: LspTransport | undefined;
let client: DapClient | undefined;
let generation = 0;
let previousConfig: RunConfig | undefined;
let pausedVersion = 0;
let syncReady = false;
let syncQueue: Promise<unknown> = Promise.resolve();
let opening: Promise<void> | undefined;
let temp: TempTarget | undefined;
let lastStep: string | undefined;
const inflight = new Set<number>();
const error = (e: unknown): void => { notify({ kind: 'error', title: 'Debugger', message: explainError(e), timeoutMs: 8000 }); };
const setting = <T>(name: string): T => getSetting<T>(`debug.${name}`);
function check(gen: number): void { if (gen !== generation) throw new Error('Debug session cancelled'); }
export const activeClient = (): DapClient | undefined => client;

function clearSession(): void {
  temp = undefined; lastStep = undefined; syncReady = false; pausedVersion++; inflight.clear();
  useDebug.setState({ status: 'idle', threads: [], frames: [], scopes: [], variables: {}, threadId: undefined, frameId: undefined, attached: false, stopReason: undefined, stopDescription: undefined, exception: undefined, capabilities: {} });
  const st = useBreakpoints.getState();
  for (const b of st.items) if (b.verified || b.adapterId) st.update(b.id, { verified: false, adapterId: undefined, requestedLine: undefined });
  for (const f of st.functions) if (f.verified) st.updateFunction(f.id, { verified: false });
}
async function dispose(): Promise<void> { const c = client; const t = transport; client = undefined; transport = undefined; c?.dispose(); if (t) await t.stop(); }

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = syncQueue.then(fn);
  syncQueue = run.then(() => undefined, () => undefined);
  return run;
}
async function synchronize(path: string): Promise<AdapterBreakpoint | undefined> {
  const c = client; if (!c || !syncReady) return undefined;
  const plan = planSource(c.capabilities, path, temp);
  const body = await c.request<{ breakpoints?: AdapterBreakpoint[] }>('setBreakpoints', { source: { path: toAdapterPath(path) }, breakpoints: plan.specs });
  if (client !== c) return undefined;
  const answers = body.breakpoints ?? []; applyResults(plan, answers);
  return plan.tempIndex >= 0 ? answers[plan.tempIndex] ?? { verified: false } : undefined;
}
const queueSync = (path: string): void => void enqueue(() => synchronize(path)).catch(error);
const queueOthers = (): void => void enqueue(async () => { const c = client; if (c && syncReady) { await applyFunctions(c); await applyExceptions(c); } }).catch(error);
function queueAll(): void { for (const p of sourcePaths(temp)) queueSync(p); queueOthers(); }
function finishTemp(): void {
  const t = temp; if (!t) return; temp = undefined;
  const paths = t.force ? [...sourcePaths(), t.path] : [t.path];
  for (const p of new Set(paths)) queueSync(p);
}

export function wireDebugSession(): void {
  wireDapLog();
  const sig = (items: { path: string; id: string; line: number; enabled: boolean; condition?: string; hitCondition?: string; logMessage?: string }[], p: string): string =>
    JSON.stringify(items.filter((b) => debugPathKey(b.path) === debugPathKey(p)).map(({ id, line, enabled, condition, hitCondition, logMessage }) => ({ id, line, enabled, condition, hitCondition, logMessage })));
  const fnSig = (fs: { id: string; name: string; enabled: boolean; condition?: string; hitCondition?: string }[]): string => JSON.stringify(fs.map(({ id, name, enabled, condition, hitCondition }) => ({ id, name, enabled, condition, hitCondition })));
  useBreakpoints.subscribe((s, prev) => {
    if (s.muted !== prev.muted) { queueAll(); return; }
    for (const p of new Set([...s.items, ...prev.items].map((b) => b.path))) if (sig(s.items, p) !== sig(prev.items, p)) queueSync(p);
    if (fnSig(s.functions) !== fnSig(prev.functions) || s.exceptions !== prev.exceptions) queueOthers();
  });
  useWorkspace.subscribe((s, old) => { if (old.root && s.root !== old.root) void DebugSession.stop(); });
  void platformReady.then(async (p) => { const c = p.system.capabilities.nativeLsp ? await p.store.get<Caps>('debug.capabilities') : FAKE_CAPS; if (c && typeof c === 'object') useDebug.setState({ knownCapabilities: c }); }).catch(() => undefined);
  onDidChange('debug.numberFormat', () => DebugSession.invalidate());
}

async function loadException(c: DapClient, b: { threadId?: number; description?: string; text?: string }): Promise<void> {
  const fallback: ExceptionDetails = { exceptionId: b.description ?? b.text ?? 'Exception', description: b.description ?? b.text };
  if (c.capabilities.supportsExceptionInfoRequest !== true || b.threadId === undefined) { useDebug.setState({ exception: fallback }); return; }
  try {
    const i = await c.request<{ exceptionId?: string; description?: string; breakMode?: string; details?: { message?: string; typeName?: string; fullTypeName?: string; stackTrace?: string; innerException?: { message?: string; typeName?: string }[] } }>('exceptionInfo', { threadId: b.threadId });
    const inner = i.details?.innerException?.map((x) => `${x.typeName ?? 'Exception'}: ${x.message ?? ''}`).join('\n');
    if (client === c) useDebug.setState({ exception: { exceptionId: i.exceptionId ?? fallback.exceptionId, description: i.description ?? fallback.description, breakMode: i.breakMode, typeName: i.details?.fullTypeName ?? i.details?.typeName, message: i.details?.message, stackTrace: i.details?.stackTrace, inner } });
  } catch { if (client === c) useDebug.setState({ exception: fallback }); }
}
async function afterStop(c: DapClient, b: { reason?: string; threadId?: number; description?: string; text?: string }, step: string | undefined): Promise<void> {
  if (b.reason === 'exception') await loadException(c, b);
  const top = useDebug.getState().frames[0];
  if (step === 'stepIn' && top && !top.source?.path) {
    notify({ kind: 'info', title: 'No source for this code', message: `Stepped into ${top.name} which has no source; stepping out.`, timeoutMs: 4000 });
    await DebugSession.command('stepOut');
  }
}
function hook(c: DapClient, gen: number): void {
  tapDebugStart();
  c.on('output', (body) => {
    const o = body as { output?: string; category?: string }; const text = o.output ?? '';
    if (o.category === 'telemetry') return;
    tapDebugOutput(text);
    // Debugger-authored messages (incl. log points when the adapter reports them as console) go to the Debug Console.
    if (o.category === 'console' || o.category === 'important') pushRepl('adapter', text.replace(/\r?\n$/, '')); else appendOutput(text);
    const url = /Now listening on:\s*(https?:\/\/[^\s]+)/i.exec(text)?.[1];
    if (url) { if (setting<boolean>('autoOpenBrowser')) void platform().system.openExternal(url); else notify({ kind: 'info', title: 'Web application listening', message: url, actions: [{ label: 'Open in browser', run: () => void platform().system.openExternal(url) }] }); }
  });
  c.on('exited', (body) => { const code = (body as { exitCode?: number }).exitCode; useDebug.setState({ exitCode: code }); appendOutput(`\nProcess exited (${code ?? 'unknown'}).\n`); });
  c.on('process', (body) => { const id = (body as { systemProcessId?: number }).systemProcessId; if (typeof id === 'number' && id > 0) setDebugPid(id); });
  c.on('terminated', () => { if (gen === generation) { notify({ kind: 'info', title: 'Debug session terminated' }); void DebugSession.finish(); } });
  c.on('continued', () => { pausedVersion++; useDebug.setState((s) => ({ status: 'running', frames: [], scopes: [], variables: {}, frameId: undefined, exception: undefined, stopReason: undefined, epoch: s.epoch + 1 })); });
  c.on('stopped', (body) => {
    const b = body as { threadId?: number; reason?: string; text?: string; description?: string; hitBreakpointIds?: number[] };
    finishTemp(); markHit(b.hitBreakpointIds);
    useDebug.setState((s) => ({ status: 'paused', threadId: b.threadId ?? s.threadId, stopReason: b.reason, stopDescription: b.description ?? b.text, exception: undefined, epoch: s.epoch + 1 }));
    const step = lastStep; lastStep = undefined;
    void DebugSession.refresh(b.threadId).then(() => afterStop(c, b, step)).catch(error);
  });
  c.on('breakpoint', applyBreakpointEvent);
}

export const DebugSession = {
  async start(config = selectedConfig(), pid?: number, opts: { runTo?: TempTarget } = {}): Promise<void> {
    if (useDebug.getState().status !== 'idle') return;
    if (config?.type === 'dotnet-tests' && !pid) return (await import('@/features/tests/runConfig')).runTestConfig(config, true);
    const gen = ++generation;
    previousConfig = config; temp = opts.runTo; beginDapSession(pid ? `Attach to process ${pid}` : config?.name ?? 'Debug');
    useDebug.setState({ status: 'starting', output: '', exitCode: undefined, attached: !!pid });
    try {
      requireTrust('Debugging');
      const p = platform(); const demo = !p.system.capabilities.nativeLsp;
      if (!demo && !pid && !config) throw new Error('Select a run configuration.');
      await breakpointsReady(); check(gen);
      if (!demo && !pid && config?.projectPath && !config.framework) {
        const frameworks = modelFor(config.projectPath)?.targetFrameworks ?? [];
        if (frameworks.length > 1) { const chosen = window.prompt(`Choose a target framework: ${frameworks.join(', ')}`, frameworks[0]); if (!chosen || !frameworks.includes(chosen)) throw new Error('A valid target framework is required.'); config = { ...config, framework: chosen }; previousConfig = config; }
      }
      if (!demo && !pid && config?.projectPath && setting<boolean>('buildBeforeDebug')) {
        useDebug.setState({ status: 'building' });
        const result = await BuildService.run({ kind: 'build', scope: 'project', target: config.projectPath, title: 'Build for Debug', configuration: 'Debug', framework: config.framework, reveal: true });
        check(gen); if (!result.ok) throw new Error('Build failed or was cancelled.');
      }
      useDebug.setState({ status: 'starting' });
      let command = 'demo'; let cwd = useWorkspace.getState().root ?? '.';
      if (!demo) {
        let info = await discoverAdapter(); check(gen);
        if (!info) {
          notify({ kind: 'warning', title: 'netcoredbg not found', message: 'Select netcoredbg.exe or visit the official releases page.', timeoutMs: 0, actions: [{ label: 'Releases', run: () => void p.system.openExternal('https://github.com/Samsung/netcoredbg/releases') }] });
          info = await selectAdapter(); check(gen);
        }
        if (!info) throw new Error('No valid netcoredbg executable selected.');
        command = info.path; useDebug.setState({ adapterVersion: info.version });
      }
      if (!demo && setting<string>('console') === 'integratedTerminal') notify({ kind: 'warning', title: 'Integrated debug terminal is not supported yet', message: 'Debuggee input may not work with the internal console.', timeoutMs: 7000 });
      let args: Record<string, unknown>;
      if (pid) args = { processId: pid };
      else {
        const launch = (demo ? { program: 'demo-only', cwd: '', env: {} } : await resolveLaunch(config!)) as unknown as Record<string, unknown>;
        args = { ...launch, env: { ...(launch.env as Record<string, string> | undefined), ...parseEnv(setting<string[]>('launchEnv')) }, stopAtEntry: setting<boolean>('stopAtEntry'), justMyCode: setting<boolean>('justMyCode'), enableStepFiltering: setting<boolean>('stepFiltering') };
      }
      check(gen); if (config?.projectPath) cwd = dirname(config.projectPath);
      const t = demo ? new FakeDebugAdapter() : p.lsp.createTransport('native'); transport = t;
      const c = new DapClient(t, captureDap); client = c;
      c.timeouts = { request: setting<number>('requestTimeoutMs'), launch: setting<number>('launchTimeoutMs') };
      hook(c, gen); t.onLog((line, stream) => { appendOutput(`${line}\n`); if (stream === 'stderr') captureStderr(line); }); t.onExit((code) => { if (gen === generation) { appendOutput(`Adapter exited (${code ?? 'unknown'}).\n`); void DebugSession.finish(); } });
      opening = t.start({ serverId: 'debug-adapter', command, args: ['--interpreter=vscode', ...setting<string[]>('adapterArgs')], cwd, env: {} });
      try { await opening; } finally { opening = undefined; }
      check(gen);
      const capabilities = await c.initialize(); check(gen);
      useDebug.setState({ capabilities, knownCapabilities: capabilities });
      if (!demo) void platformReady.then((pl) => pl.store.set('debug.capabilities', capabilities)).catch(() => undefined);
      const plans: SourcePlan[] = []; const paths = sourcePaths(temp);
      const sources = paths.map((path) => { const plan = planSource(c.capabilities, path, temp); plans.push(plan); return { path, breakpoints: plan.specs }; });
      const results = await configureSession(c, pid ? 'attach' : 'launch', args, sources, { afterSources: async () => { await applyFunctions(c); await applyExceptions(c); } });
      check(gen);
      plans.forEach((plan, i) => applyResults(plan, (results[i] as { breakpoints?: AdapterBreakpoint[] } | undefined)?.breakpoints ?? []));
      syncReady = true;
      queueAll();
      if (useDebug.getState().status === 'starting') useDebug.setState({ status: 'running' });
      if (setting<boolean>('openToolWindowOnStart')) useLayout.getState().showToolWindow('debug');
      if (demo) appendOutput('SIMULATED DEBUG SESSION — no .NET process is running.\n');
    } catch (e) { if (gen === generation) { await dispose(); clearSession(); error(e); } }
  },
  async finish(): Promise<void> { ++generation; await dispose(); clearSession(); },
  async stop(confirm = false): Promise<void> {
    if (useDebug.getState().status === 'idle') return;
    if (confirm && setting<boolean>('confirmStop') && !window.confirm('Stop the current debug session?')) return;
    // Stopping an *attached* session detaches: the process you attached to keeps running.
    const terminate = !useDebug.getState().attached;
    ++generation; useDebug.setState({ status: 'terminating' });
    if (BuildService.isRunning) await BuildService.stop();
    if (opening) await opening.catch(() => undefined);
    const c = client;
    if (c) await c.request('disconnect', { terminateDebuggee: terminate }, { timeoutMs: 2500 }).catch(() => undefined);
    await dispose(); clearSession();
  },
  detach(): Promise<void> { return this.stop(false); },
  async restart(): Promise<void> { const config = previousConfig; await this.stop(); await this.start(config); },
  async command(command: string): Promise<void> {
    const c = client; if (!c) return;
    try {
      let threadId = useDebug.getState().threadId;
      if (!threadId && command === 'pause') threadId = (await c.request<{ threads: Thread[] }>('threads')).threads[0]?.id;
      if (command === 'next' || command === 'stepIn' || command === 'stepOut') lastStep = command; else lastStep = undefined;
      if (threadId) await c.request(command, { threadId });
    } catch (e) { error(e); }
  },
  /** Starts a session when idle; otherwise continues to a temporary breakpoint at the caret. `force` ignores all other breakpoints. */
  async runToCursor(force = false, at?: { path: string; line: number }): Promise<void> {
    const path = at?.path ?? EditorService.activePath; const line = at?.line ?? EditorService.activeEditor?.getPosition()?.lineNumber;
    if (!path || !line) return;
    const status = useDebug.getState().status;
    if (status === 'idle') return this.start(undefined, undefined, { runTo: { path, line, force } });
    if (status !== 'paused' || !client) return;
    temp = { path, line, force };
    try {
      let answer: AdapterBreakpoint | undefined;
      for (const p of force ? sourcePaths(temp) : [path]) { const a = await enqueue(() => synchronize(p)); if (debugPathKey(p) === debugPathKey(path)) answer = a; }
      if (!answer?.verified) throw new Error(answer?.message || 'The run-to-cursor breakpoint could not be verified at this line.');
      await this.command('continue');
    } catch (e) { finishTemp(); error(e); }
  },
  async refresh(threadId?: number): Promise<void> {
    const c = client; if (!c) return; const v = ++pausedVersion;
    const { threads } = await c.request<{ threads: Thread[] }>('threads'); if (v !== pausedVersion || c !== client) return;
    const tid = threadId ?? threads[0]?.id; useDebug.setState({ threads, threadId: tid, frames: [], scopes: [], variables: {} }); if (tid === undefined) return;
    const stack = await c.request<{ stackFrames: Frame[]; totalFrames?: number }>('stackTrace', { threadId: tid, startFrame: 0, levels: 20 }); if (v !== pausedVersion || c !== client) return;
    useDebug.setState({ frames: stack.stackFrames, totalFrames: stack.totalFrames }); if (stack.stackFrames[0]) await this.selectFrame(stack.stackFrames[0], setting<boolean>('focusEditorOnBreak'));
  },
  async loadMoreFrames(): Promise<void> {
    const c = client; const s = useDebug.getState(); if (!c || !s.threadId || s.status !== 'paused') return; const v = pausedVersion;
    try {
      const result = await c.request<{ stackFrames: Frame[]; totalFrames?: number }>('stackTrace', { threadId: s.threadId, startFrame: s.frames.length, levels: 20 });
      if (v === pausedVersion && c === client && s.threadId === useDebug.getState().threadId) useDebug.setState((current) => ({ frames: [...current.frames, ...result.stackFrames], totalFrames: result.totalFrames ?? (result.stackFrames.length < 20 ? current.frames.length + result.stackFrames.length : undefined) }));
    } catch (e) { error(e); }
  },
  async selectFrame(frame: Frame, focus = true): Promise<void> {
    const c = client; if (!c) return; const v = pausedVersion;
    useDebug.setState((s) => ({ frameId: frame.id, scopes: [], variables: {}, epoch: s.epoch + 1 }));
    if (focus && frame.source?.path) await EditorService.openFile(fromAdapterPath(frame.source.path), { line: frame.line, column: frame.column });
    const { scopes } = await c.request<{ scopes: Scope[] }>('scopes', { frameId: frame.id });
    if (v === pausedVersion && c === client && useDebug.getState().frameId === frame.id) useDebug.setState({ scopes });
  },
  async setVariable(ref: number, name: string, value: string): Promise<void> {
    const c = client; if (!c || c.capabilities.supportsSetVariable !== true) return;
    try { await c.request('setVariable', { variablesReference: ref, name, value, ...valueFormatArgs() }); useDebug.setState((s) => { const variables = { ...s.variables }; delete variables[ref]; return { variables, epoch: s.epoch + 1 }; }); await this.variables(ref); } catch (e) { error(e); }
  },
  async variables(ref: number): Promise<void> {
    const c = client; if (!c || !ref || useDebug.getState().variables[ref] || inflight.has(ref)) return; const v = pausedVersion;
    inflight.add(ref);
    try {
      const result = await c.request<{ variables: Variable[] }>('variables', { variablesReference: ref, ...valueFormatArgs() });
      if (v === pausedVersion && c === client) useDebug.setState((s) => ({ variables: { ...s.variables, [ref]: result.variables } }));
    } catch (e) { if (v === pausedVersion) useDebug.setState((s) => ({ variables: { ...s.variables, [ref]: [{ name: '⚠', value: e instanceof Error ? e.message : String(e), variablesReference: 0 }] } })); }
    finally { inflight.delete(ref); }
  },
  async fetchChildren(ref: number): Promise<Variable[]> { await this.variables(ref); return useDebug.getState().variables[ref] ?? []; },
  /** Drops cached variable values (e.g. numeric format changed); watches re-evaluate through the epoch bump. */
  invalidate(): void { inflight.clear(); useDebug.setState((s) => ({ variables: {}, epoch: s.epoch + 1 })); },
};
