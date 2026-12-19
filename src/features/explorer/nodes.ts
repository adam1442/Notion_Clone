export type NodeKind =
  | 'solution' | 'solutionFolder' | 'project' | 'deps' | 'frameworks' | 'packages' | 'projects'
  | 'framework' | 'package' | 'projectRef' | 'dir' | 'file' | 'member' | 'generated' | 'more' | 'message' | 'root';

export interface ExpNode {
  id: string;
  kind: NodeKind;
  name: string;
  /** File-system path (dir / file / project / solution items). */
  path?: string;
  /** `undefined` = leaf. `[]` = expandable (not loaded yet when `loaded` is false). */
  children?: ExpNode[];
  loaded?: boolean;
  parent?: ExpNode;
  /** Owning project file (dirs/files/dependencies inside a project). */
  projectPath?: string;
  secondary?: string;
  error?: string;
  /** Free-form payload: package id/version, nested flag, solution-folder id, hidden count … */
  data?: Record<string, string | number | boolean | undefined>;
}

export const isPhysical = (n: ExpNode): boolean => (n.kind === 'dir' || n.kind === 'file') && !!n.path;
export const isFsNode = (n: ExpNode): boolean => !!n.path && (n.kind === 'dir' || n.kind === 'file' || n.kind === 'project' || n.kind === 'solution' || (n.kind === 'root'));
export const idOfDir = (p: string): string => `dir:${p}`;
export const idOfFile = (p: string): string => `file:${p}`;
export const idOfProject = (p: string): string => `proj:${p}`;
