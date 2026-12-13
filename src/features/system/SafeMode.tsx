import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { eraseAllLocalData, readRaw } from '@/core/repo/rawExport';
import { useT } from '@/i18n/useT';
import { ConfirmDialog } from '@/features/database/ConfirmDialog';
import { downloadBlob } from '@/features/io/download';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Button } from '@/ui/Button';
import styles from './system.module.css';

/** Shown instead of the app when the database cannot be opened or holds damaged records. Never writes. */
export function SafeMode() {
  const t = useT();
  const status = useWorkspaceStore((s) => s.status);
  const invalid = useWorkspaceStore((s) => s.invalidCount);
  const [confirm, setConfirm] = useState(false);
  const toast = useUiStore((s) => s.pushToast);

  const exportRaw = async (): Promise<void> => {
    const dump = await readRaw();
    downloadBlob('daftar-raw-data.json', new Blob([JSON.stringify(dump)], { type: 'application/json' }));
    toast({ key: dump.errors.length > 0 ? 'safe.exportFailed' : 'safe.exported', tone: dump.errors.length > 0 ? 'info' : 'success' });
  };

  return (
    <div className={styles['fallback']} role="alert">
      <ShieldAlert size={32} aria-hidden="true" />
      <h1 className={styles['title']}>{t('safe.title')}</h1>
      <p className={styles['body']}>{status === 'safe' ? t('safe.bodyCorrupt', { count: invalid }) : t('safe.bodyError')}</p>
      <div className={styles['actions']}>
        <Button variant="primary" onClick={() => void exportRaw()}>
          {t('safe.exportRaw')}
        </Button>
        {status === 'safe' ? <Button onClick={() => useWorkspaceStore.getState().continueInSafeMode()}>{t('safe.continue')}</Button> : null}
        <Button onClick={() => void useWorkspaceStore.getState().retryLoad()}>{t('safe.retry')}</Button>
        <Button variant="danger" onClick={() => setConfirm(true)}>
          {t('safe.reset')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        title={t('safe.resetTitle')}
        body={t('safe.resetBody')}
        confirmLabel={t('safe.resetConfirm')}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void eraseAllLocalData().then(() => window.location.reload())}
      />
    </div>
  );
}
