import { PenLine } from 'lucide-react';
import { useT } from '@/i18n/useT';
import styles from '@/features/workflow/workflow.module.css';
import { useFeature } from '@/store/featuresStore';
import { useWritingStore } from '@/store/writingStore';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';

/** Focus-mode toggles. Keyboard: Alt+Shift+T (typewriter), Alt+Shift+D (dim), Alt+Shift+G (goal). */
export function WritingMenu() {
  const t = useT();
  const enabled = useFeature('writing');
  const { typewriter, dim, goalOn, goal, patch } = useWritingStore();
  if (!enabled) return null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton label={t('writing.menu')} pressed={typewriter || dim || goalOn}>
          <PenLine size={16} aria-hidden="true" />
        </IconButton>
      </Popover.Trigger>
      <Popover.Content label={t('writing.menu')} align="end" className={styles['writing']}>
        <label className={styles['check']}>
          <input type="checkbox" checked={typewriter} onChange={(e) => patch({ typewriter: e.target.checked })} />
          {t('writing.typewriter')}
        </label>
        <label className={styles['check']}>
          <input type="checkbox" checked={dim} onChange={(e) => patch({ dim: e.target.checked })} />
          {t('writing.dim')}
        </label>
        <label className={styles['check']}>
          <input type="checkbox" checked={goalOn} onChange={(e) => patch({ goalOn: e.target.checked })} />
          {t('writing.goal')}
        </label>
        {goalOn ? (
          <label className={styles['goalRow']}>
            <span className={styles['muted']}>{t('writing.goal.input')}</span>
            <input
              className={styles['input']}
              type="number"
              min={1}
              max={100000}
              step={50}
              value={goal}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (value >= 1 && value <= 100000) patch({ goal: Math.round(value) });
              }}
            />
          </label>
        ) : null}
      </Popover.Content>
    </Popover.Root>
  );
}
