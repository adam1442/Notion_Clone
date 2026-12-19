import type * as M from 'monaco-editor';
import { EditorService } from '@/features/editor/service/EditorService';
import { listDocs } from '@/features/editor/service/documents';
import { saveEvents } from '@/features/editor/service/saveService';
import { registerCodeLensCommand } from '@/features/codelens/commands';
import { codeLensRegistry, type Lens } from '@/features/codelens/registry';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { getMonaco } from '@/features/editor/monaco/loader';
import { isPowerSave } from '@/features/resources/powerSave';
import { getSetting, onDidChange } from '@/features/settings/api';
import { TestCommands } from './commands';
import { debugSupport } from './debugTest';
import { firstFrame } from './stackLinks';
import { owningTestProject, replaceFileEntries, testProjectsOfWorkspace } from './staticDiscovery';
import { patchProject, useTests } from './store';
import type { Outcome, TestEntry } from './types';

/**
 * Editor side of the Test Explorer: CodeLens “Run | Debug” (CodeLens registry), gutter glyphs with the last result,
 * live re-scan of the open document, inline failure markers (owner `tests`) and run-on-save. Loaded lazily on the first C# document.
 */
const OWNER = 'tests';
const keyOf = (p: string): string => p.replace(/\\/g, '/').toLowerCase();
const pathOfModel = (m: M.editor.ITextModel): string | undefined => listDocs().find((d) => d.model === m)?.path;

interface Target { id?: string; key?: string; project: string; cls?: string; line: number; outcome: Outcome; theory?: boolean }

/** Tests and classes declared in `path`, with their latest outcome. */
function targetsIn(path: string): Target[] {
  const s = useTests.getState();
  const proj = owningTestProject(s.projects, path);
  if (!proj) return [];
  const f = keyOf(path);
  const out: Target[] = [];
  const byCls = new Map<string, TestEntry[]>();
  for (const e of proj.entries) {
    if (!e.file || keyOf(e.file) !== f || !e.line) continue;
    const o = s.results[e.key]?.outcome ?? (e.skip ? 'skipped' : 'notRun');
    out.push({ key: e.key, project: proj.path, line: e.line, outcome: o, theory: e.theory });
    byCls.set(e.cls, [...(byCls.get(e.cls) ?? []), e]);
  }
  for (const [cls, list] of byCls) {
    const loc = proj.classes[cls];
    if (!loc || keyOf(loc.file) !== f) continue;
    const outs = list.map((e) => s.results[e.key]?.outcome ?? 'notRun');
    const o: Outcome = outs.includes('running') ? 'running' : outs.includes('failed') ? 'failed' : outs.every((x) => x === 'passed') ? 'passed' : 'notRun';
    out.push({ cls, project: proj.path, line: loc.line, outcome: o });
  }
  return out;
}

const GLYPH: Record<Outcome, string> = { passed: 'kc-tg-pass', failed: 'kc-tg-fail', skipped: 'kc-tg-skip', running: 'kc-tg-busy', queued: 'kc-tg-busy', notRun: 'kc-tg-run' };
const MARK: Record<Outcome, string> = { passed: '✓', failed: '✗', skipped: '⊘', running: '…', queued: '…', notRun: '▶' };

function lensesFor(path: string): Lens[] {
  const dbg = debugSupport().ok;
  const lenses: Lens[] = [];
  for (const t of targetsIn(path)) {
    const range = { startLineNumber: t.line, startColumn: 1, endLineNumber: t.line, endColumn: 1 };
    const arg = { key: t.key, project: t.project, cls: t.cls };
    const what = t.cls ? 'Run Tests' : 'Run';
    lenses.push({ range, command: { id: 'dotnet.test.run', title: `${MARK[t.outcome]} ${what}`, tooltip: t.cls ? 'Run all tests in this class' : 'Run this test', args: [arg] } });
    if (dbg) lenses.push({ range, command: { id: 'dotnet.test.debug', title: '🐞 Debug', tooltip: 'Run under the debugger (attaches to the test host)', args: [arg] } });
  }
  return lenses;
}

function publishMarkers(monaco: typeof M): void {
  const s = useTests.getState();
  const on = getSetting<boolean>('tests.failureMarkers');
  const byFile = new Map<string, M.editor.IMarkerData[]>();
  if (on) {
    for (const [k, r] of Object.entries(s.results)) {
      if (r.outcome !== 'failed') continue;
      const f = firstFrame(r.stack);
      if (!f) continue;
      const name = k.slice(k.indexOf('::') + 2).split('.').pop() ?? k;
      const list = byFile.get(keyOf(f.file)) ?? [];
      list.push({ severity: monaco.MarkerSeverity.Error, message: `Test failed: ${name}\n${(r.message ?? '').split(/\r?\n/).slice(0, 3).join('\n')}`.trim(), startLineNumber: f.line, startColumn: 1, endLineNumber: f.line, endColumn: 1000, source: 'Tests', code: 'test-failed' });
      byFile.set(keyOf(f.file), list);
    }
  }
  for (const d of listDocs()) {
    if (!d.model.isDisposed()) markerPipeline.publish(OWNER, d.model, byFile.get(keyOf(d.path)) ?? []);
  }
}

