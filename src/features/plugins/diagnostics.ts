import type { PluginRecord } from '@/plugins';

/** Replaces the user-name part of home paths so diagnostics can be pasted into a bug report. */
export function maskUserPaths(text: string): string {
  return text
    .replace(/([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\s"'<>|:*?]+/gi, '$1<user>')
    .replace(/(\/home\/)[^/\s"']+/g, '$1<user>')
    .replace(/(\/Users\/)[^/\s"']+/g, '$1<user>');
}

export interface DiagnosticsInput {
  record?: Pick<PluginRecord, 'id' | 'version' | 'status' | 'reason' | 'lastError' | 'recentFailures' | 'source'>;
  /** For packages that failed to install: whatever is known about them. */
  packageInfo?: { id?: string; version?: string };
  appVersion: string;
  error?: string;
  where?: string;
}

/** Plain-text report: ids, versions and the error text, with user paths masked. */
export function buildDiagnostics(input: DiagnosticsInput): string {
  const r = input.record;
  const lines = [
    'Kekenik Code plugin diagnostics',
    `App version: ${input.appVersion}`,
    `Plugin: ${r?.id ?? input.packageInfo?.id ?? '(unknown)'}`,
    `Version: ${r?.version ?? input.packageInfo?.version ?? '(unknown)'}`,
  ];
  if (r) lines.push(`Status: ${r.status}`, `Source: ${r.source}`, `Failures in window: ${r.recentFailures}`);
  const reason = input.error ?? r?.lastError ?? r?.reason;
  if (input.where) lines.push(`Where: ${input.where}`);
  if (reason) lines.push(`Error: ${reason}`);
  return maskUserPaths(lines.join('\n'));
}

/** Manifest error messages look like `contributes.languages[0].id: must be …`; splits location and text. */
export function splitIssue(message: string): { where?: string; text: string } {
  const m = /^((?:[\w$-]+(?:\[\d+\])?\.?)+|[\w./-]+\.json):\s+(.*)$/s.exec(message);
  return m ? { where: m[1], text: m[2] } : { text: message };
}
