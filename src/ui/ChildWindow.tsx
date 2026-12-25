import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SpriteSheet } from './icons/FileIcon';
import { useOverlayDoc } from './overlayDoc';

export interface ChildWindowHandle {
  maximized: boolean;
  minimize(): void;
  toggleMaximize(): void;
  startDragging(): void;
}

interface Props {
  name: string;
  title: string;
  width: number;
  height: number;
  /** Changing this brings an already open window to the front. */
  focusKey?: unknown;
  /** The user asked the OS to close the window, or it disappeared. */
  onClose(): void;
  /** Native window flavour: `'dialog'` (Settings) or `'tool'` (floating tool window, smaller minimum size). */
  kind?: 'dialog' | 'tool';
  /** The window was resized by the user (not reported while maximized). */
  onResize?(width: number, height: number): void;
  /** Called with the child's DOM window once it is usable; the returned function undoes the wiring. */
  onWindow?(win: Window): () => void;
  /** The native window could not be created. */
  onFail(): void;
  children(handle: ChildWindowHandle): ReactNode;
}

type TauriWin = import('@tauri-apps/api/window').Window;

/** Keeps the child's <head> styles and root attributes identical to the main window (themes, lazy CSS chunks). */
function mirrorDocument(target: Document): () => void {
  const clones = new Map<Element, Element>();
  const syncStyles = (): void => {
    const sources = Array.from(document.head.querySelectorAll('style, link[rel="stylesheet"]'));
    for (const [src, clone] of clones) if (!sources.includes(src)) { clone.remove(); clones.delete(src); }
    for (const src of sources) {
      let clone = clones.get(src);
      if (!clone) {
        clone = target.importNode(src, true);
        if (src.tagName === 'LINK') (clone as HTMLLinkElement).href = (src as HTMLLinkElement).href;
        clones.set(src, clone);
        target.head.appendChild(clone);
      } else if (src.tagName === 'STYLE' && clone.textContent !== src.textContent) {
        clone.textContent = src.textContent;
      }
    }
  };
  const syncAttrs = (): void => {
    const from = document.documentElement;
    const to = target.documentElement;
    for (const a of Array.from(to.attributes)) if (!from.hasAttribute(a.name)) to.removeAttribute(a.name);
    for (const a of Array.from(from.attributes)) to.setAttribute(a.name, a.value);
    // The child has its own maximized state.
    delete to.dataset.maximized;
  };
  syncStyles();
  syncAttrs();
  const head = new MutationObserver(syncStyles);
  head.observe(document.head, { childList: true, subtree: true, characterData: true });
  const attrs = new MutationObserver(() => {
    const max = target.documentElement.dataset.maximized;
    syncAttrs();
    if (max) target.documentElement.dataset.maximized = max;
  });
  attrs.observe(document.documentElement, { attributes: true });
  return () => { head.disconnect(); attrs.disconnect(); };
}

/** Browser behaviour that must not happen in an app window (reload would blank it). */
function lockDown(win: Window): void {
  win.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && ['r', 'p', 'u', '+', '=', '-', '0'].includes(k))) e.preventDefault();
  });
  win.addEventListener('contextmenu', (e) => e.preventDefault());
  win.addEventListener('dragover', (e) => e.preventDefault());
  win.addEventListener('drop', (e) => e.preventDefault());
}

/**
 * A real, separate native window whose content is rendered by THIS React tree (window.open + portal),
 * so it shares every store and service with the main window. Rust creates the window (see `window.rs`).
 */
