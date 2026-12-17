/** Project-system data model (agent 4). Pure types: no platform imports. */

export type WorkspaceKind = 'solution' | 'project' | 'folder';

export interface WorkspaceDescriptor {
  kind: WorkspaceKind;
  rootDir: string;
  /** .sln / .slnx / .slnf / .csproj … (undefined for plain folders). */
  entryPath?: string;
  name: string;
}

export interface SolutionFolder {
  id: string;
  name: string;
  parentId?: string;
  /** Absolute paths of "Solution Items". */
  files: string[];
}

export interface ProjectRef {
  id: string;
  name: string;
  /** Absolute path of the project file. */
  path: string;
  folderId?: string;
  typeGuid?: string;
}

export interface SolutionModel {
  path: string;
  name: string;
  format: 'sln' | 'slnx' | 'slnf';
  folders: SolutionFolder[];
  projects: ProjectRef[];
  configurations?: string[];
  /** Set for .slnf: the solution the filter points at. */
  filterOf?: string;
}

export type ProjectLanguage = 'csharp' | 'fsharp' | 'vb';
export type ProjectKind = 'console' | 'library' | 'web' | 'test' | 'wpf' | 'winforms' | 'blazor' | 'maui' | 'worker' | 'unknown';

export interface PackageRef {
  id: string;
  version?: string;
  /** Where the version comes from: the project file itself or Directory.Packages.props (CPM). */
  source: 'csproj' | 'cpm';
}

export interface CompileItem {
  include: string;
  link?: string;
  dependentUpon?: string;
}

export interface LaunchProfile {
  name: string;
  commandName?: string;
  applicationUrl?: string;
  launchBrowser?: boolean;
  launchUrl?: string;
  commandLineArgs?: string;
  executablePath?: string;
  workingDirectory?: string;
  environmentVariables?: Record<string, string>;
}

export interface ProjectModel {
  path: string;
  name: string;
  language: ProjectLanguage;
  style: 'sdk' | 'legacy';
  sdk?: string;
  targetFrameworks: string[];
  kind: ProjectKind;
  rootNamespace: string;
  assemblyName: string;
  packageRefs: PackageRef[];
  projectRefs: string[];
  frameworkRefs: string[];
  properties: Record<string, string>;
  compileItems?: CompileItem[];
  launchProfiles?: LaunchProfile[];
  /** Abs file → abs parent file, from every item type that has DependentUpon. */
  dependentUpon: Record<string, string>;
  /** Namespaces from `<Using Include>` items. */
  usings: string[];
  implicitUsings: boolean;
  nullable: boolean;
  langVersion?: string;
  /** Set when the file could not be parsed; the model is then a best-effort shell. */
  error?: string;
}

export const SOLUTION_EXTS = ['.sln', '.slnx', '.slnf'] as const;
export const PROJECT_EXTS = ['.csproj', '.fsproj', '.vbproj'] as const;
