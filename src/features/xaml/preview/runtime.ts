import { platform } from '@/app/services';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { docEvents, docKey, getDocState } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { getMonaco } from '@/features/editor/monaco/loader';
import { isPowerSave } from '@/features/resources/powerSave';
import { useWorkspace } from '@/state/workspace.store';
import { fkey } from '../project/resources/resourceIndex';
import { resolveWpfMajorFor } from '../service/wpfVersion';
import { usePreviewBridge } from './bridge';
import { sharedPrefs } from './prefsShared';
import { previewHost } from './hostClient';
import { patchHost } from './hostStore';
import { OWNER, SessionManager, type DocSource, type ManagerEnv, type MarkerSpec } from './manager';
import { buildRequest, clearOutputCache } from './requestBuilder';
import { pvDebounce, pvDefaultBackground, pvDefaultDpi, pvDefaultOverlays, pvDefaultSize, pvEnabled, pvImageCapMb, pvRefresh } from './settings';

/** The editor-backed document source of the real IDE (Monaco models, EditorService events, marker pipeline). */
export function createEditorDocSource(): DocSource {
  return {
    getText: (p) => EditorService.getDocument(p)?.model.getValue(),
    version: (p) => EditorService.getDocument(p)?.model.getVersionId(),
    isLarge: (p) => {
      const l = getDocState(p)?.large;
      return !!l && l !== 'normal';
    },
    activePath: () => EditorService.activePath ?? null,
    onActive: (cb) => EditorService.onDidChangeActive(() => cb()),
    onContent: (cb) => docEvents.contentChanged.event((d) => cb(d.path)),
    onSaved: (cb) => docEvents.dirtyChanged.event((d) => { if (getDocState(d.path)?.dirty === false) cb(d.path); }),
    onDisposed: (cb) => docEvents.disposed.event((key) => cb(key)),
    onStructureHover: (cb) => usePreviewBridge.subscribe((s) => cb(s.hover)),
    watchCaret: (cb) => {
      let off: (() => void) | null = null;
      const bind = (): void => {
        off?.();
        off = null;
        const ed = EditorService.activeEditor;
        const p = EditorService.activePath;
        if (!ed || !p || !ed.getModel()) return;
        const d = ed.onDidChangeCursorPosition((e) => cb(p, e.position.lineNumber, e.position.column));
        off = () => d.dispose();
        const pos = ed.getPosition();
        if (pos) cb(p, pos.lineNumber, pos.column);
      };
      const sub = EditorService.onDidChangeActive(bind);
      bind();
      return () => {
        sub();
        off?.();
      };
    },
    reveal: async (path, r) => {
      if (!EditorService.activeEditor || docKey(EditorService.activePath ?? '') !== docKey(path)) await EditorService.openFile(path);
      const ed = EditorService.activeEditor;
      if (!ed?.getModel()) return;
      const range = { startLineNumber: r.startLine, startColumn: r.startCol, endLineNumber: r.endLine, endColumn: r.endCol };
      ed.setSelection(range);
      ed.revealRangeInCenterIfOutsideViewport(range);
      ed.focus();
    },
    publishMarkers: (path, m: MarkerSpec | null) => {
      const monaco = getMonaco();
      const model = EditorService.getDocument(path)?.model;
      if (!monaco || !model || model.isDisposed()) return;
      if (!m) return void markerPipeline.publish(OWNER, model, []);
      const l = Math.min(Math.max(1, m.line ?? 1), model.getLineCount());
      const c = Math.min(Math.max(1, m.col ?? 1), model.getLineMaxColumn(l));
      const w = model.getWordAtPosition({ lineNumber: l, column: c });
      const endCol = Math.max(c + 1, Math.min(model.getLineMaxColumn(l), w?.endColumn ?? c + 1));
      markerPipeline.publish(OWNER, model, [{ severity: monaco.MarkerSeverity.Error, message: m.message, source: 'XAML Preview', code: m.kind, startLineNumber: l, startColumn: c, endLineNumber: l, endColumn: endCol }]);
    },
  };
}

export /** Permanent (not tied to an open view): a build while the preview is closed must be noticed too. */
let watchingBuilds = false;
function forgetOutputsAfterBuilds(): void {
  if (watchingBuilds) return;
  watchingBuilds = true;
  void import('@/features/build/buildService').then(({ BuildService }) => BuildService.onDidFinish(() => clearOutputCache()));
}

function createDefaultEnv(): ManagerEnv {
  return {
    docs: createEditorDocSource(),
    host: previewHost,
    build: async (path, text, view, o) => {
      const built = await buildRequest(path, text, view, o);
      patchHost({ targetMajor: resolveWpfMajorFor(built.req.xamlPath ?? path) });
      return built;
    },
    depKey: fkey,
    onBuilt: (cb) => {
      forgetOutputsAfterBuilds();
      let off: (() => void) | null = null;
      let disposed = false;
      void import('@/features/build/buildService').then(({ BuildService }) => {
        if (!disposed) off = BuildService.onDidFinish((r) => { if (r.ok) cb(); });
      });
      return () => {
        disposed = true;
        off?.();
      };
    },
    settings: () => {
      const [w, h] = pvDefaultSize();
      return { enabled: pvEnabled(), refresh: pvRefresh(), debounceMs: pvDebounce(), powerSave: isPowerSave(), defaults: { presetW: w, presetH: h, dpi: pvDefaultDpi(), background: pvDefaultBackground(), showHover: pvDefaultOverlays() }, liveCapMb: pvImageCapMb() };
    },
    prefs: sharedPrefs,
    store: { get: async <T,>(k: string) => (await platform().store.get<T>(k)), set: async (k, v) => void (await platform().store.set(k, v)) },
    workspaceRoot: () => useWorkspace.getState().root,
    readBytes: (p) => platform().fs.readBytes(p),
    urlApi: { create: (b) => URL.createObjectURL(b), revoke: (u) => URL.revokeObjectURL(u) },
    now: () => Date.now(),
    mtime: async (path) => (await platform().fs.stat(path))?.mtimeMs ?? null,
    buildProject: async (csproj) => {
      const { BuildService } = await import('@/features/build/buildService');
      await BuildService.buildProject('build', csproj);
    },
  };
}

/** The application-wide manager (the only one; tests construct their own with a fake env). */
export let sessionManager = new SessionManager(createDefaultEnv());
const defaultManager = sessionManager;

/** Dev route / tests: let the real components talk to another manager (fake documents and a fake host). `null` restores the IDE's. */
export function overrideSessionManager(m: SessionManager | null): void {
  sessionManager = m ?? defaultManager;
}
