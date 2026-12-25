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
export function ChildWindow({ name, title, width, height, focusKey, onClose, onFail, children }: Props) {
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [maximized, setMaximized] = useState(false);
  const native = useRef<TauriWin | null>(null);
  const callbacks = useRef({ onClose, onFail });
  callbacks.current = { onClose, onFail };

  useEffect(() => {
    let disposed = false;
    let child: Window | null = null;
    const offs: (() => void)[] = [];
    let timer: ReturnType<typeof setTimeout>;

    const attach = async (win: Window): Promise<void> => {
      const doc = win.document;
      doc.title = title;
      offs.push(mirrorDocument(doc));
      lockDown(win);
      const root = doc.createElement('div');
      root.id = 'root';
      doc.body.appendChild(root);

      const focusChild = (): void => useOverlayDoc.setState({ doc });
      const focusMain = (): void => useOverlayDoc.setState({ doc: document });
      win.addEventListener('focus', focusChild);
      window.addEventListener('focus', focusMain);
      offs.push(() => { win.removeEventListener('focus', focusChild); window.removeEventListener('focus', focusMain); focusMain(); });
      focusChild();
      setMount(root);

      const { getAllWindows } = await import('@tauri-apps/api/window');
      const serial = (l: string): number => Number(l.slice(name.length + 1));
      const found = (await getAllWindows()).filter((w) => w.label.startsWith(`${name}-`)).sort((a, b) => serial(b.label) - serial(a.label))[0];
      if (!found || disposed) return;
      native.current = found;
      offs.push(await found.onCloseRequested((e) => { e.preventDefault(); callbacks.current.onClose(); }));
      offs.push(await found.onResized(() => {
        void found.isMaximized().then((m) => {
          if (disposed) return;
          setMaximized(m);
          if (m) doc.documentElement.dataset.maximized = 'true';
          else delete doc.documentElement.dataset.maximized;
        });
      }));
      await found.show();
      await found.setFocus();
    };

    // Deferred so that React StrictMode's mount/unmount/mount opens only one window.
    timer = setTimeout(() => {
      child = window.open('about:blank', name, `width=${width},height=${height}`);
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
  }, [name, title, width, height]);

  useEffect(() => {
    void native.current?.unminimize().then(() => native.current?.setFocus());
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
