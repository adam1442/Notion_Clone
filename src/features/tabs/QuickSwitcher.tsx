import { FileText } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n/useT';
import { useRecentStore } from '@/store/recentStore';
import { useWorkflowStore } from '@/store/workflowStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Dialog } from '@/ui/Dialog';
import styles from './tabs.module.css';

/**
 * Recent-pages switcher (Ctrl-Tab style). Deliberately separate from the command palette: no search box, no
 * commands, just the last pages in most-recently-used order. Opened with Mod+Shift+O; repeating the chord moves
 * down the list, and RELEASING the modifier opens the highlighted page. Arrows/Tab/Enter/Esc work too, so it is
 * fully usable without the chord.
 */
export function QuickSwitcher() {
  const t = useT();
  const navigate = useNavigate();
  const open = useWorkflowStore((s) => s.switcherOpen);
  const chord = useWorkflowStore((s) => s.switcherChord);
  const close = useWorkflowStore((s) => s.closeSwitcher);
  const recent = useRecentStore((s) => s.ids);
  const pages = useWorkspaceStore((s) => s.pages);
  const ids = recent.filter((id) => pages[id] !== undefined && pages[id]?.archivedAt === null);
  const [index, setIndex] = useState(1);

  useEffect(() => {
    if (open) setIndex(ids.length > 1 ? 1 : 0);
    // Reset only when the overlay opens, not when the list changes underneath it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const commit = (at: number): void => {
    const id = ids[at];
    close();
    if (id) navigate(`/p/${id}`);
  };

  useEffect(() => {
    if (!open || !chord) return undefined;
    const onKeyUp = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Control' || event.key === 'Meta') commit(index);
    };
    window.addEventListener('keyup', onKeyUp);
    return () => window.removeEventListener('keyup', onKeyUp);
    // `commit` only reads `ids`, `close` and `navigate`, which are current for this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, chord, index, ids.length]);

  const move = (step: number): void => {
    if (ids.length > 0) setIndex((i) => (i + step + ids.length) % ids.length);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey) || (mod && event.shiftKey && event.code === 'KeyO' && !event.altKey)) {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey)) {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      commit(index);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && close()}>
      <Dialog.Content title={t('switcher.title')} description={t('switcher.hint')} closeLabel={t('common.close')} size="sm">
        {ids.length === 0 ? (
          <p className={styles['switcherEmpty']}>{t('switcher.empty')}</p>
        ) : (
          <ul
            role="listbox"
            tabIndex={0}
            ref={(el) => el?.focus()}
            aria-label={t('switcher.label')}
            aria-activedescendant={`switcher-${ids[index] ?? ''}`}
            className={styles['switcherList']}
            onKeyDown={onKeyDown}
          >
            {ids.map((id, i) => {
              const page = pages[id];
              return (
                <li
                  key={id}
                  id={`switcher-${id}`}
                  role="option"
                  aria-selected={i === index}
                  className={styles['switcherItem']}
                  onClick={() => commit(i)}
                  onKeyDown={undefined}
                >
                  {page?.icon ? <span aria-hidden="true">{page.icon}</span> : <FileText size={16} aria-hidden="true" />}
                  <span dir="auto">{page?.title.trim() ? page.title : t('page.untitled')}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Dialog.Content>
    </Dialog.Root>
  );
}
