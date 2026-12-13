import { LayoutPanelLeft } from 'lucide-react';
import type { CardSize } from '@/core/model/database';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Popover } from '@/ui/Popover';
import { SegmentedControl } from '@/ui/SegmentedControl';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';

const SIZES: readonly CardSize[] = ['S', 'M', 'L'];

/** Per-view options of the calendar, gallery and timeline (date property, card size, cover, card properties). */
export function PowerViewSettings({ ctrl }: { ctrl: DatabaseController }) {
  const t = useT();
  const { view } = ctrl;
  const dateProps = ctrl.properties.filter((p) => p.type === 'date');
  const gallery = view.galleryConfig ?? { cardSize: 'M' as CardSize, cardProps: [], showCover: true };
  const dateValue =
    (view.type === 'calendar' ? view.calendarConfig?.dateProp : view.timelineConfig?.dateProp) ?? '';

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={styles['toolButton']} aria-label={t('db.vs.button')}>
          <LayoutPanelLeft size={14} aria-hidden="true" />
          <span>{t('db.vs.button')}</span>
        </button>
      </Popover.Trigger>
      <Popover.Content label={t('db.vs.title')} className={styles['popoverWide']} align="end">
        <div className={styles['panel']}>
          {view.type === 'calendar' || view.type === 'timeline' ? (
            <label className={styles['formRow']}>
              <span className={styles['formLabel']}>{t('vs.dateProp')}</span>
              <select
                className={styles['select']}
                value={dateValue}
                onChange={(event) => {
                  const dateProp = event.target.value === '' ? null : event.target.value;
                  if (view.type === 'calendar') ctrl.setCalendarConfig({ dateProp });
                  else ctrl.setTimelineConfig({ dateProp });
                }}
              >
                <option value="">{t('vs.none')}</option>
                {dateProps.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {view.type === 'gallery' ? (
            <>
              <div className={styles['formRow']}>
                <span className={styles['formLabel']}>{t('gal.size')}</span>
                <SegmentedControl<CardSize>
                  label={t('gal.size')}
                  value={gallery.cardSize}
                  onValueChange={(cardSize) => ctrl.setGalleryConfig({ cardSize })}
                  options={SIZES.map((size) => ({ value: size, label: t(`db.vs.size.${size}` as MessageKey) }))}
                />
              </div>
              <label className={styles['check']}>
                <input
                  type="checkbox"
                  checked={gallery.showCover}
                  onChange={(event) => ctrl.setGalleryConfig({ showCover: event.target.checked })}
                />
                {t('gal.cover')}
              </label>
              <fieldset className={styles['panel']}>
                <legend className={styles['formLabel']}>{t('gal.props')}</legend>
                {ctrl.properties
                  .filter((p) => p.type !== 'title')
                  .map((p) => (
                    <label key={p.id} className={styles['check']}>
                      <input
                        type="checkbox"
                        checked={gallery.cardProps.includes(p.id)}
                        onChange={(event) =>
                          ctrl.setGalleryConfig({
                            cardProps: event.target.checked
                              ? [...gallery.cardProps, p.id]
                              : gallery.cardProps.filter((id) => id !== p.id),
                          })
                        }
                      />
                      {p.name}
                    </label>
                  ))}
              </fieldset>
            </>
          ) : null}
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
