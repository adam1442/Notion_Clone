import { getSetting } from '@/features/settings/api';
import { useDebug } from './state';

/** DAP `format` argument — only when the adapter declared `supportsValueFormattingOptions`. */
export function valueFormatArgs(): { format?: { hex: boolean } } {
  return getSetting<string>('debug.numberFormat') === 'hex' && useDebug.getState().capabilities.supportsValueFormattingOptions === true ? { format: { hex: true } } : {};
}
export function truncate(text: string): string {
  const max = getSetting<number>('debug.valueMaxLength');
  return text.length > max ? `${text.slice(0, max)}… (+${text.length - max} chars)` : text;
}
/** Friendlier wording for the failures people actually hit. */
export function explainError(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/access is denied|access denied|0x80070005|E_ACCESSDENIED|Operation not permitted/i.test(text)) return `${text}\nAccess denied: run the editor as Administrator to debug elevated processes.`;
  if (/0x80131c3d|already being debugged|0x80070057/i.test(text)) return `${text}\nThe process may already have a debugger attached, or is not a .NET (CoreCLR) process.`;
  return text;
}
export function parseEnv(list: readonly string[]): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of list) { const i = line.indexOf('='); if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1); }
  return env;
}
/** Adapter messages sometimes carry multi-line stack text; show the first line inline. */
export const firstLine = (text: string): string => text.split(/\r?\n/, 1)[0] ?? text;
const INTEGER = /^(?:s?byte|u?short|u?int|u?long|nint|nuint|System\.(?:S?Byte|U?Int(?:16|32|64)))$/i;
/**
 * Display text of a value. When hex is selected but the adapter has no value formatting support (netcoredbg ignores `format`),
 * plain integers are converted client-side for display only — copy/export keep the adapter's text.
 */
export function displayValue(value: string, type?: string): string {
  if (getSetting<string>('debug.numberFormat') === 'hex' && useDebug.getState().capabilities.supportsValueFormattingOptions !== true && type && INTEGER.test(type) && /^-?\d+$/.test(value)) {
    const n = BigInt(value); return n < 0n ? `-0x${(-n).toString(16)}` : `0x${n.toString(16)}`;
  }
  return truncate(value);
}
