// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const docs: { path: string; model: unknown }[] = [];
vi.mock('@/features/editor/service/documents', () => ({ listDocs: () => docs }));

import { attachOverlay, type Mon } from '@/features/profiler/ide/overlayController';
import { provideLenses } from '@/features/profiler/ide/lensProvider';
import { fileKey } from '@/features/profiler/ide/pathKey';
import { useOverlay, type OverlayData } from '@/features/profiler/ide/overlayStore';
import { setSetting } from '@/features/settings/api';

const SRC = ['class W {', '  public int Crunch(int n)', '  {', '    return n;', '  }', '  void Quiet()', '  {', '  }', '}'];
const PATH = 'C:/app/W.cs';

function fakeModel(lines: string[]) {
  let version = 1;
  return {
    id: 'model-1', lines,
    getVersionId: () => version, bump: () => { version++; },
    getLineContent: (n: number) => lines[n - 1] ?? '', getLineCount: () => lines.length, getLineMaxColumn: (n: number) => (lines[n - 1] ?? '').length + 1,
  };
}

interface Counters { listeners: number; collections: number; sets: number; clears: number; last: { options: Record<string, unknown> }[] }
function fakeEditor(model: ReturnType<typeof fakeModel>) {
  const c: Counters = { listeners: 0, collections: 0, sets: 0, clears: 0, last: [] };
  const handlers: Record<string, (() => void)[]> = { content: [], model: [] };
  const sub = (k: string) => (cb: () => void) => { c.listeners++; handlers[k].push(cb); return { dispose: () => { c.listeners--; handlers[k] = handlers[k].filter((x) => x !== cb); } }; };
  const ed = {
    getModel: () => model,
    createDecorationsCollection: () => { c.collections++; return { set: (d: Counters['last']) => { c.sets++; c.last = d; }, clear: () => { c.clears++; c.last = []; } }; },
    onDidChangeModel: sub('model'), onDidChangeModelContent: sub('content'),
  };
  return { ed: ed as never, c, fire: (k: 'content' | 'model') => handlers[k].forEach((h) => h()) };
}
const monaco = { editor: { TrackedRangeStickiness: { NeverGrowsWhenTypingAtEdges: 1 }, OverviewRulerLane: { Right: 4 }, MinimapPosition: { Inline: 1 } } } as unknown as Mon;

const data = (over: Partial<OverlayData> = {}): OverlayData => ({
  sessionId: 's1', title: 'Run', recordedEndMs: Date.now(), lostEvents: 0, explorer: {}, findings: [],
  files: { [fileKey(PATH)]: { key: fileKey(PATH), path: PATH, stale: false, findings: [{ id: 'f1', ruleId: 'cpu.hot-spot', category: 'cpu', severity: 'warning', confidence: 'estimated', title: 'Crunch is hot', what: 'w', why: 'y', fix: 'z', method: 'Crunch', type: 'W', methodId: 1, line: 2, timeRange: null, evidence: [] }],
    methods: [{ key: '1', methodId: 1, name: 'W.Crunch', typeName: 'W', full: 'W.Crunch', line: 2, inclusiveMs: 400, exclusiveMs: 300, percent: 40, percentSelf: 30 }, { key: '2', methodId: 2, name: 'W.Quiet', typeName: 'W', full: 'W.Quiet', line: 6, inclusiveMs: 20, exclusiveMs: 20, percent: 2, percentSelf: 2 }] } },
  ...over,
});

let model: ReturnType<typeof fakeModel>;
beforeEach(() => { vi.useFakeTimers(); model = fakeModel([...SRC]); docs.length = 0; docs.push({ path: PATH, model }); useOverlay.getState().clear(); });
afterEach(() => { vi.useRealTimers(); useOverlay.getState().clear(); });

