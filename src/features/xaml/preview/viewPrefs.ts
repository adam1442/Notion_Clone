import { normalizeKey } from '@/platform/path';
import type { PreviewBackground } from './protocol';

/**
 * Per-file view settings of the XAML preview (W4): what a session remembers between tab switches and IDE restarts.
 * Pure TypeScript (the store is injected) so serialization, migration and the LRU cap are tested headlessly.
 */
export type ZoomMode = 'fit' | '100' | '200' | 'custom';
export type SizeMode = 'doc' | 'preset' | 'custom' | 'content';
export type ThemeOverride = 'default' | 'light' | 'dark';
export type FlowOverride = 'default' | 'ltr' | 'rtl';
export type LayoutMode = 'code' | 'split' | 'design';
export type Orientation = 'side' | 'stacked';

export interface ViewSettings {
  zoomMode: ZoomMode;
  zoom: number;
  background: PreviewBackground;
  sizeMode: SizeMode;
  presetW: number;
  presetH: number;
  customW: number;
  customH: number;
  landscape: boolean;
  dpi: number;
  showHover: boolean;
  showBounds: boolean;
  showGrid: boolean;
  showRulers: boolean;
  theme: ThemeOverride;
  flow: FlowOverride;
  /** BCP-47 tag (`en-US`, `fa-IR`) or '' for the host default. */
  culture: string;
}

export interface LayoutPrefs { mode: LayoutMode; orient: Orientation; width: number; height: number }

export interface ViewDefaults { presetW: number; presetH: number; dpi: number; background: PreviewBackground; showHover: boolean }

export const DEFAULT_LAYOUT: LayoutPrefs = { mode: 'code', orient: 'side', width: 460, height: 320 };
export const FALLBACK_DEFAULTS: ViewDefaults = { presetW: 1280, presetH: 720, dpi: 100, background: 'checker', showHover: true };
export const MAX_ENTRIES = 200;
export const PREFS_VERSION = 2;

export function defaultView(d: ViewDefaults = FALLBACK_DEFAULTS): ViewSettings {
  return {
    zoomMode: 'fit', zoom: 1, background: d.background, sizeMode: 'doc', presetW: d.presetW, presetH: d.presetH, customW: 800, customH: 600, landscape: true, dpi: d.dpi,
    showHover: d.showHover, showBounds: false, showGrid: false, showRulers: false, theme: 'default', flow: 'default', culture: '',
  };
}

const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d);
const num = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);

/** Accepts anything (old versions, hand-edited, partial): unknown fields are dropped, missing/invalid ones take the default. */
export function sanitizeView(raw: unknown, d: ViewSettings): ViewSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const culture = typeof r.culture === 'string' && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(r.culture) ? r.culture : '';
  return {
    zoomMode: oneOf(r.zoomMode, ['fit', '100', '200', 'custom'], d.zoomMode),
    zoom: num(r.zoom, 0.05, 16, d.zoom),
    background: oneOf(r.background, ['transparent', 'white', 'dark', 'checker'], d.background),
    sizeMode: oneOf(r.sizeMode, ['doc', 'preset', 'custom', 'content'], d.sizeMode),
    presetW: num(r.presetW, 16, 16384, d.presetW), presetH: num(r.presetH, 16, 16384, d.presetH),
    customW: num(r.customW, 16, 16384, d.customW), customH: num(r.customH, 16, 16384, d.customH),
    landscape: bool(r.landscape, d.landscape),
    dpi: num(r.dpi, 50, 400, d.dpi),
    showHover: bool(r.showHover, d.showHover), showBounds: bool(r.showBounds, d.showBounds), showGrid: bool(r.showGrid, d.showGrid), showRulers: bool(r.showRulers, d.showRulers),
    theme: oneOf(r.theme, ['default', 'light', 'dark'], d.theme),
    flow: oneOf(r.flow, ['default', 'ltr', 'rtl'], d.flow),
    culture,
  };
}

export function sanitizeLayout(raw: unknown): LayoutPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    mode: oneOf(r.mode, ['code', 'split', 'design'], DEFAULT_LAYOUT.mode),
    orient: oneOf(r.orient, ['side', 'stacked'], DEFAULT_LAYOUT.orient),
    width: num(r.width, 280, 1600, DEFAULT_LAYOUT.width),
    height: num(r.height, 120, 1200, DEFAULT_LAYOUT.height),
  };
}

export interface PrefsEntry { t: number; view?: Record<string, unknown>; layout?: Record<string, unknown> }
export interface PrefsFile { v: number; entries: Record<string, PrefsEntry> }

export const emptyPrefs = (): PrefsFile => ({ v: PREFS_VERSION, entries: {} });

/**
 * Reads any stored shape. v1 (never shipped, but cheap to accept): `{ [key]: view }`. Garbage → empty. Entries are validated lazily
 * (`sanitizeView` on read) so a single corrupt entry cannot break the others.
 */
