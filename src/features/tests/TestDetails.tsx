import { EditorService } from '@/features/editor/service/EditorService';
import { Button } from '@/ui/Button';
import { TestCommands } from './commands';
import { debugSupport } from './debugTest';
import { splitStack } from './stackLinks';
import { StatusIcon } from './StatusIcon';
import { useTests } from './store';
import { formatMs, type Row } from './tree';
import { FRAMEWORK_LABEL } from './types';

const OUTCOME_TEXT: Record<string, string> = { passed: 'Passed', failed: 'Failed', skipped: 'Skipped', notRun: 'Not run', running: 'Running…', queued: 'Queued' };

function Stack({ text }: { text: string }) {
  return (
    <pre className="tests-stack" dir="ltr">
      {splitStack(text).map((l, i) => {
        const k = l.link;
        if (!k) return <div key={i}>{l.text || ' '}</div>;
        return (
          <div key={i}>
            {l.text.slice(0, k.start)}
            <a className="tests-link" role="link" tabIndex={0} title={`Open ${k.file}:${k.line}`} onClick={() => void EditorService.openFile(k.file, { line: k.line })} onKeyDown={(e) => { if (e.key === 'Enter') void EditorService.openFile(k.file, { line: k.line }); }}>
              {l.text.slice(k.start, k.end)}
            </a>
            {l.text.slice(k.end)}
          </div>
        );
      })}
    </pre>
  );
}

export function TestDetails({ row }: { row: Row | undefined }) {
  const results = useTests((s) => s.results);
  if (!row) return <div className="kc-empty"><b>No selection</b><span>Select a test to see its message, stack trace and output.</span></div>;
  const e = row.entry;
  const r = e ? results[e.key] : undefined;
  const dbg = debugSupport();
  if (!e) {
    const c = row.counters;
    return (
      <div className="tests-info">
        <h4><StatusIcon outcome={row.outcome} /> {row.label}</h4>
        {row.sub && <div className="kc-muted" dir="auto">{row.sub}</div>}
        <div>{c.total} test(s): <span className="tests-ok">{c.passed} passed</span>, <span className="tests-bad">{c.failed} failed</span>, {c.skipped} skipped, {c.notRun} not run{c.durationMs ? ` · ${formatMs(c.durationMs)}` : ''}</div>
        <div className="tests-actions">
          <Button onClick={() => TestCommands.runNode(row.node)}>Run</Button>
          <Button disabled={!dbg.ok} title={dbg.ok ? undefined : dbg.reason} onClick={() => TestCommands.runNode(row.node, true)}>Debug</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="tests-info">
      <h4><StatusIcon outcome={r?.outcome ?? 'notRun'} /> <span dir="auto">{e.name}</span></h4>
      <div className="kc-muted" dir="auto">{e.cls} · {FRAMEWORK_LABEL[e.framework]}{e.source === 'static' ? ' · from source (not yet confirmed by the test host)' : ''}{e.skip ? ' · marked skipped' : ''}</div>
      <div>{OUTCOME_TEXT[r?.outcome ?? 'notRun']}{r?.durationMs ? ` · ${formatMs(r.durationMs)}` : ''}{r ? ` · ${new Date(r.at).toLocaleTimeString()}` : ''}</div>
      <div className="tests-actions">
        <Button onClick={() => TestCommands.runNode(row.node)}>Run again</Button>
        <Button disabled={!dbg.ok} title={dbg.ok ? 'Run under the debugger' : dbg.reason} onClick={() => TestCommands.runNode(row.node, true)}>Debug</Button>
        {e.file && <Button onClick={() => void EditorService.openFile(e.file as string, { line: e.line })}>Go to Source</Button>}
      </div>
      {r?.message && (<><h5>Message</h5><pre className="tests-msg" dir="auto">{r.message}</pre></>)}
      {r?.stack && (<><h5>Stack trace</h5><Stack text={r.stack} /></>)}
      {r?.rows && r.rows.length > 0 && (
        <>
          <h5>Data rows ({r.rows.length})</h5>
          <div className="tests-rows">
            {r.rows.slice(0, 300).map((x, i) => (
              <div key={i} title={x.message}><StatusIcon outcome={x.outcome} /> <span dir="auto">{x.name}</span> <span className="tests-dur">{formatMs(x.durationMs)}</span></div>
            ))}
          </div>
        </>
      )}
      {r?.stdout && (<><h5>Standard output</h5><pre className="tests-msg" dir="auto">{r.stdout}</pre></>)}
    </div>
  );
}
