import { useFeaturesStore } from '@/store/featuresStore';
import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { getLanguage, tEditor as t } from '../lang';
import { BLOCK_ICONS } from '../components/blockIcons';
import { createSuggestionRender, Dismissal } from '../components/suggestionRender';
import { runBlock } from '../commands/blockActions';
import { GROUP_LABEL, groupBlocks, searchBlocks, type BlockSpec } from '../slash/catalog';

/** `/` opens the block menu. The Persian-layout fallback lives in `persianSlash.ts`. */
export const SlashCommand = Extension.create({
  name: 'slashCommand',

  addProseMirrorPlugins() {
    const dismissal = new Dismissal();
    this.editor.on('selectionUpdate', ({ editor }) =>
      dismissal.resetIfFar(editor.state.selection.from),
    );
    return [
      Suggestion<BlockSpec, BlockSpec>({
        editor: this.editor,
        pluginKey: new PluginKey('daftarSlash'),
        char: '/',
        startOfLine: false,
        allow: ({ state, range }) =>
          !dismissal.isDismissed(range.from) && !state.selection.$from.parent.type.spec.code,
        items: ({ query }) =>
          // Flatten in display order so keyboard navigation matches what is on screen.
          groupBlocks(searchBlocks(query, getLanguage(), useFeaturesStore.getState().flags)).flatMap((g) => g.items),
        command: ({ editor, range, props }) => {
          editor.chain().focus().deleteRange(range).run();
          runBlock(editor, props.id);
        },
        render: createSuggestionRender<BlockSpec>({
          listboxId: 'dc-slash-listbox',
          dismissal,
          toEntry: (block) => {
            const Icon = BLOCK_ICONS[block.id];
            return {
              id: block.id,
              title: t(block.label),
              description: t(block.description),
              group: t(GROUP_LABEL[block.group]),
              icon: <Icon size={18} />,
            };
          },
          label: () => t('ed.slash.label'),
          empty: () => t('ed.slash.empty'),
          announce: (count) => t('ed.slash.results', { count }),
        }),
      }),
    ];
  },
});
