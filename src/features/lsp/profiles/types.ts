import type { LanguageServerLaunch } from '@/platform/types';
import type { LspClient } from '../LspClient';
import type { SemanticLegendMap } from '../semanticLegend';
import type { LspSettings } from '../settings';
import type { DotnetInfo, SemanticTokensLegend, WorkspaceDescriptor } from '../types';

export interface ProfileContext {
  workspace: WorkspaceDescriptor;
  settings: LspSettings;
  dotnetInfo: DotnetInfo;
  /** Writable directory for server logs (app data). */
  logDir: string;
}

/** Everything that differs between language servers lives behind this interface (and inside the profile files). */
export interface ServerProfile {
  id: 'roslyn' | 'csharp-ls' | 'demo';
  displayName: string;
  transportKind: 'native' | 'demo';
  /** Monaco language ids the server is asked about. */
  languages: readonly string[];
  diagnosticsMode: 'pull' | 'push';
  /** `immediate`: ready right after `afterInitialized`; otherwise wait for the server's own signal. */
  readySignal: 'immediate' | 'projectInitializationComplete';
  /** Extra (custom) token type names advertised in the client capabilities. */
  semanticTokenTypes: readonly string[];
  buildLaunch(ctx: ProfileContext): LanguageServerLaunch;
  initializationOptions(ctx: ProfileContext): unknown;
  afterInitialized(client: LspClient, ctx: ProfileContext): Promise<void>;
  /** Registers server-specific custom notifications/requests. */
  registerHandlers?(client: LspClient, ctx: ProfileContext): void;
  /** Answers `workspace/configuration` (return `null` for unknown sections). */
  settings(section: string, ctx: ProfileContext): unknown;
  normalizeLegend(legend: SemanticTokensLegend): SemanticLegendMap;
}
