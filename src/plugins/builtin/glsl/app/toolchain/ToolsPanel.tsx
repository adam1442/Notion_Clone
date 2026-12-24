// Tool window "Shader Tools": Output, Validation, Reflection, Provisioning.
import { memo, useCallback, useEffect, useRef, type KeyboardEvent } from 'react';
import { EditorService } from '@/features/editor/service/EditorService';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import type { VirtualListHandle } from '@/ui/VirtualList';
import { Provisioning } from './Provisioning';
import { cancelBatch, validateAll } from './service';
import { useTools } from './store';
import type { OutputLine, ToolsTab } from './store';
import '../glsl.css';

const TABS: readonly [ToolsTab, string][] = [
  ['output', 'Output'],
  ['validation', 'Validation'],
  ['reflection', 'Reflection'],
  ['provisioning', 'Tools'],
];

const open = (path: string, line: number): void => void EditorService.openFile(path, { line, column: 1 });
const relative = (path: string): string => EditorService.relativePath(path);

const Line = memo(function Line({ line }: { line: OutputLine }) {
  return (
    <span className={`glsl-line glsl-line-${line.kind}${line.path ? ' glsl-link' : ''}`} title={line.text}>
      {line.text}
    </span>
  );
});

function Output() {
  const lines = useTools((s) => s.lines);
  const list = useRef<VirtualListHandle>(null);
  useEffect(() => {
    if (lines.length) list.current?.scrollToIndex(lines.length - 1);
  }, [lines.length]);
  const render = useCallback((i: number) => <Line line={lines[i]} />, [lines]);
  const activate = useCallback(
    (i: number) => {
      const line = lines[i];
      if (line?.path) open(line.path, line.line ?? 1);
    },
    [lines],
  );
  return (
    <>
      <div className="glsl-row">
        <Button size="sm" disabled={!lines.length} onClick={() => useTools.setState({ lines: [] })}>
          Clear
        </Button>
      </div>
      {lines.length ? (
        <VirtualList ref={list} className="glsl-output" ariaLabel="Shader tool output" count={lines.length} rowHeight={18} renderRow={render} onActivate={activate} />
      ) : (
        <p className="glsl-note">Output of glslang and the SPIR-V tools appears here.</p>
      )}
    </>
  );
}

function Validation() {
  const matrix = useTools((s) => s.matrix);
  const batch = useTools((s) => s.batch);
  return (
    <div className="glsl-scroll">
      <div className="glsl-row">
        <Button size="sm" disabled={batch?.running} onClick={() => void validateAll()}>
          Validate All Shaders in Workspace
        </Button>
        {batch?.running && (
          <Button size="sm" onClick={cancelBatch}>
            Cancel
          </Button>
        )}
      </div>
      {matrix && (
        <table className="glsl-table">
          <caption>Compile matrix — {relative(matrix.path)}</caption>
          <thead>
            <tr>
              <th>Target</th>
              <th>Result</th>
              <th>Errors</th>
              <th>Warnings</th>
              <th>First problem</th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((r) => (
              <tr key={r.target}>
                <td>{r.label}</td>
                <td className={r.ok ? 'glsl-ok' : 'glsl-error'}>{r.ok ? 'passes' : 'fails'}</td>
                <td>{r.errors}</td>
                <td>{r.warnings}</td>
                <td className="glsl-path">{r.first}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {batch && (
        <table className="glsl-table">
          <caption>
            {batch.title}: {batch.done}/{batch.total}
            {batch.running ? ' …' : ` — ${batch.rows.filter((r) => !r.ok).length} failed`}
          </caption>
          <tbody>
            {batch.rows.map((r) => (
              <tr key={r.path}>
                <td>
                  <button type="button" className="glsl-linkbutton" onClick={() => open(r.path, r.line)}>
                    {relative(r.path)}
                  </button>
                </td>
                <td className={r.ok ? 'glsl-ok' : 'glsl-error'}>{r.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!matrix && !batch && <p className="glsl-note">Run “Validate for All Targets” on a shader, or validate the whole workspace.</p>}
    </div>
  );
}

function Reflection() {
  const reflection = useTools((s) => s.reflection);
  if (!reflection) return <p className="glsl-note">Run “Show Shader Reflection” on a shader.</p>;
  return (
    <div className="glsl-scroll">
      <table className="glsl-table">
        <caption>
          {relative(reflection.path)} — from {reflection.source}
        </caption>
        <thead>
          <tr>
            <th>Kind</th>
            <th>Name</th>
            <th>Type</th>
            <th>Layout</th>
          </tr>
        </thead>
        <tbody>
          {reflection.rows.map((r, i) => (
            <tr key={`${r.category}:${r.name}:${i}`}>
              <td>{r.category}</td>
              <td>{r.name}</td>
              <td>{r.type}</td>
              <td>{r.layout}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ToolsPanel() {
  const tab = useTools((s) => s.tab);
  const tabs = useRef<HTMLDivElement>(null);

  const onKey = (e: KeyboardEvent): void => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const index = (TABS.findIndex(([id]) => id === tab) + step + TABS.length) % TABS.length;
    useTools.setState({ tab: TABS[index][0] });
    (tabs.current?.children[index] as HTMLElement | undefined)?.focus();
    e.preventDefault();
  };

  return (
    <div className="glsl-panel">
      <div className="glsl-tabs" role="tablist" ref={tabs} onKeyDown={onKey}>
        {TABS.map(([id, title]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => useTools.setState({ tab: id })}>
            {title}
          </button>
        ))}
      </div>
      {tab === 'output' && <Output />}
      {tab === 'validation' && <Validation />}
      {tab === 'reflection' && <Reflection />}
      {tab === 'provisioning' && (
        <div className="glsl-scroll">
          <Provisioning />
        </div>
      )}
    </div>
  );
}
