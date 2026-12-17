/** Platform-bound project service: parsed-model cache keyed by (path, mtime), nearest-project lookup, solution loading. */
import { platformReady } from '@/app/services';
import { Emitter } from '@/core/events';
import { basename, dirname, extname, isUnder, join, normalizeKey } from '@/platform/path';
import { loadProjectModel, type ProjectReader } from './projectLoader';
import { applySolutionFilter, parseSln, parseSlnf, parseSlnx } from './parse/sln';
import { PROJECT_EXTS, type ProjectModel, type SolutionModel } from './types';

export const platformReader: ProjectReader = {
  async readText(path) {
    try {
      const fs = (await platformReady).fs;
      return new TextDecoder('utf-8', { ignoreBOM: false }).decode(await fs.readBytes(path));
    } catch {
      return null;
    }
  },
};

interface Cached { mtime: number; model: ProjectModel }

const cache = new Map<string, Cached>();
const byDir = new Map<string, ProjectModel>();
const linkOwner = new Map<string, ProjectModel>();
const changed = new Emitter<ProjectModel | null>();
let epoch = 0;

function register(model: ProjectModel): void {
  byDir.set(normalizeKey(dirname(model.path)), model);
  const dir = dirname(model.path);
  for (const c of model.compileItems ?? []) {
    if (c.include.startsWith('..') && !c.include.includes('*')) {
      const abs = join(dir, c.include);
      linkOwner.set(normalizeKey(abs), model);
    }
  }
}

export const isProjectFile = (p: string): boolean => (PROJECT_EXTS as readonly string[]).includes(extname(p).toLowerCase());

export const projectService = {
  onDidChange: changed.event,

  /** Cached by (path, mtime); `force` bypasses the cache (after FS events). */
  async loadProject(path: string, force = false): Promise<ProjectModel> {
    const fs = (await platformReady).fs;
    const st = await fs.stat(path);
    const key = normalizeKey(path);
    const hit = cache.get(key);
    if (!force && hit && st && hit.mtime === st.mtimeMs) return hit.model;
    const mine = epoch;
    const model = await loadProjectModel(path, platformReader);
    if (mine === epoch) {
      cache.set(key, { mtime: st?.mtimeMs ?? 0, model });
      register(model);
    }
    return model;
  },

  async loadSolution(path: string): Promise<SolutionModel> {
    const ext = extname(path).toLowerCase();
    const text = await platformReader.readText(path);
    if (text === null) throw new Error(`Cannot read ${basename(path)}`);
    if (ext === '.slnx') return parseSlnx(text, path);
    if (ext === '.slnf') {
      const filter = parseSlnf(text, path);
      const baseText = await platformReader.readText(filter.solutionPath);
      if (baseText === null) throw new Error(`Solution not found: ${filter.solutionPath}`);
      const base = extname(filter.solutionPath).toLowerCase() === '.slnx' ? parseSlnx(baseText, filter.solutionPath) : parseSln(baseText, filter.solutionPath);
      return applySolutionFilter(base, filter, path);
    }
    return parseSln(text, path);
  },

  getLoaded(path: string): ProjectModel | undefined {
    return cache.get(normalizeKey(path))?.model;
  },

  /** Nearest ancestor project among *loaded* projects (legacy `Compile Include="..\x.cs"` links resolve to their owner). */
  getProjectForFile(filePath: string): ProjectModel | undefined {
    const linked = linkOwner.get(normalizeKey(filePath));
    if (linked) return linked;
    let dir = dirname(filePath);
    for (let i = 0; i < 64; i++) {
      const hit = byDir.get(normalizeKey(dir));
      if (hit) return hit;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return undefined;
  },

  /** Like getProjectForFile but also discovers (and loads) a project file by walking up the disk. */
  async ensureProjectForFile(filePath: string, stopAt?: string): Promise<ProjectModel | undefined> {
    const known = this.getProjectForFile(filePath);
    if (known) return known;
    const fs = (await platformReady).fs;
    const bound = stopAt && isUnder(stopAt, filePath, true) ? stopAt : undefined;
    let dir = dirname(filePath);
    for (let i = 0; i < 12; i++) {
      try {
        const entries = (await fs.readDir(dir)).filter((e) => e.kind === 'file' && isProjectFile(e.name));
        if (entries.length > 0) {
          const pick = entries.find((e) => basename(e.name, extname(e.name)) === basename(dir)) ?? entries.sort((a, b) => a.name.localeCompare(b.name))[0];
          return await this.loadProject(pick.path);
        }
      } catch {
        /* unreadable directory: keep walking */
      }
      if (bound && normalizeKey(dir) === normalizeKey(bound)) break;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return undefined;
  },

  invalidate(path?: string): void {
    if (path) {
      const k = normalizeKey(path);
      const m = cache.get(k)?.model;
      cache.delete(k);
      if (m) byDir.delete(normalizeKey(dirname(m.path)));
    } else this.clear();
    changed.fire(null);
  },

  clear(): void {
    epoch++;
    cache.clear();
    byDir.clear();
    linkOwner.clear();
  },
};
