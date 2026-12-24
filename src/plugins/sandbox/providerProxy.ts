import type { ProviderKind } from '../api/types';

/** The `provide*` methods of each provider kind (the RPC calls them by name). */
export const PROVIDER_METHODS: Record<ProviderKind, readonly string[]> = {
  completion: ['provideCompletionItems'],
  hover: ['provideHover'],
  signatureHelp: ['provideSignatureHelp'],
  definition: ['provideDefinition'],
  references: ['provideReferences'],
  rename: ['provideRenameEdits'],
  documentSymbols: ['provideDocumentSymbols'],
  foldingRanges: ['provideFoldingRanges'],
  selectionRanges: ['provideSelectionRanges'],
  semanticTokens: ['provideDocumentSemanticTokens'],
  codeActions: ['provideCodeActions'],
  formatting: ['provideDocumentFormattingEdits'],
  inlayHints: ['provideInlayHints'],
  colors: ['provideDocumentColors', 'provideColorPresentations'],
  documentHighlights: ['provideDocumentHighlights'],
};

/** Per-call budget: interactive popups must be snappy, everything else gets 1.5 s. */
export const PROVIDER_TIMEOUT_MS: Record<ProviderKind, number> = {
  completion: 400,
  hover: 400,
  signatureHelp: 1500,
  definition: 1500,
  references: 1500,
  rename: 1500,
  documentSymbols: 1500,
  foldingRanges: 1500,
  selectionRanges: 1500,
  semanticTokens: 1500,
  codeActions: 1500,
  formatting: 1500,
  inlayHints: 1500,
  colors: 1500,
  documentHighlights: 1500,
};

/** Methods whose first argument is not a document. */
const NO_DOCUMENT = new Set(['provideColorPresentations']);
export const takesDocument = (method: string): boolean => !NO_DOCUMENT.has(method);

export const isProviderKind = (value: unknown): value is ProviderKind => typeof value === 'string' && Object.prototype.hasOwnProperty.call(PROVIDER_METHODS, value);

export type ProviderCaller = (method: string, args: unknown[]) => Promise<unknown>;

/** Builds the Tier-A-shaped provider object whose methods forward to the worker. */
export function createProviderProxy(kind: ProviderKind, call: ProviderCaller): Record<string, unknown> {
  const proxy: Record<string, unknown> = {};
  for (const method of PROVIDER_METHODS[kind]) proxy[method] = (...args: unknown[]) => call(method, args);
  return proxy;
}