export function migratePrefs(raw: unknown): PrefsFile {
  if (!raw || typeof raw !== 'object') return emptyPrefs();
  const r = raw as { v?: unknown; entries?: unknown };
  if (typeof r.v === 'number' && r.entries && typeof r.entries === 'object') {
    const out: Record<string, PrefsEntry> = {};
    for (const [k, e] of Object.entries(r.entries as Record<string, unknown>)) {
      if (!e || typeof e !== 'object') continue;
      const x = e as PrefsEntry;
      out[k] = { t: typeof x.t === 'number' ? x.t : 0, view: x.view && typeof x.view === 'object' ? x.view : undefined, layout: x.layout && typeof x.layout === 'object' ? x.layout : undefined };
    }
    return { v: PREFS_VERSION, entries: out };
  }
  const out: Record<string, PrefsEntry> = {};
  let t = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v && typeof v === 'object') out[k] = { t: ++t, view: v as Record<string, unknown> };
  return { v: PREFS_VERSION, entries: out };
}

/** Least recently used entries beyond `cap` are dropped. */
export function pruneLru(file: PrefsFile, cap = MAX_ENTRIES): void {
  const keys = Object.keys(file.entries);
  if (keys.length <= cap) return;
  keys.sort((a, b) => file.entries[a].t - file.entries[b].t);
  for (const k of keys.slice(0, keys.length - cap)) delete file.entries[k];
}

/** Workspace-relative, normalised key (`src/Views/Main.xaml`); files outside the workspace keep their absolute normalised path. */
export function relKey(path: string, root: string | undefined): string {
  const k = normalizeKey(path);
  if (!root) return k;
  const r = normalizeKey(root).replace(/\/$/, '');
  return k.startsWith(`${r}/`) ? k.slice(r.length + 1) : k;
}

export interface KV { get<T>(key: string): Promise<T | undefined>; set<T>(key: string, v: T): Promise<void> }

/** Workspace-scoped persistence with a debounced write. The timer exists only while there is something to write. */
export class ViewPrefs {
  private file: PrefsFile = emptyPrefs();
  private root: string | undefined;
  private loadedFor: string | null = null;
  private loading: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private tick = 0;

  constructor(private readonly store: KV | null, private readonly debounceMs = 600, private readonly now: () => number = Date.now) {}

  private storeKey(): string {
    return `xaml.preview.views:${this.root ? normalizeKey(this.root) : '-'}`;
  }

  /** (Re)loads for the given workspace root; a root change flushes the old file first. */
  async load(root: string | undefined): Promise<void> {
    const want = root ?? '';
    if (this.loadedFor === want) return;
    if (this.loading) await this.loading;
    if (this.loadedFor === want) return;
    this.flush();
    this.root = root;
    this.loading = (async () => {
      try {
        this.file = migratePrefs(this.store ? await this.store.get<unknown>(this.storeKey()) : undefined);
      } catch {
        this.file = emptyPrefs();
      }
      this.loadedFor = want;
    })();
    await this.loading;
    this.loading = null;
  }

  get isLoaded(): boolean {
    return this.loadedFor !== null;
  }
  get size(): number {
    return Object.keys(this.file.entries).length;
  }
  get pending(): boolean {
    return this.timer !== null;
  }
  key(path: string): string {
    return relKey(path, this.root);
  }

  getView(path: string, d: ViewSettings): ViewSettings | null {
    const e = this.file.entries[this.key(path)];
    return e?.view ? sanitizeView(e.view, d) : null;
  }
  getLayout(path: string): LayoutPrefs | null {
    const e = this.file.entries[this.key(path)];
    return e?.layout ? sanitizeLayout(e.layout) : null;
  }

  private touch(path: string): PrefsEntry {
    const k = this.key(path);
    const e = this.file.entries[k] ?? (this.file.entries[k] = { t: 0 });
    e.t = Math.max(this.now(), ++this.tick);
    return e;
  }

  setView(path: string, v: ViewSettings): void {
    this.touch(path).view = { ...v };
    this.dirty();
  }
  setLayout(path: string, l: LayoutPrefs): void {
    this.touch(path).layout = { ...l };
    this.dirty();
  }
  /** File renamed/moved: the entry follows it. */
  rename(oldPath: string, newPath: string): void {
    const a = this.key(oldPath);
    const b = this.key(newPath);
    const e = this.file.entries[a];
    if (!e || a === b) return;
    delete this.file.entries[a];
    this.file.entries[b] = { ...e, t: Math.max(this.now(), ++this.tick) };
    this.dirty();
  }
  remove(path: string): void {
    if (delete this.file.entries[this.key(path)]) this.dirty();
  }

  private dirty(): void {
    pruneLru(this.file);
    if (!this.store || this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.store || this.loadedFor === null) return;
    void this.store.set(this.storeKey(), this.file).catch(() => undefined);
  }

  /** Test helper / serialization view. */
  snapshot(): PrefsFile {
    return JSON.parse(JSON.stringify(this.file)) as PrefsFile;
  }
}
