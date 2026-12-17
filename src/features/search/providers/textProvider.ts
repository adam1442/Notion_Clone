import { platform } from '@/app/services';
import { getSetting } from '@/features/settings/api';
import { useWorkspace } from '@/state/workspace.store';
import { DEFAULT_FIND, toSearchQuery, trimPreview } from '../find/pattern';
import type { SearchProvider, SearchResult } from '../types';
import { openPath } from './filesProvider';
import { EditorService } from '@/features/editor/service/EditorService';

export const TEXT_CAP = 500;

/** Streams `SearchService.findInFiles` (capped at 500 rows, Persian variants folded). Snippet rows highlight the match. */
export const textProvider: SearchProvider = {
  id: 'text',
  tab: 'text',
  label: 'Text',
  async search(query, signal, onBatch) {
    const text = query.trim();
    const root = useWorkspace.getState().root;
    if (text.length < 2 || !root) return onBatch([]);
    const q = toSearchQuery({ ...DEFAULT_FIND, pattern: text, matchCase: /\p{Lu}/u.test(text), persian: getSetting<boolean>('search.persianVariants') }, root, TEXT_CAP);
    const results: SearchResult[] = [];
    let last = 0;
    for await (const batch of platform().search.findInFiles(q, signal)) {
      if (signal.aborted) return;
      for (const m of batch) {
        if (results.length >= TEXT_CAP) break;
        const t = trimPreview(m.preview, m.column, m.length, 200);
        results.push({
          id: `text:${m.path}:${m.line}:${m.column}`, kind: 'text', title: t.text, titleRanges: [[t.start, t.start + t.len]], detail: `${EditorService.relativePath(m.path)}:${m.line}`,
          fileName: m.path, score: 0, group: 'Text', path: m.path, line: m.line, column: m.column, run: () => openPath(m.path, m.line, m.column),
        });
      }
      if (performance.now() - last > 100 || results.length >= TEXT_CAP) {
        last = performance.now();
        onBatch(results.slice());
      }
      if (results.length >= TEXT_CAP) break;
    }
    if (!signal.aborted) onBatch(results.slice());
  },
};
