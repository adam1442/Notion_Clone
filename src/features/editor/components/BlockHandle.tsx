import { NodeSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { Slice } from '@tiptap/pm/model';
import type { Editor } from '@tiptap/react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Languages,
  Palette,
  Repeat2,
  Trash2,
} from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { CALLOUT_VARIANTS, isTone, type Tone } from '@/core/editor/tones';
import { useT } from '@/i18n/useT';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { modKey } from '@/ui/platform';
import {
  blockAt,
  blockAtSelection,
  deleteBlock,
  duplicateBlock,
  findBlock,
  moveBlock,
  selectBlockStart,
  setBlockAttr,
  supportsAttr,
  type BlockRef,
} from '../commands/blockOps';
import { runBlock } from '../commands/blockActions';
import { BLOCKS } from '../slash/catalog';
import { BLOCK_ICONS } from './blockIcons';
import { Swatch, TONE_LABEL, ToneItems } from './ToneItems';

export interface BlockHandleApi {
  /** Opens the block menu for the block at the caret (Mod+.). */
  openMenu: () => void;
}

interface Target {
  pos: number;
  top: number;
  inset: number;
}

const HANDLE_SIZE = 24;
const CONVERTIBLE = new Set([
  'paragraph',
  'heading',
  'listItem',
  'taskItem',
  'blockquote',
  'callout',
  'toggle',
  'codeBlock',
]);

type DraggingView = EditorView & { dragging: { slice: Slice; move: boolean } | null };

/** The ancestor that carries the block colour (a list item colours its whole list). */
function toneTarget(editor: Editor, ref: BlockRef): BlockRef | null {
  const $pos = editor.state.doc.resolve(ref.pos);
  if (supportsAttr(ref.node, 'blockTone')) return ref;
  for (let depth = ref.depth - 1; depth >= 1; depth -= 1) {
    const node = $pos.node(depth);
    if (supportsAttr(node, 'blockTone')) return { pos: $pos.before(depth), node, depth };
  }
  return null;
}

/**
 * Hover handle (⋮⋮) in the gutter of the block under the pointer.
 *
 * Drag uses ProseMirror's own drag-and-drop (a NodeSelection + `view.dragging`), not dnd-kit:
 * PM then performs the move as one atomic, undoable transaction and draws its drop cursor
 * between blocks, so we do not re-implement drop-position maths for a contenteditable tree.
 * Keyboard users get the same operations from Alt+↑/↓, Mod+D and the menu (Mod+.).
 */
export const BlockHandle = forwardRef<
  BlockHandleApi,
  { editor: Editor; containerRef: RefObject<HTMLDivElement | null> }
