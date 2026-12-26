import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeapQueries } from '@/features/profiler/host/heapQueries';
import { takeHeapSnapshot } from '@/features/profiler/session/snapshot';
import { SPAWN_ENV } from '@/features/profiler/host/transport';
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
