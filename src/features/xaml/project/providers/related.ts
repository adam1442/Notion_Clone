import type { XamlDocument } from '../../parser/types';
import { basename } from '@/platform/path';
import { dataContextAt } from '../core/dataContext';
import type { ProjEnv, WpfProject } from '../core/project';
import { elementXType, resolveXType } from '../core/xtypes';
import type { TypeInfo } from '../csindex/types';
import { fkey } from '../resources/resourceIndex';
import { parseTypeRef } from '../xutil';
import { fileEnv } from './references';

export type RelatedKind = 'codeBehind' | 'viewModel' | 'dictionary' | 'view' | 'xaml';

export interface RelatedTarget {
  kind: RelatedKind;
  label: string;
  path: string;
  offset: number;
}

/** XAML → code-behind, inferred view model, merged resource dictionaries. */
export function relatedFromXaml(env: ProjEnv): RelatedTarget[] {
  const out: RelatedTarget[] = [];
  const cls = env.p.classOf(env.doc);
  if (cls) {
    const parts = cls.parts.filter((p) => !/\.g(?:\.i)?\.cs$/i.test(p.file));
    for (const part of parts) out.push({ kind: 'codeBehind', label: `Code-behind · ${basename(part.file)}`, path: part.file, offset: part.nameStart });
  } else if (env.p.cs.hasFile(`${env.path}.cs`)) out.push({ kind: 'codeBehind', label: `Code-behind · ${basename(env.path)}.cs`, path: `${env.path}.cs`, offset: 0 });
  if (env.doc.root) {
    const dc = dataContextAt(env, env.doc.root);
    if (dc.bt?.kind === 'cs' && dc.bt.ty.info) {
      const info = dc.bt.ty.info;
      out.push({ kind: 'viewModel', label: `View model · ${info.name}`, path: info.primary.file, offset: info.primary.nameStart });
    }
  }
  const live = env.p.res.scanLive(env.path, env.doc);
  const seen = new Set<string>();
  for (const d of live.dicts) {
    for (const m of d.merged) {
      if (m.inline) continue;
      const r = env.p.res.resolveSource(m.source, env.path, env.p.env());
      if (r.file && !seen.has(fkey(r.file.path))) {
        seen.add(fkey(r.file.path));
        out.push({ kind: 'dictionary', label: `Resource dictionary · ${basename(r.file.path)}`, path: r.file.path, offset: 0 });
      }
    }
  }
  return out;
}

function viewsUsing(env: ProjEnv, info: TypeInfo): string[] {
  const out = new Set<string>();
  for (const path of env.p.xamlPaths()) {
    const text = env.p.xamlText(path);
    if (!text || !text.includes(info.name)) continue;
    const e = fileEnv(env, path);
    if (!e) continue;
    for (const el of e.doc.elements) {
      for (const a of el.attributes) {
        const isDc = (a.name.local === 'DataContext' && a.name.prefix === 'd') || a.name.full === 'DataType' || a.name.full === 'x:DataType';
        if (!isDc || !a.value.includes(info.name)) continue;
        const m = /(?:Type\s*=\s*|DesignInstance\s+|x:Type\s+|^)(?:\{[^}]*?)?(?:([\w.]+):)?([\w.]+)\s*[,}]?/.exec(a.value.replace(/^\{\s*(?:d:)?DesignInstance\s+/, ''));
        const r = parseTypeRef(m ? `${m[1] ? `${m[1]}:` : ''}${m[2]}` : a.value);
        const x = r ? resolveXType(e, el, r.prefix, r.name) : undefined;
        if (x?.kind === 'cs' && x.info.fullName === info.fullName) out.add(path);
      }
      if (el.isPropertyElement && el.propName === 'DataContext') {
        for (const c of el.children) {
          const x = elementXType(e, c);
          if (x?.kind === 'cs' && x.info.fullName === info.fullName) out.add(path);
        }
      }
    }
  }
  // code-behind assignments: DataContext = new Vm() / ctor parameter
  for (const t of env.p.cs.allTypes()) {
    for (const part of t.parts) {
      for (const h of part.dcHints) {
        if (h.kind === 'ident') continue;
        const hit = env.p.q.resolveTypeName(h.text, { file: part.file, ns: part.ns, typeFull: t.fullName });
        if (hit?.fullName === info.fullName) for (const p of env.p.xamlPaths()) if (env.p.xamlDoc(p) && env.p.classOf(env.p.xamlDoc(p) as XamlDocument)?.fullName === t.fullName) out.add(p);
      }
    }
  }
  return Array.from(out);
}

/** C# → views: `X.xaml.cs` → `X.xaml`; a view model → every view that references it. */
export function relatedFromCs(env: ProjEnv, path: string): RelatedTarget[] {
  const out: RelatedTarget[] = [];
  const p: WpfProject = env.p;
  const fi = p.cs.fileInfo(path);
  if (!fi) return out;
  const xaml = path.replace(/\.cs$/i, '');
  if (/\.xaml$/i.test(xaml) && p.hasXaml(xaml)) out.push({ kind: 'xaml', label: `XAML · ${basename(xaml)}`, path: xaml, offset: 0 });
  for (const t of fi.types) {
    const info = p.cs.getType(t.fullName);
    if (!info) continue;
    for (const v of viewsUsing(env, info)) if (!out.some((o) => o.path === v)) out.push({ kind: 'view', label: `View · ${basename(v)} (uses ${info.name})`, path: v, offset: 0 });
  }
  return out;
}
