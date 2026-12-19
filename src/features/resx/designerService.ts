import { platform } from '@/app/services';
import { getSetting } from '@/features/settings/api';
import { computeNamespace } from '@/features/project/namespaceService';
import { projectService } from '@/features/project/projectService';
import { editProjectFile, readFileText, readFileTextSafe, writeFileText } from '@/features/project/msbuildxml/io';
import { MsbuildXmlEditor } from '@/features/project/msbuildxml/editor';
import { basename, dirname, join, normalizeKey, relative } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { designerClassName, generateDesigner, isGeneratedDesigner } from './designer';
import { parseResx } from './resxDoc';
import { discoverGroup } from './resxGroup';
import type { ProjectModel } from '@/features/project/types';

const GENERATORS = ['ResXFileCodeGenerator', 'PublicResXFileCodeGenerator'];
const bs = (p: string): string => p.replace(/\//g, '\\');

export interface DesignerPlan {
  project: ProjectModel;
  neutral: string;
  designerPath: string;
  generator: string | null;
  access: 'internal' | 'public';
  /** csproj already declares Generator + LastGenOutput for this file. */
  declared: boolean;
}

/** Reads the csproj metadata of a resx (Generator / LastGenOutput) with the format-preserving MSBuild editor. */
export async function planDesigner(resxPath: string, forceAccess?: 'internal' | 'public'): Promise<DesignerPlan | null> {
  const g = await discoverGroup(resxPath);
  const project = await projectService.ensureProjectForFile(g.neutral);
  if (!project) return null;
  const text = await readFileTextSafe(project.path);
  let generator: string | null = null;
  let last = '';
  if (text) {
    const ed = new MsbuildXmlEditor(text);
    const rel = normalizeKey(relative(dirname(project.path), g.neutral));
    const hit = ed.items('EmbeddedResource').find((i) => normalizeKey(i.value.replace(/\\/g, '/')) === rel);
    generator = hit?.meta.Generator ?? hit?.attrs.Generator ?? null;
    last = hit?.meta.LastGenOutput ?? hit?.attrs.LastGenOutput ?? '';
  }
  const isGen = !!generator && GENERATORS.includes(generator);
  const access = forceAccess ?? (generator === 'PublicResXFileCodeGenerator' ? 'public' : isGen ? 'internal' : (getSetting<string>('resx.designerAccess') === 'public' ? 'public' : 'internal'));
  const designerPath = join(g.dir, last ? last.replace(/\\/g, '/') : `${g.name}.Designer.cs`);
  return { project, neutral: g.neutral, designerPath, generator: isGen ? generator : null, access, declared: isGen && !!last };
}

/** True when saving this resx should regenerate its Designer (setting on + csproj uses a ResX generator). */
export async function shouldAutoGenerate(resxPath: string): Promise<boolean> {
  if (getSetting<string>('resx.designerMode') !== 'onSave') return false;
  const plan = await planDesigner(resxPath).catch(() => null);
  return !!plan?.generator;
}

/** Adds Generator/LastGenOutput (EmbeddedResource) and AutoGen/DesignTime/DependentUpon (Compile) for SDK-style projects. */
export async function ensureProjectMetadata(plan: DesignerPlan): Promise<string | null> {
  if (plan.project.style === 'legacy') return 'Legacy (non-SDK) project: the csproj was left untouched.';
  const dir = dirname(plan.project.path);
  const resxRel = bs(relative(dir, plan.neutral));
  const desRel = bs(relative(dir, plan.designerPath));
  const gen = plan.access === 'public' ? 'PublicResXFileCodeGenerator' : 'ResXFileCodeGenerator';
  let problem: string | null = null;
  const r = await editProjectFile(plan.project.path, 'Resource Designer metadata', (ed) => {
    const find = (type: string, rel: string) => ed.items(type).find((i) => normalizeKey(i.value.replace(/\\/g, '/')) === normalizeKey(rel.replace(/\\/g, '/')));
    const res = find('EmbeddedResource', resxRel);
    const meta: Record<string, string | null> = { Generator: gen, LastGenOutput: basename(plan.designerPath) };
    if (res) {
      const patch: Record<string, string | null> = {};
      for (const [k, v] of Object.entries(meta)) if ((res.meta[k] ?? res.attrs[k]) !== v && !(k === 'Generator' && res.meta.Generator && GENERATORS.includes(res.meta.Generator))) patch[k] = v;
      if (Object.keys(patch).length && res.spec) ed.updateItem('EmbeddedResource', res.spec, res.value, patch);
    } else ed.addItem('EmbeddedResource', 'Update', resxRel, [], [['Generator', gen], ['LastGenOutput', basename(plan.designerPath)]]);
    if (!find('Compile', desRel)) {
      const a = ed.addItem('Compile', 'Update', desRel, [], [['AutoGen', 'True'], ['DesignTime', 'True'], ['DependentUpon', basename(plan.neutral)]]);
      if (!a.ok) problem = a.error ?? 'Could not add the Compile item.';
    }
  });
  return r.ok ? problem : (r.error ?? 'csproj edit failed');
}

export type DesignerOutcome = 'written' | 'unchanged' | 'cancelled' | 'error';

export async function generateDesignerFor(resxPath: string, o: { silent?: boolean; access?: 'internal' | 'public'; withMetadata?: boolean } = {}): Promise<DesignerOutcome> {
  try {
    const plan = await planDesigner(resxPath, o.access);
    if (!plan) {
      if (!o.silent) notify({ kind: 'warning', title: 'Generate Designer', message: 'No project owns this .resx file.' });
      return 'error';
    }
    const fs = platform().fs;
    const resx = parseResx((await readFileText(plan.neutral)).text);
    if (!resx.ok) {
      if (!o.silent) notify({ kind: 'error', title: 'Generate Designer', message: resx.error ?? 'Invalid .resx.' });
      return 'error';
    }
    const ns = await computeNamespace(plan.designerPath);
    const className = designerClassName(basename(plan.neutral, '.resx'));
    const existing = (await fs.stat(plan.designerPath)) ? await readFileTextSafe(plan.designerPath) : null;
    if (existing !== null && !isGeneratedDesigner(existing)) {
      if (o.silent) return 'cancelled';
      const { confirmBox } = await import('./resxDialogs');
      const ok = await confirmBox('Overwrite Designer file?', `${basename(plan.designerPath)} does not look generated (no <auto-generated> header). Overwrite it with the generated resource class?`, 'Overwrite');
      if (!ok) return 'cancelled';
    }
    const code = generateDesigner({
      namespace: ns.namespace || ns.rootNamespace || 'Resources',
      className,
      resourceBase: `${ns.namespace || ns.rootNamespace}.${basename(plan.neutral, '.resx')}`,
      access: plan.access,
      strings: resx.entries.filter((e) => e.isString && e.hasValue).map((e) => ({ name: e.name, value: e.value })),
      eol: ns.eol,
    });
    let outcome: DesignerOutcome = 'unchanged';
    if (existing === null) {
      await fs.writeBytes(plan.designerPath, new TextEncoder().encode(`\uFEFF${code}`));
      outcome = 'written';
    } else if (existing.replace(/^\uFEFF/, '') !== code) {
      const err = await writeFileText(plan.designerPath, (existing.startsWith('\uFEFF') ? '\uFEFF' : '') + code, 'Generate resource Designer');
      if (err) throw new Error(err);
      outcome = 'written';
    }
    if (o.withMetadata || (!plan.declared && !o.silent)) {
      const msg = await ensureProjectMetadata(plan);
      if (msg) notify({ kind: 'info', title: 'Generate Designer', message: msg });
    }
    if (!o.silent) notify({ kind: 'success', title: 'Designer generated', message: `${basename(plan.designerPath)} · ${plan.access} class ${className} in ${ns.namespace}`, timeoutMs: 3500 });
    return outcome;
  } catch (e) {
    notify({ kind: 'error', title: 'Generate Designer failed', message: e instanceof Error ? e.message : String(e) });
    return 'error';
  }
}
