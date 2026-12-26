import { describe, expect, it, vi } from 'vitest';
import { normalizeKey } from '@/platform/path';
import { PreviewHostClient } from './hostClient';
import { SessionManager, type ManagerEnv } from './manager';
import { createSessionStore } from './sessions';
import type { HostTransport } from './transport';

vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => true }));

/** Answers hello / shutdown / render like the host; `hint` makes the first render ask for a restart. */
function transport(hint: () => string | undefined, started: number[]): () => Promise<HostTransport> {
  return async () => {
    started.push(started.length);
    let message: (j: string) => void = () => undefined;
    return {
      pid: 1,
      send: (json) => {
        const m = JSON.parse(json) as { id: number; type: string };
        const h = m.type === 'render' ? hint() : undefined;
        const body = m.type === 'hello' ? { protocol: 2, version: '1', runtime: 'x', wpfVersion: '8', pid: 1 } : h ? { restart: true, hint: h } : {};
        queueMicrotask(() => message(JSON.stringify({ id: m.id, type: m.type, ok: true, ...body })));
      },
      onMessage: (cb) => { message = cb; },
      onStderr: () => undefined,
      onExit: () => undefined,
      kill: async () => undefined,
    };
  };
}
let mtime = 0;
const sleep = (ms = 30): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('restart after a rebuild', () => {
  const run = async (hint: string): Promise<number> => {
    let first = true;
    const client = new PreviewHostClient(transport(() => (first ? ((first = false), hint) : undefined), []));
    const restarted = vi.fn();
    client.onRestarted(restarted);
    await client.render({ xamlText: '<Grid/>' });
    await sleep();
    return restarted.mock.calls.length;
  };

  it('asks for a new render once the host was stopped because the assemblies changed', async () => {
    expect(await run('restart: project assemblies changed')).toBe(1);
  });

  it('does not re-render for a memory restart (that could loop)', async () => {
    expect(await run('restart: working set 900 MB')).toBe(0);
  });
});

describe('dependencies of source controls and builds', () => {
  const setup = (loadAssemblies: boolean) => {
    const on = { saved: (_p: string) => {}, built: () => {} };
    let renders = 0;
    const noop = () => () => {};
    const env: ManagerEnv = {
      docs: {
        getText: () => '<Window/>', version: () => 1, isLarge: () => false, activePath: () => '/ws/Main.xaml',
        onActive: noop, onContent: noop, onSaved: (cb) => ((on.saved = cb), () => {}), onDisposed: noop, onStructureHover: noop, watchCaret: noop,
        reveal: async () => {}, publishMarkers: () => {},
      },
      host: {
        render: async () => (renders++, { ok: false, error: { kind: 'parse', message: 'x' }, sourceFiles: ['/ws/Views/Card.xaml'] }),
        hitTest: async () => null, closeSession: async () => true, cancel: async () => true, onRestarted: noop, setVisible: () => {}, hasCapability: () => true,
      },
      build: async (path, text) => ({ req: { xamlText: text, xamlPath: path, loadAssemblies }, deps: new Set<string>(), needsBuild: false, notes: [] }),
      depKey: normalizeKey,
      mtime: async () => ++mtime, // every save writes the file
      onBuilt: (cb) => ((on.built = cb), () => {}),
      settings: () => ({ enabled: true, refresh: 'onSave', debounceMs: 10, powerSave: false, defaults: { presetW: 800, presetH: 600, dpi: 100, background: 'checker', showHover: true }, liveCapMb: 48 }),
      store: { get: async () => undefined, set: async () => {} },
      workspaceRoot: () => '/ws', now: () => 1, readBytes: async () => new Uint8Array(),
      urlApi: { create: () => 'blob:x', revoke: () => {} },
    };
    const mgr = new SessionManager(env, createSessionStore());
    return { mgr, on, renders: () => renders };
  };

  it('re-renders the parent when a control file reported by the host is saved', async () => {
    const s = setup(false);
    const off = s.mgr.attach('/ws/Main.xaml', 'split');
    await sleep();
    expect(s.renders()).toBe(1);
    expect([...s.mgr.dependencies('/ws/Main.xaml')]).toContain('/ws/Views/Card.xaml');
    s.on.saved('/ws/Views/Card.xaml');
    await sleep();
    expect(s.renders()).toBe(2);
    off();
  });

  it('re-renders after a build only when project assemblies are in play', async () => {
    for (const [load, expected] of [[true, 2], [false, 1]] as const) {
      const s = setup(load);
      const off = s.mgr.attach('/ws/Main.xaml', 'split');
      await sleep();
      s.on.built();
      await sleep();
      expect(s.renders()).toBe(expected);
      off();
    }
  });
});
