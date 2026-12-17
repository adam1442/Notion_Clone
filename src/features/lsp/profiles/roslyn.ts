import { buildServerEnv } from '../provisioning/serverEnv';
import { Emitter } from '@/core/events';
import { fromFileUri, join, toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { platformReady } from '@/app/services';
import { buildLegendMap, ROSLYN_TOKEN_TYPES } from '../semanticLegend';
import type { ProfileContext, ServerProfile } from './types';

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

/**
 * Roslyn language server (Microsoft.CodeAnalysis.LanguageServer). ALL server-specific strings live in this file.
 * UNVERIFIED against a real server in this sandbox (no .NET available): method names `solution/open`, `project/open`,
 * `workspace/projectInitializationComplete`, `workspace/_roslyn_projectNeedsRestore`, `window/_roslyn_showToast` and
 * the option keys below follow the vscode-csharp client.
 */
const OPTION_MAP = (ctx: ProfileContext): Record<string, unknown> => {
  const s = ctx.settings;
  const scope = s.analysisScope;
  const param = s.inlayParameterNames;
  const nonLiteral = param && !s.inlayParameterLiteralsOnly;
  return {
    'background_analysis.dotnet_analyzer_diagnostics_scope': s.analyzerDiagnostics ? scope : 'none',
    'background_analysis.dotnet_compiler_diagnostics_scope': scope,
    'completion.dotnet_show_name_completion_suggestions': true,
    'completion.dotnet_provide_regex_completions': true,
    'completion.dotnet_show_completion_items_from_unimported_namespaces': s.completionUnimportedTypes,
    'completion.dotnet_trigger_completion_in_argument_lists': true,
    'highlighting.dotnet_highlight_related_json_components': true,
    'highlighting.dotnet_highlight_related_regex_components': true,
    'inlay_hints.dotnet_enable_inlay_hints_for_parameters': param,
    'inlay_hints.dotnet_enable_inlay_hints_for_literal_parameters': param,
    'inlay_hints.dotnet_enable_inlay_hints_for_indexer_parameters': nonLiteral,
    'inlay_hints.dotnet_enable_inlay_hints_for_object_creation_parameters': nonLiteral,
    'inlay_hints.dotnet_enable_inlay_hints_for_other_parameters': nonLiteral,
    'inlay_hints.dotnet_suppress_inlay_hints_for_parameters_that_differ_only_by_suffix': true,
    'inlay_hints.dotnet_suppress_inlay_hints_for_parameters_that_match_argument_name': true,
    'inlay_hints.dotnet_suppress_inlay_hints_for_parameters_that_match_method_intent': true,
    'inlay_hints.csharp_enable_inlay_hints_for_types': s.inlayVariableTypes || s.inlayLambdaParameterTypes || s.inlayImplicitObjectCreation,
    'inlay_hints.csharp_enable_inlay_hints_for_implicit_variable_types': s.inlayVariableTypes,
    'inlay_hints.csharp_enable_inlay_hints_for_lambda_parameter_types': s.inlayLambdaParameterTypes,
    'inlay_hints.csharp_enable_inlay_hints_for_implicit_object_creation': s.inlayImplicitObjectCreation,
    'code_lens.dotnet_enable_references_code_lens': s.codeLens,
    'code_lens.dotnet_enable_tests_code_lens': false,
    'symbol_search.dotnet_search_reference_assemblies': true,
    'formatting.dotnet_organize_imports_on_format': s.organizeImportsOnFormat,
    'navigation.dotnet_navigate_to_decompiled_sources': false,
    'auto_insert.dotnet_enable_auto_insert': true,
    'projects.dotnet_enable_automatic_restore': true,
  };
};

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
      if (projects.length) client.notify('project/open', { projects: projects.map(toFileUri) });
      else client.signalReady();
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
    const key = section.replace(/^(csharp|dotnet|visual_basic)\|/, '');
    const v = OPTION_MAP(ctx)[key];
    return v === undefined ? null : v;
  },
  normalizeLegend: (legend) => buildLegendMap(legend),
};
