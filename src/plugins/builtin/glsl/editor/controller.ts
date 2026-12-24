// Owns the lifecycle: which models are GLSL, the worker client, diagnostics, targets and shader programs.
import type * as Monaco from 'monaco-editor';
import { GlslClient } from './client';
import type { CancelToken } from './client';
import type { GlslHost } from './host';
import { resolveIncludes } from './includes';
import { nextStage, parseProgramFile, siblingsOf } from './programs';
import type { IRange, MarkerDto, TargetChoice } from './protocol';
import { parseTargetFile, resolveTarget } from './targets';
import type { TargetFile } from './targets';

export const GLSL = 'glsl';
export const TARGET_FILE = 'shader-targets.json';
export const PROGRAM_FILE = 'shader-programs.json';
const PROGRAM_DELAY_MS = 600;

interface Tracked {
  model: Monaco.editor.ITextModel;
  path: string;
  subscription: Monaco.IDisposable;
  decorations: string[];
  markers: MarkerDto[];
  programMarkers: MarkerDto[];
  programTimer?: ReturnType<typeof setTimeout>;
  target: string;
}

export class GlslController implements Monaco.IDisposable {
  readonly client: GlslClient;
  private readonly tracked = new Map<string, Tracked>();
  private readonly subscriptions: Monaco.IDisposable[] = [];
  private readonly refreshListeners = new Set<() => void>();
  private targetFile: TargetFile = {};
  /** Per-file choices made without a workspace (kept for the session only). */
  private readonly sessionTargets = new Map<string, TargetChoice>();
  private noticedLarge = false;
  private disposed = false;
  /** Lets another diagnostic source (the external validator) remove duplicates before markers are published. */
  markerFilter: ((uri: string, markers: readonly MarkerDto[]) => MarkerDto[]) | null = null;

  constructor(readonly host: GlslHost) {
    this.client = new GlslClient(
      () => host.createTransport(),
      {
        diagnostics: (uri, _version, markers, inactive, target) => this.onDiagnostics(uri, markers, inactive, target),
        resolveIncludes: (wanted) => resolveIncludes(host, wanted),
        warn: (message) => host.warn(message),
      },
      host.settings(),
    );
  }

  get trackedCount(): number {
    return this.tracked.size;
  }

  async start(): Promise<void> {
    const { editor } = this.host.monaco;
    this.subscriptions.push(
      editor.onDidCreateModel((model) => this.consider(model)),
      editor.onWillDisposeModel((model) => this.drop(model.uri.toString())),
      editor.onDidChangeModelLanguage(({ model }) => {
        if (model.getLanguageId() !== GLSL) this.drop(model.uri.toString());
        else this.consider(model);
      }),
    );
    await this.reloadTargets();
    if (!this.disposed) for (const model of editor.getModels()) this.consider(model);
  }

  async reloadTargets(): Promise<void> {
    const text = await this.host.readWorkspaceFile(TARGET_FILE).catch(() => null);
    this.targetFile = text === null ? {} : parseTargetFile(text);
    for (const [uri, t] of this.tracked) this.client.retarget(uri, this.targetFor(t.path));
  }

  private relative(path: string): string {
    const root = this.host.workspaceRoot();
    return root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  }

  targetFor(path: string): TargetChoice {
    return { ...resolveTarget(this.targetFile, this.relative(path), this.host.defaultTarget()), ...this.sessionTargets.get(path) };
  }

  /** `null` removes the per-file choice. Written to `.kekenik/shader-targets.json` when a workspace is open. */
  async setTarget(path: string, choice: TargetChoice | null, scope: 'file' | 'workspace' = 'file'): Promise<void> {
    if (!this.host.workspaceRoot()) {
      if (choice) this.sessionTargets.set(path, choice);
      else this.sessionTargets.delete(path);
    } else {
      const files = { ...this.targetFile.files };
      if (scope === 'workspace') this.targetFile = { ...this.targetFile, default: choice ?? undefined };
      else {
        if (choice) files[this.relative(path)] = choice;
        else delete files[this.relative(path)];
        this.targetFile = { ...this.targetFile, files };
      }
      await this.host.writeWorkspaceFile(TARGET_FILE, `${JSON.stringify(this.targetFile, null, 2)}\n`).catch((e: unknown) => this.host.warn(String(e)));
    }
    for (const [uri, t] of this.tracked) this.client.retarget(uri, this.targetFor(t.path));
  }

  private consider(model: Monaco.editor.ITextModel): void {
    const uri = model.uri.toString();
    if (this.disposed || model.getLanguageId() !== GLSL || this.tracked.has(uri) || model.isDisposed()) return;
    const path = this.host.pathOf(model);
    const subscription = model.onDidChangeContent((event) => {
      // A new line-ending style shifts every offset without listing changes.
      if (event.isFlush || event.isEolChange) {
        this.client.change(uri, [{ offset: 0, length: Number.MAX_SAFE_INTEGER, text: model.getValue() }]);
        return;
      }
      this.client.change(uri, event.changes.map((c) => ({ offset: c.rangeOffset, length: c.rangeLength, text: c.text })));
    });
    this.tracked.set(uri, { model, path, subscription, decorations: [], markers: [], programMarkers: [], target: '' });
    this.client.open({ uri, path, version: () => model.getVersionId(), text: () => model.getValue(), target: this.targetFor(path) });
  }

