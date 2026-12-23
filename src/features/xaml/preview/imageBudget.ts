/**
 * Memory discipline of the preview pictures (W4 / WP-B).
 *
 *  live  = an object URL is attached (the browser may hold the DECODED bitmap: estimate = pixelWidth × pixelHeight × 4)
 *  cold  = only the encoded PNG blob is kept (a few hundred KB), no URL
 *  gone  = nothing (the session must re-render when it becomes visible again)
 *
 * Only visible sessions are live; the live total is capped (default 48 MB of decoded estimate; the most recently used picture is always
 * allowed, even when it alone exceeds the cap — an 8K design surface must still be visible). Every URL is revoked on replace/evict/drop.
 */
export interface UrlApi { create(b: Blob): string; revoke(u: string): void }

export interface ImageMeta { pixelWidth: number; pixelHeight: number; scale: number; layoutWidth: number; layoutHeight: number; rootType: string }
export interface PreviewImage extends ImageMeta { url: string; blob: Blob }

export interface BudgetOptions {
  liveCapBytes?: number;
  coldCapBytes?: number;
  urlApi: UrlApi;
  /** Delay before a replaced URL is revoked (the <img> swaps first → no flicker). 0 = immediately. */
  revokeDelayMs?: number;
  /** Called whenever the picture a session shows changes because of the budget (not for `put`). */
  onChange?: (key: string, image: PreviewImage | null) => void;
}

interface Entry { meta: ImageMeta; blob: Blob; url: string | null; use: number; visible: boolean }

export const decodedBytes = (m: { pixelWidth: number; pixelHeight: number }): number => Math.max(0, m.pixelWidth) * Math.max(0, m.pixelHeight) * 4;

export class ImageBudget {
  private readonly entries = new Map<string, Entry>();
  private readonly pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private clock = 0;
  private activeKey: string | null = null;
  liveCap: number;
  coldCap: number;
  private readonly delay: number;
  private readonly api: UrlApi;
  private readonly onChange: (key: string, image: PreviewImage | null) => void;

  constructor(o: BudgetOptions) {
    this.liveCap = o.liveCapBytes ?? 48 * 1024 * 1024;
    this.coldCap = o.coldCapBytes ?? 16 * 1024 * 1024;
    this.api = o.urlApi;
    this.delay = o.revokeDelayMs ?? 1000;
    this.onChange = o.onChange ?? (() => undefined);
  }

  private view(e: Entry): PreviewImage | null {
    return e.url ? { ...e.meta, url: e.url, blob: e.blob } : null;
  }

  private revoke(url: string, later: boolean): void {
    if (!later || this.delay <= 0) return this.api.revoke(url);
    this.pending.add(url);
    this.timer ??= setTimeout(() => this.flushRevokes(), this.delay);
  }

  /** Revokes every URL waiting for its grace period now (tests, shutdown). */
  flushRevokes(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const u of this.pending) this.api.revoke(u);
    this.pending.clear();
  }

  setActive(key: string | null): void {
    this.activeKey = key;
  }

  /** Stores a fresh picture for a VISIBLE session and returns what the session should show. */
  put(key: string, blob: Blob, meta: ImageMeta, visible = true): PreviewImage | null {
    const old = this.entries.get(key);
    if (old?.url) this.revoke(old.url, true);
    const e: Entry = { meta, blob, url: visible ? this.api.create(blob) : null, use: ++this.clock, visible };
    this.entries.set(key, e);
    this.enforce(key);
    return this.view(e);
  }

  get(key: string): PreviewImage | null {
    const e = this.entries.get(key);
    return e ? this.view(e) : null;
  }
  has(key: string): boolean {
    return this.entries.has(key);
  }

  /** A session was hidden (live → cold, URL revoked at once) or shown (cold → live). Returns the picture to show, if any. */
  setVisible(key: string, visible: boolean): PreviewImage | null {
    const e = this.entries.get(key);
    if (!e) return null;
    e.visible = visible;
    if (!visible) {
      if (e.url) {
        this.revoke(e.url, false);
        e.url = null;
      }
      this.enforce(key);
      return null;
    }
    e.use = ++this.clock;
    e.url ??= this.api.create(e.blob);
    this.enforce(key);
    return this.view(e);
  }

  /** Session closed: nothing may survive. */
  drop(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    if (e.url) this.revoke(e.url, false);
    this.entries.delete(key);
  }

  move(from: string, to: string): void {
    const e = this.entries.get(from);
    if (!e || from === to) return;
    this.drop(to);
    this.entries.delete(from);
    this.entries.set(to, e);
  }

  private enforce(keep: string): void {
    // live cap: evict least recently used visible pictures (never the active one, never `keep`, never the last live one)
    const live = [...this.entries].filter(([, e]) => e.url);
    let total = live.reduce((n, [, e]) => n + decodedBytes(e.meta), 0);
    if (total > this.liveCap && live.length > 1) {
      // the picture of the focused editor is protected; when it has none live, the one just stored is
      const protect = this.activeKey && this.entries.get(this.activeKey)?.url ? this.activeKey : keep;
      const victims = live.filter(([k]) => k !== protect).sort((a, b) => a[1].use - b[1].use);
      for (const [k, e] of victims) {
        if (total <= this.liveCap) break;
        total -= decodedBytes(e.meta);
        if (e.url) this.revoke(e.url, false);
        e.url = null;
        this.onChange(k, null);
      }
    }
    // cold cap (encoded bytes): LRU among hidden entries disappear completely
    const cold = [...this.entries].filter(([, e]) => !e.url).sort((a, b) => a[1].use - b[1].use);
    let ctotal = cold.reduce((n, [, e]) => n + e.blob.size, 0);
    for (const [k] of cold) {
      if (ctotal <= this.coldCap) break;
      ctotal -= this.entries.get(k)?.blob.size ?? 0;
      this.entries.delete(k);
    }
  }

  stats(): { liveCount: number; liveBytes: number; coldCount: number; coldBytes: number; pendingRevokes: number } {
    let liveBytes = 0;
    let liveCount = 0;
    let coldBytes = 0;
    let coldCount = 0;
    for (const e of this.entries.values()) {
      if (e.url) {
        liveCount++;
        liveBytes += decodedBytes(e.meta);
      } else {
        coldCount++;
        coldBytes += e.blob.size;
      }
    }
    return { liveCount, liveBytes, coldCount, coldBytes, pendingRevokes: this.pending.size };
  }

  hasTimer(): boolean {
    return this.timer !== null;
  }
}
