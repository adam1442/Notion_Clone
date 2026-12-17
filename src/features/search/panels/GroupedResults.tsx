import { useEffect, useMemo, useRef, useState } from 'react';
import type { VirtualListHandle } from '@/ui/VirtualList';
import { EditorService } from '@/features/editor/service/EditorService';
import { PreviewPane } from '../PreviewPane';
import { nav } from '../navHistory';
import { ResultsList, flatten, type Row, type RowsApi } from '../find/FindParts';
import type { FGroup } from '../find/findStore';

/** Results list + preview split used by Find Usages and TODO. */
export function GroupedResults({ groups, version, api, collapsedProjects, empty }: { groups: FGroup[]; version: number; api: RowsApi; collapsedProjects?: ReadonlySet<string>; empty: string }) {
  const rows = useMemo(() => flatten(groups, collapsedProjects), [groups, version, collapsedProjects]); // eslint-disable-line react-hooks/exhaustive-deps
  const [active, setActive] = useState(0);
  const ref = useRef<VirtualListHandle>(null);
  useEffect(() => { if (active >= rows.length) setActive(Math.max(0, rows.length - 1)); }, [rows.length, active]);
  const r = rows[active];
  const sel = r && r.t === 'match' ? { path: r.g.path, line: r.m.line, col: r.m.col, len: r.m.len } : r && r.t === 'file' ? { path: r.g.path, line: r.g.matches[0]?.line, col: r.g.matches[0]?.col, len: r.g.matches[0]?.len } : null;
  const open = (row: Row): void => {
    if (row.t === 'proj') return api.toggleProject?.(row.name);
    if (row.t === 'file') return api.toggleGroup(row.g.path);
    nav.recordJump();
    void EditorService.openFile(row.g.path, { line: row.m.line, column: row.m.col });
  };
  return (
    <div className="fw-main">
      <div className="fw-list">{rows.length ? <ResultsList rows={rows} active={active} onActive={setActive} onOpen={open} listRef={ref} api={api} /> : <div className="se-empty">{empty}</div>}</div>
      <PreviewPane className="fw-preview" path={sel?.path} line={sel?.line} column={sel?.col} length={sel?.len} />
    </div>
  );
}
