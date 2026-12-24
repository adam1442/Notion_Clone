import { buildServerEnv } from '../provisioning/serverEnv';
import { Emitter } from '@/core/events';
import { fromFileUri, join, toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { platformReady } from '@/app/services';
import { roslynOptions, stripLanguagePrefix } from './roslynConfig';
import { buildLegendMap, ROSLYN_TOKEN_TYPES } from '../semanticLegend';
import type { ProfileContext, ServerProfile } from './types';
import type { WorkspaceDescriptor } from '../types';

/** Fired when Roslyn reports projects that need `dotnet restore` (agent 5 wires this to DotnetService). */
export const roslynEvents = { projectNeedsRestore: new Emitter<string[]>() };

const IGNORED_DIRS = new Set(['bin', 'obj', '.git', 'node_modules', '.vs', '.idea']);

async function findProjects(root: string): Promise<string[]> {
  const fs = (await platformReady).fs;
  const found: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 4 || found.length > 200) return;
    let entries;
    try {
      entries = await fs.readDir(dir);
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.kind === 'dir' && !IGNORED_DIRS.has(e.name)) await walk(e.path, depth + 1);
      else if (e.kind === 'file' && e.name.toLowerCase().endsWith('.csproj')) found.push(e.path);
    }
  };
  await walk(root, 0);
  return found;
}

/** Folder workspaces in which projects were found and opened. */
const foldersWithProjects = new WeakSet<WorkspaceDescriptor>();

/**
 * Roslyn language server (Microsoft.CodeAnalysis.LanguageServer). ALL server-specific strings live in this file.
 * UNVERIFIED against a real server in this sandbox (no .NET available): method names `solution/open`, `project/open`,
 * `workspace/projectInitializationComplete`, `workspace/_roslyn_projectNeedsRestore`, `window/_roslyn_showToast` and
 * the option keys below follow the vscode-csharp client.
 */
export const roslynProfile: ServerProfile = {
  id: 'roslyn',
  displayName: 'Roslyn Language Server',
  transportKind: 'native',
  languages: ['csharp', 'razor'],
  diagnosticsMode: 'pull',
  readySignal: 'projectInitializationComplete',
  semanticTokenTypes: ROSLYN_TOKEN_TYPES,
  buildLaunch(ctx) {
    const s = ctx.settings;
    const env = buildServerEnv(s.memoryCapMb, s.extraEnv);
    return {
      serverId: 'roslyn',
      command: s.dotnetPath || ctx.dotnetInfo.dotnetPath || 'dotnet',
      args: [s.roslynPath || 'Microsoft.CodeAnalysis.LanguageServer.dll', '--stdio', '--logLevel', s.logLevel, '--extensionLogDirectory', join(ctx.logDir, 'roslyn')],
      cwd: ctx.workspace.root,
      env,
    };
  },
  initializationOptions: () => ({}),
  async afterInitialized(client, ctx) {
    const { kind, entryFile, root } = ctx.workspace;
    if (kind === 'solution' && entryFile) client.notify('solution/open', { solution: toFileUri(entryFile) });
    else if (kind === 'project' && entryFile) client.notify('project/open', { projects: [toFileUri(entryFile)] });
    else {
      const projects = await findProjects(root);
      if (projects.length) {
        foldersWithProjects.add(ctx.workspace);
        // The server may already have asked for its configuration: make it ask again before the projects load.
        client.notify('workspace/didChangeConfiguration', { settings: null });
        client.notify('project/open', { projects: projects.map(toFileUri) });
      } else client.signalReady();
    }
  },
  registerHandlers(client) {
    client.onNotification('workspace/projectInitializationComplete', () => client.signalReady());
    client.onNotification<{ messageType?: number; message?: string }>('window/_roslyn_showToast', (p) =>
      notify({ kind: p.messageType === 1 ? 'error' : p.messageType === 2 ? 'warning' : 'info', title: p.message ?? 'Roslyn', timeoutMs: 6000 }),
    );
    client.onRequest<{ projectFilePaths?: string[] }, Record<string, never>>('workspace/_roslyn_projectNeedsRestore', (p) => {
      const files = (p.projectFilePaths ?? []).map((f) => (f.startsWith('file:') ? fromFileUri(f) : f));
      roslynEvents.projectNeedsRestore.fire(files);
      return {};
    });
  },
  settings(section, ctx) {
    const { kind, entryFile } = ctx.workspace;
    const loadsProjects = ((kind === 'solution' || kind === 'project') && !!entryFile) || foldersWithProjects.has(ctx.workspace);
    const v = roslynOptions(ctx.settings, loadsProjects)[stripLanguagePrefix(section)];
    return v === undefined ? null : v;
  },
  normalizeLegend: (legend) => buildLegendMap(legend),
};
