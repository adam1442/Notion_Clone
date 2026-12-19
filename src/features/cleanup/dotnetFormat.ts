import { platformReady } from '@/app/services';
import { uid } from '@/core/ids';
import type { CancellationToken } from '@/core/async';
import { DotnetService } from '@/features/dotnet/service';
import { join } from '@/platform/path';
import type { DotnetCommand } from '@/features/dotnet/commands';
import type { CleanupProfile, CleanupStepId, Finding, Severity } from './types';

export type FormatKind = 'whitespace' | 'style' | 'analyzers' | 'all';

export interface FormatSpec {
  kind: FormatKind;
  /** Project / solution file, or a folder together with `folder: true` (whitespace only). */
  target: string;
  folder?: boolean;
  /** Paths relative to the working directory (forward slashes). */
  include: string[];
  severity?: Severity;
  diagnostics?: string[];
  verify?: boolean;
  reportDir?: string;
  lowMemory: boolean;
}

/** Arguments follow the documented CLI: `dotnet format [whitespace|style|analyzers] <target> --no-restore --include … --verify-no-changes --report <dir> -v q`. */
export function buildFormatArgs(s: FormatSpec): string[] {
  const a = ['format'];
  if (s.kind !== 'all') a.push(s.kind);
  a.push(s.target);
  if (s.folder) a.push('--folder');
  else a.push('--no-restore');
  if (s.include.length) a.push('--include', ...s.include);
  if (s.severity && (s.kind === 'style' || s.kind === 'analyzers')) a.push('--severity', s.severity);
  if (s.diagnostics?.length) a.push('--diagnostics', ...s.diagnostics);
  if (s.verify) a.push('--verify-no-changes');
  if (s.reportDir) a.push('--report', s.reportDir);
  a.push('-v', 'q');
  return a;
}

const BASE_ENV: Record<string, string> = { MSBUILDTERMINALLOGGER: 'off', DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_CLI_UI_LANGUAGE: 'en' };
const LOW_MEM_ENV: Record<string, string> = { MSBUILDDISABLENODEREUSE: '1', DOTNET_CLI_USE_MSBUILD_SERVER: '0', UseSharedCompilation: 'false', DOTNET_gcServer: '0', DOTNET_TieredPGO: '0' };

export const formatCommand = (s: FormatSpec): DotnetCommand => ({ command: 'dotnet', args: buildFormatArgs(s), env: { ...BASE_ENV, ...(s.lowMemory ? LOW_MEM_ENV : {}) } });

export const parseDiagnostics = (text: string): string[] => text.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

export function stepToKind(step: CleanupStepId): FormatKind | null {
  switch (step) {
    case 'dotnetWhitespace': return 'whitespace';
    case 'dotnetStyle': return 'style';
    case 'dotnetAnalyzers': return 'analyzers';
    case 'editorconfigOnly': return 'all';
    default: return null;
  }
}

export const specForStep = (step: CleanupStepId, p: CleanupProfile): Pick<FormatSpec, 'kind' | 'severity' | 'diagnostics'> | null => {
  const kind = stepToKind(step);
  if (!kind) return null;
  return { kind, severity: kind === 'style' || kind === 'analyzers' ? p.severity : undefined, diagnostics: kind === 'style' || kind === 'analyzers' ? parseDiagnostics(p.diagnostics) : undefined };
};

interface RawChange { LineNumber?: number; CharNumber?: number; DiagnosticId?: string; FormatDescription?: string }
interface RawFile { FileName?: string; FilePath?: string; FileChanges?: RawChange[] }

/** `format-report.json`: `[ { FileName, FilePath, FileChanges: [ { LineNumber, CharNumber, DiagnosticId, FormatDescription } ] } ]` (documented shape). */
export function parseFormatReport(json: string, step: CleanupStepId): Finding[] {
  let data: unknown;
  try {
    data = JSON.parse(json.replace(/^\uFEFF/, ''));
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: Finding[] = [];
  for (const f of data as RawFile[]) {
    const file = (f.FilePath ?? f.FileName ?? '').replace(/\\/g, '/');
    for (const c of f.FileChanges ?? []) out.push({ file, line: c.LineNumber ?? 0, col: c.CharNumber ?? 0, rule: c.DiagnosticId ?? 'FORMAT', text: c.FormatDescription ?? '', step });
  }
  return out;
}

export async function dotnetFormatAvailable(): Promise<{ ok: boolean; version?: string; reason?: string }> {
  try {
    const p = await platformReady;
    const r = await p.process.run({ command: await DotnetService.dotnetPath(), args: ['format', '--version'], env: BASE_ENV, timeoutMs: 20000 });
    const v = r.stdout.trim().split(/\r?\n/).pop()?.trim();
    return r.code === 0 && v ? { ok: true, version: v } : { ok: false, reason: 'dotnet format is not available (.NET SDK 6 or newer is required).' };
  } catch {
    return { ok: false, reason: '.NET SDK not found on PATH. Set the path in Settings ▸ Tools ▸ .NET.' };
  }
}

export interface FormatRunResult { code: number | null; lines: string[]; findings: Finding[]; cancelled: boolean }

/** Runs one `dotnet format` invocation (background, cancellable). With `verify`, a JSON report is read back and deleted. */
export async function runDotnetFormat(spec: FormatSpec, step: CleanupStepId, o: { cwd: string; token?: CancellationToken; onLine?: (l: string) => void; label: string }): Promise<FormatRunResult> {
  const fs = (await platformReady).fs;
  let reportDir: string | undefined;
  if (spec.verify) {
    const info = await (await platformReady).system.info();
    reportDir = join(info.appDataDir, 'cleanup-report', uid('r') + Date.now().toString(36));
    await fs.mkdir(reportDir, true);
  }
  const cmd = formatCommand({ ...spec, reportDir });
  const task = await DotnetService.exec(cmd, { cwd: o.cwd, label: o.label, kind: 'dotnet', maxLines: 4000, token: o.token, onLine: o.onLine });
  const r = await task.done;
  let findings: Finding[] = [];
  if (reportDir) {
    try {
      const names = (await fs.readDir(reportDir)).filter((e) => e.name.toLowerCase().endsWith('.json'));
      if (names[0]) findings = parseFormatReport(new TextDecoder().decode(await fs.readBytes(names[0].path)), step);
    } catch { /* no report = no findings */ }
    await fs.remove(reportDir, { recursive: true }).catch(() => undefined);
  }
  return { code: r.code, lines: task.ring.lines(), findings, cancelled: r.cancelled };
}
