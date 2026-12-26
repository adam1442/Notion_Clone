import { useCallback, useMemo, useState } from 'react';
import { IconButton } from '@/ui/IconButton';
import { VirtualList } from '@/ui/VirtualList';
import { UiIcon } from '@/ui/icons/UiIcon';
import { basename } from '@/platform/path';
import { normalizeKey } from '@/platform/path';
import { EditorService } from '@/features/editor/service/EditorService';
import { useGroups } from '@/features/editor/service/groupsStore';
import { BuildService } from '../build/buildService';
import { IssueRow, locationOf } from '../build/IssueRow';
import type { DiagSeverity } from '../build/msbuildParser';
import { countProblems, type Problem } from './model';
import { useProblems } from './useProblems';
import '../dotnet/tools.css';

type Row = { t: 'file'; path: string; n: number; collapsed: boolean } | { t: 'item'; p: Problem };

function showQuickFixes(p: Problem): void {
  void EditorService.openFile(p.path, { line: p.line, column: p.column }).then(() => {
    setTimeout(() => {
      const gid = useGroups.getState().focused;
      EditorService.getEditorForGroup(gid)?.trigger('problems', 'editor.action.quickFix', null);
    }, 120);
  });
}

export default function ProblemsPanel() {
  const all = useProblems();
  const activePath = useGroups((s) => s.groups[s.focused]?.active ?? null);
  const [tab, setTab] = useState<'file' | 'project'>('project');
  const [show, setShow] = useState<Record<DiagSeverity, boolean>>({ error: true, warning: true, info: true });
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const scoped = useMemo(() => (tab === 'file' ? all.filter((p) => activePath && normalizeKey(p.path) === normalizeKey(activePath)) : all), [all, tab, activePath]);
  const counts = useMemo(() => countProblems(scoped), [scoped]);
  const rows = useMemo<Row[]>(() => {
    const byFile = new Map<string, Problem[]>();
    for (const p of scoped) {
      if (!show[p.severity]) continue;
      const l = byFile.get(p.path);
      if (l) l.push(p);
      else byFile.set(p.path, [p]);
    }
    const out: Row[] = [];
    for (const [path, list] of byFile) {
      const c = collapsed.has(path);
      out.push({ t: 'file', path, n: list.length, collapsed: c });
      if (!c) for (const p of list) out.push({ t: 'item', p });
    }
    return out;
  }, [scoped, show, collapsed]);

  const toggleFile = useCallback((path: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(path)) n.delete(path); else n.add(path); return n; }), []);
  const open = (p: Problem): void => void EditorService.openFile(p.path, { line: p.line, column: p.column });
  const renderRow = useCallback(
    (i: number) => {
      const r = rows[i];
      if (!r) return null;
      if (r.t === 'file') {
        return (
          <div className="kc-row" data-group onClick={() => toggleFile(r.path)} data-tooltip={r.path}>
            <UiIcon name={r.collapsed ? 'chevron-right' : 'chevron-down'} size={14} />
            <span>{basename(r.path)}</span>
            <span className="kc-badge">{r.n}</span>
            <span className="kc-loc">{r.path.slice(0, r.path.lastIndexOf('/'))}</span>
          </div>
        );
      }
      const p = r.p;
      return (
        <div style={{ paddingLeft: 22, height: '100%', display: 'flex', alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0, height: '100%' }}>
            <IssueRow severity={p.severity} message={p.message} code={p.code} location={`${p.source === 'lsp' ? '' : `${p.source === 'profiler' ? 'Profiler' : p.source} · `}${locationOf(p.path, p.line, p.column)}`} onOpen={() => open(p)} />
          </div>
          {p.source === 'profiler' ? (
            <>
              <IconButton icon="history" title="Open in Profiler" size="sm" onClick={() => void import('@/features/profiler/ide/actionsImpl').then((m) => m.openProblem(p))} />
              <IconButton icon="close" title="Ignore this kind of finding" size="sm" onClick={() => void import('@/features/profiler/ide/actionsImpl').then((m) => m.ignoreProblem(p))} />
            </>
          ) : (
            <IconButton icon="info" title="Show quick fixes (Alt+Enter)" size="sm" onClick={() => showQuickFixes(p)} />
          )}
        </div>
      );
    },
    [rows, toggleFile],
  );
  const onActivate = useCallback((i: number) => { const r = rows[i]; if (!r) return; if (r.t === 'file') toggleFile(r.path); else open(r.p); }, [rows, toggleFile]);
  const chip = (sev: DiagSeverity, icon: 'error' | 'warning' | 'info', n: number, title: string) => (
    <button className="kc-toggle" data-on={show[sev]} aria-pressed={show[sev]} data-tooltip={title} onClick={() => setShow((s) => ({ ...s, [sev]: !s[sev] }))}>
      <UiIcon name={icon} size={13} className={`kc-sev-${sev}`} /> {n}
    </button>
  );

  return (
    <div className="kc-pane">
      <div className="kc-toolbar">
        <span className="kc-seg">
          <button className="kc-toggle" data-on={tab === 'file'} onClick={() => setTab('file')}>Current File</button>
          <button className="kc-toggle" data-on={tab === 'project'} onClick={() => setTab('project')}>Project Errors</button>
        </span>
        <span className="kc-sep" />
        {chip('error', 'error', counts.errors, 'Show errors')}
        {chip('warning', 'warning', counts.warnings, 'Show warnings')}
        {chip('info', 'info', counts.infos, 'Show suggestions and messages')}
        <span className="kc-spacer" />
        <IconButton icon="back" title="Previous Error (Shift+F8)" size="sm" onClick={() => BuildService.navigate(-1)} />
        <IconButton icon="forward" title="Next Error (F8)" size="sm" onClick={() => BuildService.navigate(1)} />
        <IconButton icon="collapse-all" title="Collapse All" size="sm" onClick={() => setCollapsed(new Set(rows.flatMap((r) => (r.t === 'file' ? [r.path] : []))))} />
        <IconButton icon="expand-all" title="Expand All" size="sm" onClick={() => setCollapsed(new Set())} />
      </div>
      {rows.length === 0 ? (
        <div className="kc-empty">
          <b>{tab === 'file' && !activePath ? 'No file is open' : 'No problems found'}</b>
          <span>Language-server diagnostics and build errors are merged here.</span>
        </div>
      ) : (
        <div className="kc-list">
          <VirtualList count={rows.length} rowHeight={24} ariaLabel="Problems" renderRow={renderRow} onActivate={onActivate} />
        </div>
      )}
    </div>
  );
}
