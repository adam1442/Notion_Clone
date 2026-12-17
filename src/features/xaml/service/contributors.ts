import type { Catalog } from '../catalog/catalog';
import type { XamlDocument } from '../parser/types';
import type { CompletionContext } from './context';
import type { CompletionEntry, CompletionEnv } from './types';

export interface ContributorInput {
  ctx: CompletionContext;
  doc: XamlDocument;
  offset: number;
  catalog: Catalog;
  env: CompletionEnv;
}

/**
 * Extension point for project-aware intelligence (X2): bindings, resource keys, event handlers, project types.
 * Contributors run after the built-in providers; their entries are merged (duplicates by label+kind are dropped).
 */
export interface CompletionContributor {
  id: string;
  match(input: ContributorInput): boolean;
  provide(input: ContributorInput): CompletionEntry[];
}

const list = new Map<string, CompletionContributor>();

export const completionContributors = {
  register(c: CompletionContributor): { dispose(): void } {
    list.set(c.id, c);
    return { dispose: () => void list.delete(c.id) };
  },
  all(): CompletionContributor[] {
    return Array.from(list.values());
  },
};

export function runContributors(input: ContributorInput): CompletionEntry[] {
  const out: CompletionEntry[] = [];
  for (const c of list.values()) {
    try {
      if (c.match(input)) out.push(...c.provide(input));
    } catch {
      // a broken contributor must never break completion
    }
  }
  return out;
}
