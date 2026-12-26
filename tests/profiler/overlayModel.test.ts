import { describe, expect, it } from 'vitest';
import type { Finding } from '@/features/profiler/host/insightsQueries';
import type { HotSpotRow } from '@/features/profiler/host/protocol';
import { buildLensItems, buildOverlay, cpuLensText, explorerBadges, findingLensText, findingsToProblems, fmtMs, heatBucket, isStale, locateMethodLine, methodAtLine, methodEndLine, STALE_SLACK_MS } from '@/features/profiler/ide/overlayModel';
import { planDecorations } from '@/features/profiler/ide/overlayController';
import type { FileOverlay, OverlayFinding, OverlayMethod } from '@/features/profiler/ide/overlayStore';
import { fileKey } from '@/features/profiler/ide/pathKey';

const m = (over: Partial<OverlayMethod> = {}): OverlayMethod => ({ key: '5', methodId: 5, name: 'Worker.Crunch', typeName: 'App.Worker', full: 'App.Worker.Crunch', line: 3, inclusiveMs: 412, exclusiveMs: 300, percent: 38, percentSelf: 30, ...over });
const f = (over: Partial<OverlayFinding> = {}): OverlayFinding => ({ id: 'cpu.hot-spot', ruleId: 'cpu.hot-spot', category: 'cpu', severity: 'warning', confidence: 'estimated', title: 'Crunch uses 45 % of the busy time', what: 'w', why: 'y', fix: 'Use a Dictionary.', method: 'Crunch', type: 'App.Worker', methodId: 5, line: 3, timeRange: null, evidence: [], ...over });
const file = (methods: OverlayMethod[], findings: OverlayFinding[] = [], path = 'C:/app/Worker.cs'): FileOverlay => ({ key: fileKey(path), path, methods, findings, stale: false });

