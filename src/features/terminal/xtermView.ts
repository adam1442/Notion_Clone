import { registerCacheDropper } from '@/features/resources/resourceActions';
import type { ITerminalOptions, ITheme, Terminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import type { SearchAddon } from '@xterm/addon-search';
import { platform } from '@/app/services';
import { overlayDoc } from '@/ui/overlayDoc';
import { findLinks } from '../run/logLinks';
import { openLogLink } from '../run/openLink';
import { getSetting } from '../dotnet/toolSettings';
import { getSetting as getCentralSetting } from '@/features/settings/api';
import { attachSink, onTerminalClose, terminals, useTerminals } from './terminalStore';

/** Everything xterm is loaded lazily (dynamic import) the first time the Terminal window opens. */
export interface XtermLib {
  Terminal: typeof import('@xterm/xterm').Terminal;
  FitAddon: typeof import('@xterm/addon-fit').FitAddon;
  SearchAddon: typeof import('@xterm/addon-search').SearchAddon;
  WebLinksAddon: typeof import('@xterm/addon-web-links').WebLinksAddon;
  Unicode11Addon: typeof import('@xterm/addon-unicode11').Unicode11Addon;
}

let libPromise: Promise<XtermLib> | null = null;
export function loadXterm(): Promise<XtermLib> {
  libPromise ??= (async () => {
    const [x, fit, search, links, uni] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit'), import('@xterm/addon-search'), import('@xterm/addon-web-links'), import('@xterm/addon-unicode11'), import('@xterm/xterm/css/xterm.css')]);
    return { Terminal: x.Terminal, FitAddon: fit.FitAddon, SearchAddon: search.SearchAddon, WebLinksAddon: links.WebLinksAddon, Unicode11Addon: uni.Unicode11Addon };
  })();
  return libPromise;
}

/** ANSI palette and colours come from the CSS tokens (Islands dark/light), read at creation / on theme change. */
export function themeFromTokens(): ITheme {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, fb: string): string => cs.getPropertyValue(n).trim() || fb;
  const pal = Array.from({ length: 16 }, (_, i) => v(`--kc-ansi-${i}`, '#888'));
  return {
    background: v('--bg-tool', '#1e1f22'), foreground: v('--text', '#dfe1e5'), cursor: v('--accent', '#548af7'), cursorAccent: v('--bg-tool', '#1e1f22'),
    selectionBackground: v('--selection', '#2e436e'), selectionInactiveBackground: v('--selection-inactive', '#3a3d41'),
    black: pal[0], red: pal[1], green: pal[2], yellow: pal[3], blue: pal[4], magenta: pal[5], cyan: pal[6], white: pal[7],
    brightBlack: pal[8], brightRed: pal[9], brightGreen: pal[10], brightYellow: pal[11], brightBlue: pal[12], brightMagenta: pal[13], brightCyan: pal[14], brightWhite: pal[15],
  };
}

export interface LiveTerminal {
  id: string;
  term: Terminal;
  fit: FitAddon;
  search: SearchAddon;
  /** Persistent element xterm renders into; moved between containers, never recreated while alive. */
  el: HTMLDivElement;
  opened: boolean;
  /** Document the terminal is currently bound to. */
  doc?: Document;
  /** WebGL renderer, when attached (released for hidden terminals by Free Memory). */
  gl?: { dispose(): void };
  dispose(): void;
}

const live = new Map<string, LiveTerminal>();
/** Plain-text snapshot used when a terminal's xterm instance was disposed (detached) and is re-created. */
const snapshots = new Map<string, string>();

export const getLive = (id: string): LiveTerminal | undefined => live.get(id);
export const liveCount = (): number => live.size;

/** User font stack first, then the app monospace font (bundled JetBrains Mono / Vazirmatn fallback) and `monospace`. */
export function terminalFontFamily(): string {
  const mono = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim() || 'monospace';
  const user = (getSetting<string>('terminal.fontFamily') ?? '').trim();
  return user ? `${user}, ${mono}, monospace` : mono;
}

