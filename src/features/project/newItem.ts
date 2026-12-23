/** "New" item creation: name parsing/validation, template rendering with automatic namespaces, legacy project updates, Undo. */
import { sdkInfoFrom } from '@/features/dotnet/sdkRuntime';
import { platform, platformReady } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { readText, writeText } from '@/platform/fsUtils';
import { basename, dirname, isUnder, join, relative } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { addItemsToLegacyProject, specFor, type ItemSpec } from './legacyProjectEdit';
import { isValidIdentifier, sanitizeIdentifier } from './namespace';
import { computeNamespace } from './namespaceService';
import { reloadProject } from './projectStore';
import { projectService } from './projectService';
import { templateText, testFrameworkOf } from './templates/library';
import { renderTemplate } from './templates/render';
import type { TemplateDef } from './templates/types';
import { highestModernTfm } from './tfm';
import type { ProjectModel } from './types';

const TEST_USINGS = { xunit: 'Xunit', nunit: 'NUnit.Framework', mstest: 'Microsoft.VisualStudio.TestTools.UnitTesting' } as const;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export interface ParsedName { dirs: string[]; stem: string; fileName: string }

/** "Sub/Folder/Name" (also `\`): folders + final name; the template extension is appended when missing. */
export function parseNewName(input: string, def: TemplateDef): ParsedName {
  const parts = input.trim().split(/[\\/]+/).filter((p) => p.length > 0);
  if (def.nameKind === 'folder') return { dirs: parts.slice(0, -1), stem: parts[parts.length - 1] ?? '', fileName: parts[parts.length - 1] ?? '' };
  const last = parts.pop() ?? '';
  const ext = def.extension;
  const hasExt = ext !== '' && last.toLowerCase().endsWith(ext.toLowerCase()) && last.length > ext.length;
  const stem = hasExt ? last.slice(0, last.length - ext.length) : last;
  return { dirs: parts, stem, fileName: ext === '' || hasExt ? last : last + ext };
}

export interface NameCheck { error?: string; warning?: string }

