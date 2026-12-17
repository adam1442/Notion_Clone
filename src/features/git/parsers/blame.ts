import type { BlameLine } from '../types';

interface Meta {
  author: string;
  time: number;
  summary: string;
}

const HEADER = /^([0-9a-f]{40}) (\d+) (\d+)(?: (\d+))?$/;

/**
 * Parses `git blame --porcelain` and `--incremental` output (same grammar; porcelain adds `\t<content>` lines).
 * Returns lines indexed by final line number (1-based; index 0 unused).
 */
export function parseBlame(out: string): BlameLine[] {
  const metas = new Map<string, Meta>();
  const lines: BlameLine[] = [];
  const raw = out.split('\n');
  let cur: string | null = null;
  let pending: { hash: string; start: number; count: number } | null = null;
  const flush = (): void => {
    if (!pending) return;
    const m = metas.get(pending.hash);
    for (let k = 0; k < pending.count; k++) {
      const n = pending.start + k;
      lines[n] = { line: n, hash: pending.hash, author: m?.author ?? '', time: m?.time ?? 0, summary: m?.summary ?? '' };
    }
    pending = null;
  };
  for (const l of raw) {
    if (l.startsWith('\t')) continue; // content line (porcelain)
    const h = HEADER.exec(l);
    if (h) {
      flush();
      cur = h[1] ?? null;
      const count = h[4] ? Number(h[4]) : 1;
      pending = { hash: cur ?? '', start: Number(h[3]), count };
      if (cur && !metas.has(cur)) metas.set(cur, { author: '', time: 0, summary: '' });
      continue;
    }
    if (!cur) continue;
    const m = metas.get(cur);
    if (!m) continue;
    if (l.startsWith('author ')) m.author = l.slice(7);
    else if (l.startsWith('author-time ')) m.time = Number(l.slice(12)) || 0;
    else if (l.startsWith('summary ')) m.summary = l.slice(8);
  }
  flush();
  return lines;
}
