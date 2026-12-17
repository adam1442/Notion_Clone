/** Parsing of MSBuild/`dotnet` diagnostic lines (`path(line,col): error MC3024: text [project]`). Pure. */

export interface MsbuildIssue {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

const LINE = /^\s*(.+?)\((\d+)(?:,(\d+))?(?:,\d+(?:,\d+)?)?\)\s*:\s*(error|warning)\s+([A-Za-z]{1,6}\d{1,6})\s*:\s*(.*?)(?:\s+\[[^\]]+\.\w*proj\])?\s*$/i;

/** All distinct diagnostics in the given output lines (a repeated line from two targets is reported once). */
export function parseMsbuildIssues(lines: readonly string[], max = 40): MsbuildIssue[] {
  const seen = new Set<string>();
  const out: MsbuildIssue[] = [];
  for (const raw of lines) {
    const m = LINE.exec(raw);
    if (!m) continue;
    const issue: MsbuildIssue = { file: m[1].trim(), line: Number(m[2]), column: m[3] ? Number(m[3]) : 1, severity: m[4].toLowerCase() === 'error' ? 'error' : 'warning', code: m[5].toUpperCase(), message: m[6].trim() };
    const key = `${issue.file}|${issue.line}|${issue.column}|${issue.code}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(issue);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Problems in the XAML itself that stop the WPF markup compiler from writing `*.g.cs` — retrying with a heavier build cannot help
 * (e.g. MC3024 “'Grid.Name' property has already been set”, MC3000 malformed XML, MC3072 unknown property).
 */
export const isMarkupBlocker = (i: MsbuildIssue): boolean => /\.(xaml|baml)$/i.test(i.file) && /^MC\d+$/.test(i.code);

export const formatIssue = (i: MsbuildIssue): string => `${i.file.split(/[\\/]/).slice(-1)[0]}(${i.line},${i.column}) ${i.code}: ${i.message}`;

/** Merges issues of several runs, keeping the first occurrence; errors sort before warnings. */
export function mergeIssues(...lists: MsbuildIssue[][]): MsbuildIssue[] {
  const seen = new Set<string>();
  const out: MsbuildIssue[] = [];
  for (const l of lists) {
    for (const i of l) {
      const k = `${i.file}|${i.line}|${i.column}|${i.code}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(i);
      }
    }
  }
  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}
