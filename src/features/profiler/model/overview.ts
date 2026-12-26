import type { ProfilerHostClient } from '../host/client';
import { CpuQueries, type SessionRef } from '../host/cpuQueries';
import { RuntimeQueries } from '../host/runtimeQueries';
import type { AllocInfo, AllocTypeRow, ExceptionInfo, FreezeInfo, FreezeRow, GcInfo, HotSpotRow, MarkerRow, Series, Session } from '../host/protocol';
import { UI } from '../strings.ui';
import { formatMB, formatMs, formatPercent, formatCount } from '../ui/kit/chartMath';
import { loadInsights, type InsightsResult } from '../host/insightsQueries';
import { groupFindings } from '../insights/insightsModel';
import { healthSummarizer, type HealthSummary, type Tone } from './health';

/** Everything the Overview shows, read from the session's queries. A failed query leaves its part `undefined`. */
export interface OverviewData {
  session: Session;
  gc?: GcInfo;
  exceptions?: ExceptionInfo;
  freezes?: { rows: FreezeRow[]; info: FreezeInfo | undefined };
  alloc?: { rows: AllocTypeRow[]; info: AllocInfo | undefined };
  hot?: HotSpotRow[];
  series?: Series[];
  markers?: MarkerRow[];
  insights?: InsightsResult;
  failed: string[];
}

export interface HeadlineCard {
  id: 'cpuPeak' | 'memPeak' | 'gcPause' | 'gcTime' | 'exceptions' | 'freezes';
  label: string;
  value: string;
  tone: Tone | 'idle';
  /** Healthy values carry a short green sentence ("GC is healthy: …"). */
  note?: string;
  help: string;
  /** Series id for the sparkline (from `timeline.series`). */
  spark?: string;
  /** Which view shows more. */
  view?: 'cpu' | 'memory' | 'gc' | 'events' | 'freezes';
}

export interface LookItem { id: string; tone: Tone; title: string; detail: string; view: 'cpu' | 'memory' | 'freezes' | 'events' | 'gc'; where?: string }

export type DataQuality = { kind: 'good' | 'lost' | 'truncated' | 'unknown'; label: string; hint: string };

export interface OverviewModel {
  quality: DataQuality;
  health: HealthSummary;
  cards: HeadlineCard[];
  look: LookItem[];
  durationMs: number;
}

const peak = (s: Series | undefined): number | null => {
  if (!s) return null;
  let m: number | null = null;
  for (const v of s.v) if (v !== null && Number.isFinite(v) && (m === null || v > m)) m = v;
  return m;
};
const seriesById = (all: Series[] | undefined, id: string): Series | undefined => all?.find((s) => s.id === id);

export function dataQuality(s: Session): DataQuality {
  const o = UI.overview;
  if (s.truncated || s.limitHit === 'fileSize') return { kind: 'truncated', label: o.qualityTruncated, hint: o.qualityTruncatedHint };
  if (s.lostEvents === null) return { kind: 'unknown', label: o.qualityUnknown, hint: '' };
  if (s.lostEvents > 0 || s.partial) return { kind: 'lost', label: o.qualityLost, hint: o.qualityLostHint(s.lostEvents) };
  return { kind: 'good', label: o.qualityGood, hint: o.qualityGoodHint };
}

/** The host's health summary in the Overview's shape. */
function insightsHealth(r: InsightsResult, estimate: HealthSummary): HealthSummary {
  const g = groupFindings(r.findings);
  const score = r.health.score;
  const label: HealthSummary['label'] = score === null ? 'unknown' : r.health.label === 'healthy' || r.health.label === 'attention' ? r.health.label : 'problems';
  return { score, label, problems: g.problems.length, warnings: g.warnings.length, healthy: g.healthy.length, items: estimate.items, formula: r.health.formula };
}

