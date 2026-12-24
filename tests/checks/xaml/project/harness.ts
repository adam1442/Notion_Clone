import { WPF_SAMPLE_FILES } from '../../../fixtures/wpfSample';
import type { Report } from '../checkKit';
import type { Catalog } from '@/features/xaml/catalog/catalog';
import { makeService } from '../selfChecksService';
import { elementAt } from '@/features/xaml/parser/queries';
import type { XamlDocument, XamlElement } from '@/features/xaml/parser/types';
import { docKeys } from '@/features/xaml/service/hooks';
import type { XamlLanguageService } from '@/features/xaml/service';
import { dataContextAt } from '@/features/xaml/project/core/dataContext';
import { DEFAULT_PROJECT_SETTINGS, WpfProject, type ProjEnv } from '@/features/xaml/project/core/project';
import { installProjectProviders } from '@/features/xaml/project/providers/contribute';
import { setEnvResolver } from '@/features/xaml/project/providers/envRegistry';
import { nameOf } from '@/features/xaml/project/xutil';

export const ROOT = 'C:/Demo/src/WpfDemo';

export interface Session {
  p: WpfProject;
  svc: XamlLanguageService;
  cat: Catalog;
  doc(path: string, text?: string): XamlDocument;
  env(path: string, text?: string): ProjEnv;
}

let installed: { dispose(): void } | null = null;

/** A project from `{ 'rel/path': text }` (paths relative to the demo project root), fully indexed (`ready = true`). */
export function buildProject(files: Record<string, string>, opts: { assembly?: string; rootNamespace?: string; refs?: { root: string; assembly: string }[] } = {}): WpfProject {
  const p = new WpfProject({ path: `${ROOT}/WpfDemo.csproj`, root: ROOT, assembly: opts.assembly ?? 'WpfDemo', rootNamespace: opts.rootNamespace ?? 'WpfDemo', implicitUsings: true, packages: ['CommunityToolkit.Mvvm'] }, opts.refs ?? []);
  for (const [rel, text] of Object.entries(files)) {
    const path = `${ROOT}/${rel}`;
    if (rel.endsWith('.xaml')) p.setXaml(path, text);
    else if (rel.endsWith('.cs')) p.setCs(path, text, String(text.length));
  }
  p.ready = true;
  return p;
}

/** The demo sample project as a map relative to its root. */
export function sampleFiles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(WPF_SAMPLE_FILES)) out[k.replace('src/WpfDemo/', '')] = v;
  return out;
}

export function session(p: WpfProject): Session {
  const svc = makeService();
  const cat = svc.catalog;
  installed?.dispose();
  installed = installProjectProviders();
  const activate = (): void =>
    setEnvResolver((d, c) => {
      const key = docKeys.get(d);
      return key ? { p, path: key, doc: d, cat: c, settings: DEFAULT_PROJECT_SETTINGS } : undefined;
    });
  activate();
  const doc = (path: string, text?: string): XamlDocument => {
    activate();
    const full = path.startsWith('C:') ? path : `${ROOT}/${path}`;
    const t = text ?? p.xamlText(full) ?? '';
    return svc.parse(t, t.length + Math.floor(Math.random() * 1e6), full);
  };
  return { p, svc, cat, doc, env: (path, text) => ({ p, path: path.startsWith('C:') ? path : `${ROOT}/${path}`, doc: doc(path, text), cat, settings: DEFAULT_PROJECT_SETTINGS }) };
}

export function elementNamed(doc: XamlDocument, name: string): XamlElement | undefined {
  return doc.elements.find((e) => !e.isPropertyElement && nameOf(e) === name);
}

/** Label of the DataContext type inferred for the element `x:Name="probe"` (or the element at `offset`). */
export function dcLabel(s: Session, path: string, text: string, probe = 'probe'): string {
  const env = s.env(path, text);
  const el = elementNamed(env.doc, probe) ?? elementAt(env.doc, 0);
  if (!el) return 'no-element';
  const r = dataContextAt(env, el);
  if (!r.bt) return `unknown:${r.kind}`;
  return `${r.bt.kind === 'cs' ? r.bt.ty.info?.name ?? r.bt.ty.name : r.bt.type.name}:${r.kind}`;
}

export const withCaret = (src: string): { text: string; offset: number } => {
  const i = src.indexOf('|');
  return { text: src.slice(0, i) + src.slice(i + 1), offset: i };
};

export const wrap = (r: Report) => (group: string, name: string, f: string | null | (() => string | null)): void => {
  try {
    r(group, name, typeof f === 'function' ? f() : f);
  } catch (e) {
    r(group, name, `threw: ${(e as Error).message}`);
  }
};
