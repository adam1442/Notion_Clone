import type { Problem } from '@/features/problems/model';
import type { Finding } from '../host/insightsQueries';
import type { HotSpotRow } from '../host/protocol';
import type { ExplorerBadge, FileOverlay, OverlayData, OverlayFinding, OverlayMethod } from './overlayStore';
import { fileKey, normalizePath } from './pathKey';
import { memberToken } from './sourceMap';

/** Pure logic of the "Profiler lens" (editor heat, CodeLens, Explorer, Problems). No Monaco, no stores: everything is unit-tested. */

// ---- heat -----------------------------------------------------------------------------------------------------------
export type Bucket = 0 | 1 | 2 | 3 | 4;
/** Share of the running samples (inclusive) -> 5 steps. Thresholds are documented in IDE_INTEGRATION.md. */
export const HEAT_STEPS = [1, 5, 15, 30] as const;
export function heatBucket(percent: number): Bucket {
  if (!Number.isFinite(percent) || percent < HEAT_STEPS[0]) return 0;
  if (percent < HEAT_STEPS[1]) return 1;
  if (percent < HEAT_STEPS[2]) return 2;
  if (percent < HEAT_STEPS[3]) return 3;
  return 4;
}
/** Sequential blue -> yellow -> red ramp, distinguishable with the common colour-vision deficiencies (also encoded by bar width/pattern in CSS). */
export const HEAT_COLORS = ['#3b78a8', '#6aa3a8', '#d9c35b', '#e48b32', '#c4382b'] as const;
export const SEVERITY_COLORS: Record<string, string> = { critical: '#c4382b', warning: '#e48b32', info: '#3b78a8', good: '#2f9d7f' };

// ---- text -----------------------------------------------------------------------------------------------------------
export function fmtMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '? ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`;
}
export const fmtPercent = (p: number): string => (p < 1 ? '<1' : String(Math.round(p)));

export type LensKind = 'cpu' | 'alloc' | 'exception' | 'freeze' | 'finding' | 'healthy';
export interface LensItem { line: number; text: string; tooltip: string; kind: LensKind; methodKey: string | null; findingId: string | null }

const evidenceOf = (f: OverlayFinding, re: RegExp): { value: string; unit: string | null } | undefined => f.evidence.find((e) => re.test(e.metric));
const numeric = (v: string | undefined): number | null => { const n = v === undefined ? NaN : Number(v.replace(/,/g, '')); return Number.isFinite(n) ? n : null; };

export function cpuLensText(m: Pick<OverlayMethod, 'percent' | 'inclusiveMs'>): string {
  return `● ${fmtPercent(m.percent)} % of running time · ${fmtMs(m.inclusiveMs)}`;
}

/** Short lens text for a finding. Heuristic findings keep their "Suspected" label. */
export function findingLensText(f: OverlayFinding): { kind: LensKind; text: string } {
  const suspected = f.confidence === 'suspected' ? ' (suspected)' : '';
  if (f.category === 'exceptions') {
    const n = numeric(evidenceOf(f, /exception|thrown|count/i)?.value);
    return { kind: 'exception', text: n !== null && n > 0 ? `⚠ ${n} exception${n === 1 ? '' : 's'} thrown here` : '⚠ exceptions thrown here' };
  }
  if (f.category === 'ui') {
    const ev = evidenceOf(f, /longest freeze|freeze/i);
    const ms = ev && (ev.unit === 'ms' || !ev.unit) ? numeric(ev.value) : null;
    return { kind: 'freeze', text: ms !== null && ms >= 1 ? `🧊 UI freeze ${fmtMs(ms)} started here` : '🧊 UI freeze started here' };
  }
  if (/alloc/i.test(f.ruleId) || f.category === 'memory' || f.category === 'gc') {
    const ev = evidenceOf(f, /alloc/i);
    if (ev && ev.unit && /^(B|KB|MB|GB)$/i.test(ev.unit)) return { kind: 'alloc', text: `▲ ${ev.value} ${ev.unit} allocated (est.)` };
    return { kind: 'alloc', text: `▲ allocates a lot${suspected}` };
  }
  const t = f.title.length > 48 ? `${f.title.slice(0, 47)}…` : f.title;
  return { kind: 'finding', text: `⚠ ${t}${suspected && !/suspected/i.test(t) ? suspected : ''}` };
}

export const matchesMethod = (f: OverlayFinding, m: OverlayMethod): boolean =>
  (f.methodId !== null && f.methodId === m.methodId) || (f.line !== null && f.line === m.line);

