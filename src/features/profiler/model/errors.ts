import { ERROR_HINTS } from '../host/protocol';
import { STRINGS } from '../strings';
import type { RecFailure } from './recordingMachine';

/** What a failure card can offer next to its text. */
export type FixAction = 'trust' | 'locateHost' | 'showLog' | 'retry' | 'restart' | 'openBuild' | 'openSettings' | 'openSessions' | 'none';

export interface FriendlyError { code: string; message: string; hint: string; actions: FixAction[] }

const ACTIONS: Record<string, FixAction[]> = {
  E_NOT_TRUSTED: ['trust'],
  E_DISABLED: ['openSettings'],
  E_HOST_MISSING: ['locateHost', 'showLog'],
  E_HOST_EXITED: ['restart', 'showLog'],
  E_PROTOCOL_VERSION: ['showLog'],
  E_BUILD_FAILED: ['openBuild', 'retry'],
  E_LOW_DISK: ['openSessions', 'openSettings'],
  E_LOW_MEMORY: ['retry'],
  E_TARGET_NOT_FOUND: ['retry'],
  E_TIMEOUT: ['retry', 'showLog'],
  E_INTERNAL: ['showLog', 'retry'],
  E_SESSION_CORRUPT: ['openSessions'],
  E_SESSION_NOT_FOUND: ['openSessions'],
  E_BUSY: ['retry'],
};

/** Codes the IDE itself raises (not in the host's list). */
const OWN: Record<string, { message: string; hint: string }> = {
  E_BUILD_FAILED: { message: 'The project did not build, so it cannot be profiled.', hint: 'Fix the build errors in the Build window and record again.' },
  E_NO_OUTPUT: { message: 'The built app was not found.', hint: 'Build the project once (Build ▸ Build Project) and try again.' },
  E_NO_PID: { message: 'The app did not start in time.', hint: 'Look at the Run window for the reason, then try again.' },
  E_NO_WORKSPACE: { message: 'No folder is open.', hint: 'Open a .NET project or solution first.' },
  E_NO_TARGET: { message: 'Nothing was chosen to profile.', hint: 'Choose a project or a running app in the header.' },
};

/** Maps anything thrown while recording to a friendly message (never a raw stack trace). */
export function describeError(e: unknown): FriendlyError {
  const o = (e ?? {}) as { code?: unknown; message?: unknown; hint?: unknown };
  const code = typeof o.code === 'string' ? o.code : 'E_INTERNAL';
  const own = OWN[code];
  const rawMessage = typeof o.message === 'string' ? o.message.trim() : '';
  // Host messages are already written for users; unknown JS errors are not, so they get the generic text.
  const message = own ? (rawMessage && code !== 'E_INTERNAL' ? rawMessage : own.message) : typeof o.code === 'string' && rawMessage ? rawMessage : 'Something went wrong inside the profiler.';
  const hint = (typeof o.hint === 'string' && o.hint) || own?.hint || ERROR_HINTS[code] || ERROR_HINTS.E_INTERNAL || '';
  return { code, message, hint, actions: ACTIONS[code] ?? ['showLog'] };
}

export const toFailure = (e: unknown): RecFailure => { const f = describeError(e); return { code: f.code, message: f.message, hint: f.hint }; };

export const ACTION_LABEL: Record<FixAction, string> = {
  trust: 'Trust this folder…', locateHost: 'Locate ProfilerHost…', showLog: 'Show log', retry: 'Try again', restart: 'Restart profiler',
  openBuild: 'Show build output', openSettings: 'Open settings', openSessions: 'Manage sessions', none: '',
};

/** Status-based card for the host (not trusted, missing…). `null` = the host is fine. */
export function hostProblem(status: string): { title: string; text: string; actions: FixAction[] } | null {
  if (status === 'untrusted') return { title: STRINGS.ui.trust.title, text: STRINGS.ui.trust.text, actions: ['trust'] };
  if (status === 'missing') return { title: STRINGS.ui.missing.title, text: STRINGS.ui.missing.text, actions: ['locateHost', 'showLog'] };
  if (status === 'disabled') return { title: STRINGS.host.disabled, text: ERROR_HINTS.E_DISABLED ?? '', actions: ['openSettings'] };
  if (status === 'unsupported') return { title: ERROR_HINTS.E_UNSUPPORTED_RUNTIME ?? '', text: '', actions: ['showLog'] };
  if (status === 'failed') return { title: STRINGS.host.startFailed, text: STRINGS.host.crashLoop, actions: ['restart', 'showLog'] };
  return null;
}
