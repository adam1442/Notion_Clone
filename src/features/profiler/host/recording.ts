import { useProfilerHost } from '../store/hostStore';
import { ProfilerError, type ProfilerHostClient } from './client';
import type { Session, SessionStartParams, SessionStateEvent } from './protocol';

/**
 * Starting can build a suspended process; stopping waits for the runtime to write its method names, and for a heap
 * snapshot of the recorded app that is still running (which may itself take 5 minutes).
 */
const START_TIMEOUT_MS = 60_000;
const STOP_TIMEOUT_MS = 7 * 60_000;

export interface ActiveRecording {
  readonly sessionId: string;
  readonly pid: number;
  /** The final `saved` / `failed` event, whether stopped by the user, a limit or the app. Rejects if the host dies. */
  readonly finished: Promise<SessionStateEvent>;
  stop(): Promise<Session>;
}

const isFinal = (s: SessionStateEvent): boolean => s.state === 'saved' || s.state === 'failed';

/**
 * Starts a recording and keeps the host alive (no idle stop) until it ends.
 * `onState` also receives the events that arrive before `session.start` is answered.
 */
export async function startRecording(client: Pick<ProfilerHostClient, 'request' | 'on' | 'hold'>, params: SessionStartParams, onState?: (s: SessionStateEvent) => void): Promise<ActiveRecording> {
  const release = client.hold();
  let sessionId: string | null = null;
  const early: SessionStateEvent[] = [];
  let done!: (s: SessionStateEvent) => void;
  let fail!: (e: Error) => void;
  const finished = new Promise<SessionStateEvent>((resolve, reject) => { done = resolve; fail = reject; });
  finished.catch(() => undefined); // callers may never look at it

  const deliver = (s: SessionStateEvent): void => {
    onState?.(s);
    if (isFinal(s)) { cleanup(); done(s); }
  };
  const offState = client.on('session.state', (data) => {
    const s = data as SessionStateEvent;
    if (sessionId === null) early.push(s);
    else if (s.sessionId === sessionId) deliver(s);
  });
  const offHost = useProfilerHost.subscribe((state) => {
    if (sessionId !== null && (state.status === 'failed' || state.status === 'stopped')) {
      cleanup();
      fail(new ProfilerError('E_HOST_EXITED', state.message ?? 'The profiler stopped during the recording.'));
    }
  });
  function cleanup(): void {
    offState();
    offHost();
    release();
  }

  try {
    const result = await client.request('session.start', params, { timeoutMs: START_TIMEOUT_MS });
    sessionId = result.sessionId;
    early.filter((s) => s.sessionId === sessionId).forEach(deliver);
    return {
      sessionId: result.sessionId,
      pid: result.pid,
      finished,
      stop: async () => (await client.request('session.stop', { sessionId: result.sessionId, sessionsDir: null, workspaceKey: null }, { timeoutMs: STOP_TIMEOUT_MS })).session,
    };
  } catch (e) {
    cleanup();
    throw e;
  }
}
