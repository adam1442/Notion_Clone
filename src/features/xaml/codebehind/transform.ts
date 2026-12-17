import { registerDiagnosticTransform } from '@/features/lsp/stores/diagnosticsStore';
import { normalizeKey } from '@/platform/path';
import { applyFilter, hasCandidates, type FilterContext } from './filter';
import { genStatus } from './generated/status';
import { getCodeBehindSettings } from './settings';

/** Eager and tiny: contexts are filled in by the lazy `activate` module once a paired XAML is known. */
const contexts = new Map<string, FilterContext>();
let requestContext: ((path: string) => void) | null = null;
let onSuppressed: ((path: string, count: number) => void) | null = null;

export const setFilterContext = (path: string, ctx: FilterContext | null): void => void (ctx ? contexts.set(normalizeKey(path), ctx) : contexts.delete(normalizeKey(path)));
export const setContextRequester = (f: (path: string) => void): void => void (requestContext = f);
export const setSuppressedListener = (f: (path: string, count: number) => void): void => void (onSuppressed = f);

/** Downgrades CS0103/CS1061/CS0117 on XAML-generated names to hints (see filter.ts for the exact rules). */
export function installDiagnosticFilter(): () => void {
  return registerDiagnosticTransform((path, items) => {
    if (!/\.cs$/i.test(path)) return items;
    const s = getCodeBehindSettings();
    if (!s.fallback || !hasCandidates(items)) {
      genStatus.suppressed(path, 0);
      return items;
    }
    const ctx = contexts.get(normalizeKey(path));
    if (!ctx) {
      if (/\.xaml\.cs$/i.test(path)) requestContext?.(path);
      return items;
    }
    const r = applyFilter(items, ctx, 'hint');
    genStatus.suppressed(path, r.suppressed.length);
    if (r.suppressed.length) onSuppressed?.(path, r.suppressed.length);
    return s.suppress ? r.items : items;
  });
}
