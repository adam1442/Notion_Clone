import { create } from 'zustand';
import type { ServerCapabilities } from '../types';

export type ServerState = 'stopped' | 'starting' | 'initializing' | 'indexing' | 'ready' | 'crashed' | 'restarting';

export interface LanguageServerStatus {
  state: ServerState;
  serverId?: string;
  serverName?: string;
  progressMessage?: string;
  pid?: number;
  startedAt?: number;
  error?: string;
  retries: number;
  capabilities?: ServerCapabilities;
  /** True when the active server is the browser demo (heuristic) server. */
  demo: boolean;
}

export const useLanguageServerStatus = create<LanguageServerStatus>(() => ({ state: 'stopped', retries: 0, demo: false }));

export const patchServerStatus = (p: Partial<LanguageServerStatus>): void => useLanguageServerStatus.setState(p);
export const getServerStatus = (): LanguageServerStatus => useLanguageServerStatus.getState();
