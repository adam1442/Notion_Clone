import { useEffect, useMemo, useRef, useState } from 'react';
import type { VirtualListHandle } from '@/ui/VirtualList';
import { EditorService } from '@/features/editor/service/EditorService';
import { nav } from '../navHistory';
import { useFind } from './findStore';
import { flatten, type Row } from './FindParts';

/** Shared logic for the popup and the tool window: rows, active row, selection → preview, open on activate. */
export function useFindRows() {
  const groups = useFind((s) => s.groups);
  const version = useFind((s) => s.version);
  const rows = useMemo(() => flatten(groups), [groups, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const [active, setActive] = useState(0);
  const listRef = useRef<VirtualListHandle>(null);
  const setSel = useFind((s) => s.setSel);
  useEffect(() => { if (active >= rows.length) setActive(Math.max(0, rows.length - 1)); }, [rows.length, active]);
  useEffect(() => {
    const r = rows[active];
    setSel(r && r.t !== 'proj' ? (r.t === 'match' ? { path: r.g.path, line: r.m.line, col: r.m.col, len: r.m.len } : { path: r.g.path, line: r.g.matches[0]?.line ?? 1, col: r.g.matches[0]?.col ?? 1, len: r.g.matches[0]?.len ?? 0 }) : null);
  }, [rows, active, setSel]);
  const open = (r: Row): void => {
    nav.recordJump();
    if (r.t === 'proj') return;
    if (r.t === 'file') return useFind.getState().toggleGroup(r.g.path);
    void EditorService.openFile(r.g.path, { line: r.m.line, column: r.m.col });
  };
  return { rows, active, setActive, listRef, open };
}
