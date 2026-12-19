import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { useSettings } from '@/state/settings.store';
import { executeAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { useGroups } from '@/features/editor/service/groupsStore';
import { dirname } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { showContextMenu } from '@/ui/menuStore';
import { VirtualTree, type TreeRowContext, type VirtualTreeHandle } from '@/ui/VirtualTree';
import { useProjects } from '../project/projectStore';
import { useDecorationVersion } from './decorations';
import { beginRename, commitRename, copyNodes, deleteNodes, dirOfNode, dropInto, locate, nodePaths, openNode, pasteInto } from './commands';
import { useExplorer } from './explorerStore';
import { ExplorerRow, RenameInput } from './ExplorerRow';
import { buildMenu } from './menus';
import type { ExpNode } from './nodes';
import { explorerTree, useTreeVersion } from './tree';
import './explorer.css';

const PackagesView = lazy(() => import('./PackagesView'));
const ScratchPanel = lazy(() => import('../scratch/ScratchPanel'));
const getId = (n: ExpNode): string => n.id;
const getChildren = (n: ExpNode): readonly ExpNode[] | undefined => n.children;
const getText = (n: ExpNode): string => n.name;
let dragPaths: string[] = [];

function EmptyState() {
  const run = (id: string): void => void executeAction(id, undefined, 'toolbar');
  return (
    <div className="kk-empty">
      <p>No project is open.</p>
      <Button variant="primary" onClick={() => run('workspace.openDemo')}>Open Demo Solution (.sln)</Button>
      <Button onClick={() => run('workspace.openDemo.slnx')}>Open Demo .slnx (CPM, web, WPF)</Button>
      <Button onClick={() => run('workspace.openDemo.project')}>Open Solution-less .csproj</Button>
      <Button onClick={() => run('workspace.openDemo.folder')}>Open Plain Folder</Button>
      <Button onClick={() => run('workspace.openFolder')}>Open Folder…</Button>
    </div>
  );
}

async function restoreExpansion(): Promise<void> {
  const wanted = new Set(useExplorer.getState().expanded);
  for (let pass = 0; pass < 14; pass++) {
    let progressed = false;
    for (const id of wanted) {
      const n = explorerTree.get(id);
      if (n && n.children !== undefined && !n.loaded && n.kind !== 'more') {
        await explorerTree.load(n);
        progressed = true;
      }
    }
    if (!progressed) break;
  }
}

function TreeView() {
  const treeVersion = useTreeVersion((s) => s.version);
  const decoVersion = useDecorationVersion((s) => s.version);
  const projVersion = useProjects((s) => s.version);
  const startup = useProjects((s) => s.startupProject);
  const solution = useProjects((s) => s.solution);
  const descriptor = useProjects((s) => s.descriptor);
  const view = useExplorer((s) => s.view);
  const options = useExplorer((s) => s.options);
  const hiddenNames = useSettings((s) => s.values['explorer.hiddenNames']);
  const selected = useExplorer((s) => s.selected);
  const editingId = useExplorer((s) => s.editingId);
  const nonce = useExplorer((s) => s.expandedNonce);
  const reveal = useExplorer((s) => s.reveal);
  const clipboard = useExplorer((s) => s.clipboard);
  const handle = useRef<VirtualTreeHandle>(null);
  const initialExpanded = useRef(useExplorer.getState().expanded);
  const solutionExt = descriptor?.entryPath?.slice(descriptor.entryPath.lastIndexOf('.')).toLowerCase() ?? '';
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  // (Re)build roots when the workspace, solution file, view or any listing option changes.
  useEffect(() => {
    explorerTree.rebuild();
    void restoreExpansion();
  }, [descriptor, solution, view, options.showHidden, options.showBinObj, options.nesting, options.sort, options.compact, options.showMembers, hiddenNames]);

  // Models arrive in the background: refresh loaded project nodes (dependencies / TFM badges).
  useEffect(() => {
    const t = setTimeout(() => void explorerTree.refreshProjects(), 250);
    return () => clearTimeout(t);
  }, [projVersion]);

  // Programmatic expansion changes (restore, Expand All, reveal, collapse).
  useEffect(() => {
    handle.current?.setExpanded(useExplorer.getState().expanded);
    void restoreExpansion();
  }, [nonce]);

  useEffect(() => {
    if (!reveal) return;
    const t = setTimeout(() => {
      handle.current?.setExpanded(useExplorer.getState().expanded);
      setTimeout(() => handle.current?.scrollToId(reveal.id), 40);
    }, 30);
    return () => clearTimeout(t);
  }, [reveal]);

  // Always Select Opened File.
  useEffect(() => {
    if (!options.alwaysSelectOpened) return;
    let last: string | null = null;
    return useGroups.subscribe((s) => {
      const active = s.groups[s.focused]?.active ?? null;
      if (active && active !== last) { last = active; void locate(active); }
    });
  }, [options.alwaysSelectOpened]);

  const renderRow = useCallback(
    (ctx: TreeRowContext<ExpNode>) => (
      <ExplorerRow node={ctx.node} expanded={ctx.expanded} cut={clipboard?.mode === 'cut' && !!ctx.node.path && clipboard.paths.includes(ctx.node.path)} startup={ctx.node.path === startup && ctx.node.kind === 'project'} solutionExt={solutionExt} tick={decoVersion + projVersion} />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [decoVersion, projVersion, startup, solutionExt, clipboard],
  );
  const renderEditor = useCallback(
    (ctx: TreeRowContext<ExpNode>) => <RenameInput node={ctx.node} onCommit={(n) => void commitRename(ctx.node, n)} onCancel={() => useExplorer.getState().setEditing(null)} />,
    [],
  );

  const onExpandedChange = useCallback((node: ExpNode, expanded: boolean) => {
    // getExpanded() may still lag one toggle behind inside this callback, so apply the toggled node explicitly.
    const ids = new Set(handle.current?.getExpanded() ?? []);
    if (expanded) ids.add(node.id); else ids.delete(node.id);
    useExplorer.getState().setExpandedFromTree(Array.from(ids));
    if (expanded && (!node.loaded || node.data?.members === true) && node.children !== undefined) void explorerTree.load(node);
  }, []);
  const onSelectionChange = useCallback((ids: ReadonlySet<string>) => useExplorer.getState().setSelected(Array.from(ids)), []);
  const selectedNodes = (): ExpNode[] => useExplorer.getState().selected.map((id) => explorerTree.get(id)).filter((n): n is ExpNode => !!n);

  const onContextMenu = useCallback((node: ExpNode | null, e: MouseEvent) => {
    const target = node ?? explorerTree.roots[0];
    if (!target) return;
    const nodes = node ? selectedNodes() : [target];
    showContextMenu(e, buildMenu(nodes.length ? nodes : [target]));
  }, []);

  const onKeyDown = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    const nodes = selectedNodes();
    const first = nodes[0];
    const mod = e.ctrlKey || e.metaKey;
    if ((e.key === 'F2' || (e.key === 'F6' && e.shiftKey)) && first) { e.preventDefault(); beginRename(first); }
    else if (e.key === 'Delete' && nodePaths(nodes).length) { e.preventDefault(); void deleteNodes(nodes); }
    else if (mod && e.code === 'KeyC') { e.preventDefault(); copyNodes(nodes, 'copy'); }
    else if (mod && e.code === 'KeyX') { e.preventDefault(); copyNodes(nodes, 'cut'); }
    else if (mod && e.code === 'KeyV' && first) { e.preventDefault(); const d = dirOfNode(first); if (d) void pasteInto(d); }
    else if (e.altKey && e.key === 'Home') {
      e.preventDefault();
      const g = useGroups.getState();
      void locate(g.groups[g.focused]?.active ?? undefined);
    }
  };

  const onDragStart = useCallback((nodes: ExpNode[], e: DragEvent) => {
    dragPaths = nodePaths(nodes);
    if (dragPaths.length === 0) { e.preventDefault(); return; }
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', dragPaths.join('\n'));
  }, []);
  const dropTarget = (n: ExpNode): string | undefined => (n.kind === 'dir' || n.kind === 'root' || n.kind === 'file' || n.kind === 'project' ? dirOfNode(n) : undefined);
  const onDragOver = useCallback((node: ExpNode, e: DragEvent) => {
    if (dragPaths.length === 0 || !dropTarget(node)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
  }, []);
  const onDrop = useCallback((node: ExpNode, e: DragEvent) => {
    const dest = dropTarget(node);
    if (!dest || dragPaths.length === 0) return;
    e.preventDefault();
    const paths = dragPaths;
    dragPaths = [];
    void dropInto(paths, dest, e.ctrlKey);
  }, []);

  const roots = explorerTree.roots;
  const count = roots.length;
  return (
    <div className="kk-tree-wrap" onKeyDown={onKeyDown}>
      {count === 0 ? <div className="kk-empty">Loading…</div> : (
        <VirtualTree<ExpNode>
          ref={handle}
          roots={roots}
          getId={getId}
          getChildren={getChildren}
          renderRow={renderRow}
          renderEditor={renderEditor}
          editingId={editingId}
          version={treeVersion + projVersion}
          defaultExpandedIds={initialExpanded.current}
          selectedIds={selectedSet}
          onSelectionChange={onSelectionChange}
          onExpandedChange={onExpandedChange}
          onActivate={openNode}
          onContextMenu={onContextMenu}
          getTypeAheadText={getText}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          ariaLabel="Explorer"
        />
      )}
    </div>
  );
}

export default function ExplorerPanel() {
  const descriptor = useProjects((s) => s.descriptor);
  const kind = useWorkspace((s) => s.kind);
  const view = useExplorer((s) => s.view);
  if (view === 'scratches') return <Suspense fallback={null}><ScratchPanel /></Suspense>;
  if (!descriptor || kind === 'none') return <EmptyState />;
  if (view === 'packages') return <Suspense fallback={null}><PackagesView /></Suspense>;
  return <TreeView />;
}

export { platform, dirname };
