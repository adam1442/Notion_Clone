import type { Session } from '../host/protocol';
import { formatMB } from '../ui/kit/chartMath';

export interface QuotaSummary { usedBytes: number; quotaBytes: number; percent: number; tone: 'ok' | 'warn' | 'bad'; text: string }

/** Disk use of the listed sessions against the quota (UI display only; the host enforces the quota). */
export function quotaSummary(sessions: readonly Pick<Session, 'fileBytes'>[], quotaMB: number): QuotaSummary {
  const usedBytes = sessions.reduce((s, x) => s + (x.fileBytes || 0), 0);
  const quotaBytes = Math.max(1, quotaMB) * 1024 * 1024;
  const percent = Math.min(100, (usedBytes / quotaBytes) * 100);
  return { usedBytes, quotaBytes, percent, tone: percent >= 95 ? 'bad' : percent >= 80 ? 'warn' : 'ok', text: `${formatMB(usedBytes)} of ${formatMB(quotaBytes)} used` };
}

/** "Today 14:02" style label (local time); older dates show the day. */
export function sessionDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const same = d.toDateString() === now.toDateString();
  return same ? `Today ${hm}` : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${hm}`;
}
