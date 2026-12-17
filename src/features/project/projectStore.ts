import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';
import { projectService } from './projectService';
import type { ProjectModel, ProjectRef, SolutionModel, WorkspaceDescriptor } from './types';

interface ProjectState {
  descriptor?: WorkspaceDescriptor;
  solution?: SolutionModel;
  solutionError?: string;
  refs: ProjectRef[];
  /** Parsed models by normalizeKey(path). Filled lazily / in the background. */
  models: Record<string, ProjectModel>;
  startupProject?: string;
  unloaded: string[];
  version: number;
  reset(): void;
  setWorkspace(p: { descriptor: WorkspaceDescriptor; solution?: SolutionModel; solutionError?: string; refs: ProjectRef[] }): void;
  setModels(models: ProjectModel[]): void;
  setStartup(path: string | undefined): void;
  setUnloaded(paths: string[]): void;
}

export const useProjects = create<ProjectState>((set) => ({
  refs: [],
  models: {},
  unloaded: [],
  version: 0,
  reset: () => set((s) => ({ descriptor: undefined, solution: undefined, solutionError: undefined, refs: [], models: {}, startupProject: undefined, unloaded: [], version: s.version + 1 })),
  setWorkspace: (p) => set((s) => ({ ...p, models: {}, version: s.version + 1 })),
  setModels: (list) =>
    set((s) => {
      const models = { ...s.models };
      for (const m of list) models[normalizeKey(m.path)] = m;
      return { models, version: s.version + 1 };
    }),
  setStartup: (startupProject) => set((s) => ({ startupProject, version: s.version + 1 })),
  setUnloaded: (unloaded) => set((s) => ({ unloaded, version: s.version + 1 })),
}));

export const modelFor = (path: string): ProjectModel | undefined => useProjects.getState().models[normalizeKey(path)];

const yieldMain = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
let loadToken = 0;

/** Parses projects one at a time (yielding between files, never blocking the UI > 50 ms) and publishes in small batches. */
export async function loadProjectsInBackground(refs: readonly ProjectRef[]): Promise<void> {
  const token = ++loadToken;
  let batch: ProjectModel[] = [];
  let lastFlush = performance.now();
  for (const r of refs) {
    if (token !== loadToken) return;
    if (modelFor(r.path)) continue;
    try {
      batch.push(await projectService.loadProject(r.path));
    } catch {
      /* the model shell carries the error; a throw here means FS failure — skip */
    }
    if (batch.length >= 4 || performance.now() - lastFlush > 120) {
      useProjects.getState().setModels(batch);
      batch = [];
      lastFlush = performance.now();
    }
    await yieldMain();
  }
  if (token === loadToken && batch.length) useProjects.getState().setModels(batch);
}

export const cancelProjectLoading = (): void => void loadToken++;

/** Re-parses one project (after FS events) and publishes it. */
export async function reloadProject(path: string): Promise<ProjectModel> {
  const m = await projectService.loadProject(path, true);
  useProjects.getState().setModels([m]);
  return m;
}
