import { useEffect, useState, type ReactNode } from 'react';
import {
  ACCENTS,
  CALENDARS,
  DENSITIES,
  DIGITS,
  LANGUAGES,
  ROW_OPEN_MODES,
  THEMES,
} from '@/core/model/schema';
import { useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { FEATURE_KEYS } from '@/core/lib/features';
import { useFeaturesStore } from '@/store/featuresStore';
import type { MessageKey } from '@/i18n';
import { GLASS_PREFERENCES } from '@/core/lib/glass';
import { AMBIENT_LEVELS, useGlassMode } from '@/ui/glass';
import { Dialog } from '@/ui/Dialog';
import { SegmentedControl } from '@/ui/SegmentedControl';
import styles from './SettingsDialog.module.css';
import { platform } from '@/platform';
import type { RuntimeInfo } from '@/platform/types';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles['row']}>
      <span className={styles['rowLabel']}>{label}</span>
      {children}
    </div>
  );
}

export function SettingsDialog() {
  const t = useT();
  const open = useUiStore((s) => s.settingsOpen);
  const setOpen = useUiStore((s) => s.setSettingsOpen);
  const prefs = useSettingsStore();
  const update = prefs.update;
  const glass = useGlassMode();
  const flags = useFeaturesStore((s) => s.flags);
  const setFeature = useFeaturesStore((s) => s.set);
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfo | null>(null);
  const [persistentStorage, setPersistentStorage] = useState<boolean | null>(null);

  useEffect(() => {
    if (!open || !platform.isDesktop) return;
    void platform
      .runtimeInfo()
      .then(setRuntimeInfo)
      .catch(() => setRuntimeInfo(null));
    try {
      const stored = localStorage.getItem('daftar.desktop.persist');
      setPersistentStorage(stored === 'granted' ? true : stored === 'denied' ? false : null);
    } catch {
      setPersistentStorage(null);
    }
  }, [open]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Content
        title={t('settings.title')}
        description={t('settings.description')}
        closeLabel={t('common.close')}
      >
        <div className={styles['rows']}>
          <Row label={t('settings.language')}>
            <SegmentedControl
              label={t('settings.language')}
              value={prefs.language}
              onValueChange={(value) => update('language', value)}
              options={LANGUAGES.map((value) => ({ value, label: t(`settings.lang.${value}`) }))}
            />
          </Row>
          <Row label={t('settings.theme')}>
            <SegmentedControl
              label={t('settings.theme')}
              value={prefs.theme}
              onValueChange={(value) => update('theme', value)}
              options={THEMES.map((value) => ({ value, label: t(`settings.theme.${value}`) }))}
            />
          </Row>
          <Row label={t('settings.calendar')}>
            <SegmentedControl
              label={t('settings.calendar')}
              value={prefs.calendar}
              onValueChange={(value) => update('calendar', value)}
              options={CALENDARS.map((value) => ({
                value,
                label: t(`settings.calendar.${value}`),
              }))}
            />
          </Row>
          <Row label={t('settings.digits')}>
            <SegmentedControl
              label={t('settings.digits')}
              value={prefs.digits}
              onValueChange={(value) => update('digits', value)}
              options={DIGITS.map((value) => ({ value, label: t(`settings.digits.${value}`) }))}
            />
          </Row>
          <Row label={t('settings.accent')}>
            <SegmentedControl
              variant="swatch"
              label={t('settings.accent')}
              value={prefs.accent}
              onValueChange={(value) => update('accent', value)}
              options={ACCENTS.map((value) => ({
                value,
                label: null,
                ariaLabel: t(`settings.accent.${value}`),
              }))}
            />
          </Row>
          <Row label={t('settings.glass')}>
            <SegmentedControl
              label={t('settings.glass')}
              value={glass.preference}
              onValueChange={glass.setPreference}
              options={GLASS_PREFERENCES.map((value) => ({
                value,
                label: t(`settings.glass.${value}`),
              }))}
            />
          </Row>
          <p className={styles['hint']}>{t('settings.glass.hint')}</p>
          <Row label={t('settings.ambient')}>
            <SegmentedControl
              label={t('settings.ambient')}
              value={glass.ambient}
              onValueChange={glass.setAmbient}
              options={AMBIENT_LEVELS.map((value) => ({
                value,
                label: t(`settings.ambient.${value}`),
              }))}
            />
          </Row>
          <Row label={t('settings.density')}>
            <SegmentedControl
              label={t('settings.density')}
              value={prefs.density}
              onValueChange={(value) => update('density', value)}
              options={DENSITIES.map((value) => ({ value, label: t(`settings.density.${value}`) }))}
            />
          </Row>
          <Row label={t('settings.rowOpen')}>
            <SegmentedControl
              label={t('settings.rowOpen')}
              value={prefs.rowOpen}
              onValueChange={(value) => update('rowOpen', value)}
              options={ROW_OPEN_MODES.map((value) => ({
                value,
                label: t(`settings.rowOpen.${value}`),
              }))}
            />
          </Row>
        </div>
        <section className={styles['features']} aria-labelledby="settings-features-title">
          <h3 id="settings-features-title" className={styles['featuresTitle']}>
            {t('settings.features')}
          </h3>
          <p className={styles['hint']}>{t('settings.features.hint')}</p>
          {FEATURE_KEYS.map((key) => (
            <div key={key} className={styles['feature']}>
              <input
                type="checkbox"
                id={`feature-${key}`}
                checked={flags[key]}
                aria-describedby={`feature-${key}-desc`}
                onChange={(event) => setFeature(key, event.target.checked)}
              />
              <span className={styles['featureText']}>
                <label htmlFor={`feature-${key}`}>{t(`feature.${key}` as MessageKey)}</label>
                <span id={`feature-${key}-desc`} className={styles['hint']}>
                  {t(`feature.${key}.desc` as MessageKey)}
                </span>
              </span>
            </div>
          ))}
        </section>
        {platform.isDesktop ? (
          <section className={styles['features']} aria-labelledby="settings-desktop-title">
            <h3 id="settings-desktop-title" className={styles['featuresTitle']}>
              {t('desktop.about')}
            </h3>
            <p className={styles['hint']}>{t('desktop.aboutDescription')}</p>
            <div className={styles['feature']}>
              <span className={styles['featureText']}>
                <strong>
                  {runtimeInfo?.portable ? t('desktop.portable') : t('desktop.installed')}
                </strong>
                <span className={styles['hint']}>
                  {t('desktop.appVersionValue', {
                    value: runtimeInfo?.version ?? t('desktop.unknown'),
                  })}
                </span>
                <span className={styles['hint']}>
                  {t('desktop.webviewVersionValue', {
                    value: runtimeInfo?.webview2Version ?? t('desktop.unknown'),
                  })}
                </span>
                {runtimeInfo?.warning ? (
                  <span className={styles['hint']} role="status">
                    {t('desktop.portableFallback')}
                  </span>
                ) : null}
                <span className={styles['hint']} role="status">
                  {persistentStorage === true
                    ? t('desktop.storageGranted')
                    : persistentStorage === false
                      ? t('desktop.storageDenied')
                      : t('desktop.storageTitle')}
                </span>
              </span>
            </div>
            {runtimeInfo ? (
              <div className={styles['feature']}>
                <span className={styles['featureText']}>
                  <strong>{t('desktop.dataFolder')}</strong>
                  <span className={styles['hint']} dir="ltr">
                    {runtimeInfo.dataDir}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void platform.openDataFolder().catch(() => undefined)}
                >
                  {t('desktop.openDataFolder')}
                </button>
              </div>
            ) : null}
          </section>
        ) : null}
      </Dialog.Content>
    </Dialog.Root>
  );
}
