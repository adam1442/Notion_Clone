import type { editor, IDisposable } from 'monaco-editor';
import { useEffect, useRef, useState } from 'react';
import { contextKeys } from '@/actions/contextKeys';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { showContextMenu } from '@/ui/menuStore';
import { attachCSharpEditing, registerEditingCommands } from '../intelligence/attach';
import { applyToEditor, buildEditorOptions, useEditorSettings, type EditorSettings } from '../editorSettings';
import { buildEditorMenu, registerEditorActions } from '../monaco/editorMenu';
import { getMonaco, loadMonaco, type MonacoNS } from '../monaco/loader';
import { defineThemes, themeForApp, useThemeOverrides } from '../monaco/themes';
import { useActiveTheme } from '@/features/themes/active';
import { loadThemeOverrides } from '../monaco/colorOverrides';
import { docKey, getDoc, openDoc, saveViewState, takeViewState, touchDoc, useDocs } from '../service/documents';
import { EditorService } from '../service/EditorService';
import { groupsActions, useGroups } from '../service/groupsStore';
import { takeRestoredView } from '../service/session';
import { useCaret } from '../service/uiState';

interface Props {
  groupId: number;
  path: string | null;
}

const ZWNJ_RE = /[\u200c\u200d\u200e\u200f]/g;

/** Thin dotted-ish markers for ZWNJ/ZWJ (accent) and LRM/RLM (muted). Only the visible lines are scanned. */
function attachZwnjMarkers(ed: editor.IStandaloneCodeEditor, monaco: MonacoNS): IDisposable {
  const coll = ed.createDecorationsCollection([]);
  let raf = 0;
  const run = (): void => {
    raf = 0;
    const model = ed.getModel();
    if (!model) return coll.clear();
    const decos: editor.IModelDeltaDecoration[] = [];
    for (const r of ed.getVisibleRanges()) {
      const end = Math.min(model.getLineCount(), r.endLineNumber + 1);
      for (let l = Math.max(1, r.startLineNumber - 1); l <= end; l++) {
        const text = model.getLineContent(l);
        if (text.length > 5000) continue;
        ZWNJ_RE.lastIndex = 0;
        for (let m = ZWNJ_RE.exec(text); m; m = ZWNJ_RE.exec(text)) {
          const joiner = m[0] === '\u200c' || m[0] === '\u200d';
          decos.push({ range: new monaco.Range(l, m.index + 1, l, m.index + 2), options: { inlineClassName: joiner ? 'kk-zwnj' : 'kk-dirmark' } });
        }
      }
    }
    coll.set(decos);
  };
  const schedule = (): void => {
    if (!raf) raf = requestAnimationFrame(run);
  };
  const subs = [ed.onDidScrollChange(schedule), ed.onDidChangeModelContent(schedule), ed.onDidChangeModel(schedule)];
  run();
  return {
    dispose() {
      subs.forEach((s) => s.dispose());
      if (raf) cancelAnimationFrame(raf);
      coll.clear();
    },
  };
}

