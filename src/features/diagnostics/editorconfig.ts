import type { Override } from './types';

/**
 * Pure helpers to read/write `dotnet_diagnostic.<ID>.severity` in an .editorconfig text.
 * Preserves line endings (CRLF/LF), the BOM (handled by the caller), indentation, spacing around `=` and every other line.
 * Unlike the client-side overrides this changes REAL compiler / analyzer behavior.
 */
export type EcSeverity = 'error' | 'warning' | 'suggestion' | 'silent' | 'none';
export const EC_SEVERITIES: readonly EcSeverity[] = ['error', 'warning', 'suggestion', 'silent', 'none'];
export const EC_LABELS: Record<EcSeverity, string> = { error: 'error', warning: 'warning', suggestion: 'suggestion (info)', silent: 'silent (hidden)', none: 'none (disabled)' };

/** Override → the closest .editorconfig value. */
export function ecSeverityOf(o: Override): EcSeverity {
  return o === 'error' ? 'error' : o === 'warning' ? 'warning' : o === 'info' ? 'suggestion' : o === 'hint' ? 'silent' : o === 'hidden' ? 'none' : 'warning';
}

const SECTION = /^\s*\[(.+)]\s*$/;
const KEY = (id: string): RegExp => new RegExp(`^(\\s*dotnet_diagnostic\\.${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.severity\\s*=\\s*)([^#;\\s]*)(.*)$`, 'i');

/** Does an editorconfig glob section apply to `*.cs` files? */
export function sectionAppliesToCs(glob: string): boolean {
  if (glob === '*' || glob === '**' || glob === '**.cs' || glob === '*.cs' || glob === '**/*.cs') return true;
  const m = /^\*\.\{([^}]+)}$/.exec(glob);
  return !!m && m[1].split(',').map((s) => s.trim()).includes('cs');
}

export const detectEol = (text: string): '\r\n' | '\n' => {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length - crlf;
  return crlf > lf ? '\r\n' : '\n';
};

/** Existing entries that apply to C# files: id (upper-case) → severity text. */
export function readDiagnosticSeverities(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let applies = false;
  for (const line of text.split(/\r?\n/)) {
    const sec = SECTION.exec(line);
    if (sec) {
      applies = sectionAppliesToCs(sec[1].trim());
      continue;
    }
    const m = /^\s*dotnet_diagnostic\.([A-Za-z0-9_.-]+)\.severity\s*=\s*([^#;\s]+)/i.exec(line);
    if (m && applies) out[m[1].toUpperCase()] = m[2].toLowerCase();
  }
  return out;
}

/** Returns the new text (existing entry replaced in place; else appended to `[*.cs]`; else a new `[*.cs]` section is created). */
export function setDiagnosticSeverity(text: string, id: string, sev: EcSeverity): string {
  const eol = detectEol(text);
  const hadFinalEol = text.length === 0 || /\n$/.test(text);
  const lines = text.length ? text.replace(/\r?\n$/, '').split(/\r?\n/) : [];
  const re = KEY(id);
  let applies = false;
  let target = -1; // last line of the best `[*.cs]` section
  let exact = -1;
  let secStart = -1;
  for (let i = 0; i < lines.length; i++) {
    const sec = SECTION.exec(lines[i]);
    if (sec) {
      applies = sectionAppliesToCs(sec[1].trim());
      secStart = applies && sec[1].trim() === '*.cs' ? i : secStart;
      if (applies && sec[1].trim() === '*.cs') exact = i;
      continue;
    }
    if (applies && re.test(lines[i])) {
      lines[i] = lines[i].replace(re, (_m, pre: string, _v: string, post: string) => `${pre}${sev}${post}`);
      return lines.join(eol) + (hadFinalEol ? eol : '');
    }
  }
  if (exact >= 0) {
    let end = exact + 1;
    while (end < lines.length && !SECTION.test(lines[end])) end++;
    target = end;
    while (target > exact + 1 && lines[target - 1].trim() === '') target--;
    lines.splice(target, 0, `dotnet_diagnostic.${id.toUpperCase()}.severity = ${sev}`);
  } else {
    if (lines.length && lines[lines.length - 1].trim() !== '') lines.push('');
    lines.push('[*.cs]', `dotnet_diagnostic.${id.toUpperCase()}.severity = ${sev}`);
  }
  return lines.join(eol) + eol;
}

/** Minimal line diff (LCS) for the confirmation preview: lines prefixed `+ ` / `- ` / `  ` (context trimmed to ±2 lines). */
export function diffPreview(before: string, after: string): string[] {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const all: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) all.push(`  ${a[i++]}`), j++;
    else if (dp[i + 1][j] >= dp[i][j + 1]) all.push(`- ${a[i++]}`);
    else all.push(`+ ${b[j++]}`);
  }
  while (i < n) all.push(`- ${a[i++]}`);
  while (j < m) all.push(`+ ${b[j++]}`);
  const keep = new Set<number>();
  all.forEach((l, k) => {
    if (l[0] === '+' || l[0] === '-') for (let d = -2; d <= 2; d++) keep.add(k + d);
  });
  const out: string[] = [];
  all.forEach((l, k) => {
    if (keep.has(k)) out.push(l);
    else if (out.length && out[out.length - 1] !== '…') out.push('…');
  });
  return out;
}
