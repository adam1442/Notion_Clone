import type { ProfilerHostClient } from './client';
import type { SessionRef } from './cpuQueries';
import { HeapQueries } from './heapQueries';
import type { TimeRange } from './protocol';

/** Wire types of `insights.list` (C# mirror: tools/ProfilerHost.Core/Insights/InsightModels.cs). camelCase on the wire. */
export type FindingSeverity = 'critical' | 'warning' | 'info' | 'good';
export type FindingConfidence = 'measured' | 'estimated' | 'suspected';

export interface FindingEvidence { metric: string; value: string; unit: string | null; threshold: string | null; range: TimeRange | null; advanced: boolean }
export interface FindingLocation { method: string | null; type: string | null; file: string | null; line: number | null; methodId: number | null }
export interface FindingRelatedView { view: string; range: TimeRange | null; select: string | null }

export interface Finding {
  id: string; ruleId: string; category: string; severity: FindingSeverity; confidence: FindingConfidence;
  title: string; whatHappened: string; whyItMatters: string; howToFix: string; codeBefore: string | null; codeAfter: string | null;
  evidence: FindingEvidence[]; locations: FindingLocation[]; timeRange: TimeRange | null; learnMoreKey: string; impactScore: number;
  relatedView: FindingRelatedView | null; groupLeadId: string | null; relatedIds: string[];
}

export interface InsightsParams {
  sessionId: string; sessionsDir: string; workspaceKey: string; level?: 'beginner' | 'advanced'; snapshotId?: string;
  userModules?: string[]; outputDirs?: string[]; suppressed?: string[];
}

export interface InsightsResult {
  findings: Finding[];
  notEvaluated: { ruleId: string; category: string; reason: string; recordPreset: string | null; count: number }[];
  health: { score: number | null; label: string; categories: { category: string; score: number | null; problems: number; warnings: number }[]; formula: string };
  meta: { sessionId: string; durationMs: number; profile: string; configuration: string; runtimeVersion: string | null; arch: string | null; tfm: string | null; lostEvents: number; partial: boolean; truncated: boolean; notes: string[] };
}

/** The newest heap snapshot of a session: the leak rules need one. */
export const newestSnapshotId = (snaps: readonly { snapshotId: string; sessionId: string | null; takenUtc: string }[], sessionId: string): string | undefined =>
  snaps.filter((s) => s.sessionId === sessionId).sort((a, b) => b.takenUtc.localeCompare(a.takenUtc))[0]?.snapshotId;

/** The one `insights.list` call behind both the Insights page and the Overview score, so the two cannot disagree. */
export async function loadInsights(client: Pick<ProfilerHostClient, 'request' | 'on'>, ref: SessionRef, opts: Pick<InsightsParams, 'level' | 'suppressed' | 'userModules' | 'outputDirs'>): Promise<{ result: InsightsResult; hasSnapshot: boolean }> {
  const snaps = await new HeapQueries(client, ref).list().catch(() => []);
  const snapshotId = newestSnapshotId(snaps, ref.sessionId);
  const result = await client.request('insights.list', { ...ref, ...opts, snapshotId }, { timeoutMs: 120_000 });
  return { result, hasSnapshot: !!snapshotId };
}
