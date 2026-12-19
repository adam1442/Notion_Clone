import { basename } from '@/platform/path';
import { closePopup } from '@/features/search/popupStore';
import type { SearchProvider, SearchResult } from '@/features/search/types';
import { openBookmark } from './actions';
import { useBookmarks, type Bookmark } from './store';

const text = (b: Bookmark): string => `${b.number !== undefined ? `[${b.number}] ` : ''}${b.description || b.preview || basename(b.path)}`;

/** Search Everywhere ▸ All: bookmarks by description, preview text, file name or number. */
export const bookmarksProvider: SearchProvider = {
  id: 'bookmarks',
  tab: 'actions',
  label: 'Bookmarks',
  async search(query, signal, onBatch) {
    const q = query.trim().toLowerCase();
    if (!q) { onBatch([]); return; }
    const out: SearchResult[] = [];
    for (const b of useBookmarks.getState().items) {
      if (signal.aborted) return;
      const hay = `${b.description} ${b.preview} ${basename(b.path)} ${b.number ?? ''}`.toLowerCase();
      const at = hay.indexOf(q);
      if (at < 0 && !('bookmark'.startsWith(q) && q.length >= 3)) continue;
      out.push({
        id: `bookmark:${b.id}`, kind: 'goto', title: text(b), detail: b.line > 0 ? `${basename(b.path)}:${b.line}` : basename(b.path), icon: 'star',
        score: 40 - Math.min(30, Math.max(0, at)), group: 'Bookmarks', path: b.path, line: b.line || undefined,
        run: () => { closePopup(); openBookmark(b); },
      });
      if (out.length >= 30) break;
    }
    onBatch(out);
  },
};
