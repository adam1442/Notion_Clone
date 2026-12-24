import { track } from '@/core/registrationScope';
import { executeAction } from '@/actions/registry';
import type { editor, IDisposable } from 'monaco-editor';
import { notify } from '@/state/notifications.store';
import { menuSeparator, type MenuItem } from '@/ui/menuStore';
import { EditorService } from '../service/EditorService';
import { writeClipboard, readClipboard } from '@/ui/clipboard';
import { actionItem } from '@/ui/menuHelpers';
import type { MonacoNS } from './loader';

/**
 * Default editor context menu model. Other agents can add items with `registerEditorMenuContributor`
 * . The Monaco built-in menu is disabled (`contextmenu: false`).
 */
type Contributor = (ed: editor.IStandaloneCodeEditor, monaco: MonacoNS) => MenuItem[];
const contributors = new Set<Contributor>();

export function registerEditorMenuContributor(fn: Contributor): IDisposable {
  contributors.add(fn);
  return track({ dispose: () => void contributors.delete(fn) });
}

export const editorMenuContributorCount = (): number => contributors.size;

const ARABIC_TO_PERSIAN: Record<string, string> = { '\u0643': '\u06A9', '\u064A': '\u06CC', '\u0649': '\u06CC' };

/** ك→ک, ي/ى→ی, Arabic-Indic digits ٠-٩ → Persian ۰-۹. */
export function normalizeArabicChars(text: string): string {
  return text.replace(/[\u0643\u064A\u0649\u0660-\u0669]/g, (c) => {
    const code = c.charCodeAt(0);
    return code >= 0x660 && code <= 0x669 ? String.fromCharCode(code - 0x660 + 0x6f0) : ARABIC_TO_PERSIAN[c];
  });
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex that matches the text regardless of Arabic/Persian letter and digit variants. */
export function persianVariantPattern(text: string): string {
  return Array.from(text)
    .map((c) => {
      if (c === '\u06A9' || c === '\u0643') return '[\u06A9\u0643]';
      if (c === '\u06CC' || c === '\u064A' || c === '\u0649') return '[\u06CC\u064A\u0649]';
      const code = c.charCodeAt(0);
      const digit = code >= 0x6f0 && code <= 0x6f9 ? code - 0x6f0 : code >= 0x660 && code <= 0x669 ? code - 0x660 : c >= '0' && c <= '9' ? Number(c) : -1;
      if (digit >= 0) return `[${digit}${String.fromCharCode(0x6f0 + digit)}${String.fromCharCode(0x660 + digit)}]`;
      return escapeRe(c);
    })
    .join('');
}

/** Registers the Persian helper actions on one editor instance. */
export function registerEditorActions(ed: editor.IStandaloneCodeEditor, monaco: MonacoNS): IDisposable {
  const normalize = ed.addAction({
    id: 'kk.normalizeArabic',
    label: 'Normalize Arabic Characters in Selection',
    run: (e) => {
      const sel = e.getSelection();
      const model = e.getModel();
      if (!sel || !model || sel.isEmpty()) {
        notify({ kind: 'info', title: 'Normalize Arabic characters', message: 'Select some text first.', timeoutMs: 2500 });
        return;
      }
      const text = model.getValueInRange(sel);
      const next = normalizeArabicChars(text);
      if (next !== text) e.executeEdits('kk.normalizeArabic', [{ range: sel, text: next, forceMoveMarkers: true }]);
    },
  });
  // Monaco's find widget has no "variants" option; this seeds it with a regex that treats ک/ك, ی/ي/ى and the digit sets as equal.
  const variants = ed.addAction({
    id: 'kk.findPersianVariants',
    label: 'Find: Match Persian Variants',
    run: (e) => {
      const sel = e.getSelection();
      const model = e.getModel();
      if (!model || !sel) return;
      const word = sel.isEmpty() ? model.getWordAtPosition(sel.getPosition())?.word ?? '' : model.getValueInRange(sel);
      if (!word) return;
      void e.getAction('actions.find')?.run();
      const ctrl = e.getContribution('editor.contrib.findController') as { getState(): { change(p: object, move: boolean): void } } | null;
      ctrl?.getState().change({ searchString: persianVariantPattern(word), isRegex: true, isRevealed: true }, true);
    },
  });
  void monaco;
  return { dispose: () => (normalize.dispose(), variants.dispose()) };
}

export function buildEditorMenu(ed: editor.IStandaloneCodeEditor, monaco: MonacoNS): MenuItem[] {
  const sel = ed.getSelection();
  const hasSel = !!sel && !sel.isEmpty();
  const readOnly = ed.getOption(monaco.editor.EditorOption.readOnly);
  const path = EditorService.activePath;
  const line = ed.getPosition()?.lineNumber ?? 1;
  const trigger = (id: string) => (): void => {
    ed.focus();
    ed.trigger('contextmenu', id, null);
  };
  const paste = (): void => {
    ed.focus();
    void readClipboard().then((text) => {
      const s = ed.getSelections();
      if (text && s) ed.executeEdits('menu-paste', s.map((range) => ({ range, text, forceMoveMarkers: true })));
      else if (text === null) notify({ kind: 'info', title: 'Clipboard access was blocked', message: 'Use Ctrl+V to paste.', timeoutMs: 3500 });
    });
  };
  const copyRef = (text: string | undefined) => (): void => {
    if (text) void writeClipboard(text);
  };
  const run = (id: string): MenuItem => actionItem(id);
  // Rider order: Go To, Refactor, Generate, Find Usages | clipboard | Copy Reference, Folding, Format, Optimize Usings | Git
  const items: MenuItem[] = [
    {
      id: 'goto', label: '&Go To', icon: 'locate', submenu: [
        actionItem('nav.gotoDeclaration', { label: 'Declaration or Usages' }),
        actionItem('nav.gotoImplementation', { label: 'Implementation(s)' }),
        actionItem('nav.gotoTypeDeclaration', { label: 'Type Declaration' }),
        { id: 'goto-refs', label: 'References', shortcut: 'Shift+F12', run: trigger('editor.action.goToReferences') },
        menuSeparator('g1'),
        actionItem('nav.gotoSymbol', { label: 'Symbol…' }),
        actionItem('nav.gotoClass', { label: 'Type…' }),
        actionItem('nav.gotoFile', { label: 'File…' }),
        actionItem('editor.goToLine', { label: 'Line/Column…' }),
        menuSeparator('g2'),
        actionItem('nav.back', { label: 'Back' }),
        actionItem('nav.forward', { label: 'Forward' }),
        actionItem('nav.lastEditLocation', { label: 'Last Edit Location' }),
        actionItem('bookmarks.toggle', { label: 'Toggle Bookmark' }),
      ],
    },
    {
      id: 'refactor', label: '&Refactor', icon: 'wrench', submenu: [
        { ...actionItem('code.rename', { label: 'Rename…' }), disabled: readOnly },
        actionItem('refactor.this', { label: 'Refactor This…' }),
        actionItem('code.contextActions', { label: 'Show Context Actions' }),
        menuSeparator('r1'),
        { ...actionItem('code.reformat', { label: 'Format Code' }), disabled: readOnly },
        { ...actionItem('lsp.organizeImports', { label: 'Optimize Usings', icon: 'todo' }), disabled: readOnly },
      ],
    },
    { ...actionItem('code.generate', { label: 'Gener&ate…', icon: 'code' }), disabled: readOnly },
    actionItem('usages.find', { label: 'Find &Usages', icon: 'search' }),
    menuSeparator('s1'),
    { id: 'cut', label: 'Cu&t', icon: 'cut', shortcut: 'Ctrl+X', disabled: !hasSel || readOnly, run: trigger('editor.action.clipboardCutAction') },
    { id: 'copy', label: '&Copy', icon: 'copy', shortcut: 'Ctrl+C', disabled: !hasSel, run: trigger('editor.action.clipboardCopyAction') },
    { id: 'paste', label: '&Paste', icon: 'paste', shortcut: 'Ctrl+V', disabled: readOnly, run: paste },
    menuSeparator('s2'),
    {
      id: 'copyref', label: 'Copy Re&ference', icon: 'link', submenu: [
        { id: 'cr-abs', label: 'Absolute Path', disabled: !path, run: copyRef(path ?? undefined) },
        { id: 'cr-rel', label: 'Path From Repository Root', disabled: !path, run: copyRef(path ? EditorService.relativePath(path) : undefined) },
        { id: 'cr-name', label: 'File Name', disabled: !path, run: copyRef(path ? path.slice(path.lastIndexOf('/') + 1) : undefined) },
        { id: 'cr-line', label: 'File Name With Line Number', disabled: !path, run: copyRef(path ? `${EditorService.relativePath(path)}:${line}` : undefined) },
      ],
    },
    {
      id: 'fold', label: 'F&olding', icon: 'collapse-all', submenu: [
        { id: 'fold-this', label: 'Fold Region', shortcut: 'Ctrl+Shift+[', run: trigger('editor.fold') },
        { id: 'unfold-this', label: 'Unfold Region', shortcut: 'Ctrl+Shift+]', run: trigger('editor.unfold') },
        { id: 'fold-rec', label: 'Fold Recursively', run: trigger('editor.foldRecursively') },
        menuSeparator('f1'),
        { id: 'fold-all', label: 'Fold All', run: trigger('editor.foldAll') },
        { id: 'unfold-all', label: 'Unfold All', run: trigger('editor.unfoldAll') },
      ],
    },
    {
      id: 'persian', label: 'Persian Text', icon: 'pencil', submenu: [
        { id: 'persian-norm', label: 'Normalize Arabic Characters in Selection', disabled: !hasSel || readOnly, run: trigger('kk.normalizeArabic') },
        { id: 'persian-find', label: 'Find with Persian Variants', run: trigger('kk.findPersianVariants') },
      ],
    },
    menuSeparator('s3'),
    {
      id: 'git', label: 'Gi&t', icon: 'branch', submenu: [
        { id: 'git-hist-sel', label: 'Show History for Selection', disabled: !hasSel, run: () => void executeAction('git.historySelection') },
        run('git.historyPath'),
        actionItem('git.annotate', { label: 'Annotate with Git Blame' }),
        actionItem('diff.compareWith', { label: 'Compare with Branch or Revision…' }),
        actionItem('git.rollbackPath', { label: 'Roll Back…' }),
      ],
    },
  ];
  const extra = Array.from(contributors).flatMap((c) => c(ed, monaco));
  if (extra.length) items.push(menuSeparator('s4'), ...extra);
  items.push(menuSeparator('s5'), actionItem('search.findAction', { label: 'Find Action…' }));
  return items;
}
