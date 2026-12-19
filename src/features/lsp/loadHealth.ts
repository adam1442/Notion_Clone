import { Emitter } from '@/core/events';
import { dirname, normalizeKey } from '@/platform/path';
import type { Diagnostic } from './types';

/**
 * Project-load health, learnt from the language server's own log ("Error while loading X.csproj: Package P, version V was
 * not found …"). When a project (or a project it references) cannot be loaded, Roslyn analyses its files WITHOUT
 * references, so every file reports dozens of bogus "type or namespace not found" errors. This module remembers which
 * projects failed so those cascading errors can be replaced by ONE actionable hint (see `filterDiagnostics`) and so the
 * restore assistant (`restoreAssist.ts`) knows what to repair. Pure state + parsing: no UI, no platform access.
 */

export type LoadFailureReason = 'package-missing' | 'restore-needed' | 'load-error';

export interface FailedProject {
  /** Project file as the server printed it (forward slashes). */
  path: string;
  /** Normalised directory key used for "is this file inside the project" tests. */
  dirKey: string;
  reason: LoadFailureReason;
  /** `Name Version` pairs of packages the server could not find. */
  packages: string[];
  detail: string;
  at: number;
}

const failed = new Map<string, FailedProject>();
export const loadHealthChanged = new Emitter<void>();

const ERR_LOAD = /(?:Error|Warning) while loading (.+?\.(?:csproj|vbproj|fsproj)): (.+)$/i;
const OK_LOAD = /Successfully completed load of (.+?\.(?:csproj|vbproj|fsproj))\s*$/i;
const PKG = /Package ([^\s,]+), version ([^\s,]+) was not found/i;
const RESTORE = /restore|project\.assets\.json|NETSDK1004|NETSDK1064|NU1101|NU1102|NU1301/i;
const MSCORLIB = /Could not find assembly 'mscorlib/i;

const slash = (p: string): string => p.replace(/\\/g, '/');

/** Reads one server log line; returns true when the set of failed projects changed. */
export function ingestLspLog(text: string): boolean {
  if (text.length > 4000) return false;
  const ok = OK_LOAD.exec(text);
  if (ok) return failed.delete(normalizeKey(slash(ok[1])));
  const bad = ERR_LOAD.exec(text);
  if (!bad) return false;
  const path = slash(bad[1]);
  const key = normalizeKey(path);
  const msg = bad[2];
  const prev = failed.get(key);
  const pkg = PKG.exec(msg);
  if (!pkg && MSCORLIB.test(msg) && !prev) return false; // an "mscorlib" warning alone is noise: the real cause arrives in its own line
  const packages = new Set(prev?.packages ?? []);
  if (pkg) packages.add(`${pkg[1]} ${pkg[2]}`);
  let reason: LoadFailureReason = prev?.reason ?? 'load-error';
  if (pkg) reason = 'package-missing';
  else if (reason === 'load-error' && RESTORE.test(msg)) reason = 'restore-needed';
  const next: FailedProject = { path, dirKey: normalizeKey(dirname(path)), reason, packages: [...packages], detail: pkg ? msg : (prev?.detail ?? msg), at: Date.now() };
  const changed = !prev || prev.reason !== next.reason || prev.packages.length !== next.packages.length;
  failed.set(key, next);
  return changed;
}

/** Called by the log pipeline; fires `loadHealthChanged` when something changed. */
export function observeLspLog(text: string): void {
  if (ingestLspLog(text)) loadHealthChanged.fire();
}

export const failedProjects = (): FailedProject[] => [...failed.values()];
export const hasLoadFailures = (): boolean => failed.size > 0;

export function resetLoadHealth(): void {
  if (failed.size === 0) return;
  failed.clear();
  loadHealthChanged.fire();
}

/** The failed project whose directory contains `filePath` (deepest match), if any. */
export function failedProjectFor(filePath: string): FailedProject | undefined {
  if (failed.size === 0) return undefined;
  const key = normalizeKey(slash(filePath));
  let best: FailedProject | undefined;
  for (const f of failed.values()) {
    if (key.startsWith(`${f.dirKey}/`) && (!best || f.dirKey.length > best.dirKey.length)) best = f;
  }
  return best;
}

/**
 * Compiler errors that are *consequences* of missing references (unresolved types/namespaces/members, missing core types,
 * overload and conversion failures on them). They are hidden for files of a project that failed to load.
 */
const CASCADE = new Set([
  'CS0246', 'CS0234', 'CS0103', 'CS0518', 'CS0012', 'CS1061', 'CS0117', 'CS0400', 'CS0433', 'CS0305', 'CS0308', 'CS0535', 'CS0115', 'CS0122',
  'CS1503', 'CS1929', 'CS7036', 'CS0266', 'CS0029', 'CS0019', 'CS0023', 'CS0120', 'CS0121', 'CS0104', 'CS1579', 'CS0411', 'CS1660', 'CS1662',
  'CS0311', 'CS0452', 'CS0453', 'CS0534', 'CS0738', 'CS8179', 'CS0656', 'CS1955', 'CS0176', 'CS0236', 'CS0841', 'CS1520', 'CS0501', 'CS0508',
  'CS0539', 'CS0592', 'CS0616', 'CS0619', 'CS0021', 'CS0030', 'CS0037', 'CS0039', 'CS0051', 'CS0052', 'CS0053', 'CS0100',
]);
const NULLABLE = /^CS86\d\d$/;

export const HIDDEN_CODE = 'KK-LOAD';

export function explain(p: FailedProject): string {
  const name = p.path.split('/').pop() ?? p.path;
  if (p.reason === 'package-missing') return `${name} could not be loaded — NuGet package ${p.packages.join(', ') || '(unknown)'} is not in the local package cache. Run “Restore NuGet Packages”.`;
  if (p.reason === 'restore-needed') return `${name} needs a NuGet restore before the language server can analyse it.`;
  return `${name} could not be loaded by the language server (see the Language Server log).`;
}

/**
 * Replaces the cascading semantic errors of a file that belongs to a failed project by a single information diagnostic that
 * says what is wrong and how to fix it. Syntax errors and diagnostics unrelated to resolution pass through untouched.
 */
export function filterDiagnostics(path: string, diags: readonly Diagnostic[]): readonly Diagnostic[] {
  const proj = failedProjectFor(path);
  if (!proj || diags.length === 0) return diags;
  const kept: Diagnostic[] = [];
  let hidden = 0;
  for (const d of diags) {
    const code = d.code === undefined ? '' : String(d.code);
    const sev = d.severity ?? 1;
    if (sev <= 2 && (CASCADE.has(code) || NULLABLE.test(code))) hidden++;
    else kept.push(d);
  }
  if (hidden === 0) return diags;
  kept.push({
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
    severity: 3,
    code: HIDDEN_CODE,
    source: 'Kekenik Code',
    message: `${hidden} error${hidden === 1 ? '' : 's'} hidden: ${explain(proj)}`,
  });
  return kept;
}
