import { describe, expect, it } from 'vitest';
import type { SnapshotInfo } from '@/features/profiler/host/protocol';
import { initialLeak, leakIds, leakReducer, stepNumber, type LeakEvent, type LeakState } from '@/features/profiler/memory/leakAssistant';

const snap = (id: string): SnapshotInfo => ({ snapshotId: id, name: id } as SnapshotInfo);
const run = (events: LeakEvent[], from: LeakState = initialLeak): LeakState => events.reduce(leakReducer, from);

describe('leak assistant state machine', () => {
  it('walks the four steps', () => {
    let s = run([{ type: 'take', which: 'a' }]);
    expect(s).toMatchObject({ step: 'takeA', busy: 'a' });
    s = run([{ type: 'taken', which: 'a', snapshot: snap('A') }], s);
    expect(s).toMatchObject({ step: 'act', busy: null });
    s = run([{ type: 'done-acting' }, { type: 'take', which: 'b' }], s);
    expect(s).toMatchObject({ step: 'takeB', busy: 'b' });
    s = run([{ type: 'taken', which: 'b', snapshot: snap('B') }], s);
    expect(s).toMatchObject({ step: 'results', busy: 'analyzing' });
    expect(leakIds(s)).toEqual(['A', 'B']);
    s = run([{ type: 'analyzed', candidates: [], findings: [], partial: false, notes: ['n'] }], s);
    expect(s).toMatchObject({ step: 'results', busy: null, notes: ['n'] });
    expect(stepNumber(s.step)).toBe(4);
  });
  it('a third snapshot is only possible at the end and adds to the ids', () => {
    let s = run([{ type: 'take', which: 'c' }]);
    expect(s.busy).toBeNull();
    s = run([{ type: 'take', which: 'a' }, { type: 'taken', which: 'a', snapshot: snap('A') }, { type: 'done-acting' }, { type: 'take', which: 'b' }, { type: 'taken', which: 'b', snapshot: snap('B') }, { type: 'analyzed', candidates: [], findings: [], partial: false, notes: [] }]);
    s = run([{ type: 'take', which: 'c' }, { type: 'taken', which: 'c', snapshot: snap('C') }], s);
    expect(leakIds(s)).toEqual(['A', 'B', 'C']);
    expect(s.busy).toBe('analyzing');
  });
  it('ignores events that do not fit the step or the busy state', () => {
    expect(run([{ type: 'take', which: 'b' }])).toEqual(initialLeak);
    expect(run([{ type: 'done-acting' }])).toEqual(initialLeak);
    expect(run([{ type: 'taken', which: 'a', snapshot: snap('A') }])).toEqual(initialLeak);
    const busy = run([{ type: 'take', which: 'a' }]);
    expect(run([{ type: 'take', which: 'a' }], busy)).toBe(busy);
    expect(run([{ type: 'back' }], busy)).toBe(busy);
  });
  it('failure keeps the step so the user can retry; cancel clears busy', () => {
    let s = run([{ type: 'take', which: 'a' }, { type: 'failed', error: 'no memory' }]);
    expect(s).toMatchObject({ step: 'takeA', busy: null, error: 'no memory' });
    s = run([{ type: 'take', which: 'a' }], s);
    expect(s.error).toBeNull();
    s = run([{ type: 'cancel' }], s);
    expect(s).toMatchObject({ step: 'takeA', busy: null });
    expect(run([{ type: 'cancel' }], initialLeak)).toBe(initialLeak);
  });
  it('failed or cancelled analysis keeps both snapshots', () => {
    let s = run([{ type: 'take', which: 'a' }, { type: 'taken', which: 'a', snapshot: snap('A') }, { type: 'done-acting' }, { type: 'take', which: 'b' }, { type: 'taken', which: 'b', snapshot: snap('B') }]);
    s = run([{ type: 'failed', error: 'boom' }], s);
    expect(s).toMatchObject({ step: 'results', busy: null, error: 'boom' });
    expect(leakIds(s)).toEqual(['A', 'B']);
    s = run([{ type: 'take', which: 'a' }], s);
    expect(s.busy).toBeNull();
  });
  it('back and reset', () => {
    let s = run([{ type: 'take', which: 'a' }, { type: 'taken', which: 'a', snapshot: snap('A') }, { type: 'done-acting' }]);
    s = run([{ type: 'back' }], s);
    expect(s.step).toBe('act');
    s = run([{ type: 'back' }], s);
    expect(s).toEqual(initialLeak);
    s = run([{ type: 'take', which: 'a' }, { type: 'taken', which: 'a', snapshot: snap('A') }, { type: 'reset' }]);
    expect(s).toEqual(initialLeak);
  });
});
