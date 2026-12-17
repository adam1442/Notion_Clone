import { useEffect, useState } from 'react';
import { IconButton } from '@/ui/IconButton';
import type { RowsApi } from '../find/FindParts';
import { GroupedResults } from './GroupedResults';
import { useTodos } from './todoStore';

const api: RowsApi = { toggleGroup: (p) => useTodos.getState().collapse(p) };

export default function TodoPanel() {
  const { groups, version, status, count, scan } = useTodos();
  const [filter, setFilter] = useState('');
  useEffect(() => { if (useTodos.getState().status === 'idle') scan(); }, [scan]);
  const shown = filter ? groups.map((g) => ({ ...g, matches: g.matches.filter((m) => m.text.toLowerCase().includes(filter.toLowerCase())) })).filter((g) => g.matches.length) : groups;
  return (
    <div className="fw">
      <div className="fw-bar">
        <strong>TODO</strong>
        <span className="se-detail">{status === 'running' ? 'scanning…' : `${count} items in ${groups.length} files`}</span>
        <span className="se-spacer" />
        <input className="fw-input" placeholder="Filter (TODO, FIXME, text…)" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter TODO items" />
        <IconButton icon="refresh" title="Rescan" size="sm" onClick={scan} />
      </div>
      <GroupedResults groups={shown} version={version + filter.length} api={api} empty={status === 'running' ? 'Scanning…' : 'No TODO / FIXME / HACK / BUG comments found'} />
    </div>
  );
}
