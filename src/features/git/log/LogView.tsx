import { useCallback, useEffect, useRef, useState } from 'react';
import { CancellationTokenSource } from '@/core/async';
import { notify } from '@/state/notifications.store';
import { menuSeparator, showContextMenu } from '@/ui/menuStore';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { VirtualList } from '@/ui/VirtualList';
import { cherryPick, newTag, resetTo, revertCommit } from '../branchActions';
import { currentRoot, getService, useGit } from '../controller';
import { showCompareDialog } from '../dialogs/CompareDialog';
import { GraphLayout } from '../graph/layout';
import { runOp } from '../ops';
import { newBranch } from '../branchActions';
import type { CommitInfo, LogQuery } from '../types';
import { fullDate, relTime, shortHash } from '../utils';
import { GraphCell, ROW_H } from './GraphCell';
import { EMPTY_FILTER, useLogUi } from './logStore';
import { writeClipboard } from '@/ui/clipboard';
import { Dropdown } from '@/ui/Select';

const PAGE = 500;

function Chips({ c }: { c: CommitInfo }) {
  const refs = c.refs.filter((r) => r.kind !== 'head' || c.refs.length === 1);
  if (refs.length === 0) return null;
  return (
    <span className="git-chips">
      {refs.slice(0, 4).map((r) => <span key={`${r.kind}:${r.name}`} className={`git-chip ${r.kind}${r.current ? ' current' : ''}`}>{r.name}</span>)}
      {refs.length > 4 && <span className="git-chip more" title={refs.slice(4).map((r) => r.name).join(', ')}>+{refs.length - 4}</span>}
    </span>
  );
}

function Sentinel({ onVisible }: { onVisible(): void }) {
  useEffect(onVisible, [onVisible]);
  return <span className="git-dim pad">Loading more…</span>;
}

