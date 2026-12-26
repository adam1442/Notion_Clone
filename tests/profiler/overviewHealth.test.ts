import { describe, expect, it } from 'vitest';
import type { Session } from '@/features/profiler/host/protocol';
import { newestSnapshotId, type Finding, type InsightsResult } from '@/features/profiler/host/insightsQueries';
import { buildOverview } from '@/features/profiler/model/overview';

const session = { sessionId: 's', durationMs: 10_000, lostEvents: 0, partial: false, truncated: false, limitHit: null } as unknown as Session;
const finding = (id: string, severity: string): Finding => ({ id, severity, impactScore: 1, groupLeadId: null }) as unknown as Finding;

describe('Overview health', () => {
  it('shows the score and counts of the Insights engine, not its own estimate', () => {
    const insights = {
      findings: [finding('a', 'critical'), finding('b', 'warning'), finding('c', 'good'), finding('d', 'good')],
      health: { score: 62, label: 'problems', categories: [], formula: 'host' },
    } as unknown as InsightsResult;
    const h = buildOverview({ session, failed: [], insights }).health;
    expect(h).toMatchObject({ score: 62, label: 'problems', problems: 1, warnings: 1, healthy: 2, formula: 'host' });
  });

  it('falls back to the local estimate when the engine did not answer', () => {
    expect(buildOverview({ session, failed: ['insights'] }).health.formula).toBe('placeholder-v1');
  });

  it('uses the newest snapshot of the same session only', () => {
    const snap = (snapshotId: string, sessionId: string, takenUtc: string) => ({ snapshotId, sessionId, takenUtc });
    expect(newestSnapshotId([snap('1', 's', '2026-01-01'), snap('2', 's', '2026-01-02'), snap('3', 'x', '2026-01-03')], 's')).toBe('2');
    expect(newestSnapshotId([], 's')).toBeUndefined();
  });
});
