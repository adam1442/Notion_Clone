import { describe, expect, it, vi } from 'vitest';
import { Latest, NavHistory, PagedRows, isCancelled } from '@/features/profiler/cpu/asyncUtil';
import { flameToSvg, flameToText } from '@/features/profiler/cpu/flameExport';
import {
  buildIndex, contentHeight, depthCoverage, findMatches, FULL_VIEW, hitTest, layout, lerpView, neighbour, pathTo, TextFitter, zoomView, type LayoutOptions,
} from '@/features/profiler/cpu/flameLayout';
import { barWidth, contrastRatio, heatLevel, parseColor, textOn } from '@/features/profiler/cpu/heat';
import { cleanName, editorPath, friendlyName, threadKind } from '@/features/profiler/cpu/names';
import { buildTakeaway } from '@/features/profiler/cpu/takeaway';
import { CallTreeModel, ensureChildren, expandBounded, expandHotPath, type ChildLoader } from '@/features/profiler/cpu/treeModel';
import type { CallTreeRow, CpuSummary, FlameRow, HotSpotRow, Method } from '@/features/profiler/host/protocol';
import { formatPercent } from '@/features/profiler/ui/kit/chartMath';

const method = (name: string, extra: Partial<Method> = {}): Method => ({ methodId: 1, name, typeName: '', namespace: '', module: 'App', token: 1, isUserCode: true, file: null, line: null, rawName: name, isGenerated: false, sourceHint: null, ...extra });
const summary = (extra: Partial<CpuSummary> = {}): CpuSummary => ({ samples: 'all', totalMs: 1000, totalSamples: 1000, runningSamples: 1000, waitingSamples: 0, nativeSamples: 0, idleSamplesHidden: 0, truncatedStacks: 0, medianIntervalMs: 1, durationMs: 1000, gaps: [], capped: false, ...extra });
const hot = (name: string, percentSelf: number, extra: Partial<HotSpotRow> = {}): HotSpotRow => ({
  id: 1, methodId: 1, method: method(name), inclusiveSamples: 100, exclusiveSamples: 50, inclusiveMs: 100, exclusiveMs: 50, timeKind: 'wall', waitSamples: 0, nativeSamples: 0, percentOfTotal: 80, percentSelf, ...extra,
});

// ---------- flame layout ----------
const fr = (id: number, depth: number, start: number, width: number, name: string, extra: Partial<FlameRow> = {}): FlameRow => ({
  id, depth, startFraction: start, widthFraction: width, methodId: id === 0 ? null : id, name, samples: Math.round(width * 1000), ms: width * 100, merged: id === 0 ? 3 : 0, category: 'user', selfMs: 1, ...extra,
});
// 0 Main | 1 B 2 C 3 merged | 4 D 5 E 6 F (0.04 % wide)
const ROWS: FlameRow[] = [
  fr(1, 0, 0, 1, 'Main'), fr(2, 1, 0, 0.6, 'B'), fr(3, 1, 0.6, 0.3, 'C', { category: 'framework' }), fr(0, 1, 0.9, 0.1, '3 small frames', { category: 'other' }),
  fr(4, 2, 0, 0.4, 'D'), fr(5, 2, 0.4, 0.2, 'E'), fr(6, 2, 0.6, 0.0004, 'F'),
];
const O: LayoutOptions = { pxWidth: 1000, pxHeight: 100, rowHeight: 20, inverted: true, minPx: 1 };

