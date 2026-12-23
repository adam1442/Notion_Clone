import type { editor, IDisposable, Uri } from 'monaco-editor';
import { Emitter } from '@/core/events';
import { normalize, normalizeKey, relative } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { disposeDoc, docKey, getDoc, getDocState, listDocs, releaseDoc, reloadDoc, useDocs, openDoc, type Doc } from './documents';
import { useDiffs, type DiffOptions, type DiffSide } from './diffStore';
import { ensureWatching } from './externalChanges';
import { findTabGroups, getMruList, groupsActions, isPathOpen, useGroups, type SplitDir } from './groupsStore';
import { saveAll, saveDoc } from './saveService';
import { confirmClose } from './uiState';
import { getMonaco, loadMonaco, type MonacoNS } from '../monaco/loader';

export interface OpenOptions {
  groupId?: number;
  line?: number;
  column?: number;
  pin?: boolean;
  /** Default true. `false` opens the tab in the background. */
  activate?: boolean;
}
export interface TabEvent {
  path: string;
  groupId: number;
}

/** Document symbols for breadcrumbs. Agent 3 registers a source backed by the language server. */
export interface SymbolNode {
  name: string;
  /** Sprite symbol id for `FileIcon` (`class`, `method`, `property`, …). */
  kind: string;
  startLine: number;
  endLine: number;
  children?: SymbolNode[];
}
export interface ISymbolSource {
  getSymbols(uri: string): Promise<SymbolNode[]>;
  onDidChange?(cb: (uri: string) => void): () => void;
}

export type EditorContribution = (ed: editor.IStandaloneCodeEditor, monaco: MonacoNS) => IDisposable | void;

const openEmitter = new Emitter<TabEvent>();
const closeEmitter = new Emitter<TabEvent>();
const activeEmitter = new Emitter<TabEvent | null>();
const navigateEmitter = new Emitter<{ path: string }>();
const revealInExplorerEmitter = new Emitter<{ path: string }>();
const renameEmitter = new Emitter<{ path: string }>();
const fileRenamedEmitter = new Emitter<{ oldPath: string; newPath: string }>();
const symbolsChanged = new Emitter<void>();

const editors = new Map<number, editor.IStandaloneCodeEditor>();
const contributions = new Set<EditorContribution>();
const attached = new Map<number, Map<EditorContribution, IDisposable | void>>();
const pendingReveal = new Map<string, { line: number; column: number }>();
let symbolSource: ISymbolSource | null = null;
/** Per-language symbol sources (XAML registers one); the LSP-backed `symbolSource` serves every other language. */
const langSymbolSources = new Map<string, ISymbolSource>();
const routedSymbols: ISymbolSource = {
  async getSymbols(uri: string) {
    const m = getMonaco();
    const model = m ? m.editor.getModel(m.Uri.parse(uri)) : null;
    const lang = model ? langSymbolSources.get(model.getLanguageId()) : undefined;
    if (lang) return lang.getSymbols(uri);
    return symbolSource ? symbolSource.getSymbols(uri) : [];
  },
  onDidChange(cb) {
    const offs = [symbolSource?.onDidChange?.(cb), ...Array.from(langSymbolSources.values()).map((s) => s.onDidChange?.(cb))];
    return () => offs.forEach((o) => o?.());
  },
};
let compareHandler: ((path: string) => void) | null = null;
let started = false;

function activeOf(groupId: number): string | null {
  return useGroups.getState().groups[groupId]?.active ?? null;
}

function startOnce(): void {
  if (started) return;
  started = true;
  let prev: string | null = null;
  useGroups.subscribe((s) => {
    const cur = s.groups[s.focused]?.active ?? null;
    if (cur !== prev) {
      prev = cur;
      activeEmitter.fire(cur ? { path: cur, groupId: s.focused } : null);
    }
  });
}

/**
 * The typed façade over Monaco + the document/tab services. The rest of the app must use this (never Monaco directly,
 * except the documented adapters for agents 3 and 6).
 */
