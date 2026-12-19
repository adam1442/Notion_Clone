import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import { entryByN, findResponseFor, type DapEntry } from './dapLog';

export const stamp = (t: number): string => { const d = new Date(t); return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}`; };
export const arrow = (e: DapEntry): string => e.dir === 'out' ? '→' : e.dir === 'in' ? '←' : '•';

/** Parsed JSON when possible (truncated / non-JSON entries stay text). */
export function parseEntry(e: DapEntry): { ok: true; value: unknown } | { ok: false; text: string } {
  if (e.truncated || e.kind === 'stderr' || e.kind === 'error') return { ok: false, text: e.text };
  try { return { ok: true, value: JSON.parse(e.text) as unknown }; } catch { return { ok: false, text: e.text }; }
}
export function prettyText(e: DapEntry): string { const p = parseEntry(e); return p.ok ? JSON.stringify(p.value, null, 2) : p.text; }

export function entryRecord(e: DapEntry): Record<string, unknown> {
  const p = parseEntry(e);
  return { n: e.n, time: new Date(e.t).toISOString(), session: e.session, direction: e.dir === 'out' ? 'client→adapter' : e.dir === 'in' ? 'adapter→client' : 'local', kind: e.kind, seq: e.seq, name: e.name, success: e.success, latencyMs: e.latencyMs, truncated: e.truncated || undefined, message: p.ok ? p.value : p.text };
}
export const toJsonl = (list: readonly DapEntry[]): string => list.map((e) => JSON.stringify(entryRecord(e))).join('\n');

export async function copyEntry(e: DapEntry): Promise<void> { await writeClipboard(prettyText(e)); }
/** Request + its response (either one may be selected). */
export async function copyPair(e: DapEntry): Promise<void> {
  const req = e.kind === 'response' ? (e.reqN ? entryByN(e.reqN) : undefined) : e;
  const res = e.kind === 'response' ? e : findResponseFor(e.n);
  const parts = [req && `// ${arrow(req)} request #${req.seq ?? '?'} ${req.name}\n${prettyText(req)}`, res && `// ${arrow(res)} response ${res.name}${res.latencyMs !== undefined ? ` (${res.latencyMs} ms)` : ''}\n${prettyText(res)}`].filter(Boolean);
  await writeClipboard(parts.join('\n\n') || prettyText(e));
}
export async function exportJsonl(list: readonly DapEntry[]): Promise<void> {
  if (!list.length) { notify({ kind: 'info', title: 'Nothing to export' }); return; }
  try {
    const path = await platform().dialog.saveAs({ defaultPath: 'dap-log.jsonl' }); if (!path) return;
    await platform().fs.writeBytes(path, new TextEncoder().encode(`${toJsonl(list)}\n`));
    notify({ kind: 'info', title: 'Protocol log exported', message: `${list.length} messages → ${path}` });
  } catch (err) { notify({ kind: 'error', title: 'Export failed', message: err instanceof Error ? err.message : String(err) }); }
}
