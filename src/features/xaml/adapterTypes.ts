// Re-exports the core types the adapter needs (keeps the adapter's import list short and Monaco-free types in one place).
export type { SemType, SymbolKindName, XamlDiagnostic } from './service/types';
export type { XamlLanguageService as XamlLanguageServiceLike } from './service/index';
