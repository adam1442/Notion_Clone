import { useState } from 'react';
import { normalizeText } from '@/core/search/normalize';
import { useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { Dialog } from '@/ui/Dialog';
import { Kbd } from '@/ui/Kbd';
import { isApplePlatform } from '@/ui/platform';
import styles from './ShortcutsDialog.module.css';
import { SHORTCUT_GROUPS } from './shortcuts';

function keyLabel(token: string): string {
  const apple = isApplePlatform();
  switch (token) {
    case 'Mod':
      return apple ? '⌘' : 'Ctrl';
    case 'Alt':
      return apple ? '⌥' : 'Alt';
    case 'Shift':
      return apple ? '⇧' : 'Shift';
    case 'Space':
      return '␣';
    default:
      return token;
  }
}

/** Lists every editor shortcut. Opened with Mod+/ (or ? outside text fields) or the top-bar button. */
export function ShortcutsDialog() {
  const t = useT();
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);
  const [query, setQuery] = useState('');
  const needle = normalizeText(query.trim());
  const groups = SHORTCUT_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => needle === '' || normalizeText(`${t(item.label)} ${item.keys.join(' ')} ${t(group.title)}`).includes(needle),
    ),
  })).filter((group) => group.items.length > 0);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <Dialog.Content
        title={t('ed.shortcuts.title')}
        description={t('ed.shortcuts.description')}
        closeLabel={t('common.close')}
      >
        <input
          type="search"
          className={styles['search']}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('sc.search')}
          aria-label={t('sc.search')}
          dir="auto"
        />
        {groups.length === 0 ? (
          <p role="status" className={styles['none']}>
            {t('sc.none')}
          </p>
        ) : null}
        <div className={styles['groups']}>
          {groups.map((group) => (
            <section
              key={group.title}
              aria-labelledby={`sc-${group.title}`}
              className={styles['group']}
            >
              <h3 id={`sc-${group.title}`} className={styles['heading']}>
                {t(group.title)}
              </h3>
              <ul className={styles['list']}>
                {group.items.map((item, index) => (
                  <li key={`${item.label}-${index}`} className={styles['row']}>
                    <span>{t(item.label)}</span>
                    <span className={styles['keys']} dir="ltr">
                      {item.keys.map((token) => (
                        <Kbd key={token}>{keyLabel(token)}</Kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