export const EditorService = {
  onDidOpen: openEmitter.event,
  onDidClose: closeEmitter.event,
  onDidChangeActive: activeEmitter.event,
  /** A file was renamed/moved through `renameFile` (fired BEFORE the old document is disposed). */
  onDidRenameFile: fileRenamedEmitter.event,
  /** Breadcrumb path segment clicked → the explorer (agent 4) reveals/expands it. */
  onNavigateToPath: navigateEmitter.event,
  onRevealInExplorer: revealInExplorerEmitter.event,
  onRenameRequested: renameEmitter.event,
  onDidChangeSymbols: symbolsChanged.event,

  init(): void {
    startOnce();
  },

  async openFile(path: string, opts: OpenOptions = {}): Promise<void> {
    startOnce();
    const p = normalize(path);
    try {
      await openDoc(p);
    } catch (err) {
      notify({ kind: 'error', title: 'Cannot open file', message: err instanceof Error ? err.message : String(err) });
      return;
    }
    void ensureWatching(p);
    if (opts.line) pendingReveal.set(docKey(p), { line: opts.line, column: opts.column ?? 1 });
    const gid = groupsActions.openTab(p, { groupId: opts.groupId, pin: opts.pin, activate: opts.activate });
    openEmitter.fire({ path: p, groupId: gid });
    if (opts.line) this.revealLine(p, opts.line, opts.column ?? 1);
  },

  /** Closes a tab (asks about unsaved changes when it is the last view of a dirty file). Returns false if cancelled. */
  async closeTab(path: string, groupId?: number): Promise<boolean> {
    const gid = groupId ?? findTabGroups(path)[0];
    if (gid === undefined) return true;
    const st = getDocState(path);
    const lastView = findTabGroups(path).filter((g) => g !== gid).length === 0;
    let discard = false;
    if (st?.dirty && lastView) {
      const choice = await confirmClose([path]);
      if (choice === 'cancel') return false;
      if (choice === 'save' && !(await saveDoc(path))) return false;
      discard = choice === 'discard';
    }
    groupsActions.closeTab(gid, path);
    closeEmitter.fire({ path, groupId: gid });
    if (discard && !isPathOpen(path)) disposeDoc(path);
    else releaseDoc(path);
    return true;
  },

  async closeTabs(items: { path: string; groupId: number }[]): Promise<boolean> {
    const dirty = items.map((i) => i.path).filter((p) => getDocState(p)?.dirty && findTabGroups(p).every((g) => items.some((i) => i.groupId === g && i.path === p)));
    if (dirty.length > 0) {
      const choice = await confirmClose([...new Set(dirty)]);
      if (choice === 'cancel') return false;
      if (choice === 'save') for (const p of new Set(dirty)) if (!(await saveDoc(p))) return false;
      for (const i of items) {
        groupsActions.closeTab(i.groupId, i.path);
        closeEmitter.fire(i);
        if (choice === 'discard' && !isPathOpen(i.path)) disposeDoc(i.path);
        else releaseDoc(i.path);
      }
      return true;
    }
    for (const i of items) await this.closeTab(i.path, i.groupId);
    return true;
  },

  async reopenClosedTab(): Promise<void> {
    const path = groupsActions.popClosed();
    if (path) await this.openFile(path);
  },

  split(groupId: number, dir: SplitDir): void {
    if (groupsActions.split(groupId, dir) === null) notify({ kind: 'info', title: 'Split', message: 'At most 4 editor groups can be visible.', timeoutMs: 2500 });
  },

  get activeEditor(): editor.IStandaloneCodeEditor | null {
    return editors.get(useGroups.getState().focused) ?? null;
  },
  get activePath(): string | null {
    return activeOf(useGroups.getState().focused);
  },
  /** Most-recently-used open paths, newest first (Ctrl+Tab switcher, agent 7). */
  getMruList,

  getModel(uri: string | Uri): editor.ITextModel | null {
    const monaco = getMonaco();
    if (!monaco) return null;
    return monaco.editor.getModel(typeof uri === 'string' ? monaco.Uri.parse(uri) : uri);
  },
  getDocument(path: string): Doc | undefined {
    return getDoc(path);
  },
  listOpenModels(): editor.ITextModel[] {
    return listDocs().map((d) => d.model);
  },

  revealLine(path: string, line: number, column = 1): void {
    const key = docKey(path);
    for (const [gid, ed] of editors) {
      const act = activeOf(gid);
      if (act && docKey(act) === key && ed.getModel()) {
        ed.setPosition({ lineNumber: line, column });
        ed.revealLineInCenter(line);
        pendingReveal.delete(key);
        return;
      }
    }
    pendingReveal.set(key, { line, column });
  },
  /** Used by the editor host right after it attaches a model. */
  takePendingReveal(path: string): { line: number; column: number } | undefined {
    const k = docKey(path);
    const r = pendingReveal.get(k);
    pendingReveal.delete(k);
    return r;
  },

  saveActive(): Promise<boolean> {
    const p = this.activePath;
    return p ? saveDoc(p) : Promise.resolve(false);
  },
  saveAll,

  /** Re-keys open tabs/models after a rename or move (called by the explorer, agent 4). Clean models are reloaded lazily. */
  renameFile(oldPath: string, newPath: string): void {
    const next = normalize(newPath);
    fileRenamedEmitter.fire({ oldPath, newPath: next });
    const wasDirty = !!getDocState(oldPath)?.dirty;
    groupsActions.renamePath(oldPath, next);
    if (!wasDirty) disposeDoc(oldPath);
    else notify({ kind: 'warning', title: 'File renamed', message: 'Unsaved changes remain in the editor; save to write them to the new name.' });
  },

  /** Registers code that runs for every Monaco editor instance (existing and future). */
  registerEditorContribution(fn: EditorContribution): IDisposable {
    contributions.add(fn);
    const monaco = getMonaco();
    if (monaco) for (const [gid, ed] of editors) this.attachContributionTo(gid, ed, fn, monaco);
    return {
      dispose: () => {
        contributions.delete(fn);
        for (const m of attached.values()) {
          const d = m.get(fn);
          if (d) d.dispose();
          m.delete(fn);
        }
      },
    };
  },
  attachContributionTo(gid: number, ed: editor.IStandaloneCodeEditor, fn: EditorContribution, monaco: MonacoNS): void {
    let m = attached.get(gid);
    if (!m) attached.set(gid, (m = new Map()));
    m.set(fn, fn(ed, monaco));
  },

  /** Called by the editor host component. */
  registerEditorInstance(groupId: number, ed: editor.IStandaloneCodeEditor, monaco: MonacoNS): IDisposable {
    editors.set(groupId, ed);
    for (const c of contributions) this.attachContributionTo(groupId, ed, c, monaco);
    return {
      dispose: () => {
        editors.delete(groupId);
        const m = attached.get(groupId);
        m?.forEach((d) => d?.dispose());
        attached.delete(groupId);
      },
    };
  },
  getEditorForGroup(groupId: number): editor.IStandaloneCodeEditor | undefined {
    return editors.get(groupId);
  },

  registerSymbolSource(src: ISymbolSource): IDisposable {
    symbolSource = src;
    symbolsChanged.fire();
    return { dispose: () => void (symbolSource === src && (symbolSource = null)) };
  },
  registerLanguageSymbolSource(languageId: string, src: ISymbolSource): IDisposable {
    langSymbolSources.set(languageId, src);
    symbolsChanged.fire();
    return { dispose: () => void (langSymbolSources.get(languageId) === src && langSymbolSources.delete(languageId)) };
  },
  getSymbolSource(): ISymbolSource | null {
    return langSymbolSources.size > 0 ? routedSymbols : symbolSource;
  },

  /** Agent 6 plugs the diff viewer in here ("File changed on disk → Compare"). */
  registerCompareHandler(fn: (path: string) => void): IDisposable {
    compareHandler = fn;
    return { dispose: () => void (compareHandler === fn && (compareHandler = null)) };
  },
  /**
   * Opens the diff viewer (Monaco diff editor in a full-window overlay). Sides are plain text; a side with `workingPath`
   * is editable and backed by that file's live document (Ctrl+S saves it). Revisions are read-only temporary models.
   * `opts`: title, sideBySide (default true), ignoreWhitespace.
   */
  openDiff(left: DiffSide, right: DiffSide, opts?: DiffOptions): void {
    useDiffs.getState().open(left, right, opts);
  },
  compareWithDisk(path: string): void {
    if (compareHandler) compareHandler(path);
    else notify({ kind: 'info', title: 'Compare', message: 'The diff viewer is provided by the Git tooling (agent 6).', timeoutMs: 3000 });
  },

  // ----- hooks for other agents -----
  navigateToPath(path: string): void {
    navigateEmitter.fire({ path });
  },
  revealInExplorer(path: string): void {
    revealInExplorerEmitter.fire({ path });
    navigateEmitter.fire({ path });
  },
  requestRename(path: string): void {
    renameEmitter.fire({ path });
  },

  async reload(path: string, encoding?: Parameters<typeof reloadDoc>[1]): Promise<void> {
    await reloadDoc(path, encoding);
  },

  relativePath(path: string): string {
    const root = useWorkspace.getState().root;
    return root && normalizeKey(path).startsWith(normalizeKey(root)) ? relative(root, path) : path;
  },
  /** True when Monaco is already loaded (so `getModel` & friends work synchronously). */
  get monacoReady(): boolean {
    return getMonaco() !== null;
  },
  loadMonaco,
  /** Reactive doc info for React code: `useDocs(s => s.docs[docKey(path)])`. */
  useDocs,
};
