import type { Catalog } from '../catalog/catalog';
import type { XamlDocument } from '../parser/types';
import type { HoverResult, XamlDiagnostic, XamlSettings, XamlSymbol } from './types';

/**
 * Additive extension points for project-aware intelligence (agent X2). `completionContributors` (contributors.ts) covers completion;
 * hooks cover hover, diagnostics and the outline. The language core stays project-agnostic: it only remembers which key
 * (Monaco model URI, or any caller-chosen string) a document was parsed under, so hooks can find the file it belongs to.
 */
const keys = new WeakMap<XamlDocument, string>();

export const docKeys = {
  set(doc: XamlDocument, key: string): void {
    keys.set(doc, key);
  },
  get(doc: XamlDocument): string | undefined {
    return keys.get(doc);
  },
};

export interface HookInput {
  doc: XamlDocument;
  key: string | undefined;
  catalog: Catalog;
  settings: XamlSettings;
}

export interface ServiceHook {
  id: string;
  /** The catalog this document should be analysed with (the owning project's view). Must not mutate `catalog`. */
  catalog?(doc: XamlDocument, catalog: Catalog): Catalog | undefined;
  /** Return non-null to replace the built-in hover. */
  hover?(input: HookInput, offset: number): HoverResult | null;
  /** Receives the built-in diagnostics and returns the final list (filter false positives, append project findings). */
  diagnose?(input: HookInput, base: XamlDiagnostic[]): XamlDiagnostic[];
  /** Receives the built-in outline and returns the enriched one. */
  symbols?(input: HookInput, base: XamlSymbol[]): XamlSymbol[];
}

const list = new Map<string, ServiceHook>();

export const serviceHooks = {
  register(h: ServiceHook): { dispose(): void } {
    list.set(h.id, h);
    return { dispose: () => void list.delete(h.id) };
  },
  all(): ServiceHook[] {
    return Array.from(list.values());
  },
};
