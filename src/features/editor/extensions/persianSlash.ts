import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

/**
 * Persian-layout equivalent of `/`.
 *
 * On the standard Persian keyboard the physical Slash key types "." (and "؟" with Shift); the
 * "/" character itself needs a modifier most people do not know. In an *empty* block nobody
 * means to type a full stop, so there the physical Slash key opens the command menu exactly like
 * "/" does on a Latin layout. Anywhere else the key behaves normally.
 */
export const PersianSlash = Extension.create({
  name: 'persianSlash',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('daftarPersianSlash'),
        props: {
          handleKeyDown: (view, event) => {
            if (event.code !== 'Slash' || event.isComposing) return false;
            if (event.ctrlKey || event.metaKey || event.altKey) return false;
            if (event.key === '/') return false; // Latin layout: the normal path already works
            const { $from, empty } = view.state.selection;
            if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return false;
            if ($from.parent.content.size !== 0) return false;
            event.preventDefault();
            view.dispatch(view.state.tr.insertText('/'));
            return true;
          },
        },
      }),
    ];
  },
});
