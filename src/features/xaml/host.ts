import type * as Monaco from 'monaco-editor';
import { createLogger } from '@/core/log';
import { debounce } from '@/core/async';
import { docEvents, type Doc, useDocs } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { DiagnosticsStore } from '@/features/lsp/stores/diagnosticsStore';
import type { Diagnostic } from '@/features/lsp/types';
import { fileIndex } from '@/features/project/fileIndex';
import { BuildService } from '@/features/build/buildService';
import { isPowerSave } from '@/features/resources/powerSave';
import { useSettings } from '@/state/settings.store';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { dirname, extname, relative, toFileUri } from '@/platform/path';
import { loadBuiltinCatalog } from './catalog/index';
import { loadExtraCatalogs } from './catalogLoader';
import { createReflectRefresher } from './reflect/refresh';
import { installLinkedEditingOption, installProviders, toMarker, watchTyping, type AdapterHost } from './monacoAdapter';
import { createXamlLanguageService } from './service/index';
import type { XamlDiagnostic, XamlSymbol } from './service/types';
import type { SymbolNode } from '@/features/editor/service/EditorService';
import { getXamlSettings } from './settings';
import { setXamlNote } from './status';
import { installProjectProviders } from './project/providers/contribute';
import { installBridge } from './project/runtime/bridge';
import { startWpfRuntime } from './project/runtime/service';
import { limitedNote, limitedTypes } from './project/limitedTypes';
import { installX3 } from './x3/monaco/install';

const log = createLogger('xaml');
const SEV = { error: 1, warning: 2, info: 3, hint: 4 } as const;

export interface XamlHost {
  attach(doc: Doc): void;
  detach(key: string): void;
  reloadCatalogs(): Promise<number>;
}

interface Controller {
  doc: Doc;
  timers: ReturnType<typeof setTimeout>[];
  disposables: Monaco.IDisposable[];
}

