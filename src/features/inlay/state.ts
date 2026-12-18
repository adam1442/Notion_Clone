import { create } from 'zustand';

/** What the active server can do for inlay hints (written by the LSP adapter, read by the settings page + status widget). */
interface InlayServerState {
  /** null = no server running yet. */
  supported: boolean | null;
  serverName: string;
  serverId: string;
  /** Built-in basic hints are registered (server has none). */
  basicActive: boolean;
}

export const useInlayServer = create<InlayServerState>(() => ({ supported: null, serverName: '', serverId: '', basicActive: false }));
export const setInlayServer = (p: Partial<InlayServerState>): void => useInlayServer.setState(p);

/** The permanent explanation shown in Settings and the status widget when the server has no inlayHintProvider. */
export function unsupportedMessage(serverName: string): string {
  return `Inlay hints are not supported by ${serverName || 'this language server'}. Use Roslyn LS (Settings ▸ Build, Execution, Deployment ▸ Language Servers), or enable the built-in basic hints.`;
}
