import { Emitter } from '@/core/events';
import type { DocumentSymbol, SymbolInformation } from '../types';

type Raw = (DocumentSymbol | SymbolInformation)[];

/** Latest document-symbol answers per file URI (for breadcrumbs, Structure view, "current member" lookups). */
class SymbolStoreImpl {
  private readonly cache = new Map<string, Raw>();
  readonly onDidChange = new Emitter<string>();
  get(uri: string): Raw | undefined {
    return this.cache.get(uri);
  }
  set(uri: string, symbols: Raw): void {
    this.cache.set(uri, symbols);
    this.onDidChange.fire(uri);
  }
  /** Content changed — keep the stale answer (still useful for breadcrumbs) but tell listeners to refetch. */
  invalidate(uri: string): void {
    this.onDidChange.fire(uri);
  }
  drop(uri: string): void {
    this.cache.delete(uri);
  }
  clear(): void {
    this.cache.clear();
  }
}
export const symbolStore = new SymbolStoreImpl();
