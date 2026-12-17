import { buildServerEnv } from '../provisioning/serverEnv';
import { buildLegendMap } from '../semanticLegend';
import type { ServerProfile } from './types';

/** csharp-ls (`dotnet tool install -g csharp-ls`): push diagnostics, standard semantic legend, ready right after `initialized`. */
export const csharpLsProfile: ServerProfile = {
  id: 'csharp-ls',
  displayName: 'csharp-ls',
  transportKind: 'native',
  languages: ['csharp'],
  diagnosticsMode: 'push',
  readySignal: 'immediate',
  semanticTokenTypes: [],
  buildLaunch(ctx) {
    const s = ctx.settings;
    const env = buildServerEnv(s.memoryCapMb, s.extraEnv);
    const sln = ctx.workspace.kind === 'solution' && ctx.workspace.entryFile ? ['--solution', ctx.workspace.entryFile] : [];
    return { serverId: 'csharp-ls', command: s.csharpLsPath || 'csharp-ls', args: [...sln, '--loglevel', s.logLevel.toLowerCase()], cwd: ctx.workspace.root, env };
  },
  initializationOptions: () => ({ csharp: { applyFormattingOptions: true } }),
  async afterInitialized() {},
  settings: () => null,
  normalizeLegend: (legend) => buildLegendMap(legend),
};
