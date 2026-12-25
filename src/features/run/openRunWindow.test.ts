import { beforeAll, describe, expect, it } from 'vitest';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';

describe('floating tool windows', () => {
  beforeAll(() => {
    toolWindows.register({ id: 'run', title: 'Run', category: 'Run & Debug', icon: 'run', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 260, component: async () => ({ default: () => null }) });
  });
  const state = () => useLayout.getState();

  it('opens in its own window instead of the dock, and remembers the mode after closing', () => {
    state().showToolWindow('run');
    state().setFloating('run', true);
    expect(state().active.bottom).toBeNull();
    expect(state().floatOpen.run).toBe(1);

    state().toggleToolWindow('run');
    expect(state().floatOpen.run).toBeUndefined();
    state().showToolWindow('run');
    state().showToolWindow('run');
    expect(state().floatOpen.run).toBe(2);
    expect(state().active.bottom).toBeNull();

    state().setFloating('run', false);
    expect(state().active.bottom).toBe('run');
    expect(state().floating.run).toBeUndefined();
  });
});
