/**
 * Desktop-only glue between the Tauri window and the app. Loaded with a dynamic import from
 * `app/bootstrap.ts` ONLY when `window.__TAURI_INTERNALS__` exists.
 *
 * Responsibilities: CLI/second-instance open-path forwarding, native file drops, focus -> blur
 * bridging (autosave-on-blur), native window title + background, unsaved-changes close guard,
 * production shortcut lockdown, and the "frontend ready" handshake that shows the window.
 */
import { APP_NAME } from '@/app/brand';
import { platformReady } from '@/app/services';
import { getSetting } from '@/features/settings/api';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { useGroups } from '@/features/editor/service/groupsStore';
import { basename } from '../path';
import { invoke, loadEvent } from './core';
import { loadWindowApi } from './window';

type Off = () => void;
const fwd = (p: string): string => p.replaceAll('\\', '/');

// ------------------------------------------------------------------------------------------
// CLI / second instance: `app://open-path`
// ------------------------------------------------------------------------------------------
async function installOpenPath(): Promise<Off> {
  const { openFromArgs } = await import('@/features/project/workspaceOpen');
  const { listen } = await loadEvent();
  let batch: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const off = await listen<string>('app://open-path', (e) => {
    batch.push(fwd(e.payload));
    clearTimeout(timer);
    // Several paths can arrive together; openFromArgs() opens the first one.
    timer = setTimeout(() => {
      const paths = batch;
      batch = [];
      void openFromArgs(paths);
    }, 80);
  });
  return () => {
    clearTimeout(timer);
    off();
  };
}

// ------------------------------------------------------------------------------------------
// Native file drop (real paths). Replaces the browser `File.path` handler, which WebView2 lacks.
// ------------------------------------------------------------------------------------------
let overlay: HTMLDivElement | undefined;
function showOverlay(text: string | null): void {
  if (text === null) {
    overlay?.remove();
    overlay = undefined;
    return;
  }
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'kk-drop-overlay';
    document.body.appendChild(overlay);
  }
  overlay.textContent = text;
}

async function handleDrop(paths: string[]): Promise<void> {
  const p = await platformReady;
  const { openWorkspace } = await import('@/features/project/workspaceOpen');
  const stats = await Promise.all(paths.map((x) => p.fs.stat(x).catch(() => null)));
  const items = paths.map((path, i) => ({ path, stat: stats[i] })).filter((x) => x.stat);
  if (items.length === 0) return;
  const isWorkspaceLike = (x: { path: string; stat: { kind: string } | null }): boolean => x.stat?.kind === 'dir' || /\.(sln|slnx|csproj|fsproj|vbproj)$/i.test(x.path);
  if (useWorkspace.getState().kind === 'none') {
    await openWorkspace(items[0].path); // Welcome: anything can be opened
    return;
  }
  // Explorer / Editor: files open as tabs, a folder or solution switches the workspace.
  const files = items.filter((x) => !isWorkspaceLike(x) && x.stat?.kind === 'file').slice(0, 20);
  if (files.length > 0) {
    const { EditorService } = await import('@/features/editor/service/EditorService');
    for (const f of files) await EditorService.openFile(f.path);
    return;
  }
  const target = items.find(isWorkspaceLike);
  if (target) await openWorkspace(target.path);
}

async function installDragDrop(): Promise<Off> {
  const { getCurrentWebview } = await import('@tauri-apps/api/webview');
  return getCurrentWebview().onDragDropEvent((ev) => {
    const d = ev.payload;
    if (d.type === 'enter' || d.type === 'over') {
      showOverlay(useWorkspace.getState().kind === 'none' ? 'Drop a folder, solution or project to open it' : 'Drop files to open them, or a folder / solution to switch project');
    } else if (d.type === 'leave') {
      showOverlay(null);
    } else if (d.type === 'drop') {
      showOverlay(null);
      void handleDrop(d.paths.map(fwd)).catch((e) => console.error('[native-shell] drop failed', e));
    }
  });
}

// ------------------------------------------------------------------------------------------
// Focus / blur, title, background, close guard
// ------------------------------------------------------------------------------------------
async function installFocus(): Promise<Off> {
  const { getCurrentWindow } = await loadWindowApi();
  return getCurrentWindow().onFocusChanged(({ payload: focused }) => {
    if (focused) return;
    // Autosave-on-blur and popup dismissal listen to the DOM `blur`. Normally WebView2 fires it;
    // if the document still claims focus a tick later, synthesise it.
    setTimeout(() => {
      if (document.hasFocus()) window.dispatchEvent(new Event('blur'));
    }, 0);
  });
}

async function installTitle(): Promise<Off> {
  const p = await platformReady;
  let last = '';
  const update = (): void => {
    const g = useGroups.getState();
    const active = g.groups[g.focused]?.active;
    const title = [active ? basename(active) : '', useWorkspace.getState().name, APP_NAME].filter(Boolean).join(' \u2013 ');
    if (title !== last) {
      last = title;
      void p.window.setTitle(title).catch(() => undefined);
    }
  };
  update();
  const a = useWorkspace.subscribe(update);
  const b = useGroups.subscribe(update);
  return () => {
    a();
    b();
  };
}

