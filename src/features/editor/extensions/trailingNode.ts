import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

/**
 * Blocks the caret cannot be placed *after* by pressing Enter: atoms (divider, image, bookmark),
 * tables and code blocks. Lists, quotes, callouts and toggles are not listed: Enter on their
 * empty last line already lifts out, so forcing a spare paragraph there would only add noise.
 */
const NEEDS_TRAILING = new Set(['horizontalRule', 'image', 'bookmark', 'table', 'codeBlock']);

/** Keeps an empty paragraph after the document's last block when that block is in the set above. */
export const TrailingNode = Extension.create({
  name: 'trailingNode',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('daftarTrailingNode'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const { doc, schema, tr } = state;
          const last = doc.lastChild;
          const paragraph = schema.nodes['paragraph'];
          if (!last || !paragraph) return null;
          const needs = NEEDS_TRAILING.has(last.type.name);
          if (!needs) return null;
          return tr.insert(doc.content.size, paragraph.create());
        },
      }),
    ];
  },
});
