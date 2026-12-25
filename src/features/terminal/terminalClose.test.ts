import { describe, expect, it, vi } from 'vitest';

const kill = vi.fn(async () => undefined);
let finishSpawn: () => void = () => undefined;
let emit: (d: string) => void = () => undefined;

vi.mock('@/features/trust/trustCore', () => ({ checkTrust: () => true }));
vi.mock('@/features/dotnet/toolSettings', () => ({ getSetting: () => '', parseEnvLines: () => ({}) }));
vi.mock('@/features/project/projectStore', () => ({ useProjects: { getState: () => ({ descriptor: { rootDir: '/w' } }) } }));
vi.mock('@/app/services', () => ({
  platform: () => ({
    pty: {
      create: () => new Promise((resolve) => {
        finishSpawn = () => resolve({ pid: 1, kill, write: vi.fn(), resize: vi.fn(), onData: (cb: (d: string) => void) => { emit = cb; }, onExit: () => undefined });
      }),
    },
  }),
}));

import { attachSink, onTerminalClose, terminals, useTerminals } from './terminalStore';

useTerminals.setState({ shells: [{ id: 'sh', name: 'sh', command: 'sh', args: [] }] });
const spawnStarted = () => new Promise((r) => setTimeout(r, 0));

describe('closing a terminal tab', () => {
  it('kills a shell that finishes starting after its tab was closed', async () => {
    const created = terminals.create();
    await spawnStarted();
    terminals.close(useTerminals.getState().tabs[0].id);
    finishSpawn();
    expect(await created).toBeNull();
    expect(kill).toHaveBeenCalledTimes(1);
  });

  it('notifies the view layer and drops output that arrives late', async () => {
    const closed: string[] = [];
    const off = onTerminalClose((id) => closed.push(id));
    const created = terminals.create();
    await spawnStarted();
    finishSpawn();
    const id = (await created)!;
    terminals.close(id);
    emit('late output');
    const got: string[] = [];
    attachSink(id, (d) => got.push(d))();
    expect(closed).toEqual([id]);
    expect(got).toEqual([]);
    off();
  });
});
