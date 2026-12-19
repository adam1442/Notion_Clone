import { useCallback, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { getDoc } from '@/features/editor/service/documents';
import { readFileText, writeFileText } from '@/features/project/msbuildxml/io';
import { normalizeKey } from '@/platform/path';
import { notify } from '@/state/notifications.store';

export const isEditorConfigPath = (p: string | null | undefined): p is string => !!p && /(^|[\\/])\.editorconfig$/i.test(p);

/** Explicit per-file choice; absent ⇒ the `editorconfig.openInVisual` setting decides. */
export const useEcView = create<{ visual: Record<string, boolean>; set(path: string, on: boolean): void }>((set) => ({
  visual: {},
  set: (path, on) => set((s) => ({ visual: { ...s.visual, [normalizeKey(path)]: on } })),
}));

export interface EcFile {
  text: string;
  error: string | null;
  /** Serialised minimal-diff write (Local History snapshot → model edit / disk write). */
  apply(fn: (t: string) => string, label?: string): Promise<void>;
  reload(): Promise<void>;
}

/** Live text of an .editorconfig (open buffer first, otherwise disk) plus a serialised write path. */
export function useEcFile(path: string): EcFile {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef('');
  const chain = useRef<Promise<void>>(Promise.resolve());

  const reload = useCallback(async (): Promise<void> => {
    try {
      const r = await readFileText(path);
      latest.current = r.text;
      setText(r.text);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [path]);

  useEffect(() => {
    void reload();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = getDoc(path)?.model.onDidChangeContent(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 150);
    });
    return () => { clearTimeout(timer); sub?.dispose(); };
  }, [path, reload]);

  const apply = useCallback((fn: (t: string) => string, label = 'Edit .editorconfig (visual editor)'): Promise<void> => {
    chain.current = chain.current.then(async () => {
      const next = fn(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      setText(next);
      const err = await writeFileText(path, next, label);
      if (err) {
        notify({ kind: 'error', title: '.editorconfig', message: err });
        await reload();
      }
    });
    return chain.current;
  }, [path, reload]);

  return { text, error, apply, reload };
}
