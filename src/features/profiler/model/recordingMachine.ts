import type { Session } from '../host/protocol';

/**
 * The recording life cycle as a pure state machine (idle → preparing → recording → stopping → analyzing → ready | failed).
 * The orchestrator (`session/recorder.ts`) only translates host events into these events, so every transition, including
 * failure at each step, cancel during analysis and "target exits while recording", is testable without a host.
 */
export type RecState = 'idle' | 'preparing' | 'recording' | 'stopping' | 'analyzing' | 'ready' | 'failed';
export type PreparingStep = 'checking' | 'building' | 'starting';

export interface RecFailure { code: string; message: string; hint: string }

export interface RecModel {
  state: RecState;
  step: PreparingStep | null;
  sessionId: string | null;
  pid: number | null;
  title: string;
  startedAtMs: number | null;
  elapsedMs: number;
  fileBytes: number;
  lostEvents: number | null;
  /** The app exited or a limit was hit while recording; the data is kept. */
  endedEarly: 'targetExited' | 'duration' | 'fileSize' | null;
  analyzePhase: string | null;
  analyzePercent: number | null;
  failure: RecFailure | null;
  /** The saved session once recording is over. */
  session: Session | null;
  /** Analysis was cancelled by the user: the session exists but has no analysis cache yet. */
  analysisCancelled: boolean;
}

export const IDLE: RecModel = {
  state: 'idle', step: null, sessionId: null, pid: null, title: '', startedAtMs: null, elapsedMs: 0, fileBytes: 0, lostEvents: null, endedEarly: null,
  analyzePhase: null, analyzePercent: null, failure: null, session: null, analysisCancelled: false,
};

export type RecEvent =
  | { type: 'prepare'; title: string }
  | { type: 'step'; step: PreparingStep }
  | { type: 'started'; sessionId: string; pid: number; atMs: number }
  | { type: 'progress'; elapsedMs: number; fileBytes: number; lostEvents: number | null }
  | { type: 'stop' }
  | { type: 'saved'; session: Session }
  | { type: 'analyzeProgress'; phase: string; percent: number | null }
  | { type: 'analyzed'; session?: Session }
  | { type: 'targetExited' }
  | { type: 'cancel' }
  | { type: 'fail'; failure: RecFailure }
  | { type: 'reset' };

export const isBusy = (s: RecState): boolean => s === 'preparing' || s === 'recording' || s === 'stopping' || s === 'analyzing';
export const canStart = (s: RecState): boolean => s === 'idle' || s === 'ready' || s === 'failed';

/** Pure reducer. An event that does not fit the current state is ignored (returns the same object). */
export function reduce(m: RecModel, e: RecEvent): RecModel {
  switch (e.type) {
    case 'prepare':
      return canStart(m.state) ? { ...IDLE, state: 'preparing', step: 'checking', title: e.title } : m;
    case 'step':
      return m.state === 'preparing' ? { ...m, step: e.step } : m;
    case 'started':
      return m.state === 'preparing' ? { ...m, state: 'recording', step: null, sessionId: e.sessionId, pid: e.pid, startedAtMs: e.atMs } : m;
    case 'progress':
      return m.state === 'recording' || m.state === 'stopping' ? { ...m, elapsedMs: Math.max(m.elapsedMs, e.elapsedMs), fileBytes: e.fileBytes, lostEvents: e.lostEvents ?? m.lostEvents } : m;
    case 'stop':
      if (m.state === 'recording') return { ...m, state: 'stopping' };
      // Stopping while still preparing is a cancel.
      return m.state === 'preparing' ? { ...IDLE } : m;
    case 'targetExited':
      return m.state === 'recording' ? { ...m, endedEarly: 'targetExited' } : m;
    case 'saved': {
      if (m.state !== 'recording' && m.state !== 'stopping') return m;
      const s = e.session;
      const endedEarly = m.endedEarly ?? (s.limitHit === 'targetExited' || s.limitHit === 'duration' || s.limitHit === 'fileSize' ? s.limitHit : null);
      return { ...m, state: 'analyzing', session: s, sessionId: s.sessionId, lostEvents: s.lostEvents ?? m.lostEvents, fileBytes: s.fileBytes || m.fileBytes, elapsedMs: Math.max(m.elapsedMs, s.durationMs), endedEarly, analyzePhase: null, analyzePercent: null };
    }
    case 'analyzeProgress':
      return m.state === 'analyzing' ? { ...m, analyzePhase: e.phase, analyzePercent: e.percent } : m;
    case 'analyzed':
      return m.state === 'analyzing' ? { ...m, state: 'ready', session: e.session ?? m.session, analyzePhase: null, analyzePercent: null, analysisCancelled: false } : m;
    case 'cancel':
      // Cancelling the analysis keeps the saved session; the user can analyze it again from the Sessions list.
      if (m.state === 'analyzing') return { ...m, state: 'ready', analyzePhase: null, analyzePercent: null, analysisCancelled: true };
      return m.state === 'preparing' ? { ...IDLE } : m;
    case 'fail':
      return isBusy(m.state) ? { ...m, state: 'failed', step: null, failure: e.failure, analyzePhase: null, analyzePercent: null } : m;
    case 'reset':
      return m.state === 'recording' || m.state === 'stopping' || m.state === 'preparing' || m.state === 'analyzing' ? m : { ...IDLE };
  }
}
