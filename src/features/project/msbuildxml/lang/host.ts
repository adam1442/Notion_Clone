/** MSBuild language host: providers, diagnostics controllers and quick fixes. Loaded lazily by the first `msbuild` model. */
import type * as Monaco from 'monaco-editor';
import { debounce } from '@/core/async';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { getDocState, type Doc } from '@/features/editor/service/documents';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { setExtraProblems } from '@/features/problems/extra';
import type { Problem } from '@/features/problems/model';
import { isPowerSave } from '@/features/resources/powerSave';
import { getSetting } from '@/features/settings/api';
import { DotnetService } from '@/features/dotnet/service';
import { MsbuildXmlEditor } from '../editor';
import { diffRange } from '../format';
import { loadProjectContext } from '../provenance';
import { attrOf, elementAt, scanXml } from '../scan';
import { analyzeMsbuild, type AnalyzeOptions, type Finding } from './analyze';
import { moveVersionToCpm } from './cpmActions';
import { createCompletionProvider } from './completion';
import { createHoverProvider } from './hover';
import { isStable, latestVersion } from './packages';

export interface MsbuildHost { attach(doc: Doc): void; detach(key: string): void }

const CMD_MOVE = 'kekenik.msbuild.moveVersionToCpm';
const isProjectFile = (p: string): boolean => /\.(cs|vb|fs)proj$/i.test(p);
const OWNER = 'msbuild';

interface Controller { doc: Doc; timer: ReturnType<typeof setTimeout> | undefined; sub: Monaco.IDisposable; opts?: AnalyzeOptions; optsAt: number }

