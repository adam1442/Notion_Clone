import { create } from 'zustand';
import type { EnvCheckResult, HelloResult } from '../host/protocol';

export type HostStatus = 'stopped' | 'starting' | 'ready' | 'missing' | 'untrusted' | 'disabled' | 'unsupported' | 'failed';

export interface HostState {
  status: HostStatus;
  /** Plain-language explanation for every state that is not healthy. */
  message?: string;
  hint?: string;
  path?: string;
  hello?: HelloResult;
  env?: EnvCheckResult;
  checking: boolean;
}

export const INITIAL_HOST_STATE: HostState = { status: 'stopped', checking: false };

/** Components subscribe with selectors so that only what they show re-renders. */
export const useProfilerHost = create<HostState>(() => ({ ...INITIAL_HOST_STATE }));

export const patchHostState = (p: Partial<HostState>): void => useProfilerHost.setState(p);
