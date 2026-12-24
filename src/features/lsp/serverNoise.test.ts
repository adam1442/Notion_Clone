import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ entries: [] as { kind: 'dir' | 'file'; name: string; path: string }[] }));
vi.mock('@/app/services', () => ({ platformReady: Promise.resolve({ fs: { readDir: async () => h.entries } }) }));

import { CancellationTokenSource } from '@/core/async';
import { reportToText } from './diagnostics/featureReport';
import { clearTelemetry, lastRequests } from './featureTelemetry';
import { LspClient } from './LspClient';
import { csharpLsProfile } from './profiles/csharpLs';
import { roslynProfile } from './profiles/roslyn';
import type { ProfileContext } from './profiles/types';
import { getLspSettings } from './settings';
import { lspLogStore, type LspLogLine } from './stores/logStore';

type Msg = { id?: number; method?: string; params?: any; result?: any };
const context = (kind: 'solution' | 'project' | 'folder'): ProfileContext => ({
  workspace: { root: '/ws', kind, name: 'ws', entryFile: kind === 'folder' ? undefined : '/ws/App.sln' },
  settings: getLspSettings(),
  dotnetInfo: { available: true, sdks: [] },
  logDir: '/logs',
});

function setup(ctx = context('solution'), profile = csharpLsProfile) {
  const sent: Msg[] = [];
  let receive: (json: string) => void = () => undefined;
  const transport = { send: (j: string) => void sent.push(JSON.parse(j)), onMessage: (cb: (j: string) => void) => ((receive = cb), () => undefined) };
  const client = new LspClient(transport as never, profile, ctx);
  const server = (m: Msg & { error?: { code: number; message: string } }) => receive(JSON.stringify({ jsonrpc: '2.0', ...m }));
  return { client, sent, server };
}

const FILE_BASED = 'projects.dotnet_enable_file_based_programs';
async function ask(s: ReturnType<typeof setup>, id: number): Promise<unknown> {
  s.server({ id, method: 'workspace/configuration', params: { items: [{ section: FILE_BASED }] } });
  await new Promise((r) => setTimeout(r));
  return s.sent.find((m) => m.id === id && !m.method)!.result[0];
}

beforeEach(() => {
  h.entries = [];
  clearTelemetry();
});

describe('file-based programs', () => {
  it.each(['solution', 'project'] as const)('are off when a %s is loaded', async (kind) => {
    expect(await ask(setup(context(kind), roslynProfile), 1)).toBe(false);
  });

  it('keep the server default in a folder without projects', async () => {
    const ctx = context('folder');
    const s = setup(ctx, roslynProfile);
    await roslynProfile.afterInitialized(s.client, ctx);
    expect(await ask(s, 1)).toBeNull();
  });

  it('are off once projects are found in a folder, and the server is told to ask again', async () => {
    h.entries = [{ kind: 'file', name: 'A.csproj', path: '/ws/A.csproj' }];
    const ctx = context('folder');
    const s = setup(ctx, roslynProfile);
    expect(await ask(s, 1)).toBeNull();
    await roslynProfile.afterInitialized(s.client, ctx);
    expect(s.sent.map((m) => m.method).filter(Boolean)).toEqual(['workspace/didChangeConfiguration', 'project/open']);
    expect(await ask(s, 2)).toBe(false);
  });
});

describe('cancelled requests', () => {
  it.each([
    ['textDocument/inlayHint', 'inlayHints', -32800],
    ['codeLens/resolve', 'codeLens', -32802],
    ['textDocument/codeAction', 'codeActions', -32801],
  ] as const)('%s is recorded as cancelled, not as an error', async (method, feature, code) => {
    const s = setup();
    const p = s.client.request(method, {});
    s.server({ id: s.sent[0].id, error: { code, message: 'Cancelled' } });
    await expect(p).rejects.toMatchObject({ code });
    expect(lastRequests(feature)[0]).toMatchObject({ cancelled: true });
    expect(lastRequests(feature)[0].error).toBeUndefined();
  });

  it('covers client-side cancellation, while real failures stay errors', async () => {
    const s = setup();
    const cts = new CancellationTokenSource();
    const p = s.client.request('textDocument/inlayHint', {}, cts.token);
    cts.cancel();
    await expect(p).rejects.toBeTruthy();
    const q = s.client.request('textDocument/inlayHint', {});
    s.server({ id: s.sent[s.sent.length - 1].id, error: { code: -32603, message: 'boom' } });
    await expect(q).rejects.toBeTruthy();
    const [a, b] = lastRequests('inlayHints');
    expect(a.cancelled).toBe(true);
    expect(b.error).toBe('boom');
  });
});

describe('RazorDynamicFileInfoProvider noise', () => {
  const level = (message: string): string => {
    const seen: LspLogLine[] = [];
    const off = lspLogStore.onAppend((l) => seen.push(l));
    setup().server({ method: 'window/logMessage', params: { type: 1, message } });
    off();
    return seen[0].level;
  };
  it('downgrades only the exact message', () => {
    expect(level('RazorDynamicFileInfoProvider not initialized')).toBe('log');
    expect(level('[solution/open] RazorDynamicFileInfoProvider not initialized')).toBe('log');
    expect(level('RazorDynamicFileInfoProvider not initialized: NullReferenceException')).toBe('error');
    expect(level('Something else failed')).toBe('error');
  });
});

describe('report wording', () => {
  it('labels unanswered configuration keys "server default" and prints the CodeLens provider', () => {
    const text = reportToText({
      server: { running: true, name: 'r', profile: 'roslyn', version: '1', ready: true },
      document: null,
      rows: [{ id: 'codeLens', label: 'Code lens', caps: [{ method: 'textDocument/codeLens', static: true, dynamic: false }], advertised: true, provider: { registered: true, languages: ['csharp'] }, editorOption: '', setting: '', last: [{ t: 0, method: 'codeLens/resolve', params: '', ms: 1, count: null, cancelled: true }] }],
      configs: [{ section: 'x.y', value: null, known: false, t: 0 }],
    });
    expect(text).toContain('server default x.y = null');
    expect(text).not.toContain('UNKNOWN');
    expect(text).not.toContain('ERROR');
    expect(text).toContain('codeLens/resolve  1 ms count=- cancelled');
    expect(text).toContain('provider: registered csharp');
  });
});
