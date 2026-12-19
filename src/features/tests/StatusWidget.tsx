import { allEntries, countEntries, useTests } from './store';
const show = (): void => void import('./commands').then((m) => m.TestCommands.show());

/** Status bar: “Tests: 12 ✓ 1 ✗” (hidden until a test project exists). */
export function TestsStatusWidget() {
  const s = useTests();
  const entries = allEntries(s);
  if (!entries.length) return null;
  const c = countEntries(s, entries);
  const running = !!s.active;
  const title = `${c.total} tests · ${c.passed} passed · ${c.failed} failed · ${c.skipped} skipped — click to open Unit Tests`;
  return (
    <span className="tests-status-widget" title={title} role="button" tabIndex={0} onClick={() => show()} onKeyDown={(e) => { if (e.key === 'Enter') show(); }}>
      <span>Tests:</span>
      {running && <span aria-label="running">…</span>}
      <span className={c.passed ? 'tests-ok' : ''}>{c.passed} ✓</span>
      <span className={c.failed ? 'tests-bad' : ''}>{c.failed} ✗</span>
    </span>
  );
}
