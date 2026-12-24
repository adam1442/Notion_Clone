import type { Catalog } from '../catalog/catalog';
import { catalogFor } from '../catalog/index';
import type { ModeInfo } from '../catalog/index';
import { parseXaml } from '../parser/parse';
import type { Range, XamlDocument } from '../parser/types';
import { completeAttributes, completeElements, completeEndTag, CAP } from './complete';
import { completeAttributeValue, completeMarkup } from './completeValues';
import { completionContext } from './context';
import type { CompletionContext } from './context';
import { runContributors } from './contributors';
import { diagnoseDocument } from './diagnostics';
import { docKeys, serviceHooks } from './hooks';
import { hoverAt } from './hover';
import { semanticTokens } from './semantic';
import { wpfMajorForDoc } from './wpfVersion';
import { autoCloseEdit, documentSymbols, foldingRanges, linkedNameRanges, selectionChain } from './structure';
import type { AutoCloseEdit } from './structure';
import type { CompletionEntry, CompletionEnv, FoldingEntry, HoverResult, SemToken, ServiceDeps, XamlDiagnostic, XamlSettings, XamlSymbol } from './types';

export { completionContributors } from './contributors';
export type { CompletionContributor, ContributorInput } from './contributors';
export { docKeys, serviceHooks } from './hooks';
export { registerFontProvider } from './fonts';
export { resolveWpfMajorFor, setWpfMajorOverride, setWpfMajorResolver, wpfMajorFromTfms } from './wpfVersion';
export { parseGridLengthList, gridDefinitionsOf } from './gridLength';
export { isAttachedApplicable } from './attached';
export type { HookInput, ServiceHook } from './hooks';
export type * from './types';
export { DEFAULT_SETTINGS } from './types';

const CACHE_SIZE = 8;

/** The Monaco-free XAML language core. Pure TypeScript: usable from the editor adapter, self-checks, X2 and X3. */
export interface XamlLanguageService {
  readonly catalog: Catalog;
  /** Parses (cached per `key` + version, bounded LRU). */
  parse(text: string, version: number, key?: string): XamlDocument;
  forget(key: string): void;
  mode(doc: XamlDocument): ModeInfo;
  context(doc: XamlDocument, offset: number): CompletionContext;
  complete(doc: XamlDocument, offset: number, env?: CompletionEnv): CompletionEntry[];
  hover(doc: XamlDocument, offset: number): HoverResult | null;
  diagnose(doc: XamlDocument): XamlDiagnostic[];
  symbols(doc: XamlDocument): XamlSymbol[];
  folding(doc: XamlDocument): FoldingEntry[];
  selection(doc: XamlDocument, offset: number): Range[];
  linkedEditing(doc: XamlDocument, offset: number): Range[] | null;
  semanticTokens(doc: XamlDocument): SemToken[];
  autoClose(doc: XamlDocument, offset: number, typed: '>' | '/'): AutoCloseEdit | null;
}

export function createXamlLanguageService(deps: ServiceDeps): XamlLanguageService {
  const { catalog } = deps;
  const cache = new Map<string, XamlDocument>();
  const settings = (): XamlSettings => deps.settings();

  const scoped = (doc: XamlDocument): Catalog => {
    for (const h of serviceHooks.all()) {
      try {
        const c = h.catalog?.(doc, catalog);
        if (c) return c;
      } catch {
        // a broken hook must never break the editor
      }
    }
    return catalog;
  };

  const svc: XamlLanguageService = {
    catalog,
    parse(text, version, key) {
      if (key !== undefined) {
        const hit = cache.get(key);
        if (hit && hit.version === version && hit.text.length === text.length) {
          cache.delete(key);
          cache.set(key, hit);
          return hit;
        }
      }
      const doc = parseXaml(text, version);
      if (key !== undefined) {
        docKeys.set(doc, key);
        cache.delete(key);
        cache.set(key, doc);
        while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
      }
      return doc;
    },
    forget(key) {
      cache.delete(key);
    },
    mode: (doc) => catalogFor(doc.root),
    context: (doc, offset) => completionContext(doc, offset),
    complete(doc, offset, env = {}) {
      if (!settings().enabled || svc.mode(doc).mode !== 'wpf') return [];
      const ctx = completionContext(doc, offset);
      const cat = scoped(doc);
      let out: CompletionEntry[] = [];
      switch (ctx.kind) {
        case 'element': out = completeElements(cat, doc, ctx); break;
        case 'endTag': out = completeEndTag(ctx); break;
        case 'attributeName': out = completeAttributes(cat, doc, ctx, settings(), wpfMajorForDoc(doc)); break;
        case 'attributeValue': out = completeAttributeValue(cat, doc, ctx, env); break;
        case 'markup': out = completeMarkup(cat, doc, ctx, env); break;
        default: break;
      }
      const extra = runContributors({ ctx, doc, offset, catalog: cat, env });
      if (extra.length) {
        const seen = new Set(out.map((e) => `${e.kind}:${e.label}`));
        for (const e of extra) if (!seen.has(`${e.kind}:${e.label}`)) out.push(e);
      }
      if (out.length > CAP) out = out.sort((a, b) => (a.sortText < b.sortText ? -1 : 1)).slice(0, CAP);
      return out;
    },
    hover(doc, offset) {
      if (svc.mode(doc).mode !== 'wpf') return null;
      const cat = scoped(doc);
      const input = { doc, key: docKeys.get(doc), catalog: cat, settings: settings() };
      for (const h of serviceHooks.all()) {
        try {
          const r = h.hover?.(input, offset);
          if (r) return r;
        } catch {
          // a broken hook must never break hover
        }
      }
      return hoverAt(cat, doc, offset);
    },
    diagnose(doc) {
      const s = settings();
      if (!s.enabled) return [];
      const wpf = svc.mode(doc).mode === 'wpf';
      const cat = scoped(doc);
      let out = diagnoseDocument(cat, doc, s, s.diagnosticsEnabled && wpf, wpfMajorForDoc(doc));
      if (!wpf) return out;
      const input = { doc, key: docKeys.get(doc), catalog: cat, settings: s };
      for (const h of serviceHooks.all()) {
        try {
          if (h.diagnose) out = h.diagnose(input, out);
        } catch {
          // keep the built-in result
        }
      }
      return out;
    },
    symbols(doc) {
      const cat = scoped(doc);
      let out = documentSymbols(cat, doc);
      if (svc.mode(doc).mode !== 'wpf') return out;
      const input = { doc, key: docKeys.get(doc), catalog: cat, settings: settings() };
      for (const h of serviceHooks.all()) {
        try {
          if (h.symbols) out = h.symbols(input, out);
        } catch {
          // keep the built-in outline
        }
      }
      return out;
    },
    folding: (doc) => foldingRanges(doc),
    selection: (doc, offset) => selectionChain(doc, offset),
    linkedEditing: (doc, offset) => linkedNameRanges(doc, offset),
    semanticTokens: (doc) => (svc.mode(doc).mode === 'wpf' ? semanticTokens(scoped(doc), doc) : []),
    autoClose: (doc, offset, typed) => autoCloseEdit(doc, offset, typed),
  };
  return svc;
}
