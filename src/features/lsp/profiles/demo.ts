import { getInlaySettings } from '@/features/inlay/settings';
import { buildLegendMap } from '../semanticLegend';
import { ROSLYN_TOKEN_TYPES } from '../semanticLegend';
import type { ServerProfile } from './types';

/** DEMO — heuristic. Speaks Roslyn-style semantics (custom legend, pull diagnostics, projectInitializationComplete) to exercise the whole stack. */
export const demoProfile: ServerProfile = {
  id: 'demo',
  displayName: 'Demo server (heuristic)',
  transportKind: 'demo',
  languages: ['csharp'],
  diagnosticsMode: 'pull',
  readySignal: 'projectInitializationComplete',
  semanticTokenTypes: ROSLYN_TOKEN_TYPES,
  buildLaunch: (ctx) => ({ serverId: 'demo', command: 'demo-server', args: [], cwd: ctx.workspace.root, env: {} }),
  initializationOptions: () => ({ demo: true }),
  async afterInitialized(client, ctx) {
    client.notify('solution/open', { solution: ctx.workspace.entryFile ?? ctx.workspace.root });
  },
  registerHandlers(client) {
    client.onNotification('workspace/projectInitializationComplete', () => client.signalReady());
  },
  settings(section, ctx) {
    if (section.includes('analyzer_diagnostics_scope')) return ctx.settings.analysisScope;
    if (section.includes('inlay_hints.dotnet_enable_inlay_hints_for_literal_parameters')) return getInlaySettings().paramNames;
    return null;
  },
  normalizeLegend: (legend) => buildLegendMap(legend),
};