export function validateNewName(input: string, def: TemplateDef): NameCheck {
  if (input.trim() === '') return { error: '' };
  const all = input.trim().split(/[\\/]+/).filter(Boolean);
  for (const seg of all) {
    if (/[<>:"|?*\u0000-\u001f]/.test(seg)) return { error: 'The name contains invalid characters: < > : " | ? *' };
    if (seg === '.' || seg === '..') return { error: 'Relative segments (. and ..) are not allowed' };
    if (/[ .]$/.test(seg)) return { error: 'A name cannot end with a space or a dot' };
    if (RESERVED.test(seg)) return { error: `“${seg}” is a reserved name` };
  }
  if (input.length > 240) return { error: 'The path is too long' };
  const p = parseNewName(input, def);
  if (def.anyExtension) {
    const dot = p.stem.lastIndexOf('.');
    const hasExt = dot > 0 || (dot === 0 && p.stem.length > 1);
    if (!hasExt) return { warning: `“${p.stem}” has no extension — the file will be created without one (type e.g. ${p.stem}.txt to give it one)` };
  }
  if (def.nameKind === 'type' && p.stem) {
    if (!isValidIdentifier(p.stem)) {
      return { warning: `“${p.stem}” is not a valid C# identifier — the type will be named ${sanitizeIdentifier(p.stem)}` };
    }
  }
  return {};
}

async function dotnetInfo(): Promise<{ sdk: string; tfm: string }> {
  let stdout: string | undefined;
  try {
    stdout = (await platform().process.run({ command: 'dotnet', args: ['--list-sdks'], timeoutMs: 4000 })).stdout;
  } catch { /* no dotnet */ }
  // W5: parsed by a pure function (prereleases, paths, several majors); an SDK that is not installed is never claimed (sdk '' = none).
  const info = sdkInfoFrom(stdout);
  return { sdk: info.sdk, tfm: info.tfm };
}

const hasPkg = (project: ProjectModel | undefined, re: RegExp): boolean => (project?.packageRefs ?? []).some((p) => re.test(p.id));

export interface CreateRequest { template: TemplateDef; targetDir: string; name: string; options?: Record<string, boolean> }
export interface CreateResult { created: string[]; main?: string }

export async function nameCollisions(req: CreateRequest): Promise<string | undefined> {
  const fs = (await platformReady).fs;
  const parsed = parseNewName(req.name, req.template);
  const dir = join(req.targetDir, ...parsed.dirs);
  if (req.template.nameKind === 'folder') return (await fs.stat(join(dir, parsed.stem))) ? `“${parsed.stem}” already exists` : undefined;
  for (const f of req.template.files) {
    if (f.if && !req.options?.[f.if]) continue;
    const fileName = f.name.replace('$FILE$', parsed.stem);
    if (await fs.stat(join(dir, fileName))) return `“${fileName}” already exists`;
  }
  return undefined;
}

export async function createFromTemplate(req: CreateRequest): Promise<CreateResult> {
  const fs = (await platformReady).fs;
  const def = req.template;
  const parsed = def.fixedName ? { dirs: [], stem: def.fileNameDefault, fileName: def.fileNameDefault } : parseNewName(req.name, def);
  if (!parsed.stem) throw new Error('Name is empty');
  let baseDir = req.targetDir;
  const owner = await projectService.ensureProjectForFile(join(baseDir, 'x'), useWorkspace.getState().root);
  if (def.subdir && owner) baseDir = join(dirname(owner.path), def.subdir);
  const dir = join(baseDir, ...parsed.dirs);

  if (def.nameKind === 'folder') {
    await fs.mkdir(join(dir, parsed.stem), true);
    EditorService.revealInExplorer(join(dir, parsed.stem));
    return { created: [join(dir, parsed.stem)] };
  }
  const clash = await nameCollisions({ ...req, name: parsed.dirs.concat(parsed.fileName).join('/') });
  if (clash) throw new Error(clash);

  const info = await computeNamespace(join(dir, 'x.cs'));
  const project: ProjectModel | undefined = info.project;
  const needsDotnet = def.category === 'Config';
  const dn = needsDotnet ? await dotnetInfo() : { sdk: '', tfm: 'net11.0' };
  if (needsDotnet && !dn.sdk && /global/i.test(def.id)) throw new Error('No installed .NET SDK was detected (dotnet --list-sdks). Install an SDK first, then create global.json.');
  const tfm = highestModernTfm(project?.targetFrameworks ?? []) ?? project?.targetFrameworks[0] ?? dn.tfm;
  let user = 'user';
  try { user = basename((await platform().system.info()).homeDir) || user; } catch { /* keep */ }
  const razorNsDiffers = info.namespace !== info.razorDefault;
  const files = renderTemplate(
    def,
    templateText,
    {
      name: parsed.stem,
      namespace: info.namespace,
      style: info.style,
      flags: { TOOLKIT: hasPkg(project, /^CommunityToolkit\.Mvvm$/i), PRISM: hasPkg(project, /^Prism\./i), REACTIVEUI: hasPkg(project, /^ReactiveUI/i), NULLABLE: project?.nullable ?? true, IMPLICIT_USINGS: !!project?.implicitUsings, NAMESPACE_DIRECTIVE: razorNsDiffers, CODE_BLOCK: !req.options?.codeBehind },
      vars: { PROJECT: project?.name ?? useWorkspace.getState().name ?? parsed.stem, TFM: tfm, TFMVER: tfm.replace(/^net/, '').replace(/-.*$/, ''), USER: user, ROOTNS: info.rootNamespace, SDK: dn.sdk },
      usings: def.id === 'cs.test' ? [TEST_USINGS[testFrameworkOf(project)]] : (def.usings ?? []),
      implicit: info.implicit,
      indent: info.indent,
      eol: info.eol,
    },
    req.options,
    testFrameworkOf(project),
  );

  await fs.mkdir(dir, true);
  const created: string[] = [];
  for (const f of files) {
    const path = join(dir, f.name);
    await writeText(fs, path, f.text);
    created.push(path);
  }
  if (def.id.startsWith('wpf.')) void import('@/features/xaml/x3/templates/postCreate').then((m) => m.afterCreate(def, created, project, { fs, writeText: (p, t) => writeText(fs, p, t) }));
  const main = files.find((f) => f.main) ?? files[0];
  const mainPath = main ? join(dir, main.name) : undefined;

  let undoProject: (() => Promise<void>) | undefined;
  if (project?.style === 'legacy') undoProject = await updateLegacyProject(project, created);

  if (mainPath) {
    void EditorService.openFile(mainPath, { line: main.caret?.line, column: main.caret?.column });
    EditorService.revealInExplorer(mainPath);
  }
  if (undoProject) {
    const restore = undoProject;
    notify({
      kind: 'info', title: `${basename(project?.path ?? 'Project')} updated`, message: `Added ${created.length} item(s) to the project file.`, timeoutMs: 10000,
      actions: [{ label: 'Undo', run: () => void undoCreation(created, restore) }],
    });
  }
  return { created, main: mainPath };
}

async function undoCreation(paths: string[], restoreProject: () => Promise<void>): Promise<void> {
  const fs = (await platformReady).fs;
  for (const p of paths) {
    await EditorService.closeTab(p).catch(() => false);
    await fs.remove(p).catch(() => undefined);
  }
  await restoreProject();
}

/** Adds `<Compile Include>` (+ DependentUpon, Page for XAML …) to a legacy csproj, preserving EOL/indent/BOM. */
async function updateLegacyProject(project: ProjectModel, created: string[]): Promise<(() => Promise<void>) | undefined> {
  const fs = (await platformReady).fs;
  const pdir = dirname(project.path);
  const specs: ItemSpec[] = [];
  const names = created.map((p) => basename(p));
  for (const p of created) {
    if (!isUnder(pdir, p)) continue;
    const n = basename(p);
    const parent = names.find((o) => o !== n && n.startsWith(`${o}.`) && /^(\.cs|\.vb|\.css)$/i.test(n.slice(o.length)));
    specs.push(specFor(relative(pdir, p), parent));
  }
  if (specs.length === 0) return undefined;
  const original = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await fs.readBytes(project.path));
  const { text, added } = addItemsToLegacyProject(original, specs);
  if (added.length === 0) return undefined;
  await writeText(fs, project.path, text);
  await reloadProject(project.path);
  return async () => {
    await writeText(fs, project.path, original);
    await reloadProject(project.path);
  };
}

export { readText };
