import { parseTfm } from '../../project/tfm';
import { wpfMajorOf } from '../catalog/schema';
import type { WpfVersion } from '../catalog/schema';
import type { XamlDocument } from '../parser/types';
import { docKeys } from './hooks';

/**
 * WPF version gating (W2 WP-D). The WPF major of a document is the major of the owning project's highest `*-windows` TFM
 * (`net8.0-windows` → 8 … `net11.0-windows` → 11; multi-targeted → the highest). Unknown when no project owns the file.
 */
export function wpfMajorFromTfms(tfms: readonly string[]): number | undefined {
  let best: number | undefined;
  let bestWin = false;
  for (const raw of tfms) {
    const t = parseTfm(raw);
    if (t.family !== 'net' && t.family !== 'netcoreapp') continue;
    const win = !!t.platform && /^windows/i.test(t.platform);
    if (best === undefined || (win && !bestWin) || (win === bestWin && t.major > best)) {
      best = t.major;
      bestWin = win;
    }
  }
  return best;
}

type Resolver = (docKeyOrPath: string | undefined) => number | undefined;
let resolver: Resolver | null = null;
let forced: number | null | undefined;

/** The project runtime registers how a model URI / file path maps to its project's TFMs. */
export function setWpfMajorResolver(r: Resolver | null): void {
  resolver = r;
}

/** Tests / dev routes can pin the version (`null` = unknown project, `undefined` = no override). */
export function setWpfMajorOverride(v: number | null | undefined): void {
  forced = v;
}

/** Exposed for W3 (preview host runtime / polyfill decisions): WPF major of the project that owns `path` (file path or model URI). */
export function resolveWpfMajorFor(path: string | undefined): number | undefined {
  if (forced !== undefined) return forced ?? undefined;
  try {
    return resolver?.(path);
  } catch {
    return undefined;
  }
}

export const wpfMajorForDoc = (doc: XamlDocument): number | undefined => resolveWpfMajorFor(docKeys.get(doc));

/** `yes` = the member is newer than the project, `unknown` = no project known, `no` = fine / not version-gated. */
export function newerThanProject(since: WpfVersion | undefined, major: number | undefined): 'yes' | 'no' | 'unknown' {
  if (!since) return 'no';
  if (major === undefined) return 'unknown';
  return wpfMajorOf(since) > major ? 'yes' : 'no';
}

export const sinceLabel = (since: WpfVersion): string => `.NET ${wpfMajorOf(since)}`;
