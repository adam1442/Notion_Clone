import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { confirmDialog } from '@/features/project/dialogs';
import { MsbuildXmlEditor } from '@/features/project/msbuildxml/editor';
import { editProjectFile, readFileText, writeFileText } from '@/features/project/msbuildxml/io';
import { projectService } from '@/features/project/projectService';
import { dirname, isUnder, join, relative } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import type { AssetItem } from './assetModel';

export const ASSET_MIME = 'application/x-kekenik-asset';
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface ProjectCtx { path: string; dir: string; assembly: string; sdk: boolean }

export const relUri = (a: Pick<AssetItem, 'rel'>): string => `/${a.rel}`;
export const packUri = (a: Pick<AssetItem, 'rel'>, assembly: string): string => `pack://application:,,,/${assembly};component/${a.rel}`;

/** Source value for `xamlPath`: `/rel` inside the same project, otherwise the full pack URI of the asset's assembly. */
export function sourceFor(xamlPath: string, asset: AssetItem, project: ProjectCtx): string {
  const owner = projectService.getProjectForFile(xamlPath);
  return !owner || owner.path.toLowerCase() === project.path.toLowerCase() ? relUri(asset) : packUri(asset, project.assembly);
}

export async function copyText(text: string, what: string): Promise<void> {
  notify(await writeClipboard(text) ? { kind: 'info', title: 'Assets', message: `${what} copied.`, timeoutMs: 2500 } : { kind: 'error', title: 'Assets', message: 'Clipboard is not available.' });
}

/** Inserts text at the caret (or the drop position) of the active XAML editor. */
export function insertIntoXaml(text: string, at?: { lineNumber: number; column: number }): boolean {
  const ed = EditorService.activeEditor;
  const p = EditorService.activePath;
  if (!ed || !p || !/\.(xaml|axaml)$/i.test(p)) { notify({ kind: 'info', title: 'Assets', message: 'Place the caret in a XAML editor first.' }); return false; }
  const pos = at ?? ed.getPosition();
  if (!pos) return false;
  const range = at ? { startLineNumber: pos.lineNumber, startColumn: pos.column, endLineNumber: pos.lineNumber, endColumn: pos.column } : (ed.getSelection() ?? { startLineNumber: pos.lineNumber, startColumn: pos.column, endLineNumber: pos.lineNumber, endColumn: pos.column });
  ed.executeEdits('assets.insert', [{ range, text, forceMoveMarkers: true }]);
  ed.focus();
  return true;
}

export const imageTag = (src: string): string => `<Image Source="${src}" />`;

export interface UsageHit { path: string; line: number; preview: string; strong: boolean }

/** Text search for the path variants (strong) and the bare file name (weak) in XAML, C#, csproj and friends. */
export async function findUsages(project: ProjectCtx, a: AssetItem, signal: AbortSignal, limit = 300): Promise<UsageHit[]> {
  const full = [a.rel, a.rel.replace(/\//g, '\\')].map(esc);
  const q = (pattern: string) => ({ root: project.dir, pattern, isRegex: true, caseSensitive: false, wholeWord: false, include: ['**/*.xaml', '**/*.axaml', '**/*.cs', '**/*.csproj', '**/*.props', '**/*.targets', '**/*.json', '**/*.vb'], exclude: ['**/bin/**', '**/obj/**', '**/.git/**'], respectGitignore: true, maxResults: limit });
  const hits = new Map<string, UsageHit>();
  const run = async (pattern: string, strong: boolean): Promise<void> => {
    for await (const batch of platform().search.findInFiles(q(pattern), signal)) {
      for (const m of batch) {
        const k = `${m.path}:${m.line}`;
        if (!hits.has(k) || strong) hits.set(k, { path: m.path, line: m.line, preview: m.preview.trim().slice(0, 200), strong });
      }
      if (hits.size >= limit) return;
    }
  };
  await run(full.join('|'), true);
  await run(esc(a.name), false);
  return [...hits.values()].sort((x, y) => Number(y.strong) - Number(x.strong) || x.path.localeCompare(y.path) || x.line - y.line);
}

export async function deleteAsset(project: ProjectCtx, a: AssetItem): Promise<boolean> {
  const ac = new AbortController();
  const hits = await findUsages(project, a, ac.signal, 50).catch(() => []);
  const strong = hits.filter((h) => h.strong && !/\.(csproj|props|targets)$/i.test(h.path));
  const ok = await confirmDialog({
    title: 'Delete asset',
    message: `Move ${a.rel} to the recycle bin?${strong.length ? `\n\n${strong.length} reference(s) still use it, for example ${strong[0].path}:${strong[0].line}.` : '\n\nNo references to the path were found.'}\nExplicit project items for the file are removed too.`,
    confirmLabel: 'Delete',
  });
  if (!ok) return false;
  await editProjectFile(project.path, `Remove asset ${a.rel}`, (ed) => {
    const p = a.rel.replace(/\//g, '\\');
    for (const t of ['Resource', 'Content', 'EmbeddedResource', 'None']) for (const s of ['Include', 'Remove'] as const) ed.removeItem(t, s, p);
  });
  await platform().fs.remove(a.path, { toTrash: true });
  return true;
}

/** Renames the file and (optionally) rewrites path references found in project files, XAML and C#. */
export async function renameAsset(project: ProjectCtx, a: AssetItem, newName: string, updateRefs: boolean, hits: UsageHit[]): Promise<string | null> {
  const dir = dirname(a.path);
  const target = join(dir, newName);
  if (await platform().fs.stat(target)) return `${newName} already exists.`;
  const oldRel = a.rel;
  const newRel = `${oldRel.slice(0, oldRel.lastIndexOf('/') + 1)}${newName}`;
  if (updateRefs) {
    const files = [...new Set(hits.filter((h) => h.strong).map((h) => h.path))];
    const re = new RegExp(`${esc(oldRel)}|${esc(oldRel.replace(/\//g, '\\'))}`, 'gi');
    for (const f of files) {
      const cur = await readFileText(f).catch(() => null);
      if (!cur) continue;
      const next = cur.text.replace(re, (m) => (m.includes('\\') ? newRel.replace(/\//g, '\\') : newRel));
      const err = await writeFileText(f, next, `Rename asset ${oldRel} → ${newRel}`);
      if (err) return err;
    }
  }
  await platform().fs.rename(a.path, target);
  EditorService.renameFile(a.path, target);
  return null;
}

export function projectCtx(projectPath: string): ProjectCtx | null {
  const m = projectService.getLoaded(projectPath);
  if (!m) return null;
  return { path: projectPath, dir: dirname(projectPath), assembly: m.assemblyName || m.name, sdk: m.style === 'sdk' };
}

export const isInProject = (project: ProjectCtx, file: string): boolean => isUnder(project.dir, file);
export const relIn = (project: ProjectCtx, file: string): string => relative(project.dir, file).replace(/\\/g, '/');
export { MsbuildXmlEditor };
