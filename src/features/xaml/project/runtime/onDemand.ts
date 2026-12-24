/**
 * Power Save Mode has no background indexing. Instead, the types a XAML document actually references are read on demand:
 * found by file name (`Foo.cs`, `Foo.xaml`, `Foo.xaml.cs`, `Foo.*.cs`), followed to their base classes and property
 * types, within a small budget. A name is looked up once, so editing without new references reads nothing.
 */
import { NS_BLEND, NS_MC, NS_PRESENTATION, NS_XAML, NS_XAML_2009, NS_XML } from '../../catalog/schema';
import { namespaceScope } from '../../parser/queries';
import type { XamlDocument } from '../../parser/types';
import type { CsType } from '../csindex/types';
import type { WpfProject } from '../core/project';
import { xAttr } from '../xutil';

/** Files read for one request. */
export const MAX_FILES_PER_REQUEST = 32;
/** Files read for one project (a project this large should not rely on on-demand reading). */
export const MAX_FILES_PER_PROJECT = 200;

const FRAMEWORK_URIS = new Set([NS_PRESENTATION, NS_XAML, NS_XAML_2009, NS_BLEND, NS_MC, NS_XML]);
/** Where `[assembly: XmlnsDefinition]` is conventionally written. */
const ASSEMBLY_INFO = 'AssemblyInfo';
const PREFIXED = /(?<![\w.:-])([A-Za-z_]\w*):([A-Za-z_]\w*)/g;
const WORD = /[A-Za-z_]\w*/g;

/** Simple names of the non-framework types `doc` refers to. */
export function referencedTypeNames(doc: XamlDocument): Set<string> {
  const out = new Set<string>();
  const add = (uri: string | undefined, name: string): void => {
    if (!uri || FRAMEWORK_URIS.has(uri) || !name) return;
    // a custom URI can only be mapped by an [XmlnsDefinition]
    if (!uri.startsWith('clr-namespace:')) out.add(ASSEMBLY_INFO);
    else if (/^clr-namespace:System(\.|;|$)/.test(uri)) return;
    out.add(name.split('.')[0]);
  };
  for (const el of doc.elements) {
    const scope = namespaceScope(el);
    add(scope.get(el.name.prefix), el.isPropertyElement ? (el.ownerName ?? '') : el.name.local);
    for (const a of el.attributes) {
      if (a.isNamespaceDecl) continue;
      if (a.name.prefix && a.name.local.includes('.')) add(scope.get(a.name.prefix), a.name.local);
      if (a.value.includes(':')) for (const m of a.value.matchAll(PREFIXED)) add(scope.get(m[1]), m[2]);
    }
  }
  const cls = doc.root ? xAttr(doc.root, 'Class')?.value : undefined;
  if (cls) out.add(cls.slice(cls.lastIndexOf('.') + 1));
  return out;
}

export interface OnDemandDeps {
  /** Absolute paths of the project's `.cs` / `.xaml` files (build output excluded). */
  files(): string[];
  read(path: string): Promise<string | undefined>;
  /** Stores a file in the project (index or XAML texts). */
  store(path: string, text: string): void;
}

export interface OnDemandIndexer {
  /** Reads what `doc` needs and was not looked up before; resolves to the number of files read. */
  index(doc: XamlDocument): Promise<number>;
}

const baseName = (path: string): string => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

export function createOnDemandIndexer(p: WpfProject, deps: OnDemandDeps): OnDemandIndexer {
  const tried = new Set<string>();
  let total = 0;
  let chain: Promise<unknown> = Promise.resolve();

  async function run(names: string[]): Promise<number> {
    const byStem = new Map<string, string[]>();
    for (const path of deps.files()) {
      const file = baseName(path);
      if (!/\.(cs|xaml)$/i.test(file) || /\.g(\.i)?\.cs$/i.test(file)) continue;
      const stem = file.slice(0, file.indexOf('.')).toLowerCase();
      const list = byStem.get(stem);
      if (list) list.push(path);
      else byStem.set(stem, [path]);
    }
    if (!byStem.size) return 0; // the file index is not there yet: do not remember these names
    let read = 0;
    /** `direct`: referenced by the document, so the types of its members matter too (enums, converters). */
    const queue = names.map((name) => ({ name, direct: true }));
    for (let i = 0; i < queue.length; i++) {
      const { name, direct } = queue[i];
      if (tried.has(name)) continue;
      const paths = byStem.get(name.toLowerCase()) ?? [];
      const fresh = paths.filter((f) => !(f.toLowerCase().endsWith('.xaml') ? p.hasXaml(f) : p.cs.hasFile(f)));
      if (read + fresh.length > MAX_FILES_PER_REQUEST || total + fresh.length > MAX_FILES_PER_PROJECT) continue;
      tried.add(name);
      for (const f of fresh) {
        const text = await deps.read(f);
        read++;
        total++;
        if (text !== undefined) deps.store(f, text);
      }
      for (const f of paths) {
        const types: CsType[] = p.cs.fileInfo(f)?.types ?? [];
        for (const t of types) {
          if (t.name !== name) continue;
          for (const b of t.bases) for (const w of b.match(WORD) ?? []) queue.push({ name: w, direct: false });
          if (direct) for (const m of t.members) if (m.kind === 'property' && m.access === 'public') for (const w of m.type.match(WORD) ?? []) queue.push({ name: w, direct: false });
        }
        // a XAML root may be a custom base class
        const root = f.toLowerCase().endsWith('.xaml') ? p.xamlDoc(f)?.root : undefined;
        if (root && root.name.prefix) queue.push({ name: root.name.local, direct: false });
      }
    }
    return read;
  }

  return {
    index(doc) {
      const names = Array.from(referencedTypeNames(doc)).filter((n) => !tried.has(n));
      if (!names.length) return Promise.resolve(0);
      const next = chain.then(() => run(names));
      chain = next.catch(() => undefined);
      return next;
    },
  };
}
