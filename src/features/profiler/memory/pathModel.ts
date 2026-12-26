/** Retention path → what the viewer draws. Pure; the strings of the simple mode come from the host (`friendlySteps`). */
import type { PathGroup, PathHop, RootKind } from '../host/protocol';
import { splitType, formatBytes, spaced } from './memLogic';

export const ROOT_ICON: Record<RootKind, string> = { static: '🏛', threadStatic: '🧵', stack: '📚', strongHandle: '🔗', pinnedHandle: '📌', finalizer: '🗑', other: '❔' };
export const ROOT_NAME: Record<RootKind, string> = {
  static: 'Static field', threadStatic: 'Thread-static field', stack: 'Local variable', strongHandle: 'Strong handle', pinnedHandle: 'Pinned handle', finalizer: 'Finalizer queue', other: 'Other root',
};

export type ChainNode =
  | { kind: 'root'; key: string; rootKind: RootKind; title: string; detail: string }
  | { kind: 'hop'; key: string; hop: PathHop; link: string | null; name: string; namespace: string; size: string; keeps: string | null; repeat: number; last: boolean }
  | { kind: 'collapsed'; key: string; hidden: number; text: string };

/** Internals of the collection classes: entry arrays, nodes, buckets. A beginner does not need each one. */
export const isCollectionInternal = (type: string): boolean =>
  /^System\.Collections\./.test(type) && (/\[\]$/.test(type) || /\+(Entry|Node|Slot)/.test(type) || /Bucket/.test(type)) || /^System\.Collections\.Generic\.(List|HashSet|Dictionary|Queue|Stack|LinkedList)/.test(type) && /\[\]$/.test(type);

/** Builds the chain. In simple mode every run of 3 or more collection internals is folded into one "inside the collection" card. */
export function buildChain(group: PathGroup, advanced: boolean, collapseMin = 3): ChainNode[] {
  const nodes: ChainNode[] = [{ kind: 'root', key: 'root', rootKind: group.rootKind, title: ROOT_NAME[group.rootKind], detail: group.root }];
  const hops = group.hops;
  let i = 0;
  while (i < hops.length) {
    if (!advanced && isCollectionInternal(hops[i]!.type)) {
      let j = i;
      while (j < hops.length - 1 && isCollectionInternal(hops[j]!.type)) j++;
      // j is the first non-internal hop (or the last hop); the run is [i, j)
      const run = j - i;
      if (run >= collapseMin) {
        nodes.push(hopNode(hops[i]!, false));
        nodes.push({ kind: 'collapsed', key: `c${i}`, hidden: run - 1, text: `${run - 1} inner step${run - 1 === 1 ? '' : 's'} inside the collection` });
        i = j;
        continue;
      }
    }
    nodes.push(hopNode(hops[i]!, i === hops.length - 1));
    i++;
  }
  return nodes;
}

function hopNode(h: PathHop, last: boolean): ChainNode {
  const { namespace, name } = splitType(h.type);
  return {
    kind: 'hop', key: `h${h.objectIndex}`, hop: h, link: h.field ? `.${h.field}` : h.index !== null ? `[${h.index}]` : null, name, namespace,
    size: formatBytes(h.shallowBytes), keeps: h.retainedBytes === null ? null : formatBytes(h.retainedBytes), repeat: h.repeat, last,
  };
}

/** Tabs: the shortest path first, then the one that holds the most objects. */
export function orderGroups(groups: readonly PathGroup[]): PathGroup[] {
  return [...groups].sort((a, b) => a.hops.length - b.hops.length || b.count - a.count);
}

export const tabLabel = (g: PathGroup, i: number): string => `Path ${i + 1} · ${spaced(g.count)} ${g.count === 1 ? 'object' : 'objects'}`;

/** Plain text of one path for the clipboard. */
export function pathToText(type: string, g: PathGroup): string {
  const lines = [`Why is ${type} still alive?`, `Root: ${ROOT_NAME[g.rootKind]} — ${g.root}`];
  g.hops.forEach((h, i) => {
    const link = h.field ? `.${h.field}` : h.index !== null ? `[${h.index}]` : '';
    lines.push(`${'  '.repeat(i + 1)}→ ${h.type}${link ? ` (${link})` : ''}${h.repeat > 1 ? ` ×${h.repeat}` : ''}`);
  });
  if (g.friendlySteps.length) lines.push('', ...g.friendlySteps.map((s, i) => `${i + 1}. ${s}`));
  return lines.join('\n');
}

/** What to search for when the user wants the code: the type (and the first field name of a hop that links to it). */
export function codeTargets(g: PathGroup): { type: string; field: string | null }[] {
  const out: { type: string; field: string | null }[] = [];
  const seen = new Set<string>();
  g.hops.forEach((h, i) => {
    const prev = i === 0 ? null : g.hops[i - 1]!;
    if (!h.field || !prev) return;
    const t = splitType(prev.type).name.replace(/[<`[].*$/, '');
    const k = `${t}.${h.field}`;
    if (t && !seen.has(k)) { seen.add(k); out.push({ type: t, field: h.field }); }
  });
  const last = g.hops[g.hops.length - 1];
  if (last) { const t = splitType(last.type).name.replace(/[<`[].*$/, ''); if (t && !seen.has(`${t}.`)) out.push({ type: t, field: null }); }
  return out;
}

/** Regex (C#) that finds the declaration of a type or a field in source text. */
export function declarationPattern(type: string, field: string | null): string {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return field ? `\\b${esc(field)}\\b\\s*(=|;|\\{|,)` : `\\b(class|struct|record|interface|enum)\\s+${esc(type)}\\b`;
}
