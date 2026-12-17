import type { editor, IDisposable } from 'monaco-editor';
import { debounce } from '@/core/async';
import { EditorService } from '@/features/editor/service/EditorService';
import type { MonacoNS } from '@/features/editor/monaco/loader';
import { getGitSettings } from '../settings';
import { findConflicts, type ConflictBlock } from './conflictScan';

type Choice = 'current' | 'incoming' | 'both';

/** Decorations + inline “Accept Current | Accept Incoming | Accept Both | Compare” widgets for conflict markers. */
export function attachConflicts(ed: editor.IStandaloneCodeEditor, monaco: MonacoNS): IDisposable {
  const coll = ed.createDecorationsCollection([]);
  let zones: string[] = [];
  let key = '';

  const scan = (): void => {
    const model = ed.getModel();
    if (!model || !getGitSettings().conflictMarkerDetection || model.getLineCount() > 50000 || !model.getValue().includes('<<<<<<<')) {
      if (zones.length) ed.changeViewZones((a) => zones.forEach((z) => a.removeZone(z)));
      zones = [];
      key = '';
      coll.clear();
      return;
    }
    const lines = model.getLinesContent();
    const blocks = findConflicts(lines);
    const nk = JSON.stringify(blocks);
    if (nk === key) return;
    key = nk;
    const decos: editor.IModelDeltaDecoration[] = [];
    for (const b of blocks) {
      const oursEnd = (b.base ?? b.mid) - 1;
      decos.push(
        { range: new monaco.Range(b.start, 1, b.start, 1), options: { isWholeLine: true, className: 'git-conflict-marker' } },
        { range: new monaco.Range(b.start + 1, 1, oursEnd, 1), options: { isWholeLine: true, className: 'git-conflict-ours' } },
        { range: new monaco.Range(b.mid, 1, b.mid, 1), options: { isWholeLine: true, className: 'git-conflict-marker' } },
        { range: new monaco.Range(b.mid + 1, 1, b.end - 1, 1), options: { isWholeLine: true, className: 'git-conflict-theirs' } },
        { range: new monaco.Range(b.end, 1, b.end, 1), options: { isWholeLine: true, className: 'git-conflict-marker' } },
      );
    }
    coll.set(decos);

    const apply = (b: ConflictBlock, choice: Choice): void => {
      const eol = model.getEOL();
      const ours = lines.slice(b.start, (b.base ?? b.mid) - 1);
      const theirs = lines.slice(b.mid, b.end - 1);
      const keep = choice === 'current' ? ours : choice === 'incoming' ? theirs : [...ours, ...theirs];
      const text = keep.length ? `${keep.join(eol)}${eol}` : '';
      ed.executeEdits('git-conflict', [{ range: new monaco.Range(b.start, 1, b.end + 1, 1), text }]);
    };
    ed.changeViewZones((acc) => {
      zones.forEach((z) => acc.removeZone(z));
      zones = blocks.map((b) => {
        const dom = document.createElement('div');
        dom.className = 'git-conflict-actions';
        const btn = (label: string, run: () => void): void => {
          const a = document.createElement('a');
          a.textContent = label;
          a.href = '#';
          a.onclick = (e) => { e.preventDefault(); run(); };
          if (dom.childNodes.length) dom.append(' | ');
          dom.append(a);
        };
        btn('Accept Current', () => apply(b, 'current'));
        btn('Accept Incoming', () => apply(b, 'incoming'));
        btn('Accept Both', () => apply(b, 'both'));
        btn('Compare', () => EditorService.openDiff(
          { label: 'Current', text: lines.slice(b.start, (b.base ?? b.mid) - 1).join('\n'), path: model.uri.path },
          { label: 'Incoming', text: lines.slice(b.mid, b.end - 1).join('\n'), path: model.uri.path },
          { title: 'Compare conflict sides' },
        ));
        return acc.addZone({ afterLineNumber: b.start - 1, heightInPx: 20, domNode: dom });
      });
    });
  };
  const schedule = debounce(scan, 300);
  const subs: IDisposable[] = [ed.onDidChangeModel(() => { key = ''; schedule(); }), ed.onDidChangeModelContent(() => schedule())];
  schedule();
  return { dispose: () => { subs.forEach((s) => s.dispose()); if (zones.length) ed.changeViewZones((a) => zones.forEach((z) => a.removeZone(z))); coll.clear(); } };
}