describe('flame layout', () => {
  const index = buildIndex(ROWS);

  it('indexes depths, parents and the heaviest real child', () => {
    expect(index.maxDepth).toBe(2);
    expect([index.parent[1], index.parent[4], index.parent[6], index.parent[0]]).toEqual([0, 1, 2, -1]);
    expect(index.heaviestChild[0]).toBe(1); // the merged box is never the heaviest child
    expect(pathTo(index, 4)).toEqual([0, 1, 4]);
  });

  it('boxes of one depth never cover more than the whole', () => {
    for (let d = 0; d <= index.maxDepth; d++) expect(depthCoverage(index, d)).toBeLessThanOrEqual(1 + 1e-9);
    expect(depthCoverage(index, 1)).toBeCloseTo(1, 9);
  });

  it('widths are proportional to the fractions and thin boxes are culled', () => {
    const rects = layout(index, FULL_VIEW, O);
    const byIndex = new Map(rects.map((r) => [r.index, r]));
    expect(byIndex.get(1)).toMatchObject({ x: 0, w: 600, y: 20 });
    expect(byIndex.get(2)).toMatchObject({ x: 600, w: 300 });
    expect(byIndex.has(6)).toBe(false); // 0.4 px
    expect(rects).toHaveLength(6);
    expect(layout(index, FULL_VIEW, { ...O, minPx: 150 }).map((r) => r.index).sort()).toEqual([0, 1, 2, 4, 5]);
  });

  it('flame orientation puts the root at the bottom, icicle at the top', () => {
    expect(layout(index, FULL_VIEW, O).find((r) => r.index === 0)!.y).toBe(0);
    expect(layout(index, FULL_VIEW, { ...O, inverted: false }).find((r) => r.index === 0)!.y).toBe(80);
  });

  it('zooming rescales to the window, clips ancestors and drops what is outside', () => {
    const rects = layout(index, zoomView(index, 1), O);
    const by = new Map(rects.map((r) => [r.index, r]));
    expect(by.get(0)).toMatchObject({ x: 0, w: 1000 });
    expect(by.get(4)!.w).toBeCloseTo(666.67, 1);
    expect(by.has(2)).toBe(false);
    expect(zoomView(index, 6).width).toBe(0.001);
    expect(zoomView(index, 6).start + zoomView(index, 6).width).toBeLessThanOrEqual(1);
    expect(zoomView(index, 99)).toEqual(FULL_VIEW);
  });

  it('animation interpolates between two windows and ends exactly on the target', () => {
    const a = FULL_VIEW;
    const b = { start: 0.5, width: 0.1 };
    expect(lerpView(a, b, 0)).toEqual(a);
    expect(lerpView(a, b, 1)).toEqual(b);
    const mid = lerpView(a, b, 0.5);
    expect(mid.width).toBeLessThan(1);
    expect(mid.width).toBeGreaterThan(0.1);
  });

  it('hit-tests by binary search, in both orientations and while zoomed', () => {
    expect(hitTest(index, FULL_VIEW, O, 300, 25)).toBe(1);
    expect(hitTest(index, FULL_VIEW, O, 950, 25)).toBe(3);
    expect(hitTest(index, FULL_VIEW, O, 300, 5)).toBe(0);
    expect(hitTest(index, FULL_VIEW, O, 300, 95)).toBe(-1);
    expect(hitTest(index, FULL_VIEW, { ...O, inverted: false }, 300, 90)).toBe(0);
    expect(hitTest(index, FULL_VIEW, O, 600.2, 45)).toBe(-1); // F is culled, E ends at 0.6
    expect(hitTest(index, FULL_VIEW, O, -1, 5)).toBe(-1);
    expect(hitTest(index, zoomView(index, 1), O, 900, 45)).toBe(5); // inside the zoomed window E starts at x = 666
  });

  it('hit-testing does not scan: 100 000 boxes answer quickly', () => {
    const rows: FlameRow[] = [fr(1, 0, 0, 1, 'root')];
    for (let i = 0; i < 100_000; i++) rows.push(fr(i + 2, 1, i / 100_000, 1 / 100_000, `m${i}`));
    const big = buildIndex(rows);
    const t0 = performance.now();
    let hit = -1;
    for (let k = 0; k < 2000; k++) hit = hitTest(big, FULL_VIEW, { ...O, pxWidth: 100_000 }, 50_000.5, 30);
    expect(hit).toBe(50_001);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('search flags matches case-insensitively and never merged boxes', () => {
    expect(findMatches(index, 'MAIN').count).toBe(1);
    expect(findMatches(index, 'small').count).toBe(0);
    expect(findMatches(index, '  ').count).toBe(0);
    expect(Array.from(findMatches(index, 'd').flags)).toEqual([0, 0, 0, 0, 1, 0, 0]);
  });

  it('keyboard neighbours skip merged boxes', () => {
    expect(neighbour(index, 1, 'next')).toBe(2);
    expect(neighbour(index, 2, 'prev')).toBe(1);
    expect(neighbour(index, 2, 'next')).toBe(-1);
    expect(neighbour(index, 1, 'parent')).toBe(0);
    expect(neighbour(index, 1, 'child')).toBe(4);
    expect(contentHeight(index, 20)).toBe(60);
  });

  it('text fitting caches measurements and ends with an ellipsis', () => {
    const measure = vi.fn((t: string) => t.length * 10);
    const f = new TextFitter(measure);
    expect(f.fit('abcdefghij', 55)).toBe('abcd…');
    expect(f.fit('abc', 100)).toBe('abc');
    expect(f.fit('abcdefghij', 5)).toBe('');
    const calls = measure.mock.calls.length;
    f.fit('abcdefghij', 55);
    expect(measure.mock.calls.length).toBe(calls);
  });

  it('exports an outline and an SVG', () => {
    const text = flameToText(index, -1, 50, 0);
    expect(text.split('\n')[0]).toMatch(/^Main /);
    expect(text).toMatch(/\n {2}B /);
    expect(text).toMatch(/\n {4}D /);
    const svg = flameToSvg(buildIndex([fr(1, 0, 0, 1, 'A<B>&')]), FULL_VIEW, O, { user: '#56b4e9', framework: '#8d949e', wait: '#d98cbd', gc: '#e69f00', other: '#8d949e' });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('A&lt;B&gt;&amp;');
    expect(svg).not.toContain('A<B>');
  });
});

// ---------- takeaway ----------
describe('takeaway sentence', () => {
  it('names the method, its share and where it runs', () => {
    const t = buildTakeaway({ top: [hot('ReportBuilder.Render', 62)], summary: summary(), scope: 'ui', samples: 'all' });
    expect(t.text).toBe(`Most of the time is spent in ReportBuilder.Render (${formatPercent(62)}) — it runs on the UI thread, so the window can feel stuck.`);
    expect(t.tone).toBe('warn');
    expect(t.method).toBe('ReportBuilder.Render');
  });
  it('scales the wording with the share', () => {
    const w = (p: number): string => buildTakeaway({ top: [hot('A.B', p)], summary: summary(), scope: 'all', samples: 'all' }).text;
    expect(w(30)).toMatch(/^A large part/);
    expect(w(10)).toMatch(/^The biggest single cost/);
    expect(w(2)).toMatch(/^No single method stands out/);
  });
  it('suspects waiting only for all-samples views', () => {
    const waiting = hot('A.Sleepy', 40, { inclusiveSamples: 100, waitSamples: 70 });
    expect(buildTakeaway({ top: [waiting], summary: summary(), scope: 'pool', samples: 'all' }).text).toContain('Suspected');
    expect(buildTakeaway({ top: [waiting], summary: summary(), scope: 'pool', samples: 'running' }).text).not.toContain('Suspected');
  });
  it('says so when there is nothing', () => {
    expect(buildTakeaway({ top: [], summary: summary(), scope: 'all', samples: 'all' }).text).toMatch(/no samples/i);
    expect(buildTakeaway({ top: [hot('A', 50)], summary: summary({ totalSamples: 0 }), scope: 'all', samples: 'all' }).methodId).toBeNull();
  });
});

// ---------- heat & contrast ----------
describe('heat colours', () => {
  it('maps percentages to five levels and keeps tiny values visible', () => {
    expect([0, 0.5, 1, 4.9, 5, 14, 15, 34, 35, 100].map(heatLevel)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(barWidth(0)).toBe(0);
    expect(barWidth(0.1)).toBe(2);
    expect(barWidth(250)).toBe(100);
  });
  it('picks text with at least 4.5:1 contrast on every flame colour in both themes', () => {
    const dark = ['#56b4e9', '#8d949e', '#d98cbd', '#e69f00'];
    const light = ['#0072b2', '#5f6672', '#9c3f78', '#a35c00'];
    for (const bg of [...dark, ...light]) {
      const fg = textOn(bg);
      expect(contrastRatio(parseColor(bg)!, parseColor(fg)!)).toBeGreaterThanOrEqual(4.5);
    }
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30]);
    expect(parseColor('#abc')).toEqual([170, 187, 204]);
    expect(parseColor('nonsense')).toBeNull();
  });
});

// ---------- names ----------
describe('names', () => {
  it('cleans compiler-generated names', () => {
    expect(cleanName('<Load>d__3.MoveNext')).toBe('Load (async)');
    expect(cleanName('<>c__DisplayClass4_0.<Run>b__1')).toBe('Run (lambda)');
    expect(cleanName('Plain.Method')).toBe('Plain.Method');
  });
  it('dims the namespace and falls back to the raw name', () => {
    expect(friendlyName(method('Type.Run', { namespace: 'My.App' }))).toEqual({ namespace: 'My.App.', name: 'Type.Run', full: 'My.App.Type.Run' });
    expect(friendlyName(method('', { rawName: 'raw' })).name).toBe('raw');
  });
  it('classifies threads and keeps non-ASCII paths', () => {
    const t = { isUi: false, isMain: false, isThreadPool: true, samples: 10, idleSamples: 0 };
    expect(threadKind(t)).toBe('pool');
    expect(threadKind({ ...t, isUi: true })).toBe('ui');
    expect(threadKind({ ...t, idleSamples: 10 })).toBe('idle');
    expect(threadKind({ ...t, isThreadPool: false })).toBe('other');
    expect(editorPath('C:\\پروژه\\Main.cs')).toBe('C:/پروژه/Main.cs');
  });
});

// ---------- tree model ----------
const crow = (id: number, parentId: number | null, childCount: number, ms = 10): CallTreeRow => ({
  ...hot(`M${id}`, 1), id, parentId, methodId: id, method: method(`M${id}`, { methodId: id }), childCount, recursive: false, inclusiveMs: ms, exclusiveMs: 1,
});
function fakeLoader(tree: Record<string, CallTreeRow[]>, total: Record<string, number> = {}) {
  const calls: (number | null)[] = [];
  const load: ChildLoader = async (parent) => { calls.push(parent); const rows = tree[String(parent)] ?? []; return { rows, total: total[String(parent)] ?? rows.length }; };
  return { calls, load };
}

describe('call tree model', () => {
  const tree = { null: [crow(1, null, 2, 100)], 1: [crow(2, 1, 1, 60), crow(3, 1, 0, 30)], 2: [crow(4, 2, 2, 50)], 4: [crow(5, 4, 0, 40), crow(6, 4, 0, 10)] };

  it('loads children once and links parents', async () => {
    const m = new CallTreeModel();
    const { load, calls } = fakeLoader(tree);
    await ensureChildren(m, null, load);
    await ensureChildren(m, 1, load);
    await ensureChildren(m, 1, load);
    expect(calls).toEqual([null, 1]);
    expect(m.breadcrumb(3).map((n) => n.row.id)).toEqual([1, 3]);
    expect(m.percentOfParent(m.byId.get(2)!)).toBe(60);
  });

  it('expands the hot path level by level and selects the leaf, keeping siblings', async () => {
    const m = new CallTreeModel();
    const { load } = fakeLoader(tree);
    const chain = [tree.null[0]!, tree[1][0]!, tree[2][0]!, tree[4][0]!];
    const r = await expandHotPath(m, chain, load);
    expect(r.expand).toEqual(['1', '2', '4']);
    expect(r.leaf).toBe('5');
    expect(m.byId.has(3)).toBe(true);
    expect(m.byId.has(6)).toBe(true);
  });

  it('expands "all below" but never more than the limit', async () => {
    const m = new CallTreeModel();
    const { load } = fakeLoader(tree);
    await ensureChildren(m, null, load);
    const some = await expandBounded(m, 1, load, 2);
    expect(some).toEqual(['1']); // 2 nodes loaded under 1 = the limit
    const all = await expandBounded(new CallTreeModel(), 1, load, 200);
    expect(all).toEqual([]); // unknown start node
    const m2 = new CallTreeModel();
    await ensureChildren(m2, null, load);
    expect(await expandBounded(m2, 1, load, 200)).toEqual(['1', '2', '4']);
  });

  it('adds an "and N more" row when the host has more children than it sent', async () => {
    const m = new CallTreeModel();
    const { load } = fakeLoader({ null: [crow(1, null, 0)] }, { null: 1200 });
    await ensureChildren(m, null, load);
    expect(m.roots.at(-1)!.more).toBe(1199);
  });
});

// ---------- async helpers ----------
describe('async helpers', () => {
  it('Latest lets only the newest request publish', () => {
    const l = new Latest();
    const a = l.begin();
    const b = l.begin();
    expect([l.isCurrent(a), l.isCurrent(b)]).toEqual([false, true]);
    l.invalidate();
    expect(l.isCurrent(b)).toBe(false);
  });
  it('recognises cancellation', () => {
    expect(isCancelled({ code: 'E_CANCELLED' })).toBe(true);
    expect(isCancelled(Object.assign(new Error(), { name: 'AbortError' }))).toBe(true);
    expect(isCancelled(new Error('x'))).toBe(false);
  });
  it('PagedRows asks for each page once and keeps only a few pages', () => {
    const p = new PagedRows<number>(10, 2);
    p.clear(1000);
    expect(p.needs(5)).toBe(true);
    expect(p.needs(7)).toBe(false);
    p.set(0, [0, 1, 2]);
    expect(p.get(2)).toBe(2);
    p.set(1, [10]); p.set(2, [20]);
    expect(p.loadedPages).toBe(2);
    expect(p.get(2)).toBeUndefined(); // page 0 was dropped
    expect(p.needs(2)).toBe(true);
    p.forget(5);
    expect(p.needs(1500)).toBe(false); // beyond the total
  });
  it('NavHistory goes back and forward and drops the future on a new step', () => {
    const h = new NavHistory<number>();
    [1, 2, 3].forEach((n) => h.push(n));
    h.push(3);
    expect(h.back()).toBe(2);
    expect(h.back()).toBe(1);
    expect(h.canBack).toBe(false);
    expect(h.forward()).toBe(2);
    h.push(9);
    expect(h.canForward).toBe(false);
    expect(h.back()).toBe(2);
  });
});
