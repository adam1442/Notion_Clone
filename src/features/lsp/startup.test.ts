import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Msg = { id?: number; method?: string; params?: any; result?: unknown; error?: { code: number; message: string } };

const h = vi.hoisted(() => ({
  platform: null as any,
  monaco: null as any,
  loadGate: null as null | Promise<void>,
  profile: 'roslyn' as 'roslyn' | 'csharp-ls',
}));

vi.mock('@/app/services', () => ({
  get platformReady() {
    return Promise.resolve(h.platform);
  },
}));
vi.mock('@/features/editor/monaco/loader', () => ({
  loadMonaco: async () => {
    await h.loadGate;
    return h.monaco;
  },
}));
vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => true }));
vi.mock('./provision', () => ({ provisionServer: async () => undefined }));
vi.mock('./adapters', () => ({ registerAdapters: () => ({ dispose: () => undefined }) }));
vi.mock('./adapters/navigation', () => ({ installEditorOpener: () => undefined, ensureModels: async () => undefined }));
vi.mock('./settings', async (orig) => {
  const real = await orig<typeof import('./settings')>();
  return { ...real, getLspSettings: () => ({ ...real.getLspSettings(), server: h.profile }), onLspSettingsChanged: () => () => undefined };
});

import { CancellationTokenSource } from '@/core/async';
import { lspOrganizeUsings } from '@/features/cleanup/lspFormat';
import { useWorkspace } from '@/state/workspace.store';
import { LanguageServerManager as manager } from './LanguageServerManager';
import { getServerStatus, patchServerStatus } from './stores/statusStore';

class FakeTransport {
  sent: Msg[] = [];
  private onMsg: (json: string) => void = () => undefined;
  private exit: (code: number | null) => void = () => undefined;
  async start(): Promise<void> {}
  async stop(): Promise<void> {}
  pid = (): number => 1;
  onMessage = (cb: (json: string) => void) => {
    this.onMsg = cb;
    return () => undefined;
  };
  onLog = () => () => undefined;
  onExit = (cb: (code: number | null) => void) => {
    this.exit = cb;
    return () => undefined;
  };
  send(json: string): void {
    const m = JSON.parse(json) as Msg;
    this.sent.push(m);
    if (m.id === undefined || !m.method) return;
    const result = m.method === 'initialize' ? { capabilities: { textDocumentSync: 2, hoverProvider: true } } : null;
    queueMicrotask(() => this.server({ id: m.id, result }));
  }
  server(m: Msg): void {
    this.onMsg(JSON.stringify({ jsonrpc: '2.0', ...m }));
  }
  crash(): void {
    this.exit(1);
  }
  ready(): void {
    this.server({ method: 'workspace/projectInitializationComplete' });
  }
  of(method: string): Msg[] {
    return this.sent.filter((m) => m.method === method);
  }
}

function fakeMonaco() {
  const models: any[] = [];
  const created = new Set<(m: any) => void>();
  const disposing = new Set<(m: any) => void>();
  const sub = (set: Set<(m: any) => void>) => (cb: (m: any) => void) => {
    set.add(cb);
    return { dispose: () => set.delete(cb) };
  };
  return {
    editor: { getModels: () => [...models], onDidCreateModel: sub(created), onWillDisposeModel: sub(disposing), onDidChangeModelLanguage: () => ({ dispose: () => undefined }) },
    add(path: string, text: string) {
      let value = text;
      let version = 1;
      let disposed = false;
      const listeners = new Set<(e: any) => void>();
      const model = {
        uri: { scheme: 'file', path },
        getLanguageId: () => 'csharp',
        getValue: () => value,
        getVersionId: () => version,
        isDisposed: () => disposed,
        onDidChangeContent: (cb: (e: any) => void) => {
          listeners.add(cb);
          return { dispose: () => listeners.delete(cb) };
        },
        edit(next: string) {
          value = next;
          version++;
          listeners.forEach((l) => l({ changes: [], isFlush: true, versionId: version }));
        },
        dispose() {
          disposing.forEach((c) => c(model));
          disposed = true;
          models.splice(models.indexOf(model), 1);
        },
      };
      models.push(model);
      created.forEach((c) => c(model));
      return model;
    },
  };
}

let transports: FakeTransport[] = [];
let monaco: ReturnType<typeof fakeMonaco>;
const flush = () => vi.advanceTimersByTimeAsync(20);
const last = () => transports[transports.length - 1];
const opened = (t = last()) => t.of('textDocument/didOpen').map((m) => m.params.textDocument);

async function start(): Promise<FakeTransport> {
  void manager.ensureStarted();
  await flush();
  return last();
}

beforeEach(() => {
  vi.useFakeTimers();
  transports = [];
  monaco = fakeMonaco();
  h.monaco = monaco;
  h.loadGate = null;
  h.profile = 'roslyn';
  h.platform = {
    system: { capabilities: { nativeLsp: true }, info: async () => ({ appDataDir: '/data' }) },
    process: { which: async () => '/dotnet', run: async () => ({ code: 0, stdout: '9.0.100 [/sdk]\n' }) },
    fs: { readDir: async () => [], watch: async () => () => undefined },
    lsp: {
      createTransport: () => {
        const t = new FakeTransport();
        transports.push(t);
        return t;
      },
    },
  };
  useWorkspace.setState({ root: '/ws', kind: 'solution', entryFile: '/ws/App.slnx', name: 'App' });
});

afterEach(async () => {
  const stopping = manager.stop();
  await vi.advanceTimersByTimeAsync(5000);
  await stopping;
  patchServerStatus({ state: 'stopped', retries: 0 });
  vi.useRealTimers();
});

