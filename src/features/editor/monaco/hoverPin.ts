import type { MonacoNS } from './loader';

/**
 * Monaco keeps ONE process-wide hover-delegate factory (`setHoverDelegateFactory`), and every
 * standalone code editor overwrites it with the instantiation service it was built with. Inner
 * editors of a diff editor are built with the diff widget's *child* service, so after a diff view is
 * disposed the factory points at a disposed service. The delegates are cached in `Lazy` values that
 * also cache the thrown error, so the first suggest widget / toolbar tooltip afterwards fails forever
 * with "InstantiationService has been disposed".
 *
 * Creating (and immediately disposing) a normal editor re-points the factory at the global service,
 * which is never disposed. Call this right after every `createDiffEditor`.
 */
export function pinHoverDelegateFactory(monaco: MonacoNS): void {
  const host = document.createElement('div');
  const ed = monaco.editor.create(host, {
    model: null,
    minimap: { enabled: false },
    lineNumbers: 'off',
    glyphMargin: false,
    folding: false,
    renderLineHighlight: 'none',
    scrollbar: { vertical: 'hidden', horizontal: 'hidden' },
  });
  ed.dispose();
}
