import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface FocusModeOptions {
  /** Read on every state update, so toggling needs no extension rebuild. */
  isDim: () => boolean;
}

/**
 * "Dim inactive paragraphs": marks the top-level block holding the selection with `dc-active-block`; the CSS
 * (`.dc-editor[data-dim]`) fades every other block. Only a class is added (never `dir`, see direction.ts).
 */
export const FocusMode = Extension.create<FocusModeOptions>({
  name: 'focusMode',
  addOptions() {
    return { isDim: () => false };
  },
  addProseMirrorPlugins() {
    const { isDim } = this.options;
    return [
      new Plugin({
        key: new PluginKey('daftarFocusMode'),
        props: {
          decorations(state) {
            if (!isDim()) return null;
            const { $from } = state.selection;
            if ($from.depth < 1) return null;
            const start = $from.before(1);
            const node = state.doc.nodeAt(start);
            return node
              ? DecorationSet.create(state.doc, [Decoration.node(start, start + node.nodeSize, { class: 'dc-active-block' })])
              : null;
          },
        },
      }),
    ];
  },
});
