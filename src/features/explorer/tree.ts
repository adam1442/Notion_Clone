/** Explorer tree controller: lazy children, file nesting, sorting, compact packages, refresh-by-directory, reveal. */
import { create } from 'zustand';
import { platformReady } from '@/app/services';
import { basename, dirname, extname, isUnder, join, normalizeKey } from '@/platform/path';
import type { DirEntry } from '@/platform/types';
import { useSettings } from '@/state/settings.store';
import { getSetting } from '@/features/settings/api';
import { frameworkFor, highestModernTfm } from '../project/tfm';
import { modelFor, useProjects } from '../project/projectStore';
import { projectService } from '../project/projectService';
import type { ProjectModel } from '../project/types';
import { DEFAULT_HIDDEN_NAMES, useExplorer } from './explorerStore';
import { idOfDir, idOfFile, idOfProject, type ExpNode } from './nodes';

export const DIR_CAP = 5000;
export const collator = new Intl.Collator('fa', { numeric: true, sensitivity: 'base' });
export const useTreeVersion = create<{ version: number }>(() => ({ version: 0 }));
const stem = (p: string): string => basename(p, extname(p));

export function parentCandidates(name: string): string[] {
  const l = name.toLowerCase();
  const out: string[] = [];
  let m: RegExpExecArray | null;
  if ((m = /^(.+\.xaml)\.(cs|vb|fs)$/.exec(l))) out.push(m[1]);
  if ((m = /^(.+\.razor)\.(cs|css|js|scss|less)$/.exec(l))) out.push(m[1]);
  if ((m = /^(.+\.cshtml)\.(cs|vb)$/.exec(l))) out.push(m[1]);
  if ((m = /^(.+)\.(designer|g|g\.i)\.(cs|vb)$/.exec(l))) out.push(`${m[1]}.resx`, `${m[1]}.${m[3]}`, `${m[1]}.xaml`);
  if (/^appsettings\..+\.json$/.test(l)) out.push('appsettings.json');
  if (/^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|npm-shrinkwrap\.json|bun\.lockb?)$/.test(l)) out.push('package.json');
  return out;
}

export function nestFiles(files: ExpNode[], dependentUpon: Record<string, string> | undefined, enabled: boolean): ExpNode[] {
  if (!enabled || files.length < 2) return files;
  const byLower = new Map(files.map((f) => [f.name.toLowerCase(), f]));
  const byPath = new Map(files.map((f) => [normalizeKey(f.path ?? ''), f]));
  const parentOf = new Map<ExpNode, ExpNode>();
  for (const f of files) {
    const dep = dependentUpon?.[f.path ?? ''];
    let parent = dep ? byPath.get(normalizeKey(dep)) : undefined;
    if (!parent) for (const c of parentCandidates(f.name)) { parent = byLower.get(c); if (parent) break; }
    if (parent && parent !== f) parentOf.set(f, parent);
  }
  const top: ExpNode[] = [];
  for (const f of files) {
    const p = parentOf.get(f);
    if (p && !parentOf.has(p)) {
      (p.children ??= []).push(f);
      p.loaded = true;
      f.parent = p;
      f.data = { ...f.data, nested: true };
    } else top.push(f);
  }
  return top;
}

function hiddenNames(): Set<string> {
  const v = useSettings.getState().values['explorer.hiddenNames'];
  return new Set(Array.isArray(v) ? (v as string[]) : DEFAULT_HIDDEN_NAMES);
}

/** Minimal symbol shape the tree needs (a structural subset of `LspSymbol`, so tests can inject plain objects). */
export interface MemberSymbol { name: string; detail?: string; spriteKind: string; nameLine: number; nameColumn: number; children: MemberSymbol[] }
export type MemberSource = (path: string) => Promise<MemberSymbol[]>;
const defaultMemberSource: MemberSource = async (path) => (await import('@/features/lsp/service')).LspService.documentSymbols(path);
/** Members shown per file (a bound, not a page size: the Structure window shows the full list). */
export const MEMBER_CAP = 400;
const isMemberFile = (n: ExpNode): boolean => n.kind === 'file' && /\.cs$/i.test(n.name) && !n.data?.solutionItem;

