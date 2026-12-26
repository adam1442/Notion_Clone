import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { VirtualTree, type TreeRowContext, type VirtualTreeHandle } from '@/ui/VirtualTree';
import { isCancelled } from '../../cpu/asyncUtil';
import { useCpuStore } from '../../cpu/cpuStore';
import { friendlyName } from '../../cpu/names';
import { goToSource } from '../../cpu/sourceNav';
import { CallTreeModel, ensureChildren, expandBounded, expandHotPath, nodeId, type ChildLoader, type TreeNode } from '../../cpu/treeModel';
import { useCpuCtx } from '../../cpu/useCpu';
import { describeError, type FriendlyError } from '../../model/errors';
import { CPU } from '../../strings.cpu';
import { formatMs, formatPercent } from '../../ui/kit/chartMath';
import { Delayed, EmptyState, InlineAlert, Segmented, Skeleton } from '../../ui/kit/kit';
import { HeatBar, MethodLabel, openMethodMenu, toSelected } from './parts';

const PAGE = 500;
type Basis = 'total' | 'parent';

const getChildren = (n: TreeNode): readonly TreeNode[] | undefined => (n.more !== undefined || n.row.childCount === 0 ? undefined : n.children ?? []);

/** Lazy call tree (top-down or bottom-up) on the virtualized tree. Children are fetched when a node opens. */
export default function CallTreeView() {
  const { queries, rev } = useCpuCtx();
  const reverse = useCpuStore((s) => s.reverse);
  const collapseExternal = useCpuStore((s) => s.collapseExternal);
  const focus = useCpuStore((s) => s.treeFocus);
  const set = useCpuStore((s) => s.set);
  const select = useCpuStore((s) => s.select);
  const model = useMemo(() => new CallTreeModel(), []);
  const handle = useRef<VirtualTreeHandle>(null);
  const [ver, setVer] = useState(0);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [state, setState] = useState<{ loading: boolean; error: FriendlyError | null }>({ loading: true, error: null });
  const [basis, setBasis] = useState<Basis>('total');
  const run = useRef(0);

  const load = useCallback<ChildLoader>((parentId) => (reverse ? queries.bottomUp(parentId, { limit: PAGE }) : queries.callTree(parentId, { limit: PAGE })), [queries, reverse]);

  useEffect(() => {
    const mine = ++run.current;
    setState({ loading: true, error: null });
    setSelectedIds(new Set());
    model.clear();
    void ensureChildren(model, null, load).then(
      () => { if (run.current === mine) { setState({ loading: false, error: null }); setVer((v) => v + 1); } },
      (e: unknown) => { if (run.current === mine && !isCancelled(e)) setState({ loading: false, error: describeError(e) }); },
    );
    return () => { run.current++; };
  }, [model, load, rev, collapseExternal]);

  const pick = useCallback((id: string | null) => {
    setSelectedIds(id ? new Set([id]) : new Set());
    const n = id ? model.byId.get(Number(id)) : undefined;
    if (n && n.more === undefined) select(toSelected(n.row.method, n.row.exclusiveMs, n.row.inclusiveMs));
    if (id) handle.current?.scrollToId(id);
  }, [model, select]);

  // "Show in Call tree" from another view: select that method among the bottom-up roots.
  useEffect(() => {
    if (!focus || !reverse || state.loading) return;
    const hit = model.roots.find((n) => n.more === undefined && n.row.methodId === focus.methodId);
    if (hit) pick(nodeId(hit)); else notify({ kind: 'info', title: CPU.tree.notFound, timeoutMs: 4000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce, reverse, state.loading]);

  const onExpanded = useCallback((n: TreeNode, expanded: boolean) => {
    if (!expanded || n.children !== null || n.more !== undefined) return;
    void ensureChildren(model, n.row.id, load).then(() => setVer((v) => v + 1), () => undefined);
  }, [model, load]);

  const expandHot = useCallback(async () => {
    try {
      const chain = (await queries.hotPath(null)).rows;
      const { expand, leaf } = await expandHotPath(model, chain, load);
      handle.current?.setExpanded([...(handle.current.getExpanded() ?? []), ...expand]);
      setVer((v) => v + 1);
      if (leaf) setTimeout(() => pick(leaf), 0);
    } catch (e) {
      if (!isCancelled(e)) setState({ loading: false, error: describeError(e) });
    }
  }, [queries, model, load, pick]);

  const expandBelow = useCallback(async (id: number) => {
    const ids = await expandBounded(model, id, load, 200);
    handle.current?.setExpanded([...(handle.current.getExpanded() ?? []), ...ids]);
    setVer((v) => v + 1);
  }, [model, load]);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === '*' && selectedIds.size === 1) { e.preventDefault(); void expandBelow(Number([...selectedIds][0])); }
  };

  const onContext = useCallback((n: TreeNode | null, e: MouseEvent) => {
    if (!n || n.more !== undefined) return;
    e.preventDefault();
    const sel = toSelected(n.row.method, n.row.exclusiveMs, n.row.inclusiveMs);
    pick(nodeId(n));
    openMethodMenu(e, sel, [
      { id: 'below', label: CPU.menu.expandBelow, run: () => void expandBelow(n.row.id) },
      { id: 'collapse', label: CPU.menu.collapseAll, run: () => handle.current?.collapseAll() },
    ]);
  }, [pick, expandBelow]);

  const renderRow = useCallback((c: TreeRowContext<TreeNode>) => {
    const n = c.node;
    if (n.more !== undefined) return <span className="kp-muted kp-tree-more">{CPU.tree.moreRows(n.more)}</span>;
    return <span className="kp-tree-name"><MethodLabel method={n.row.method} />{n.row.recursive && <span className="kp-pill">↻</span>}</span>;
  }, []);

  const renderDeco = useCallback((c: TreeRowContext<TreeNode>) => {
    const n = c.node;
    if (n.more !== undefined) return null;
    const heat = basis === 'total' ? n.row.percentOfTotal : model.percentOfParent(n);
    return (
      <span className="kp-tree-nums">
        <HeatBar percent={heat} wide />
        <span className="kp-num" data-tooltip={CPU.colTips.total}>{formatPercent(n.row.percentOfTotal)}</span>
        <span className="kp-num kp-opt" data-tooltip={CPU.colTips.self}>{formatPercent(n.row.percentSelf)}</span>
        <span className="kp-num kp-opt" data-tooltip={CPU.colTips.totalMs}>{formatMs(n.row.inclusiveMs)}</span>
      </span>
    );
    // `ver` is not read, but the model changes under a stable identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basis, model, ver]);

  const selectedNode = selectedIds.size === 1 ? model.byId.get(Number([...selectedIds][0])) : undefined;
  const crumbs = selectedNode ? model.breadcrumb(selectedNode.row.id).filter((n) => n.more === undefined) : [];

  return (
    <div className="kp-tree-wrap" onKeyDown={onKeyDown}>
      <div className="kp-hs-tools">
        <Button size="sm" variant="primary" disabled={reverse || state.loading} onClick={() => void expandHot()} data-tooltip={CPU.actions.expandHotTip}>{CPU.actions.expandHot}</Button>
        <Button size="sm" onClick={() => handle.current?.collapseAll()}>{CPU.actions.collapseAll}</Button>
        <label className="kp-check" data-tooltip={CPU.actions.reverseTip}><input type="checkbox" checked={reverse} onChange={(e) => set({ reverse: e.target.checked })} /> {CPU.actions.reverse}</label>
        <label className="kp-check" data-tooltip={CPU.filters.collapseTip}><input type="checkbox" checked={collapseExternal} onChange={(e) => set({ collapseExternal: e.target.checked })} /> {CPU.filters.collapse}</label>
        <span className="kp-grow" />
        <Segmented<Basis> label={CPU.actions.percentOf} size="sm" value={basis} onChange={setBasis} options={[{ value: 'total', label: CPU.actions.ofTotal }, { value: 'parent', label: CPU.actions.ofParent }]} />
      </div>
      {crumbs.length > 0 && (
        <nav className="kp-crumbs" aria-label={CPU.tree.path}>
          {crumbs.map((n, i) => (
            <span key={n.row.id}>{i > 0 && <span className="kp-muted" aria-hidden="true"> › </span>}<button type="button" className="kp-link" onClick={() => pick(nodeId(n))}>{friendlyName(n.row.method).name}</button></span>
          ))}
        </nav>
      )}
      <div className="kp-hs-list">
        {state.error ? (
          <InlineAlert tone="bad" title={state.error.message}>{state.error.hint}</InlineAlert>
        ) : state.loading ? (
          <Delayed><Skeleton rows={8} height={20} /></Delayed>
        ) : model.roots.length === 0 ? (
          <EmptyState icon="cpu" title={CPU.empty.title} text={CPU.empty.text} />
        ) : (
          <VirtualTree<TreeNode>
            ref={handle} roots={model.roots} version={ver} getId={nodeId} getChildren={getChildren} renderRow={renderRow} renderDecorations={renderDeco}
            selectedIds={selectedIds} onSelectionChange={(ids, focused) => pick(ids.size === 1 ? [...ids][0]! : focused)}
            onExpandedChange={onExpanded} onActivate={(n) => { if (n.more === undefined) void goToSource(n.row.method); }} onContextMenu={onContext}
            ariaLabel={CPU.tree.aria} className="kp-vtree" rowHeight={26}
          />
        )}
      </div>
    </div>
  );
}
