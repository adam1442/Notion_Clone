// Authoritative diagnostics: runs the external compiler for open shaders and publishes markers as owner `glslang`.
import type * as Monaco from 'monaco-editor';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { saveEvents } from '@/features/editor/service/saveService';
import { modelPath } from '@/features/lsp/adapters/convert';
import { clearExtraProblems, setExtraProblems } from '@/features/problems/extra';
import { isTrusted } from '@/features/trust/trustCore';
import { normalizeKey } from '@/platform/path';
import { GLSL } from '../../editor/controller';
import type { GlslController } from '../../editor/controller';
import type { MarkerDto } from '../../editor/protocol';
import { ValidationScheduler } from '../../toolchain/scheduler';
import { compileShader, dedupe } from '../../toolchain/validate';
import type { FileDiagnostic } from '../../toolchain/validate';
import { compileContext, readSource, targetFor, toolMap, validationSettings, validatorMode } from './env';
import { appendOutput } from './store';
import { refreshViews } from './service';

const OWNER = 'glslang';
const SEVERITY = { error: 8, warning: 4, info: 2 } as const;

export interface ExternalValidation extends Monaco.IDisposable {
  /** Validates now, whatever the mode is. */
  validateNow(path: string): void;
  revalidate(): void;
}

export function startExternalValidation(monaco: typeof Monaco, controller: GlslController): ExternalValidation {
  const disposables: Monaco.IDisposable[] = [];
  const results = new Map<string, FileDiagnostic[]>();
  const problemPaths = new Map<string, Set<string>>();
  const forced = new Set<string>();
  let builtinByUri = new Map<string, readonly MarkerDto[]>();

  const modelOf = (uri: string): Monaco.editor.ITextModel | null => monaco.editor.getModel(monaco.Uri.parse(uri));
  const available = (): boolean => isTrusted() && Boolean(toolMap().glslang ?? toolMap().glslc);
  const comparable = (m: MarkerDto) => ({ line: m.startLineNumber, severity: m.severity === 8 ? ('error' as const) : ('warning' as const), message: m.message, marker: m });

  /** Publishes the external results minus what the built-in engine already says; returns the remaining built-in markers. */
  const merge = (uri: string, builtin: readonly MarkerDto[]): MarkerDto[] => {
    const found = results.get(uri);
    const model = modelOf(uri);
    if (!found || !model) return [...builtin];
    const path = normalizeKey(modelPath(model));
    const own = dedupe(builtin.map(comparable), found.filter((d) => normalizeKey(d.path) === path));
    markerPipeline.publish(
      OWNER,
      model,
      own.external.map((d) => ({
        startLineNumber: d.line,
        startColumn: d.column,
        endLineNumber: d.line,
        endColumn: d.endColumn,
        message: d.message,
        source: OWNER,
        severity: SEVERITY[d.severity] as Monaco.MarkerSeverity,
      })),
    );
    // Problems window: this file's remaining findings plus those in included files.
    const listed = [...own.external, ...found.filter((d) => normalizeKey(d.path) !== path)];
    const paths = new Set(listed.map((d) => d.path));
    for (const old of problemPaths.get(uri) ?? []) if (!paths.has(old)) setExtraProblems(OWNER, old, []);
    problemPaths.set(uri, paths);
    for (const file of paths) {
      setExtraProblems(
        OWNER,
        file,
        listed
          .filter((d) => d.path === file)
          .map((d, i) => ({ id: `${OWNER}:${file}:${i}`, source: OWNER, severity: d.severity, code: OWNER, message: d.message, path: file, line: d.line, column: d.column, endLine: d.line, endColumn: d.endColumn })),
      );
    }
    return own.builtin.map((c) => c.marker);
  };

  controller.markerFilter = (uri, markers) => {
    builtinByUri.set(uri, markers);
    return merge(uri, markers);
  };

  const clear = (uri: string): void => {
    if (!results.delete(uri)) return;
    const model = modelOf(uri);
    if (model) markerPipeline.clearOwner(OWNER, model);
    for (const file of problemPaths.get(uri) ?? []) setExtraProblems(OWNER, file, []);
    problemPaths.delete(uri);
    controller.republish(uri);
  };

  const failed = (e: unknown): void => appendOutput([{ kind: 'error', text: `Validation failed: ${e instanceof Error ? e.message : String(e)}` }]);

  const scheduler = new ValidationScheduler({
    mode: validatorMode,
    clear,
    failed,
    async validate(uri, signal) {
      const model = modelOf(uri);
      if (!model || !available()) return;
      const version = model.getVersionId();
      const source = await readSource(modelPath(model), model.getValue());
      if (source.stage === 'unknown') return;
      const outcome = await compileShader(compileContext(), source, targetFor(source), validationSettings(), { signal });
      if (signal.aborted || outcome.cancelled || model.isDisposed() || model.getVersionId() !== version) return;
      if (outcome.failure) appendOutput([{ kind: 'error', text: `${source.path}: ${outcome.failure}` }]);
      results.set(uri, outcome.diagnostics);
      controller.republish(uri);
      // Files the engine does not track (no republish) still get their markers.
      merge(uri, builtinByUri.get(uri) ?? []);
    },
  });

  const attached = new Map<string, Monaco.IDisposable>();
  const attach = (model: Monaco.editor.ITextModel): void => {
    const uri = model.uri.toString();
    if (model.getLanguageId() !== GLSL || attached.has(uri) || model.uri.scheme !== 'file') return;
    attached.set(uri, model.onDidChangeContent(() => scheduler.edited(uri)));
    scheduler.opened(uri);
  };
  const detach = (model: Monaco.editor.ITextModel): void => {
    const uri = model.uri.toString();
    attached.get(uri)?.dispose();
    if (attached.delete(uri)) scheduler.closed(uri);
    builtinByUri.delete(uri);
    forced.delete(uri);
  };
  monaco.editor.getModels().forEach(attach);
  disposables.push(
    monaco.editor.onDidCreateModel(attach),
    monaco.editor.onWillDisposeModel(detach),
    monaco.editor.onDidChangeModelLanguage(({ model }) => (model.getLanguageId() === GLSL ? attach(model) : detach(model))),
  );
  const offSave = saveEvents.afterSave.event(({ path }) => {
      const uri = [...attached.keys()].find((u) => {
        const model = modelOf(u);
        return model && normalizeKey(modelPath(model)) === normalizeKey(path);
      });
      if (uri) scheduler.saved(uri);
      // An include file changes the result of every shader that is open.
      else for (const other of attached.keys()) scheduler.saved(other);
      void refreshViews(path);
  });
  disposables.push({ dispose: offSave });

  return {
    validateNow(path) {
      const uri = [...attached.keys()].find((u) => {
        const model = modelOf(u);
        return model && normalizeKey(modelPath(model)) === normalizeKey(path);
      });
      const model = uri ? modelOf(uri) : null;
      if (!uri || !model || !available()) return;
      void readSource(path, model.getValue()).then(async (source) => {
        const outcome = await compileShader(compileContext(), source, targetFor(source), validationSettings());
        if (model.isDisposed()) return;
        appendOutput([{ kind: outcome.ok ? 'info' : 'error', text: outcome.failure ?? `${path}: ${outcome.ok ? 'valid' : `${outcome.diagnostics.length} finding(s)`}` }]);
        results.set(uri, outcome.diagnostics);
        controller.republish(uri);
        merge(uri, builtinByUri.get(uri) ?? []);
      }).catch(failed);
    },
    revalidate() {
      for (const uri of attached.keys()) {
        if (validatorMode() === 'off' || !available()) clear(uri);
        else scheduler.saved(uri);
      }
    },
    dispose() {
      scheduler.dispose();
      controller.markerFilter = null;
      for (const uri of [...results.keys()]) clear(uri);
      for (const d of [...disposables, ...attached.values()]) d.dispose();
      attached.clear();
      builtinByUri = new Map();
      clearExtraProblems(OWNER);
    },
  };
}
