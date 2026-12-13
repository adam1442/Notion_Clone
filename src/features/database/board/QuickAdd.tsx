import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/useT';
import styles from './board.module.css';

export interface QuickAddProps {
  columnLabel: string;
  /** Called for every non-empty title; the field stays open for the next one. */
  onAdd: (title: string) => void;
  onClose: () => void;
}

/**
 * Bottom-of-column composer: type a title, Enter adds it and keeps the field for the next card,
 * Esc (or leaving the field) stops. Blurring with text still in the field adds that card, so
 * nothing typed is lost when the user clicks elsewhere.
 */
export function QuickAdd({ columnLabel, onAdd, onClose }: QuickAddProps) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const commit = (): boolean => {
    const title = value.trim();
    if (title === '') return false;
    onAdd(title);
    setValue('');
    return true;
  };

  return (
    <div className={styles['quickAdd']}>
      <input
        ref={ref}
        className={styles['quickAddInput']}
        dir="auto"
        value={value}
        aria-label={t('db.board.quickAdd.label', { column: columnLabel })}
        placeholder={t('db.board.quickAdd.placeholder')}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return; // Persian/CJK IME: Enter confirms the composition
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            done.current = true;
            onClose();
          }
        }}
        onBlur={() => {
          if (done.current) return;
          done.current = true;
          commit();
          onClose();
        }}
      />
      <span className={styles['quickAddHint']}>{t('db.board.quickAdd.hint')}</span>
    </div>
  );
}
