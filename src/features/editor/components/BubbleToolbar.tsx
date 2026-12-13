import { TextSelection } from '@tiptap/pm/state';
import { useEditorState, type Editor } from '@tiptap/react';
import {
  Bold,
  ChevronDown,
  Code,
  Highlighter,
  Italic,
  Link2,
  Palette,
  Strikethrough,
  Underline as UnderlineIcon,
} from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { isTone, type Tone } from '@/core/editor/tones';
import { useT } from '@/i18n/useT';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { IconButton } from '@/ui/IconButton';
import { modKey } from '@/ui/platform';
import { activeBlockId, runBlock } from '../commands/blockActions';
import { BLOCKS } from '../slash/catalog';
import { BLOCK_ICONS } from './blockIcons';
import { place, selectionRect, useLiveRect, type Placement } from './floating';
import { ToneItems } from './ToneItems';
import { useRovingToolbar } from './useRoving';

export interface BubbleHandle {
  /** Moves keyboard focus into the toolbar (shortcut Mod+Shift+/). No-op when it is hidden. */
  focus: () => void;
}

interface Props {
  editor: Editor;
  onLink: () => void;
}

/**
 * Selection toolbar. It is a WAI-ARIA toolbar (one tab stop, arrows, Escape) rendered next to the
 * selection; keyboard users reach it with Mod+Shift+/ after selecting text (Shift+Arrows).
 * Buttons never take focus on mouse press, so the editor selection survives clicks.
 */
