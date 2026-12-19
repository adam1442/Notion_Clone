/**
 * Editor integration of the spell checker: per-editor debounced, cancellable passes over the visible window,
 * results published through the diagnostics pipeline (owner `spell`, hints by default), quick fixes via a Monaco
 * code-action provider. Loaded (and therefore costing nothing) only after `spell.enabled` was switched on.
 */
import type * as M from 'monaco-editor';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { classifySize } from '@/features/editor/service/documents';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { getSetting } from '@/features/settings/api';
import { isSafeLang, normalizeFa, scriptOfWord, type Script } from './langs';
import { addUserWord, findMisspelled, forgetFile, ignoreInFile, ignoredInFile, loadedScripts, loadLanguage, suggestFor, unloadAll, userWords } from './spellService';
import { compileIgnore, extractWords, modeOfLanguage, type SpellScopes } from './tokenize';

const OWNER = 'spell';
const SOURCE = 'Spelling';
const CODE = 'SPELL';
const CMD_ADD = 'kk.spell.addWord';
const CMD_IGNORE = 'kk.spell.ignoreInFile';
const WINDOW_MARGIN = 40;
const WHOLE_FILE_SCAN_LIMIT = 400_000;
const SEVERITY: Record<string, number> = { hint: 1, info: 2, warning: 4 };

interface Hook { schedule(delay?: number): void; dispose(): void }
const hooks = new Map<M.editor.ICodeEditor, Hook>();
let disposables: M.IDisposable[] = [];
let monacoRef: typeof M | null = null;
let active = false;

const scopes = (): SpellScopes => ({
  comments: getSetting<boolean>('spell.scope.comments'),
  strings: getSetting<boolean>('spell.scope.strings'),
  identifiers: getSetting<boolean>('spell.scope.identifiers'),
  xamlText: getSetting<boolean>('spell.scope.xamlText'),
  text: getSetting<boolean>('spell.scope.text'),
});

export const wantedLanguages = (): string[] => Array.from(new Set(['en', ...getSetting<string[]>('spell.languages').map((l) => l.trim())].filter((l) => l === 'en' || isSafeLang(l))));

function usable(model: M.editor.ITextModel): boolean {
  if (!active || getSetting<boolean>('system.powerSave') || document.visibilityState === 'hidden') return false;
  return classifySize(model.getValueLength()) === 'normal'; // large-file mode: never
}

function clear(model: M.editor.ITextModel): void {
  markerPipeline.clearOwner(OWNER, model);
}

async function pass(ed: M.editor.ICodeEditor, isCurrent: () => boolean): Promise<void> {
  const model = ed.getModel();
  const monaco = monacoRef;
  if (!model || !monaco) return;
  const mode = modeOfLanguage(model.getLanguageId());
  if (!mode || !usable(model)) return clear(model);
  const vr = ed.getVisibleRanges();
  if (vr.length === 0) return;
  await Promise.all(wantedLanguages().map(loadLanguage));
  if (!isCurrent() || model.isDisposed()) return;
  const have = loadedScripts();
  if (have.size === 0) return;

  const lines = model.getLineCount();
  const first = Math.max(1, vr[0].startLineNumber - WINDOW_MARGIN);
  const last = Math.min(lines, vr[vr.length - 1].endLineNumber + WINDOW_MARGIN);
  const whole = model.getValueLength() <= WHOLE_FILE_SCAN_LIMIT; // block comments / verbatim strings may start far above
  const from = whole ? 1 : Math.max(1, first - 300);
  const to = whole ? lines : last;
  const range = new monaco.Range(from, 1, to, model.getLineMaxColumn(to));
  const text = model.getValueInRange(range);
  const base = model.getOffsetAt({ lineNumber: from, column: 1 });

  const ign = compileIgnore(getSetting<string[]>('spell.ignorePatterns'));
  const known = new Set(userWords());
  for (const w of ignoredInFile(model.uri.toString()) ?? []) known.add(w);
  const hits = extractWords(text, mode, scopes(), { minLength: getSetting<number>('spell.minLength'), maxWords: getSetting<number>('spell.maxWordsPerPass'), ignore: ign.res, known });

  const inWindow = hits.map((h) => ({ h, pos: model.getPositionAt(base + h.start) })).filter((x) => x.pos.lineNumber >= first && x.pos.lineNumber <= last);
  const byScript: Record<Script, typeof inWindow> = { latin: [], arabic: [] };
  for (const x of inWindow) byScript[scriptOfWord(x.h.word)].push(x);

  const severity = SEVERITY[getSetting<string>('spell.severity')] ?? 1;
  const markers: M.editor.IMarkerData[] = [];
  for (const script of ['latin', 'arabic'] as const) {
    if (!have.has(script) || byScript[script].length === 0) continue;
    const bad = await findMisspelled(byScript[script].map((x) => x.h.word), script);
    if (!isCurrent() || model.isDisposed()) return;
    for (const { h, pos } of byScript[script]) {
      if (!bad.has(h.word)) continue;
      const end = model.getPositionAt(base + h.end);
      markers.push({ severity, message: `Spelling: “${text.slice(h.start, h.end)}” is not in the dictionary.`, source: SOURCE, code: CODE, startLineNumber: pos.lineNumber, startColumn: pos.column, endLineNumber: end.lineNumber, endColumn: end.column });
    }
  }
  markerPipeline.publish(OWNER, model, markers);
}

