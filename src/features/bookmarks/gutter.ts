import type { editor } from 'monaco-editor';
import { EditorService } from '@/features/editor/service/EditorService';
import { listDocs } from '@/features/editor/service/documents';
import { getSetting, onDidChange } from '@/features/settings/api';
import { useBookmarks, samePath, type Bookmark } from './store';
import './bookmarks.css';

const cls = (b: Bookmark): string => `kk-bm${b.number !== undefined ? ` kk-bm-n kk-bm-n${b.number}` : ''}${b.description ? ' kk-bm-named' : ''}`;
const tip = (b: Bookmark): string => `**Bookmark**${b.number !== undefined ? ` ${b.number}` : ''}${b.description ? ` — ${b.description.replace(/[*_`]/g, '\\$&')}` : ''}`;

/**
 * Bookmark glyphs. Lane agreement (prompt 19): breakpoints use the **left** glyph-margin lane, bookmarks the **right** lane, so
 * both fit on one line. Lines are tracked by Monaco decorations; moved lines are written back (debounced) to the store, which
 * persists them — so closing or saving never loses the position. Deleting a bookmarked line leaves the mark on the next line.
 */
export function installBookmarkGutter(): void {
  onDidChange('bookmarks.showGutterIcons', () => useBookmarks.setState((s) => ({ items: [...s.items] })));
  EditorService.registerEditorContribution((ed, monaco) => {
    ed.updateOptions({ glyphMargin: true });
    const view = ed.createDecorationsCollection();
    let ids: string[] = [];
    let sig = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pathOf = (): string | undefined => listDocs().find((d) => d.model === ed.getModel())?.path;
    const draw = (): void => {
      const model = ed.getModel();
      const p = pathOf();
      if (!model || !p || getSetting<boolean>('bookmarks.showGutterIcons') === false) { if (ids.length) view.clear(); ids = []; sig = ''; return; }
      const list = useBookmarks.getState().items.filter((b) => b.line > 0 && b.line <= model.getLineCount() && samePath(b.path, p));
      const next = list.map((b) => `${b.id}:${b.line}:${b.number ?? ''}:${b.description}`).join('|');
      if (next === sig) return;
      sig = next;
      ids = list.map((b) => b.id);
      view.set(list.map((b): editor.IModelDeltaDecoration => ({
        range: new monaco.Range(b.line, 1, b.line, 1),
        options: { glyphMargin: { position: monaco.editor.GlyphMarginLane.Right }, glyphMarginClassName: cls(b), glyphMarginHoverMessage: { value: tip(b) }, stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges },
      })));
    };
    const syncLines = (): void => {
      timer = undefined;
      const model = ed.getModel();
      if (!model) return;
      const st = useBookmarks.getState();
      ids.forEach((id, i) => {
        const r = view.getRange(i);
        const b = st.items.find((x) => x.id === id);
        if (r && b && r.startLineNumber !== b.line && r.startLineNumber <= model.getLineCount()) st.updateLine(id, r.startLineNumber, model.getLineContent(r.startLineNumber).trim().slice(0, 160));
      });
      sig = '';
      draw();
    };
    const off = useBookmarks.subscribe((s, prev) => { if (s.items !== prev.items) draw(); });
    const subs = [
      ed.onDidChangeModel(() => { if (timer) { clearTimeout(timer); timer = undefined; } sig = ''; draw(); }),
      ed.onDidChangeModelContent(() => { if (ids.length) { if (timer) clearTimeout(timer); timer = setTimeout(syncLines, 250); } }),
    ];
    draw();
    return { dispose: () => { if (timer) { clearTimeout(timer); syncLines(); } off(); subs.forEach((d) => d.dispose()); view.clear(); } };
  });
}