describe('heatBucket', () => {
  it('maps the share of running time to 5 steps', () => {
    expect([0, 0.9, 1, 4.9, 5, 14.9, 15, 29.9, 30, 100].map(heatBucket)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it('is safe for NaN / negative', () => { expect(heatBucket(NaN)).toBe(0); expect(heatBucket(-5)).toBe(0); });
});

describe('lens text', () => {
  it('cpu', () => expect(cpuLensText(m())).toBe('● 38 % of running time · 412 ms'));
  it('cpu below 1 %', () => expect(cpuLensText(m({ percent: 0.4, inclusiveMs: 12 }))).toBe('● <1 % of running time · 12 ms'));
  it('seconds', () => { expect(fmtMs(1500)).toBe('1.5 s'); expect(fmtMs(12000)).toBe('12 s'); expect(fmtMs(NaN)).toBe('? ms'); });
  it('exceptions with a count', () => expect(findingLensText(f({ category: 'exceptions', ruleId: 'exc.many', evidence: [{ metric: 'Exceptions thrown', value: '3', unit: null }] })).text).toBe('⚠ 3 exceptions thrown here'));
  it('exception singular', () => expect(findingLensText(f({ category: 'exceptions', evidence: [{ metric: 'Exceptions thrown', value: '1', unit: null }] })).text).toBe('⚠ 1 exception thrown here'));
  it('ui freeze', () => expect(findingLensText(f({ category: 'ui', evidence: [{ metric: 'Longest freeze (estimate from samples)', value: '820', unit: 'ms' }] })).text).toBe('🧊 UI freeze 820 ms started here'));
  it('allocations carry the (est.) label', () => expect(findingLensText(f({ category: 'memory', ruleId: 'mem.alloc', evidence: [{ metric: 'Allocated', value: '12.4', unit: 'MB' }] })).text).toBe('▲ 12.4 MB allocated (est.)'));
  it('heuristic findings keep the Suspected label', () => expect(findingLensText(f({ category: 'wpf', confidence: 'suspected', title: 'Event handler may leak' })).text).toContain('suspected'));
});

describe('buildLensItems', () => {
  const lines = () => 3;
  it('cpu lens + healthy lens for a method without findings', () => {
    const items = buildLensItems(file([m()]), lines, 10);
    expect(items.map((i) => i.kind)).toEqual(['cpu', 'healthy']);
  });
  it('healthy is only for methods that ran and have no finding', () => {
    const items = buildLensItems(file([m()], [f()]), lines, 10);
    expect(items.map((i) => i.kind)).not.toContain('healthy');
    expect(items.some((i) => i.findingId === 'cpu.hot-spot')).toBe(true);
  });
  it('methods that barely ran get no healthy lens', () => expect(buildLensItems(file([m({ percent: 0.1, inclusiveMs: 2 })]), lines, 10)).toEqual([]));
  it('can hide healthy lenses', () => expect(buildLensItems(file([m()]), lines, 10, false).map((i) => i.kind)).toEqual(['cpu']));
  it('caps the number of lenses, strongest first', () => {
    const many = Array.from({ length: 30 }, (_, i) => m({ key: `${i}`, methodId: i, line: i + 1, percent: i + 1 }));
    const items = buildLensItems(file(many), (x) => x.line, 5, false);
    expect(items).toHaveLength(5);
    expect(items.map((i) => i.methodKey).sort()).toEqual(['25', '26', '27', '28', '29']);
  });
  it('drops methods that cannot be located any more', () => expect(buildLensItems(file([m()]), () => null, 10)).toEqual([]));
  it('good findings are never shown as lenses', () => expect(buildLensItems(file([], [f({ severity: 'good' })]), lines, 10)).toEqual([]));
});

describe('locateMethodLine / methodEndLine', () => {
  const src = ['using System;', 'class Worker {', '  public int Crunch(int n)', '  {', '    if (n > 0) { return 1; } // }', '    var s = "}";', '    return 2;', '  }', '  void Other() => Run();', '}'];
  const get = (n: number): string => src[n - 1];
  it('keeps the recorded line when it still holds the name', () => expect(locateMethodLine(get, src.length, m({ line: 3 }))).toBe(3));
  it('follows the method when lines were inserted above (searches nearby)', () => expect(locateMethodLine(get, src.length, m({ line: 1 }))).toBe(3));
  it('never guesses: null when the name is gone', () => expect(locateMethodLine(get, src.length, m({ name: 'Worker.Gone', line: 3 }))).toBeNull());
  it('a call is not a declaration', () => expect(locateMethodLine((n) => (n === 3 ? '    return Crunch(1);' : ''), 5, m({ line: 3 }))).toBeNull());
  it('async names resolve to the method name', () => expect(locateMethodLine(get, src.length, m({ name: 'Worker.Crunch (async)', line: 3 }))).toBe(3));
  it('end line: braces inside comments and strings do not count', () => expect(methodEndLine(get, src.length, 3)).toBe(8));
  it('end line: expression-bodied member ends on its line', () => expect(methodEndLine(get, src.length, 9)).toBe(9));
  it('a huge file only costs the window around the recorded line', () => {
    let calls = 0;
    const big = (n: number): string => { calls++; return n === 9000 ? 'void Crunch()' : ''; };
    expect(locateMethodLine(big, 20000, m({ line: 9010 }))).toBe(9000);
    expect(calls).toBeLessThan(200);
  });
});

describe('stale detection', () => {
  it('file newer than the recording is stale (beyond the clock slack)', () => { expect(isStale(1000, 1000 + STALE_SLACK_MS + 1)).toBe(true); expect(isStale(1000, 1000 + STALE_SLACK_MS - 1)).toBe(false); });
  it('unknown mtime is not stale; an edited open model always is', () => { expect(isStale(1000, null)).toBe(false); expect(isStale(1000, null, true)).toBe(true); });
});

describe('decoration planning', () => {
  const src = ['class W {', '  void A()', '  {', '  }', '  void B()', '  {', '  }', '}'];
  const get = (n: number): string => src[n - 1];
  const fo = file([m({ name: 'W.A', typeName: 'W', line: 2, key: 'a', methodId: 1, percent: 50 }), m({ name: 'W.B', typeName: 'W', line: 5, key: 'b', methodId: 2, percent: 2 })]);
  it('one decoration range per located method, with its heat step', () => {
    expect(planDecorations(fo, get, src.length).map((p) => [p.startLine, p.endLine, p.bucket])).toEqual([[2, 4, 4], [5, 7, 1]]);
  });
  it('the same input plans the same decorations (no churn)', () => expect(planDecorations(fo, get, src.length)).toEqual(planDecorations(fo, get, src.length)));
  it('methodAtLine finds the method that contains the cursor', () => {
    const at = methodAtLine(fo, 6, (x) => x.line, (s) => methodEndLine(get, src.length, s));
    expect(at?.methodId).toBe(2);
    expect(methodAtLine(fo, 8, (x) => x.line, (s) => methodEndLine(get, src.length, s))).toBeNull();
  });
});

describe('Explorer badges / folder aggregation', () => {
  const a = file([m({ percent: 40 })], [f()], 'C:/app/src/Worker.cs');
  const b = file([m({ percent: 2 })], [], 'C:/app/src/Util/Helpers.cs');
  const c = file([m({ percent: 20 })], [f({ id: 'x', severity: 'critical' }), f({ id: 'y' })], 'C:/app/src/Util/Deep.cs');
  const out = explorerBadges({ [a.key]: a, [b.key]: b, [c.key]: c });
  it('file with a finding shows the count, hot file without finding shows hot', () => {
    expect(out[a.key].badge).toBe('⚠1');
    expect(out[b.key]).toBeUndefined(); // ran but neither hot nor a finding
  });
  it('folders aggregate their files and stop at the common root', () => {
    expect(out['c:/app/src/util'].badge).toBe('⚠2');
    expect(out['c:/app/src'].tooltip).toContain('3 findings');
    expect(out['c:/app']).toBeUndefined();
  });
  it('critical findings use the hot tone', () => expect(out[c.key].tone).toBe('hot'));
  it('is cheap: uses only the session files (no workspace walk)', () => expect(Object.keys(out).length).toBeLessThan(10));
});

describe('findingsToProblems', () => {
  const a = file([], [f({ severity: 'critical' }), f({ id: 'cpu.hot-spot', line: 3 }), f({ id: 'u', ruleId: 'ui.sleep', line: 9, confidence: 'suspected' })]);
  it('critical becomes a warning by default, never an error', () => {
    const p = findingsToProblems({ [a.key]: a }).get(a.path)!;
    expect(p.every((x) => x.severity !== 'error')).toBe(true);
    expect(p.every((x) => x.source === 'profiler')).toBe(true);
  });
  it('dedupes by file, line and rule', () => expect(findingsToProblems({ [a.key]: a }).get(a.path)).toHaveLength(2));
  it('the setting can map critical to error', () => expect(findingsToProblems({ [a.key]: a }, { criticalAs: 'error' }).get(a.path)!.some((x) => x.severity === 'error')).toBe(true));
  it('suspected findings are labelled', () => expect(findingsToProblems({ [a.key]: a }).get(a.path)!.find((x) => x.code === 'ui.sleep')!.message).toContain('Suspected'));
  it('ignored ids / rules are dropped', () => expect(findingsToProblems({ [a.key]: a }, { ignored: ['ui.sleep'] }).get(a.path)).toHaveLength(1));
  it('caps the total', () => {
    const many = file([], Array.from({ length: 50 }, (_, i) => f({ id: `i${i}`, ruleId: `r${i}`, line: i + 1 })));
    expect(findingsToProblems({ [many.key]: many }, { cap: 10 }).get(many.path)).toHaveLength(10);
  });
  it('findings without a line are not Problems entries', () => expect(findingsToProblems({ [a.key]: file([], [f({ line: null })]) }).size).toBe(0));
});

describe('buildOverlay', () => {
  const row = (id: number, file: string | null, line: number | null, pct: number, user = true): HotSpotRow => ({ id, methodId: id, method: { methodId: id, name: `T.M${id}`, typeName: 'T', namespace: 'A', module: 'A', token: null, isUserCode: user, file, line, rawName: `M${id}`, isGenerated: false, sourceHint: null }, inclusiveSamples: 1, exclusiveSamples: 1, inclusiveMs: pct * 10, exclusiveMs: pct * 5, timeKind: 'wallClockEstimate' as never, waitSamples: 0, nativeSamples: 0, percentOfTotal: pct, percentSelf: pct / 2 });
  const finding = { id: 'x', ruleId: 'cpu.hot-spot', category: 'cpu', severity: 'warning', confidence: 'estimated', title: 't', whatHappened: 'w', whyItMatters: 'y', howToFix: 'h', codeBefore: null, codeAfter: null, evidence: [], locations: [{ method: 'M1', type: 'T', file: 'C:\\build\\T.cs', line: 5, methodId: 1 }], timeRange: null, learnMoreKey: '', impactScore: 1, relatedView: null, groupLeadId: null, relatedIds: [] } as Finding;
  const resolved = new Map([[fileKey('C:\\build\\T.cs'), 'D:/w/T.cs']]);
  it('puts methods and findings under the workspace file, host path resolved', () => {
    const d = buildOverlay({ sessionId: 's', title: 't', recordedEndMs: 1000, lostEvents: 0, rows: [row(1, 'C:\\build\\T.cs', 5, 40), row(2, 'C:\\build\\T.cs', 20, 3), row(3, null, null, 9), row(4, 'C:\\other\\U.cs', 1, 8)], findings: [finding], resolved });
    const fo = d.files[fileKey('D:/w/T.cs')];
    expect(fo.methods.map((x) => x.line)).toEqual([5, 20]);
    expect(fo.findings).toHaveLength(1);
    expect(Object.keys(d.files)).toHaveLength(1); // unresolved file and methods without a file are dropped, not guessed
  });
  it('marks files stale when they changed after the recording', () => {
    const d = buildOverlay({ sessionId: 's', title: 't', recordedEndMs: 1000, lostEvents: null, rows: [row(1, 'C:\\build\\T.cs', 5, 40)], findings: [], resolved, mtimes: new Map([[fileKey('D:/w/T.cs'), 999999]]) });
    expect(d.files[fileKey('D:/w/T.cs')].stale).toBe(true);
  });
  it('healthy (good) findings and folded findings are not markers', () => {
    const d = buildOverlay({ sessionId: 's', title: 't', recordedEndMs: 1, lostEvents: 0, rows: [], findings: [{ ...finding, severity: 'good' }, { ...finding, id: 'g', groupLeadId: 'x' }], resolved });
    expect(d.findings).toHaveLength(0);
  });
});
