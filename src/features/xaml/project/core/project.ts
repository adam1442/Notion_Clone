import type { Catalog } from '../../catalog/catalog';
import { parseXaml } from '../../parser/parse';
import type { XamlDocument } from '../../parser/types';
import type { Sev } from '../../service/types';
import { CsIndex } from '../csindex/csIndex';
import type { TypeInfo } from '../csindex/types';
import { TypeQuery } from '../csindex/typeQuery';
import { fkey, ResourceIndex, type SourceEnv } from '../resources/resourceIndex';
import { xAttr } from '../xutil';
import { NS_PRESENTATION } from '../../catalog/schema';
import { classRootOf, type ClassRoot } from './xclass';

export interface ProjectSettings {
  bindingDiagnostics: Sev;
  resourceDiagnostics: Sev;
  /** W5 `xaml.inspections.unusedResource` (undefined = off; the runtime service turns it on, never in Power Save). */
  unusedResources?: Sev;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = { bindingDiagnostics: 'hint', resourceDiagnostics: 'warning' };

export interface ProjectInfo {
  /** The .csproj path (or any unique id in tests). */
  path: string;
  root: string;
  assembly: string;
  rootNamespace: string;
  implicitUsings: boolean;
  packages: string[];
  /** `<TargetFramework(s)>` of the project (`net8.0-windows`, …); drives WPF version gating (service/wpfVersion.ts). */
  tfms?: string[];
}

interface XamlEntry {
  path: string;
  text: string;
  doc: XamlDocument | null;
}

/** One WPF project: C# declaration index + resource index + the XAML texts of the project (and referenced projects). */
export class WpfProject {
  readonly cs = new CsIndex();
  readonly q = new TypeQuery(this.cs);
  readonly res = new ResourceIndex();
  private readonly xaml = new Map<string, XamlEntry>();
  /** `x:Class` root of each XAML file (by file key), and the same keyed by class. */
  private readonly fileClass = new Map<string, { cls: string; root: ClassRoot }>();
  private byClass: Map<string, ClassRoot> | null = null;
  /** Bumped only when an `x:Class` → root mapping changes (not on ordinary XAML edits). */
  rootsVersion = 0;
  /** Owning project first, then referenced projects (for `pack://…;component/` resolution). */
  roots: SourceEnv['roots'];
  /** Set once the initial scan finished; diagnostics that claim absence wait for it. */
  ready = false;
  version = 0;

  constructor(readonly info: ProjectInfo, refs: { root: string; assembly: string }[] = []) {
    this.roots = [{ root: info.root, assembly: info.assembly }, ...refs];
    this.q.implicit = { version: () => this.rootsVersion, baseOf: (t) => this.rootBaseText(t) };
  }

  /** Root element of the XAML file whose `x:Class` is `fullName`. */
  classRoot(fullName: string): ClassRoot | undefined {
    this.byClass ??= new Map(Array.from(this.fileClass.values(), (e) => [e.cls, e.root]));
    return this.byClass.get(fullName);
  }

  private setClass(key: string, next: { cls: string; root: ClassRoot } | undefined): void {
    const old = this.fileClass.get(key);
    if (old?.cls === next?.cls && old?.root.name === next?.root.name && old?.root.uri === next?.root.uri) return;
    if (next) this.fileClass.set(key, next);
    else this.fileClass.delete(key);
    this.byClass = null;
    this.rootsVersion++;
  }

  /** The XAML-declared base of a partial class, as a C# type name. */
  private rootBaseText(info: TypeInfo): string | undefined {
    const root = this.classRoot(info.fullName);
    if (!root) return undefined;
    // the exact framework namespace does not matter: framework types are recognised by their simple name
    if (root.uri === NS_PRESENTATION) return `System.Windows.Controls.${root.name}`;
    const nss = this.q.namespacesForUri(root.uri) ?? [];
    const ns = nss.find((n) => this.cs.getType(n ? `${n}.${root.name}` : root.name)) ?? nss[0];
    return ns ? `${ns}.${root.name}` : root.name;
  }

  env(): SourceEnv {
    return { roots: this.roots };
  }

  setCs(path: string, text: string, stamp: string): boolean {
    const changed = this.cs.setFile(path, text, stamp);
    if (changed) this.version++;
    return changed;
  }

  setXaml(path: string, text: string): boolean {
    const k = fkey(path);
    const old = this.xaml.get(k);
    if (old && old.text === text) return false;
    const doc = parseXaml(text, 0);
    this.xaml.set(k, { path, text, doc });
    this.res.setFile(path, doc);
    this.setClass(k, classRootOf(doc));
    this.version++;
    return true;
  }

  removeFile(path: string): void {
    this.cs.removeFile(path);
    if (this.xaml.delete(fkey(path))) {
      this.res.removeFile(path);
      this.setClass(fkey(path), undefined);
    }
    this.version++;
  }

  clear(): void {
    this.cs.clear();
    this.res.clear();
    this.xaml.clear();
    this.fileClass.clear();
    this.byClass = null;
    this.rootsVersion++;
    this.ready = false;
    this.version++;
  }

  hasXaml(path: string): boolean {
    return this.xaml.has(fkey(path));
  }

  xamlPaths(): string[] {
    return Array.from(this.xaml.values(), (x) => x.path);
  }

  xamlText(path: string): string | undefined {
    return this.xaml.get(fkey(path))?.text;
  }

  /** Parsed project document (lazy; the parse is dropped again by `trim`). */
  xamlDoc(path: string): XamlDocument | undefined {
    const e = this.xaml.get(fkey(path));
    if (!e) return undefined;
    return (e.doc ??= parseXaml(e.text, 0));
  }

  /** Frees parsed trees of files that are not open (texts stay; they are small and needed for references). */
  trim(keep: Set<string>): void {
    for (const [k, e] of this.xaml) if (!keep.has(k)) e.doc = null;
  }

  stats(): { types: number; members: number; csFiles: number; xamlFiles: number; resources: number; namespaces: number } {
    const s = this.cs.stats();
    let resources = 0;
    for (const f of this.res.allFiles()) for (const d of f.dicts) resources += d.entries.length;
    return { types: s.types, members: s.members, csFiles: s.files, xamlFiles: this.xaml.size, resources, namespaces: s.namespaces };
  }

  /** The `x:Class` type of a document root. */
  classOf(doc: XamlDocument): TypeInfo | undefined {
    const name = doc.root ? xAttr(doc.root, 'Class')?.value : undefined;
    return name ? this.cs.getType(name) : undefined;
  }
}

export interface ProjEnv {
  p: WpfProject;
  path: string;
  doc: XamlDocument;
  cat: Catalog;
  settings: ProjectSettings;
}
