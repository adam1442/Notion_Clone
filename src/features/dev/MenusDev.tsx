import { useMemo, useRef, useState } from 'react';
import { buildMainMenu, buildSettingsMenu } from '@/shell/mainMenu';
import { toolWindows } from '@/shell/toolWindows';
import { buildMenu as buildExplorerMenu } from '@/features/explorer/menus';
import type { ExpNode } from '@/features/explorer/nodes';
import { branchMenu } from '@/features/git/ui/BranchesPopup';
import { Button } from '@/ui/Button';
import { menuSeparator, showMenuBelow, type MenuItem } from '@/ui/contextMenu';
import { buildEditMenu } from '@/ui/menuInput';

/**
 * #/dev/menus - visual review of every context-menu model that can be built without live editor state, plus a stress
 * model (long list, scroll chevrons, 3 submenu levels, disabled / danger / checked / icon / shortcut / mnemonic items).
 * Menus that need a live editor, tab, terminal or row are listed under "Live only" with where to right-click.
 * (Removed by the cleanup agent together with the other #/dev routes.)
 */

function stress(): MenuItem[] {
  const many: MenuItem[] = Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, label: `Generated item ${i + 1}`, shortcut: i % 5 === 0 ? `Ctrl+Alt+${(i % 9) + 1}` : undefined }));
  return [
    { id: 'a', label: '&Open', icon: 'folder-open', shortcut: 'Ctrl+O' },
    { id: 'b', label: 'Open &Recent', icon: 'history', submenu: [
      { id: 'b1', label: 'Kekenik.sln' },
      { id: 'b2', label: 'Persian – پروژه نمونه.csproj' },
      { id: 'b3', label: 'Deeper', submenu: [{ id: 'b3a', label: 'Level 3 item', shortcut: 'F2' }, { id: 'b3b', label: 'Disabled', disabled: true }, { id: 'b3c', label: 'Level 4', submenu: [{ id: 'b3c1', label: 'Leaf' }] }] },
    ] },
    { id: 'c', label: 'Checked item', checked: true },
    { id: 'd', label: 'Unchecked item', checked: false },
    { id: 'e', label: 'Disabled item', disabled: true, shortcut: 'Ctrl+Z' },
    { id: 'e2', label: 'Disabled submenu', disabled: true, submenu: [{ id: 'x', label: 'x' }] },
    menuSeparator('s1'),
    { id: 'f', label: '&Delete…', icon: 'trash', danger: true, shortcut: 'Delete' },
    { id: 'g', label: 'Very long label that keeps going to check the width of the menu panel', shortcut: 'Ctrl+Shift+Alt+Home' },
    menuSeparator('s2'),
    { id: 'many', label: 'Very long submenu (80 items)', submenu: many },
    ...many.slice(0, 30),
  ];
}

const node = (kind: ExpNode['kind'], name: string, path: string, extra: Partial<ExpNode> = {}): ExpNode => ({ id: `${kind}:${path}`, kind, name, path, ...extra });

interface Model { id: string; title: string; build(): MenuItem[] }

export default function MenusDev() {
  const input = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState('');
  const models = useMemo<Model[]>(() => {
    const base: Model[] = [
      { id: 'stress', title: 'Stress model (scroll chevrons, 4 levels, states)', build: stress },
      { id: 'main', title: 'Main menu (hamburger)', build: buildMainMenu },
      { id: 'settings', title: 'Toolbar / settings gear menu', build: buildSettingsMenu },
      { id: 'edit', title: 'Text field: Cut / Copy / Paste / Select All', build: () => buildEditMenu(input.current ?? document.body) },
      { id: 'exp-file', title: 'Explorer: file', build: () => buildExplorerMenu([node('file', 'Program.cs', 'C:/proj/App/Program.cs', { projectPath: 'C:/proj/App/App.csproj' })]) },
      { id: 'exp-dir', title: 'Explorer: folder', build: () => buildExplorerMenu([node('dir', 'Services', 'C:/proj/App/Services', { projectPath: 'C:/proj/App/App.csproj' })]) },
      { id: 'exp-proj', title: 'Explorer: project', build: () => buildExplorerMenu([node('project', 'App', 'C:/proj/App/App.csproj')]) },
      { id: 'exp-sln', title: 'Explorer: solution', build: () => buildExplorerMenu([node('solution', 'Kekenik', 'C:/proj/Kekenik.sln')]) },
      { id: 'br-local', title: 'Git: local branch', build: () => branchMenu({ name: 'feature/menus', isRemote: false, hash: 'abc1234', current: false, ahead: 1, behind: 0 } as Parameters<typeof branchMenu>[0], 'main') },
      { id: 'br-remote', title: 'Git: remote branch', build: () => branchMenu({ name: 'origin/main', remote: 'origin', isRemote: true, hash: 'def5678', current: false, ahead: 0, behind: 0 } as Parameters<typeof branchMenu>[0], 'main') },
    ];
    const tw = toolWindows.list().filter((d) => d.optionsMenu).map((d): Model => ({ id: `tw-${d.id}`, title: `Tool window options: ${d.title}`, build: () => d.optionsMenu?.() ?? [] }));
    return [...base, ...tw];
  }, []);

  const open = (m: Model, el: Element): void => {
    setShown(m.title);
    let items: MenuItem[] = [];
    try {
      items = m.build();
    } catch (e) {
      items = [{ id: 'err', label: `Model failed: ${e instanceof Error ? e.message : String(e)}`, disabled: true }];
    }
    showMenuBelow(el, items.length ? items : [{ id: 'empty', label: '(empty model)', disabled: true }]);
  };

  return (
    <div style={{ padding: 24, maxWidth: 880, margin: '0 auto', overflow: 'auto', height: '100vh' }}>
      <h2 style={{ margin: '0 0 4px' }}>Context menu models</h2>
      <p style={{ color: 'var(--text-2)', marginTop: 0 }}>Click a row to open its menu below the button. Keyboard: Tab to a button, Enter, then arrows / Left / Right / Esc / Alt+letter / type-ahead. Last opened: {shown || '–'}</p>
      <div style={{ display: 'grid', gap: 6, gridTemplateColumns: '1fr 1fr' }}>
        {models.map((m) => (
          <Button key={m.id} onClick={(e) => open(m, e.currentTarget)}>{m.title}</Button>
        ))}
      </div>
      <h3>Text field</h3>
      <input ref={input} className="input" defaultValue="Right-click or press Shift+F10 here – سلام دنیا" style={{ width: '100%', height: 28 }} />
      <h3>Right-click target (Shift+F10 / context-menu key)</h3>
      <div tabIndex={0} className="dev-box" onContextMenu={(e) => { e.preventDefault(); showMenuBelow(e.currentTarget, stress()); }} style={{ padding: 16, border: '1px dashed var(--border)' }}>Focus me and press the context-menu key</div>
      <h3>Live only (needs real state – right-click in the app)</h3>
      <ul style={{ color: 'var(--text-2)', lineHeight: 1.6 }}>
        <li>Editor (Rider order: Go To, Refactor, Generate, Find Usages, clipboard, Copy Reference, Folding, Format, Optimize Usings, Git) · editor tab · gutter (git hunks) · breadcrumbs (Monaco)</li>
        <li>Explorer / Packages nodes · tool-window header and stripe buttons · terminal tab and body</li>
        <li>Problems / Build issue rows · Run / Build console · Find results (file + match rows)</li>
        <li>Git log rows, refs tree, changes tree · status bar widgets · Welcome recent list · toolbar</li>
      </ul>
    </div>
  );
}
