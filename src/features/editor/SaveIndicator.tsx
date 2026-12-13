import { useEffect, useState } from 'react';
import { useT } from '@/i18n/useT';
import { useWorkspaceStore } from '@/store/workspaceStore';
import styles from './SaveIndicator.module.css';

const SAVED_VISIBLE_MS = 2200;

/**
 * Subtle autosave state. The visible text (Saving…/Saved) is decorative and `aria-hidden`:
 * announcing every 400 ms save would be noise. The polite live region speaks only when it
 * matters: a failure, or "Saved" once the user has left the text (blur/flush).
 */
export function SaveIndicator() {
  const t = useT();
  const state = useWorkspaceStore((s) => s.saveState);
  const [showSaved, setShowSaved] = useState(false);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (state !== 'saved') {
      setShowSaved(false);
      return;
    }
    setShowSaved(true);
    const id = setTimeout(() => setShowSaved(false), SAVED_VISIBLE_MS);
    return () => clearTimeout(id);
  }, [state]);

  useEffect(() => {
    const update = (): void => {
      setTyping(Boolean(document.activeElement?.closest('.dc-editor')));
    };
    update();
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);

  const visible =
    state === 'saving'
      ? t('ed.save.saving')
      : state === 'error'
        ? t('ed.save.error')
        : showSaved
          ? t('ed.save.saved')
          : '';
  const spoken =
    state === 'error' ? t('ed.save.error') : state === 'saved' && !typing ? t('ed.save.saved') : '';

  return (
    <div className={styles['root']}>
      <span
        aria-hidden="true"
        className={styles['text']}
        data-state={state === 'error' ? 'error' : undefined}
        data-empty={visible === '' ? 'true' : undefined}
      >
        {visible}
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {spoken}
      </span>
    </div>
  );
}
