import { memo, useMemo } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { VirtualList, type VirtualListHandle } from '@/ui/VirtualList';
import { FileIcon } from '@/ui/icons/FileIcon';
import { basename } from '@/platform/path';
import { Hl } from '../Highlight';
import { useFind, type FGroup, type FMatch } from './findStore';
import type { FindOptions } from './pattern';
import { writeClipboard } from '@/ui/clipboard';
import { menuSeparator, showContextMenu, type MenuItem } from '@/ui/contextMenu';
import { EditorService } from '@/features/editor/service/EditorService';

export const SCOPES: Array<{ id: FindOptions['scope']; label: string }> = [
  { id: 'everywhere', label: 'Everywhere' }, { id: 'project', label: 'Project Files' }, { id: 'solution', label: 'Solution' },
  { id: 'directory', label: 'Directory…' }, { id: 'open', label: 'Open Files' }, { id: 'modified', label: 'Modified Files' },
];

export function Toggles({ o, set }: { o: FindOptions; set(p: Partial<FindOptions>): void }) {
  const T = ({ on, label, title, k }: { on: boolean; label: string; title: string; k: keyof FindOptions }) => (
    <button type="button" className={`ft-toggle${on ? ' on' : ''}`} title={title} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={() => set({ [k]: !on } as Partial<FindOptions>)}>{label}</button>
  );
  return (
    <span className="ft-toggles">
      <T on={o.matchCase} label="Cc" title="Match case" k="matchCase" />
      <T on={o.words} label="W" title="Words" k="words" />
      <T on={o.regex} label=".*" title="Regex" k="regex" />
      <T on={o.persian} label="ی" title="Match Persian/Arabic letter and digit variants (ك=ک, ي=ی, ۱=1)" k="persian" />
    </span>
  );
}

export type Row = { t: 'file'; g: FGroup } | { t: 'match'; g: FGroup; m: FMatch } | { t: 'proj'; name: string; count: number; collapsed: boolean };

/** Callbacks for the shared row renderer; exclusion callbacks are optional (no checkboxes without them). */
export interface RowsApi {
  toggleGroup(path: string): void;
  toggleProject?(name: string): void;
  setGroupExcluded?(path: string, v: boolean): void;
  setMatchExcluded?(path: string, line: number, col: number, v: boolean): void;
}
export const findApi: RowsApi = {
  toggleGroup: (p) => useFind.getState().toggleGroup(p),
  setGroupExcluded: (p, v) => useFind.getState().setGroupExcluded(p, v),
  setMatchExcluded: (p, l, c, v) => useFind.getState().setMatchExcluded(p, l, c, v),
};

/** Groups → visible rows. With `project` set on groups, project header rows are emitted (collapsible through `collapsedProjects`). */
export function flatten(groups: FGroup[], collapsedProjects?: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  let proj: string | undefined;
  let hide = false;
  const counts = new Map<string, number>();
  for (const g of groups) if (g.project) counts.set(g.project, (counts.get(g.project) ?? 0) + g.matches.length);
  for (const g of groups) {
    if (g.project && g.project !== proj) {
      proj = g.project;
      hide = !!collapsedProjects?.has(proj);
      rows.push({ t: 'proj', name: proj, count: counts.get(proj) ?? 0, collapsed: hide });
    }
    if (hide) continue;
    rows.push({ t: 'file', g });
    if (!g.collapsed) for (const m of g.matches) rows.push({ t: 'match', g, m });
  }
  return rows;
}

