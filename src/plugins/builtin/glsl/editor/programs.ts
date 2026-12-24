// Which files form one shader program. Automatic: same folder and base name (`water.vert` + `water.frag`,
// `water.vs.glsl` + `water.fs.glsl`). `.kekenik/shader-programs.json` overrides the guess.
import { stageFromFileName } from '../engine/stage';

export interface ProgramGroup {
  name: string;
  files: string[];
}

const dirOf = (p: string): string => p.slice(0, p.lastIndexOf('/'));
const nameOf = (p: string): string => p.slice(p.lastIndexOf('/') + 1);

/** `water.vs.glsl` → `water`; null when the name carries no stage. */
export function programBaseName(path: string): string | null {
  const stage = stageFromFileName(path);
  if (!stage) return null;
  return nameOf(path).split('.').slice(0, stage.viaDoubleExtension ? -2 : -1).join('.').toLowerCase();
}

const STAGE_ORDER = ['task', 'mesh', 'vertex', 'tess_control', 'tess_evaluation', 'geometry', 'fragment', 'compute', 'raygen', 'intersection', 'anyhit', 'closesthit', 'miss', 'callable'];
const rank = (p: string): number => STAGE_ORDER.indexOf(stageFromFileName(p)?.stage ?? '');

export function parseProgramFile(text: string): ProgramGroup[] {
  try {
    const value = JSON.parse(text) as { programs?: ProgramGroup[] };
    return (value.programs ?? []).filter((g) => typeof g.name === 'string' && Array.isArray(g.files));
  } catch {
    return [];
  }
}

/** The other files of `path`'s program. `folder` lists the files next to it (absolute paths). */
export function siblingsOf(path: string, folder: readonly string[], userGroups: readonly ProgramGroup[], workspaceRoot: string | null): string[] {
  const relative = workspaceRoot && path.startsWith(`${workspaceRoot}/`) ? path.slice(workspaceRoot.length + 1) : path;
  const group = userGroups.find((g) => g.files.includes(relative));
  if (group) return group.files.filter((f) => f !== relative).map((f) => (workspaceRoot && !/^([A-Za-z]:)?\//.test(f) ? `${workspaceRoot}/${f}` : f));
  const base = programBaseName(path);
  if (base === null) return [];
  return folder.filter((f) => f !== path && dirOf(f) === dirOf(path) && programBaseName(f) === base && rank(f) !== rank(path)).sort((a, b) => rank(a) - rank(b));
}

/** The next stage after `path` in pipeline order, wrapping around. */
export function nextStage(path: string, siblings: readonly string[]): string | null {
  if (!siblings.length) return null;
  const sorted = [...siblings].sort((a, b) => rank(a) - rank(b));
  return sorted.find((s) => rank(s) > rank(path)) ?? sorted[0];
}
