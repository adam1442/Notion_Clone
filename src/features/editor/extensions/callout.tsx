import { mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { useState } from 'react';
import { CALLOUT_ICONS, isCalloutVariant, type CalloutVariant } from '@/core/editor/tones';
import { useT } from '@/i18n/useT';
import { EmojiPicker } from '@/ui/EmojiPicker';
import { Popover } from '@/ui/Popover';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      toggleCallout: () => ReturnType;
      setCalloutVariant: (variant: CalloutVariant) => ReturnType;
    };
  }
}

function CalloutView({ node, updateAttributes }: NodeViewProps) {
  const t = useT();
  const [pickerOpen, setPickerOpen] = useState(false);
  const raw: unknown = node.attrs['variant'];
  const variant: CalloutVariant = isCalloutVariant(raw) ? raw : 'gray';
  const icon = typeof node.attrs['icon'] === 'string' ? node.attrs['icon'] : CALLOUT_ICONS[variant];

  return (
    <NodeViewWrapper
      className="dc-callout"
      data-variant={variant}
      role="note"
      aria-label={t('ed.callout.label')}
    >
      <Popover.Root open={pickerOpen} onOpenChange={setPickerOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="dc-callout-icon"
            contentEditable={false}
            aria-label={t('ed.callout.icon')}
          >
            <span aria-hidden="true">{icon}</span>
          </button>
        </Popover.Trigger>
        <Popover.Content label={t('emoji.label')}>
          <EmojiPicker
            value={icon}
            onSelect={(emoji) => {
              updateAttributes({ icon: emoji ?? CALLOUT_ICONS[variant] });
              setPickerOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Root>
      <NodeViewContent className="dc-callout-content" />
    </NodeViewWrapper>
  );
}

/** Icon + tonal container that holds any blocks (nests lists, code, even other callouts). */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'gray',
        parseHTML: (el: HTMLElement) => {
          const value = el.getAttribute('data-variant');
          return isCalloutVariant(value) ? value : 'gray';
        },
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-variant': attrs['variant'] }),
      },
      icon: {
        default: CALLOUT_ICONS.gray,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-icon') ?? CALLOUT_ICONS.gray,
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-icon': attrs['icon'] }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0];
  },

  addCommands() {
    return {
      toggleCallout:
        () =>
        ({ commands }) =>
          commands.toggleWrap(this.name),
      setCalloutVariant:
        (variant) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, {
            variant,
            icon: CALLOUT_ICONS[variant],
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },
});
