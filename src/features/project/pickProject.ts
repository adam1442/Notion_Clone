import { useProjects } from './projectStore';
import type { ProjectModel } from './types';
import { useGroups } from '@/features/editor/service/groupsStore';
import { dirname, isUnder, normalizeKey } from '@/platform/path';
import { chooseDialog } from './dialogs';

/** Small shared helpers for features that act on “a project” (Generated Sources, Entity Framework, Performance). */

export const listProjectModels = (): ProjectModel[] => Object.values(useProjects.getState().models).filter((m) => !m.error);

export function activeFilePath(): string | undefined {
  const g = useGroups.getState();
  return g.groups[g.focused]?.active ?? undefined;
}

/** The project whose directory is the deepest ancestor of `file`. */
export function projectForFile(file: string): ProjectModel | undefined {
  let best: ProjectModel | undefined;
  let bestLen = -1;
  for (const m of listProjectModels()) {
    const dir = dirname(m.path);
    if (isUnder(dir, file) && dir.length > bestLen) { best = m; bestLen = dir.length; }
  }
  return best;
}

export const modelByPath = (path: string | undefined): ProjectModel | undefined => (path ? useProjects.getState().models[normalizeKey(path)] : undefined);

/**
 * Picks a project without asking when the answer is obvious (only one candidate, the project of the active file,
 * or the startup project); otherwise shows a chooser.
 */
export async function pickProject(o: { title: string; filter?: (m: ProjectModel) => boolean; askAlways?: boolean }): Promise<ProjectModel | undefined> {
  const all = listProjectModels().filter((m) => !o.filter || o.filter(m));
  if (all.length === 0) return undefined;
  if (!o.askAlways) {
    if (all.length === 1) return all[0];
    const active = activeFilePath();
    const own = active ? projectForFile(active) : undefined;
    if (own && all.some((m) => m.path === own.path)) return own;
    const startup = modelByPath(useProjects.getState().startupProject);
    if (startup && all.some((m) => m.path === startup.path)) return startup;
  }
  const id = await chooseDialog({ title: o.title, options: all.map((m) => ({ id: m.path, label: m.name, detail: m.targetFrameworks.join(', ') })) });
  return all.find((m) => m.path === id);
}
