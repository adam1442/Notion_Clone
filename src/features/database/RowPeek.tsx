import * as Radix from '@radix-ui/react-dialog';
import { ExternalLink, X } from 'lucide-react';
import { lazy, Suspense, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ID } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { IconButton } from '@/ui/IconButton';
import { InertApp } from '@/ui/InertApp';
import { Skeleton } from '@/ui/Skeleton';
import type { EditorControl } from '@/features/editor/Editor';
import { ValueField } from './editors/ValueField';
import { RowProperties } from './RowProperties';
import { useDatabase } from './useDatabase';
import styles from './database.module.css';

/** The heavy editor stays a lazy chunk, exactly as on the page route. */
const Editor = lazy(() => import('@/features/editor/Editor'));

/**
 * Side-peek panel for one row: a modal dialog (focus is trapped and restored to the previously
 * focused grid cell by Radix), title, properties and the row's block editor body.
 */
export function RowPeek({
  rowId,
  onClose,
  onRestoreFocus,
}: {
  rowId: ID | null;
  onClose: () => void;
  /** Radix only restores focus to a Dialog.Trigger; the peek opens from a grid cell, so the owner does it. */
  onRestoreFocus: () => void;
}) {
  const t = useT();
  const navigate = useNavigate();
  const row = useWorkspaceStore((s) => (rowId ? s.pages[rowId] : undefined));
  const ctrl = useDatabase(row?.parentId ?? '');
  const bodyRef = useRef<EditorControl | null>(null);
  const titleProp = ctrl?.meta.properties.find((p) => p.type === 'title');
  const open = row !== undefined && ctrl !== null;
  const labelId = `peek-body-${rowId ?? ''}`;

  return (
    <Radix.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Radix.Portal>
        <Radix.Overlay className={styles['peekOverlay']} />
        <Radix.Content
          className={styles['peek']}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onRestoreFocus();
          }}
        >
          <Radix.Title className="sr-only">{t('db.peek.label')}</Radix.Title>
          <Radix.Description className="sr-only">{row?.title ?? ''}</Radix.Description>
          {row && ctrl && titleProp ? (
            <>
              <header className={styles['peekHeader']}>
                <ValueField
                  prop={titleProp}
                  value={row.title}
                  label={t('db.peek.title')}
                  onChange={(value) => ctrl.setCell(row.id, titleProp.id, value)}
                />
                <IconButton
                  label={t('db.peek.openPage')}
                  size="sm"
                  onClick={() => {
                    onClose();
                    navigate(`/p/${row.id}`);
                  }}
                >
                  <ExternalLink size={15} aria-hidden="true" />
                </IconButton>
                <Radix.Close asChild>
                  <IconButton label={t('db.peek.close')} size="sm">
                    <X size={16} aria-hidden="true" />
                  </IconButton>
                </Radix.Close>
              </header>
              <div className={styles['peekBody']}>
                <RowProperties ctrl={ctrl} row={row} />
                <span id={labelId} className="sr-only">
                  {t('ed.editor.label', {
                    title: row.title.trim() === '' ? t('page.untitled') : row.title,
                  })}
                </span>
                <Suspense fallback={<Skeleton height={16} />}>
                  <Editor key={row.id} page={row} labelledBy={labelId} controlRef={bodyRef} />
                </Suspense>
              </div>
            </>
          ) : null}
          <InertApp />
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
