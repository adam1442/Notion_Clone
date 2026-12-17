import { useCallback, useMemo, useRef, useState } from 'react';
import { fromFileUri, toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { menuSeparator, showContextMenu, type MenuItem } from '@/ui/contextMenu';
import { Dialog } from '@/ui/Dialog';
import { FileIcon } from '@/ui/icons/FileIcon';
import type { SymbolId } from '@/ui/icons/sprite';
import { Input } from '@/ui/Input';
import { Popup } from '@/ui/Popup';
import { Select } from '@/ui/Select';
import { Tabs, type TabItem } from '@/ui/Tabs';
import { VirtualList } from '@/ui/VirtualList';
import { VirtualTree, type TreeRowContext, type VirtualTreeHandle } from '@/ui/VirtualTree';

interface Node {
  id: string;
  name: string;
  children?: Node[];
}

const GROUPS = 50;
const PER_GROUP = 1000;

function buildTree(): Node[] {
  return Array.from({ length: GROUPS }, (_, g) => ({
    id: `g${g}`,
    name: `Group ${g}`,
    children: Array.from({ length: PER_GROUP }, (_, i) => ({ id: `g${g}-${i}`, name: i % 7 === 0 ? `Item${i}.csproj` : `Class${i}.cs` })),
  }));
}

const getId = (n: Node): string => n.id;
const getChildren = (n: Node): readonly Node[] | undefined => n.children;
const PATH = 'C:/Demo/SampleSolution/src/App/Samples/سلام‌دنیا.cs';

const menu: MenuItem[] = [
  { id: 'new', label: 'New', icon: 'plus', submenu: [{ id: 'cls', label: 'C# Class', shortcut: 'Alt+Insert' }, { id: 'itf', label: 'Interface' }, { id: 'more', label: 'More', submenu: [{ id: 'deep', label: 'Deeply nested' }] }] },
  { id: 'copy', label: 'Copy', icon: 'copy', shortcut: 'Ctrl+C' },
  { id: 'chk', label: 'Checked item', checked: true },
  { id: 'off', label: 'Disabled', disabled: true },
  menuSeparator('s'),
  { id: 'del', label: 'Delete', icon: 'trash', danger: true, shortcut: 'Del' },
];

export default function DevUi() {
  const roots = useMemo(buildTree, []);
  const treeRef = useRef<VirtualTreeHandle>(null);
  const [dialog, setDialog] = useState(false);
  const [popup, setPopup] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [checked, setChecked] = useState(true);
  const [sel, setSel] = useState('b');
  const [tabs, setTabs] = useState<TabItem[]>(['Program.cs', 'App.csproj', 'سلام.cs', 'README.md', 'appsettings.json'].map((t, i) => ({ id: t, title: t, modified: i === 1, icon: <FileIcon name={t} /> })));
  const [activeTab, setActiveTab] = useState<string | null>('Program.cs');
  const expanded = useMemo(() => roots.map((r) => r.id), [roots]);

  const renderRow = useCallback((c: TreeRowContext<Node>) => {
    const symbol: SymbolId | undefined = c.node.children ? 'folder' : undefined;
    return (
      <>
        <FileIcon name={c.node.name} symbol={symbol} open={c.expanded} />
        <span>{c.node.name}</span>
      </>
    );
  }, []);
  const renderDeco = useCallback((c: TreeRowContext<Node>) => (c.node.children ? <span>{PER_GROUP} items</span> : null), []);
  const renderListRow = useCallback((i: number) => <span>List row {i + 1} — ردیف شماره {i + 1}</span>, []);

  const uri = toFileUri(PATH);
  const roundTrip = fromFileUri(uri) === PATH;

  return (
    <div className="dev">
      <h1>UI kit (dev) <a href="#/">← back to IDE</a></h1>

      <section className="dev-section">
        <h2>VirtualTree — {(GROUPS * (PER_GROUP + 1)).toLocaleString()} rows</h2>
        <div className="dev-row">
          <Button onClick={() => treeRef.current?.collapseAll()}>Collapse all</Button>
          <Button onClick={() => treeRef.current?.setExpanded(expanded)}>Expand groups</Button>
        </div>
        <div className="dev-box" style={{ height: 320 }}>
          <VirtualTree<Node> ref={treeRef} roots={roots} getId={getId} getChildren={getChildren} renderRow={renderRow} renderDecorations={renderDeco} defaultExpandedIds={expanded} ariaLabel="Synthetic tree" onContextMenu={(_n, e) => showContextMenu(e, menu)} />
        </div>
      </section>

      <section className="dev-section">
        <h2>VirtualList — 10 000 rows</h2>
        <div className="dev-box" style={{ height: 140 }}>
          <VirtualList count={10000} renderRow={renderListRow} ariaLabel="Synthetic list" />
        </div>
      </section>

      <section className="dev-section">
        <h2>Context menu · Dialog · Popup · Toast</h2>
        <div className="dev-row">
          <div className="dev-box dev-target" onContextMenu={(e) => showContextMenu(e, menu)}>Right-click here</div>
          <Button onClick={() => setDialog(true)}>Open dialog</Button>
          <Button onClick={(e) => { setAnchor(e.currentTarget); setPopup((v) => !v); }}>Toggle popup</Button>
          <Button onClick={() => notify({ kind: 'success', title: 'Saved', message: 'Everything is fine.' })}>Success toast</Button>
          <Button onClick={() => notify({ kind: 'error', title: 'Build failed', message: '2 errors', actions: [{ label: 'Show', run: () => undefined }] })}>Error toast</Button>
        </div>
        <Popup open={popup} anchor={anchor} onClose={() => setPopup(false)}><div style={{ padding: 12 }}>Anchored popup content</div></Popup>
        <Dialog open={dialog} title="Rename" onClose={() => setDialog(false)} buttons={[{ id: 'c', label: 'Cancel', onClick: () => setDialog(false) }, { id: 'ok', label: 'Rename', primary: true, onClick: () => setDialog(false) }]}>
          <Input defaultValue="Program.cs" aria-label="New name" style={{ width: '100%' }} />
        </Dialog>
      </section>

      <section className="dev-section">
        <h2>Tabs · inputs</h2>
        <Tabs tabs={tabs} activeId={activeTab} onActivate={setActiveTab} onClose={(id) => setTabs((t) => t.filter((x) => x.id !== id))} onReorder={(f, to) => setTabs((t) => { const n = [...t]; const [m] = n.splice(f, 1); n.splice(to, 0, m); return n; })} />
        <div className="dev-row" style={{ marginTop: 12 }}>
          <Input placeholder="Input" aria-label="Sample input" />
          <Checkbox checked={checked} onChange={setChecked} label="Checkbox" />
          <Select value={sel} onChange={setSel} options={[{ value: 'a', label: 'Option A' }, { value: 'b', label: 'Option B' }]} />
          <Button variant="primary">Primary</Button>
          <Button variant="ghost">Ghost</Button>
        </div>
      </section>

      <section className="dev-section">
        <h2>Paths &amp; file icons</h2>
        <p className="dev-mono">{PATH}</p>
        <p className="dev-mono">{uri}</p>
        <p>Round trip: {roundTrip ? '✅ ok' : '❌ failed'}</p>
        <div className="dev-row">
          {['a.cs', 'a.csproj', 'a.sln', 'a.slnx', 'a.fsproj', 'a.vbproj', 'a.props', 'a.targets', 'a.json', 'a.xml', 'a.xaml', 'a.razor', 'a.cshtml', 'a.md', 'a.yml', '.editorconfig', '.gitignore', 'a.config', 'x.bin'].map((n) => <FileIcon key={n} name={n} size={20} />)}
          {(['folder', 'folder-open', 'folder-src', 'folder-test', 'project-cs', 'project-web', 'namespace', 'class', 'interface', 'struct', 'enum', 'record', 'method', 'property', 'field', 'event', 'constant', 'keyword'] as SymbolId[]).map((s) => <FileIcon key={s} symbol={s} size={20} />)}
        </div>
      </section>
    </div>
  );
}
