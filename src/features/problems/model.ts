import { normalizeKey } from '@/platform/path';
import type { FileDiagnostics } from '../lsp/stores/diagnosticsStore';
import type { BuildDiagnostic, DiagSeverity } from '../build/msbuildParser';

export type ProblemSource = 'lsp' | 'build' | 'project' | 'scratch' | 'glsl' | 'glslang' | 'profiler';

export interface Problem {
  id: string;
  source: ProblemSource;
  severity: DiagSeverity;
  code: string;
  message: string;
  path: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  project?: string;
}

const sev = (n: number | undefined): DiagSeverity => (n === 2 ? 'warning' : n === 3 || n === 4 ? 'info' : 'error');

/**
 * Merges language-server and build diagnostics (pure). Identical (path, start position, code) pairs are shown once;
 * the live LSP entry wins over the build entry because it follows edits.
 */
export function mergeProblems(lsp: readonly FileDiagnostics[], build: readonly BuildDiagnostic[], extra: readonly Problem[] = []): Problem[] {
  const out = new Map<string, Problem>();
  const key = (path: string, line: number, col: number, code: string, msg: string): string => `${normalizeKey(path)}|${line}|${col}|${code || msg}`;
  for (const f of lsp) {
    for (const d of f.items) {
      const line = d.range.start.line + 1;
      const column = d.range.start.character + 1;
      const code = d.code === undefined ? '' : String(d.code);
      const message = typeof d.message === 'string' ? d.message : d.message.value;
      const k = key(f.path, line, column, code, message);
      if (!out.has(k)) out.set(k, { id: `l:${k}`, source: 'lsp', severity: sev(d.severity), code, message, path: f.path, line, column, endLine: d.range.end.line + 1, endColumn: d.range.end.character + 1 });
    }
  }
  for (const d of build) {
    if (!d.file) continue;
    const line = d.line ?? 1;
    const column = d.column ?? 1;
    const k = key(d.file, line, column, d.code, d.message);
    if (!out.has(k)) out.set(k, { id: `b:${d.id}`, source: 'build', severity: d.severity, code: d.code, message: d.message, path: d.file, line, column, endLine: d.endLine, endColumn: d.endColumn, project: d.project });
  }
  for (const p of extra) {
    const k = key(p.path, p.line, p.column, p.code, p.message);
    if (!out.has(k)) out.set(k, p);
  }
  const rank: Record<DiagSeverity, number> = { error: 0, warning: 1, info: 2 };
  return [...out.values()].sort((a, b) => rank[a.severity] - rank[b.severity] || a.path.localeCompare(b.path) || a.line - b.line || a.column - b.column);
}

export function countProblems(list: readonly Problem[]): { errors: number; warnings: number; infos: number } {
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const p of list) {
    if (p.severity === 'error') errors++;
    else if (p.severity === 'warning') warnings++;
    else infos++;
  }
  return { errors, warnings, infos };
}
