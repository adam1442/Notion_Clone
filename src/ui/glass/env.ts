import type { GlassEnv } from '@/core/lib/glass';
import { releaseProbe, mountProbe } from './filterRegistry';

const query = (media: string): MediaQueryList => window.matchMedia(media);

/** `prefers-reduced-transparency` is not universal: an unknown media feature simply never matches. */
export const MEDIA = {
  forcedColors: '(forced-colors: active)',
  reducedTransparency: '(prefers-reduced-transparency: reduce)',
  contrastMore: '(prefers-contrast: more)',
  reducedMotion: '(prefers-reduced-motion: reduce)',
} as const;

function supportsBackdropFilter(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    (CSS.supports('backdrop-filter', 'blur(1px)') ||
      CSS.supports('-webkit-backdrop-filter', 'blur(1px)'))
  );
}

function isChromium(): boolean {
  const data = (navigator as Navigator & { userAgentData?: { brands: Array<{ brand: string }> } })
    .userAgentData;
  if (data) return data.brands.some((b) => b.brand === 'Chromium');
  // Edge, Opera and WebView2 are Chromium and report "Chrome/" in the UA string.
  return /\bChrom(e|ium)\//.test(navigator.userAgent);
}

let probeResult: boolean | null = null;

/**
 * Renders an element whose `backdrop-filter` references an SVG filter and reads the computed style
 * back: engines that ignore `url()` in `backdrop-filter` (Firefox, Safari) report `none`. The
 * Chromium check is a second, independent condition (never the only one).
 */
export function probeSvgBackdropFilter(): boolean {
  if (probeResult !== null) return probeResult;
  try {
    if (!supportsBackdropFilter() || !CSS.supports('backdrop-filter', 'url(#a) blur(1px)')) {
      probeResult = false;
      return false;
    }
    const probe = mountProbe();
    const applied = getComputedStyle(probe).getPropertyValue('backdrop-filter');
    releaseProbe(probe);
    probeResult = applied.includes('url(') && isChromium();
  } catch {
    probeResult = false;
  }
  return probeResult;
}

export function readGlassEnv(): GlassEnv {
  return {
    forcedColors: query(MEDIA.forcedColors).matches,
    reducedTransparency: query(MEDIA.reducedTransparency).matches,
    prefersContrastMore: query(MEDIA.contrastMore).matches,
    backdropFilter: supportsBackdropFilter(),
    svgBackdropFilter: probeSvgBackdropFilter(),
  };
}

export function prefersReducedMotion(): boolean {
  return query(MEDIA.reducedMotion).matches;
}
