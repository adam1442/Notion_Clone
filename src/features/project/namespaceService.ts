/** computeNamespace(filePath): owning project → root namespace → folder segments → style (editorconfig / TFM / LangVersion). */
import { getEditorConfig } from '@/features/editor/service/documents';
import { dirname, relative } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { composeNamespace, decideNamespaceStyle, folderSegments, implicitUsingsFor, sanitizeIdentifier, type NamespaceStyle } from './namespace';
import { projectService } from './projectService';
import type { ProjectModel } from './types';

export interface NamespaceInfo {
  namespace: string;
  /** What the Razor compiler would use (no ignored folders) — `@namespace` is only emitted when it differs. */
  razorDefault: string;
  style: NamespaceStyle;
  project?: ProjectModel;
  rootNamespace: string;
  implicit: Set<string>;
  indent: string;
  eol: '\n' | '\r\n';
}

export async function computeNamespace(filePath: string): Promise<NamespaceInfo> {
  const wsRoot = useWorkspace.getState().root;
  const project = await projectService.ensureProjectForFile(filePath, wsRoot);
  const dir = dirname(filePath);
  let raw: Record<string, string | undefined> = {};
  try {
    raw = ((await (await getEditorConfig()).resolve(filePath)) as unknown as { raw?: Record<string, string> }).raw ?? {};
  } catch { /* no editorconfig */ }

  let rootNamespace: string;
  let segments: string[];
  let razorSegments: string[];
  if (project) {
    rootNamespace = project.rootNamespace;
    const pdir = dirname(project.path);
    segments = folderSegments(pdir, dir);
    const rel = relative(pdir, dir);
    razorSegments = !rel || rel.startsWith('..') ? [] : rel.split('/').filter(Boolean);
  } else {
    // No project: the workspace folder name plays the role of the root namespace.
    const base = wsRoot ?? dirname(filePath);
    rootNamespace = sanitizeIdentifier(base.slice(base.lastIndexOf('/') + 1) || 'App');
    segments = folderSegments(base, dir);
    razorSegments = segments;
  }
  const namespace = composeNamespace(rootNamespace, segments);
  const unit = raw.indent_style === 'tab' ? '\t' : ' '.repeat(Math.max(1, Math.min(8, Number(raw.indent_size) || 4)));
  return {
    namespace,
    razorDefault: composeNamespace(rootNamespace, razorSegments),
    style: decideNamespaceStyle(raw.csharp_style_namespace_declarations, project?.targetFrameworks ?? [], project?.langVersion),
    project,
    rootNamespace,
    implicit: project ? implicitUsingsFor(project) : new Set(),
    indent: unit,
    eol: raw.end_of_line === 'crlf' ? '\r\n' : '\n',
  };
}