>(function BlockHandle({ editor, containerRef }, ref) {
  const t = useT();
  const [target, setTarget] = useState<Target | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const frame = useRef(0);
  const mod = modKey();

  const locate = useCallback(
    (found: BlockRef): void => {
      const container = containerRef.current;
      const dom = editor.view.nodeDOM(found.pos);
      if (!container || !(dom instanceof HTMLElement)) return;
      const c = container.getBoundingClientRect();
      const block = dom.getBoundingClientRect();
      const line = dom.matches('p, h1, h2, h3')
        ? dom
        : (dom.querySelector<HTMLElement>('p, h1, h2, h3, pre') ?? dom);
      const lineRect = line.getBoundingClientRect();
      const lineHeight = Number.parseFloat(getComputedStyle(line).lineHeight);
      const height = Number.isFinite(lineHeight) ? lineHeight : 28;
      const rtl = getComputedStyle(dom).direction === 'rtl';
      setTarget({
        pos: found.pos,
        top: lineRect.top - c.top + (Math.min(height, 40) - HANDLE_SIZE) / 2,
        inset: rtl ? c.right - block.right : block.left - c.left,
      });
    },
    [editor, containerRef],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onMove = (event: MouseEvent): void => {
      if (menuOpen || dragging) return;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        const rect = editor.view.dom.getBoundingClientRect();
        // The gutter is outside the content box; clamp so hovering it still resolves a block.
        const left = Math.min(Math.max(event.clientX, rect.left + 4), rect.right - 4);
        const hit = editor.view.posAtCoords({ left, top: event.clientY });
        if (!hit) return;
        const { doc } = editor.state;
        let found: BlockRef | null = null;
        if (hit.inside >= 0) {
          const node = doc.nodeAt(hit.inside);
          if (node && node.isAtom && !node.isInline) {
            found = { pos: hit.inside, node, depth: doc.resolve(hit.inside).depth + 1 };
          }
        }
        found ??= findBlock(doc.resolve(hit.pos), true);
        if (found) locate(found);
      });
    };
    const onLeave = (event: MouseEvent): void => {
      if (menuOpen || dragging) return;
      if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return;
      setTarget(null);
    };
    container.addEventListener('mousemove', onMove);
    container.addEventListener('mouseleave', onLeave);
    const onUpdate = (): void => {
      if (!menuOpen) setTarget(null);
    };
    editor.on('update', onUpdate);
    return () => {
      cancelAnimationFrame(frame.current);
      container.removeEventListener('mousemove', onMove);
      container.removeEventListener('mouseleave', onLeave);
      editor.off('update', onUpdate);
    };
  }, [editor, containerRef, locate, menuOpen, dragging]);

  useImperativeHandle(ref, () => ({
    openMenu: () => {
      const found = blockAtSelection(editor.state, true);
      if (!found) return;
      locate(found);
      setMenuOpen(true);
    },
  }));

  const current = (): BlockRef | null => (target ? blockAt(editor.state, target.pos) : null);
  const refocus = (): void => {
    editor.commands.focus();
  };

  const onDragStart = (event: React.DragEvent<HTMLButtonElement>): void => {
    const found = current();
    const { view } = editor;
    if (!found || !event.dataTransfer) return;
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, found.pos)));
    const slice = view.state.selection.content();
    const { dom, text } = view.serializeForClipboard(slice);
    event.dataTransfer.clearData();
    event.dataTransfer.setData('text/html', dom.innerHTML);
    event.dataTransfer.setData('text/plain', text);
    event.dataTransfer.effectAllowed = 'copyMove';
    const nodeDom = view.nodeDOM(found.pos);
    if (nodeDom instanceof HTMLElement) event.dataTransfer.setDragImage(nodeDom, 0, 0);
    (view as DraggingView).dragging = { slice, move: true };
    setDragging(true);
  };

  const found = menuOpen ? current() : null;
  const node = found?.node;
  const tone = found ? toneTarget(editor, found) : null;
  const toneValue: unknown = tone?.node.attrs['blockTone'];
  const dirValue: unknown = node?.attrs['dir'];
  const variant: unknown = node?.attrs['variant'];

  return (
    <div
      className="dc-handle"
      data-visible={target ? 'true' : undefined}
      style={target ? { insetBlockStart: target.top, insetInlineStart: target.inset } : undefined}
    >
      <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="dc-handle-btn"
            draggable
            aria-label={t('ed.handle.label')}
            title={t('ed.handle.hint')}
            tabIndex={-1}
            onDragStart={onDragStart}
            onDragEnd={() => {
              (editor.view as DraggingView).dragging = null;
              setDragging(false);
            }}
          >
            <GripVertical size={16} aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            refocus();
          }}
        >
          {found && node && CONVERTIBLE.has(node.type.name) ? (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger icon={<Repeat2 size={16} aria-hidden="true" />}>
                {t('ed.menu.turnInto')}
              </DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                {BLOCKS.filter((b) => b.turnInto).map((block) => {
                  const Icon = BLOCK_ICONS[block.id];
                  return (
                    <DropdownMenu.Item
                      key={block.id}
                      icon={<Icon size={16} aria-hidden="true" />}
                      onSelect={() => {
                        const fresh = current();
                        if (!fresh) return;
                        selectBlockStart(editor, fresh);
                        runBlock(editor, block.id);
                      }}
                    >
                      {t(block.label)}
                    </DropdownMenu.Item>
                  );
                })}
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          ) : null}

          {tone ? (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger icon={<Palette size={16} aria-hidden="true" />}>
                {t('ed.menu.color')}
              </DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                <ToneItems
                  t={t}
                  kind="fg"
                  current={isTone(toneValue) ? toneValue : null}
                  onPick={(next: Tone | null) => {
                    const fresh = current();
                    const targetRef = fresh ? toneTarget(editor, fresh) : null;
                    if (targetRef) setBlockAttr(editor, targetRef, 'blockTone', next);
                  }}
                />
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          ) : null}

          {node?.type.name === 'callout' ? (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger icon={<Palette size={16} aria-hidden="true" />}>
                {t('ed.menu.calloutStyle')}
              </DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                {CALLOUT_VARIANTS.map((v) => (
                  <DropdownMenu.CheckItem
                    key={v}
                    checked={variant === v}
                    icon={<Swatch tone={v} kind="bg" />}
                    onSelect={() => {
                      const fresh = current();
                      if (!fresh) return;
                      selectBlockStart(editor, fresh);
                      editor.commands.setCalloutVariant(v);
                    }}
                  >
                    {t(TONE_LABEL[v])}
                  </DropdownMenu.CheckItem>
                ))}
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          ) : null}

          {node && supportsAttr(node, 'dir') ? (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger icon={<Languages size={16} aria-hidden="true" />}>
                {t('ed.menu.direction')}
              </DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                {([null, 'ltr', 'rtl'] as const).map((d) => (
                  <DropdownMenu.CheckItem
                    key={d ?? 'auto'}
                    checked={(dirValue ?? null) === d}
                    onSelect={() => {
                      const fresh = current();
                      if (fresh) setBlockAttr(editor, fresh, 'dir', d);
                    }}
                  >
                    {t(d === null ? 'ed.dir.auto' : d === 'ltr' ? 'ed.dir.ltr' : 'ed.dir.rtl')}
                  </DropdownMenu.CheckItem>
                ))}
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          ) : null}

          <DropdownMenu.Separator />
          <DropdownMenu.Item
            icon={<Copy size={16} aria-hidden="true" />}
            shortcut={`${mod}D`}
            onSelect={() => {
              const fresh = current();
              if (fresh) duplicateBlock(editor, fresh);
            }}
          >
            {t('ed.menu.duplicate')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            icon={<ArrowUp size={16} aria-hidden="true" />}
            shortcut="Alt+↑"
            onSelect={() => {
              const fresh = current();
              if (fresh) moveBlock(editor, fresh, -1);
            }}
          >
            {t('ed.menu.moveUp')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            icon={<ArrowDown size={16} aria-hidden="true" />}
            shortcut="Alt+↓"
            onSelect={() => {
              const fresh = current();
              if (fresh) moveBlock(editor, fresh, 1);
            }}
          >
            {t('ed.menu.moveDown')}
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item
            tone="danger"
            icon={<Trash2 size={16} aria-hidden="true" />}
            onSelect={() => {
              const fresh = current();
              if (fresh) deleteBlock(editor, fresh);
            }}
          >
            {t('ed.menu.delete')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
});
