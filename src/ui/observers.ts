/**
 * Observers must come from the window that owns the element: one created in the main window never fires for nodes of a
 * floating tool window, which would leave virtualized lists and the terminal unmeasured.
 */
export function observeResize(el: Element, callback: ResizeObserverCallback): ResizeObserver {
  const Observer = el.ownerDocument.defaultView?.ResizeObserver ?? ResizeObserver;
  const ro = new Observer(callback);
  ro.observe(el);
  return ro;
}
