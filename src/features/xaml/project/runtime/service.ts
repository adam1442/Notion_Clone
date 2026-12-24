import { platformReady } from '@/app/services';
import { Emitter } from '@/core/events';
import { createLogger } from '@/core/log';
import { decodeBytes } from '@/features/editor/io/encoding';
import { docEvents, getDoc, listDocs, type Doc } from '@/features/editor/service/documents';
import { fileIndex } from '@/features/project/fileIndex';
import { projectService } from '@/features/project/projectService';
import { useProjects } from '@/features/project/projectStore';
import { workspaceWatcher } from '@/features/project/workspaceWatcher';
import { isPowerSave } from '@/features/resources/powerSave';
import { getSetting } from '@/features/settings/api';
import type { Sev } from '../../service/types';
import { dirname, extname, fromFileUri, isUnder, isWindowsPath, join, normalizeKey } from '@/platform/path';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import type { Catalog } from '../../catalog/catalog';
import { useWpfStats } from './stats';
import { docKeys } from '../../service/hooks';
import { setWpfMajorResolver, wpfMajorFromTfms } from '../../service/wpfVersion';
import { WpfProject } from '../core/project';
import { setEnvResolver } from '../providers/envRegistry';
import { getRuntimeSettings } from './settings';
import { createOnDemandIndexer, type OnDemandIndexer } from './onDemand';

const log = createLogger('xaml.project');
const MAX_BYTES = 1_000_000;
const SLICE_MS = 8;


const idle = (): Promise<void> => new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 50 }) : setTimeout(r, 0)));
const isCode = (p: string): boolean => {
  const e = extname(p).toLowerCase();
  return e === '.cs' || e === '.xaml';
};
const isBuildOutput = (p: string): boolean => /[\\/](?:bin|obj)[\\/]/i.test(p);

function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

export interface WpfRuntime {
  attach(doc: Doc): void;
  readonly onDidChange: Emitter<void>['event'];
  readonly catalog: Catalog;
  projectFor(path: string): WpfProject | undefined;
  ensureProject(path: string): Promise<WpfProject | undefined>;
  allProjects(): WpfProject[];
  rebuild(): void;
  readText(path: string): Promise<string | undefined>;
  dispose(): void;
}

let current: WpfRuntime | null = null;
export const getRuntime = (): WpfRuntime | null => current;

