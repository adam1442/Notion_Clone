import { platform } from '@/app/services';
import { getAction } from '@/actions/registry';
import { notify } from '@/state/notifications.store';

/**
 * Debug Test = VSTest host wait. `VSTEST_HOST_DEBUG=1` makes the test host print its process id and wait for a debugger.
 * ASSUMED output (verify on device, see WINDOWS_TEST_CHECKLIST “Agent 21”):
 *   Host debugging is enabled. Please attach debugger to testhost process to continue.
 *   Process Id: 12345, Name: dotnet
 */
export const HOST_PID_RE = /Process\s*Id\s*[:=]\s*(\d{1,10})\b/i;

export function parseHostPid(line: string): number | null {
  const m = HOST_PID_RE.exec(line);
  const pid = m ? Number(m[1]) : NaN;
  return Number.isFinite(pid) && pid > 0 ? pid : null;
}

/** Honest availability check: the debugger feature must be present and the platform must be able to run an adapter. */
export function debugSupport(): { ok: boolean; reason?: string } {
  if (!getAction('debug.attach')) return { ok: false, reason: 'The debugger is not available in this build.' };
  if (!platform().system.capabilities.nativeLsp) return { ok: false, reason: 'Debugging tests needs the desktop app (netcoredbg). The browser demo cannot attach to a process.' };
  return { ok: true };
}

export async function attachDebugger(pid: number): Promise<boolean> {
  const [{ DebugSession }, { useDebug }] = await Promise.all([import('@/features/debug/session'), import('@/features/debug/state')]);
  if (useDebug.getState().status !== 'idle') {
    notify({ kind: 'warning', title: 'Cannot debug the test', message: 'A debug session is already active. Stop it first.', timeoutMs: 4000 });
    return false;
  }
  await DebugSession.start(undefined, pid);
  return useDebug.getState().status !== 'idle';
}

/** After the test process is gone: end an attached session that is still open (detaches; the host is already dead). */
export async function endAttachedSession(): Promise<void> {
  const [{ DebugSession }, { useDebug }] = await Promise.all([import('@/features/debug/session'), import('@/features/debug/state')]);
  await new Promise((r) => setTimeout(r, 1500));
  const s = useDebug.getState();
  if (s.attached && s.status !== 'idle') await DebugSession.stop().catch(() => undefined);
}

export function debugSelfChecks(): string[] {
  const bad: string[] = [];
  if (parseHostPid('Process Id: 8344, Name: dotnet') !== 8344) bad.push('pid: dotnet');
  if (parseHostPid('Process Id: 12, Name: testhost') !== 12) bad.push('pid: testhost');
  if (parseHostPid('process id = 77') !== 77) bad.push('pid: lowercase');
  if (parseHostPid('Passed Ns.C.M [3 ms]') !== null) bad.push('pid: false positive');
  return bad;
}