export function LogView() {
  const root = useGit((s) => s.root);
  const filter = useLogUi((s) => s.filter);
  const selected = useLogUi((s) => s.selected);
  const reload = useLogUi((s) => s.reload);
  const [commits, setCommits] = useState<CommitInfo[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(filter.text);
  const layout = useRef(new GraphLayout());
  const src = useRef<CancellationTokenSource | null>(null);
  const [gen, setGen] = useState(0);
  const filtered = !!(filter.path || filter.lines || filter.text || filter.author || filter.since || filter.until);

  const query = useCallback((skip: number): LogQuery => ({
    limit: PAGE, skip, rev: filter.rev, all: filter.all && !filter.rev, author: filter.author || undefined, since: filter.since || undefined, until: filter.until || undefined,
    text: filter.text || undefined, path: filter.path, follow: filter.follow, lines: filter.lines,
  }), [filter]);

  const load = useCallback(async (reset: boolean, current: CommitInfo[]) => {
    if (!root) return;
    src.current?.cancel();
    const s = (src.current = new CancellationTokenSource());
    setLoading(true);
    try {
      const page = await getService().log(root, query(reset ? 0 : current.length), s.token);
      if (s.token.isCancellationRequested) return;
      if (reset) layout.current.reset();
      layout.current.append(page);
      setCommits(reset ? page : [...current, ...page]);
      setHasMore(page.length >= PAGE);
      setGen((g) => g + 1);
      setError(null);
    } catch (e) {
      if (!(e instanceof Error && e.message === 'Cancelled')) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (src.current === s) setLoading(false);
    }
  }, [root, query]);

  useEffect(() => {
    void load(true, []);
    return () => src.current?.cancel();
  }, [load, reload]);

  useEffect(() => {
    const t = setTimeout(() => useLogUi.getState().patchFilter({ text }), 300);
    return () => clearTimeout(t);
  }, [text]);

  const more = useCallback(() => {
    if (hasMore && !loading) void load(false, commits);
  }, [hasMore, loading, load, commits]);

  const activeIndex = Math.max(0, commits.findIndex((c) => c.hash === selected));
  const lanes = Math.min(14, layout.current.maxWidth);
  const menuFor = (e: React.MouseEvent, c: CommitInfo): void => {
    const r = currentRoot();
    if (!r) return;
    showContextMenu(e, [
      { id: 'copy', label: 'Copy Hash', icon: 'copy', run: () => void writeClipboard(c.hash).then(() => notify({ kind: 'info', title: 'Hash copied', message: c.hash, timeoutMs: 1800 })) },
      menuSeparator('a'),
      { id: 'co', label: 'Checkout Revision', run: () => void runOp({ t: 'checkout', ref: c.hash, detach: true }, { label: 'Checkout', success: `HEAD is now at ${shortHash(c.hash)}` }) },
      { id: 'nb', label: 'New Branch…', run: () => void newBranch(c.hash) },
      { id: 'nt', label: 'New Tag…', icon: 'tag', run: () => void newTag(c.hash) },
      menuSeparator('b'),
      { id: 'cp', label: 'Cherry-Pick', run: () => void cherryPick(c.hash) },
      { id: 'rv', label: 'Revert Commit', icon: 'undo', run: () => void revertCommit(c.hash) },
      { id: 'rs', label: 'Reset Current Branch to Here', submenu: [
        { id: 'soft', label: 'Soft — keep all changes staged', run: () => void resetTo(c.hash, 'soft') },
        { id: 'mixed', label: 'Mixed — keep changes, unstage', run: () => void resetTo(c.hash, 'mixed') },
        { id: 'hard', label: 'Hard — discard all changes…', danger: true, run: () => void resetTo(c.hash, 'hard') },
      ] },
      menuSeparator('c'),
      { id: 'cmp', label: 'Compare with Local', run: () => showCompareDialog(r, c.hash, null, `${shortHash(c.hash)} ↔ Working Tree`) },
    ]);
  };

  const renderRow = useCallback((i: number) => {
    if (i >= commits.length) return hasMore ? <button className="git-more" onClick={more}>Load more…</button> : null;
    const c = commits[i] as CommitInfo;
    const row = layout.current.rows[i];
    return (
      <div className="git-log-row" onContextMenu={(e) => menuFor(e, c)} onClick={() => useLogUi.getState().select(c.hash)}>
        {!filtered && row && <GraphCell row={row} lanes={lanes} merge={c.parents.length > 1} />}
        <Chips c={c} />
        <span className="git-subject ellipsis" dir="auto" title={c.body ? `${c.subject}\n\n${c.body}` : c.subject}>{c.subject}</span>
        <span className="git-author ellipsis" dir="auto">{c.author}</span>
        <span className="git-date" title={fullDate(c.time)}>{relTime(c.time)}</span>
        {i === commits.length - 1 && hasMore && <Sentinel onVisible={more} />}
      </div>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commits, hasMore, more, filtered, lanes, gen]);

  const branches = useGit((s) => s.refs?.branches ?? []).filter((b) => !b.isRemote);
  const active = filter.path ?? (filter.lines ? `${filter.lines.path}:${filter.lines.start}-${filter.lines.end}` : null);

  return (
    <div className="git-log">
      <div className="git-filterbar">
        <Input className="git-filter-text" value={text} dir="auto" placeholder="Search message…" aria-label="Search commits" onChange={(e) => setText(e.target.value)} />
        <Dropdown className="git-filter-sel" aria-label="Branch filter" value={filter.rev ?? (filter.all ? '*all' : '')} onChange={(e) => useLogUi.getState().patchFilter(e.target.value === '*all' ? { rev: undefined, all: true } : { rev: e.target.value || undefined, all: false })}>
          <option value="*all">All branches</option>
          <option value="">Current (HEAD)</option>
          {branches.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
        </Dropdown>
        <Input className="git-filter-user" value={filter.author} dir="auto" placeholder="User" aria-label="Author filter" onChange={(e) => useLogUi.getState().patchFilter({ author: e.target.value })} />
        <input className="git-filter-date" type="date" aria-label="Since" value={filter.since} onChange={(e) => useLogUi.getState().patchFilter({ since: e.target.value })} />
        <input className="git-filter-date" type="date" aria-label="Until" value={filter.until} onChange={(e) => useLogUi.getState().patchFilter({ until: e.target.value })} />
        {active && <span className="git-chip path" title="Path filter">{active}<button aria-label="Clear path filter" onClick={() => { useLogUi.getState().patchFilter({ path: undefined, lines: undefined, follow: false }); }}>×</button></span>}
        <IconButton icon="close" size="sm" title="Reset Filters" onClick={() => { setText(''); useLogUi.getState().resetFilter(); }} disabled={JSON.stringify(filter) === JSON.stringify(EMPTY_FILTER)} />
        <IconButton icon="refresh" size="sm" title="Refresh" onClick={() => void load(true, [])} />
      </div>
      {error && <div className="git-error-text pad">{error}</div>}
      <div className="git-log-list">
        {commits.length === 0 && !loading && !error && <div className="git-dim pad">{root ? 'No commits match.' : 'No repository.'}</div>}
        <VirtualList
          count={commits.length + (hasMore ? 1 : 0)}
          rowHeight={ROW_H}
          ariaLabel="Commits"
          activeIndex={activeIndex}
          renderRow={renderRow}
          onActiveIndexChange={(i) => {
            const c = commits[i];
            if (c) useLogUi.getState().select(c.hash);
          }}
        />
      </div>
      <div className="git-statusline git-dim">{loading ? 'Loading…' : `${commits.length} commit${commits.length === 1 ? '' : 's'}${hasMore ? '+' : ''}`}</div>
    </div>
  );
}
