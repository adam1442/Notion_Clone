import { useEditorState, type Editor } from '@tiptap/react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronsLeftRight,
  Columns2,
  PanelTop,
  Rows2,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/useT';
import { IconButton } from '@/ui/IconButton';
import { place, useLiveRect, type Placement } from './floating';
import { useRovingToolbar } from './useRoving';

function tableRect(editor: Editor): DOMRect | null {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === 'table') {
      const dom = editor.view.nodeDOM($from.before(depth));
      return dom instanceof HTMLElement ? dom.getBoundingClientRect() : null;
    }
  }
  return null;
}

/** Floating tools for the table under the caret: rows, columns, header row, delete. */
export function TableToolbar({ editor }: { editor: Editor }) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const [engaged, setEngaged] = useState(false);
  const [focused, setFocused] = useState(editor.isFocused);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      inTable: e.isActive('table'),
      header: e.isActive('tableHeader') || (e.can().toggleHeaderRow() && isHeaderRow(e)),
    }),
  });

  useEffect(() => {
    const onFocus = (): void => setFocused(true);
    const onBlur = (): void => {
      setTimeout(() => setFocused(editor.isFocused), 0);
    };
    editor.on('focus', onFocus);
    editor.on('blur', onBlur);
    return () => {
      editor.off('focus', onFocus);
      editor.off('blur', onBlur);
    };
  }, [editor]);

  const visible = s.inTable && (focused || engaged);
  const measure = useCallback(() => tableRect(editor), [editor]);
  const anchor = useLiveRect(editor, visible, measure);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !anchor) return;
    const { width, height } = root.getBoundingClientRect();
    setPlacement(place(anchor, { width, height }, 'above', 'start-ltr'));
  }, [anchor]);

  const roving = useRovingToolbar(rootRef, visible, () => editor.commands.focus());
  if (!visible) return null;

  const chain = () => editor.chain().focus();
  const button = (label: string, icon: ReactNode, run: () => void, pressed?: boolean) => (
    <IconButton
      label={label}
      size="sm"
      pressed={pressed}
      data-toolbar-item
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {icon}
    </IconButton>
  );

  return (
    <div
      ref={rootRef}
      className="dc-bubble dc-tabletools glass glass-strong glass-e1"
      role="toolbar"
      aria-label={t('ed.table.label')}
      style={placement ? { top: placement.top, left: placement.left } : { visibility: 'hidden' }}
      onKeyDown={roving.onKeyDown}
      onFocus={() => setEngaged(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setEngaged(false);
      }}
    >
      {button(t('ed.table.rowBefore'), <ArrowUpToLine size={15} aria-hidden="true" />, () =>
        chain().addRowBefore().run(),
      )}
      {button(t('ed.table.rowAfter'), <ArrowDownToLine size={15} aria-hidden="true" />, () =>
        chain().addRowAfter().run(),
      )}
      {button(t('ed.table.deleteRow'), <Rows2 size={15} aria-hidden="true" />, () =>
        chain().deleteRow().run(),
      )}
      <span className="dc-bubble-sep" role="separator" aria-orientation="vertical" />
      {button(t('ed.table.colBefore'), <ChevronsLeftRight size={15} aria-hidden="true" />, () =>
        chain().addColumnBefore().run(),
      )}
      {button(t('ed.table.colAfter'), <Columns2 size={15} aria-hidden="true" />, () =>
        chain().addColumnAfter().run(),
      )}
      {button(
        t('ed.table.deleteCol'),
        <Columns2 size={15} aria-hidden="true" className="dc-flip-y" />,
        () => chain().deleteColumn().run(),
      )}
      <span className="dc-bubble-sep" role="separator" aria-orientation="vertical" />
      {button(
        t('ed.table.headerRow'),
        <PanelTop size={15} aria-hidden="true" />,
        () => chain().toggleHeaderRow().run(),
        isHeaderRow(editor),
      )}
      {button(t('ed.table.delete'), <Trash2 size={15} aria-hidden="true" />, () =>
        chain().deleteTable().run(),
      )}
    </div>
  );
}

function isHeaderRow(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === 'table') {
      return $from.node(depth).firstChild?.firstChild?.type.name === 'tableHeader';
    }
  }
  return false;
}
