import { describe, expect, it } from 'vitest';
import type { Session } from '@/features/profiler/host/protocol';
import { IDLE, canStart, isBusy, reduce, type RecEvent, type RecModel } from '@/features/profiler/model/recordingMachine';

const session = (over: Partial<Session> = {}): Session => ({ sessionId: 's1', durationMs: 5000, fileBytes: 1000, lostEvents: 0, limitHit: null, ...over } as Session);
const run = (events: RecEvent[], from: RecModel = IDLE): RecModel => events.reduce(reduce, from);
const failure = { code: 'E_X', message: 'm', hint: 'h' };
const prepared = (): RecModel => run([{ type: 'prepare', title: 'App' }]);
const recording = (): RecModel => run([{ type: 'step', step: 'starting' }, { type: 'started', sessionId: 's1', pid: 7, atMs: 100 }], prepared());

describe('recording state machine', () => {
  it('walks idle → preparing → recording → stopping → analyzing → ready', () => {
    let m = prepared();
    expect([m.state, m.step]).toEqual(['preparing', 'checking']);
    m = run([{ type: 'step', step: 'building' }], m);
    expect(m.step).toBe('building');
    m = run([{ type: 'started', sessionId: 's1', pid: 7, atMs: 1 }], m);
    expect([m.state, m.pid, m.step]).toEqual(['recording', 7, null]);
    m = run([{ type: 'progress', elapsedMs: 3000, fileBytes: 50, lostEvents: 2 }], m);
    expect([m.elapsedMs, m.lostEvents]).toEqual([3000, 2]);
    m = run([{ type: 'stop' }], m);
    expect(m.state).toBe('stopping');
    m = run([{ type: 'saved', session: session({ lostEvents: 4 }) }], m);
    expect([m.state, m.lostEvents, m.elapsedMs]).toEqual(['analyzing', 4, 5000]);
    m = run([{ type: 'analyzeProgress', phase: 'Reading samples', percent: 40 }], m);
    expect([m.analyzePhase, m.analyzePercent]).toEqual(['Reading samples', 40]);
    m = run([{ type: 'analyzed' }], m);
    expect(m.state).toBe('ready');
    expect(canStart(m.state)).toBe(true);
  });

  it('elapsed time never goes backwards', () => {
    const m = run([{ type: 'progress', elapsedMs: 4000, fileBytes: 1, lostEvents: null }, { type: 'progress', elapsedMs: 3000, fileBytes: 2, lostEvents: null }], recording());
    expect(m.elapsedMs).toBe(4000);
    expect(m.lostEvents).toBeNull();
  });

  it('fails at every busy step and keeps the failure text', () => {
    for (const from of [prepared(), recording(), run([{ type: 'stop' }], recording()), run([{ type: 'saved', session: session() }], recording())]) {
      expect(isBusy(from.state)).toBe(true);
      const m = reduce(from, { type: 'fail', failure });
      expect([m.state, m.failure]).toEqual(['failed', failure]);
    }
    expect(reduce(IDLE, { type: 'fail', failure })).toBe(IDLE);
  });

  it('stopping during preparation cancels back to idle', () => {
    expect(run([{ type: 'stop' }], prepared()).state).toBe('idle');
    expect(run([{ type: 'cancel' }], prepared()).state).toBe('idle');
  });

  it('cancel during analysis keeps the saved session and says so', () => {
    const m = run([{ type: 'saved', session: session() }, { type: 'cancel' }], recording());
    expect([m.state, m.analysisCancelled, m.session?.sessionId]).toEqual(['ready', true, 's1']);
  });

  it('the target exiting while recording is remembered and the data is still analyzed', () => {
    let m = run([{ type: 'targetExited' }], recording());
    expect([m.state, m.endedEarly]).toEqual(['recording', 'targetExited']);
    m = run([{ type: 'saved', session: session({ limitHit: 'targetExited' }) }], m);
    expect([m.state, m.endedEarly]).toEqual(['analyzing', 'targetExited']);
  });

  it('a limit hit reported by the host is carried over', () => {
    expect(run([{ type: 'saved', session: session({ limitHit: 'fileSize' }) }], recording()).endedEarly).toBe('fileSize');
  });

  it('ignores events that do not fit', () => {
    expect(reduce(IDLE, { type: 'started', sessionId: 'x', pid: 1, atMs: 0 })).toBe(IDLE);
    expect(reduce(IDLE, { type: 'saved', session: session() })).toBe(IDLE);
    expect(reduce(prepared(), { type: 'progress', elapsedMs: 1, fileBytes: 1, lostEvents: 0 })).toEqual(prepared());
    const rec = recording();
    expect(reduce(rec, { type: 'prepare', title: 'again' })).toBe(rec);
    expect(reduce(rec, { type: 'reset' })).toBe(rec);
  });

  it('can start again after failure or success; reset returns to idle only then', () => {
    const failed = reduce(prepared(), { type: 'fail', failure });
    expect(canStart(failed.state)).toBe(true);
    expect(reduce(failed, { type: 'prepare', title: 'retry' }).failure).toBeNull();
    expect(reduce(failed, { type: 'reset' }).state).toBe('idle');
  });
});
