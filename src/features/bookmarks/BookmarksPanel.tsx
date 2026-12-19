import { useMemo, useState, type DragEvent } from 'react';
import { IconButton } from '@/ui/IconButton';
import { showContextMenu } from '@/ui/menuStore';
import { useSetting } from '@/features/settings/api';
import { basename } from '@/platform/path';
import { DEFAULT_LIST, MAX_BOOKMARKS, useBookmarks, type Bookmark } from './store';
import { clearAllBookmarks, openBookmark } from './actions';
import './bookmarks.css';

type Mode = 'file' | 'list';
const where = (b: Bookmark): string => (b.line > 0 ? `${basename(b.path)}:${b.line}` : basename(b.path));
const matches = (b: Bookmark, q: string): boolean => !q || `${b.description} ${b.preview} ${b.path} ${b.number ?? ''}`.toLowerCase().includes(q);

/** Bookmarks tool window: grouped by file (default) or by list; drag rows to reorder / move between lists. */
export default function BookmarksPanel() {
  const items = useBookmarks((s) => s.items);
  const editingId = useBookmarks((s) => s.editingId);
  const [mode, setMode] = useState<Mode>('file');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const confirm = useSetting<boolean>('bookmarks.confirmDeleteAll');

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const shown = items.filter((b) => matches(b, q));
    const map = new Map<string, Bookmark[]>();
    const key = (b: Bookmark): string => (mode === 'file' ? b.path : b.list);
    for (const b of shown) map.set(key(b), [...(map.get(key(b)) ?? []), b]);
    let entries = [...map.entries()];
    if (mode === 'file') {
      entries = entries.map(([k, v]): [string, Bookmark[]] => [k, [...v].sort((a, b) => a.line - b.line)]).sort((a, b) => basename(a[0]).localeCompare(basename(b[0])));
    }
    return entries;
  }, [items, filter, mode]);

  const st = useBookmarks.getState;
  const drop = (e: DragEvent, beforeId: string | null, list?: string): void => {
    e.preventDefault();
    if (dragId && mode === 'list') st().move(dragId, beforeId, list);
    setDragId(null); setOverId(null);
  };
  const menu = (e: React.MouseEvent, b: Bookmark): void => showContextMenu(e, [
    { id: 'go', label: 'Go to Bookmark', run: () => openBookmark(b) },
    { id: 'edit', label: 'Edit Description', run: () => st().setEditing(b.id) },
    { id: 'sep', label: '', separator: true },
    { id: 'del', label: 'Delete', danger: true, run: () => st().remove(b.id) },
  ]);

  return (
    <div className="kk-bmw">
      <div className="kk-bmw-bar">
        <strong>Bookmarks</strong>
        <span style={{ opacity: 0.7 }}>{items.length}/{MAX_BOOKMARKS}</span>
        <input placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter bookmarks" dir="auto" />
        <span className="sp" />
        <IconButton icon={mode === 'file' ? 'folder' : 'structure'} size="sm" title={mode === 'file' ? 'Grouped by file — switch to lists' : 'Grouped by list — switch to files'} onClick={() => setMode(mode === 'file' ? 'list' : 'file')} />
        <IconButton icon="trash" size="sm" title="Delete all bookmarks" onClick={() => void clearAllBookmarks(confirm !== false)} />
      </div>
      <div className="kk-bmw-list" role="list" aria-label="Bookmarks">
        {groups.length === 0 && <div className="kk-bmw-empty">{items.length ? 'No bookmarks match the filter.' : 'No bookmarks. Press the Toggle Bookmark shortcut in the editor (F11 in the Rider keymap).'}</div>}
        {groups.map(([group, list]) => (
          <div key={group}>
            <div className={`kk-bmw-group${dragId && mode === 'list' && overId === `g:${group}` ? ' drop' : ''}`} title={mode === 'file' ? group : undefined}
              onDragOver={(e) => { if (mode === 'list') { e.preventDefault(); setOverId(`g:${group}`); } }} onDrop={(e) => drop(e, null, group)}>
              {mode === 'file' ? basename(group) : group || DEFAULT_LIST} <span style={{ opacity: 0.6, fontWeight: 400 }}>({list.length})</span>
            </div>
            {list.map((b) => (
              <div key={b.id} role="listitem" className={`kk-bmw-row${selected === b.id ? ' sel' : ''}${overId === b.id ? ' over' : ''}`}
                draggable={mode === 'list'} onDragStart={() => setDragId(b.id)} onDragEnd={() => { setDragId(null); setOverId(null); }}
                onDragOver={(e) => { if (mode === 'list' && dragId) { e.preventDefault(); setOverId(b.id); } }} onDrop={(e) => drop(e, b.id, b.list)}
                onClick={() => setSelected(b.id)} onDoubleClick={() => openBookmark(b)} onContextMenu={(e) => menu(e, b)}
                tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') openBookmark(b); else if (e.key === 'Delete') st().remove(b.id); else if (e.key === 'F2') st().setEditing(b.id); }}>
                <span className={`kk-bmw-num${b.number === undefined ? ' none' : ''}`}>{b.number ?? ''}</span>
                {editingId === b.id
                  ? <input autoFocus defaultValue={b.description} dir="auto" aria-label="Bookmark description"
                      onBlur={(e) => { st().setDescription(b.id, e.target.value.trim()); st().setEditing(null); }}
                      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); else if (e.key === 'Escape') st().setEditing(null); }} />
                  : <span className="d" dir="auto" title="F2 to edit">{b.description || <em style={{ opacity: 0.5 }}>no description</em>}</span>}
                <span className="p" dir="auto">{b.line > 0 ? b.preview : '(file)'}</span>
                <span className="w">{mode === 'file' ? (b.line > 0 ? `line ${b.line}` : '') : where(b)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