export async function startMsbuild(): Promise<MsbuildHost> {
  const monaco = await loadMonaco();
  markerPipeline.install(monaco);
  const controllers = new Map<string, Controller>();
  const byUri = new Map<string, Controller>();
  const L = monaco.languages;

  const options = async (c: Controller): Promise<AnalyzeOptions> => {
    if (c.opts && Date.now() - c.optsAt < 10_000) return c.opts;
    const project = isProjectFile(c.doc.path);
    let cpm = false;
    let inherited = new Set<string>();
    if (project) {
      const ctx = await loadProjectContext(c.doc.path).catch(() => null);
      if (ctx) { cpm = !!ctx.cpmFile; inherited = new Set(ctx.inherited.keys()); }
    }
    c.opts = { isProject: project, cpm, inherited, hintUnknownProperties: getSetting<boolean>('msbuild.hintUnknownProperties'), hintNullable: getSetting<boolean>('msbuild.hintNullable') };
    c.optsAt = Date.now();
    return c.opts;
  };

  const toMarker = (model: Monaco.editor.ITextModel, f: Finding): Monaco.editor.IMarkerData => {
    const a = model.getPositionAt(f.start);
    const b = model.getPositionAt(Math.max(f.end, f.start + 1));
    const S = monaco.MarkerSeverity;
    return { severity: f.severity === 'error' ? S.Error : f.severity === 'warning' ? S.Warning : f.severity === 'info' ? S.Info : S.Hint, message: f.message, code: `msbuild.${f.code}`, source: 'msbuild', startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column };
  };

  const run = async (c: Controller): Promise<void> => {
    const model = c.doc.model;
    if (model.isDisposed()) return;
    const state = getDocState(c.doc.path);
    if (!getSetting<boolean>('msbuild.diagnostics') || isPowerSave() || (state && state.large !== 'normal')) { markerPipeline.clearOwner(OWNER, model); setExtraProblems(OWNER, c.doc.path, []); return; }
    const opts = await options(c);
    const findings = analyzeMsbuild(model.getValue(), opts);
    markerPipeline.publish(OWNER, model, findings.map((f) => toMarker(model, f)), findings);
    setExtraProblems(OWNER, c.doc.path, findings.filter((f) => f.severity !== 'hint').map((f): Problem => {
      const a = model.getPositionAt(f.start);
      const b = model.getPositionAt(Math.max(f.end, f.start + 1));
      return { id: `p:${f.code}:${f.start}`, source: 'project', severity: f.severity === 'hint' ? 'info' : f.severity, code: `msbuild.${f.code}`, message: f.message, path: c.doc.path, line: a.lineNumber, column: a.column, endLine: b.lineNumber, endColumn: b.column };
    }));
  };

  const schedule = (c: Controller): void => {
    if (c.timer) clearTimeout(c.timer);
    c.timer = setTimeout(() => { c.timer = undefined; void run(c); }, 600);
  };

  L.registerCompletionItemProvider('msbuild', createCompletionProvider({ monaco, powerSave: isPowerSave }));
  L.registerHoverProvider('msbuild', createHoverProvider(monaco));
  monaco.editor.registerCommand(CMD_MOVE, (_a, path: string, id: string) => void moveVersionToCpm(path, id));

  L.registerCodeActionProvider('msbuild', {
    async provideCodeActions(model, range) {
      const actions: Monaco.languages.CodeAction[] = [];
      const c = byUri.get(model.uri.toString());
      const text = model.getValue();
      const start = model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn });
      const end = model.getOffsetAt({ lineNumber: range.endLineNumber, column: range.endColumn });
      const rangeFor = (s: number, e: number): Monaco.IRange => { const a = model.getPositionAt(s); const b = model.getPositionAt(e); return { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }; };
      const edit = (title: string, s: number, e: number, replacement: string, preferred = false): void => {
        actions.push({ title, kind: 'quickfix', isPreferred: preferred, edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: rangeFor(s, e), text: replacement } }] } });
      };
      const viaEditor = (title: string, fn: (ed: MsbuildXmlEditor) => void): void => {
        const ed = new MsbuildXmlEditor(text);
        fn(ed);
        const d = diffRange(text, ed.text);
        if (d) edit(title, d.start, d.end, d.text, true);
      };
      const opts = c ? await options(c) : undefined;
      if (opts) {
        for (const f of analyzeMsbuild(text, opts)) {
          if (f.end < start || f.start > end) continue;
          if (f.code === 'value' && f.data) for (const v of f.data.allowed.split('|').slice(0, 6)) edit(`Change to "${v}"`, f.start, f.end, v, v === 'enable' || v === 'true');
          if (f.code === 'nullable') viaEditor('Add <Nullable>enable</Nullable>', (ed) => void ed.setProperty('Nullable', 'enable'));
          if (f.code === 'tfm') { const t = (await DotnetService.supportedTfms().catch(() => [] as string[]))[0] ?? 'net8.0'; viaEditor(`Add <TargetFramework>${t}</TargetFramework>`, (ed) => void ed.setProperty('TargetFramework', t)); }
          if (f.code === 'wpf') viaEditor('Use a -windows target framework', (ed) => { const cur = ed.getProperty('TargetFramework'); if (cur) void ed.setProperty('TargetFramework', `${cur.split('-')[0]}-windows`); });
          if (f.code === 'cpmver' && f.data) edit('Rename Version to VersionOverride', f.start, f.start + 7, 'VersionOverride');
          if (f.code === 'nover' && f.data?.id && getSetting<boolean>('msbuild.nugetCompletion') && !isPowerSave()) {
            const v = await latestVersion(f.data.id).catch(() => null);
            const el = elementAt(scanXml(text), f.start);
            const inc = el ? attrOf(el, 'Include') : undefined;
            if (v && inc) edit(`Add Version="${v}"`, inc.end, inc.end, ` Version="${v}"`, true);
          }
        }
      }
      const el = elementAt(scanXml(text), start);
      const pkg = el && el.lname === 'packagereference' ? el : undefined;
      const inc = pkg ? attrOf(pkg, 'Include') : undefined;
      const ver = pkg ? attrOf(pkg, 'Version') : undefined;
      if (pkg && inc && ver && !ver.value.includes('$(')) {
        if (getSetting<boolean>('msbuild.nugetCompletion') && !isPowerSave()) {
          const latest = await latestVersion(inc.value).catch(() => null);
          if (latest && latest !== ver.value && (isStable(latest) || !isStable(ver.value))) edit(`Update ${inc.value} to ${latest}`, ver.valueStart, ver.valueEnd, latest);
        }
        if (opts?.cpm) actions.push({ title: 'Move version to Directory.Packages.props', kind: 'refactor', command: { id: CMD_MOVE, title: 'Move version', arguments: [model.uri.fsPath.replace(/^\/([A-Za-z]:)/, '$1'), inc.value] } });
      }
      return { actions, dispose() { /* nothing */ } };
    },
  }, { providedCodeActionKinds: ['quickfix', 'refactor'] });

  return {
    attach(doc: Doc): void {
      if (controllers.has(doc.key)) return;
      const c: Controller = { doc, timer: undefined, optsAt: 0, sub: doc.model.onDidChangeContent(debounce(() => schedule(c), 50)) };
      controllers.set(doc.key, c);
      byUri.set(doc.model.uri.toString(), c);
      schedule(c);
    },
    detach(key: string): void {
      const c = controllers.get(key);
      if (!c) return;
      if (c.timer) clearTimeout(c.timer);
      c.sub.dispose();
      byUri.delete(c.doc.model.uri.toString());
      controllers.delete(key);
      if (!c.doc.model.isDisposed()) markerPipeline.clearOwner(OWNER, c.doc.model);
      setExtraProblems(OWNER, c.doc.path, []);
    },
  };
}
