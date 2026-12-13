import { CheckCircle2, Circle, CircleDashed } from 'lucide-react';
import type { SelectOption } from '@/core/model/database';
import { statusStage } from '@/core/database/defaults';
import styles from './database.module.css';

/**
 * Pill-shaped tonal tag. The option *name is always rendered as text* and the colour only tints the
 * background (never the sole carrier of meaning, rule: no colour-only information). Tint tokens come
 * from the editor palette, whose text/background contrast is unit-tested for AA in both themes.
 */
export function OptionTag({ option }: { option: SelectOption }) {
  return (
    <span className={styles['tag']} data-tone={option.color}>
      <span className={styles['tagText']} dir="auto">
        {option.name}
      </span>
    </span>
  );
}

/** Status tags add an icon (to do / in progress / done) so state is not conveyed by colour alone. */
export function StatusTag({
  option,
  index,
  count,
}: {
  option: SelectOption;
  index: number;
  count: number;
}) {
  const stage = statusStage(index, count);
  const Icon = stage === 'done' ? CheckCircle2 : stage === 'doing' ? CircleDashed : Circle;
  return (
    <span className={styles['tag']} data-tone={option.color} data-stage={stage}>
      <Icon size={12} aria-hidden="true" className={styles['tagIcon']} />
      <span className={styles['tagText']} dir="auto">
        {option.name}
      </span>
    </span>
  );
}