export function startWpfRuntime(catalog: Catalog): WpfRuntime {
  if (current) return current;
  const projects = new Map<string, WpfProject>();
  const starting = new Map<string, Promise<WpfProject | undefined>>();
  const jobs = new Map<WpfProject, { cancelled: boolean }>();
  const change = new Emitter<void>();
  const bound = new Map<string, () => void>();
  let changeTimer: ReturnType<typeof setTimeout> | null = null;
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const disposers: (() => void)[] = [];

  const emit = (): void => {
    if (changeTimer) return;
    changeTimer = setTimeout(() => {
      changeTimer = null;
      refreshStats();
      change.fire();
    }, 250);
  };

  function refreshStats(): void {
    if (!projects.size) return void useWpfStats.setState({ state: 'off', types: 0, resources: 0, files: 0 });
    let types = 0;
    let resources = 0;
    let files = 0;
    let ready = true;
    for (const p of projects.values()) {
      const s = p.stats();
      types += s.types;
      resources += s.resources;
      files += s.csFiles + s.xamlFiles;
      ready = ready && p.ready;
    }
    useWpfStats.setState({ state: isPowerSave() && ![...projects.values()].every((p) => p.ready) ? 'paused' : ready ? 'ready' : 'indexing', types, resources, files });
  }

  const readText = async (path: string): Promise<string | undefined> => {
    const open = getDoc(path);
    if (open && !open.model.isDisposed()) return open.model.getValue();
    try {
      const fs = (await platformReady).fs;
      const bytes = await fs.readBytes(path);
      if (bytes.length > MAX_BYTES) return undefined;
      return decodeBytes(bytes).text;
    } catch {
      return undefined;
    }
  };

  const store = (p: WpfProject, path: string, text: string): void => {
    if (extname(path).toLowerCase() === '.xaml') p.setXaml(path, text);
    else p.setCs(path, text, fnv(text));
  };

  const underRoots = (p: WpfProject, path: string): boolean => p.roots.some((r) => isUnder(r.root, path, true));

  const projectFor = (path: string): WpfProject | undefined => {
    for (const p of projects.values()) if (underRoots(p, path)) return p;
    return undefined;
  };

  async function waitForFileIndex(job: { cancelled: boolean }): Promise<void> {
    for (let i = 0; i < 80 && !fileIndex.ready && !job.cancelled; i++) await new Promise((r) => setTimeout(r, 250));
  }

  function owned(p: WpfProject, rel: string, otherRoots: string[]): boolean {
    const abs = fileIndex.absolute(rel);
    if (isBuildOutput(abs) || !underRoots(p, abs)) return false;
    if (!getRuntimeSettings().owningOnly) return true;
    return !otherRoots.some((d) => isUnder(d, abs, true) && !p.roots.some((r) => isUnder(r.root, d, true) || r.root === d));
  }

  async function indexProject(p: WpfProject): Promise<void> {
    const prev = jobs.get(p);
    if (prev) prev.cancelled = true;
    const job = { cancelled: false };
    jobs.set(p, job);
    refreshStats();
    await waitForFileIndex(job);
    if (job.cancelled) return;
    const cfg = getRuntimeSettings();
    const others = useProjects.getState().refs.map((r) => dirname(r.path));
    const all = fileIndex.files().filter((f) => isCode(f) && owned(p, f, others));
    const xaml = all.filter((f) => extname(f).toLowerCase() === '.xaml');
    const cs = all.filter((f) => extname(f).toLowerCase() === '.cs').slice(0, cfg.maxFiles);
    const queue = [...xaml, ...cs].map((r) => fileIndex.absolute(r));
    let t0 = performance.now();
    for (const f of queue) {
      if (job.cancelled) return;
      const text = await readText(f);
      if (text !== undefined) store(p, f, text);
      if (performance.now() - t0 > SLICE_MS) {
        await idle();
        t0 = performance.now();
      }
    }
    p.ready = true;
    p.trim(new Set(listDocs().map((d) => normalizeKey(d.path))));
    log.info(`indexed ${p.info.assembly}: ${JSON.stringify(p.stats())}`);
    emit();
  }

  async function ensureProject(path: string): Promise<WpfProject | undefined> {
    if (!getRuntimeSettings().enabled) return undefined;
    const known = projectFor(path);
    if (known) return known;
    const root = useWorkspace.getState().root;
    const model = await projectService.ensureProjectForFile(path, root).catch(() => undefined);
    if (!model) return undefined;
    const isWpf = model.kind === 'wpf' || /^true$/i.test(model.properties.UseWPF ?? '');
    if (!isWpf) return undefined;
    const key = normalizeKey(model.path);
    const hit = projects.get(key) ?? (await starting.get(key));
    if (hit) return hit;
    const task = (async (): Promise<WpfProject | undefined> => {
      const refs: { root: string; assembly: string }[] = [];
      if (getRuntimeSettings().includeRefs) {
        // Transitive project references (A → B → C): types of C must be known to A's XAML. Bounded, cycle-safe.
        const seen = new Set<string>([normalizeKey(model.path)]);
        const queue: { from: string; ref: string }[] = model.projectRefs.map((ref) => ({ from: model.path, ref }));
        while (queue.length > 0 && refs.length < 24) {
          const next = queue.shift();
          if (!next) break;
          const raw = next.ref.replace(/\\/g, '/');
          const abs = isWindowsPath(raw) || raw.startsWith('/') ? raw : join(dirname(next.from), raw);
          const k = normalizeKey(abs);
          if (seen.has(k)) continue;
          seen.add(k);
          try {
            const m = await projectService.loadProject(abs);
            refs.push({ root: dirname(abs), assembly: m.assemblyName || m.name });
            for (const r2 of m.projectRefs) queue.push({ from: abs, ref: r2 });
          } catch {
            /* unreadable reference: skip */
          }
        }
      }
      const p = new WpfProject({ path: model.path, root: dirname(model.path), assembly: model.assemblyName || model.name, rootNamespace: model.rootNamespace || model.name, implicitUsings: model.implicitUsings, packages: model.packageRefs.map((x) => x.id), tfms: model.targetFrameworks }, refs);
      projects.set(key, p);
      listDocs().forEach(consider);
      if (isPowerSave()) refreshStats();
      else void indexProject(p);
      return p;
    })();
    starting.set(key, task);
    const p = await task;
    starting.delete(key);
    return p;
  }

  const onDemand = new WeakMap<WpfProject, OnDemandIndexer>();
  /** Power Save Mode: read just the types this XAML document references. */
  async function indexReferenced(p: WpfProject, path: string): Promise<void> {
    if (!isPowerSave() || p.ready || extname(path).toLowerCase() !== '.xaml') return;
    const doc = p.xamlDoc(path);
    if (!doc) return;
    let ix = onDemand.get(p);
    if (!ix) {
      ix = createOnDemandIndexer(p, {
        files: () => fileIndex.files().filter(isCode).map((f) => fileIndex.absolute(f)).filter((f) => !isBuildOutput(f) && underRoots(p, f)),
        read: readText,
        store: (f, text) => store(p, f, text),
      });
      onDemand.set(p, ix);
    }
    await waitForFileIndex({ cancelled: false });
    if ((await ix.index(doc)) > 0) emit();
  }

  function bind(doc: Doc, p: WpfProject): void {
    if (bound.has(doc.key)) return;
    const upd = (): void => {
      if (doc.model.isDisposed()) return;
      store(p, doc.path, doc.model.getValue());
      emit();
      void indexReferenced(p, doc.path);
    };
    const sub = doc.model.onDidChangeContent(() => {
      const t = pending.get(doc.key);
      if (t) clearTimeout(t);
      pending.set(doc.key, setTimeout(() => (pending.delete(doc.key), upd()), 300));
    });
    bound.set(doc.key, () => sub.dispose());
    upd();
  }

  const consider = (doc: Doc): void => {
    if (!isCode(doc.path)) return;
    const p = projectFor(doc.path);
    if (p) bind(doc, p);
  };

  const rt: WpfRuntime = {
    attach(doc) {
      void ensureProject(doc.path).then((p) => {
        if (!p) return;
        bind(doc, p);
        if (isPowerSave() && !p.ready) {
          // index on demand: the code-behind of the file that is open
          void readText(`${doc.path}.cs`).then((t) => {
            if (t !== undefined) {
              p.setCs(`${doc.path}.cs`, t, fnv(t));
              emit();
            }
          });
        }
      });
    },
    onDidChange: change.event,
    catalog,
    projectFor,
    ensureProject,
    allProjects: () => Array.from(projects.values()),
    rebuild() {
      for (const p of projects.values()) {
        p.clear();
        void indexProject(p);
      }
    },
    readText,
    dispose() {
      for (const j of jobs.values()) j.cancelled = true;
      projects.clear();
      bound.forEach((d) => d());
      bound.clear();
      disposers.forEach((d) => d());
      setEnvResolver(null);
      setWpfMajorResolver(null);
      refreshStats();
      current = null;
    },
  };
  current = rt;

  setEnvResolver((doc, cat) => {
    const key = docKeys.get(doc);
    if (!key) return undefined;
    const path = key.startsWith('file:') ? fromFileUri(key) : key;
    const p = projectFor(path);
    if (!p) return undefined;
    const s = getRuntimeSettings();
    return { p, path, doc, cat, settings: { bindingDiagnostics: s.bindingDiagnostics, resourceDiagnostics: s.resourceDiagnostics, unusedResources: isPowerSave() ? 'off' : (getSetting<Sev>('xaml.inspections.unusedResource') ?? 'hint') } };
  });
  setWpfMajorResolver((k) => {
    if (!k) return undefined;
    const p = projectFor(k.startsWith('file:') ? fromFileUri(k) : k);
    return p?.info.tfms?.length ? wpfMajorFromTfms(p.info.tfms) : undefined;
  });
  void catalog;

  disposers.push(docEvents.opened.event(consider));
  disposers.push(docEvents.disposed.event((key) => (bound.get(key)?.(), bound.delete(key))));
  listDocs().forEach(consider);

  const unwatch = workspaceWatcher.subscribe((batch) => {
    for (const c of batch) {
      if (!isCode(c.path) && !(c.oldPath && isCode(c.oldPath))) continue;
      if (c.oldPath) for (const p of projects.values()) if (underRoots(p, c.oldPath)) p.removeFile(c.oldPath);
      const p = projectFor(c.path);
      if (!p || isBuildOutput(c.path)) continue;
      if (c.type === 'deleted') {
        p.removeFile(c.path);
        emit();
      } else if (!getDoc(c.path)) {
        const t = pending.get(c.path);
        if (t) clearTimeout(t);
        pending.set(c.path, setTimeout(() => {
          pending.delete(c.path);
          void readText(c.path).then((text) => {
            if (text !== undefined) {
              store(p, c.path, text);
              emit();
            }
          });
        }, 200));
      }
    }
  });
  disposers.push(unwatch);

  // Workspace switch: projects of the previous workspace must not stay registered (they were re-indexed against the NEW
  // workspace's file index and reported "types 0"), and their index jobs must stop.
  let lastRoot = useWorkspace.getState().root;
  disposers.push(
    useWorkspace.subscribe((s) => {
      if (s.root === lastRoot) return;
      lastRoot = s.root;
      for (const [k, p] of Array.from(projects)) {
        if (s.root && isUnder(s.root, p.info.root, true)) continue;
        const j = jobs.get(p);
        if (j) j.cancelled = true;
        jobs.delete(p);
        projects.delete(k);
      }
      bound.forEach((d) => d());
      bound.clear();
      refreshStats();
    }),
  );

  let prevRoot = useWorkspace.getState().root;
  let prevPower = isPowerSave();
  let prevCfg = JSON.stringify(getRuntimeSettings());
  const unsub = useSettings.subscribe(() => {
    const power = isPowerSave();
    const cfg = JSON.stringify(getRuntimeSettings());
    if (prevPower && !power) for (const p of projects.values()) if (!p.ready) void indexProject(p);
    if (cfg !== prevCfg) emit();
    prevPower = power;
    prevCfg = cfg;
    refreshStats();
  });
  const unsubWs = useWorkspace.subscribe((s) => {
    if (s.root === prevRoot) return;
    prevRoot = s.root;
    for (const j of jobs.values()) j.cancelled = true;
    for (const p of projects.values()) p.clear();
    projects.clear();
    refreshStats();
  });
  disposers.push(unsub, unsubWs);
  return rt;
}
