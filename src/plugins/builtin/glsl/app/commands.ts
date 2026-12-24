// Command handlers and the Search Everywhere hook.
import { registerAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { getDocState } from '@/features/editor/service/documents';
import { useGroups } from '@/features/editor/service/groupsStore';
import { chooseDialog } from '@/features/project/dialogs';
import { PROVIDERS } from '@/features/search/controller';
import type { SearchResult } from '@/features/search/types';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { toDisposable } from '@/core/disposable';
import { stageFromFileName } from '../engine/stage';
import { PROGRAM_FILE } from '../editor/controller';
import { programBaseName } from '../editor/programs';
import type { IRange } from '../editor/protocol';
import { activeController } from './session';
import { chooseTarget } from './targetPicker';
import { pairedStage, SHADER_TEMPLATES } from './templates';
import type { ShaderTemplate } from './templates';
import type { PluginContext } from '@/plugins/api/types';

const activeShader = (): string | null => {
  const path = EditorService.activePath;
  return path && getDocState(path)?.languageId === 'glsl' ? path : null;
};

function activeEditor() {
  return EditorService.getEditorForGroup(useGroups.getState().focused);
}

async function createFile(path: string, text: string): Promise<void> {
  const fs = platform().fs;
  if (!(await fs.stat(path))) await fs.writeBytes(path, new TextEncoder().encode(text), { atomic: true });
  await EditorService.openFile(path);
}

async function newShader(template?: ShaderTemplate): Promise<void> {
  let chosen = template;
  if (!chosen) {
    const id = await chooseDialog({ title: 'New shader file', options: SHADER_TEMPLATES.map((t) => ({ id: t.id, label: `${t.label} (.${t.extension})` })) });
    chosen = SHADER_TEMPLATES.find((t) => t.id === id);
  }
  if (!chosen) return;
  const folder = useWorkspace.getState().root;
  const path = await platform().dialog.saveAs({ defaultPath: `${folder ? `${folder}/` : ''}shader.${chosen.extension}` });
  if (path) await createFile(path.replace(/\\/g, '/'), chosen.source);
}

async function createPaired(): Promise<void> {
  const path = activeShader();
  const stage = path ? stageFromFileName(path)?.stage : undefined;
  const other = stage ? pairedStage(stage) : null;
  const template = SHADER_TEMPLATES.find((t) => t.stage === other);
  if (!path || !template) return void notify({ kind: 'info', title: 'Create Paired Shader', message: 'Open a shader whose file name carries a stage (for example water.vert).' });
  const folder = path.slice(0, path.lastIndexOf('/'));
  await createFile(`${folder}/${programBaseName(path)}.${template.extension}`, template.source);
}

async function goToOtherStage(): Promise<void> {
  const path = activeShader();
  if (!path) return;
  const other = await activeController()?.otherStage(path);
  if (other) await EditorService.openFile(other);
  else notify({ kind: 'info', title: 'Go to Other Stage', message: 'No other stage of this program was found next to the file.', timeoutMs: 3500 });
}

async function editPrograms(): Promise<void> {
  const controller = activeController();
  const root = useWorkspace.getState().root;
  const path = activeShader();
  if (!controller || !root) return void notify({ kind: 'info', title: 'Shader programs', message: 'Open a folder and a shader file first.' });
  if ((await controller.host.readWorkspaceFile(PROGRAM_FILE).catch(() => null)) === null) {
    const files = path ? [path, ...(await controller.siblings(path))].map((f) => f.slice(root.length + 1)) : [];
    const programs = files.length ? [{ name: programBaseName(path!) ?? 'program', files }] : [];
    await controller.host.writeWorkspaceFile(PROGRAM_FILE, `${JSON.stringify({ programs }, null, 2)}\n`);
  }
  await EditorService.openFile(`${root}/.kekenik/${PROGRAM_FILE}`);
}

async function openReference(): Promise<void> {
  const controller = activeController();
  const editor = activeEditor();
  const model = editor?.getModel();
  const position = editor?.getPosition();
  if (!controller || !model || !position) return;
  const hover = await controller.request<{ contents: string[]; range: IRange }>('hover', model, { position });
  const url = /https:\/\/(?:registry\.khronos\.org|www\.khronos\.org|github\.com\/KhronosGroup)\/[^\s)\]>"]+/.exec(hover?.contents.join('\n') ?? '')?.[0];
  if (url) await platform().system.openExternal(url);
  else notify({ kind: 'info', title: 'GLSL reference', message: 'No reference page for the symbol at the caret.', timeoutMs: 3000 });
}

/** Adds shader symbols of the open documents to Search Everywhere ▸ Symbols. Restores the provider on dispose. */
function hookSymbolSearch() {
  const original = PROVIDERS.symbols;
  PROVIDERS.symbols = {
    ...original,
    async search(query, signal, onBatch, options) {
      let own: SearchResult[] = [];
      let others: SearchResult[] = [];
      const emit = (): void => onBatch([...own, ...others]);
      const controller = activeController();
      const shaders = (async () => {
        if (!controller?.client.openCount || !query.trim()) return;
        const found = await controller.client.request<{ name: string; kind: string; container: string; path: string; range: IRange | null }[]>('workspaceSymbols', '', { query });
        if (signal.aborted) return;
        own = (found ?? []).slice(0, 30).map((s): SearchResult => ({
          id: `glsl:${s.path}:${s.name}:${s.range?.startLineNumber}`,
          kind: 'symbol',
          title: s.name,
          detail: [s.container, EditorService.relativePath(s.path)].filter(Boolean).join('  ·  '),
          symbol: s.kind === 'struct' ? 'struct' : 'method',
          score: 1,
          group: 'Symbols',
          path: s.path,
          line: s.range?.startLineNumber,
          column: s.range?.startColumn,
          run: () => void EditorService.openFile(s.path, { line: s.range?.startLineNumber, column: s.range?.startColumn }),
        }));
        emit();
      })();
      await Promise.all([shaders, original.search(query, signal, (r) => { others = r; emit(); }, options)]);
    },
  };
  return toDisposable(() => {
    PROVIDERS.symbols = original;
  });
}

export function registerCommands(ctx: PluginContext): void {
  const run = (id: string, handler: () => unknown): void => void ctx.subscriptions.add(ctx.commands.register(id, handler));
  run('glsl.changeTarget', () => {
    const path = activeShader();
    return path ? chooseTarget(path) : undefined;
  });
  run('glsl.otherStage', goToOtherStage);
  run('glsl.createPaired', createPaired);
  run('glsl.editPrograms', editPrograms);
  run('glsl.openReference', openReference);
  run('glsl.quickDoc', () => {
    if (activeShader()) activeEditor()?.trigger('glsl', 'editor.action.showHover', {});
  });
  ctx.subscriptions.add(hookSymbolSearch());
  ctx.subscriptions.add(
    registerAction({ id: 'glsl.newShader', title: 'Shader File…', category: 'File', aliases: ['new shader', 'glsl', 'vertex shader', 'fragment shader', 'compute shader'], menu: { path: ['File', 'New'], order: 60, group: 'shader' }, run: () => newShader() }),
  );
}
