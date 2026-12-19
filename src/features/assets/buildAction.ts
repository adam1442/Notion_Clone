import { MsbuildXmlEditor, type EditResult } from '@/features/project/msbuildxml/editor';
import { editProjectFile, readFileText } from '@/features/project/msbuildxml/io';
import { diffRange } from '@/features/project/msbuildxml/format';
import { ASSET_TYPES, resolveAction } from './assetModel';

export type TargetAction = 'Resource' | 'Content' | 'EmbeddedResource' | 'None';
export interface BuildActionRequest {
  /** One or more project-relative paths (forward slashes) or an MSBuild glob such as `Images\**`. */
  patterns: string[];
  action: TargetAction;
  copy: 'PreserveNewest' | 'Always' | '';
  sdk: boolean;
}

const bs = (p: string): string => p.replace(/\//g, '\\');

/**
 * Re-points `patterns` to `action`, keeping the csproj formatting:
 *  1. drops existing exact items for the same pattern (Resource/Content/EmbeddedResource/None, Include or Remove),
 *  2. SDK projects: `None Remove` (the SDK globs every file as None, Visual Studio writes the same pair),
 *  3. adds `<Action Include=… />` (Content: with CopyToOutputDirectory).
 */
export function applyBuildAction(ed: MsbuildXmlEditor, req: BuildActionRequest): EditResult {
  let changed = false;
  for (const raw of req.patterns) {
    const p = bs(raw);
    for (const t of ['Resource', 'Content', 'EmbeddedResource', 'None']) {
      for (const spec of ['Include', 'Remove'] as const) {
        const r = ed.removeItem(t, spec, p);
        changed = changed || (r.ok && r.changed);
      }
    }
    if (req.action === 'None') continue; // back to the SDK default (or “not included” for legacy projects)
    if (req.sdk) {
      const r = ed.addItem('None', 'Remove', p);
      if (!r.ok && !/already exists/.test(r.error ?? '')) return r;
      changed = changed || r.changed;
    }
    const meta: [string, string][] = req.action === 'Content' && req.copy ? [['CopyToOutputDirectory', req.copy]] : [];
    const r = ed.addItem(req.action, 'Include', p, [], meta);
    if (!r.ok) return r;
    changed = changed || r.changed;
  }
  return { ok: true, changed };
}

export interface BuildPlan { ok: boolean; error?: string; before: string; after: string; removed: string; added: string; effective: string }

/** Dry run for the preview in the dialog. */
export async function planBuildAction(projectPath: string, req: BuildActionRequest, sampleRel: string): Promise<BuildPlan> {
  let text: string;
  try { text = (await readFileText(projectPath)).text; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e), before: '', after: '', removed: '', added: '', effective: '' }; }
  const ed = new MsbuildXmlEditor(text);
  const r = applyBuildAction(ed, req);
  if (!r.ok) return { ok: false, error: r.error, before: text, after: text, removed: '', added: '', effective: '' };
  const d = diffRange(text, ed.text);
  const eff = resolveAction(new MsbuildXmlEditor(ed.text).items().filter((i) => (ASSET_TYPES as readonly string[]).includes(i.type)), sampleRel, req.sdk);
  return { ok: true, before: text, after: ed.text, removed: d ? text.slice(d.start, d.end) : '', added: d?.text ?? '', effective: eff.action };
}

export const applyBuildActionToFile = (projectPath: string, req: BuildActionRequest): Promise<EditResult> =>
  editProjectFile(projectPath, `Build action ${req.action}: ${req.patterns.length > 1 ? `${req.patterns.length} files` : req.patterns[0]}`, (ed) => applyBuildAction(ed, req));

export function globSuggestions(rel: string): string[] {
  const i = rel.lastIndexOf('/');
  const dir = i > 0 ? rel.slice(0, i) : '';
  const ext = rel.slice(rel.lastIndexOf('.'));
  return [...new Set([bs(rel), dir ? `${bs(dir)}\\*${ext}` : `*${ext}`, dir ? `${bs(dir)}\\**` : '**\\*' + ext, `**\\*${ext}`])];
}
