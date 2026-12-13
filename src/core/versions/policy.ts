import type { ID } from '../model/types';
import type { SnapshotKind } from './types';

/**
 * Retention policy for snapshots ("dense recent, sparse old"), documented in docs/ARCHITECTURE.md:
 *
 *  - An automatic snapshot is taken after ~45 s of idleness following an edit, at most one per 2 minutes.
 *  - Age < 1 h        : every automatic snapshot is kept (dense).
 *  - 1 h  <= age < 24 h: the newest one per clock hour.
 *  - 1 d  <= age < 30 d: the newest one per calendar day.
 *  - age >= 30 d      : the newest one per week.
 *  - At most `maxAuto` automatic snapshots per page (oldest dropped first).
 *  - `manual` (labelled) and `restore` snapshots are never thinned by age; only the oldest beyond
 *    `maxPinned` are dropped, so a user's own milestones outlive the automatic ones.
 *
 * "Newest per bucket" is deliberate: the last state of a work session is the most useful to return to.
 */
export interface RetentionPolicy {
  minAutoIntervalMs: number;
  idleMs: number;
  denseMs: number;
  hourlyMs: number;
  dailyMs: number;
  maxAuto: number;
  maxPinned: number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const DEFAULT_POLICY: RetentionPolicy = {
  minAutoIntervalMs: 2 * 60_000,
  idleMs: 45_000,
  denseMs: HOUR,
  hourlyMs: DAY,
  dailyMs: 30 * DAY,
  maxAuto: 40,
  maxPinned: 100,
};

export interface RetentionItem {
  id: ID;
  createdAt: number;
  kind: SnapshotKind;
}

function bucketKey(item: RetentionItem, now: number, policy: RetentionPolicy): string {
  const age = now - item.createdAt;
  if (age < policy.denseMs) return `s:${item.id}`;
  if (age < policy.hourlyMs) return `h:${Math.floor(item.createdAt / HOUR)}`;
  if (age < policy.dailyMs) return `d:${Math.floor(item.createdAt / DAY)}`;
  return `w:${Math.floor(item.createdAt / (7 * DAY))}`;
}

/** Ids that should be deleted. Pure: the caller performs the deletion. */
export function selectForDeletion(
  items: readonly RetentionItem[],
  now: number,
  policy: RetentionPolicy = DEFAULT_POLICY,
): ID[] {
  const doomed: ID[] = [];
  const newestFirst = [...items].sort((a, b) => b.createdAt - a.createdAt);

  const autos = newestFirst.filter((item) => item.kind === 'auto');
  const seen = new Set<string>();
  const keptAutos: RetentionItem[] = [];
  for (const item of autos) {
    const key = bucketKey(item, now, policy);
    if (seen.has(key)) doomed.push(item.id);
    else {
      seen.add(key);
      keptAutos.push(item);
    }
  }
  for (const extra of keptAutos.slice(policy.maxAuto)) doomed.push(extra.id);

  const pinned = newestFirst.filter((item) => item.kind !== 'auto');
  for (const extra of pinned.slice(policy.maxPinned)) doomed.push(extra.id);
  return doomed;
}

/** Whether enough time has passed since the previous automatic snapshot of the same page. */
export function autoSnapshotDue(
  lastAutoAt: number | null,
  now: number,
  policy: RetentionPolicy = DEFAULT_POLICY,
): boolean {
  return lastAutoAt === null || now - lastAutoAt >= policy.minAutoIntervalMs;
}
