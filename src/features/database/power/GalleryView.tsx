import { Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { GalleryConfig } from '@/core/model/database';
import { useT } from '@/i18n/useT';
import { CellDisplay } from '../CellDisplay';
import { CardCover } from '../board/CardCover';
import { useDbFormat } from '../format';
import styles from '../database.module.css';
import power from './power.module.css';
import type { PowerViewProps } from './CalendarView';

const DEFAULT_CONFIG: GalleryConfig = { cardSize: 'M', cardProps: [], showCover: true };

/**
 * Card grid. Each card is an <article> whose title is the only interactive element (a button whose
 * hit area is stretched over the card), so there are no nested controls and one tab stop per card.
 * `content-visibility: auto` keeps large galleries cheap to paint.
 */
export default function GalleryView({ ctrl, onOpenRow, newRequest }: PowerViewProps) {
  const t = useT();
  const fmt = useDbFormat();
  const config = ctrl.view.galleryConfig ?? DEFAULT_CONFIG;
  const shown = config.cardProps
    .map((id) => ctrl.columns.find((p) => p.id === id) ?? ctrl.properties.find((p) => p.id === id))
    .filter((p) => p !== undefined && p.type !== 'title');

  const create = (): void => {
    const id = ctrl.addRowFromTemplate(ctrl.view.defaultTemplateId ?? null);
    if (id) onOpenRow(id);
  };
  const first = useRef(newRequest);
  useEffect(() => {
    if (newRequest !== first.current) {
      first.current = newRequest;
      create();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts only to the toolbar's "New" counter
  }, [newRequest]);

  return (
    <ul className={power['gallery']} data-size={config.cardSize} aria-label={t('gal.label')}>
      {ctrl.rows.map((row) => {
        const title = row.title.trim() === '' ? t('page.untitled') : row.title;
        return (
          <li key={row.id} className={power['galleryItem']}>
            <article className={power['galleryCard']}>
              {config.showCover ? <CardCover row={row} /> : null}
              <div className={power['galleryBody']}>
                <button type="button" className={power['galleryTitle']} dir="auto" onClick={() => onOpenRow(row.id)}>
                  {title}
                </button>
                {shown.map((prop) =>
                  prop ? (
                    <div key={prop.id} className={power['galleryProp']}>
                      <CellDisplay
                        prop={prop}
                        value={row.props[prop.id] ?? null}
                        rowTitle={row.title}
                        fmt={fmt}
                        wrap
                      />
                    </div>
                  ) : null,
                )}
              </div>
            </article>
          </li>
        );
      })}
      <li className={power['galleryItem']}>
        <button type="button" className={power['galleryAdd']} onClick={create}>
          <Plus size={16} aria-hidden="true" />
          {t('db.toolbar.new')}
        </button>
      </li>
      {ctrl.rows.length === 0 ? <li className={styles['emptyHint']}>{t('gal.empty')}</li> : null}
    </ul>
  );
}