  private drop(uri: string): void {
    const t = this.tracked.get(uri);
    if (!t) return;
    this.tracked.delete(uri);
    t.subscription.dispose();
    if (t.programTimer) clearTimeout(t.programTimer);
    if (!t.model.isDisposed()) {
      t.model.deltaDecorations(t.decorations, []);
      this.host.publishMarkers(t.model, []);
    }
    this.host.setProblems(t.path, []);
    this.host.status(uri, null);
    this.client.close(uri);
  }

  /** Providers subscribe here to refresh semantic tokens and hints after new analysis results. */
  onDidAnalyse(listener: () => void): Monaco.IDisposable {
    this.refreshListeners.add(listener);
    return { dispose: () => void this.refreshListeners.delete(listener) };
  }

  private onDiagnostics(uri: string, markers: MarkerDto[], inactive: IRange[], target: string): void {
    const t = this.tracked.get(uri);
    if (!t || t.model.isDisposed()) return;
    if (target === 'large' && !this.noticedLarge) {
      this.noticedLarge = true;
      this.host.notice('This shader is larger than the analysis limit (glsl.maxFileSizeKB): only highlighting, folding and formatting are active.');
    }
    t.markers = markers;
    t.target = target;
    t.decorations = t.model.deltaDecorations(t.decorations, inactive.map((range) => ({ range, options: { inlineClassName: 'glsl-inactive', isWholeLine: false } })));
    this.publish(uri, t);
    for (const listener of [...this.refreshListeners]) listener();
    if (t.programTimer) clearTimeout(t.programTimer);
    if (target !== 'large') t.programTimer = setTimeout(() => void this.analyseProgram(uri), PROGRAM_DELAY_MS);
  }

  private publish(uri: string, t: Tracked): void {
    const merged = [...t.markers, ...t.programMarkers];
    const all = this.markerFilter?.(uri, merged) ?? merged;
    this.host.publishMarkers(
      t.model,
      all.map((m) => ({
        startLineNumber: m.startLineNumber,
        startColumn: m.startColumn,
        endLineNumber: m.endLineNumber,
        endColumn: m.endColumn,
        message: m.message,
        code: m.code,
        source: 'glsl',
        severity: m.severity as Monaco.MarkerSeverity,
        tags: m.tags as Monaco.MarkerTag[],
        relatedInformation: m.related.map(({ path, message, ...range }) => ({ ...range, message, resource: this.host.uriOf(path) })),
      })),
    );
    this.host.setProblems(t.path, all);
    this.host.status(uri, { target: t.target, errors: all.filter((m) => m.severity === 8).length, warnings: all.filter((m) => m.severity === 4).length });
  }

  /** Publishes the last results again (after the marker filter's input changed). */
  republish(uri: string): void {
    const t = this.tracked.get(uri);
    if (t && !t.model.isDisposed()) this.publish(uri, t);
  }

  private async folderOf(path: string): Promise<string[]> {
    const entries = await this.host.listDir(path.slice(0, path.lastIndexOf('/'))).catch(() => []);
    return entries.filter((e) => !e.directory).map((e) => e.path);
  }

  async siblings(path: string): Promise<string[]> {
    const groups = parseProgramFile((await this.host.readWorkspaceFile(PROGRAM_FILE).catch(() => null)) ?? '');
    return siblingsOf(path, await this.folderOf(path), groups, this.host.workspaceRoot());
  }

  async otherStage(path: string): Promise<string | null> {
    return nextStage(path, await this.siblings(path));
  }

  private async analyseProgram(uri: string): Promise<void> {
    const t = this.tracked.get(uri);
    if (!t) return;
    const files: { path: string; text: string }[] = [];
    for (const path of await this.siblings(t.path)) {
      const text = await this.host.read(path).catch(() => null);
      if (text !== null) files.push({ path, text });
    }
    if (this.tracked.get(uri) !== t) return;
    const result = files.length ? await this.client.request<MarkerDto[]>('program', uri, { files }) : [];
    if (result === null || this.tracked.get(uri) !== t || (!result.length && !t.programMarkers.length)) return;
    t.programMarkers = result;
    this.publish(uri, t);
  }

  request<T>(method: string, model: Monaco.editor.ITextModel, params: unknown = {}, token?: CancelToken): Promise<T | null> {
    return this.client.request<T>(method, model.uri.toString(), params, token);
  }

  settingsChanged(): void {
    this.client.configure(this.host.settings());
    for (const [uri, t] of this.tracked) this.client.retarget(uri, this.targetFor(t.path));
    for (const listener of [...this.refreshListeners]) listener();
  }

  dispose(): void {
    this.disposed = true;
    for (const s of this.subscriptions.splice(0)) s.dispose();
    for (const uri of [...this.tracked.keys()]) this.drop(uri);
    this.client.dispose();
    this.refreshListeners.clear();
  }
}
