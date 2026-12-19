import { LspService, type HierarchyItem, type LspSymbol } from '@/features/lsp/service';

/** LSP SymbolKind values of types whose base types are looked up. */
const TYPE_KINDS = new Set([5, 11, 23]);
const CTOR = 9;
const MAX_DEPTH = 4;
const MAX_TYPES = 12;

const key = (s: { name: string; nameLine: number }): string => `${s.name}:${s.nameLine}`;
const isPrivate = (s: LspSymbol): boolean => /\bprivate\b/.test(s.detail ?? '') || (s.name.startsWith('_') && !/\b(public|protected|internal)\b/.test(s.detail ?? ''));

/** Members of the declaration `item` (same file, same name line), flattened one level; null when it cannot be read. */
async function membersOf(item: HierarchyItem, cache: Map<string, LspSymbol[] | null>): Promise<LspSymbol[]> {
  let syms = cache.get(item.path);
  if (syms === undefined) {
    syms = await LspService.documentSymbols(item.path).catch(() => null);
    cache.set(item.path, syms);
  }
  const decl = syms?.find((s) => s.name === item.name || key(s) === `${item.name}:${item.nameLine}`) ?? syms?.flatMap((s) => s.children).find((s) => s.name === item.name);
  return (decl?.children ?? []).filter((m) => m.kind !== CTOR && !isPrivate(m)).map((m) => ({ ...m, path: item.path, containerName: item.name, children: [] }));
}

/**
 * Structure “Inherited”: for every type of the current file (nested ones included) walks the language server's type
 * hierarchy upwards (≤ 4 levels, ≤ 12 base types per type, workspace types only — a base without a source file simply
 * has nothing to show) and returns the non-private members of the base types, keyed like the Structure rows
 * (`name:nameLine`). `containerName` of every returned symbol is the base type it comes from; `path` is its file.
 */
export async function inheritedMembers(path: string, syms: LspSymbol[], isCurrent: () => boolean): Promise<Map<string, LspSymbol[]>> {
  const out = new Map<string, LspSymbol[]>();
  const cache = new Map<string, LspSymbol[] | null>();
  const types: LspSymbol[] = [];
  const collect = (list: LspSymbol[]): void => { for (const s of list) { if (TYPE_KINDS.has(s.kind)) types.push(s); collect(s.children); } };
  collect(syms);
  for (const t of types) {
    if (!isCurrent()) return out;
    const own = new Set(t.children.map((c) => c.name));
    const roots = await LspService.prepareTypeHierarchy(path, { line: t.nameLine, column: t.nameColumn }).catch(() => [] as HierarchyItem[]);
    const seen = new Set<string>();
    const found: LspSymbol[] = [];
    let level = roots;
    for (let depth = 0; depth < MAX_DEPTH && level.length > 0 && seen.size < MAX_TYPES; depth++) {
      const next: HierarchyItem[] = [];
      for (const item of level) {
        for (const sup of await LspService.supertypes(item).catch(() => [] as HierarchyItem[])) {
          const id = `${sup.path}:${sup.nameLine}`;
          if (seen.has(id) || seen.size >= MAX_TYPES) continue;
          seen.add(id);
          next.push(sup);
          for (const m of await membersOf(sup, cache)) if (!own.has(m.name) && !found.some((f) => f.name === m.name && f.containerName === m.containerName)) found.push(m);
        }
      }
      level = next;
    }
    if (found.length) out.set(key(t), found);
  }
  return out;
}