const terminalFontWeight = (): 'normal' | '500' | 'bold' => {
  const w = getSetting<string>('terminal.fontWeight');
  return w === '500' || w === 'bold' ? w : 'normal';
};

export function baseOptions(): ITerminalOptions {
  return {
    allowProposedApi: true,
    scrollback: getSetting<number>('terminal.scrollback'),
    fontSize: getSetting<number>('terminal.fontSize'),
    fontFamily: terminalFontFamily(),
    lineHeight: getSetting<number>('terminal.lineHeight') || 1,
    fontWeight: terminalFontWeight(),
    cursorStyle: getSetting<'block' | 'bar' | 'underline'>('terminal.cursorStyle') || 'block',
    cursorBlink: getSetting<boolean>('terminal.cursorBlink') !== false,
    theme: themeFromTokens(),
    convertEol: false,
    macOptionIsMeta: true,
    rightClickSelectsWord: false,
  };
}

export async function copySelection(term: Terminal): Promise<boolean> {
  const sel = term.getSelection();
  if (!sel) return false;
  try {
    await (overlayDoc().defaultView ?? window).navigator.clipboard.writeText(sel);
  } catch { /* clipboard blocked */ }
  return true;
}

export async function pasteInto(term: Terminal): Promise<void> {
  try {
    const t = await (overlayDoc().defaultView ?? window).navigator.clipboard.readText();
    if (t) term.paste(t);
  } catch { /* clipboard blocked */ }
}

export async function createLive(id: string): Promise<LiveTerminal> {
  const existing = live.get(id);
  if (existing) return existing;
  const lib = await loadXterm();
  // Another mount may have created it while the library was loading.
  const raced = live.get(id);
  if (raced) return raced;
  const term = new lib.Terminal(baseOptions());
  const fit = new lib.FitAddon();
  const search = new lib.SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new lib.Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.loadAddon(new lib.WebLinksAddon((_e, uri) => void platform().system.openExternal(uri)));
  const el = document.createElement('div');
  el.style.height = '100%';
  const tab = (): { cwd: string } | undefined => useTerminals.getState().tabs.find((t) => t.id === id);

  // File links (path:line:col, path(line,col), file:///) — URLs are handled by the web-links addon.
  const linkDisp = term.registerLinkProvider({
    provideLinks(y, cb) {
      const line = term.buffer.active.getLine(y - 1)?.translateToString(true) ?? '';
      const links = findLinks(line).filter((l) => l.kind === 'file');
      cb(links.length ? links.map((l) => ({ range: { start: { x: l.start + 1, y }, end: { x: l.end, y } }, text: l.text, activate: () => void openLogLink(l, tab()?.cwd) })) : undefined);
    },
  });

  // GPU renderer only when explicitly enabled (DOM renderer is the default: far less GPU memory, no driver issues on old iGPUs).
  const gpu = getSetting<boolean>('terminal.gpuAcceleration');

  term.attachCustomKeyEventHandler((ev) => {
    if (ev.type !== 'keydown') return true;
    const k = ev.key.toLowerCase();
    if (ev.ctrlKey && ev.shiftKey && k === 'c') {
      void copySelection(term);
      return false;
    }
    if (ev.ctrlKey && ev.shiftKey && k === 'v') {
      void pasteInto(term);
      return false;
    }
    if (ev.ctrlKey && !ev.shiftKey && !ev.altKey && k === 'c' && term.hasSelection()) {
      void copySelection(term).then(() => term.clearSelection());
      return false; // copy when there is a selection, otherwise Ctrl+C passes through as SIGINT
    }
    return true;
  });
  const d1 = term.onData((d) => terminals.write(id, d));
  const d2 = term.onResize(({ cols, rows }) => terminals.resize(id, cols, rows));
  const d3 = term.onSelectionChange(() => {
    if (getSetting<boolean>('terminal.copyOnSelect') && term.hasSelection()) void copySelection(term);
  });
  const snap = snapshots.get(id);
  if (snap) {
    term.write(`${snap}\r\n\u001b[2m— restored from detached buffer (colours are not preserved) —\u001b[0m\r\n`);
    snapshots.delete(id);
  }
  const detachSink = attachSink(id, (data) => term.write(data));
  const lt: LiveTerminal = {
    id, term, fit, search, el, opened: false,
    dispose() {
      // Snapshot visible+scrollback text so a re-created view shows history.
      const b = term.buffer.active;
      const lines: string[] = [];
      for (let i = 0; i < b.length; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '');
      while (lines.length && !lines[lines.length - 1]) lines.pop();
      snapshots.set(id, lines.join('\r\n'));
      detachSink();
      [d1, d2, d3, linkDisp].forEach((d) => d.dispose());
      term.dispose();
      el.remove();
      live.delete(id);
    },
  };
  live.set(id, lt);
  void gpu; // WebGL is attached after open() in `openLive`.
  return lt;
}