export const BubbleToolbar = forwardRef<BubbleHandle, Props>(function BubbleToolbar(
  { editor, onLink },
  ref,
) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const [engaged, setEngaged] = useState(false); // focus is inside the toolbar or one of its menus
  const [menus, setMenus] = useState(0);
  const [editorFocused, setEditorFocused] = useState(editor.isFocused);
  const [pointerDown, setPointerDown] = useState(false);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection } = e.state;
      const textRange = selection instanceof TextSelection && !selection.empty;
      const highlight: unknown = e.getAttributes('highlight')['tone'];
      const color: unknown = e.getAttributes('textTone')['tone'];
      return {
        range: textRange && !e.isActive('codeBlock'),
        bold: e.isActive('bold'),
        italic: e.isActive('italic'),
        underline: e.isActive('underline'),
        strike: e.isActive('strike'),
        code: e.isActive('code'),
        link: e.isActive('link'),
        highlight: e.isActive('highlight') && isTone(highlight) ? highlight : null,
        color: e.isActive('textTone') && isTone(color) ? color : null,
        block: activeBlockId(e),
      };
    },
  });

  useEffect(() => {
    const onFocus = (): void => setEditorFocused(true);
    const onBlur = (): void => {
      // The toolbar's own focusin fires in the same task; re-check after it.
      setTimeout(() => setEditorFocused(editor.isFocused), 0);
    };
    const down = (): void => setPointerDown(true);
    const up = (): void => setPointerDown(false);
    editor.on('focus', onFocus);
    editor.on('blur', onBlur);
    const dom = editor.view.dom;
    dom.addEventListener('mousedown', down);
    document.addEventListener('mouseup', up);
    return () => {
      editor.off('focus', onFocus);
      editor.off('blur', onBlur);
      dom.removeEventListener('mousedown', down);
      document.removeEventListener('mouseup', up);
    };
  }, [editor]);

  const visible = s.range && (editorFocused || engaged || menus > 0) && !pointerDown;
  const measure = useCallback(() => selectionRect(editor), [editor]);
  const anchor = useLiveRect(editor, visible, measure);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !anchor) return;
    const { width, height } = root.getBoundingClientRect();
    setPlacement(place(anchor, { width, height }, 'above'));
  }, [anchor, s.block]);

  useImperativeHandle(ref, () => ({
    focus: () => rootRef.current?.querySelector<HTMLElement>('[data-toolbar-item]')?.focus(),
  }));

  const toEditor = useCallback(() => {
    editor.commands.focus();
  }, [editor]);
  const roving = useRovingToolbar(rootRef, visible, toEditor);

  const trackMenu = (open: boolean): void => setMenus((n) => Math.max(0, n + (open ? 1 : -1)));
  const keepSelection = (event: { preventDefault: () => void }): void => event.preventDefault();
  const mod = modKey();
  const chain = () => editor.chain().focus();

  if (!visible) return null;
  const CurrentIcon = BLOCK_ICONS[s.block];
  const currentLabel = BLOCKS.find((b) => b.id === s.block);

  return (
    <div
      ref={rootRef}
      className="dc-bubble glass glass-strong glass-e1"
      role="toolbar"
      aria-label={t('ed.toolbar.label')}
      aria-orientation="horizontal"
      style={placement ? { top: placement.top, left: placement.left } : { visibility: 'hidden' }}
      onMouseDown={keepSelection}
      onKeyDown={roving.onKeyDown}
      onFocus={() => setEngaged(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setEngaged(false);
      }}
    >
      <DropdownMenu.Root onOpenChange={trackMenu}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="dc-bubble-turn"
            data-toolbar-item
            aria-label={t('ed.toolbar.turnInto')}
          >
            <CurrentIcon size={15} aria-hidden="true" />
            <span>{currentLabel ? t(currentLabel.label) : ''}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            toEditor();
          }}
        >
          {BLOCKS.filter((b) => b.turnInto).map((block) => {
            const Icon = BLOCK_ICONS[block.id];
            return (
              <DropdownMenu.CheckItem
                key={block.id}
                checked={s.block === block.id}
                icon={<Icon size={16} aria-hidden="true" />}
                onSelect={() => runBlock(editor, block.id)}
              >
                {t(block.label)}
              </DropdownMenu.CheckItem>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      <span className="dc-bubble-sep" role="separator" aria-orientation="vertical" />

      <IconButton
        label={t('ed.mark.bold')}
        shortcut={`${mod}B`}
        size="sm"
        pressed={s.bold}
        data-toolbar-item
        onClick={() => chain().toggleBold().run()}
      >
        <Bold size={15} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t('ed.mark.italic')}
        shortcut={`${mod}I`}
        size="sm"
        pressed={s.italic}
        data-toolbar-item
        onClick={() => chain().toggleItalic().run()}
      >
        <Italic size={15} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t('ed.mark.underline')}
        shortcut={`${mod}U`}
        size="sm"
        pressed={s.underline}
        data-toolbar-item
        onClick={() => chain().toggleUnderline().run()}
      >
        <UnderlineIcon size={15} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t('ed.mark.strike')}
        shortcut={`${mod}⇧S`}
        size="sm"
        pressed={s.strike}
        data-toolbar-item
        onClick={() => chain().toggleStrike().run()}
      >
        <Strikethrough size={15} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t('ed.mark.code')}
        shortcut={`${mod}E`}
        size="sm"
        pressed={s.code}
        data-toolbar-item
        onClick={() => chain().toggleCode().run()}
      >
        <Code size={15} aria-hidden="true" />
      </IconButton>

      <span className="dc-bubble-sep" role="separator" aria-orientation="vertical" />

      <IconButton
        label={t('ed.mark.link')}
        shortcut={`${mod}⇧L`}
        size="sm"
        pressed={s.link}
        data-toolbar-item
        onClick={onLink}
      >
        <Link2 size={15} aria-hidden="true" />
      </IconButton>

      <DropdownMenu.Root onOpenChange={trackMenu}>
        <DropdownMenu.Trigger asChild>
          <IconButton
            label={t('ed.mark.highlight')}
            size="sm"
            tooltip={false}
            pressed={s.highlight !== null}
            data-toolbar-item
          >
            <Highlighter size={15} aria-hidden="true" />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            toEditor();
          }}
        >
          <ToneItems
            t={t}
            kind="bg"
            current={s.highlight}
            onPick={(tone: Tone | null) =>
              tone ? chain().setHighlight(tone).run() : chain().unsetHighlight().run()
            }
          />
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      <DropdownMenu.Root onOpenChange={trackMenu}>
        <DropdownMenu.Trigger asChild>
          <IconButton
            label={t('ed.mark.textColor')}
            size="sm"
            tooltip={false}
            pressed={s.color !== null}
            data-toolbar-item
          >
            <Palette size={15} aria-hidden="true" />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            toEditor();
          }}
        >
          <ToneItems
            t={t}
            kind="fg"
            current={s.color}
            onPick={(tone: Tone | null) =>
              tone ? chain().setTextTone(tone).run() : chain().unsetTextTone().run()
            }
          />
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
});
