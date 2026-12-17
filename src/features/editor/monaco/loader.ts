import EditorWorker from './editorWorker.ts?worker&inline';
import type * as Monaco from 'monaco-editor';

/**
 * The ONLY place that imports Monaco at runtime. Everything else goes through `EditorService`
 * (documented exceptions: agent 3 LSP adapter and agent 6 diff editor use `loadMonaco()` / `getMonaco()`).
 *
 * - Dynamic `import()` so the shell paints before Monaco is parsed.
 * - Slim core (`./core`) instead of `monaco-editor` (which drags in every language + 4 workers).
 * - A single worker: `editor.worker` (diff/word/link computations). Bundled through `new Worker(new URL(...))` (Next.js host, D1/D38).
 */
export type MonacoNS = typeof Monaco;

interface MonacoEnv {
  MonacoEnvironment?: { getWorker(workerId: string, label: string): Worker };
}

let instance: MonacoNS | null = null;
let loading: Promise<MonacoNS> | null = null;

export function getMonaco(): MonacoNS | null {
  return instance;
}

export function loadMonaco(): Promise<MonacoNS> {
  loading ??= (async () => {
    (self as unknown as MonacoEnv).MonacoEnvironment = {
      getWorker: () => new EditorWorker(),
    };
    await import('./core');
    const monaco = (await import('monaco-editor/editor/editor.api.js')) as MonacoNS;
    // Dynamic: these modules import Monaco statically (language definitions) and must stay in the lazy chunk.
    const [{ registerLanguages }, { defineThemes }] = await Promise.all([import('../languages/registerLanguages'), import('./themes')]);
    registerLanguages(monaco);
    defineThemes(monaco);
    instance = monaco;
    return monaco;
  })();
  return loading;
}
