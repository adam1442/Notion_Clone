import { basename } from '@/platform/path';
import { targetKey, type ProfileTarget } from './targets';

export interface TargetOption { key: string; label: string; group: 'running' | 'project'; target: ProfileTarget }

export interface TargetSources {
  projects: readonly { path: string; name: string; framework?: string }[];
  runs: readonly { pid: number; label: string }[];
  manualPid?: number | null;
}

/** Running things first (they can be attached at once), then projects (built and launched by the profiler). Deduplicated by key. */
export function buildTargetOptions(s: TargetSources): TargetOption[] {
  const out: TargetOption[] = [];
  const seen = new Set<string>();
  const add = (o: TargetOption): void => { if (!seen.has(o.key)) { seen.add(o.key); out.push(o); } };
  for (const r of s.runs) { const target: ProfileTarget = { kind: 'process', pid: r.pid, label: r.label }; add({ key: targetKey(target), label: r.label, group: 'running', target }); }
  if (s.manualPid) { const target: ProfileTarget = { kind: 'process', pid: s.manualPid, label: `PID ${s.manualPid}` }; add({ key: targetKey(target), label: `PID ${s.manualPid} (manual)`, group: 'running', target }); }
  for (const p of s.projects) { const target: ProfileTarget = { kind: 'project', projectPath: p.path, name: p.name || basename(p.path, '.csproj'), framework: p.framework }; add({ key: targetKey(target), label: `${target.name} — launch project`, group: 'project', target }); }
  return out;
}

/** Remembered choice if it still exists, else the selected run configuration's project, else the first running app, else the first project. */
export function defaultTargetKey(options: readonly TargetOption[], remembered: string | null, selectedProjectPath?: string): string | null {
  if (remembered && options.some((o) => o.key === remembered)) return remembered;
  const sel = selectedProjectPath ? options.find((o) => o.target.kind === 'project' && o.target.projectPath === selectedProjectPath) : undefined;
  return (sel ?? options.find((o) => o.group === 'project') ?? options[0])?.key ?? null;
}
