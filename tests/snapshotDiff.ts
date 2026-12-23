import type { RegistrySnapshot } from './registrySnapshot';

type Row = Record<string, unknown>;

/** Key that identifies one entry of a registry section (settings use `key`, pages use their path). */
const rowKey = (row: unknown): string => {
  if (typeof row === 'string') return row;
  const r = row as Row;
  if (typeof r.id === 'string') return r.id;
  if (typeof r.key === 'string') return r.key;
  if (Array.isArray(r.path)) return (r.path as string[]).join('/');
  return JSON.stringify(row);
};

export interface SnapshotDiff {
  added: string[];
  removed: string[];
  changed: string[];
}

/** Concise diff (section:key) instead of a 300 kB object dump when an assertion fails. */
export function diffSnapshots(before: RegistrySnapshot, after: RegistrySnapshot): SnapshotDiff {
  const out: SnapshotDiff = { added: [], removed: [], changed: [] };
  for (const section of Object.keys(before) as (keyof RegistrySnapshot)[]) {
    const a = before[section];
    const b = after[section];
    if (Array.isArray(a) && Array.isArray(b)) {
      const mapA = new Map(a.map((row) => [rowKey(row), JSON.stringify(row)]));
      const mapB = new Map(b.map((row) => [rowKey(row), JSON.stringify(row)]));
      for (const [k, v] of mapB) {
        if (!mapA.has(k)) out.added.push(`${section}:${k}`);
        else if (mapA.get(k) !== v) out.changed.push(`${section}:${k}`);
      }
      for (const k of mapA.keys()) if (!mapB.has(k)) out.removed.push(`${section}:${k}`);
      const orderA = a.map(rowKey).filter((k) => mapB.has(k)).join('|');
      const orderB = b.map(rowKey).filter((k) => mapA.has(k)).join('|');
      if (orderA !== orderB) out.changed.push(`${section}:<order>`);
    } else if (JSON.stringify(a) !== JSON.stringify(b)) {
      out.changed.push(`${section}`);
    }
  }
  return out;
}

export const isEmptyDiff = (d: SnapshotDiff): boolean => !d.added.length && !d.removed.length && !d.changed.length;
