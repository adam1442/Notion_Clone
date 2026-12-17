import type { Catalog } from '../catalog/catalog';
import type { CatalogType } from '../catalog/schema';
import type { WpfProject } from '../project/core/project';
import type { XamlNameInfo } from './types';

export interface MemberEntry {
  name: string;
  kind: 'property' | 'event' | 'field';
  /** Type text (property) or handler argument type (event). */
  type: string;
  owner: string;
  doc?: string;
}

export const MEMBERS_NOTE = 'members from XAML catalog (properties/events only) — build for full IntelliSense';

/** Properties and events of the element type and its base chain; empty for `unknown` types (no guessing). */
export function membersOfName(cat: Catalog, p: WpfProject, n: XamlNameInfo): MemberEntry[] {
  const out = new Map<string, MemberEntry>();
  const addCatalog = (t: CatalogType): void => {
    for (const [name, r] of cat.props(t)) if (!r.def.attached && !out.has(name)) out.set(name, { name, kind: 'property', type: r.def.type, owner: r.owner.name, doc: r.def.doc });
    for (const [name, r] of cat.events(t)) if (!out.has(name)) out.set(name, { name, kind: 'event', type: r.def.args, owner: r.owner.name, doc: r.def.doc });
  };
  if (n.kind === 'catalog' && n.catalogType) addCatalog(n.catalogType);
  else if (n.kind === 'local' && n.localFullName) {
    const info = p.cs.getType(n.localFullName);
    if (!info) return [];
    for (const mi of p.q.membersOf(info, { inherited: true })) {
      const m = mi.member;
      if (m.access === 'private' || m.isStatic || m.attached) continue;
      if (m.kind === 'property' || m.kind === 'field' || m.kind === 'event') out.set(m.name, { name: m.name, kind: m.kind, type: m.type, owner: mi.declaringName, doc: m.doc });
    }
    // A user control still has the catalog members of its framework base (UserControl, Window, …).
    for (const b of info.bases) {
      const t = cat.findType(b.replace(/<.*$/, '').split('.').pop() ?? b);
      if (t) {
        addCatalog(t);
        break;
      }
    }
  }
  return [...out.values()];
}
