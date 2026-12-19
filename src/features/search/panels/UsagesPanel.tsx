import { IconButton } from '@/ui/IconButton';
import type { RowsApi } from '../find/FindParts';
import { GroupedResults } from './GroupedResults';
import { useUsages } from './usagesStore';
import { Dropdown } from '@/ui/Select';

const api: RowsApi = { toggleGroup: (p) => useUsages.getState().toggleGroup(p), toggleProject: (n) => useUsages.getState().toggleProject(n) };

export default function UsagesPanel() {
  const s = useUsages();
  return (
    <div className="fw">
      <div className="fw-bar">
        <strong>{s.origin ? `Usages of ${s.origin.name}` : 'Find Usages'}</strong>
        <span className="se-detail">{s.status === 'running' ? 'searching…' : `${s.count} usages in ${s.groups.length} files`}</span>
        <span className="se-spacer" />
        <IconButton icon="refresh" title="Rerun" size="sm" onClick={s.rerun} />
        <label className="fi-chk"><input type="checkbox" checked={s.includeDecl} onChange={(e) => s.set({ includeDecl: e.target.checked })} /> Declaration</label>
        <label className="fi-chk"><input type="checkbox" checked={s.byProject} onChange={(e) => s.set({ byProject: e.target.checked })} /> Group by project</label>
        <Dropdown className="fi-mini" value={s.scope} onChange={(e) => s.set({ scope: e.target.value as 'solution' | 'project' })} aria-label="Scope"><option value="solution">Solution</option><option value="project">Project of origin</option></Dropdown>
        <button className="fi-btn" disabled={!s.count} onClick={s.openInFindWindow}>Open in Find Window</button>
      </div>
      <GroupedResults groups={s.groups} version={s.version} api={api} collapsedProjects={s.collapsedProjects} empty={s.status === 'running' ? 'Searching…' : 'Place the caret on a symbol and press Alt+F7'} />
    </div>
  );
}