/** Pure: document symbols → member nodes (ids are unique per file/position, capped at MEMBER_CAP). */
export function symbolsToNodes(file: string, syms: readonly MemberSymbol[], budget = { left: MEMBER_CAP }): ExpNode[] {
  const out: ExpNode[] = [];
  for (const s of syms) {
    if (budget.left <= 0) break;
    budget.left--;
    const kids = s.children.length ? symbolsToNodes(file, s.children, budget) : [];
    out.push({
      id: `mem:${file}:${s.nameLine}:${s.nameColumn}:${s.name}`, kind: 'member', name: s.name, secondary: s.detail,
      children: kids.length ? kids : undefined, loaded: true,
      data: { file, line: s.nameLine, col: s.nameColumn, sprite: s.spriteKind },
    });
  }
  return out;
}

class ExplorerTree {
  /** Where “Show Members” gets its symbols from (the language server); replaceable for tests. */
  memberSource: MemberSource = defaultMemberSource;
  roots: ExpNode[] = [];
  readonly byId = new Map<string, ExpNode>();
  private readonly filters = new Map<string, string>();
  private readonly loading = new Map<string, Promise<void>>();
  private gen = 0;

  bump(): void { useTreeVersion.setState((s) => ({ version: s.version + 1 })); }
  get(id: string): ExpNode | undefined { return this.byId.get(id); }

  private reg(n: ExpNode, parent?: ExpNode): ExpNode {
    n.parent = parent;
    this.byId.set(n.id, n);
    return n;
  }
  private unregDeep(n: ExpNode): void {
    for (const c of n.children ?? []) { this.byId.delete(c.id); this.unregDeep(c); }
  }

  /** Rebuilds the root nodes of the current view. Cheap: only names; everything else is lazy. */
  rebuild(): void {
    this.gen++;
    this.byId.clear();
    this.loading.clear();
    const ps = useProjects.getState();
    const d = ps.descriptor;
    const view = useExplorer.getState().view;
    if (!d) { this.roots = []; this.bump(); return; }
    if (view === 'files' || d.kind === 'folder') {
      this.roots = [this.reg({ id: idOfDir(d.rootDir), kind: 'root', name: basename(d.rootDir) || d.rootDir, path: d.rootDir, children: [], loaded: false, secondary: d.rootDir })];
    } else if (d.kind === 'project' && d.entryPath) {
      this.roots = [this.reg(this.projectNode(d.entryPath, d.name, undefined))];
    } else {
      this.roots = [this.solutionRoot()];
    }
    this.bump();
  }

  private projectNode(path: string, name: string, parent?: ExpNode): ExpNode {
    const unloaded = useProjects.getState().unloaded.includes(path);
    return { id: idOfProject(path), kind: 'project', name, path, projectPath: path, parent, children: unloaded ? undefined : [], loaded: false, data: { unloaded } };
  }

  private solutionRoot(): ExpNode {
    const { solution, solutionError, descriptor } = useProjects.getState();
    const root: ExpNode = this.reg({ id: 'sln:root', kind: 'solution', name: solution?.name ?? descriptor?.name ?? 'Solution', path: descriptor?.entryPath, children: [], loaded: true, error: solutionError });
    if (!solution) {
      root.children = solutionError ? [this.reg({ id: 'sln:error', kind: 'message', name: solutionError, error: solutionError }, root)] : [];
      return root;
    }
    const folderNodes = new Map<string, ExpNode>();
    for (const f of solution.folders) {
      folderNodes.set(f.id, this.reg({ id: `slnf:${f.id}`, kind: 'solutionFolder', name: f.name, children: [], loaded: true, data: { folderId: f.id } }));
    }
    for (const f of solution.folders) {
      const n = folderNodes.get(f.id) as ExpNode;
      const host = (f.parentId && folderNodes.get(f.parentId)) || root;
      n.parent = host;
      (host.children ??= []).push(n);
      for (const file of f.files) (n.children ??= []).push(this.reg({ id: `slnitem:${f.id}:${file}`, kind: 'file', name: basename(file), path: file, data: { solutionItem: true } }, n));
    }
    for (const p of solution.projects) {
      const host = (p.folderId && folderNodes.get(p.folderId)) || root;
      (host.children ??= []).push(this.reg(this.projectNode(p.path, p.name, host), host));
    }
    const rank = (n: ExpNode): number => (n.kind === 'solutionFolder' ? 0 : n.kind === 'project' ? 1 : 2);
    const sortRec = (n: ExpNode): void => {
      n.children?.sort((a, b) => rank(a) - rank(b) || collator.compare(a.name, b.name));
      n.children?.forEach(sortRec);
    };
    sortRec(root);
    const count = solution.projects.length;
    root.secondary = `${count} project${count === 1 ? '' : 's'}`;
    return root;
  }