let installed = false;

export function installEditorIntegration(): void {
  if (installed) return;
  installed = true;
  registerCodeLensCommand('dotnet.test.run', ([a]) => TestCommands.runTarget((a ?? {}) as { key?: string; project?: string; cls?: string }, false));
  registerCodeLensCommand('dotnet.test.debug', ([a]) => TestCommands.runTarget((a ?? {}) as { key?: string; project?: string; cls?: string }, true));
  codeLensRegistry.register({
    id: 'tests',
    title: 'Unit tests (Run | Debug)',
    settingKey: 'tests',
    languages: ['csharp'],
    async provide(model) {
      const path = pathOfModel(model);
      if (!path || !/\.cs$/i.test(path)) return [];
      if (!Object.keys(useTests.getState().projects).length && testProjectsOfWorkspace().length) await TestCommands.ensure();
      return lensesFor(path);
    },
  });

  // Result changes → lenses, markers (throttled; nothing is scheduled while no results/entries change).
  let t: ReturnType<typeof setTimeout> | null = null;
  const kick = (): void => {
    if (t) return;
    t = setTimeout(() => {
      t = null;
      codeLensRegistry.refresh();
      const m = getMonaco();
      if (m) publishMarkers(m);
    }, isPowerSave() ? 800 : 250);
  };
  let lastR = useTests.getState().results;
  let lastP = useTests.getState().projects;
  useTests.subscribe((s) => {
    if (s.results === lastR && s.projects === lastP) return;
    lastR = s.results;
    lastP = s.projects;
    kick();
  });
  EditorService.onDidOpen(() => kick());
  onDidChange('tests.failureMarkers', kick);

  EditorService.registerEditorContribution((ed, monaco) => {
    ed.updateOptions({ glyphMargin: true });
    let ids: string[] = [];
    let byId = new Map<string, Target>();
    const lane = monaco.editor.GlyphMarginLane?.Right;
    const redraw = (): void => {
      const model = ed.getModel();
      const path = model ? pathOfModel(model) : undefined;
      const targets = path && getSetting<boolean>('tests.gutterIcons') ? targetsIn(path) : [];
      const decos: M.editor.IModelDeltaDecoration[] = targets.map((t) => ({
        range: new monaco.Range(t.line, 1, t.line, 1),
        options: { glyphMarginClassName: `kc-tg ${GLYPH[t.outcome]}`, glyphMargin: lane ? { position: lane } : undefined, glyphMarginHoverMessage: { value: `${t.cls ? 'Run all tests in class' : 'Run test'} — click · Shift+click: debug` } },
      }));
      ids = ed.deltaDecorations(ids, decos);
      byId = new Map(ids.map((id, i) => [id, targets[i]] as const));
    };
    redraw();
    const unsub = useTests.subscribe((s, p) => { if (s.results !== p.results || s.projects !== p.projects) redraw(); });
    const d1 = ed.onDidChangeModel(redraw);
    const d2 = ed.onMouseDown((ev) => {
      if (ev.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || !String(ev.target.element?.className ?? '').includes('kc-tg')) return;
      const line = ev.target.position?.lineNumber;
      const model = ed.getModel();
      if (!line || !model) return;
      const hit = model.getLineDecorations(line).map((d) => byId.get(d.id)).find((x): x is Target => !!x);
      if (hit) TestCommands.runTarget(hit, ev.event.shiftKey);
    });
    // Live re-scan of the open document (static entries follow edits), debounced and skipped for large files.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const d3 = ed.onDidChangeModelContent(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const model = ed.getModel();
        const path = model ? pathOfModel(model) : undefined;
        if (!model || !path || !/\.cs$/i.test(path) || model.getValueLength() > 400_000) return;
        const proj = owningTestProject(useTests.getState().projects, path);
        if (proj) patchProject(proj.path, (x) => replaceFileEntries(x, path, model.getValue()));
      }, isPowerSave() ? 2500 : 800);
    });
    const d4 = ed.addAction({ id: 'kekenik.tests.runHere', label: 'Run Unit Tests Here', contextMenuGroupId: '9_tests', contextMenuOrder: 1, run: () => void TestCommands.runAtCaret(false) });
    const d5 = ed.addAction({ id: 'kekenik.tests.debugHere', label: 'Debug Unit Tests Here', contextMenuGroupId: '9_tests', contextMenuOrder: 2, run: () => void TestCommands.runAtCaret(true) });
    return { dispose: () => { unsub(); d1.dispose(); d2.dispose(); d3.dispose(); d4.dispose(); d5.dispose(); if (timer) clearTimeout(timer); ed.deltaDecorations(ids, []); } };
  });

  // Continuous testing: save → debounce → rerun the test classes of that file.
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  saveEvents.afterSave.event(({ path }) => {
    if (!getSetting<boolean>('tests.runOnSave') || isPowerSave() || !/\.cs$/i.test(path)) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => TestCommands.rerunAffected(path), Math.max(300, getSetting<number>('tests.runOnSaveDelayMs')));
  });
  kick();
}
