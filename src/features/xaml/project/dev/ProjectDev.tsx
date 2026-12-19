import { useEffect, useMemo, useRef, useState } from 'react';
import { elementAt } from '../../parser/queries';
import { dataContextAt } from '../core/dataContext';
import { buildProject, ROOT, sampleFiles, session } from './harness';
import { runProjectChecks, type ProjectCheckSummary } from './selfChecks';
import { Dropdown } from '@/ui/Select';

const box: React.CSSProperties = { background: '#1E1F22', border: '1px solid #393B40', borderRadius: 6, padding: 8, overflow: 'auto', fontFamily: 'JetBrains Mono, Consolas, monospace', fontSize: 12, whiteSpace: 'pre-wrap' };

/** `#/dev/xaml-project` — CsIndex stats, resource scope / DataContext at the caret, completions, and the X2 self-check table. */
export default function ProjectDev() {
  const files = useMemo(sampleFiles, []);
  const xamlNames = useMemo(() => Object.keys(files).filter((f) => f.endsWith('.xaml')), [files]);
  const [path, setPath] = useState('MainWindow.xaml');
  const [text, setText] = useState(files['MainWindow.xaml']);
  const [caret, setCaret] = useState(0);
  const [checks, setChecks] = useState<ProjectCheckSummary | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const project = useMemo(() => {
    const t0 = performance.now();
    const p = buildProject(files);
    return { p, ms: performance.now() - t0 };
  }, [files]);
  const s = useMemo(() => session(project.p), [project]);

  useEffect(() => {
    document.title = 'XAML project dev';
    void runProjectChecks().then(setChecks);
  }, []);

  const info = useMemo(() => {
    const t0 = performance.now();
    const env = s.env(path, text);
    const el = elementAt(env.doc, caret);
    const dc = el ? dataContextAt(env, el) : null;
    const vis = project.p.res.visibleAt(`${ROOT}/${path}`, env.doc, caret, 'static', project.p.env());
    const completions = s.svc.complete(env.doc, caret);
    return { el, dc, vis, completions, ms: performance.now() - t0 };
  }, [s, project, path, text, caret]);

  const stats = project.p.stats();
  const failed = checks?.results.filter((r) => !r.ok) ?? [];
  const groups = new Map<string, { ok: number; fail: number }>();
  for (const r of checks?.results ?? []) {
    const g = groups.get(r.group) ?? { ok: 0, fail: 0 };
    g[r.ok ? 'ok' : 'fail']++;
    groups.set(r.group, g);
  }

  return (
    <div style={{ background: '#2B2D30', color: '#DFE1E5', minHeight: '100vh', padding: 16, fontFamily: 'Inter, system-ui, sans-serif', display: 'grid', gap: 12, gridTemplateColumns: '1fr 1fr' }}>
      <div style={{ gridColumn: '1 / -1' }}>
        <h2 style={{ margin: 0 }}>XAML project intelligence (X2)</h2>
        <div style={{ opacity: 0.75, fontSize: 13 }}>
          Demo project indexed in {project.ms.toFixed(1)} ms — {stats.csFiles} C# files, {stats.xamlFiles} XAML files, {stats.types} types, {stats.members} members, {stats.namespaces} namespaces, {stats.resources} resources.
          {checks ? ` Self-checks: ${checks.results.length - failed.length}/${checks.results.length} passed in ${checks.ms.toFixed(0)} ms.` : ' Running self-checks…'}
        </div>
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        <Dropdown value={path} onChange={(e) => { setPath(e.target.value); setText(files[e.target.value]); setCaret(0); }} style={{ background: '#1E1F22', color: 'inherit', padding: 4 }}>
          {xamlNames.map((n) => <option key={n}>{n}</option>)}
        </Dropdown>
        <textarea
          ref={area} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart)}
          style={{ ...box, height: 420, resize: 'vertical', color: 'inherit', whiteSpace: 'pre' }}
        />
      </div>
      <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
        <div style={box}>
          <b>Caret</b> {caret} · element {info.el ? `<${info.el.name.full}>` : '—'} · {info.ms.toFixed(1)} ms{'\n'}
          <b>DataContext</b> {info.dc ? `${info.dc.bt ? (info.dc.bt.kind === 'cs' ? info.dc.bt.ty.info?.name ?? info.dc.bt.ty.name : info.dc.bt.type.name) : '(unknown)'}  [${info.dc.kind}] ${info.dc.note}` : '—'}
        </div>
        <div style={{ ...box, maxHeight: 150 }}>
          <b>Resources visible here ({info.vis.map.size}){info.vis.incomplete ? ' · scope incomplete' : ''}</b>{'\n'}
          {Array.from(info.vis.map.values()).map((v) => `${v.entry.key}  ${v.entry.typeName} ${v.entry.preview}  [${v.origin}]`).join('\n')}
          {info.vis.forward.size ? `\nforward: ${Array.from(info.vis.forward.keys()).join(', ')}` : ''}
        </div>
        <div style={{ ...box, maxHeight: 170 }}>
          <b>Completions ({info.completions.length})</b>{'\n'}
          {info.completions.slice(0, 40).map((c) => `${c.label}  — ${c.detail ?? ''}`).join('\n')}
        </div>
      </div>
      <div style={{ gridColumn: '1 / -1', ...box }}>
        <b>Self-check summary</b>{'\n'}
        {Array.from(groups, ([g, c]) => `${c.fail ? '✗' : '✓'} ${g}: ${c.ok} ok${c.fail ? `, ${c.fail} FAILED` : ''}`).join('\n')}
        {failed.length ? `\n\n${failed.map((f) => `FAIL [${f.group}] ${f.name}: ${f.detail}`).join('\n')}` : ''}
        {'\n\n'}
        {(checks?.results ?? []).map((r) => `${r.ok ? '✓' : '✗'} [${r.group}] ${r.name}`).join('\n')}
      </div>
    </div>
  );
}
