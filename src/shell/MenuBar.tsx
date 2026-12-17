import { useEffect, useRef } from 'react';
import { buildMainMenu } from './mainMenu';
import { showMenuBelow, useMenuStore } from '@/ui/contextMenu';

/** Optional classic menu bar (setting "Show main menu in a separate toolbar"). Alt+<mnemonic> opens a menu; hovering switches while one is open. */
export function MenuBar() {
  const ref = useRef<HTMLDivElement>(null);
  const open = (label: string): void => {
    const btn = ref.current?.querySelector<HTMLElement>(`[data-menu="${label}"]`);
    const item = buildMainMenu().find((m) => m.label === label);
    if (btn && item?.submenu) showMenuBelow(btn, item.submenu);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || e.code.slice(0, 3) !== 'Key') return;
      const letter = e.code.slice(3);
      const hit = buildMainMenu().find((m) => m.label[0].toUpperCase() === letter);
      if (hit) { e.preventDefault(); open(hit.label); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="menubar" ref={ref} role="menubar">
      {buildMainMenu().map((m) => (
        <button key={m.id} className="menubar-btn" role="menuitem" data-menu={m.label} onClick={() => open(m.label)} onMouseEnter={() => useMenuStore.getState().open && open(m.label)}>
          <u>{m.label[0]}</u>{m.label.slice(1)}
        </button>
      ))}
    </div>
  );
}
