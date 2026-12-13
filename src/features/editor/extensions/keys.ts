import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { blockAtSelection, duplicateBlock, moveBlock } from '../commands/blockOps';

export interface KeyHooks {
  openBlockMenu: () => void;
  focusToolbar: () => void;
  openLink: () => void;
  openShortcuts: () => void;
}

const ARABIC_LETTER = /\p{Script=Arabic}/u;

/**
 * Editor shortcuts. They are matched on `event.code` (physical key), not `event.key`, so every
 * shortcut also works on the Persian keyboard layout where the produced character differs.
 * `Alt`-modified Mod combos are ignored: on Windows, AltGr is reported as Ctrl+Alt and must keep
 * typing characters.
 */
export const Keys = Extension.create<{ hooks: KeyHooks }>({
  name: 'daftarKeys',

  addOptions() {
    return {
      hooks: {
        openBlockMenu: () => {},
        focusToolbar: () => {},
        openLink: () => {},
        openShortcuts: () => {},
      },
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const hooks = this.options.hooks;
    return [
      new Plugin({
        key: new PluginKey('daftarKeys'),
        props: {
          handleKeyDown: (view, event) => {
            if (event.isComposing) return false;
            const mod = event.ctrlKey || event.metaKey;
            const { code } = event;

            if (
              event.altKey &&
              !mod &&
              !event.shiftKey &&
              (code === 'ArrowUp' || code === 'ArrowDown')
            ) {
              const ref = blockAtSelection(view.state, false);
              if (!ref) return false;
              event.preventDefault();
              moveBlock(editor, ref, code === 'ArrowUp' ? -1 : 1);
              return true;
            }
            if (mod && !event.altKey && !event.shiftKey) {
              if (code === 'KeyD') {
                const ref = blockAtSelection(view.state, false);
                if (!ref) return false;
                event.preventDefault();
                duplicateBlock(editor, ref);
                return true;
              }
              if (code === 'Period') {
                event.preventDefault();
                hooks.openBlockMenu();
                return true;
              }
              if (code === 'Slash') {
                event.preventDefault();
                hooks.openShortcuts();
                return true;
              }
              if (code === 'Enter' && editor.commands.flipToggle()) {
                event.preventDefault();
                return true;
              }
            }
            if (mod && event.shiftKey && !event.altKey) {
              if (code === 'Slash') {
                event.preventDefault();
                hooks.focusToolbar();
                return true;
              }
              if (code === 'KeyL') {
                event.preventDefault();
                hooks.openLink();
                return true;
              }
              if (code === 'KeyH') {
                event.preventDefault();
                editor.chain().focus().toggleHighlight('yellow').run();
                return true;
              }
            }
            // Shift+Space → ZWNJ (نیم‌فاصله), but only right after an Arabic-script letter so that
            // Shift+Space in English text still types a normal space.
            if (event.shiftKey && !mod && !event.altKey && code === 'Space') {
              const { $from, empty } = view.state.selection;
              const before = $from.parent.textBetween(
                Math.max(0, $from.parentOffset - 1),
                $from.parentOffset,
              );
              if (empty && ARABIC_LETTER.test(before)) {
                event.preventDefault();
                editor.commands.insertContent('\u200c');
                return true;
              }
            }
            return false;
          },
        },
      }),
    ];
  },
});