/** One Monaco editor per group; models are swapped (view state saved/restored through the LRU in documents.ts). */
export function MonacoHost({ groupId, path }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const edRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const shownRef = useRef<string | null>(null);
  const [ready, setReady] = useState<boolean>(false);
  const settings = useEditorSettings();
  const theme = useSettings((s) => s.theme);
  const colorScheme = useActiveTheme((s) => s.version);
  const overridesVersion = useThemeOverrides((s) => s.version);
  useEffect(() => { void loadThemeOverrides(); }, []);
  const doc = useDocs((s) => (path ? s.docs[docKey(path)] : undefined));
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Create the editor once per group.
  useEffect(() => {
    let disposed = false;
    const subs: IDisposable[] = [];
    let ro: ResizeObserver | undefined;
    let raf = 0;
    void loadMonaco().then((monaco) => {
      const host = hostRef.current;
      if (disposed || !host) return;
      const ed = monaco.editor.create(host, {
        ...buildInitialOptions(settingsRef.current),
        model: null,
        theme: themeForApp(useSettings.getState().theme),
      });
      edRef.current = ed;
      registerEditingCommands(monaco);
      subs.push(EditorService.registerEditorInstance(groupId, ed, monaco), registerEditorActions(ed, monaco), attachCSharpEditing(monaco, ed));
      subs.push(
        ed.onDidFocusEditorText(() => {
          groupsActions.focusGroup(groupId);
          contextKeys.set('editorFocus', true);
          publishCaret(ed);
        }),
        ed.onDidBlurEditorText(() => contextKeys.set('editorFocus', false)),
        ed.onDidChangeCursorSelection(() => {
          if (useGroups.getState().focused === groupId) publishCaret(ed);
        }),
        ed.onContextMenu((e) => {
          groupsActions.focusGroup(groupId);
          showContextMenu({ clientX: e.event.posx, clientY: e.event.posy, preventDefault: () => e.event.preventDefault() }, buildEditorMenu(ed, monaco));
        }),
      );
      // automaticLayout is off (it polls); layout is driven by a ResizeObserver on the host + splitter events.
      ro = new ResizeObserver(() => {
        if (!raf) raf = requestAnimationFrame(() => ((raf = 0), ed.layout()));
      });
      ro.observe(host);
      setReady(true);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      const ed = edRef.current;
      if (ed && shownRef.current) saveViewState(shownRef.current, ed.saveViewState());
      subs.forEach((s) => s.dispose());
      ed?.dispose();
      edRef.current = null;
      shownRef.current = null;
    };
  }, [groupId]);

  // Show the group's active file.
  useEffect(() => {
    const ed = edRef.current;
    if (!ready || !ed) return;
    let cancelled = false;
    const prev = shownRef.current;
    if (prev && prev !== path) saveViewState(prev, ed.saveViewState());
    if (!path) {
      ed.setModel(null);
      shownRef.current = null;
      return;
    }
    if (prev === path && ed.getModel() && ed.getModel() === getDoc(path)?.model) return;
    openDoc(path)
      .then((d) => {
        if (cancelled) return;
        touchDoc(path);
        ed.setModel(d.model);
        shownRef.current = path;
        const vs = takeViewState(path);
        if (vs) ed.restoreViewState(vs);
        else {
          const cheap = takeRestoredView(path);
          if (cheap) {
            ed.setPosition({ lineNumber: cheap.line, column: cheap.column });
            ed.setScrollTop(cheap.top);
          }
        }
        const rv = EditorService.takePendingReveal(path);
        if (rv) {
          ed.setPosition({ lineNumber: rv.line, column: rv.column });
          ed.revealLineInCenter(rv.line);
        }
        ed.layout();
        if (useGroups.getState().focused === groupId) ed.focus();
        publishCaret(ed);
      })
      .catch((err: unknown) => {
        notify({ kind: 'error', title: 'Cannot show file', message: err instanceof Error ? err.message : String(err) });
        if (path) groupsActions.closeTab(groupId, path);
      });
    return () => {
      cancelled = true;
    };
  }, [path, ready, groupId, doc === undefined]);

  // Live settings + per-model context (Persian alignment mode, large-file mode, read-only).
  useEffect(() => {
    const ed = edRef.current;
    if (!ready || !ed) return;
    applyToEditor(ed, settings, { persian: !!doc?.persian, large: doc?.large ?? 'normal', readOnly: !!doc?.readOnly });
  }, [ready, settings, doc?.persian, doc?.large, doc?.readOnly]);

  useEffect(() => {
    const monaco = getMonaco();
    if (!ready || !monaco) return;
    defineThemes(monaco);
    monaco.editor.setTheme(themeForApp(theme));
  }, [ready, theme, colorScheme, overridesVersion]);

  useEffect(() => {
    const ed = edRef.current;
    const monaco = getMonaco();
    if (!ready || !ed || !monaco || !settings.showZwnj) return;
    const d = attachZwnjMarkers(ed, monaco);
    return () => d.dispose();
  }, [ready, settings.showZwnj]);

  return (
    <div
      ref={hostRef}
      className={`kk-monaco${settings.bidiMode === 'ltr-isolate' ? ' kk-bidi-isolate' : ''}`}
      style={{ visibility: path ? 'visible' : 'hidden' }}
      data-group={groupId}
    />
  );
}

function buildInitialOptions(s: EditorSettings): editor.IStandaloneEditorConstructionOptions {
  return buildEditorOptions(s, { persian: false, large: 'normal', readOnly: false });
}

function publishCaret(ed: editor.IStandaloneCodeEditor): void {
  const pos = ed.getPosition();
  const sel = ed.getSelection();
  const model = ed.getModel();
  if (!pos || !sel || !model) return;
  const empty = sel.isEmpty();
  useCaret.setState({
    line: pos.lineNumber,
    column: pos.column,
    selChars: empty ? 0 : model.getValueLengthInRange(sel),
    selLines: empty ? 0 : sel.endLineNumber - sel.startLineNumber + 1,
    hasModel: true,
  });
}
