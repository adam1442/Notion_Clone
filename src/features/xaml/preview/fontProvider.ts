import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { isPowerSave } from '@/features/resources/powerSave';
import { join } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { registerFontProvider } from '../service/fonts';
import { buildFontIndex, getFontIndex, setFontIndex, type InstalledFont } from '../service/fontIndex';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import type { FontFamilyInfo } from './protocol';

/**
 * Installed fonts for the XAML language service (W3 WP-C). Lazy: nothing happens until completion/hover/diagnostics first ask for fonts
 * (`setFontLoader` in register.ts → `start()`). Sources, in order: the persisted cache (instant, marked stale), then the preview host's
 * `listFonts` answer whenever a host is running (never starts a host by itself, never in Power Save Mode). The cache is keyed by the
 * host-provided `signature` (font folders' mtimes + registry value counts, computed by the host: TS cannot see those).
 */
const log = createLogger('xaml.fonts');
const CACHE_V = 1;
let started = false;
let inflight: Promise<void> | null = null;
let unsub: (() => void) | null = null;

export function toInstalled(f: FontFamilyInfo): InstalledFont {
  return { name: f.name, localizedNames: f.localizedNames, source: f.source, isMonospace: f.isMonospace ?? null, isSymbol: f.isSymbol ?? null };
}

export function applyFonts(families: readonly FontFamilyInfo[], signature: string | undefined, stale: boolean): void {
  const idx = buildFontIndex(families.map(toInstalled), signature, stale);
  setFontIndex(idx);
}

async function cacheFile(): Promise<string | null> {
  try {
    const info = await platform().system.info();
    const dir = join(info.appDataDir, 'xaml-catalog');
    await platform().fs.mkdir(dir, true).catch(() => undefined);
    return join(dir, 'fonts.json');
  } catch {
    return null;
  }
}

async function loadCache(): Promise<void> {
  const f = await cacheFile();
  if (!f) return;
  try {
    const bytes = await platform().fs.readBytes(f);
    const j = JSON.parse(new TextDecoder().decode(bytes)) as { v?: number; signature?: string; families?: FontFamilyInfo[] };
    if (j.v === CACHE_V && Array.isArray(j.families) && j.families.length && !getFontIndex()) applyFonts(j.families, j.signature, true);
  } catch {
    /* no cache yet */
  }
}

async function saveCache(families: readonly FontFamilyInfo[], signature: string | undefined): Promise<void> {
  const f = await cacheFile();
  if (!f) return;
  try {
    await platform().fs.writeBytes(f, new TextEncoder().encode(JSON.stringify({ v: CACHE_V, signature, families })), { atomic: true });
  } catch {
    /* cache is an optimisation only */
  }
}

/** Asks the running host. Returns false when no host answered (list unchanged). */
export async function refreshFonts(force = false): Promise<boolean> {
  if (isPowerSave() && !force) return false;
  if (inflight) return inflight.then(() => true);
  const run = (async () => {
    const r = await previewHost.listFonts({ projectDir: useWorkspace.getState().root ?? undefined, refresh: force });
    if (!r) return;
    const sameSig = !!r.signature && getFontIndex()?.signature === r.signature && !getFontIndex()?.stale;
    if (!sameSig) {
      applyFonts(r.families, r.signature, false);
      void saveCache(r.families, r.signature);
    } else {
      const i = getFontIndex();
      if (i) i.stale = false;
    }
    log.info(`fonts: ${r.families.length} families, signature ${r.signature ?? '?'}, ${r.elapsedMs} ms`);
  })().finally(() => (inflight = null));
  inflight = run;
  await run;
  return true;
}

export function start(): void {
  if (started) return;
  started = true;
  registerFontProvider(() => getFontIndex()?.names);
  void loadCache().then(() => {
    if (previewHost.running) void refreshFonts();
  });
  let prev = usePreviewHost.getState().state;
  unsub = usePreviewHost.subscribe((s) => {
    if (s.state === 'ready' && prev !== 'ready') void refreshFonts();
    prev = s.state;
  });
}

export function stop(): void {
  unsub?.();
  unsub = null;
  started = false;
}
