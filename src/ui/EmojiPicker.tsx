import { useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '@/i18n/useT';
import { cx } from './cx';
import { normalizeText } from '@/core/search/normalize';
import { EMOJI_CATEGORIES, type EmojiCategoryId } from './emojiData';
import { EMOJI_KEYWORDS } from './emojiKeywords';
import styles from './EmojiPicker.module.css';
import { Button } from './Button';

export interface EmojiPickerProps {
  value: string | null;
  onSelect: (emoji: string | null) => void;
}

const COLUMNS = 8;
const RECENT_KEY = 'daftar.recentEmoji';
const MAX_RECENT = 8;

function readRecent(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === 'string').slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function remember(emoji: string): void {
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([emoji, ...readRecent().filter((e) => e !== emoji)].slice(0, MAX_RECENT)),
    );
  } catch {
    // recents are optional
  }
}

/**
 * Lightweight local emoji grid. Category buttons filter the grid; the grid itself is a single
 * tab stop with roving focus (arrows, Home/End), so 24+ cells never become 24 tab stops.
 */
export function EmojiPicker({ value, onSelect }: EmojiPickerProps) {
  const t = useT();
  const [categoryId, setCategoryId] = useState<EmojiCategoryId>('smileys');
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState('');
  const [recent] = useState(readRecent);
  const choose = (emoji: string | null): void => {
    if (emoji) remember(emoji);
    onSelect(emoji);
  };
  const cells = useRef<Array<HTMLButtonElement | null>>([]);
  const category = EMOJI_CATEGORIES.find((c) => c.id === categoryId) ?? EMOJI_CATEGORIES[0];
  const needle = normalizeText(query.trim());
  const emojis: readonly string[] =
    needle === ''
      ? (category?.emojis ?? [])
      : EMOJI_CATEGORIES.flatMap((c) =>
          normalizeText(t(`emoji.cat.${c.id}`)).includes(needle)
            ? c.emojis
            : c.emojis.filter((e) => normalizeText(EMOJI_KEYWORDS[e] ?? '').includes(needle)),
        );

  const focusCell = (index: number): void => {
    const next = Math.max(0, Math.min(emojis.length - 1, index));
    setActive(next);
    cells.current[next]?.focus();
  };

  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    // Arrow keys follow the visual direction, which is mirrored in RTL.
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const step = ((): number | null => {
      switch (event.key) {
        case 'ArrowRight':
          return rtl ? -1 : 1;
        case 'ArrowLeft':
          return rtl ? 1 : -1;
        case 'ArrowDown':
          return COLUMNS;
        case 'ArrowUp':
          return -COLUMNS;
        default:
          return null;
      }
    })();
    if (step !== null) {
      event.preventDefault();
      focusCell(active + step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusCell(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusCell(emojis.length - 1);
    }
  };

  return (
    <div className={styles['picker']}>
      <input
        type="search"
        className={styles['search']}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        placeholder={t('emoji.search')}
        aria-label={t('emoji.search')}
        dir="auto"
      />
      {needle === '' && recent.length > 0 ? (
        <div className={styles['recent']} role="group" aria-label={t('emoji.recent')}>
          {recent.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={styles['cell']}
              aria-label={emoji}
              onClick={() => choose(emoji)}
            >
              <span aria-hidden="true">{emoji}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className={styles['tabs']}>
        {EMOJI_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={cx(styles['tab'], c.id === categoryId && styles['tabActive'])}
            aria-label={t(`emoji.cat.${c.id}`)}
            aria-pressed={c.id === categoryId}
            onClick={() => {
              setCategoryId(c.id);
              setActive(0);
            }}
          >
            <span aria-hidden="true">{c.emojis[0]}</span>
          </button>
        ))}
      </div>
      {needle !== '' && emojis.length === 0 ? (
        <p role="status" className={styles['none']}>
          {t('emoji.noResults')}
        </p>
      ) : null}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the handler only moves roving focus between the real buttons inside */}
      <div
        className={styles['grid']}
        role="group"
        aria-label={t('emoji.grid')}
        onKeyDown={onGridKeyDown}
      >
        {emojis.map((emoji, index) => (
          <button
            key={emoji}
            ref={(node) => {
              cells.current[index] = node;
            }}
            type="button"
            className={cx(styles['cell'], emoji === value && styles['cellSelected'])}
            tabIndex={index === active ? 0 : -1}
            aria-pressed={emoji === value}
            aria-label={emoji}
            onFocus={() => setActive(index)}
            onClick={() => choose(emoji)}
          >
            <span aria-hidden="true">{emoji}</span>
          </button>
        ))}
      </div>
      {value ? (
        <Button variant="ghost" size="sm" onClick={() => choose(null)}>
          {t('header.removeIcon')}
        </Button>
      ) : null}
    </div>
  );
}
