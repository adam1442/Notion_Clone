import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { lazy, Suspense } from 'react';
import { useT } from '@/i18n/useT';
import { useDatabaseStore } from '@/store/databaseStore';
import { Skeleton } from '@/ui/Skeleton';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    databaseBlock: {
      /** Creates a database page under the current page and embeds it at the selection. */
      insertDatabase: () => ReturnType;
    };
  }
}

/** The database UI is a separate lazy chunk: pages without databases never download it. */
const DatabaseView = lazy(() => import('@/features/database/DatabaseView'));

function DatabaseBlockView({ node }: NodeViewProps) {
  const t = useT();
  const databaseId = typeof node.attrs['databaseId'] === 'string' ? node.attrs['databaseId'] : '';
  return (
    <NodeViewWrapper className="dc-database" contentEditable={false}>
      <Suspense fallback={<Skeleton height={120} />}>
        {databaseId === '' ? (
          <p role="status">{t('db.grid.missing')}</p>
        ) : (
          <DatabaseView databaseId={databaseId} embedded />
        )}
      </Suspense>
    </NodeViewWrapper>
  );
}

export interface DatabaseBlockOptions {
  getPageId: () => string;
}

/**
 * Inline database: an atom node holding only `databaseId`. The data lives in the database page (a
 * child of the host page) and is rendered by the very same `DatabaseView` as the full-page database.
 * Removing the block does not delete the database (it stays reachable in the sidebar).
 */
export const DatabaseBlock = Node.create<DatabaseBlockOptions>({
  name: 'databaseBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { getPageId: () => '' };
  },

  addAttributes() {
    return {
      databaseId: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-database-id') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({
          'data-database-id': String(attrs['databaseId'] ?? ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="database"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'database' })];
  },

  renderText() {
    return '';
  },

  addCommands() {
    return {
      insertDatabase:
        () =>
        ({ commands }) => {
          const page = useDatabaseStore.getState().createDatabase(this.options.getPageId());
          return commands.insertContent({ type: this.name, attrs: { databaseId: page.id } });
        },
    };
  },

  addNodeView() {
    // The block is an island of its own UI: ProseMirror must not interpret its events or DOM changes.
    return ReactNodeViewRenderer(DatabaseBlockView, {
      stopEvent: () => true,
      ignoreMutation: () => true,
    });
  },
});
