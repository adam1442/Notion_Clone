import type { editor } from 'monaco-editor';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { uid } from '@/core/ids';
import { basename } from '@/platform/path';
import { useSettings } from '@/state/settings.store';
import { pinHoverDelegateFactory } from '../monaco/hoverPin';
import { loadMonaco } from '../monaco/loader';
import { themeForApp } from '../monaco/themes';
import { openDoc, releaseDoc } from '../service/documents';
import type { DiffSide } from '../service/diffStore';
import { saveDoc } from '../service/saveService';

export interface DiffApi {
  next(): void;
  prev(): void;
}

interface Props {
  left: DiffSide;
  right: DiffSide;
  sideBySide: boolean;
  ignoreWhitespace: boolean;
  apiRef?: Ref<DiffApi>;
}

/** Monaco diff editor on temporary models (revisions are read-only; a working-tree side shares the real document). */
export function DiffView({ left, right, sideBySide, ignoreWhitespace, apiRef }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const ed = useRef<editor.IStandaloneDiffEditor | null>(null);
  const initial = useRef({ sideBySide, ignoreWhitespace });
  initial.current = { sideBySide, ignoreWhitespace };

  useImperativeHandle(apiRef, () => ({ next: () => ed.current?.goToDiff('next'), prev: () => ed.current?.goToDiff('previous') }), []);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void (async () => {
      const monaco = await loadMonaco();
      if (disposed || !host.current) return;
      monaco.editor.setTheme(themeForApp(useSettings.getState().theme));
      const d = monaco.editor.createDiffEditor(host.current, {
        automaticLayout: true, renderSideBySide: initial.current.sideBySide, ignoreTrimWhitespace: initial.current.ignoreWhitespace, originalEditable: false,
        readOnly: !right.workingPath, minimap: { enabled: false }, scrollBeyondLastLine: false, renderOverviewRuler: true, fontSize: 13, enableSplitViewResizing: true,
        useInlineViewWhenSpaceIsLimited: false, hideUnchangedRegions: { enabled: false },
      });
      pinHoverDelegateFactory(monaco);
      const stamp = uid('d');
      const mk = (s: DiffSide, tag: string): editor.ITextModel => monaco.editor.createModel(s.text, undefined, monaco.Uri.from({ scheme: 'kekenik-diff', path: `/${stamp}/${tag}/${basename(s.path) || 'file'}` }));
      const lm = mk(left, 'l');
      let rm: editor.ITextModel;
      const working = right.workingPath;
      if (working) rm = (await openDoc(working)).model;
      else rm = mk(right, 'r');
      if (disposed) {
        d.dispose();
        lm.dispose();
        if (working) releaseDoc(working);
        else rm.dispose();
        return;
      }
      d.setModel({ original: lm, modified: rm });
      if (working) d.getModifiedEditor().addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void saveDoc(working));
      ed.current = d;
      cleanup = () => {
        ed.current = null;
        d.setModel(null);
        d.dispose();
        lm.dispose();
        if (working) releaseDoc(working);
        else rm.dispose();
      };
    })();
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [left, right]);

  useEffect(() => {
    ed.current?.updateOptions({ renderSideBySide: sideBySide, ignoreTrimWhitespace: ignoreWhitespace });
  }, [sideBySide, ignoreWhitespace]);

  return (
    <div className="kk-diff-view">
      <div className="kk-diff-labels"><span>{left.label}</span><span>{right.label}{right.workingPath ? ' (editable)' : ''}</span></div>
      <div ref={host} className="kk-diff-host" />
    </div>
  );
}
