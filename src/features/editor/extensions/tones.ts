import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import { isTone, type Tone } from '@/core/editor/tones';

/**
 * Colour marks store a tone *name* (never a colour value). The palette (tones.css) is
 * theme-aware and contrast-tested, and pasted foreign colours can never produce unreadable text.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    highlightTone: {
      setHighlight: (tone: Tone) => ReturnType;
      toggleHighlight: (tone: Tone) => ReturnType;
      unsetHighlight: () => ReturnType;
    };
    textTone: {
      setTextTone: (tone: Tone) => ReturnType;
      unsetTextTone: () => ReturnType;
    };
    blockTone: {
      setBlockTone: (tone: Tone | null) => ReturnType;
    };
  }
}

const toneAttribute = (name: string, fallback: Tone | null) => ({
  tone: {
    default: fallback,
    parseHTML: (element: HTMLElement): Tone | null => {
      const value = element.getAttribute(name);
      return isTone(value) ? value : fallback;
    },
    renderHTML: (attributes: Record<string, unknown>) =>
      isTone(attributes['tone']) ? { [name]: attributes['tone'] } : {},
  },
});

export const HighlightTone = Mark.create({
  name: 'highlight',
  addAttributes() {
    return toneAttribute('data-tone', 'yellow');
  },
  parseHTML() {
    return [{ tag: 'mark' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setHighlight:
        (tone) =>
        ({ commands }) =>
          commands.setMark(this.name, { tone }),
      toggleHighlight:
        (tone) =>
        ({ editor, commands }) =>
          editor.isActive(this.name, { tone })
            ? commands.unsetMark(this.name)
            : commands.setMark(this.name, { tone }),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});

export const TextTone = Mark.create({
  name: 'textTone',
  addAttributes() {
    return toneAttribute('data-text-tone', null);
  },
  parseHTML() {
    return [{ tag: 'span[data-text-tone]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setTextTone:
        (tone) =>
        ({ commands }) =>
          commands.setMark(this.name, { tone }),
      unsetTextTone:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});

/** Block-level text colour ("Color" in the block menu), stored on the block itself. */
export const BlockTone = Extension.create({
  name: 'blockToneAttr',
  addGlobalAttributes() {
    return [
      {
        types: [
          'paragraph',
          'heading',
          'bulletList',
          'orderedList',
          'taskList',
          'blockquote',
          'toggle',
        ],
        attributes: {
          blockTone: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute('data-block-tone');
              return isTone(value) ? value : null;
            },
            renderHTML: (attributes: Record<string, unknown>) =>
              isTone(attributes['blockTone']) ? { 'data-block-tone': attributes['blockTone'] } : {},
          },
        },
      },
    ];
  },
});
