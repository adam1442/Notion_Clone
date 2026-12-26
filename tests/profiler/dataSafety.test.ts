import { describe, expect, it } from 'vitest';
import { SPAWN_ENV } from '@/features/profiler/host/transport';

describe('the environment of the profiler host', () => {
  it('forces no roll-forward, which the profiled app would inherit (P-01)', () => {
    expect(Object.keys(SPAWN_ENV)).not.toContain('DOTNET_ROLL_FORWARD');
  });
});