/** Starts the XAML service (called once, on the first XAML model). Everything here lives in the lazy chunk. */
export async function startXaml(): Promise<XamlHost> {
  const [monaco, catalog] = await Promise.all([loadMonaco(), loadBuiltinCatalog()]);
  const service = createXamlLanguageService({ catalog, settings: getXamlSettings });
  const controllers = new Map<string, Controller>();

  const featuresOn = (model: Monaco.editor.ITextModel): boolean => {
    const s = getXamlSettings();
    if (!s.enabled || model.getLanguageId() !== 'xaml') return false;
    if (model.getValueLength() > s.maxFileSizeKB * 1024) return false;
    for (const c of controllers.values()) if (c.doc.model === model) return useDocs.getState().docs[c.doc.key]?.large !== 'large' && useDocs.getState().docs[c.doc.key]?.large !== 'huge';
    return true;
  };

  const host: AdapterHost = {
    monaco,
    service,
    settings: getXamlSettings,
    powerSave: isPowerSave,
    featuresOn,
    filesFor(model, exts) {
      if (!fileIndex.ready) return [];
      const path = Array.from(controllers.values()).find((c) => c.doc.model === model)?.doc.path;
      if (!path) return [];
      const base = dirname(path);
      const want = new Set(exts.map((e) => `.${e}`));
      const out: string[] = [];
      for (const rel of fileIndex.files()) {
        if (!want.has(extname(rel).toLowerCase())) continue;
        out.push(relative(base, fileIndex.absolute(rel)));
        if (out.length >= 200) break;
      }
      return out;
    },
  };
  const providers = installProviders(host);
  const linkedOption = installLinkedEditingOption(host);
  // X2: project-aware intelligence (C# index, resources, bindings, handlers, navigation) — additive contributors/hooks
  const wpf = startWpfRuntime(catalog);
  const projectProviders = installProjectProviders();
  const bridge = installBridge(monaco, service, catalog, wpf);
  // X3: colors, formatter, quick actions / refactorings, snippets
  const x3 = installX3({ monaco, service, catalog, featuresOn });
  const symbolReg = EditorService.registerLanguageSymbolSource('xaml', {
    async getSymbols(uri) {
      const model = monaco.editor.getModel(monaco.Uri.parse(uri));
      if (!model || !featuresOn(model)) return [];
      const doc = service.parse(model.getValue(), model.getVersionId(), model.uri.toString());
      const conv = (s: XamlSymbol): SymbolNode => ({
        name: s.detail ? `${s.name} · ${s.detail}` : s.name,
        kind: s.kind === 'class' ? 'class' : s.kind === 'property' ? 'property' : s.kind === 'function' ? 'method' : s.kind === 'key' ? 'constant' : s.kind === 'struct' ? 'struct' : 'field',
        startLine: doc.lineIndex.positionAt(s.range.start).line + 1,
        endLine: doc.lineIndex.positionAt(s.range.end).line + 1,
        children: s.children.length ? s.children.map(conv) : undefined,
      });
      return service.symbols(doc).map(conv);
    },
  });

  const publish = (c: Controller): void => {
    const model = c.doc.model;
    if (model.isDisposed()) return;
    const uri = toFileUri(c.doc.path);
    if (!featuresOn(model)) {
      markerPipeline.clearOwner('xaml', model);
      DiagnosticsStore.set(uri, []);
      const big = model.getValueLength() > getXamlSettings().maxFileSizeKB * 1024;
      setXamlNote(c.doc.path, big ? `XAML: highlighting only (> ${getXamlSettings().maxFileSizeKB} KB)` : '');
      return;
    }
    const doc = service.parse(model.getValue(), model.getVersionId(), model.uri.toString());
    const diags: XamlDiagnostic[] = service.diagnose(doc);
    markerPipeline.publish('xaml', model, diags.map((d) => toMarker(monaco, model, d)), diags);
    const items: Diagnostic[] = diags.map((d) => {
      const a = doc.lineIndex.positionAt(d.range.start);
      const b = doc.lineIndex.positionAt(d.range.end);
      return { range: { start: { line: a.line, character: a.col }, end: { line: b.line, character: b.col } }, message: d.message, severity: SEV[d.severity], code: d.code, source: 'xaml', tags: d.unnecessary ? [1] : undefined };
    });
    DiagnosticsStore.set(uri, items, model.getVersionId());
    const note = service.mode(doc).note;
    const project = note ? undefined : wpf.projectFor(c.doc.path);
    const limited = project ? limitedNote(limitedTypes(project, catalog, doc)) : { note, detail: '' };
    setXamlNote(c.doc.path, limited.note, limited.detail);
  };

  const schedule = (c: Controller): void => {
    c.timers.forEach(clearTimeout);
    c.timers = [];
    const model = c.doc.model;
    // 150 ms: re-parse into the per-version cache; then diagnostics (300 ms, or 1 s in Power Save Mode)
    c.timers.push(setTimeout(() => {
      if (!model.isDisposed() && featuresOn(model)) service.parse(model.getValue(), model.getVersionId(), model.uri.toString());
    }, 150));
    c.timers.push(setTimeout(() => publish(c), isPowerSave() ? 1000 : 300));
  };

  const detach = (key: string): void => {
    const c = controllers.get(key);
    if (!c) return;
    controllers.delete(key);
    c.timers.forEach(clearTimeout);
    c.disposables.forEach((d) => d.dispose());
    service.forget(c.doc.model.uri.toString());
    if (!c.doc.model.isDisposed()) markerPipeline.clearOwner('xaml', c.doc.model);
    DiagnosticsStore.set(toFileUri(c.doc.path), []);
    setXamlNote(c.doc.path, '');
  };

  const attach = (doc: Doc): void => {
    if (controllers.has(doc.key) || doc.model.getLanguageId() !== 'xaml') return;
    const c: Controller = { doc, timers: [], disposables: [] };
    controllers.set(doc.key, c);
    wpf.attach(doc);
    c.disposables.push(doc.model.onDidChangeContent(() => schedule(c)), watchTyping(host, doc.model));
    publish(c);
  };

  docEvents.disposed.event((key) => detach(key));

  const refreshAll = debounce(() => controllers.forEach((c) => schedule(c)), 400);
  wpf.onDidChange(() => refreshAll());
  void projectProviders;
  void bridge;
  void x3;
  let lastSettings = JSON.stringify(getXamlSettings());
  const unsub = useSettings.subscribe(() => {
    const now = JSON.stringify(getXamlSettings());
    if (now !== lastSettings) {
      lastSettings = now;
      linkedOption.reapply();
      refreshAll();
    }
  });

  const reflect = createReflectRefresher({
    catalog,
    root: () => useWorkspace.getState().root,
    onBuildFinished: BuildService.onDidFinish,
    onChanged: () => controllers.forEach((c) => schedule(c)),
    log: (m) => log.info(m),
  });

  const reloadCatalogs = async (): Promise<number> => {
    const r = await loadExtraCatalogs(catalog, useWorkspace.getState().root, getXamlSettings().extraCatalogPaths);
    if (r.errors.length) notify({ kind: 'warning', title: 'XAML catalog', message: r.errors.slice(0, 3).join('\n'), timeoutMs: 8000 });
    log.info(`extra catalogs: ${r.loaded.length} loaded, ${r.errors.length} errors`);
    controllers.forEach((c) => schedule(c));
    // Reflection catalog (Windows + companion host): every real WPF / project / third-party element and property. Deferred so startup stays fast.
    reflect.schedule(2500);
    return r.loaded.length;
  };
  await reloadCatalogs();
  let prevRoot = useWorkspace.getState().root;
  useWorkspace.subscribe((s) => {
    if (s.root !== prevRoot) {
      prevRoot = s.root;
      reflect.workspaceChanged();
      void reloadCatalogs();
    }
  });
  void providers;
  void linkedOption;
  void symbolReg;
  void unsub;
  return { attach, detach, reloadCatalogs };
}
