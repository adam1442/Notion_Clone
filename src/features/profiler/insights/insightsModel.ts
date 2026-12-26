import type { Finding } from '../host/insightsQueries';

export interface FindingGroups { problems: Finding[]; warnings: Finding[]; healthy: Finding[] }

/** Problems → Warnings → Healthy, biggest impact first. Findings folded under another one (`groupLeadId`) are not listed twice. */
export function groupFindings(findings: readonly Finding[]): FindingGroups {
  const ids = new Set(findings.map((f) => f.id));
  const shown = findings.filter((f) => !f.groupLeadId || !ids.has(f.groupLeadId)).slice().sort((a, b) => b.impactScore - a.impactScore || a.id.localeCompare(b.id));
  return {
    problems: shown.filter((f) => f.severity === 'critical'),
    warnings: shown.filter((f) => f.severity === 'warning' || f.severity === 'info'),
    healthy: shown.filter((f) => f.severity === 'good'),
  };
}

/** `learnMoreKey` of the host → article of the Learn drawer. */
export function articleFor(key: string): string {
  if (key.startsWith('leak') || key.startsWith('mem')) return 'memory-leak';
  if (key.startsWith('ui')) return 'ui-freezes';
  if (key.startsWith('gc') || key.startsWith('alloc')) return 'gc';
  if (key.startsWith('cpu')) return 'flame-graph';
  return 'first-profile';
}
