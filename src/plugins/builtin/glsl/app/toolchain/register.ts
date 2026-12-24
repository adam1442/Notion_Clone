// Wires the toolchain and the preview into the application. Everything registered here is undone on disable.
import type * as Monaco from 'monaco-editor';
import { registerAction } from '@/actions/registry';
import type { ActionDescriptor } from '@/actions/types';
import { platform } from '@/app/services';
import { toDisposable } from '@/core/disposable';
import { registerDocBar } from '@/features/editor/ui/docBars';
import { EditorService } from '@/features/editor/service/EditorService';
import { clearExtraProblems } from '@/features/problems/extra';
import { registerSettings } from '@/features/settings/registry';
import { useTrust } from '@/features/trust/trustCore';
import type { PluginContext } from '@/plugins/api/types';
import { toolWindows } from '@/shell/toolWindows';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { PACKAGES } from '../../toolchain/provision';
import type { ToolId } from '../../toolchain/types';
import { activeController } from '../session';
import { detectTools, onToolsChanged, toolMap, validatorMode } from './env';
import { startExternalValidation } from './external';
import type { ExternalValidation } from './external';
import { PREVIEW_WINDOW, showPreview } from './preview';
import * as service from './service';
import { ShaderBar } from './ShaderBar';
import { toolSettingDefinitions } from './settings';
import { revealSourceLine, startLineLinking } from './views';

const PROMPT_KEY = 'toolsPromptShown';
const MENU = ['Tools', 'Shaders'];

let validation: ExternalValidation | null = null;

interface ShaderCommand {
  id: string;
  title: string;
  /** Any of these tools makes the command available; none = always. */
  needs: ToolId[];
  /** Also in the editor context menu (for this language). */
  context?: 'glsl' | 'spirv-asm';
  /** Needs an active shader (or SPIR-V assembly) file. */
  file?: 'glsl' | 'spirv-asm';
  run(path: string): unknown;
}

const COMPILERS: ToolId[] = ['glslang', 'glslc'];

const COMMANDS: ShaderCommand[] = [
  { id: 'glsl.validate', title: 'Validate Shader File', needs: COMPILERS, context: 'glsl', file: 'glsl', run: (p) => (service.showTools('output'), validation?.validateNow(p)) },
  { id: 'glsl.validateMatrix', title: 'Validate Shader for All Targets', needs: ['glslang'], context: 'glsl', file: 'glsl', run: service.validateMatrix },
  { id: 'glsl.compileSpirv', title: 'Compile to SPIR-V', needs: COMPILERS, context: 'glsl', file: 'glsl', run: service.compileCurrent },
  { id: 'glsl.disassemble', title: 'Disassemble SPIR-V', needs: ['spirv-dis'], context: 'glsl', file: 'glsl', run: service.disassembleCurrent },
  { id: 'glsl.optimize', title: 'Optimize SPIR-V for Performance (-O)', needs: ['spirv-opt'], context: 'glsl', file: 'glsl', run: (p) => service.optimizeCurrent(p, '-O') },
  { id: 'glsl.optimizeSize', title: 'Optimize SPIR-V for Size (-Os)', needs: ['spirv-opt'], context: 'glsl', file: 'glsl', run: (p) => service.optimizeCurrent(p, '-Os') },
  { id: 'glsl.crossCompile', title: 'Cross-Compile Shader (GLSL / HLSL / MSL / ESSL)…', needs: ['spirv-cross'], context: 'glsl', file: 'glsl', run: service.crossCompileCurrent },
  { id: 'glsl.reflect', title: 'Show Shader Reflection', needs: [], context: 'glsl', file: 'glsl', run: service.reflectCurrent },
  { id: 'glsl.assemble', title: 'Assemble SPIR-V', needs: ['spirv-as'], context: 'spirv-asm', file: 'spirv-asm', run: service.assembleCurrent },
  { id: 'glsl.goToSourceLine', title: 'Go to Shader Source Line', needs: [], context: 'spirv-asm', file: 'spirv-asm', run: (p) => revealSourceLine(p, EditorService.activeEditor?.getPosition()?.lineNumber ?? 1) },
  { id: 'glsl.validateAll', title: 'Validate All Shaders in Workspace', needs: COMPILERS, run: service.validateAll },
  { id: 'glsl.compileAll', title: 'Compile All Shaders to SPIR-V', needs: COMPILERS, run: service.compileAll },
  { id: 'glsl.cleanOutputs', title: 'Clean Shader Outputs', needs: [], run: service.cleanOutputs },
  { id: 'glsl.preview', title: 'Open Shader Preview', needs: [], context: 'glsl', run: () => showPreview() },
  { id: 'glsl.tools.show', title: 'Open Shader Tools Window', needs: [], run: () => service.showTools('output') },
  { id: 'glsl.tools.install', title: 'Install Khronos Shader Tools…', needs: [], run: service.installTools },
  { id: 'glsl.tools.detect', title: 'Re-detect Shader Tools', needs: [], run: () => (service.showTools('provisioning'), detectTools()) },
];

const languageOf = (path: string): string | undefined => EditorService.getDocument(path)?.model.getLanguageId();

