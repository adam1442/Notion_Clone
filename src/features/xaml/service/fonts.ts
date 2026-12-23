import { COMMON_FONTS } from '../catalog/data/enums';
import { getFontIndex, kickFontLoader } from './fontIndex';

/**
 * Extension point (W2) implemented by W3's `preview/fontProvider.ts`: `registerFontProvider(() => ['Segoe UI', …])`.
 * Order of precedence: explicit provider → the installed-font index (host `listFonts`, see fontIndex.ts) → static fallback list.
 */
type FontProvider = () => readonly string[] | undefined;
let provider: FontProvider | null = null;

export function registerFontProvider(p: FontProvider | null): { dispose(): void } {
  provider = p;
  return { dispose: () => void (provider === p && (provider = null)) };
}

export function fontNames(): readonly string[] {
  try {
    const got = provider?.();
    if (got && got.length) return got;
  } catch {
    // fall back
  }
  const idx = getFontIndex();
  if (idx && idx.names.length) return idx.names;
  kickFontLoader();
  return COMMON_FONTS;
}
