import { useMemo } from 'react';
import { effectiveType, type Property } from '@/core/model/database';
import type { PropValue } from '@/core/model/types';
import { hostnameOf, normalizeUrl } from '@/core/editor/url';
import { useT } from '@/i18n/useT';
import type { DbFormat } from './format';
import { OptionTag, StatusTag } from './OptionTag';
import { RelationChips } from './power/RelationChips';
import styles from './database.module.css';

export interface CellDisplayProps {
  prop: Property;
  value: PropValue;
  /** Row title, used for accessible names of in-cell controls. */
  rowTitle: string;
  fmt: DbFormat;
  wrap: boolean;
  onToggle?: (checked: boolean) => void;
}

/** Read-only rendering of a cell value (also used inside popover triggers and the peek panel). */
export function CellDisplay({ prop, value, rowTitle, fmt, wrap, onToggle }: CellDisplayProps) {
  const t = useT();
  const options = useMemo(() => prop.options ?? [], [prop.options]);

  // Formulas and rollups render as the type they resolve to (see core/computed).
  const type = effectiveType(prop);
  if (prop.type === 'formula' && (prop.formula?.expression ?? '').trim() === '') {
    return <span className={styles['placeholder']}>{t('formula.notSet')}</span>;
  }
  if (prop.type === 'rollup' && !prop.rollup?.targetPropId) {
    return <span className={styles['placeholder']}>{t('rollup.unset')}</span>;
  }
  if (prop.type === 'relation' && !prop.relation) {
    return <span className={styles['placeholder']}>{t('rel.notConfigured')}</span>;
  }
  switch (type) {
    case 'relation':
      return <RelationChips ids={Array.isArray(value) ? value : []} wrap={wrap} />;
    case 'rollup':
    case 'formula':
      return typeof value === 'string' || typeof value === 'number' ? (
        <span className={styles['cellText']} data-wrap={wrap || undefined}>
          {String(value)}
        </span>
      ) : null;
    case 'title': {
      const text = typeof value === 'string' ? value : '';
      return text.trim() === '' ? (
        <span className={styles['placeholder']}>{t('page.untitled')}</span>
      ) : (
        <span className={styles['cellText']} dir="auto" data-wrap={wrap || undefined}>
          {text}
        </span>
      );
    }
    case 'text':
      return typeof value === 'string' && value !== '' ? (
        <span className={styles['cellText']} dir="auto" data-wrap={wrap || undefined}>
          {value}
        </span>
      ) : null;
    case 'url': {
      const text = typeof value === 'string' ? value : '';
      if (text === '') return null;
      const href = normalizeUrl(text);
      return href ? (
        <a
          className={styles['cellLink']}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          dir="ltr"
          title={t('db.grid.openLink')}
          onClick={(event) => event.stopPropagation()}
        >
          {hostnameOf(href)}
        </a>
      ) : (
        <span className={styles['cellText']} dir="ltr">
          {text}
        </span>
      );
    }
    case 'number':
      return typeof value === 'number' ? (
        <span className={styles['cellNumber']}>{fmt.number(value, prop.numberFormat)}</span>
      ) : null;
    case 'checkbox':
      return (
        <input
          type="checkbox"
          className={styles['checkbox']}
          tabIndex={-1}
          checked={value === true}
          disabled={!onToggle}
          aria-label={`${prop.name}: ${rowTitle}`}
          onChange={(event) => onToggle?.(event.target.checked)}
          onClick={(event) => event.stopPropagation()}
        />
      );
    case 'select':
    case 'status': {
      const index = options.findIndex((o) => o.id === value);
      const option = options[index];
      if (!option) return null;
      return prop.type === 'status' ? (
        <StatusTag option={option} index={index} count={options.length} />
      ) : (
        <OptionTag option={option} />
      );
    }
    case 'multiSelect': {
      const ids = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
      const chosen = options.filter((o) => ids.includes(o.id));
      return chosen.length === 0 ? null : (
        <span className={styles['tagRow']} data-wrap={wrap || undefined}>
          {chosen.map((o) => (
            <OptionTag key={o.id} option={o} />
          ))}
        </span>
      );
    }
    case 'date':
    case 'createdTime':
    case 'updatedTime': {
      const text = fmt.date(value);
      return text === '' ? null : (
        <span className={styles['cellText']} data-wrap={wrap || undefined}>
          {text}
        </span>
      );
    }
  }
}
