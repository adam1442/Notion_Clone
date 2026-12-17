import { applyWorkspaceEdit } from '@/features/lsp/applyWorkspaceEdit';
import type { ProjectModel } from '@/features/project/types';
import type { TemplateDef } from '@/features/project/templates/types';
import { basename, dirname, join, relative, toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { planMergeDictionary } from './mergeDictionary';

export interface FsLike {
  stat(path: string): Promise<unknown>;
  readBytes(path: string): Promise<Uint8Array>;
  mkdir(path: string, recursive?: boolean): Promise<void>;
}
export interface PostIo {
  fs: FsLike;
  writeText(path: string, text: string): Promise<void>;
}

const decode = (b: Uint8Array): string => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);

const GENERIC_HEAD = `<ResourceDictionary xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
                    xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"`;

function style(cls: string): string {
  return `    <Style TargetType="{x:Type local:${cls}}">
        <Setter Property="Template">
            <Setter.Value>
                <ControlTemplate TargetType="{x:Type local:${cls}}">
                    <Border Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}">
                        <ContentPresenter />
                    </Border>
                </ControlTemplate>
            </Setter.Value>
        </Setter>
    </Style>`;
}

/** Creates `Themes/Generic.xaml` or merges the control's default style into the existing one (never duplicates). */
export async function ensureGenericXaml(io: PostIo, projectDir: string, ns: string, cls: string): Promise<'created' | 'merged' | 'exists'> {
  const path = join(projectDir, 'Themes', 'Generic.xaml');
  if (!(await io.fs.stat(path))) {
    await io.fs.mkdir(dirname(path), true);
    await io.writeText(path, `${GENERIC_HEAD}\n                    xmlns:local="clr-namespace:${ns}">\n${style(cls)}\n</ResourceDictionary>\n`);
    return 'created';
  }
  let text = decode(await io.fs.readBytes(path));
  if (text.includes(`{x:Type local:${cls}}`) || text.includes(`TargetType="{x:Type ${cls}}"`)) return 'exists';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  if (!/xmlns:local=/.test(text)) text = text.replace(/<ResourceDictionary\b/, `<ResourceDictionary xmlns:local="clr-namespace:${ns}"`);
  const i = text.lastIndexOf('</ResourceDictionary>');
  if (i < 0) return 'exists';
  text = `${text.slice(0, i).replace(/\s*$/, eol)}${style(cls).replace(/\n/g, eol)}${eol}${text.slice(i)}`;
  await io.writeText(path, text);
  return 'merged';
}

/** Adds a dictionary file to App.xaml (safe: re-parsed before writing, one undoable WorkspaceEdit). */
export async function addDictionaryToApp(appPath: string, dictPath: string, readText: (p: string) => Promise<string | undefined>): Promise<boolean> {
  const text = await readText(appPath);
  if (text === undefined) {
    notify({ kind: 'warning', title: 'Add to App.xaml', message: 'App.xaml could not be read.' });
    return false;
  }
  const source = relative(dirname(appPath), dictPath).replace(/\\/g, '/');
  const plan = planMergeDictionary(text, source);
  if (!plan.ok) {
    notify({ kind: 'warning', title: 'Add to App.xaml', message: plan.error });
    return false;
  }
  const lines = text.split('\n');
  const end = { line: lines.length - 1, character: lines[lines.length - 1].length };
  await applyWorkspaceEdit({ changes: { [toFileUri(appPath)]: [{ range: { start: { line: 0, character: 0 }, end }, newText: plan.text }] } }, { label: `Merged ${basename(dictPath)} into App.xaml`, verb: 'Add to App.xaml', toast: true });
  return true;
}

/** Called by the “New Item” flow after the files of a WPF template were written. */
export async function afterCreate(def: TemplateDef, created: string[], project: ProjectModel | undefined, io: PostIo): Promise<void> {
  try {
    if (def.id === 'wpf.customControl' && project) {
      const cs = created.find((p) => p.endsWith('.cs'));
      if (!cs) return;
      const text = decode(await io.fs.readBytes(cs));
      const cls = /\bclass\s+(\w+)/.exec(text)?.[1];
      const ns = /\bnamespace\s+([\w.]+)/.exec(text)?.[1] ?? project.name;
      if (!cls) return;
      const r = await ensureGenericXaml(io, dirname(project.path), ns, cls);
      if (r !== 'exists') notify({ kind: 'info', title: 'Custom control', message: `Themes/Generic.xaml ${r === 'created' ? 'created' : 'updated'} with the default style of ${cls}.`, timeoutMs: 6000 });
    }
    if (def.id.startsWith('wpf.dict')) {
      const xaml = created.find((p) => p.endsWith('.xaml'));
      const { getRuntime } = await import('../../project/runtime/service');
      const rt = getRuntime();
      const app = xaml ? rt?.projectFor(xaml)?.res.appFile()?.path : undefined;
      if (xaml && app && rt) notify({ kind: 'info', title: basename(xaml), message: 'Add this dictionary to the merged dictionaries of App.xaml?', timeoutMs: 15000, actions: [{ label: 'Add to App.xaml', run: () => void addDictionaryToApp(app, xaml, (p) => rt.readText(p)) }] });
    }
  } catch (e) {
    notify({ kind: 'warning', title: 'Template follow-up', message: String((e as Error).message ?? e) });
  }
}
