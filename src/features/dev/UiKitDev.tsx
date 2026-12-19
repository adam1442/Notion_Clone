import { useState } from 'react';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Dropdown, Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { UiIcon, type UiIconName } from '@/ui/icons/UiIcon';
import { menuHeader, menuSeparator, showContextMenu, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { notify } from '@/state/notifications.store';
import { getMenuPerf } from '@/ui/menuPerf';

/**
 * #/dev/ui-kit - every shared component and state in one page. Flip theme / density / corners at the top and right-click the
 * panels. Dev route: removed together with the other #/dev routes if the project is ever cleaned up for desktop-only.
 */
const ICONS: UiIconName[] = ['copy', 'cut', 'paste', 'trash', 'pencil', 'plus', 'folder-open', 'refresh', 'run', 'stop', 'build', 'search', 'settings', 'eye', 'locate', 'undo', 'bug', 'commit', 'branch', 'history', 'terminal', 'flask', 'package', 'info', 'link', 'star'];

function demoMenu(): MenuItem[] {
  const many: MenuItem[] = Array.from({ length: 14 }, (_, i) => ({ id: `m${i}`, label: `Generated Entry ${i + 1}` }));
  return [
    menuHeader('h1', 'File'),
    { id: 'open', label: '&Open', icon: 'folder-open', shortcut: 'Ctrl+O' },
    { id: 'recent', label: 'Open Recent', icon: 'history', submenu: [{ id: 'r1', label: 'Kekenik.sln' }, { id: 'r2', label: 'پروژه نمونه.csproj' }, { id: 'r3', label: 'Deeper', submenu: [{ id: 'd1', label: 'Level 3', shortcut: 'F2' }] }] },
    menuSeparator('s1'),
    { id: 'chk', label: 'Show Line Numbers', checked: true, keepOpenOnClick: true },
    { id: 'chk2', label: 'Show Whitespace', checked: false, keepOpenOnClick: true },
    { id: 'r-a', label: 'Wrap: Off', radio: true, checked: true },
    { id: 'r-b', label: 'Wrap: On', radio: true, checked: false },
    menuSeparator('s2'),
    { id: 'dis', label: 'Disabled Item', disabled: true, shortcut: 'Ctrl+Z' },
    { id: 'rare', label: 'Rarely Useful (hidden when disabled)', disabled: true, hideWhenDisabled: true },
    { id: 'del', label: 'Delete…', icon: 'trash', danger: true, shortcut: 'Delete' },
    menuSeparator('s3'),
    { id: 'more', label: 'More (adds the filter field)', submenu: many },
    ...many,
  ];
}

export default function UiKitDev() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'dark');
  const [density, setDensity] = useState(document.documentElement.dataset.density ?? 'default');
  const [corners, setCorners] = useState(document.documentElement.dataset.corners ?? 'default');
  const [sw, setSw] = useState(true);
  const [cb, setCb] = useState(true);
  const [sel, setSel] = useState('b');
  const [dlg, setDlg] = useState(false);
  const [perf, setPerf] = useState<number[]>([]);
  const root = document.documentElement;

  return (
    <div className="dev" style={{ userSelect: 'text' }}>
      <h1>UI kit <a href="#/">back</a></h1>
      <div className="dev-row">
        <Dropdown value={theme} aria-label="Theme" onChange={(e) => { setTheme(e.target.value); root.dataset.theme = e.target.value; }}><option value="dark">Islands Dark</option><option value="light">Islands Light</option></Dropdown>
        <Dropdown value={density} aria-label="Density" onChange={(e) => { setDensity(e.target.value); root.dataset.density = e.target.value; }}><option value="compact">Compact</option><option value="default">Default</option><option value="comfortable">Comfortable</option></Dropdown>
        <Dropdown value={corners} aria-label="Corners" onChange={(e) => { setCorners(e.target.value); root.dataset.corners = e.target.value; }}><option value="sharp">Sharp</option><option value="default">Default</option><option value="round">Round</option></Dropdown>
      </div>

      <h2>Menus (right-click the box, or use the button)</h2>
      <div className="dev-row">
        <div className="dev-box dev-target" onContextMenu={(e) => showContextMenu(e, demoMenu)}>Right-click here</div>
        <Button onClick={(e) => showMenuBelow(e.currentTarget, demoMenu)}>Dropdown menu</Button>
        <Button variant="ghost" onClick={() => setPerf(getMenuPerf())}>Show menu-open timings</Button>
        <span className="dev-mono">{perf.length ? `ms: ${perf.join(', ')}` : ''}</span>
      </div>

      <h2>Buttons</h2>
      <div className="dev-row">
        <Button>Default</Button><Button variant="primary">Primary</Button><Button variant="secondary">Secondary</Button><Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button><Button variant="primary" loading>Loading</Button><Button disabled>Disabled</Button><Button variant="primary" disabled>Disabled</Button>
        <Button size="sm">Small</Button><Button size="lg">Large</Button>
        <IconButton icon="refresh" title="Refresh" size="sm" /><IconButton icon="settings" title="Settings" shortcut="Ctrl+Alt+S" />
      </div>

      <h2>Inputs and forms</h2>
      <div className="dev-row">
        <Input placeholder="Search…" aria-label="Search" /><Input defaultValue="Invalid value" aria-invalid="true" aria-label="Invalid" /><Input disabled defaultValue="Disabled" aria-label="Disabled" />
        <Select aria-label="Select" value={sel} onChange={setSel} options={[{ value: 'a', label: 'Option A' }, { value: 'b', label: 'Option B' }, { value: 'c', label: 'فارسی گزینه' }]} />
        <Switch checked={sw} onChange={setSw} label="Switch" /><Switch checked={false} onChange={() => undefined} label="Off" disabled />
        <Checkbox checked={cb} onChange={setCb} label="Checkbox" />
      </div>

      <h2>Chips, key caps, tooltips, toasts, dialog</h2>
      <div className="dev-row">
        <span className="chip">Chip</span><span className="chip" data-kind="accent">Accent</span><span className="kbd">Ctrl+Shift+F</span>
        <Button data-tooltip="Rich tooltip" data-tooltip-shortcut="Ctrl+K" data-tooltip-desc="Title, description and a shortcut chip.">Hover me</Button>
        <Button onClick={() => notify({ kind: 'success', title: 'Build succeeded', message: 'Kekenik.App built in 3.2 s.', timeoutMs: 4000 })}>Success toast</Button>
        <Button onClick={() => notify({ kind: 'error', title: 'Build failed', message: '3 errors in 2 files.', timeoutMs: 6000 })}>Error toast</Button>
        <Button onClick={() => setDlg(true)}>Open dialog</Button>
      </div>

      <h2>Icons (16 px, 1.5 px stroke)</h2>
      <div className="dev-row">{ICONS.map((n) => <span key={n} data-tooltip={n} style={{ display: 'inline-grid', placeItems: 'center', width: 28, height: 28 }}><UiIcon name={n} /></span>)}</div>

      <h2>Empty state</h2>
      <div className="dev-box" style={{ height: 160 }}>
        <div className="empty-state"><UiIcon name="search" size={20} /><div className="empty-state-title">No results</div><div>Try a different search term.</div><Button variant="primary">Clear Filters</Button></div>
      </div>

      <Dialog open={dlg} title="Example dialog" onClose={() => setDlg(false)} buttons={[{ id: 'c', label: 'Cancel', onClick: () => setDlg(false) }, { id: 'ok', label: 'OK', primary: true, onClick: () => setDlg(false) }]}>
        <p>Header, scrolling body and a right-aligned footer. Enter triggers the primary button, Esc closes.</p>
      </Dialog>
    </div>
  );
}
