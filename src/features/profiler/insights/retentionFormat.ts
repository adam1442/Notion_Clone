import { STRINGS } from '../strings';
import { formatBytes } from './heapHeadlines';
import type { HeapFinding, LeakCandidate, PathGroup, PathHop } from '../host/protocol';

// Pure: host answers → display models. No React.

export interface HopDisplay { key: string; link: string | null; type: string; size: string; keeps: string | null; repeat: string | null }
export interface PathDisplay {
  count: string;
  steps: { number: number; text: string }[];
  /** The full chain for the advanced view, including collection internals. */
  hops: HopDisplay[];
  /** What releasing the object at the end of the path would free; null until retained sizes are computed. */
  freed: string | null;
  notes: string[];
}
export interface FindingDisplay {
  id: string; title: string; badge: string; severity: HeapFinding['severity']; what: string; why: string; fix: string; code: string;
  sourceHint: string | null; falsePositives: string; evidence: { summary: string; detail: string | null; steps: string[] }[];
}
export interface CandidateDisplay { type: string; badge: string; growth: string; why: string; path: PathDisplay | null }

const count = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

function hop(h: PathHop): HopDisplay {
  return {
    key: `${h.objectIndex}`,
    link: h.field ? `.${h.field}` : h.index !== null ? `[${h.index}]` : null,
    type: h.type,
    size: STRINGS.retention.ownSize(formatBytes(h.shallowBytes)),
    keeps: h.retainedBytes === null ? null : STRINGS.retention.keeps(formatBytes(h.retainedBytes)),
    repeat: h.repeat > 1 ? STRINGS.retention.repeated(count(h.repeat)) : null,
  };
}

export function pathDisplay(group: PathGroup): PathDisplay {
  const last = group.hops[group.hops.length - 1];
  const notes: string[] = [];
  if (group.mayBeConservative) notes.push(STRINGS.retention.conservative);
  if (group.truncated) notes.push(STRINGS.retention.truncated);
  return {
    count: STRINGS.retention.heldThisWay(count(group.count), group.count === 1),
    steps: group.friendlySteps.map((text, i) => ({ number: i + 1, text })),
    hops: group.hops.map(hop),
    freed: last && last.retainedBytes !== null ? STRINGS.retention.wouldFree(formatBytes(last.retainedBytes)) : null,
    notes,
  };
}

export function findingDisplay(f: HeapFinding): FindingDisplay {
  return {
    id: `${f.ruleId}:${f.sourceHint ?? ''}`,
    title: f.title,
    badge: STRINGS.retention.suspected(f.confidence),
    severity: f.severity,
    what: f.whatHappened,
    why: f.whyItMatters,
    fix: f.howToFix,
    code: f.codeExample,
    sourceHint: f.sourceHint,
    falsePositives: f.falsePositives,
    evidence: f.evidence.map((e) => ({
      summary: `${count(e.count)} × ${e.type} · ${formatBytes(e.bytes)}${e.retainedBytes === null ? '' : ` · ${STRINGS.retention.keeps(formatBytes(e.retainedBytes))}`}`,
      detail: e.detail,
      steps: e.path,
    })),
  };
}

export function candidateDisplay(c: LeakCandidate): CandidateDisplay {
  return {
    type: c.type,
    badge: STRINGS.retention.suspected(c.confidence),
    growth: STRINGS.retention.growth(c.counts.map(count).join(' → '), formatBytes(c.retainedGrowthBytes ?? c.growthBytes)),
    why: c.why,
    path: c.topPath ? pathDisplay(c.topPath) : null,
  };
}
