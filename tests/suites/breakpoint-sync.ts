import assert from 'node:assert/strict';
import { useBreakpoints } from '../../src/features/debug/breakpoints';
import { planSource, enabledFilters } from '../../src/features/debug/bpSync';
import { NETCOREDBG_CAPS } from '../../src/features/debug/state';
const s = useBreakpoints.getState();
const P = 'C:/proj/A.cs';
const a = s.ensure(P, 3); const b = s.ensure(P, 8); const c = s.ensure(P, 12);
s.update(a, { condition: 'i == 3', hitCondition: '>= 2' });
s.update(b, { logMessage: 'x={x}' });
s.update(c, { enabled: false });
// netcoredbg: condition is sent, hit count dropped, log point NOT sent (would silently stop), disabled skipped.
let plan = planSource(NETCOREDBG_CAPS, 'c:/proj/a.cs');
assert.deepEqual(plan.specs, [{ line: 3, condition: 'i == 3' }]);
// adapter with full support
const full = { ...NETCOREDBG_CAPS, supportsHitConditionalBreakpoints: true, supportsLogPoints: true };
plan = planSource(full, P);
assert.deepEqual(plan.specs, [{ line: 3, condition: 'i == 3', hitCondition: '>= 2' }, { line: 8, logMessage: 'x={x}' }]);
// run to cursor appends a temp breakpoint; on an existing plain breakpoint it reuses it
plan = planSource(full, P, { path: P, line: 20, force: false });
assert.equal(plan.specs.length, 3); assert.equal(plan.tempIndex, 2);
// force run: only the temp target on its file, nothing elsewhere
plan = planSource(full, P, { path: P, line: 20, force: true }); assert.deepEqual(plan.specs, [{ line: 20 }]);
plan = planSource(full, 'C:/proj/B.cs', { path: P, line: 20, force: true }); assert.deepEqual(plan.specs, []);
// mute sends empty sets but keeps the store
s.setMuted(true); assert.deepEqual(planSource(full, P).specs, []); assert.equal(useBreakpoints.getState().items.length, 3);
// exception filters: untouched uses settings defaults (none here), touched uses the user's choice
s.setException('user-unhandled', true);
assert.deepEqual(enabledFilters(NETCOREDBG_CAPS), ['user-unhandled']);
// renames re-path breakpoints, including those under a renamed folder
s.renamePath('C:/proj', 'C:/renamed'); assert.ok(useBreakpoints.getState().items.every((x) => x.path.startsWith('C:/renamed/')));
console.log('bpsync-check: all passed');
