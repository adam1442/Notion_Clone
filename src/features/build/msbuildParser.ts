/**
 * MSBuild / dotnet CLI output parser (pure). Handles:
 *  - `path(line,col[,endLine,endCol]): error|warning|info CODE: message [project.csproj[::TargetFramework=net8.0]]`
 *  - bare `error CODE: …`, `MSBUILD : error MSB1009: …`, `C:\x\a.csproj : error NU1101: … [C:\x\a.sln]`
 *  - `Build succeeded.` / `Build FAILED.`, `N Error(s)`, `N Warning(s)`, `Time Elapsed 00:00:03.45`
 *  - project boundaries: `Restored X.csproj (in 1.2 sec).`, `App -> C:\out\App.dll`
 * Windows paths (spaces, parentheses, non-ASCII/Persian) are supported. Duplicates (MSBuild repeats diagnostics in the
 * summary and once per TFM) are merged; the TFMs they came from are kept in `tfms` and rendered as “(net8.0, net9.0)”.
 */
export type DiagSeverity = 'error' | 'warning' | 'info';

export interface BuildDiagnostic {
  id: string;
  severity: DiagSeverity;
  code: string;
  message: string;
  /** Absolute, forward-slash path when known. */
  file?: string;
  line?: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
  /** Project file path (forward slash) this diagnostic belongs to. */
  project?: string;
  tfms: string[];
}

export type ParsedLine =
  | { kind: 'diagnostic'; diag: BuildDiagnostic; duplicate: boolean }
  | { kind: 'result'; result: 'succeeded' | 'failed' }
  | { kind: 'elapsed'; ms: number }
  | { kind: 'counts'; severity: 'error' | 'warning'; count: number }
  | { kind: 'output'; project: string; output: string }
  | { kind: 'restored'; project: string }
  | { kind: 'text' };

export interface ProjectBuildInfo {
  /** Display name (file name without extension). */
  name: string;
  path?: string;
  output?: string;
  restored: boolean;
}

export interface BuildSummary {
  diagnostics: BuildDiagnostic[];
  projects: ProjectBuildInfo[];
  result?: 'succeeded' | 'failed';
  elapsedMs?: number;
  errorCount: number;
  warningCount: number;
}

const PROJECT_EXT = '(?:csproj|fsproj|vbproj|proj|sln|slnx|slnf|props|targets|msbuildproj|razor|cshtml)';
const CODE = '[A-Za-z]{1,12}\\d{1,6}';
const PROJ_SUFFIX = new RegExp(`\\s+\\[([^\\[\\]]+?\\.${PROJECT_EXT})(?:::([^\\]]+))?\\]\\s*$`, 'i');

const FILE_DIAG = new RegExp(`^(?:\\s*\\d+>)?\\s*(.+?)\\((\\d+)(?:,(\\d+))?(?:,(\\d+),(\\d+))?\\)\\s*:\\s*(error|warning|info|message)\\s*(${CODE})?\\s*:\\s*(.*)$`, 'i');
const BARE_DIAG = new RegExp(`^(?:\\s*\\d+>)?\\s*(?:(.*?)\\s*:\\s*)?(error|warning)\\s+(${CODE})\\s*:\\s*(.*)$`, 'i');
const RESULT = /^\s*Build (succeeded|FAILED)\b/i;
const COUNT = /^\s*(\d+)\s+(Error|Warning)\(s\)\s*$/i;
const ELAPSED = /^\s*Time Elapsed\s+(\d+):(\d{2}):(\d{2})(?:\.(\d+))?\s*$/i;
const OUTPUT = /^\s*(?:\d+>)?\s*(.+?)\s+->\s+(.+?)\s*$/;
const RESTORED = /^\s*Restored\s+(.+?\.(?:csproj|fsproj|vbproj|proj))(?:\s+\(.*\))?\.?\s*$/i;