/**
 * Lens items of one file, strongest first, at most `max`. A healthy lens is only given to methods that ran (they are in the
 * hot-spot list) and have no finding.
 */
export function buildLensItems(file: FileOverlay, resolveLine: (m: OverlayMethod) => number | null, max: number, showHealthy = true): LensItem[] {
  const out: (LensItem & { rank: number })[] = [];
  const claimed = new Set<string>();
  for (const m of file.methods) {
    const line = resolveLine(m);
    if (line === null) continue;
    const mine = file.findings.filter((f) => f.severity !== 'good' && matchesMethod(f, m));
    for (const f of mine) {
      claimed.add(f.id);
      const t = findingLensText(f);
      out.push({ line, text: t.text, tooltip: `${f.title}. Click to open it in the Profiler.`, kind: t.kind, methodKey: m.key, findingId: f.id, rank: 200 + (f.severity === 'critical' ? 100 : 0) });
    }
    if (m.percent >= 0.5 || m.inclusiveMs >= 10) out.push({ line, text: cpuLensText(m), tooltip: 'Share of the running samples that were inside this method and the methods it calls (wall-clock sample time, estimated from sampling). Click to open it in the Profiler.', kind: 'cpu', methodKey: m.key, findingId: null, rank: m.percent });
    if (showHealthy && mine.length === 0 && m.percent >= 0.5) out.push({ line, text: '✔ healthy', tooltip: 'This method ran during the recording and no finding points at it.', kind: 'healthy', methodKey: m.key, findingId: null, rank: 0.1 });
  }
  for (const f of file.findings) {
    if (claimed.has(f.id) || f.severity === 'good' || f.line === null) continue;
    const t = findingLensText(f);
    out.push({ line: f.line, text: t.text, tooltip: `${f.title}. Click to open it in the Profiler.`, kind: t.kind, methodKey: null, findingId: f.id, rank: 150 });
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, Math.max(0, max)).sort((a, b) => a.line - b.line || b.rank - a.rank).map(({ rank: _r, ...i }) => i);
}

// ---- locating the method in the (possibly edited) text ------------------------------------------------------------------
type LineGetter = (n: number) => string;

