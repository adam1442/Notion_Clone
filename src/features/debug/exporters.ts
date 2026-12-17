import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import { DebugSession } from './session';
import { useDebug, type Variable } from './state';

function scalar(v: string): unknown {
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v)) return Number(v);
  if (v === 'true' || v === 'false') return v === 'true';
  if (v === 'null') return null;
  if (v.startsWith('"')) { try { return JSON.parse(v); } catch { return v.replace(/^"|"$/g, ''); } }
  return v;
}
async function toJson(value: string, ref: number, depth: number, budget: { n: number }): Promise<unknown> {
  if (!ref || depth > 3 || budget.n <= 0) return scalar(value);
  const kids = await DebugSession.fetchChildren(ref);
  if (kids.length > 0 && kids.every((k, i) => k.name === `[${i}]`)) {
    const out: unknown[] = [];
    for (const k of kids.slice(0, 100)) { budget.n--; out.push(await toJson(k.value, k.variablesReference, depth + 1, budget)); }
    return out;
  }
  const obj: Record<string, unknown> = {};
  for (const k of kids) { if (budget.n-- <= 0) break; if (k.name.startsWith('[') || /members|raw view/i.test(k.name)) continue; obj[k.name] = await toJson(k.value, k.variablesReference, depth + 1, budget); }
  return obj;
}
/** Best-effort JSON: depth ≤ 3, ≤ 200 values, types are not reflected. Labelled as such in the menu. */
export async function copyAsJson(value: string, ref: number): Promise<void> {
  try { await writeClipboard(JSON.stringify(await toJson(value, ref, 0, { n: 200 }), null, 2)); notify({ kind: 'info', title: 'Copied as JSON (best-effort)', timeoutMs: 2500 }); }
  catch (e) { notify({ kind: 'error', title: 'Copy as JSON failed', message: e instanceof Error ? e.message : String(e) }); }
}
export function stackText(): string {
  return useDebug.getState().frames.map((f) => `   at ${f.name}${f.source?.path ? ` in ${f.source.path}:line ${f.line}` : ' (no source)'}`).join('\n');
}
export async function copyStackTrace(): Promise<void> { const t = stackText(); if (t) await writeClipboard(t); }

async function dump(vars: Variable[], indent: string, depth: number, lines: string[]): Promise<void> {
  for (const v of vars.slice(0, 200)) {
    lines.push(`${indent}${v.name} = ${v.value}${v.type ? `  (${v.type})` : ''}`);
    if (v.variablesReference && depth < 2) await dump(await DebugSession.fetchChildren(v.variablesReference), `${indent}  `, depth + 1, lines);
  }
}
/** Plain-text export of all scopes of the selected frame (children to depth 2). */
export async function exportVariablesText(): Promise<void> {
  const lines: string[] = [];
  for (const s of useDebug.getState().scopes) { lines.push(`[${s.name}]`); await dump(await DebugSession.fetchChildren(s.variablesReference), '  ', 0, lines); }
  if (lines.length) { await writeClipboard(lines.join('\n')); notify({ kind: 'info', title: 'Variables copied to clipboard', timeoutMs: 2500 }); }
}
export async function copyExceptionDetails(): Promise<void> {
  const e = useDebug.getState().exception; if (!e) return;
  await writeClipboard([e.typeName ?? e.exceptionId, e.message ?? e.description ?? '', e.inner ? `Inner: ${e.inner}` : '', e.stackTrace ?? stackText()].filter(Boolean).join('\n'));
}
