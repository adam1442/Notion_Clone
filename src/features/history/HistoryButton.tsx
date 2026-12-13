import { History } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import type { Page } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { useFeature } from '@/store/featuresStore';
import { IconButton } from '@/ui/IconButton';

/** The dialog (TipTap preview, diff) is a separate chunk: fetched the first time the button is used. */
const HistoryDialog = lazy(() => import('./HistoryDialog'));

export function HistoryButton({ page }: { page: Page }) {
  const t = useT();
  const enabled = useFeature('history');
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  if (!enabled || page.kind === 'database') return null;
  return (
    <>
      <IconButton
        label={t('history.open')}
        onClick={() => {
          setSeen(true);
          setOpen(true);
        }}
      >
        <History size={16} aria-hidden="true" />
      </IconButton>
      {seen ? (
        <Suspense fallback={null}>
          <HistoryDialog page={page} open={open} onOpenChange={setOpen} />
        </Suspense>
      ) : null}
    </>
  );
}
