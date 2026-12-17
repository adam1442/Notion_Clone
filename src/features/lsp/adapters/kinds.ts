import type * as M from 'monaco-editor';

const CK = ['Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module', 'Property', 'Unit', 'Value', 'Enum', 'Keyword', 'Snippet', 'Color', 'File', 'Reference', 'Folder', 'EnumMember', 'Constant', 'Struct', 'Event', 'Operator', 'TypeParameter'] as const;
export function completionKind(monaco: typeof M, k: number | undefined): M.languages.CompletionItemKind {
  const name = CK[(k ?? 1) - 1] ?? 'Text';
  return monaco.languages.CompletionItemKind[name];
}

/** LSP SymbolKind (1-based) → Monaco SymbolKind (0-based, same order). */
export const symbolKind = (_monaco: typeof M, k: number): M.languages.SymbolKind => Math.max(0, k - 1) as M.languages.SymbolKind;

/** LSP SymbolKind → sprite symbol id used by `FileIcon` in breadcrumbs / Structure. */
const SPRITE: Record<number, string> = {
  2: 'namespace', 3: 'namespace', 4: 'namespace', 5: 'class', 6: 'method', 7: 'property', 8: 'field', 9: 'method', 10: 'enum', 11: 'interface',
  12: 'method', 13: 'variable', 14: 'constant', 22: 'enummember', 23: 'struct', 24: 'event', 25: 'operator', 26: 'typeparameter',
};
export const spriteKind = (k: number): string => SPRITE[k] ?? 'variable';
