import { create } from 'zustand';

/**
 * The document that floating UI (menus, tooltips, dialogs, toasts) renders into. It follows the focused window:
 * the main window, or a child window such as Settings, which shares this JS context.
 */
export const useOverlayDoc = create<{ doc: Document }>(() => ({ doc: typeof document === 'undefined' ? (null as unknown as Document) : document }));

export const overlayDoc = (): Document => useOverlayDoc.getState().doc ?? document;

/** `instanceof HTMLElement` is false for nodes of another window, so test the node type instead. */
export const isElement = (t: unknown): t is HTMLElement => !!t && (t as Node).nodeType === 1;
