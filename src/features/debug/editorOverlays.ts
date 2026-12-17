import type { editor } from 'monaco-editor';
import { EditorService } from '@/features/editor/service/EditorService';
import { listDocs } from '@/features/editor/service/documents';
import { getSetting } from '@/features/settings/api';
import { isPowerSave } from '@/features/resources/powerSave';
import { debugPathKey } from './paths';
import { lexState } from './expression';
import { copyExceptionDetails } from './exporters';
import { DebugSession } from './session';
import { useDebug } from './state';

const pathOf = (ed: editor.IStandaloneCodeEditor): string | undefined => listDocs().find((d) => d.model === ed.getModel())?.path;
const current = (): { line: number; path: string } | undefined => { const s = useDebug.getState(); const f = s.status === 'paused' ? s.frames.find((x) => x.id === s.frameId) ?? s.frames[0] : undefined; return f?.source?.path && f.line > 0 ? { line: f.line, path: f.source.path } : undefined; };

/** Banner view-zone under the stopped line when the debuggee stopped on an exception. */
function installExceptionZone(): void {
  EditorService.registerEditorContribution((ed, monaco) => {
    const coll = ed.createDecorationsCollection(); let zone: string | undefined;
    const clear = (): void => { if (zone) { const id = zone; ed.changeViewZones((a) => a.removeZone(id)); zone = undefined; } coll.clear(); };
    const draw = (): void => {
      clear();
      const e = useDebug.getState().exception; const at = current(); const p = pathOf(ed);
      if (!e || !at || !p || debugPathKey(p) !== debugPathKey(at.path) || at.line > (ed.getModel()?.getLineCount() ?? 0)) return;
      const node = document.createElement('div'); node.className = 'debug-exc-zone';
      const b = document.createElement('b'); b.textContent = e.typeName ?? e.exceptionId; node.append(b, document.createTextNode(` — ${(e.message ?? e.description ?? '').split(/\r?\n/, 1)[0]}`));
      const copy = document.createElement('button'); copy.textContent = 'Copy details'; copy.onclick = () => void copyExceptionDetails(); node.append(copy);
      node.dir = 'auto';
      ed.changeViewZones((a) => { zone = a.addZone({ afterLineNumber: at.line, heightInPx: 26, domNode: node }); });
      coll.set([{ range: new monaco.Range(at.line, 1, at.line, 1), options: { isWholeLine: true, className: 'debug-exception-line' } }]);
    };
    const off = useDebug.subscribe((s, prev) => { if (s.exception !== prev.exception || s.frameId !== prev.frameId || s.status !== prev.status) draw(); });
    const d = ed.onDidChangeModel(draw); draw();
    return { dispose: () => { off(); d.dispose(); clear(); } };
  });
}

const CONTROL = /^(if|for|foreach|while|switch|using|lock|catch|fixed|else|do)\b/;
/** Nearest enclosing block whose header looks like a method/ctor/accessor signature — a light brace scan, not a parser. */
function methodStart(model: editor.ITextModel, line: number): number {
  let depth = 0;
  for (let ln = line; ln >= Math.max(1, line - 400); ln--) {
    const t = model.getLineContent(ln).replace(/\/\/.*$/, '').replace(/"(?:[^"\\]|\\.)*"/g, '""');
    for (let i = t.length - 1; i >= 0; i--) {
      if (t[i] === '}') depth++;
      else if (t[i] === '{') {
        if (depth > 0) { depth--; continue; }
        let header = t.slice(0, i).trim(); let h = ln;
        while (!header && h > 1) header = model.getLineContent(--h).trim();
        if (/\)\s*(where .*)?$/.test(header) && !CONTROL.test(header)) return h;
      }
    }
  }
  return Math.max(1, line - 60);
}
/** Local values at line ends (Monaco `after` decorations): visible lines of the current method only, ≤ 40 values. */
function installInlineValues(): void {
  EditorService.registerEditorContribution((ed, monaco) => {
    const coll = ed.createDecorationsCollection(); let timer: ReturnType<typeof setTimeout> | undefined; let token = 0;
    const compute = async (): Promise<void> => {
      const my = ++token; coll.clear();
      const s = useDebug.getState(); const at = current(); const model = ed.getModel(); const p = pathOf(ed); const scope = s.scopes[0];
      if (!at || !model || !p || !scope || debugPathKey(p) !== debugPathKey(at.path) || !getSetting<boolean>('debug.inlineValues') || isPowerSave()) return;
      await DebugSession.variables(scope.variablesReference); if (my !== token) return;
      const locals = new Map((useDebug.getState().variables[scope.variablesReference] ?? []).filter((v) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(v.name)).map((v) => [v.name, v]));
      const vr = ed.getVisibleRanges()[0]; if (!locals.size || !vr) return;
      const from = Math.max(vr.startLineNumber, methodStart(model, at.line)); const to = Math.min(vr.endLineNumber, at.line, model.getLineCount());
      const out: editor.IModelDeltaDecoration[] = []; let budget = 40;
      for (let ln = from; ln <= to && budget > 0; ln++) {
        const text = model.getLineContent(ln); const seen = new Set<string>(); const parts: string[] = [];
        for (const m of text.matchAll(/[\p{L}_][\p{L}\p{N}_]*/gu)) {
          const v = locals.get(m[0]); if (!v || seen.has(m[0]) || text[m.index - 1] === '.' || lexState(text, m.index) !== 'code' || budget <= 0) continue;
          seen.add(m[0]); budget--; parts.push(`${v.name} = ${v.value.length > 40 ? `${v.value.slice(0, 40)}…` : v.value}`);
        }
        if (parts.length) out.push({ range: new monaco.Range(ln, model.getLineMaxColumn(ln), ln, model.getLineMaxColumn(ln)), options: { after: { content: `  ${parts.join('  ')}`, inlineClassName: 'debug-inline-value' }, showIfCollapsed: true } });
      }
      if (my === token) coll.set(out);
    };
    const schedule = (): void => { if (timer) clearTimeout(timer); timer = setTimeout(() => void compute(), 150); };
    const off = useDebug.subscribe((s, prev) => { if (s.status !== prev.status || s.frameId !== prev.frameId || s.scopes !== prev.scopes || s.epoch !== prev.epoch) { if (s.status !== 'paused') { token++; coll.clear(); } else schedule(); } });
    const ds = [ed.onDidScrollChange(() => { if (useDebug.getState().status === 'paused') schedule(); }), ed.onDidChangeModel(schedule)];
    return { dispose: () => { off(); ds.forEach((d) => d.dispose()); if (timer) clearTimeout(timer); coll.clear(); } };
  });
}
export function installEditorOverlays(): void { installExceptionZone(); installInlineValues(); }
