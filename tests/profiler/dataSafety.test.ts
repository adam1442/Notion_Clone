import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeapQueries } from '@/features/profiler/host/heapQueries';
import { takeHeapSnapshot } from '@/features/profiler/session/snapshot';
import { ProcessTransport, SPAWN_ENV } from '@/features/profiler/host/transport';
import type { ProcessHandle } from '@/platform/types';
import * as settings from '@/features/settings/api';

describe('the environment of the profiler host', () => {
  it('forces no roll-forward, which the profiled app would inherit (P-01)', () => {
    expect(Object.keys(SPAWN_ENV)).not.toContain('DOTNET_ROLL_FORWARD');
  });
});

describe('snapshot.take sends the disk quota of the user (P-03, N-01)', () => {
  afterEach(() => vi.restoreAllMocks());
  const fake = () => {
    vi.spyOn(settings, 'getSetting').mockImplementation(((key: string) => (key === 'profiler.sessionQuotaMB' ? 10_240 : undefined)) as typeof settings.getSetting);
    const request = vi.fn(async (_type: string, _params: unknown, _options?: unknown) => ({ snapshot: { snapshotId: 's' } }));
    return { request, client: { request, on: () => () => undefined, hold: () => () => undefined } as never };
  };

  it('from the Live page', async () => {
    const { request, client } = fake();
    await takeHeapSnapshot(client, { sessionsDir: 'C:/data', workspaceKey: 'ws' }, 7);
    expect(request.mock.calls[0]![1]).toMatchObject({ quotaMB: 10_240 });
  });

  it('from the Memory page and the leak assistant', async () => {
    const { request, client } = fake();
    await new HeapQueries(client, { sessionsDir: 'C:/data', workspaceKey: 'ws' }).take(7);
    expect(request.mock.calls[0]![1]).toMatchObject({ quotaMB: 10_240 });
  });
});

describe('stopping the host never kills the launched app (P-10)', () => {
  afterEach(() => vi.useRealTimers());
  const handle = () => {
    let exit: (code: number) => void = () => undefined;
    const kill = vi.fn(async (_tree?: boolean) => undefined);
    const h = { pid: 1, kill, onStdout: () => () => undefined, onStderr: () => () => undefined, onExit: (cb: (c: number) => void) => { exit = cb; return () => undefined; } };
    return { kill, exit: () => exit(0), transport: new ProcessTransport(h as unknown as ProcessHandle) };
  };

  it('kills the host process without its process tree', async () => {
    const { kill, transport } = handle();
    await transport.kill();
    expect(kill.mock.calls).toEqual([[false]]);
  });

  it('does not kill a host that exits by itself within the grace time', async () => {
    vi.useFakeTimers();
    const { kill, exit, transport } = handle();
    const done = transport.kill(10_000);
    await vi.advanceTimersByTimeAsync(3000);
    exit();
    await done;
    expect(kill).not.toHaveBeenCalled();
  });

  it('kills a stuck host after the grace time, still without the tree', async () => {
    vi.useFakeTimers();
    const { kill, transport } = handle();
    const done = transport.kill(10_000);
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(kill.mock.calls).toEqual([[false]]);
  });
});