/** The line of the declaration of `method`: the recorded line when it still holds the name, else the nearest line (+-60) that does. Never a guess. */
export function locateMethodLine(getLine: LineGetter, lineCount: number, method: Pick<OverlayMethod, 'name' | 'typeName' | 'line'>, radius = 60): number | null {
  const token = memberToken(method.name, method.typeName);
  if (!token || !/^[\p{L}_][\p{L}\p{N}_]*$/u.test(token)) return method.line >= 1 && method.line <= lineCount ? method.line : null;
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_.])${token}\\s*(<[^>]*>)?\\s*(\\(|\\{|=>|$)`, 'u');
  const has = (n: number): boolean => n >= 1 && n <= lineCount && re.test(getLine(n)) && !/^\s*(return|await|var|new)\b/.test(getLine(n));
  if (has(method.line)) return method.line;
  for (let d = 1; d <= radius; d++) {
    if (has(method.line - d)) return method.line - d;
    if (has(method.line + d)) return method.line + d;
  }
  return null;
}

/** Last line of the block that starts on or after `start` (brace counting, comments and string literals ignored, capped at 800 lines). */
export function methodEndLine(getLine: LineGetter, lineCount: number, start: number): number {
  let depth = 0;
  let opened = false;
  for (let n = start; n <= Math.min(lineCount, start + 800); n++) {
    const text = getLine(n).replace(/\/\/.*$/, '').replace(/@?"(?:[^"\\]|\\.)*"/g, '""').replace(/'(?:[^'\\]|\\.)'/g, "''");
    if (!opened && n - start < 6 && /=>/.test(text) && !text.includes('{')) { if (/;\s*$/.test(text)) return n; continue; }
    for (const ch of text) {
      if (ch === '{') { depth++; opened = true; } else if (ch === '}') { depth--; if (opened && depth <= 0) return n; }
    }
    if (!opened && /;\s*$/.test(text) && n - start < 6) return n;
    if (!opened && n - start >= 6) return start;
  }
  return opened ? Math.min(lineCount, start + 800) : start;
}

// ---- stale ----------------------------------------------------------------------------------------------------------
/** Slack for coarse file-system clocks and for the build that finished just before the recording started. */
export const STALE_SLACK_MS = 2000;
export const isStale = (recordedEndMs: number, fileMtimeMs: number | null, modelEdited = false): boolean =>
  modelEdited || (fileMtimeMs !== null && fileMtimeMs > recordedEndMs + STALE_SLACK_MS);

// ---- assembling the overlay -------------------------------------------------------------------------------------------
const sev = (s: string): OverlayFinding['severity'] => (s === 'critical' || s === 'warning' || s === 'info' || s === 'good' ? s : 'info');

export function toOverlayFinding(f: Finding, loc?: Finding['locations'][number]): OverlayFinding {
  return {
    id: f.id, ruleId: f.ruleId, category: f.category, severity: sev(f.severity), confidence: f.confidence, title: f.title,
    what: f.whatHappened, why: f.whyItMatters, fix: f.howToFix, method: loc?.method ?? null, type: loc?.type ?? null, methodId: loc?.methodId ?? null,
    line: loc?.line ?? null, timeRange: f.timeRange, evidence: f.evidence.filter((e) => !e.advanced).map((e) => ({ metric: e.metric, value: e.value, unit: e.unit })),
  };
}

export interface BuildInput {
  sessionId: string; title: string; recordedEndMs: number; lostEvents: number | null;
  rows: readonly HotSpotRow[]; findings: readonly Finding[];
  /** Host file path -> workspace path (null = not in the workspace). Built by the feed with the SourceResolver. */
  resolved: ReadonlyMap<string, string | null>;
  /** File mtimes by workspace path key (null/missing = unknown). */
  mtimes?: ReadonlyMap<string, number>;
  maxMethods?: number;
}

export function buildOverlay(inp: BuildInput): OverlayData {
  const files: Record<string, FileOverlay> = {};
  const at = (hostFile: string | null): FileOverlay | null => {
    if (!hostFile) return null;
    const path = inp.resolved.get(fileKey(hostFile));
    if (!path) return null;
    const key = fileKey(path);
    return (files[key] ??= { key, path: normalizePath(path), methods: [], findings: [], stale: isStale(inp.recordedEndMs, inp.mtimes?.get(key) ?? null) });
  };
  const seen = new Set<string>();
  for (const r of [...inp.rows].sort((a, b) => b.inclusiveMs - a.inclusiveMs).slice(0, inp.maxMethods ?? 400)) {
    const m = r.method;
    if (!m.file || !m.line || m.isGenerated) continue;
    const f = at(m.file);
    if (!f) continue;
    const k = `${f.key}:${m.line}`;
    if (seen.has(k)) continue;
    seen.add(k);
    f.methods.push({ key: `${r.methodId}`, methodId: r.methodId, name: m.name, typeName: m.typeName, full: m.namespace ? `${m.namespace}.${m.name}` : m.name, line: m.line, inclusiveMs: r.inclusiveMs, exclusiveMs: r.exclusiveMs, percent: r.percentOfTotal, percentSelf: r.percentSelf });
  }
  const all: OverlayFinding[] = [];
  for (const f of inp.findings) {
    if (f.severity === 'good' || f.groupLeadId) continue;
    const located = f.locations.filter((l) => l.file);
    if (located.length === 0) { all.push(toOverlayFinding(f)); continue; }
    for (const l of located.slice(0, 5)) {
      const of = toOverlayFinding(f, l);
      all.push(of);
      at(l.file)?.findings.push(of);
    }
  }
  for (const f of Object.values(files)) f.methods.sort((a, b) => a.line - b.line);
  return { sessionId: inp.sessionId, title: inp.title, recordedEndMs: inp.recordedEndMs, lostEvents: inp.lostEvents, files, explorer: explorerBadges(files), findings: all };
}

// ---- Explorer -------------------------------------------------------------------------------------------------------
const parentOf = (p: string): string => p.slice(0, p.lastIndexOf('/'));
const HOT_PERCENT = HEAT_STEPS[2];

/** Badges for files and (aggregated, cached by the caller in the store) for every folder up to the common root of the session's files. */
export function explorerBadges(files: Record<string, FileOverlay>): Record<string, ExplorerBadge> {
  interface Agg { hot: number; findings: number; critical: number; ran: number; max: number }
  const out: Record<string, ExplorerBadge> = {};
  const folders = new Map<string, Agg>();
  const list = Object.values(files);
  const roots = list.map((f) => f.path.split('/'));
  let common = roots.length ? roots[0].slice(0, -1) : [];
  for (const r of roots) { let i = 0; while (i < common.length && i < r.length - 1 && common[i].toLowerCase() === r[i].toLowerCase()) i++; common = common.slice(0, i); }
  const top = common.join('/');
  for (const f of list) {
    const max = f.methods.reduce((a, m) => Math.max(a, m.percent), 0);
    const findings = f.findings.filter((x) => x.severity !== 'good');
    const critical = findings.filter((x) => x.severity === 'critical').length;
    const hot = max >= HOT_PERCENT;
    if (findings.length || hot) {
      const parts = [hot ? `hot (${fmtPercent(max)} % of running time)` : '', findings.length ? `${findings.length} finding${findings.length === 1 ? '' : 's'}` : ''].filter(Boolean);
      out[f.key] = { badge: findings.length ? `⚠${findings.length}` : 'hot', tooltip: `Profiler: ${parts.join(', ')}`, tone: critical ? 'hot' : findings.length ? 'warn' : 'hot' };
    }
    for (let d = parentOf(f.path); d.length >= top.length && d.length > 0; d = parentOf(d)) {
      const a = folders.get(d) ?? { hot: 0, findings: 0, critical: 0, ran: 0, max: 0 };
      a.hot += hot ? 1 : 0; a.findings += findings.length; a.critical += critical; a.ran += 1; a.max = Math.max(a.max, max);
      folders.set(d, a);
      if (d === top) break;
    }
  }
  for (const [d, a] of folders) {
    if (!a.findings && !a.hot) continue;
    const parts = [a.hot ? `${a.hot} hot file${a.hot === 1 ? '' : 's'}` : '', a.findings ? `${a.findings} finding${a.findings === 1 ? '' : 's'}` : ''].filter(Boolean);
    out[d.toLowerCase()] = { badge: a.findings ? `⚠${a.findings}` : 'hot', tooltip: `Profiler: ${parts.join(', ')} in this folder`, tone: a.critical ? 'hot' : a.findings ? 'warn' : 'hot' };
  }
  return out;
}

// ---- Problems -------------------------------------------------------------------------------------------------------
export type CriticalAs = 'warning' | 'error' | 'info';
export const MAX_PROFILER_PROBLEMS = 200;

/** Findings -> Problems entries (`source: 'profiler'`). Never errors unless asked; deduped by file/line/rule; capped. `ignored` ids/rules are dropped. */
export function findingsToProblems(files: Record<string, FileOverlay>, opts: { criticalAs?: CriticalAs; ignored?: readonly string[]; cap?: number } = {}): Map<string, Problem[]> {
  const cap = opts.cap ?? MAX_PROFILER_PROBLEMS;
  const ignored = new Set(opts.ignored ?? []);
  const out = new Map<string, Problem[]>();
  const seen = new Set<string>();
  let n = 0;
  const ranked = Object.values(files).flatMap((f) => f.findings.map((x) => ({ f, x }))).filter(({ x }) => x.severity !== 'good' && x.line !== null && !ignored.has(x.id) && !ignored.has(x.ruleId));
  ranked.sort((a, b) => (a.x.severity === b.x.severity ? 0 : a.x.severity === 'critical' ? -1 : b.x.severity === 'critical' ? 1 : a.x.severity === 'warning' ? -1 : 1));
  for (const { f, x } of ranked) {
    const k = `${f.key}|${x.line}|${x.ruleId}`;
    if (seen.has(k) || n >= cap) continue;
    seen.add(k);
    const severity: Problem['severity'] = x.severity === 'critical' ? (opts.criticalAs ?? 'warning') : x.severity === 'warning' ? 'warning' : 'info';
    const tag = x.confidence === 'suspected' ? ' (Suspected)' : x.confidence === 'estimated' ? ' (estimate)' : '';
    const list = out.get(f.path) ?? [];
    list.push({ id: `prof:${x.id}:${k}`, source: 'profiler', severity, code: x.ruleId, message: `${x.title}${tag}. ${x.fix}`.slice(0, 400), path: f.path, line: x.line!, column: 1 });
    out.set(f.path, list);
    n++;
  }
  return out;
}

/** The method of `file` whose declaration line is the closest one at or above `line` (for "Show this method in Profiler"). */
export function methodAtLine(file: FileOverlay, line: number, resolveLine: (m: OverlayMethod) => number | null, endLine: (start: number) => number): OverlayMethod | null {
  let best: { m: OverlayMethod; start: number } | null = null;
  for (const m of file.methods) {
    const s = resolveLine(m);
    if (s === null || s > line) continue;
    if (endLine(s) >= line && (!best || s > best.start)) best = { m, start: s };
  }
  return best?.m ?? null;
}
