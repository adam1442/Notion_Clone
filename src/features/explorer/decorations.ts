/**
 * Decoration hook for the Explorer (git status by agent 6, diagnostics built in).
 * registerDecorationProvider({ id, decorate(path) → Decoration | undefined, onDidChange(cb) → unsubscribe }).
 * `color` is a semantic class (`modified | added | deleted | untracked | ignored | conflict | renamed | error | warning`).
 */
import { create } from 'zustand';
import type { Disposable } from '@/platform/types';

export interface Decoration {
  color?: string;
  /** Short marker shown right-aligned (e.g. "M", "A", "U"). */
  badge?: string;
  tooltip?: string;
  /** Wavy underline for diagnostics. */
  underline?: 'error' | 'warning';
}

export interface DecorationProvider {
  id: string;
  decorate(path: string): Decoration | undefined;
  onDidChange?(cb: () => void): () => void;
}

const providers = new Map<string, { p: DecorationProvider; off?: () => void }>();
export const useDecorationVersion = create<{ version: number }>(() => ({ version: 0 }));
const bump = (): void => useDecorationVersion.setState((s) => ({ version: s.version + 1 }));

export function registerDecorationProvider(p: DecorationProvider): Disposable {
  providers.get(p.id)?.off?.();
  providers.set(p.id, { p, off: p.onDidChange?.(bump) });
  bump();
  return {
    dispose() {
      providers.get(p.id)?.off?.();
      providers.delete(p.id);
      bump();
    },
  };
}

/** First provider with an answer wins, but diagnostics underline/badges merge in. */
export function decorationFor(path: string): Decoration | undefined {
  let out: Decoration | undefined;
  for (const { p } of providers.values()) {
    const d = p.decorate(path);
    if (!d) continue;
    out = out ? { ...d, ...out, underline: out.underline ?? d.underline } : d;
  }
  return out;
}
