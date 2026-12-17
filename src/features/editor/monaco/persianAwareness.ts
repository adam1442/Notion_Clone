import type { editor } from 'monaco-editor';
import { Emitter } from '@/core/events';
import { ARABIC_SCRIPT_RE } from '../io/encoding';

/**
 * PersianAwareness: a cached "contains Arabic-script text" flag per model.
 * The flag decides `disableMonospaceOptimizations` (Monaco's monospace fast path assumes every glyph has the same
 * advance, which breaks caret/selection alignment when Persian falls back to a different font).
 * The initial scan runs once on the loaded text; afterwards only inserted text of each change event is tested
 * (O(size of edit)). The flag is never cleared incrementally — it is recomputed when the file is (re)loaded.
 */
export class PersianAwareness {
  private readonly flags = new WeakMap<editor.ITextModel, boolean>();
  private readonly changed = new Emitter<editor.ITextModel>();
  readonly onDidChange = this.changed.event;

  attach(model: editor.ITextModel, initialText: string): { dispose(): void } {
    this.flags.set(model, ARABIC_SCRIPT_RE.test(initialText));
    const sub = model.onDidChangeContent((e) => {
      if (this.flags.get(model)) return;
      for (const c of e.changes) {
        if (c.text && ARABIC_SCRIPT_RE.test(c.text)) {
          this.flags.set(model, true);
          this.changed.fire(model);
          break;
        }
      }
    });
    return sub;
  }

  /** Re-scan after a full reload. */
  reset(model: editor.ITextModel, text: string): void {
    const next = ARABIC_SCRIPT_RE.test(text);
    if (this.flags.get(model) !== next) {
      this.flags.set(model, next);
      this.changed.fire(model);
    }
  }

  has(model: editor.ITextModel | null | undefined): boolean {
    return !!model && this.flags.get(model) === true;
  }
}

export const persianAwareness = new PersianAwareness();
