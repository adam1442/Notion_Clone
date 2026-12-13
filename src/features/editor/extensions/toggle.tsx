import { mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { ChevronRight } from 'lucide-react';
import { useT } from '@/i18n/useT';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    toggle: {
      toggleToggle: () => ReturnType;
      /** Expands/collapses the toggle around the selection. */
      flipToggle: () => ReturnType;
    };
  }
}

function ToggleView({ node, editor, getPos }: NodeViewProps) {
  const t = useT();
  const open = node.attrs['open'] !== false;
  const tone: unknown = node.attrs['blockTone'];

  const flip = (): void => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    // Open/closed state is view state: it is saved with the page but kept out of undo history.
    editor.view.dispatch(
      editor.state.tr
        .setNodeMarkup(pos, undefined, { ...node.attrs, open: !open })
        .setMeta('addToHistory', false),
    );
  };

  return (
    <NodeViewWrapper
      className="dc-toggle"
      data-open={open ? 'true' : 'false'}
      data-block-tone={typeof tone === 'string' ? tone : undefined}
    >
      <button
        type="button"
        className="dc-toggle-btn"
        contentEditable={false}
        aria-expanded={open}
        aria-label={open ? t('ed.toggle.collapse') : t('ed.toggle.expand')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={flip}
      >
        <ChevronRight size={16} aria-hidden="true" className="dc-toggle-chevron" />
      </button>
      <NodeViewContent className="dc-toggle-content" />
    </NodeViewWrapper>
  );
}

/**
 * Collapsible block. The first child is the always-visible summary (paragraph or heading);
 * the remaining children are the body and are hidden by CSS while `open` is false.
 * Enter in the summary naturally splits it, so the new paragraph becomes the first body block.
 */
export const Toggle = Node.create({
  name: 'toggle',
  group: 'block',
  content: '(paragraph | heading) block*',
  defining: true,

  addAttributes() {
    return {
      open: {
        default: true,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-open') !== 'false',
        renderHTML: (attrs: Record<string, unknown>) => ({
          'data-open': attrs['open'] === false ? 'false' : 'true',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="toggle"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toggle' }), 0];
  },

  addCommands() {
    return {
      toggleToggle:
        () =>
        ({ commands }) =>
          commands.toggleWrap(this.name),
      flipToggle:
        () =>
        ({ state, dispatch }) => {
          const { $from } = state.selection;
          for (let depth = $from.depth; depth > 0; depth -= 1) {
            const node = $from.node(depth);
            if (node.type.name !== this.name) continue;
            if (dispatch) {
              dispatch(
                state.tr
                  .setNodeMarkup($from.before(depth), undefined, {
                    ...node.attrs,
                    open: node.attrs['open'] === false,
                  })
                  .setMeta('addToHistory', false),
              );
            }
            return true;
          }
          return false;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Enter at the end of a *collapsed* toggle's summary would create hidden content: open first.
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty) return false;
        const toggle = $from.depth >= 2 ? $from.node($from.depth - 1) : null;
        if (
          toggle?.type.name === this.name &&
          $from.index($from.depth - 1) === 0 &&
          toggle.attrs['open'] === false
        ) {
          editor.commands.flipToggle();
        }
        return false;
      },
      // Backspace at the very start of the summary unwraps the toggle (children stay in place).
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parentOffset !== 0 || $from.depth < 2) return false;
        const parent = $from.node($from.depth - 1);
        if (parent.type.name !== this.name || $from.index($from.depth - 1) !== 0) return false;
        return editor.commands.lift(this.name);
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ToggleView);
  },
});