export function ChildWindow({ name, title, width, height, kind = 'dialog', focusKey, onClose, onFail, onResize, onWindow, children }: Props) {
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [maximized, setMaximized] = useState(false);
  const native = useRef<TauriWin | null>(null);
  const callbacks = useRef({ onClose, onFail, onResize, onWindow });
  callbacks.current = { onClose, onFail, onResize, onWindow };
  const popup = useRef<Window | null>(null);
  // Only the size at opening matters: resizing must not recreate the window.
  const initial = useRef({ width, height });
  const titleRef = useRef(title);
  titleRef.current = title;

  useEffect(() => {
    let disposed = false;
    let child: Window | null = null;
    const offs: (() => void)[] = [];
    let timer: ReturnType<typeof setTimeout>;

    const attach = async (win: Window): Promise<void> => {
      const doc = win.document;
      doc.title = titleRef.current;
      offs.push(mirrorDocument(doc));
      lockDown(win);
      const root = doc.createElement('div');
      root.id = 'root';
      doc.body.appendChild(root);

      const focusChild = (): void => useOverlayDoc.setState({ doc });
      const focusMain = (): void => useOverlayDoc.setState({ doc: document });
      win.addEventListener('focus', focusChild);
      window.addEventListener('focus', focusMain);
      offs.push(() => {
        win.removeEventListener('focus', focusChild);
        window.removeEventListener('focus', focusMain);
        // Another child window may own the floating UI by now.
        if (useOverlayDoc.getState().doc === doc) focusMain();
      });
      focusChild();
      setMount(root);
      const unwire = callbacks.current.onWindow?.(win);
      if (unwire) offs.push(unwire);
      const resized = (): void => {
        if (!doc.documentElement.dataset.maximized && win.innerWidth > 0) callbacks.current.onResize?.(win.innerWidth, win.innerHeight);
      };
      win.addEventListener('resize', resized);
      offs.push(() => win.removeEventListener('resize', resized));
      // Browser mode has no native window handle: the popup is all there is.
      if (!('__TAURI_INTERNALS__' in window)) return;

      const { getAllWindows } = await import('@tauri-apps/api/window');
      // Labels are `<name>-<serial>`; `git` must not match `git-log-3`.
      const serial = (l: string): number => (l.startsWith(`${name}-`) && /^\d+$/.test(l.slice(name.length + 1)) ? Number(l.slice(name.length + 1)) : -1);
      const found = (await getAllWindows()).filter((w) => serial(w.label) >= 0).sort((a, b) => serial(b.label) - serial(a.label))[0];
      if (!found || disposed) return;
      native.current = found;
      // `listen` is async: if the component unmounted meanwhile, cleanup already ran and we must unlisten here.
      const keep = (off: () => void): void => { if (disposed) off(); else offs.push(off); };
      keep(await found.onCloseRequested((e) => { e.preventDefault(); callbacks.current.onClose(); }));
      keep(await found.onResized(() => {
        void found.isMaximized().then((m) => {
          if (disposed) return;
          setMaximized(m);
          if (m) doc.documentElement.dataset.maximized = 'true';
          else delete doc.documentElement.dataset.maximized;
        });
      }));
      await found.setTitle(titleRef.current);
      await found.show();
      await found.setFocus();
    };

    // Deferred so that React StrictMode's mount/unmount/mount opens only one window.
    timer = setTimeout(() => {
      // The fragment tells `window.rs` which label and size limits to use.
      const url = kind === 'tool' ? `about:blank#${name}` : 'about:blank';
      child = window.open(url, name, `popup,width=${initial.current.width},height=${initial.current.height}`);
      popup.current = child;
      if (!child) { callbacks.current.onFail(); return; }
      let tries = 0;
      const wait = (): void => {
        if (disposed || !child) return;
        if (child.document?.body && child.document.readyState === 'complete') {
          void attach(child).catch((e) => { console.error('[child-window]', e); callbacks.current.onFail(); });
        } else if (++tries < 100) timer = setTimeout(wait, 20);
        else callbacks.current.onFail();
      };
      timer = setTimeout(wait, 30);
    }, 0);

    const alive = setInterval(() => { if (child?.closed) callbacks.current.onClose(); }, 500);

    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(alive);
      offs.forEach((off) => off());
      const w = native.current;
      native.current = null;
      if (w) void w.destroy();
      else child?.close();
    };
  }, [name, kind]);

  useEffect(() => {
    if (native.current) void native.current.unminimize().then(() => native.current?.setFocus());
    else popup.current?.focus();
  }, [focusKey]);

  if (!mount) return null;
  const handle: ChildWindowHandle = {
    maximized,
    minimize: () => void native.current?.minimize(),
    toggleMaximize: () => void native.current?.toggleMaximize(),
    startDragging: () => void native.current?.startDragging(),
  };
  return createPortal(<><SpriteSheet />{children(handle)}</>, mount);
}