  /** Loads the children of a lazily-expanded node (idempotent, de-duplicated). */
  load(node: ExpNode): Promise<void> {
    if (node.loaded && !node.data?.members) return Promise.resolve();
    const existing = this.loading.get(node.id);
    if (existing) return existing;
    const g = this.gen;
    const p = (async () => {
      try {
        if (node.kind === 'project') await this.loadProject(node);
        else if (node.kind === 'dir' || node.kind === 'root') await this.loadDir(node);
        else if (node.kind === 'file' && node.data?.members) await this.loadMembers(node);
        else if (node.kind === 'generated' && node.data?.root) await this.loadGenerated(node);
        node.loaded = true;
      } catch (e) {
        node.children = [this.reg({ id: `err:${node.id}`, kind: 'message', name: e instanceof Error ? e.message : String(e), error: 'error' }, node)];
        node.loaded = true;
      } finally {
        this.loading.delete(node.id);
        if (g === this.gen) this.bump();
      }
    })();
    this.loading.set(node.id, p);
    return p;
  }

  /** Read-only “Generated” node (agent 29): obj/ output, lazily scanned; refreshed by `refreshGenerated`. */
  private async loadGenerated(node: ExpNode): Promise<void> {
    this.unregDeep(node);
    const projectPath = node.projectPath as string;
    const { generatedChildren } = await import('../generated/nodes');
    const kids = await generatedChildren(projectPath);
    const reg = (n: ExpNode, p: ExpNode): void => { this.reg(n, p); n.children?.forEach((c) => reg(c, n)); };
    kids.forEach((k) => reg(k, node));
    node.children = kids;
    void import('../generated/watch').then((w) => w.watchGenerated(projectPath));
  }

  /** Reloads loaded Generated nodes (all, or one project) after a build / obj change. */
  async refreshGenerated(projectPath?: string): Promise<void> {
    for (const n of Array.from(this.byId.values())) {
      if (n.kind !== 'generated' || !n.data?.root || !n.loaded) continue;
      if (projectPath && n.projectPath !== projectPath) continue;
      n.loaded = false;
      await this.load(n);
    }
  }

  /** Members of a C# file from the language server; re-run on every expand so the list follows edits. */
  private async loadMembers(node: ExpNode): Promise<void> {
    this.unregDeep(node);
    let kids: ExpNode[] = [];
    try { kids = symbolsToNodes(node.path as string, await this.memberSource(node.path as string)); } catch { kids = []; }
    if (kids.length === 0) kids = [{ id: `memmsg:${node.id}`, kind: 'message', name: 'No members (language server not ready?)' }];
    const reg = (n: ExpNode, p: ExpNode): void => { this.reg(n, p); n.children?.forEach((c) => reg(c, n)); };
    kids.forEach((k) => reg(k, node));
    node.children = kids;
  }

  private async loadProject(node: ExpNode): Promise<void> {
    const path = node.path as string;
    const model = await projectService.loadProject(path);
    if (!modelFor(path)) useProjects.getState().setModels([model]);
    this.unregDeep(node);
    const kids: ExpNode[] = [];
    if (model.error) {
      node.error = model.error;
      kids.push(this.reg({ id: `err:${node.id}`, kind: 'message', name: model.error, error: model.error }, node));
    } else {
      node.error = undefined;
      const deps = this.depsNode(node, model);
      if (deps) kids.push(deps);
      if (getSetting<boolean>('generated.showNode')) kids.push(this.reg({ id: `gen:${path}`, kind: 'generated', name: 'Generated', projectPath: path, children: [], loaded: false, secondary: 'read-only', data: { root: true } }, node));
    }
    kids.push(...(await this.dirChildren(dirname(path), node, path, [basename(path)])));
    node.children = kids;
  }

