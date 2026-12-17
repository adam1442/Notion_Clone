import { basename } from '@/platform/path';
import type { WpfProject } from '../../project/core/project';
import type { ResEntry } from '../../project/resources/resourceIndex';
import { parseWpfColor, type Rgba } from '../colors/model';

export interface ResNode {
  id: string;
  kind: 'group' | 'res';
  label: string;
  detail: string;
  entry?: ResEntry;
  children?: ResNode[];
  uses?: number;
  swatch?: Rgba;
}

export interface ModelOptions {
  query: string;
  /** '' = all types. */
  type: string;
  group: 'file' | 'type';
  unusedOnly: boolean;
}

export const DEFAULT_MODEL_OPTIONS: ModelOptions = { query: '', type: '', group: 'file', unusedOnly: false };

const REF = /\{\s*(?:[\w]+:)?(?:Static|Dynamic)Resource\s+(?:ResourceKey\s*=\s*)?([^\s}]+?)\s*\}/g;

export interface Usage {
  counts: Map<string, number>;
  /** key → [file, offset][] (first 200). */
  sites: Map<string, { file: string; offset: number }[]>;
}

/** Counts `{StaticResource K}` / `{DynamicResource K}` references over every XAML text of the project (one pass, text only). */
export function scanUsages(p: WpfProject): Usage {
  const counts = new Map<string, number>();
  const sites = new Map<string, { file: string; offset: number }[]>();
  for (const path of p.xamlPaths()) {
    const text = p.xamlText(path);
    if (!text) continue;
    for (const m of text.matchAll(REF)) {
      const k = m[1];
      counts.set(k, (counts.get(k) ?? 0) + 1);
      const list = sites.get(k) ?? [];
      if (list.length < 200) list.push({ file: path, offset: m.index ?? 0 });
      sites.set(k, list);
    }
  }
  return { counts, sites };
}

function swatchOf(preview: string): Rgba | undefined {
  const hex = /#[0-9A-Fa-f]{3,8}\b/.exec(preview)?.[0];
  if (hex) return parseWpfColor(hex)?.rgba;
  for (const w of preview.match(/[A-Za-z]{3,}/g) ?? []) {
    const c = parseWpfColor(w);
    if (c) return c.rgba;
  }
  return undefined;
}

const sortKey = (n: ResNode): string => n.label.toLowerCase();

export function buildModel(p: WpfProject, usage: Usage, o: ModelOptions): { roots: ResNode[]; types: string[]; total: number; unused: number } {
  const q = o.query.trim().toLowerCase();
  const typeSet = new Set<string>();
  const byGroup = new Map<string, ResNode[]>();
  let total = 0;
  let unused = 0;
  for (const f of p.res.allFiles()) {
    for (const d of f.dicts) {
      for (const e of d.entries) {
        total++;
        typeSet.add(e.typeName);
        const uses = e.implicit ? undefined : usage.counts.get(e.key) ?? 0;
        if (uses === 0) unused++;
        if (o.type && e.typeName !== o.type) continue;
        if (o.unusedOnly && uses !== 0) continue;
        const label = e.implicit ? `(${e.targetType || e.dataType || e.typeName})` : e.key;
        if (q && !label.toLowerCase().includes(q) && !e.typeName.toLowerCase().includes(q) && !e.preview.toLowerCase().includes(q)) continue;
        const group = o.group === 'file' ? basename(f.path) : e.typeName;
        const node: ResNode = { id: `${f.path}|${e.id}|${e.elStart}`, kind: 'res', label, detail: o.group === 'file' ? e.typeName : basename(f.path), entry: e, uses, swatch: swatchOf(e.preview) };
        byGroup.set(group, [...(byGroup.get(group) ?? []), node]);
      }
    }
  }
  const roots: ResNode[] = [...byGroup.entries()]
    .map(([name, children]): ResNode => ({ id: `g:${o.group}:${name}`, kind: 'group', label: name, detail: `${children.length}`, children: children.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1)) }))
    .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
  return { roots, types: [...typeSet].sort(), total, unused };
}