async function installBackground(): Promise<Off> {
  const apply = (theme: string): void => void invoke<void>('window_set_background', { theme }).catch(() => undefined);
  apply(useSettings.getState().theme);
  return useSettings.subscribe((s, prev) => {
    if (s.theme !== prev.theme) apply(s.theme);
  });
}

async function installCloseGuard(): Promise<Off> {
  const { getCurrentWindow } = await loadWindowApi();
  const [{ dirtyPaths }, { confirmDialog }, { flushPersistence }] = await Promise.all([
    import('@/features/editor/service/saveService'),
    import('@/features/project/dialogs'),
    import('@/state/persist'),
  ]);
  const win = getCurrentWindow();
  // When no listener prevents it, the JS API destroys the window after the handler returns.
  return win.onCloseRequested(async (event) => {
    const dirty = dirtyPaths();
    if (getSetting<boolean>('system.confirmExit') && dirty.length > 0) {
      event.preventDefault();
      const exit = await confirmDialog({
        title: 'Unsaved changes',
        message: `${dirty.length} file${dirty.length === 1 ? ' has' : 's have'} unsaved changes. Exit and discard them?`,
        confirmLabel: 'Exit',
        cancelLabel: 'Cancel',
      });
      if (exit) {
        flushPersistence();
        await win.destroy();
      }
      return;
    }
    flushPersistence();
  });
}

// ------------------------------------------------------------------------------------------
// Production lockdown + cleanup
// ------------------------------------------------------------------------------------------
function installShortcutLockdown(): Off {
  if (!import.meta.env.PROD) return () => undefined; // keep reload/zoom while developing
  const onKey = (e: KeyboardEvent): void => {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const reload = e.key === 'F5' || (ctrl && k === 'r');
    const zoom = ctrl && (k === '+' || k === '=' || k === '-' || k === '_' || k === '0');
    const pageOnly = ctrl && (k === 'p' || k === 'u');
    if (reload || zoom || pageOnly) e.preventDefault(); // bubble phase: app hotkeys already saw the event
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

/**
 * No WebView2 (browser) context menu in application chrome. Runs in the bubble phase on `window`, i.e.
 * AFTER every React / Monaco handler: menus the app opens itself call preventDefault() first and are
 * untouched. Inputs / textareas get the app's own Cut/Copy/Paste/Select All menu (ui/menuInput.ts);
 * `.kk-native-menu` opts any element into the native WebView2 menu.
 */
function installContextMenuGuard(): Off {
  const keep = '.kk-native-menu';
  const onMenu = (e: MouseEvent): void => {
    if (e.defaultPrevented) return;
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest(keep)) return;
    if (!import.meta.env.PROD && e.shiftKey) return; // Shift+right-click: inspector access while developing
    e.preventDefault();
  };
  window.addEventListener('contextmenu', onMenu);
  return () => window.removeEventListener('contextmenu', onMenu);
}

function installCleanup(): Off {
  const onHide = (): void => {
    void invoke<void>('fs_dispose').catch(() => undefined);
    void invoke<void>('process_dispose_all').catch(() => undefined);
    void invoke<void>('pty_dispose_all').catch(() => undefined);
    void invoke<void>('lsp_dispose_all').catch(() => undefined);
    void invoke<void>('search_dispose_all').catch(() => undefined);
  };
  window.addEventListener('pagehide', onHide);
  return () => window.removeEventListener('pagehide', onHide);
}

// ------------------------------------------------------------------------------------------
// Ready handshake
// ------------------------------------------------------------------------------------------
function afterFirstPaint(): Promise<void> {
  // rAF can be throttled while the (still hidden) window has no visibility: never wait for it alone.
  const raf = new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const cap = new Promise<void>((resolve) => setTimeout(resolve, 150));
  return Promise.race([raf, cap]);
}

export async function installNativeShell(): Promise<Off> {
  const offs: Off[] = [];
  document.documentElement.dataset.native = 'true';
  const guard = async (name: string, f: () => Promise<Off> | Off): Promise<void> => {
    try {
      offs.push(await f());
    } catch (e) {
      console.error(`[native-shell] ${name} failed`, e);
    }
  };
  try {
    await guard('open-path', installOpenPath);
    await guard('drag-drop', installDragDrop);
    await guard('focus', installFocus);
    await guard('title', installTitle);
    await guard('background', installBackground);
    await guard('close-guard', installCloseGuard);
    await guard('shortcuts', installShortcutLockdown);
    await guard('context-menu', installContextMenuGuard);
    await guard('cleanup', installCleanup);
  } finally {
    await afterFirstPaint();
    await invoke<void>('app_ready').catch((e) => console.error('[native-shell] app_ready failed', e));
  }
  return () => offs.forEach((o) => o());
}