function activeFile(language: 'glsl' | 'spirv-asm'): string | null {
  const path = EditorService.activePath;
  return path && languageOf(path) === language ? path : null;
}

/** Registers the commands whose tools exist; returns a disposer. */
function registerCommands(monaco: typeof Monaco): () => void {
  const tools = toolMap();
  const disposables: { dispose(): void }[] = [];
  let order = 1;
  for (const command of COMMANDS) {
    if (command.needs.length && !command.needs.some((id) => tools[id])) continue;
    const run = (): void => void command.run(command.file ? (activeFile(command.file) ?? '') : (EditorService.activePath ?? ''));
    const action: ActionDescriptor = {
      id: command.id,
      title: command.title,
      category: 'GLSL',
      menu: { path: MENU, order: order++, group: command.file ? 'file' : 'workspace' },
      enabled: command.file ? () => activeFile(command.file!) !== null : undefined,
      run,
    };
    disposables.push(registerAction(action));
    if (command.context) {
      disposables.push(
        monaco.editor.addEditorAction({
          id: `${command.id}.context`,
          label: command.title,
          precondition: `editorLangId == ${command.context}`,
          contextMenuGroupId: '8_shader',
          contextMenuOrder: order,
          run,
        }),
      );
    }
  }
  return () => disposables.forEach((d) => d.dispose());
}

async function offerInstallation(ctx: PluginContext): Promise<void> {
  const p = platform();
  if ((await p.system.info()).os !== 'windows' || !useTrust.getState().trusted) return;
  if (toolMap().glslang || toolMap().glslc || (await ctx.storage.get<boolean>(PROMPT_KEY))) return;
  await ctx.storage.set(PROMPT_KEY, true);
  notify({
    kind: 'info',
    title: 'Authoritative shader validation',
    message: `The Khronos tools (${PACKAGES.map((x) => x.title).join(', ')}) add compiler diagnostics and SPIR-V views. Nothing is downloaded unless you choose to.`,
    actions: [{ label: 'Install…', run: () => void service.installTools() }],
    timeoutMs: 0,
  });
}

/** Called once Monaco and the editor controller exist. */
export function startToolchain(ctx: PluginContext, monaco: typeof Monaco): void {
  const controller = activeController();
  if (!controller) return;
  const own = (dispose: () => void): void => void ctx.subscriptions.add(toDisposable(dispose));

  const settings = registerSettings(toolSettingDefinitions());
  const windows = [
    toolWindows.register({ id: service.TOOL_WINDOW, category: 'Tools', title: 'Shader Tools', description: 'Shader compiler output, validation, reflection and tool installation.', icon: 'wrench', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 280, component: () => import('./ToolsPanel') }),
    toolWindows.register({ id: PREVIEW_WINDOW, category: 'Tools', title: 'Shader Preview', description: 'Live WebGL2 preview of fragment shaders.', icon: 'eye', anchor: 'right', stripeGroup: 'top', defaultSize: 440, component: () => import('../preview/PreviewPanel') }),
  ];
  const bar = registerDocBar('glsl.shader', ShaderBar);
  const linking = startLineLinking(monaco);
  validation = startExternalValidation(monaco, controller);

  let unregister = registerCommands(monaco);
  const offTools = onToolsChanged(() => {
    unregister();
    unregister = registerCommands(monaco);
    validation?.revalidate();
  });

  // Double-clicking a `.spv` shows its disassembly.
  const opened = (path: string): void => void (/\.spv$/i.test(path) && service.openSpv(path));
  const offOpen = EditorService.onDidOpen(({ path }) => opened(path));

  let relevant = relevantSettings();
  const offSettings = useSettings.subscribe(() => {
    const next = relevantSettings();
    if (next === relevant) return;
    const pathsChanged = next.split('\n')[0] !== relevant.split('\n')[0];
    relevant = next;
    if (pathsChanged) void detectTools();
    else validation?.revalidate();
  });
  const offTrust = useTrust.subscribe((s, previous) => void (s.trusted !== previous.trusted && void detectTools()));

  own(() => {
    offTools();
    offOpen();
    offSettings();
    offTrust();
    unregister();
    service.cancelInstall();
    service.cancelBatch();
    clearExtraProblems(service.BATCH_OWNER);
    validation?.dispose();
    validation = null;
    linking.dispose();
    bar?.dispose();
    for (const w of windows) w.dispose();
    settings.dispose();
  });

  void detectTools().then(() => {
    const path = EditorService.activePath;
    if (path) opened(path);
    void offerInstallation(ctx);
  });
}

/** First line: tool paths; second line: everything that only needs a new validation. */
function relevantSettings(): string {
  const { values, appValues } = useSettings.getState();
  const paths = Object.entries(appValues).filter(([k]) => k.startsWith('glsl.tools.') && k.endsWith('Path'));
  return `${JSON.stringify(paths)}\n${JSON.stringify([validatorMode(), values['glsl.validator.defines'], values['glsl.validator.spirvVal'], values['glsl.includePaths'], values['glsl.defaultTarget']])}`;
}
