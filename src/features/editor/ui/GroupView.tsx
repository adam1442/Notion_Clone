import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { basename } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { FileIcon, type FileIconProps } from '@/ui/icons/FileIcon';
import { useEditorSettings } from '../editorSettings';
import { docKey, getDoc, reloadDoc, useDocs, type DocState } from '../service/documents';
import { EditorService, type SymbolNode } from '../service/EditorService';
import { groupsActions, useGroups } from '../service/groupsStore';
import { useCaret } from '../service/uiState';
import { MonacoHost } from './MonacoHost';
import { TAB_DRAG_MIME, TabStrip } from './TabStrip';
import { Welcome } from './Welcome';
import { ResxOverlay } from '@/features/resx/Overlay';
import { EditorConfigOverlay } from '@/features/editorconfig/Overlay';
import { PreviewSplit } from '@/features/xaml/preview/PreviewSplit';
import { writeClipboard } from '@/ui/clipboard';
import { menuSeparator, showContextMenu } from '@/ui/menuStore';
import { actionItem } from '@/ui/menuHelpers';

import { DocBars } from './docBars';

// ---------------------------------------------------------------- banners
function DocBanner({ doc }: { doc: DocState }) {
  const forget = (): void => {
    const d = getDoc(doc.path);
    if (d) d.mtimeMs = Date.now() + 1; // "keep mine": ignore this disk state
    useDocs.setState((s) => ({ docs: { ...s.docs, [docKey(doc.path)]: { ...doc, external: 'none' } } }));
  };
  if (doc.external === 'changed') {
    return (
      <div className="kk-banner warn" role="status">
        <span>File changed on disk.</span>
        <button onClick={() => void reloadDoc(doc.path)}>Reload</button>
        <button onClick={() => EditorService.compareWithDisk(doc.path)}>Compare</button>
        <button onClick={forget}>Keep mine</button>
      </div>
    );
  }
  if (doc.external === 'deleted') {
    return (
      <div className="kk-banner error" role="status">
        <span>File deleted on disk.</span>
        <button onClick={forget}>Keep</button>
        <button onClick={() => void EditorService.closeTab(doc.path)}>Close</button>
      </div>
    );
  }
  if (doc.large === 'huge') return <div className="kk-banner info">File is too large to edit ({(doc.sizeBytes / 1048576).toFixed(1)} MB) — opened read-only.</div>;
  if (doc.large === 'large') return <div className="kk-banner info">Large file ({(doc.sizeBytes / 1048576).toFixed(1)} MB): semantic highlighting, folding, bracket colors and suggestions are off.</div>;
  return null;
}

// ---------------------------------------------------------------- breadcrumbs
function chain(nodes: SymbolNode[], line: number): SymbolNode[] {
  for (const n of nodes) {
    if (line >= n.startLine && line <= n.endLine) return [n, ...chain(n.children ?? [], line)];
  }
  return [];
}

