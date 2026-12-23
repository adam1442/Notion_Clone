import { track } from '@/core/registrationScope';
import type * as M from 'monaco-editor';
import { Emitter } from '@/core/events';
import type { CodeLensSettings } from './settings';

/** A command attached to a lens. `id` is resolved by the client command table (see commands.ts), not by Monaco. */
export interface LensCommand {
  id: string;
  title: string;
  tooltip?: string;
  args?: unknown[];
}

export interface Lens {
  /** 1-based Monaco range of the symbol (the lens is drawn above its first line). */
  range: M.IRange;
  /** Present = already resolved. */
  command?: LensCommand;
  /** Contributor-private payload (e.g. the original LSP lens). */
  data?: unknown;
  /** Set by resolve(): the count was zero. */
  zero?: boolean;
  /** Set by resolve(): nothing to show (the provider hides the lens). */
  hidden?: boolean;
}

/**
 * Contributors supply lenses; the single Monaco provider (provider.ts) merges them.
 * Other agents (Test Explorer: Run/Debug test lenses, …) call `codeLensRegistry.register(...)`.
 */
export interface CodeLensContributor {
  id: string;
  title: string;
  /** The `codelens.*` boolean that switches the contributor on. A disabled contributor is never called. */
  settingKey: keyof CodeLensSettings;
  /** Extra condition on top of `settingKey` (e.g. “references OR tests”). */
  enabledWhen?(s: CodeLensSettings): boolean;
  /** Monaco language ids. */
  languages: readonly string[];
  provide(model: M.editor.ITextModel, token: M.CancellationToken): Promise<Lens[]> | Lens[];
  resolve?(model: M.editor.ITextModel, lens: Lens, token: M.CancellationToken): Promise<Lens>;
}

const contributors = new Map<string, CodeLensContributor>();
export const codeLensChanged = new Emitter<void>();

export const codeLensRegistry = {
  register(c: CodeLensContributor): M.IDisposable {
    contributors.set(c.id, c);
    codeLensChanged.fire();
    return track({ dispose: () => { if (contributors.get(c.id) === c) contributors.delete(c.id); codeLensChanged.fire(); } });
  },
  list: (): CodeLensContributor[] => Array.from(contributors.values()),
  get: (id: string): CodeLensContributor | undefined => contributors.get(id),
  /** Asks Monaco to re-request every lens (settings/server/refresh events). */
  refresh: (): void => codeLensChanged.fire(),
};

export const isEnabled = (c: CodeLensContributor, s: CodeLensSettings): boolean => c.enabledWhen ? c.enabledWhen(s) : s[c.settingKey] === true;
