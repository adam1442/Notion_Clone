import type { WpfProject } from './project';

const cache = new WeakMap<WpfProject, { version: number; roots: Map<string, string> }>();
const X_CLASS = /x:Class\s*=\s*"([^"]+)"/;

/** Root element name of the XAML file whose `x:Class` is `fullName` (unprefixed, i.e. framework, roots only). */
export function rootElement(project: WpfProject, fullName: string): string | undefined {
  let hit = cache.get(project);
  if (hit?.version !== project.version) {
    hit = { version: project.version, roots: new Map() };
    for (const path of project.xamlPaths()) {
      const text = project.xamlText(path) ?? '';
      const m = X_CLASS.exec(text);
      const root = m && /^<([A-Za-z_]\w*)[\s/>]/.exec(text.slice(text.lastIndexOf('<', m.index)))?.[1];
      if (m && root) hit.roots.set(m[1], root);
    }
    cache.set(project, hit);
  }
  return hit.roots.get(fullName);
}
