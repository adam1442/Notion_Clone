// @vitest-environment jsdom
// Disabling the profiler plugin must remove every lens, badge, problem, decoration source, action and listener it added.
import { describe, expect, it } from 'vitest';
import { DisposableStore } from '@/core/disposable';
import { runInScope } from '@/core/registrationScope';
import { collectRegistrySnapshot } from '../registrySnapshot';

describe('profiler IDE integration registration', () => {
  it('registers lens/actions/badges and removes all of it (incl. overlay data and Problems) on dispose', async () => {
    await import('../coreRegisters');
    const { registerIdeIntegration } = await import('@/features/profiler/ide/overlayRegister');
    const { useOverlay } = await import('@/features/profiler/ide/overlayStore');
    const { fileKey } = await import('@/features/profiler/ide/pathKey');
    const { decorationFor } = await import('@/features/explorer/decorations');
    const { useExtraProblems, flattenExtraProblems } = await import('@/features/problems/extra');
    const { syncProblems } = await import('@/features/profiler/ide/problemsSync');

    const before = collectRegistrySnapshot();
    const store = new DisposableStore();
    runInScope(store, () => registerIdeIntegration());
    const active = JSON.stringify(collectRegistrySnapshot());
    for (const id of ['profiler.revealInProfiler', 'profiler.showCallers', 'profiler.findAllocations', 'profiler.profileMethodProject', 'profiler.toggleOverlay', 'profiler.bookmarkFinding']) expect(active).toContain(id);
    expect(active).toContain('codeLensContributors');

    const path = 'C:/app/W.cs';
    const finding = { id: 'f', ruleId: 'cpu.hot-spot', category: 'cpu', severity: 'critical' as const, confidence: 'estimated', title: 'Hot', what: '', why: '', fix: 'Fix it.', method: 'M', type: 'T', methodId: 1, line: 4, timeRange: null, evidence: [] };
    const fo = { key: fileKey(path), path, methods: [], findings: [finding], stale: false };
    useOverlay.getState().setData({ sessionId: 's', title: 't', recordedEndMs: 1, lostEvents: 0, files: { [fo.key]: fo }, explorer: { [fo.key]: { badge: '⚠1', tooltip: 'Profiler: 1 finding', tone: 'warn' } }, findings: [finding] });
    syncProblems();
    expect(decorationFor(path)?.badge).toBe('⚠1');
    const problems = flattenExtraProblems(useExtraProblems.getState().owners);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ source: 'profiler', severity: 'warning', line: 4 }); // critical is a warning, never an error

    store.dispose();
    expect(useOverlay.getState().data).toBeNull();
    expect(flattenExtraProblems(useExtraProblems.getState().owners)).toHaveLength(0);
    expect(decorationFor(path)).toBeUndefined();
    expect(collectRegistrySnapshot()).toEqual(before);
  }, 60_000);

  it('clearing the session removes the Problems entries and the badges', async () => {
    const { useOverlay } = await import('@/features/profiler/ide/overlayStore');
    const { syncProblems } = await import('@/features/profiler/ide/problemsSync');
    const { useExtraProblems, flattenExtraProblems } = await import('@/features/problems/extra');
    useOverlay.getState().clear();
    syncProblems();
    expect(flattenExtraProblems(useExtraProblems.getState().owners)).toHaveLength(0);
  });
});
