import type { editor, IDisposable } from 'monaco-editor';
import { debounce } from '@/core/async';
import { notify } from '@/state/notifications.store';
import { showContextMenu } from '@/ui/contextMenu';
import type { MonacoNS } from '@/features/editor/monaco/loader';
import { gitEvents, useGit } from '../controller';
import { openChangeDiff } from '../diffSources';
import { getGitSettings } from '../settings';
import { splitLines } from '../utils';
import { editorTextLines } from './blame';
import { headText, repoFile } from './editorUtil';
import { lineDiff, type Hunk } from './lineDiff';
import { writeClipboard } from '@/ui/clipboard';

const MAX_LINES = 30000;

/** Gutter change markers: green = added, blue = modified, red triangle = deleted. Computed off the hot path (debounced 300 ms). */
export function attachGutter(ed: editor.IStandaloneCodeEditor, monaco: MonacoNS): IDisposable {
  const coll = ed.createDecorationsCollection([]);
  let hunks: Hunk[] = [];
  let base: string[] = [];
  let seq = 0;

  const compute = async (): Promise<void> => {
    const model = ed.getModel();
    const mine = ++seq;
    const f = repoFile(model);
    if (!model || !f || !getGitSettings().gutterMarkers || model.getLineCount() > MAX_LINES) {
      hunks = [];
      coll.clear();
      return;
    }
    const st = useGit.getState().status;
    const entry = st?.changes.find((c) => c.path === f.rel);
    const text = entry?.kind === 'untracked' || entry?.kind === 'added' ? null : await headText(f.root, f.rel);
    if (mine !== seq) return;
    if (text === null) {
      hunks = [];
      coll.clear();
      return;
    }
    base = splitLines(text);
    hunks = lineDiff(base, editorTextLines(model));
    const decos: editor.IModelDeltaDecoration[] = hunks.map((h) => {
      const cls = h.aCount === 0 ? 'git-gutter-added' : h.bCount === 0 ? 'git-gutter-deleted' : 'git-gutter-modified';
      const startLine = h.bCount === 0 ? Math.max(1, h.bStart + 1) : h.bStart + 1;
      return { range: new monaco.Range(startLine, 1, h.bCount === 0 ? startLine : h.bStart + h.bCount, 1), options: { isWholeLine: true, linesDecorationsClassName: cls } };
    });
    coll.set(decos);
  };
  const schedule = debounce(() => void compute(), 300);

  const subs: IDisposable[] = [ed.onDidChangeModel(() => schedule()), ed.onDidChangeModelContent(() => schedule())];
  const offStatus = gitEvents.status.event(() => schedule());
  const offHead = gitEvents.head.event(() => schedule());
  schedule();

  subs.push(ed.onMouseDown((e) => {
    if (e.target.type !== monaco.editor.MouseTargetType.GUTTER_LINE_DECORATIONS || !e.target.position) return;
    const cls = (e.target.element as HTMLElement | null)?.className ?? '';
    if (typeof cls !== 'string' || !cls.includes('git-gutter')) return;
    const line = e.target.position.lineNumber - 1;
    const h = hunks.find((x) => (x.bCount === 0 ? line === Math.max(0, x.bStart) : line >= x.bStart && line < x.bStart + x.bCount));
    const model = ed.getModel();
    const f = repoFile(model);
    if (!h || !model || !f) return;
    const oldText = base.slice(h.aStart, h.aStart + h.aCount).join(model.getEOL());
    showContextMenu(e.event.browserEvent, [
      {
        id: 'rb', label: 'Rollback This Change', icon: 'undo',
        run: () => {
          const text = h.aCount ? `${oldText}${model.getEOL()}` : '';
          const range = h.bCount === 0 ? new monaco.Range(h.bStart + 1, 1, h.bStart + 1, 1) : new monaco.Range(h.bStart + 1, 1, h.bStart + h.bCount + 1, 1);
          ed.executeEdits('git-rollback', [{ range, text }]);
        },
      },
      { id: 'diff', label: 'Show Diff', run: () => void openChangeDiff(f.root, { path: f.rel, x: '.', y: 'M', kind: 'modified' }) },
      { id: 'copy', label: 'Copy Old Text', icon: 'copy', disabled: h.aCount === 0, run: () => void writeClipboard(oldText).then(() => notify({ kind: 'info', title: 'Old text copied', timeoutMs: 1500 })) },
    ]);
  }));

  return { dispose: () => { seq++; offStatus(); offHead(); subs.forEach((s) => s.dispose()); coll.clear(); } };
}