/** First attach: `open()` the terminal into its persistent element, optionally enabling WebGL. */
export async function openLive(lt: LiveTerminal): Promise<void> {
  const doc = lt.el.ownerDocument;
  if (lt.opened) {
    if (lt.doc === doc) return;
    // Moved between the main and a floating window: xterm re-binds to the new window; a WebGL context is rebuilt.
    lt.term.open(lt.el);
    lt.gl?.dispose();
    lt.gl = undefined;
  } else {
    lt.opened = true;
    lt.term.open(lt.el);
  }
  lt.doc = doc;
  if (getSetting<boolean>('terminal.gpuAcceleration')) {
    try {
      const { WebglAddon } = await import('@xterm/addon-webgl');
      const gl = new WebglAddon();
      gl.onContextLoss(() => gl.dispose());
      lt.term.loadAddon(gl);
      lt.gl = gl;
    } catch {
      /* falls back to the DOM renderer */
    }
  }
}

/**
 * Free Memory / idle sweep for terminals that are not on screen: trims scrollback to `memory.hiddenScrollback`
 * (shrinking the xterm option trims the buffer; the normal value is restored right away) and releases WebGL contexts.
 */
export function trimHiddenTerminals(): number {
  const keep = Math.max(0, getCentralSetting<number>('memory.hiddenScrollback'));
  const normal = getSetting<number>('terminal.scrollback');
  let released = 0;
  for (const l of live.values()) {
    if (l.el.offsetParent !== null) continue;
    const before = l.term.buffer.active.length;
    if (before > keep + l.term.rows) {
      l.term.options.scrollback = keep;
      l.term.options.scrollback = normal;
      released += (before - l.term.buffer.active.length) * l.term.cols * 12;
    }
    if (l.gl) { l.gl.dispose(); l.gl = undefined; released += 2_000_000; }
  }
  return released;
}
registerCacheDropper('terminal', trimHiddenTerminals);

export function applyThemeToAll(): void {
  const theme = themeFromTokens();
  for (const l of live.values()) l.term.options.theme = theme;
}

export function applyOptionsToAll(): void {
  for (const l of live.values()) {
    l.term.options.scrollback = getSetting<number>('terminal.scrollback');
    l.term.options.fontSize = getSetting<number>('terminal.fontSize');
    l.term.options.fontFamily = terminalFontFamily();
    l.term.options.lineHeight = getSetting<number>('terminal.lineHeight') || 1;
    l.term.options.fontWeight = terminalFontWeight();
    l.term.options.cursorStyle = getSetting<'block' | 'bar' | 'underline'>('terminal.cursorStyle') || 'block';
    l.term.options.cursorBlink = getSetting<boolean>('terminal.cursorBlink') !== false;
    try { if (l.el.clientWidth > 0) l.fit.fit(); } catch { /* not attached */ }
  }
}

/** Disposes every live xterm instance (PTYs keep running; output is buffered and replayed on re-attach). */
export function disposeAllLive(): void {
  for (const l of [...live.values()]) l.dispose();
}

export function disposeLive(id: string): void {
  live.get(id)?.dispose();
  snapshots.delete(id);
}
// Tabs can also be closed outside the Terminal panel (Services window).
onTerminalClose(disposeLive);