describe('editor overlay controller', () => {
  it('draws one bar + one hover per located method, plus ruler/minimap marks only for hot methods', async () => {
    useOverlay.getState().setData(data());
    const { ed, c } = fakeEditor(model);
    const h = attachOverlay(ed, monaco);
    await vi.advanceTimersByTimeAsync(400);
    expect(c.sets).toBe(1);
    expect(c.last).toHaveLength(4);
    const bars = c.last.filter((d) => d.options.linesDecorationsClassName);
    expect(bars.map((b) => String(b.options.linesDecorationsClassName))).toEqual(['kk-prof-bar kk-prof-h4', 'kk-prof-bar kk-prof-h1']);
    expect(bars[0].options.overviewRuler).toBeTruthy();
    expect(bars[1].options.overviewRuler).toBeUndefined();
    h.dispose();
  });

  it('does not touch the decorations when nothing changed (no churn)', async () => {
    useOverlay.getState().setData(data());
    const { ed, c, fire } = fakeEditor(model);
    const h = attachOverlay(ed, monaco);
    await vi.advanceTimersByTimeAsync(400);
    fire('content'); fire('content');
    await vi.advanceTimersByTimeAsync(400);
    useOverlay.getState().setData(data()); // same content again
    await vi.advanceTimersByTimeAsync(400);
    expect(c.sets).toBe(1);
    h.dispose();
  });

  it('after an edit: follows the method (never a wrong line) and shows the stale note + faded bars', async () => {
    useOverlay.getState().setData(data());
    const { ed, c, fire } = fakeEditor(model);
    const h = attachOverlay(ed, monaco);
    await vi.advanceTimersByTimeAsync(400);
    model.lines.splice(0, 0, '// new line', '// another'); model.bump();
    fire('content');
    await vi.advanceTimersByTimeAsync(400);
    const ranges = c.last.filter((d) => d.options.linesDecorationsClassName).map((d) => (d as unknown as { range: { startLineNumber: number } }).range.startLineNumber);
    expect(ranges).toEqual([4, 8]);
    expect(String(c.last[0].options.linesDecorationsClassName)).toContain('kk-prof-stale');
    expect(c.last.some((d) => (d.options as { after?: unknown }).after)).toBe(true);
    h.dispose();
  });

  it('drops a method whose declaration disappeared', async () => {
    useOverlay.getState().setData(data());
    const { ed, c, fire } = fakeEditor(model);
    const h = attachOverlay(ed, monaco);
    await vi.advanceTimersByTimeAsync(400);
    model.lines.splice(5, 3); model.bump(); fire('content');
    await vi.advanceTimersByTimeAsync(400);
    expect(c.last.filter((d) => d.options.linesDecorationsClassName)).toHaveLength(1);
    h.dispose();
  });

  it('clears everything when the overlay setting is turned off, or the data is cleared', async () => {
    useOverlay.getState().setData(data());
    const { ed, c } = fakeEditor(model);
    const h = attachOverlay(ed, monaco);
    await vi.advanceTimersByTimeAsync(400);
    expect(c.last.length).toBeGreaterThan(0);
    useOverlay.getState().clear();
    await vi.advanceTimersByTimeAsync(400);
    expect(c.last).toHaveLength(0);
    h.dispose();
  });

  it('100 attach / dispose cycles leave no listener, timer or decoration behind', async () => {
    useOverlay.getState().setData(data());
    const { ed, c } = fakeEditor(model);
    const subs0 = (useOverlay as unknown as { getState: () => unknown }).getState();
    expect(subs0).toBeTruthy();
    for (let i = 0; i < 100; i++) { const h = attachOverlay(ed, monaco); await vi.advanceTimersByTimeAsync(300); h.dispose(); }
    expect(c.listeners).toBe(0);
    expect(c.last).toHaveLength(0);
    expect(c.clears).toBeGreaterThanOrEqual(100);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('lens provider', () => {
  it('gives short lenses for located methods, healthy only where there is no finding', () => {
    useOverlay.getState().setData(data());
    const lenses = provideLenses(model as never);
    const titles = lenses.map((l) => `${l.range.startLineNumber}:${l.command!.title}`);
    expect(titles).toContain('2:● 40 % of running time · 400 ms');
    expect(titles.some((t) => t.startsWith('2:⚠'))).toBe(true);
    expect(titles).toContain('6:✔ healthy');
    expect(titles).not.toContain('2:✔ healthy');
    expect(lenses.every((l) => l.command!.id === 'profiler.lens.open')).toBe(true);
  });
  it('nothing without data, for other files, or when the overlay is off', () => {
    expect(provideLenses(model as never)).toEqual([]);
    useOverlay.getState().setData(data());
    docs[0].path = 'C:/app/Other.cs';
    expect(provideLenses(model as never)).toEqual([]);
    docs[0].path = PATH;
    setSetting('profiler.editor.overlay', false);
    expect(provideLenses(model as never)).toEqual([]);
    setSetting('profiler.editor.overlay', true);
  });
});
