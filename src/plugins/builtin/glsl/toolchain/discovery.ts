// Where is each tool? Order: the user's setting → tools installed by the app → %VULKAN_SDK%\Bin → PATH.
import { join, normalize } from '@/platform/path';
import { provisionedTools } from './provision';
import type { ProvisionEnv } from './provision';
import { failureOf } from './run';
import type { ToolRunner } from './run';
import { TOOL_EXECUTABLES, TOOL_IDS } from './types';
import type { ToolId, ToolSource, ToolStatus } from './types';

export interface DiscoveryEnv extends ProvisionEnv {
  /** Paths from the APPLICATION settings layer only: a workspace must not be able to choose an executable. */
  settingPath(id: ToolId): string;
  vulkanSdk(): Promise<string | null>;
  windows: boolean;
  /** Versions are only queried in trusted workspaces (running a tool is running a program). */
  trusted: boolean;
}

const isFile = async (env: DiscoveryEnv, path: string): Promise<boolean> => (await env.fs.stat(path).catch(() => null))?.kind === 'file';

export function versionOf(output: string): string | null {
  const glslang = /Glslang Version:\s*(?:\d+:)?([\d.]+)/i.exec(output);
  if (glslang) return glslang[1];
  const spirvTools = /SPIRV-Tools\s+(v[\d.]+(?:-dev)?)/i.exec(output) ?? /SPIRV-Tools\s+([\d.]+)/i.exec(output);
  if (spirvTools) return spirvTools[1];
  const shaderc = /shaderc\s+(v[\d.]+)/i.exec(output);
  if (shaderc) return shaderc[1];
  return /\bv?(\d+\.\d+(?:\.\d+)*)/.exec(output)?.[1] ?? null;
}

async function locate(env: DiscoveryEnv, id: ToolId, provisioned: Partial<Record<ToolId, string>>): Promise<{ path: string; source: ToolSource } | { problem: string | null }> {
  const setting = env.settingPath(id).trim();
  if (setting) {
    const path = normalize(setting);
    // A configured path that does not exist is an error, not a reason to silently use another build.
    return (await isFile(env, path)) ? { path, source: 'setting' } : { problem: `The configured path does not exist: ${setting}` };
  }
  const own = provisioned[id];
  if (own) return { path: own, source: 'provisioned' };
  const sdk = await env.vulkanSdk();
  if (sdk) {
    for (const name of TOOL_EXECUTABLES[id]) {
      const path = join(normalize(sdk), env.windows ? 'Bin' : 'bin', env.windows ? `${name}.exe` : name);
      if (await isFile(env, path)) return { path, source: 'vulkan-sdk' };
    }
  }
  for (const name of TOOL_EXECUTABLES[id]) {
    const found = await env.process.which(name).catch(() => null);
    if (found) return { path: normalize(found), source: 'path' };
  }
  return { problem: null };
}

export async function discoverTools(env: DiscoveryEnv, runner: ToolRunner): Promise<ToolStatus[]> {
  const provisioned = await provisionedTools(env);
  return Promise.all(
    TOOL_IDS.map(async (id): Promise<ToolStatus> => {
      const found = await locate(env, id, provisioned.tools);
      if (!('path' in found)) return { id, info: null, problem: found.problem ?? provisioned.problems[id] ?? null };
      let version: string | null = null;
      let problem: string | null = null;
      if (env.trusted) {
        const result = await runner.run({ command: found.path, args: ['--version'], timeoutMs: 8_000 });
        problem = failureOf(id, result);
        if (!problem) version = versionOf(`${result.stdout}\n${result.stderr}`);
      }
      return { id, info: problem ? null : { id, path: found.path, source: found.source, version }, problem };
    }),
  );
}