  private depsNode(project: ExpNode, model: ProjectModel): ExpNode | undefined {
    const deps: ExpNode = this.reg({ id: `deps:${model.path}`, kind: 'deps', name: 'Dependencies', projectPath: model.path, children: [], loaded: true }, project);
    const groups: ExpNode[] = [];
    const g = (kind: ExpNode['kind'], name: string, items: ExpNode[]): void => {
      if (!items.length) return;
      const n = this.reg({ id: `${kind}:${model.path}`, kind, name, projectPath: model.path, loaded: true, children: items, secondary: String(items.length) }, deps);
      items.forEach((i) => { i.parent = n; this.byId.set(i.id, i); });
      groups.push(n);
    };
    const fws: ExpNode[] = [];
    const modern = highestModernTfm(model.targetFrameworks);
    for (const tfm of model.targetFrameworks) {
      const f = frameworkFor(tfm);
      fws.push({ id: `fwi:${model.path}:${tfm}`, kind: 'framework', name: f.name, secondary: tfm, projectPath: model.path });
    }
    for (const ref of model.frameworkRefs) fws.push({ id: `fwi:${model.path}:${ref}`, kind: 'framework', name: ref, secondary: modern ?? model.targetFrameworks[0], projectPath: model.path });
    g('frameworks', 'Frameworks', fws);
    g('packages', 'Packages', [...model.packageRefs].sort((a, b) => collator.compare(a.id, b.id)).map((p) => ({ id: `pkg:${model.path}:${p.id}`, kind: 'package' as const, name: p.id, secondary: p.version, projectPath: model.path, data: { version: p.version, source: p.source, packageId: p.id } })));
    g('projects', 'Projects', model.projectRefs.map((r) => ({ id: `prj:${model.path}:${r}`, kind: 'projectRef' as const, name: stem(r), path: r, secondary: modelFor(r)?.targetFrameworks.join(', '), projectPath: model.path })));
    if (!groups.length) return undefined;
    deps.children = groups;
    return deps;
  }

  private async loadDir(node: ExpNode): Promise<void> {
    this.unregDeep(node);
    node.children = await this.dirChildren(node.path as string, node, node.projectPath, []);
  }

  async dirChildren(dir: string, parent: ExpNode, projectPath: string | undefined, hideFiles: string[]): Promise<ExpNode[]> {
    const fs = (await platformReady).fs;
    const opts = useExplorer.getState().options;
    const hidden = hiddenNames();
    const hideSet = new Set(hideFiles.map((h) => h.toLowerCase()));
    const visible = (e: DirEntry): boolean => {
      const l = e.name.toLowerCase();
      if (e.kind === 'dir' && (l === 'bin' || l === 'obj')) return opts.showBinObj;
      if (hidden.has(e.name) && !(e.kind === 'dir' && (l === 'bin' || l === 'obj'))) return opts.showHidden;
      return !hideSet.has(l);
    };
    let entries = (await fs.readDir(dir)).filter(visible);
    const filter = this.filters.get(dir)?.toLowerCase();
    if (filter) entries = entries.filter((e) => e.name.toLowerCase().includes(filter));
    const mk = (e: DirEntry): ExpNode => ({ id: e.kind === 'dir' ? idOfDir(e.path) : idOfFile(e.path), kind: e.kind === 'dir' ? 'dir' : 'file', name: e.name, path: e.path, projectPath, children: e.kind === 'dir' ? [] : undefined, loaded: e.kind === 'dir' ? false : undefined });
    const dirs = entries.filter((e) => e.kind === 'dir').map(mk).sort((a, b) => collator.compare(a.name, b.name));
    const fileEntries = entries.filter((e) => e.kind !== 'dir');
    const files = fileEntries.map(mk);
    files.sort(opts.sort === 'type' ? (a, b) => collator.compare(extname(a.name), extname(b.name)) || collator.compare(a.name, b.name) : (a, b) => collator.compare(a.name, b.name));
    const dep = projectPath ? modelFor(projectPath)?.dependentUpon : undefined;
    const top = [...dirs, ...nestFiles(files, dep, opts.nesting)];
    if (opts.showMembers) {
      // After nesting: files that already hold nested files keep those; plain .cs files become expandable member lists.
      const mark = (n: ExpNode): void => {
        if (isMemberFile(n) && n.children === undefined) { n.children = []; n.loaded = false; n.data = { ...n.data, members: true }; }
        n.children?.forEach(mark);
      };
      top.forEach(mark);
    }
    if (opts.compact && dirs.length <= 200) await this.compactDirs(dirs, hidden, opts.showHidden);
    const capped = top.slice(0, DIR_CAP);
    if (top.length > DIR_CAP) capped.push({ id: `more:${dir}`, kind: 'more', name: `… ${top.length - DIR_CAP} more (click to filter)`, path: dir });
    const reg = (n: ExpNode, p: ExpNode): void => { this.reg(n, p); n.children?.forEach((c) => reg(c, n)); };
    capped.forEach((n) => reg(n, parent));
    return capped;
  }

