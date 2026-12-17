import { createContext, useContext } from 'react';

export interface DraftEntry { value: unknown; reset: boolean; scope: 'app' | 'workspace' }

/** Staged (not yet applied) edits of the Settings dialog, shared by all pages. */
export interface DraftApi {
  draft: Record<string, DraftEntry>;
  query: string;
  focusKey?: string;
  hasWorkspace: boolean;
  powerSave: boolean;
  valueOf(key: string): unknown;
  isModified(key: string): boolean;
  isStaged(key: string): boolean;
  scopeOf(key: string): 'app' | 'workspace';
  stage(key: string, value: unknown, scope?: 'app' | 'workspace'): void;
  stageReset(key: string): void;
  errorOf(key: string): string | undefined;
  navigate(path: string[]): void;
}

export const DraftContext = createContext<DraftApi | null>(null);

export function useDraft(): DraftApi {
  const c = useContext(DraftContext);
  if (!c) throw new Error('useDraft outside of the Settings dialog');
  return c;
}
