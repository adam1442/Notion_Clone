import type { editor } from 'monaco-editor';
import { useEffect, useRef } from 'react';
import { uid } from '@/core/ids';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { themeForApp } from '@/features/editor/monaco/themes';
import { basename } from '@/platform/path';
import { useSettings } from '@/state/settings.store';

interface Props {
  value: string;
  path: string;
  readOnly?: boolean;
  /** Called on every edit (editable instances only). */
  onChange?(v: string): void;
  /** Replaces the whole text when this changes (used by “Take Yours/Theirs”). */
  version?: number;
}

/** Small standalone Monaco editor on a temporary model (merge panes). */
export function MiniEditor({ value, path, readOnly, onChange, version = 0 }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const model = useRef<editor.ITextModel | null>(null);
  const cb = useRef(onChange);
  cb.current = onChange;
  const initial = useRef(value);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void loadMonaco().then((monaco) => {
      if (disposed || !host.current) return;
      monaco.editor.setTheme(themeForApp(useSettings.getState().theme));
      const m = monaco.editor.createModel(initial.current, undefined, monaco.Uri.from({ scheme: 'kekenik-merge', path: `/${uid('m')}/${basename(path) || 'file'}` }));
      const ed = monaco.editor.create(host.current, { model: m, readOnly, automaticLayout: true, minimap: { enabled: false }, scrollBeyondLastLine: false, fontSize: 13, lineNumbers: 'on' });
      const sub = m.onDidChangeContent(() => cb.current?.(m.getValue()));
      model.current = m;
      cleanup = () => {
        sub.dispose();
        ed.dispose();
        m.dispose();
        model.current = null;
      };
    });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [path, readOnly]);

  useEffect(() => {
    if (version > 0 && model.current && model.current.getValue() !== value) model.current.setValue(value);
  }, [version, value]);

  return <div ref={host} className="git-mini-editor" />;
}
