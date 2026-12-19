/**
 * Where does a property value come from? Evaluates this file, the Directory.Build.props chain (nearest file plus the
 * files it chains to via GetPathOfFileAbove) and the catalog's SDK defaults. This is an approximation of MSBuild
 * (no property functions, no Exists() conditions) and is labelled as such in the UI.
 */
import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';
import { findCpmFile } from '../../nuget/nugetService';
import { MsbuildXmlEditor, type PropInfo } from './editor';
import { readFileTextSafe } from './io';
import { attrOf, elementChildren } from './scan';
import { PROPERTY_BY_NAME } from './catalog/properties';

export type PropSource = 'file' | 'conditional' | 'props' | 'sdk' | 'unset';
export interface PropOrigin { source: PropSource; value?: string; file?: string; condition?: string }
export interface ImportInfo { kind: 'sdk' | 'import' | 'implicit'; target: string; exists?: boolean; condition?: string }

export interface ProjectContext {
  path: string;
  text: string;
  editor: MsbuildXmlEditor;
  inherited: Map<string, { value: string; file: string }>;
  propsFiles: string[];
  imports: ImportInfo[];
  cpmFile: string | null;
  sdk?: string;
  /** Edited with `parseError` set → the visual editor is read-only. */
  parseError?: string;
}

async function findUp(start: string, name: string): Promise<string | null> {
  const fs = platform().fs;
  let d = start;
  for (let i = 0; i < 64; i++) {
    const p = join(d, name);
    if (await fs.stat(p)) return p;
    const up = dirname(d);
    if (up === d) return null;
    d = up;
  }
  return null;
}

export async function loadProjectContext(path: string): Promise<ProjectContext> {
  const text = (await readFileTextSafe(path)) ?? '';
  const editor = new MsbuildXmlEditor(text);
  const inherited = new Map<string, { value: string; file: string }>();
  const propsFiles: string[] = [];
  let from = dirname(path);
  for (let i = 0; i < 6; i++) {
    const f = await findUp(from, 'Directory.Build.props');
    if (!f || propsFiles.includes(f)) break;
    propsFiles.push(f);
    const t = await readFileTextSafe(f);
    if (!t) break;
    const pe = new MsbuildXmlEditor(t);
    for (const p of pe.properties()) if (!p.conditional) inherited.set(p.name.toLowerCase(), { value: p.value, file: f });
    const chained = /GetPathOfFileAbove\(\s*Directory\.Build\.props/i.test(t);
    if (!chained) break;
    from = dirname(dirname(f));
  }
  const imports: ImportInfo[] = [];
  const root = editor.root;
  const sdk = root ? attrOf(root, 'Sdk')?.value : undefined;
  if (sdk) for (const s of sdk.split(';')) imports.push({ kind: 'sdk', target: s.trim() });
  if (root) {
    for (const el of elementChildren(root)) {
      if (el.lname === 'sdk') imports.push({ kind: 'sdk', target: attrOf(el, 'Name')?.value ?? '' });
      if (el.lname === 'import') imports.push({ kind: 'import', target: attrOf(el, 'Project')?.value ?? attrOf(el, 'Sdk')?.value ?? '', condition: attrOf(el, 'Condition')?.value });
    }
  }
  for (const f of propsFiles) imports.push({ kind: 'implicit', target: f, exists: true });
  const cpmFile = await findCpmFile(path).catch(() => null);
  if (cpmFile) imports.push({ kind: 'implicit', target: cpmFile, exists: true });
  return { path, text, editor, inherited, propsFiles, imports, cpmFile, sdk, parseError: editor.root ? editor.scan.issues[0]?.message : 'No <Project> element' };
}

export function originOf(ctx: ProjectContext, name: string): PropOrigin {
  const w = name.toLowerCase();
  const own = ctx.editor.properties().filter((p: PropInfo) => p.name.toLowerCase() === w);
  const plain = own.filter((p) => !p.conditional);
  if (plain.length) return { source: 'file', value: plain[plain.length - 1].value };
  const inh = ctx.inherited.get(w);
  if (inh) return { source: 'props', value: inh.value, file: inh.file };
  if (own.length) { const c = own[own.length - 1]; return { source: 'conditional', value: c.value, condition: c.ownCondition ?? c.groupCondition }; }
  const def = PROPERTY_BY_NAME.get(w)?.default;
  return def !== undefined ? { source: 'sdk', value: def } : { source: 'unset' };
}