  /** "Compact Middle Packages": a → b → c (single child dirs) become one row `a/b/c` (bounded: ≤ 200 dirs peeked per listing). */
  private async compactDirs(dirs: ExpNode[], hidden: Set<string>, showHidden: boolean): Promise<void> {
    const fs = (await platformReady).fs;
    for (const d of dirs) {
      for (let i = 0; i < 12; i++) {
        let entries: DirEntry[];
        try { entries = (await fs.readDir(d.path as string)).filter((e) => showHidden || !hidden.has(e.name)); } catch { break; }
        if (entries.length !== 1 || entries[0].kind !== 'dir') break;
        d.name = `${d.name}/${entries[0].name}`;
        d.path = entries[0].path;
        d.id = idOfDir(entries[0].path);
      }
    }
  }

  async setFilter(dir: string, text: string): Promise<void> {
    if (text) this.filters.set(dir, text); else this.filters.delete(dir);
    await this.refreshDir(dir);
  }

  /** Reloads every already-loaded node showing `dir` (watcher / after file operations). */
  async refreshDir(dir: string): Promise<void> {
    const key = normalizeKey(dir);
    const targets: ExpNode[] = [];
    for (const n of this.byId.values()) {
      if (!n.loaded || !n.path || (n.kind !== 'dir' && n.kind !== 'root' && n.kind !== 'project')) continue;
      const nodeDir = n.kind === 'project' ? dirname(n.path) : n.path;
      if (normalizeKey(nodeDir) === key) targets.push(n);
    }
    for (const n of targets) {
      n.loaded = false;
      await this.load(n);
    }
  }

  /** Reloads project nodes (dependencies) after the models changed. */
  async refreshProjects(): Promise<void> {
    for (const n of Array.from(this.byId.values())) {
      if (n.kind !== 'project' || !n.loaded) continue;
      n.loaded = false;
      await this.load(n);
    }
  }

  /** Walks from the owning project down to `path`, loading every directory on the way; returns ids to expand. */
  async reveal(path: string): Promise<{ target?: ExpNode; expand: string[] }> {
    const view = useExplorer.getState().view;
    let start: ExpNode | undefined;
    if (view === 'files' || useProjects.getState().descriptor?.kind === 'folder') start = this.roots[0];
    else {
      let best: ExpNode | undefined;
      for (const n of this.byId.values()) {
        if (n.kind !== 'project' || !n.path || n.data?.unloaded) continue;
        if (isUnder(dirname(n.path), path) && (!best || (best.path as string).length < n.path.length)) best = n;
      }
      start = best ?? (this.roots[0]?.kind === 'project' ? this.roots[0] : undefined);
    }
    if (!start) return { expand: [] };
    const expand: string[] = [];
    let node: ExpNode | undefined = start;
    for (let guard = 0; guard < 64 && node; guard++) {
      expand.push(node.id);
      await this.load(node);
      const target = this.byId.get(idOfFile(path)) ?? this.byId.get(idOfDir(path));
      if (target) {
        for (let p = target.parent; p; p = p.parent) expand.push(p.id);
        return { target, expand };
      }
      node = node.children?.find((c) => (c.kind === 'dir') && c.path && isUnder(c.path, path, true));
    }
    return { expand };
  }
}

export const explorerTree = new ExplorerTree();

export const hasProjectOwner = (path: string): boolean => !!projectService.getProjectForFile(path);
export { join };