function Breadcrumbs({ path, focused }: { path: string; focused: boolean }) {
  const root = useWorkspace((s) => s.root);
  const wsName = useWorkspace((s) => s.name);
  const line = useCaret((s) => s.line);
  const [symbols, setSymbols] = useState<SymbolNode[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = (): void => {
      const src = EditorService.getSymbolSource();
      if (!src) return setSymbols([]);
      const uri = getDoc(path)?.model.uri.toString();
      if (uri) void src.getSymbols(uri).then((s) => !cancelled && setSymbols(s)).catch(() => !cancelled && setSymbols([]));
    };
    load();
    const off = EditorService.onDidChangeSymbols(load);
    const off2 = EditorService.getSymbolSource()?.onDidChange?.((u) => u === getDoc(path)?.model.uri.toString() && load());
    return () => {
      cancelled = true;
      off();
      off2?.();
    };
  }, [path]);

  const segments = useMemo(() => {
    const norm = path.replace(/\\/g, '/');
    const inRoot = root && norm.toLowerCase().startsWith(root.toLowerCase() + '/');
    const base = inRoot ? root : norm.slice(0, norm.indexOf('/') + 1).replace(/\/$/, '');
    const rest = norm.slice(base.length).split('/').filter(Boolean);
    const out: { label: string; full: string }[] = [];
    if (inRoot) out.push({ label: wsName || basename(root), full: root });
    let acc = base;
    for (const r of rest) {
      acc = `${acc}/${r}`;
      out.push({ label: r, full: acc });
    }
    return out;
  }, [path, root, wsName]);

  const syms = focused ? chain(symbols, line) : [];
  return (
    <div
      className="kk-breadcrumbs"
      aria-label="Breadcrumbs"
      onContextMenu={(e) =>
        showContextMenu(e, [
          { id: 'cp', label: 'Copy &Path', icon: 'copy', run: () => void writeClipboard(path) },
          { id: 'crp', label: 'Copy &Relative Path', run: () => void writeClipboard(EditorService.relativePath(path)) },
          { id: 'rv', label: 'Reveal in E&xplorer', run: () => EditorService.revealInExplorer(path) },
          menuSeparator('s1'),
          actionItem('editor.toggleBreadcrumbs', { label: '&Hide Breadcrumbs' }),
        ])
      }
    >
      {segments.map((s, i) => (
        <span key={s.full} className="kk-crumb">
          {i > 0 && <span className="kk-crumb-sep">›</span>}
          <button className={i === segments.length - 1 ? 'last' : ''} onClick={() => EditorService.navigateToPath(s.full)}>
            {s.label}
          </button>
        </span>
      ))}
      {syms.map((n) => (
        <span key={`${n.name}-${n.startLine}`} className="kk-crumb">
          <span className="kk-crumb-sep">›</span>
          <button onClick={() => EditorService.revealLine(path, n.startLine)}>
            <FileIcon symbol={n.kind as FileIconProps['symbol']} size={14} /> {n.name}
          </button>
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- group
type Zone = 'center' | 'right' | 'bottom' | null;

export function GroupView({ groupId }: { groupId: number }) {
  const group = useGroups((s) => s.groups[groupId]);
  const focused = useGroups((s) => s.focused === groupId);
  const settings = useEditorSettings();
  const doc = useDocs((s) => (group?.active ? s.docs[docKey(group.active)] : undefined));
  const [zone, setZone] = useState<Zone>(null);
  if (!group) return null;

  const zoneOf = (e: DragEvent<HTMLElement>): Zone => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    return x > 0.7 ? 'right' : y > 0.7 ? 'bottom' : 'center';
  };
  const onDrop = (e: DragEvent<HTMLElement>): void => {
    const raw = e.dataTransfer.getData(TAB_DRAG_MIME);
    const z = zoneOf(e);
    setZone(null);
    if (!raw) return;
    e.preventDefault();
    const { groupId: from, path } = JSON.parse(raw) as { groupId: number; path: string };
    if (z === 'center') {
      groupsActions.moveTab(from, groupId, path, group.tabs.length);
      groupsActions.activateTab(groupId, path);
    } else {
      const created = groupsActions.split(groupId, z === 'right' ? 'row' : 'column', path);
      if (created !== null && from !== created) {
        const closed = useGroups.getState().closed;
        groupsActions.closeTab(from, path);
        useGroups.setState({ closed });
      }
    }
  };

  return (
    <div className={`kk-group${focused ? ' focused' : ''}`} onMouseDownCapture={() => groupsActions.focusGroup(groupId)}>
      <TabStrip groupId={groupId} tabs={group.tabs} active={group.active} />
      {settings.showBreadcrumbs && group.active && <Breadcrumbs path={group.active} focused={focused} />}
      {doc && <DocBanner doc={doc} />}
      {group.active && <DocBars path={group.active} />}
      <div
        className="kk-editor-body"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(TAB_DRAG_MIME)) return;
          e.preventDefault();
          setZone(zoneOf(e));
        }}
        onDragLeave={() => setZone(null)}
        onDrop={onDrop}
      >
        <MonacoHost groupId={groupId} path={group.active} />
        <ResxOverlay path={group.active} />
        <EditorConfigOverlay path={group.active} />
        <PreviewSplit path={group.active} />
        {!group.active && <Welcome />}
        {zone && <div className={`kk-drop-zone ${zone}`} />}
      </div>
    </div>
  );
}
