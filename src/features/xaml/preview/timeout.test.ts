import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeKey } from '@/platform/path';
import { COLD_RENDER_TIMEOUT_MS, HELLO_TIMEOUT_MS, PreviewHostClient } from './hostClient';
import { MAX_TIMEOUTS, SessionManager, type ManagerEnv } from './manager';
import { createSessionStore, getSession, sessionKey } from './sessions';
import type { RenderResult } from './protocol';
import type { HostTransport } from './transport';

let mtime = 0;

vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => true }));

interface Msg { id: number; type: string; options?: { timeoutMs?: number } }

/** Answers hello; renders are answered only while `answer()` is true. */
function transport(sent: Msg[], answer: () => boolean): () => Promise<HostTransport> {
  return async () => {
    let message: (j: string) => void = () => undefined;
    return {
      pid: 1,
      send: (json) => {
        const m = JSON.parse(json) as Msg;
        sent.push(m);
        if (m.type === 'render' && !answer()) return;
        const body = m.type === 'hello' ? { protocol: 2, version: '1', runtime: 'x', wpfVersion: '8', pid: 1 } : {};
        queueMicrotask(() => message(JSON.stringify({ id: m.id, type: m.type, ok: true, ...body })));
      },
      onMessage: (cb) => { message = cb; },
      onStderr: () => undefined,
      onExit: () => undefined,
      kill: async () => undefined,
    };
  };
}

describe('render timeouts', () => {
  afterEach(() => vi.useRealTimers());

  it('gives the cold render 60 s and later renders the configured 20 s', async () => {
    vi.useFakeTimers();
    const sent: Msg[] = [];
    let answer = true;
    const client = new PreviewHostClient(transport(sent, () => answer));
    await client.render({ xamlText: 'a', options: {} });
    await client.render({ xamlText: 'b', options: {} });
    expect(sent.filter((m) => m.type === 'render').map((m) => m.options?.timeoutMs)).toEqual([COLD_RENDER_TIMEOUT_MS, 20_000]);
    expect(HELLO_TIMEOUT_MS).toBe(40_000);

    answer = false;
    let res: RenderResult | undefined;
    void client.render({ xamlText: 'c' }).then((r) => (res = r));
    await vi.advanceTimersByTimeAsync(24_000);
    expect(res).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(res?.error?.kind).toBe('timeout');

    // the host was killed: the next process is cold again
    answer = true;
    await client.render({ xamlText: 'd' });
    expect(sent.filter((m) => m.type === 'render').at(-1)?.options?.timeoutMs).toBe(COLD_RENDER_TIMEOUT_MS);
  });

  it('pauses automatic re-renders after two timeouts in a row until Retry', async () => {
    let renders = 0;
    let timeout = true;
    let saved: (p: string) => void = () => undefined;
    const noop = () => () => {};
    const env: ManagerEnv = {
      docs: {
        getText: () => '<Window/>', version: () => 1, isLarge: () => false, activePath: () => '/ws/Main.xaml',
        onActive: noop, onContent: noop, onSaved: (cb) => ((saved = cb), () => {}), onDisposed: noop, onStructureHover: noop, watchCaret: noop,
        reveal: async () => {}, publishMarkers: () => {},
      },
      host: {
        render: async () => (renders++, timeout ? { ok: false, offline: true, error: { kind: 'timeout', message: 't' } } : { ok: false, error: { kind: 'parse', message: 'x' } }),
        hitTest: async () => null, closeSession: async () => true, cancel: async () => true, onRestarted: noop, setVisible: () => {}, hasCapability: () => true,
      },
      build: async (path, text) => ({ req: { xamlText: text, xamlPath: path, appXamlPath: '/ws/App.xaml', loadAssemblies: false }, deps: new Set<string>(), needsBuild: false, notes: [] }),
      depKey: normalizeKey,
      mtime: async () => ++mtime, // every save writes the file
      settings: () => ({ enabled: true, refresh: 'onSave', debounceMs: 10, powerSave: false, defaults: { presetW: 800, presetH: 600, dpi: 100, background: 'checker', showHover: true }, liveCapMb: 48 }),
      store: { get: async () => undefined, set: async () => {} },
      workspaceRoot: () => '/ws', now: () => 1, readBytes: async () => new Uint8Array(),
      urlApi: { create: () => 'blob:x', revoke: () => {} },
    };
    const store = createSessionStore();
    const mgr = new SessionManager(env, store);
    const sleep = (): Promise<void> => new Promise((r) => setTimeout(r, 30));
    const off = mgr.attach('/ws/Main.xaml', 'split');
    await sleep();
    const state = () => getSession(sessionKey('/ws/Main.xaml'), store)!;
    saved('/ws/Main.xaml');
    await sleep();
    expect(renders).toBe(MAX_TIMEOUTS);
    expect(state().paused).toBe(true);
    expect(state().notice).toMatch(/Retry/);
    saved('/ws/Main.xaml');
    await sleep();
    expect(renders).toBe(MAX_TIMEOUTS);

    timeout = false;
    mgr.refresh('/ws/Main.xaml');
    await sleep();
    expect(renders).toBe(MAX_TIMEOUTS + 1);
    expect(state().paused).toBe(false);
    saved('/ws/Main.xaml');
    await sleep();
    expect(renders).toBe(MAX_TIMEOUTS + 2);
    off();
  });
});
