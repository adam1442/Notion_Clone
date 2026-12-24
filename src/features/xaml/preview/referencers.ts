import { useProjects } from '@/features/project/projectStore';
import { projectService } from '@/features/project/projectService';
import { dirname, isWindowsPath, join, normalizeKey } from '@/platform/path';

export interface Referencer { path: string; root: string; assembly: string }

const MAX_PROJECTS = 64;

/**
 * Workspace projects that reference the CLASS LIBRARY `csproj`, directly or through other projects; applications first
 * (their output folder holds the complete dependency set). Empty for applications: their own output is complete.
 */
export async function referencingProjects(csproj: string): Promise<Referencer[]> {
  const isExe = (outputType: string | undefined): boolean => /^(win)?exe$/i.test(outputType ?? '');
  if (isExe((await projectService.loadProject(csproj)).properties.OutputType)) return [];
  const all: { path: string; assembly: string; exe: boolean; refs: string[] }[] = [];
  for (const ref of useProjects.getState().refs.slice(0, MAX_PROJECTS)) {
    const m = await projectService.loadProject(ref.path).catch(() => undefined);
    if (!m) continue;
    const refs = m.projectRefs.map((r) => {
      const raw = r.replace(/\\/g, '/');
      return normalizeKey(isWindowsPath(raw) || raw.startsWith('/') ? raw : join(dirname(ref.path), raw));
    });
    all.push({ path: ref.path, assembly: m.assemblyName || m.name, exe: isExe(m.properties.OutputType), refs });
  }
  const reached = new Set([normalizeKey(csproj)]);
  const found: typeof all = [];
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of all) {
      if (reached.has(normalizeKey(p.path)) || !p.refs.some((r) => reached.has(r))) continue;
      reached.add(normalizeKey(p.path));
      found.push(p);
      grew = true;
    }
  }
  return found.sort((a, b) => Number(b.exe) - Number(a.exe)).map((p) => ({ path: p.path, root: dirname(p.path), assembly: p.assembly }));
}
