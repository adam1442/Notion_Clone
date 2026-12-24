/**
 * Why a type used by a document has limited IntelliSense. Shown in the XAML status widget: one line per document, each
 * type once. Types that are simply misspelled are not listed (diagnostics report those).
 */
import type { Catalog } from '../catalog/catalog';
import { NS_BLEND, NS_MC, NS_PRESENTATION, NS_XAML, NS_XAML_2009 } from '../catalog/schema';
import { namespaceScope } from '../parser/queries';
import type { XamlDocument } from '../parser/types';
import type { WpfProject } from './core/project';
import { projectCatalog } from './core/projectCatalog';
import { xAttr } from './xutil';

export type LimitReason = 'not indexed yet' | 'not built' | 'unresolved base';
export interface LimitedType {
  name: string;
  reason: LimitReason;
  /** The missing base class, when the reason is `unresolved base` and its name is known. */
  base?: string;
}

const FRAMEWORK_URIS = new Set([NS_PRESENTATION, NS_XAML, NS_XAML_2009, NS_BLEND, NS_MC]);

export function limitedTypes(project: WpfProject, catalog: Catalog, doc: XamlDocument): LimitedType[] {
  const cat = projectCatalog(project, catalog);
  const out = new Map<string, LimitedType>();

  const checkBase = (name: string, type: ReturnType<Catalog['getType']>): void => {
    if (!type) return;
    const { types, complete } = cat.chain(type);
    if (complete) return;
    if (!project.ready) return void out.set(name, { name, reason: 'not indexed yet' });
    const base = types[types.length - 1].base?.replace(/^\?/, '');
    // a code-behind without any known XAML root is marked with its own name
    out.set(name, { name, reason: 'unresolved base', ...(base && base !== types[types.length - 1].name ? { base } : {}) });
  };

  const cls = doc.root ? xAttr(doc.root, 'Class')?.value : undefined;
  if (cls) {
    const simple = cls.slice(cls.lastIndexOf('.') + 1);
    const own = cat.findType(`cs:${cls}`);
    if (own) checkBase(simple, own);
    else if (!project.ready) out.set(simple, { name: simple, reason: 'not indexed yet' });
  }

  for (const el of doc.elements) {
    if (el.isPropertyElement) continue;
    const { prefix, local } = el.name;
    if (!local || out.has(local)) continue;
    const uri = namespaceScope(el).get(prefix);
    if (!uri || FRAMEWORK_URIS.has(uri) || /^clr-namespace:System(\.|;|$)/.test(uri)) continue;
    const nsId = cat.nsIdForUri(uri);
    const type = nsId ? (cat.getType(nsId, local) ?? cat.getType(nsId, `${local}Extension`)) : undefined;
    if (type) {
      checkBase(local, type);
      continue;
    }
    if (!project.ready) out.set(local, { name: local, reason: 'not indexed yet' });
    else {
      // a namespace with known types: the name is wrong, not unknown
      const known = nsId ? cat.typesIn(nsId).length > 0 : false;
      if (!known) out.set(local, { name: local, reason: 'not built' });
    }
  }
  return Array.from(out.values());
}

const describe = (t: LimitedType): string => `${t.name} (${t.reason}${t.base ? ` ${t.base}` : ''})`;

/** Status text and tooltip; empty strings when nothing is limited. */
export function limitedNote(types: LimitedType[]): { note: string; detail: string } {
  if (!types.length) return { note: '', detail: '' };
  return {
    note: `XAML: limited IntelliSense for ${describe(types[0])}${types.length > 1 ? ` +${types.length - 1}` : ''}`,
    detail: `Limited IntelliSense: ${types.map(describe).join(', ')}`,
  };
}
