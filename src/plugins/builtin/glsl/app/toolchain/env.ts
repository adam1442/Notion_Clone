// Binds the toolchain core to the application: platform services (trust-guarded), settings and the output log.
import { platform } from '@/app/services';
import { getDoc } from '@/features/editor/service/documents';
import { getSetting } from '@/features/settings/api';
import { isTrusted } from '@/features/trust/trustCore';
import { join } from '@/platform/path';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { inferStage } from '../../engine/stage';
import { inferApi } from '../../editor/targets';
import { discoverTools } from '../../toolchain/discovery';
import type { DiscoveryEnv } from '../../toolchain/discovery';
import { parseToolOutput } from '../../toolchain/glslang';
import type { TargetId } from '../../toolchain/glslang';
import { provisionedTools } from '../../toolchain/provision';
import { ToolRunner } from '../../toolchain/run';
import type { ToolResult, ToolRun } from '../../toolchain/run';
import type { ToolId, ToolMap } from '../../toolchain/types';
import type { CompileContext, SourceFile, ValidationSettings } from '../../toolchain/validate';
import type { ValidatorMode } from '../../toolchain/scheduler';
import { activeController } from '../session';
import { appendOutput, useTools } from './store';

export const toolPathKey = (id: ToolId): string => `glsl.tools.${id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())}Path`;

function logRun(run: ToolRun, result: ToolResult): void {
  const name = run.command.slice(run.command.lastIndexOf('/') + 1);
  const text = `${result.stdout}\n${result.stderr}`.split('\n').filter((l) => l.trim());
  appendOutput([
    { kind: 'command', text: `${name} ${run.args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}  (${result.ms} ms, exit ${result.code ?? '—'})` },
    ...text.slice(0, 200).map((line) => {
      const found = parseToolOutput(line)[0];
      return { kind: found?.severity === 'error' ? ('error' as const) : ('out' as const), text: line };
    }),
  ]);
}

export const runner = new ToolRunner(() => platform().process, logRun);

export const dataDir = async (): Promise<string> => (await platform().system.info()).appDataDir;

export async function discoveryEnv(): Promise<DiscoveryEnv> {
  const p = platform();
  const info = await p.system.info();
  return {
    fs: p.fs,
    process: p.process,
    dataDir,
    settingPath: (id) => String(useSettings.getState().appValues[toolPathKey(id)] ?? ''),
    vulkanSdk: async () => (await p.system.env()).VULKAN_SDK ?? null,
    windows: info.os === 'windows',
    trusted: isTrusted(),
  };
}

let detection: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function onToolsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function detectTools(): Promise<void> {
  detection ??= (async () => {
    useTools.setState({ detecting: true });
    try {
      const env = await discoveryEnv();
      const [statuses, provisioned] = await Promise.all([discoverTools(env, runner), provisionedTools(env)]);
      useTools.setState({ statuses, installed: provisioned.installed });
    } catch (e) {
      appendOutput([{ kind: 'error', text: `Tool detection failed: ${e instanceof Error ? e.message : String(e)}` }]);
    } finally {
      useTools.setState({ detecting: false });
      detection = null;
      for (const listener of listeners) listener();
    }
  })();
  return detection;
}

export function toolMap(): ToolMap {
  const map: ToolMap = {};
  for (const s of useTools.getState().statuses) if (s.info) map[s.id] = s.info;
  return map;
}

export function compileContext(): CompileContext {
  const p = platform();
  return { process: p.process, fs: p.fs, runner, tools: toolMap(), tempDir: async () => join(await dataDir(), 'cache', 'shader-tools') };
}

export function validationSettings(): ValidationSettings {
  const root = useWorkspace.getState().root;
  const include = getSetting<string[]>('glsl.includePaths') ?? [];
  return {
    includeDirs: include.map((d) => (/^([A-Za-z]:|\/)/.test(d) || !root ? d : join(root, d))),
    defines: getSetting<string[]>('glsl.validator.defines') ?? [],
    spirvVal: getSetting<boolean>('glsl.validator.spirvVal') !== false,
    timeoutMs: (getSetting<number>('glsl.tools.timeoutSeconds') ?? 20) * 1000,
  };
}

export const validatorMode = (): ValidatorMode => getSetting<ValidatorMode>('glsl.validator.mode') ?? 'onSave';

export async function readSource(path: string): Promise<SourceFile> {
  const text = getDoc(path)?.model.getValue() ?? new TextDecoder().decode(await platform().fs.readBytes(path));
  const choice = activeController()?.targetFor(path) ?? {};
  return { path, text, stage: choice.stage ?? inferStage(path, text).stage };
}

const VULKAN_VERSIONS: Record<string, TargetId> = { '1.0': 'vk10', '1.3': 'vk11', '1.5': 'vk12', '1.6': 'vk13' };

export function targetFor(source: SourceFile): TargetId {
  const choice = activeController()?.targetFor(source.path) ?? {};
  if (inferApi(source.text, choice).api !== 'vulkan') return 'opengl';
  return VULKAN_VERSIONS[choice.spirvVersion ?? ''] ?? 'vk12';
}
