/**
 * Language-neutral registry behind the smart typing features (Smart Enter, smart `;`, `<>` pairing, Tab-out, Complete
 * Statement, call parentheses on completion). C# is built in; plugins register their language through
 * `ctx.languages.registerSmartTyping` (or, for built-ins, this function). Pure: no Monaco or application imports.
 *
 * The features assume a C-like lexical shape: `{}` blocks, `;` terminators, `//` and `/* *\/` comments, quoted strings.
 */
export interface SmartTypingProfile {
  /** Where Enter after `{` puts the brace. `keep` leaves it on the header line (K&R). Default `allman`. */
  braceStyle?: 'allman' | 'keep' | (() => 'allman' | 'keep');
  /** Smart Enter and Complete Statement (Ctrl+Shift+Enter). Default true. */
  smartEnter?: boolean;
  /** `;` jumps over closing brackets to the end of the statement. Default true. */
  smartSemicolon?: boolean;
  /** Pair `<` with `>` in type positions. Default false. */
  angleBrackets?: boolean;
  /** Add `()` (and `;` for `void` calls) to plain function completions. Default true. */
  callParentheses?: boolean;
}

const stacks = new Map<string, SmartTypingProfile[]>();
const listeners = new Set<() => void>();
const changed = (): void => { for (const l of Array.from(listeners)) l(); };

/** Later registrations win; disposing one restores the previous profile. */
export function registerSmartTyping(languageId: string, profile: SmartTypingProfile): { dispose(): void } {
  const stack = stacks.get(languageId) ?? [];
  const own = { ...profile };
  stack.push(own);
  stacks.set(languageId, stack);
  changed();
  return {
    dispose(): void {
      const i = stack.indexOf(own);
      if (i < 0) return;
      stack.splice(i, 1);
      if (!stack.length) stacks.delete(languageId);
      changed();
    },
  };
}

export const smartTypingFor = (languageId: string | undefined): SmartTypingProfile | undefined => (languageId ? stacks.get(languageId)?.at(-1) : undefined);

export function onDidChangeSmartTyping(listener: () => void): { dispose(): void } {
  listeners.add(listener);
  return { dispose: () => void listeners.delete(listener) };
}

export const braceStyleOf = (p: SmartTypingProfile): 'allman' | 'keep' => (typeof p.braceStyle === 'function' ? p.braceStyle() : p.braceStyle) ?? 'allman';

registerSmartTyping('csharp', { braceStyle: 'allman', angleBrackets: true });
