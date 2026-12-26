import { STRINGS } from '../strings';
import type { HeapDiffRow } from '../host/protocol';

const UNITS = ['B', 'KB', 'MB', 'GB'];

/** 1 KB = 1024 B; at most one decimal. */
export function formatBytes(bytes: number): string {
  let value = Math.abs(bytes);
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${Number(value.toFixed(value < 100 ? 1 : 0))} ${UNITS[unit]}`;
}

/** Thousands separated by a space, independent of the OS locale. */
const formatCount = (n: number) => String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** "`LeakItem` grew by 1 000 objects (+46.9 KB)". */
export function diffHeadline(row: HeapDiffRow): string {
  const count = STRINGS.heap.objects(formatCount(row.deltaCount), Math.abs(row.deltaCount) === 1);
  const bytes = `${row.deltaBytes < 0 ? '−' : '+'}${formatBytes(row.deltaBytes)}`;
  if (row.countA === 0 && row.countB > 0) return STRINGS.heap.appeared(row.type, count, bytes);
  if (row.deltaCount > 0) return STRINGS.heap.grew(row.type, count, bytes);
  if (row.deltaCount < 0) return STRINGS.heap.shrank(row.type, count, bytes);
  return STRINGS.heap.resized(row.type, bytes);
}

/** The `max` most interesting growth rows: your own types first, then by added bytes. */
export function diffHeadlines(rows: readonly HeapDiffRow[], max = 5): string[] {
  return rows
    .filter((r) => r.deltaBytes > 0)
    .sort((a, b) => Number(b.isUserType) - Number(a.isUserType) || b.deltaBytes - a.deltaBytes)
    .slice(0, max)
    .map(diffHeadline);
}
