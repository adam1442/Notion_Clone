import { create } from 'zustand';
import { useDebug } from '../debug/state';

/** PID of the debuggee, from the DAP `process` event (`systemProcessId`). Cleared when the debug session goes idle. ⏭ verify netcoredbg emits it. */
export const useDebugPid = create<{ pid?: number }>(() => ({}));

export function setDebugPid(pid: number | undefined): void { useDebugPid.setState({ pid }); }

useDebug.subscribe((s, prev) => { if (s.status === 'idle' && prev.status !== 'idle') setDebugPid(undefined); });
