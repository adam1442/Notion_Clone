import { useGit } from '../controller';
import { NoRepoView } from '../ui/NoRepoView';
import { CommitDetailsPane } from './CommitDetailsPane';
import { ConsoleView, StashView } from './ConsoleAndStash';
import { LogView } from './LogView';
import { useLogUi, type LogTab } from './logStore';
import { RefsTree } from './RefsTree';

const TABS: { id: LogTab; label: string }[] = [{ id: 'log', label: 'Log' }, { id: 'console', label: 'Console' }, { id: 'stash', label: 'Stash' }];

/** Bottom “Git” tool window: Log (refs | commits+graph | details+diff), Console, Stash. */
export default function GitPanel() {
  const tab = useLogUi((s) => s.tab);
  const setTab = useLogUi((s) => s.setTab);
  const root = useGit((s) => s.root);
  const demo = useGit((s) => s.demo);
  const ready = useGit((s) => s.ready);
  return (
    <div className="git-panel">
      <div className="git-tabs" role="tablist">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className="git-tab" onClick={() => setTab(t.id)}>{t.label}</button>)}
        {demo && <span className="git-demo-tag">DEMO — Demo repository (browser preview)</span>}
      </div>
      <div className="git-panel-body">
        {!root && tab !== 'console' ? (ready ? <NoRepoView /> : <div className="git-dim pad">Looking for a repository…</div>) : tab === 'log' ? (
          <div className="git-log-grid">
            <RefsTree />
            <LogView />
            <CommitDetailsPane />
          </div>
        ) : tab === 'console' ? <ConsoleView /> : <StashView />}
      </div>
    </div>
  );
}