/** Pure: turns query answers into cards, health and the "top things to look at". */
export function buildOverview(d: OverviewData): OverviewModel {
  const o = UI.overview;
  const dur = d.session.durationMs;
  const fr = d.freezes?.info;
  const longestFreeze = d.freezes?.rows.reduce((m, r) => Math.max(m, r.durationMs), 0) ?? 0;
  const estimate = healthSummarizer.current({
    durationMs: dur,
    timeInGcPercent: d.gc ? d.gc.timeInGcPercent : null,
    maxGcPauseMs: d.gc ? d.gc.maxPauseMs : null,
    freezes: fr ? { janky: fr.janky, freeze: fr.freeze, hang: fr.hang, longestMs: longestFreeze } : null,
    exceptionsTotal: d.exceptions ? d.exceptions.total : null,
    lostEvents: d.session.lostEvents,
  });
  // Card tones use the local thresholds; the score and counts are the Insights engine's, when it answered.
  const health = d.insights ? insightsHealth(d.insights, estimate) : estimate;
  const tone = (id: string): Tone | 'idle' => health.items.find((i) => i.id === id)?.tone ?? 'idle';

  const cpu = peak(seriesById(d.series, 'cpu'));
  const mem = peak(seriesById(d.series, 'workingSet'));
  const cards: HeadlineCard[] = [
    { id: 'cpuPeak', label: o.cpuPeak, value: cpu === null ? '—' : formatPercent(cpu), tone: 'idle', help: o.cpuPeakHelp, spark: 'cpu', view: 'cpu' },
    { id: 'memPeak', label: o.memPeak, value: mem === null ? '—' : formatMB(mem), tone: 'idle', help: o.memPeakHelp, spark: 'workingSet', view: 'memory' },
    { id: 'gcPause', label: o.gcPause, value: d.gc ? formatMs(d.gc.maxPauseMs) : '—', tone: tone('gcPause'), help: o.gcPauseHelp, view: 'gc', note: d.gc && tone('gcPause') === 'ok' ? o.pauseHealthy(formatMs(d.gc.maxPauseMs)) : undefined },
    { id: 'gcTime', label: o.gcTime, value: d.gc ? formatPercent(d.gc.timeInGcPercent) : '—', tone: tone('gc'), help: o.gcTimeHelp, view: 'gc', note: d.gc && tone('gc') === 'ok' ? o.gcHealthy(formatPercent(d.gc.timeInGcPercent)) : undefined },
    { id: 'exceptions', label: o.exceptions, value: d.exceptions ? formatCount(d.exceptions.total) : '—', tone: tone('exceptions'), help: o.exceptionsHelp, spark: 'exceptions', view: 'events', note: d.exceptions && tone('exceptions') === 'ok' && d.exceptions.total === 0 ? o.noExceptions : undefined },
    { id: 'freezes', label: o.freezes, value: fr ? String(fr.janky + fr.freeze + fr.hang) : '—', tone: tone('freezes'), help: o.freezesHelp, view: 'freezes', note: fr && tone('freezes') === 'ok' ? o.noFreezes : undefined },
  ];

  const look: LookItem[] = [];
  const worst = d.freezes?.rows.slice().sort((a, b) => b.durationMs - a.durationMs)[0];
  if (worst && (worst.severity === 'freeze' || worst.severity === 'hang')) {
    look.push({ id: 'freeze', tone: 'bad', title: o.freezeLongest(formatMs(worst.durationMs)), detail: worst.culprit ? `\`${worst.culprit.name}\`` : '', view: 'freezes', where: worst.file ? `${worst.file}${worst.line ? `:${worst.line}` : ''}` : undefined });
  } else if (fr && fr.janky > 0) {
    look.push({ id: 'janky', tone: 'warn', title: o.freezeJanky(fr.janky), detail: '', view: 'freezes' });
  }
  const hot = d.hot?.[0];
  if (hot && hot.percentOfTotal >= 5) {
    look.push({ id: 'hot', tone: hot.percentOfTotal >= 40 ? 'warn' : 'ok', title: o.hotMethod(hot.method.name, formatPercent(hot.percentOfTotal)), detail: o.hotWhy, view: 'cpu', where: hot.method.file ? `${hot.method.file}${hot.method.line ? `:${hot.method.line}` : ''}` : undefined });
  }
  const alloc = d.alloc?.rows[0];
  if (alloc && alloc.percent >= 10) look.push({ id: 'alloc', tone: 'warn', title: o.topAlloc(alloc.typeName, formatPercent(alloc.percent)), detail: o.allocWhy, view: 'memory' });
  if (d.gc && tone('gc') !== 'ok') look.push({ id: 'gc', tone: tone('gc') === 'bad' ? 'bad' : 'warn', title: o.gcHigh(formatPercent(d.gc.timeInGcPercent)), detail: '', view: 'gc' });
  if (d.exceptions && tone('exceptions') !== 'ok') look.push({ id: 'exc', tone: tone('exceptions') === 'bad' ? 'bad' : 'warn', title: o.exceptionsMany(formatCount(d.exceptions.total)), detail: '', view: 'events' });
  const rank = { bad: 0, warn: 1, ok: 2 } as const;
  look.sort((a, b) => rank[a.tone] - rank[b.tone]);

  return { quality: dataQuality(d.session), health, cards, look: look.slice(0, 3), durationMs: dur };
}

/** Reads the answers the Overview needs. Each part fails on its own (E_CANCELLED aborts everything). */
export async function loadOverviewData(client: Pick<ProfilerHostClient, 'request' | 'on'>, session: Session, ref: SessionRef, filter: { userModules: string[] | null; outputDirs: string[] | null; level?: 'beginner' | 'advanced'; suppressed?: string[] }): Promise<OverviewData> {
  const rt = new RuntimeQueries(client, ref, filter);
  const cpu = new CpuQueries(client, ref, filter);
  const out: OverviewData = { session, failed: [] };
  const part = async <T>(name: string, p: Promise<T>, set: (v: T) => void): Promise<void> => {
    try { set(await p); } catch (e) { if ((e as { code?: string }).code === 'E_CANCELLED') throw e; out.failed.push(name); }
  };
  // The first query analyses the whole trace; the rest hit the cache, so this one goes first.
  await part('timeline', rt.timeline(600), (r) => { out.series = r.series ?? undefined; });
  await Promise.all([
    part('gc', rt.gcEvents({ limit: 1 }), (r) => { out.gc = r.info; }),
    part('exceptions', rt.exceptionGroups({ limit: 3 }), (r) => { out.exceptions = r.info; }),
    part('freezes', rt.uiFreezes({ limit: 20 }), (r) => { out.freezes = { rows: r.rows, info: r.info }; }),
    part('alloc', rt.allocationTypes({ limit: 3 }), (r) => { out.alloc = { rows: r.rows, info: r.info }; }),
    part('markers', rt.markers({ limit: 300 }), (r) => { out.markers = r.rows; }),
    part('cpu', cpu.hotSpots({ limit: 3, myCodeOnly: true }), (r) => { out.hot = r.rows; }),
  ]);
  await part('insights', loadInsights(client, ref, { level: filter.level ?? 'beginner', suppressed: filter.suppressed ?? [], userModules: filter.userModules ?? undefined, outputDirs: filter.outputDirs ?? undefined }), (r) => { out.insights = r.result; });
  return out;
}