const slash = (p: string): string => p.replace(/\\/g, '/');
const isAbs = (p: string): boolean => /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('/') || p.startsWith('\\\\');
const dirOf = (p: string): string => p.slice(0, Math.max(0, p.lastIndexOf('/')));
const nameOf = (p: string): string => {
  const base = p.slice(p.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
};

function joinRel(dir: string, rel: string): string {
  const out: string[] = dir.split('/');
  for (const seg of rel.split('/')) {
    if (seg === '..') out.pop();
    else if (seg !== '.' && seg !== '') out.push(seg);
  }
  return out.join('/');
}

/** `TargetFramework=net8.0` → `net8.0` */
const tfmOf = (s?: string): string | undefined => (s ? /TargetFramework=([^;\s]+)/i.exec(s)?.[1] ?? (/^net[\w.\-]+$/i.test(s) ? s : undefined) : undefined);

export interface AccumulatorOptions {
  /** Resolve the owning project for a file when the line has no `[project]` suffix. */
  projectOf?(file: string): string | undefined;
  /** Working directory used to absolutize relative file names. */
  cwd?: string;
}

export function formatDiagnosticSuffix(d: Pick<BuildDiagnostic, 'tfms'>): string {
  return d.tfms.length ? ` (${d.tfms.join(', ')})` : '';
}

/** Streaming accumulator: `feed()` each output line, read `snapshot()` any time. */
export class BuildAccumulator {
  private readonly diags = new Map<string, BuildDiagnostic>();
  private readonly projects = new Map<string, ProjectBuildInfo>();
  private result?: 'succeeded' | 'failed';
  private elapsedMs?: number;
  private current?: string;
  private seq = 0;

  constructor(private readonly opts: AccumulatorOptions = {}) {}

  private project(path: string): ProjectBuildInfo {
    const key = path.toLowerCase();
    let p = this.projects.get(key);
    if (!p) {
      p = { name: nameOf(path), path, restored: false };
      this.projects.set(key, p);
    }
    return p;
  }

  feed(raw: string): ParsedLine {
    const line = raw.replace(/\u001b\[[0-9;]*m/g, '');
    if (!line.trim()) return { kind: 'text' };

    const d = this.parseDiagnostic(line);
    if (d) return this.add(d);

    const res = RESULT.exec(line);
    if (res) {
      this.result = res[1].toLowerCase() === 'succeeded' ? 'succeeded' : 'failed';
      return { kind: 'result', result: this.result };
    }
    const el = ELAPSED.exec(line);
    if (el) {
      this.elapsedMs = ((Number(el[1]) * 60 + Number(el[2])) * 60 + Number(el[3])) * 1000 + Math.round(Number(`0.${el[4] ?? '0'}`) * 1000);
      return { kind: 'elapsed', ms: this.elapsedMs };
    }
    const cnt = COUNT.exec(line);
    if (cnt) return { kind: 'counts', severity: cnt[2].toLowerCase() as 'error' | 'warning', count: Number(cnt[1]) };
    const rs = RESTORED.exec(line);
    if (rs) {
      const path = slash(rs[1]);
      this.project(path).restored = true;
      this.current = path;
      return { kind: 'restored', project: path };
    }
    const out = OUTPUT.exec(line);
    if (out && !/^\s*(error|warning)\b/i.test(line) && /\.(dll|exe|nupkg|so|dylib)\b/i.test(out[2])) {
      const output = slash(out[2]);
      const proj = [...this.projects.values()].find((p) => p.name === out[1].trim());
      if (proj) proj.output = output;
      else {
        const created = { name: out[1].trim(), restored: false, output } satisfies ProjectBuildInfo;
        this.projects.set(`name:${created.name.toLowerCase()}`, created);
      }
      return { kind: 'output', project: out[1].trim(), output };
    }
    return { kind: 'text' };
  }

  private parseDiagnostic(line: string): BuildDiagnostic | null {
    let rest = line;
    let project: string | undefined;
    let tfm: string | undefined;
    const ps = PROJ_SUFFIX.exec(rest);
    if (ps && /(error|warning|info|message)\s*(?:[A-Za-z]+\d+)?\s*:/i.test(rest)) {
      project = slash(ps[1]);
      tfm = tfmOf(ps[2]);
      rest = rest.slice(0, ps.index);
    }
    const f = FILE_DIAG.exec(rest);
    if (f) {
      const sev = f[6].toLowerCase();
      return this.make({
        severity: sev === 'error' ? 'error' : sev === 'warning' ? 'warning' : 'info',
        code: (f[7] ?? '').toUpperCase() === '' ? '' : f[7],
        message: f[8].trim(),
        file: f[1].trim(),
        line: Number(f[2]),
        column: f[3] ? Number(f[3]) : undefined,
        endLine: f[4] ? Number(f[4]) : undefined,
        endColumn: f[5] ? Number(f[5]) : undefined,
        project,
        tfm,
      });
    }
    const b = BARE_DIAG.exec(rest);
    if (b) {
      const origin = b[1]?.trim();
      const isFile = !!origin && new RegExp(`\\.${PROJECT_EXT}$`, 'i').test(origin);
      return this.make({
        severity: b[2].toLowerCase() === 'error' ? 'error' : 'warning',
        code: b[3],
        message: b[4].trim(),
        file: isFile ? origin : undefined,
        project: project ?? (isFile ? slash(origin!) : undefined),
        tfm,
      });
    }
    return null;
  }

  private make(p: { severity: DiagSeverity; code: string; message: string; file?: string; line?: number; column?: number; endLine?: number; endColumn?: number; project?: string; tfm?: string }): BuildDiagnostic {
    let project = p.project ? slash(p.project) : undefined;
    let file = p.file ? slash(p.file) : undefined;
    if (file && !isAbs(file)) {
      const base = project ? dirOf(project) : this.opts.cwd ? slash(this.opts.cwd) : undefined;
      if (base) file = joinRel(base, file);
    }
    if (!project && file) project = this.opts.projectOf?.(file) ?? this.current;
    if (!project) project = this.current;
    return { id: '', severity: p.severity, code: p.code, message: p.message, file, line: p.line, column: p.column, endLine: p.endLine, endColumn: p.endColumn, project, tfms: p.tfm ? [p.tfm] : [] };
  }

  private add(d: BuildDiagnostic): ParsedLine {
    const key = [d.severity, d.code, (d.file ?? '').toLowerCase(), d.line ?? '', d.column ?? '', d.message, (d.project ?? '').toLowerCase()].join('|');
    const existing = this.diags.get(key);
    if (existing) {
      for (const t of d.tfms) if (!existing.tfms.includes(t)) existing.tfms.push(t);
      return { kind: 'diagnostic', diag: existing, duplicate: true };
    }
    d.id = `d${++this.seq}`;
    this.diags.set(key, d);
    if (d.project) {
      this.project(d.project);
      this.current = d.project;
    }
    return { kind: 'diagnostic', diag: d, duplicate: false };
  }

  snapshot(): BuildSummary {
    const diagnostics = [...this.diags.values()];
    return {
      diagnostics,
      projects: [...this.projects.values()],
      result: this.result,
      elapsedMs: this.elapsedMs,
      errorCount: diagnostics.filter((d) => d.severity === 'error').length,
      warningCount: diagnostics.filter((d) => d.severity === 'warning').length,
    };
  }
}

/** One-shot convenience for tests and tools. */
export function parseMsbuildOutput(text: string, opts?: AccumulatorOptions): BuildSummary {
  const acc = new BuildAccumulator(opts);
  for (const l of text.split(/\r?\n/)) acc.feed(l);
  return acc.snapshot();
}

export const projectNameOf = nameOf;
