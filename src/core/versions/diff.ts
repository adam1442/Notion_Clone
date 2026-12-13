import { isDocNode, type DocNode } from '../editor/docTypes';

/**
 * Block-level diff between two versions of a page. Top-level blocks are the unit: it matches how users
 * think ("this paragraph changed", "this table was added") and keeps the result small enough to render
 * as a list. Pure and DOM-free.
 */
export interface BlockSummary {
  type: string;
  text: string;
  /** Canonical JSON: two blocks are "the same" iff their signatures are equal. */
  sig: string;
}

export type DiffStatus = 'same' | 'added' | 'removed' | 'changed';

export interface BlockDiffEntry {
  status: DiffStatus;
  before: BlockSummary | null;
  after: BlockSummary | null;
}

export interface DiffStats {
  added: number;
  removed: number;
  changed: number;
}

const ATOM_TEXT_ATTR: Readonly<Record<string, string>> = {
  pageMention: 'label',
  dateMention: 'date',
  mathInline: 'latex',
  mathBlock: 'latex',
  mermaid: 'source',
  bookmark: 'url',
  image: 'alt',
};

export function textOf(node: DocNode, skip?: ReadonlySet<string>): string {
  if (typeof node.text === 'string') return node.text;
  if (skip?.has(node.type)) return '';
  const attr = ATOM_TEXT_ATTR[node.type];
  if (attr) {
    const value = node.attrs?.[attr];
    if (typeof value === 'string' && value !== '') return value;
  }
  if (!node.content) return '';
  const inline = node.content.every((child) => child.text !== undefined || ATOM_TEXT_ATTR[child.type] !== undefined);
  return node.content
    .map((child) => textOf(child, skip))
    .filter((part) => part !== '')
    .join(inline ? '' : '\n');
}

/** Plain text for titles: date mentions are structure, not words. */
export const WITHOUT_DATES: ReadonlySet<string> = new Set(['dateMention']);

export function summarizeBlocks(doc: unknown): BlockSummary[] {
  if (!isDocNode(doc)) return [];
  return (doc.content ?? []).map((node) => ({
    type: node.type,
    text: textOf(node),
    sig: JSON.stringify(node),
  }));
}

const similarity = (a: string, b: string): number => {
  const left = new Set(a.toLowerCase().split(/\s+/).filter(Boolean));
  const right = new Set(b.toLowerCase().split(/\s+/).filter(Boolean));
  if (left.size === 0 && right.size === 0) return 1;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
};

const compatible = (a: BlockSummary, b: BlockSummary): boolean =>
  a.type === b.type || similarity(a.text, b.text) >= 0.4;

/** Cap for the quadratic LCS table; beyond it the unmatched middle is reported as replaced wholesale. */
const MAX_CELLS = 4_000_000;

function lcsMatches(a: readonly BlockSummary[], b: readonly BlockSummary[]): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0 || n * m > MAX_CELLS) return [];
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        a[i]?.sig === b[j]?.sig
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
    }
  }
  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i]?.sig === b[j]?.sig) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) i += 1;
    else j += 1;
  }
  return pairs;
}

/** Turns one gap (blocks only in `before`, blocks only in `after`) into changed/removed/added entries. */
function resolveGap(removed: BlockSummary[], added: BlockSummary[]): BlockDiffEntry[] {
  const out: BlockDiffEntry[] = [];
  const usedAdded = new Set<number>();
  const leftovers: BlockDiffEntry[] = [];
  removed.forEach((before, i) => {
    const after = added[i];
    if (after && compatible(before, after)) {
      usedAdded.add(i);
      out.push({ status: 'changed', before, after });
    } else leftovers.push({ status: 'removed', before, after: null });
  });
  added.forEach((after, i) => {
    if (!usedAdded.has(i)) leftovers.push({ status: 'added', before: null, after });
  });
  return [...out, ...leftovers];
}

export function diffBlocks(before: readonly BlockSummary[], after: readonly BlockSummary[]): BlockDiffEntry[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start]?.sig === after[start]?.sig) start += 1;
  let endB = before.length;
  let endA = after.length;
  while (endB > start && endA > start && before[endB - 1]?.sig === after[endA - 1]?.sig) {
    endB -= 1;
    endA -= 1;
  }
  const midB = before.slice(start, endB);
  const midA = after.slice(start, endA);
  const entries: BlockDiffEntry[] = before
    .slice(0, start)
    .map((b) => ({ status: 'same' as const, before: b, after: b }));

  const pairs = lcsMatches(midB, midA);
  let i = 0;
  let j = 0;
  const flush = (toI: number, toJ: number): void => {
    entries.push(...resolveGap(midB.slice(i, toI), midA.slice(j, toJ)));
  };
  for (const [pi, pj] of pairs) {
    flush(pi, pj);
    const block = midB[pi];
    if (block) entries.push({ status: 'same', before: block, after: block });
    i = pi + 1;
    j = pj + 1;
  }
  flush(midB.length, midA.length);

  for (const b of before.slice(endB)) entries.push({ status: 'same', before: b, after: b });
  return entries;
}

export function diffDocs(before: unknown, after: unknown): BlockDiffEntry[] {
  return diffBlocks(summarizeBlocks(before), summarizeBlocks(after));
}

export function diffStats(entries: readonly BlockDiffEntry[]): DiffStats {
  const stats: DiffStats = { added: 0, removed: 0, changed: 0 };
  for (const entry of entries) {
    if (entry.status === 'added') stats.added += 1;
    else if (entry.status === 'removed') stats.removed += 1;
    else if (entry.status === 'changed') stats.changed += 1;
  }
  return stats;
}
