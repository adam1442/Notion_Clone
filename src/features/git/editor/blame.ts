import type { editor, IDisposable } from 'monaco-editor';
import { debounce } from '@/core/async';
import type { MonacoNS } from '@/features/editor/monaco/loader';
import { getService, useGit } from '../controller';
import { showCommitInLog } from '../log/logStore';
import { getGitSettings } from '../settings';
import type { BlameLine } from '../types';
import { fullDate, relTime, shortHash } from '../utils';
import { activeEditor, repoFile } from './editorUtil';

export const editorTextLines = (model: editor.ITextModel): string[] => {
  const n = model.getLineCount();
  const out: string[] = new Array<string>(n);
  for (let i = 1; i <= n; i++) out[i - 1] = model.getLineContent(i);
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out;
};

/* Blame cache keyed by (root, path, HEAD oid); bounded to 20 files. */
const cache = new Map<string, Promise<BlameLine[]>>();
/** Drops cached blame results (Free Memory). */
export function clearBlameCache(): number { const n = cache.size; cache.clear(); return n * 20_000; }
export function getBlame(root: string, rel: string): Promise<BlameLine[]> {
  const key = `${root}\0${useGit.getState().status?.branch.oid ?? ''}\0${rel}`;
  let p = cache.get(key);
  if (!p) {
    p = getService().blame(root, rel).catch(() => []);
    cache.set(key, p);
    if (cache.size > 20) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

const WIDTH = 236;
const ZERO = /^0+$/;

export interface BlameController {
  toggle(): void;
  isOn(): boolean;
}
const controllers = new WeakMap<editor.IStandaloneCodeEditor, BlameController>();
export const blameControllerFor = (ed: editor.IStandaloneCodeEditor): BlameController | undefined => controllers.get(ed);

function ageColor(t: number, min: number, max: number): string {
  const f = max > min ? (t - min) / (max - min) : 1;
  return `hsla(${Math.round(210 - f * 40)}, ${Math.round(25 + f * 45)}%, ${Math.round(32 + f * 14)}%, ${0.25 + f * 0.45})`;
}

/** “Annotate with Git Blame” gutter column + optional inline blame for the caret line. */
export function attachBlame(ed: editor.IStandaloneCodeEditor, monaco: MonacoNS): IDisposable {
  let on = false;
  let lines: BlameLine[] = [];
  let panel: HTMLDivElement | null = null;
  const inline = ed.createDecorationsCollection([]);
  const baseWidth = ed.getOption(monaco.editor.EditorOption.lineDecorationsWidth);
  let seq = 0;

  const render = (): void => {
    if (!on || !panel) return;
    const model = ed.getModel();
    if (!model) return;
    const li = ed.getLayoutInfo();
    panel.style.left = `${li.decorationsLeft}px`;
    panel.style.width = `${WIDTH}px`;
    const ranges = ed.getVisibleRanges();
    const first = ranges[0]?.startLineNumber ?? 1;
    const last = ranges[ranges.length - 1]?.endLineNumber ?? first;
    let min = Infinity;
    let max = 0;
    for (const l of lines) if (l) { min = Math.min(min, l.time); max = Math.max(max, l.time); }
    const frag = document.createDocumentFragment();
    const scroll = ed.getScrollTop();
    for (let n = first; n <= last; n++) {
      const b = lines[n];
      const row = document.createElement('div');
      row.className = 'git-blame-row';
      row.style.top = `${ed.getTopForLineNumber(n) - scroll}px`;
      row.style.height = `${ed.getOption(monaco.editor.EditorOption.lineHeight)}px`;
      if (b) {
        const uncommitted = ZERO.test(b.hash);
        row.style.background = uncommitted ? 'transparent' : ageColor(b.time, min, max);
        row.textContent = uncommitted ? 'Not committed yet' : `${b.author} · ${relTime(b.time)} · ${shortHash(b.hash)}`;
        row.title = `${b.summary}\n${b.author}, ${fullDate(b.time)}\n${b.hash}`;
        if (!uncommitted) row.onclick = () => showCommitInLog(b.hash);
      }
      frag.appendChild(row);
    }
    panel.replaceChildren(frag);
  };

  const load = async (): Promise<void> => {
    const f = repoFile(ed.getModel());
    const mine = ++seq;
    if (!f) return;
    const data = await getBlame(f.root, f.rel);
    if (mine === seq) {
      lines = data;
      render();
    }
  };

  const show = (): void => {
    const dom = ed.getDomNode();
    if (!dom) return;
    panel = document.createElement('div');
    panel.className = 'git-blame-panel';
    dom.appendChild(panel);
    on = true;
    ed.updateOptions({ lineDecorationsWidth: WIDTH + 4 });
    void load();
  };
  const hide = (): void => {
    on = false;
    panel?.remove();
    panel = null;
    ed.updateOptions({ lineDecorationsWidth: baseWidth });
  };

  const updateInline = debounce(() => {
    const model = ed.getModel();
    const pos = ed.getPosition();
    const f = repoFile(model);
    if (!getGitSettings().inlineBlame || !model || !pos || !f) return inline.clear();
    void getBlame(f.root, f.rel).then((data) => {
      const b = data[pos.lineNumber];
      if (!b || ZERO.test(b.hash)) return inline.clear();
      inline.set([{ range: new monaco.Range(pos.lineNumber, model.getLineMaxColumn(pos.lineNumber), pos.lineNumber, model.getLineMaxColumn(pos.lineNumber)), options: { after: { content: `   ${b.author}, ${relTime(b.time)} • ${b.summary}`, inlineClassName: 'git-inline-blame' } } }]);
    });
  }, 250);

  controllers.set(ed, { toggle: () => (on ? hide() : show()), isOn: () => on });
  const subs: IDisposable[] = [
    ed.onDidScrollChange(render),
    ed.onDidLayoutChange(render),
    ed.onDidChangeModel(() => { if (on) void load(); updateInline(); }),
    ed.onDidChangeCursorPosition(() => updateInline()),
  ];
  return { dispose: () => { hide(); controllers.delete(ed); subs.forEach((s) => s.dispose()); inline.clear(); } };
}

export function toggleBlameForActiveEditor(): boolean {
  const ed = activeEditor();
  const c = ed && blameControllerFor(ed);
  if (!c) return false;
  c.toggle();
  return true;
}