describe('startup: documents wait for projectInitializationComplete', () => {
  it('sends no didOpen or document request before ready, then opens each document once with its latest text', async () => {
    const a = monaco.add('/ws/A.cs', 'a1');
    const closed = monaco.add('/ws/Closed.cs', 'x');
    const t = await start();
    expect(t.of('solution/open')).toHaveLength(1);

    const hover = manager.client!.request('textDocument/hover', { textDocument: { uri: 'file:///ws/A.cs' } });
    a.edit('a2');
    monaco.add('/ws/B.cs', 'b1').edit('b2');
    closed.dispose();
    await vi.advanceTimersByTimeAsync(60_000 * 2);
    expect(t.sent.filter((m) => m.method?.startsWith('textDocument/'))).toEqual([]);
    expect(getServerStatus().state).toBe('indexing');
    // Time-limited callers must not leave a held request behind that would edit the file later.
    await expect(lspOrganizeUsings('/ws/A.cs')).resolves.toBe(false);

    t.ready();
    await flush();
    expect(opened().map((d) => [d.uri.split('/').pop(), d.text])).toEqual([['A.cs', 'a2'], ['B.cs', 'b2']]);
    const methods = t.sent.map((m) => m.method);
    expect(methods.indexOf('textDocument/hover')).toBeGreaterThan(methods.lastIndexOf('textDocument/didOpen'));
    await expect(hover).resolves.toBeNull();
    expect(getServerStatus().state).toBe('ready');

    t.ready();
    a.edit('a3');
    await flush();
    expect(opened()).toHaveLength(2);
    expect(t.of('textDocument/didChange')).toHaveLength(1);
  });

  it('a held request can be cancelled and is never sent', async () => {
    const t = await start();
    const cts = new CancellationTokenSource();
    const p = manager.client!.request('textDocument/hover', {}, cts.token);
    const rejected = expect(p).rejects.toMatchObject({ code: -32800 });
    cts.cancel();
    await rejected;
    t.ready();
    await flush();
    expect(t.of('textDocument/hover')).toEqual([]);
    expect(t.of('$/cancelRequest')).toEqual([]);
  });

  it('handles ready arriving while the editor is still loading', async () => {
    let release!: () => void;
    h.loadGate = new Promise<void>((r) => (release = r));
    monaco.add('/ws/A.cs', 'a1');
    const t = await start();
    t.ready();
    void manager.client!.request('textDocument/hover', {});
    release();
    await flush();
    expect(opened()).toHaveLength(1);
    const methods = t.sent.map((m) => m.method);
    expect(methods.indexOf('textDocument/hover')).toBeGreaterThan(methods.indexOf('textDocument/didOpen'));
  });

  it('a silent server cannot block forever', async () => {
    monaco.add('/ws/A.cs', 'a1');
    await start();
    await vi.advanceTimersByTimeAsync(179_000);
    expect(opened()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(opened()).toHaveLength(1);
  });

  it('a server that is still loading (logging) gets more time, up to a hard cap', async () => {
    monaco.add('/ws/A.cs', 'a1');
    const t = await start();
    for (let i = 0; i < 8; i++) {
      await vi.advanceTimersByTimeAsync(100_000);
      t.server({ method: 'window/logMessage', params: { type: 3, message: `Loading project ${i}` } });
    }
    expect(opened()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(101_000);
    expect(opened()).toHaveLength(1);
  });

  it('restart during the wait: the old session opens nothing, the new one opens once', async () => {
    monaco.add('/ws/A.cs', 'a1');
    const first = await start();
    const held = manager.client!.request('textDocument/hover', {});
    const rejected = expect(held).rejects.toBeTruthy();
    const restarting = manager.restart();
    await flush();
    await restarting;
    await rejected;
    expect(transports).toHaveLength(2);
    first.ready();
    await vi.advanceTimersByTimeAsync(200_000);
    expect(opened(first)).toHaveLength(0);
    expect(first.of('textDocument/hover')).toHaveLength(0);
    expect(opened()).toHaveLength(1);
  });

  it('restart while launch() is still running starts a new server', async () => {
    h.loadGate = new Promise<void>((r) => setTimeout(r, 1000));
    monaco.add('/ws/A.cs', 'a1');
    const first = await start();
    const restarting = manager.restart();
    await vi.advanceTimersByTimeAsync(3000);
    await restarting;
    expect(transports).toHaveLength(2);
    last().ready();
    first.ready();
    await flush();
    expect(opened(first)).toHaveLength(0);
    expect(opened()).toHaveLength(1);
  });

  it('stop or crash during the wait leaves nothing behind', async () => {
    const t = await start();
    const stopping = manager.stop();
    await flush();
    await stopping;
    monaco.add('/ws/A.cs', 'a1');
    await vi.advanceTimersByTimeAsync(1_000_000);
    expect(opened(t)).toHaveLength(0);

    const t2 = await start();
    t2.crash();
    await vi.advanceTimersByTimeAsync(2000); // backoff → new server
    expect(transports).toHaveLength(3);
    expect(opened(t2)).toHaveLength(0);
    expect(opened()).toHaveLength(0);
    last().ready();
    await flush();
    expect(opened()).toHaveLength(1);
  });

  it('profiles without that ready signal open immediately', async () => {
    h.profile = 'csharp-ls';
    monaco.add('/ws/A.cs', 'a1');
    await start();
    expect(opened()).toHaveLength(1);
  });
});