function attach(ed: M.editor.ICodeEditor): void {
  if (hooks.has(ed)) return;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let run = 0;
  const schedule = (delay = 700): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const mine = ++run;
      void pass(ed, () => mine === run).catch(() => undefined);
    }, delay);
  };
  const subs = [ed.onDidChangeModelContent(() => schedule()), ed.onDidScrollChange((e) => { if (e.scrollTopChanged) schedule(900); }), ed.onDidChangeModel(() => schedule(250))];
  hooks.set(ed, { schedule, dispose: () => { if (timer) clearTimeout(timer); run++; subs.forEach((s) => s.dispose()); } });
  schedule(400);
  ed.onDidDispose(() => { hooks.get(ed)?.dispose(); hooks.delete(ed); });
}

export const rescheduleAll = (): void => hooks.forEach((h) => h.schedule(150));

const matchCase = (orig: string, s: string): string => (orig[0] && orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase() ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const isSpell = (m: M.editor.IMarkerData): boolean => m.source === SOURCE || (typeof m.code === 'string' ? m.code : m.code?.value) === CODE;

async function codeActions(model: M.editor.ITextModel, ctx: M.languages.CodeActionContext): Promise<M.languages.CodeActionList> {
  const monaco = monacoRef;
  const actions: M.languages.CodeAction[] = [];
  const m = ctx.markers.find(isSpell);
  if (monaco && m) {
    const r = new monaco.Range(m.startLineNumber, m.startColumn, m.endLineNumber, m.endColumn);
    const raw = model.getValueInRange(r);
    const script = scriptOfWord(raw);
    const sug = await suggestFor(script === 'arabic' ? normalizeFa(raw) : raw, script, 5);
    sug.forEach((s, i) => actions.push({ title: `Replace with “${s}”`, kind: 'quickfix', diagnostics: [m], isPreferred: i === 0, edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: r, text: matchCase(raw, s) } }] } }));
    actions.push({ title: `Add “${raw}” to the user dictionary`, kind: 'quickfix', diagnostics: [m], command: { id: CMD_ADD, title: 'Add to dictionary', arguments: [raw, 'app'] } });
    actions.push({ title: `Add “${raw}” to the workspace dictionary`, kind: 'quickfix', diagnostics: [m], command: { id: CMD_ADD, title: 'Add to workspace dictionary', arguments: [raw, 'workspace'] } });
    actions.push({ title: `Ignore “${raw}” in this file`, kind: 'quickfix', diagnostics: [m], command: { id: CMD_IGNORE, title: 'Ignore in file', arguments: [model.uri.toString(), raw] } });
  }
  return { actions, dispose: () => undefined };
}

export async function enable(): Promise<void> {
  if (active) return;
  active = true;
  const monaco = await loadMonaco();
  if (!active) return;
  monacoRef = monaco;
  markerPipeline.install(monaco);
  monaco.editor.getEditors().forEach(attach);
  disposables = [
    monaco.editor.onDidCreateEditor(attach),
    monaco.editor.onDidCreateModel((m) => m.onWillDispose(() => forgetFile(m.uri.toString()))),
    monaco.languages.registerCodeActionProvider('*', { provideCodeActions: (model, _range, ctx) => codeActions(model, ctx) }, { providedCodeActionKinds: ['quickfix'] }),
    monaco.editor.registerCommand(CMD_ADD, (_a, word: string, scope: 'app' | 'workspace') => { addUserWord(word, scope); rescheduleAll(); }),
    monaco.editor.registerCommand(CMD_IGNORE, (_a, uri: string, word: string) => { ignoreInFile(uri, word); rescheduleAll(); }),
  ];
}

export function disable(): void {
  active = false;
  hooks.forEach((h, ed) => { h.dispose(); const m = ed.getModel(); if (m) clear(m); });
  hooks.clear();
  disposables.forEach((d) => d.dispose());
  disposables = [];
  unloadAll();
}
