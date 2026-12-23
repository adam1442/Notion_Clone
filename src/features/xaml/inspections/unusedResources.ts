/** W5: project-wide "unused resource" inspection (XAML references + C# FindResource strings). Never runs for Power Save / unready projects. */
import type { Range } from '../parser/types';
import type { ProjEnv, WpfProject } from '../project/core/project';
import type { ResEntry } from '../project/resources/resourceIndex';

const REF = /\{\s*(?:\w+:)?(?:Static|Dynamic)Resource\s+(?:ResourceKey\s*=\s*)?([^\s,}]+)/g;
const cache = new WeakMap<WpfProject, { version: number; used: Set<string> }>();

/** Keys referenced anywhere in the project (cached per project version). */
export function usedResourceKeys(p: WpfProject): Set<string> {
  const hit = cache.get(p);
  if (hit && hit.version === p.version) return hit.used;
  const used = new Set<string>();
  for (const path of p.xamlPaths()) scanText(p.xamlText(path) ?? '', used);
  for (const f of p.cs.allFiles()) for (const k of f.resKeys ?? []) used.add(k);
  cache.set(p, { version: p.version, used });
  return used;
}

function scanText(text: string, into: Set<string>): void {
  if (!text.includes('Resource')) return;
  REF.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = REF.exec(text))) into.add(m[1]);
}

export interface UnusedResource {
  key: string;
  entry: ResEntry;
  /** Marker range: the key value. */
  range: Range;
}

export function unusedResourcesIn(env: ProjEnv): UnusedResource[] {
  const { p } = env;
  if (!p.ready || !env.settings.unusedResources || env.settings.unusedResources === 'off') return [];
  const file = p.res.getFile(env.path);
  if (!file) return [];
  const used = new Set(usedResourceKeys(p));
  scanText(env.doc.text, used); // the live (possibly unsaved) text of this file
  const out: UnusedResource[] = [];
  for (const d of file.dicts) {
    for (const e of d.entries) {
      if (e.implicit || !e.key || e.key.startsWith('{')) continue;
      if (!used.has(e.key)) out.push({ key: e.key, entry: e, range: { start: e.keyStart, end: e.keyEnd } });
    }
  }
  return out;
}