function resultMenu(g: FGroup, m: FMatch | null, api: RowsApi): MenuItem[] {
  const open = (): void => void EditorService.openFile(g.path, m ? { line: m.line, column: m.col } : {});
  return [
    { id: 'open', label: '&Open', icon: 'locate', run: open },
    menuSeparator('s1'),
    ...(m ? [{ id: 'cl', label: 'Copy &Line', icon: 'copy' as const, run: () => void writeClipboard(m.text.trim()) }] : []),
    { id: 'cp', label: 'Copy &Path', icon: 'copy', run: () => void writeClipboard(g.path) },
    { id: 'cr', label: 'Copy &Relative Path', run: () => void writeClipboard(g.rel) },
    { id: 'rv', label: 'Reveal in E&xplorer', run: () => EditorService.revealInExplorer(g.path) },
    ...(api.setGroupExcluded ? [menuSeparator('s2'), m && api.setMatchExcluded ? { id: 'ex', label: m.excluded ? 'Inc&lude Match' : 'E&xclude Match', run: () => api.setMatchExcluded?.(g.path, m.line, m.col, !m.excluded) } : { id: 'ex', label: g.excluded ? 'Inc&lude File' : 'E&xclude File', run: () => api.setGroupExcluded?.(g.path, !g.excluded) }] : []),
    ...(!m ? [menuSeparator('s3'), { id: 'tg', label: g.collapsed ? '&Expand' : '&Collapse', run: () => api.toggleGroup(g.path) }] : []),
  ];
}

const ProjRow = memo(function ProjRow({ name, count, collapsed, api }: { name: string; count: number; collapsed: boolean; api: RowsApi }) {
  return (
    <div className="fr-row fr-file" onMouseDown={(e) => e.preventDefault()} onClick={() => api.toggleProject?.(name)}>
      <span className="fr-chev">{collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</span>
      <FileIcon symbol="project-cs" /><span className="fr-name">{name}</span><span className="fr-count">{count}</span>
    </div>
  );
});

const FileRow = memo(function FileRow({ g, api }: { g: FGroup; api: RowsApi }) {
  return (
    <div className="fr-row fr-file" style={g.project ? { paddingLeft: 14 } : undefined} onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => showContextMenu(e, resultMenu(g, null, api))}>
      <span className="fr-chev" onClick={() => api.toggleGroup(g.path)}>{g.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</span>
      {api.setGroupExcluded ? <input type="checkbox" checked={!g.excluded} onChange={(e) => api.setGroupExcluded?.(g.path, !e.target.checked)} title="Include/exclude file" /> : null}
      <FileIcon name={g.path} />
      <span className="fr-name">{basename(g.path)}</span>
      <span className="se-detail">{g.rel.slice(0, Math.max(0, g.rel.length - basename(g.path).length - 1))}</span>
      <span className="fr-count">{g.matches.length}</span>
    </div>
  );
});

const MatchRow = memo(function MatchRow({ g, m, api }: { g: FGroup; m: FMatch; api: RowsApi }) {
  return (
    <div className={`fr-row fr-match${m.excluded || g.excluded ? ' dim' : ''}`} style={g.project ? { paddingLeft: 14 } : undefined} onContextMenu={(e) => showContextMenu(e, resultMenu(g, m, api))}>
      {api.setMatchExcluded ? <input type="checkbox" checked={!m.excluded} onChange={(e) => api.setMatchExcluded?.(g.path, m.line, m.col, !e.target.checked)} title="Include/exclude match" /> : null}
      <span className="fr-ln">{m.line}</span>
      <span className="fr-text" dir="auto"><Hl text={m.text} ranges={[[m.start, m.start + m.len]]} /></span>
    </div>
  );
});

/** Virtualized, grouped result list shared by Find, Find Usages and TODO. */
export function ResultsList({ rows, active, onActive, onOpen, listRef, api = findApi }: { rows: Row[]; active: number; onActive(i: number): void; onOpen(r: Row): void; listRef?: React.Ref<VirtualListHandle>; api?: RowsApi }) {
  const render = useMemo(() => (i: number) => {
    const r = rows[i];
    if (!r) return null;
    return r.t === 'proj' ? <ProjRow name={r.name} count={r.count} collapsed={r.collapsed} api={api} /> : r.t === 'file' ? <FileRow g={r.g} api={api} /> : <MatchRow g={r.g} m={r.m} api={api} />;
  }, [rows, api]);
  return <VirtualList ref={listRef} count={rows.length} rowHeight={24} ariaLabel="Results" renderRow={render} activeIndex={active} onActiveIndexChange={onActive} onActivate={(i) => rows[i] && onOpen(rows[i])} />;
}
