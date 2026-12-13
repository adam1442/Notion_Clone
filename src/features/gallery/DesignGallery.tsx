import { Bold, Italic, Link2, Search, Settings, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { GlassPreference } from '@/core/lib/glass';
import { useSettingsStore } from '@/store/settingsStore';
import { Button } from '@/ui/Button';
import { LogoMark } from '@/ui/brand/Logo';
import { EMPTY_KINDS, EmptyState } from '@/ui/empty/EmptyState';
import { GlassSurface, glassClass, useGlassMode } from '@/ui/glass';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { SegmentedControl } from '@/ui/SegmentedControl';
import dbStyles from '@/features/database/database.module.css';
import paletteStyles from '@/features/command/CommandPalette.module.css';
import dialogStyles from '@/ui/Dialog.module.css';
import menuStyles from '@/ui/menu.module.css';
import toastStyles from '@/ui/Toast.module.css';
import tipStyles from '@/ui/Tooltip.module.css';
import '@/features/editor/editor.css';
import styles from './gallery.module.css';

/*
 * Dev-only Design Gallery (#/_design). Only reachable in `vite` dev or `vite build --mode gallery`
 * (routes.tsx); production builds contain none of this. Its strings are developer tooling and
 * deliberately live here instead of in the product catalogues. `?harness=1` hides the controls and
 * marks the stage ready: that is what scripts/check-glass-contrast.ts and the visual suite drive.
 */
const BACKDROPS = [
  'ambient',
  'white',
  'black',
  'checker',
  'red',
  'green',
  'blue',
  'noise',
] as const;
type Backdrop = (typeof BACKDROPS)[number];
const MODES: readonly GlassPreference[] = ['full', 'reduced', 'off'];

const SHORTCUT = '⌘L';
const isBackdrop = (v: string | null): v is Backdrop => BACKDROPS.some((b) => b === v);

export default function DesignGallery() {
  const [params, setParams] = useSearchParams();
  const harness = params.get('harness') === '1';
  const glass = useGlassMode();
  const settings = useSettingsStore();
  const bgParam = params.get('bg');
  const bg: Backdrop = isBackdrop(bgParam) ? bgParam : 'ambient';
  const [text, setText] = useState('Daftar');

  // URL -> app state (the URL is the single source of truth so every state is linkable).
  const themeParam = params.get('theme');
  const langParam = params.get('lang');
  const glassParam = params.get('glass');
  useEffect(() => {
    const s = useSettingsStore.getState();
    if ((themeParam === 'light' || themeParam === 'dark') && s.theme !== themeParam)
      s.update('theme', themeParam);
    if ((langParam === 'fa' || langParam === 'en') && s.language !== langParam)
      s.update('language', langParam);
  }, [themeParam, langParam]);
  useEffect(() => {
    if (glassParam === 'full' || glassParam === 'reduced' || glassParam === 'off')
      glass.setPreference(glassParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply only when the URL value changes
  }, [glassParam]);

  const [ready, setReady] = useState(false);
  useEffect(() => {
    void document.fonts.ready.then(() => requestAnimationFrame(() => setReady(true)));
  }, []);

  const set = (key: string, value: string): void => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };
  const fa = settings.language === 'fa';
  const L = (en: string, faText: string): string => (fa ? faText : en);

  return (
    <div className={styles['page']} data-harness-ready={ready && harness ? '' : undefined}>
      {harness ? null : (
        <GlassSurface className={styles['panel']} tone="strong" elevation={2} radius="m">
          <SegmentedControl
            label="Theme"
            value={settings.theme === 'dark' ? 'dark' : 'light'}
            onValueChange={(v) => set('theme', v)}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
          <SegmentedControl
            label="Language"
            value={settings.language}
            onValueChange={(v) => set('lang', v)}
            options={[
              { value: 'fa', label: 'فارسی' },
              { value: 'en', label: 'English' },
            ]}
          />
          <SegmentedControl
            label="Glass"
            value={glass.preference === 'auto' ? 'full' : glass.preference}
            onValueChange={(v) => set('glass', v)}
            options={MODES.map((m) => ({ value: m, label: m }))}
          />
          <SegmentedControl
            label="Backdrop"
            value={bg}
            onValueChange={(v) => set('bg', v)}
            options={BACKDROPS.map((b) => ({ value: b, label: b }))}
          />
        </GlassSurface>
      )}

      <div className={styles['stage']} data-bg={bg}>
        <div className={styles['grid']}>
          <GlassSurface
            data-glass-sample="toolbar"
            className={styles['sample']}
            tone="strong"
            elevation={1}
          >
            <p className={styles['caption']}>{L('Toolbar', 'نوار ابزار')}</p>
            <div className={styles['row']}>
              <IconButton label={L('Search', 'جست‌وجو')} tooltip={false}>
                <Search size={16} aria-hidden="true" />
              </IconButton>
              <IconButton label={L('Favorite', 'نشان‌شده')} tooltip={false}>
                <Star size={16} aria-hidden="true" />
              </IconButton>
              <IconButton label={L('Settings', 'تنظیمات')} tooltip={false}>
                <Settings size={16} aria-hidden="true" />
              </IconButton>
              <Button variant="ghost" size="sm">
                {L('Share', 'اشتراک‌گذاری')}
              </Button>
              <Button variant="secondary" size="sm">
                {L('Duplicate', 'تکثیر')}
              </Button>
              <Button variant="primary" size="sm">
                {L('Publish', 'انتشار')}
              </Button>
              <Button variant="secondary" size="sm" disabled>
                {L('Disabled', 'غیرفعال')}
              </Button>
            </div>
            <SegmentedControl
              label={L('Density', 'تراکم')}
              value="a"
              onValueChange={() => undefined}
              options={[
                { value: 'a', label: L('Comfortable', 'راحت') },
                { value: 'b', label: L('Compact', 'فشرده') },
              ]}
            />
          </GlassSurface>

          <div
            data-glass-sample="menu"
            className={`${menuStyles['content']} ${glassClass('strong', 2)} ${styles['static']}`}
            role="menu"
            aria-label="menu"
          >
            <div className={menuStyles['label']}>{L('Page', 'صفحه')}</div>
            <div className={menuStyles['item']} role="menuitem" tabIndex={-1}>
              <span className={menuStyles['icon']}>
                <Link2 size={16} aria-hidden="true" />
              </span>
              {L('Copy link', 'کپی پیوند')}
              <span className={menuStyles['shortcut']}>{SHORTCUT}</span>
            </div>
            <div className={menuStyles['item']} role="menuitem" data-highlighted="" tabIndex={-1}>
              <span className={menuStyles['icon']}>
                <Star size={16} aria-hidden="true" />
              </span>
              {L('Add to favorites', 'افزودن به نشان‌شده‌ها')}
            </div>
            <div className={menuStyles['separator']} />
            <div
              className={`${menuStyles['item']} ${menuStyles['danger']}`}
              role="menuitem"
              tabIndex={-1}
            >
              <span className={menuStyles['icon']}>
                <Trash2 size={16} aria-hidden="true" />
              </span>
              {L('Move to trash', 'انتقال به سطل زباله')}
            </div>
          </div>

          <div
            data-glass-sample="tooltip"
            className={`${tipStyles['content']} ${glassClass('strong', 1)}`}
          >
            {L('Open the command palette', 'باز کردن پالت فرمان')}
          </div>

          <div
            data-glass-sample="toast"
            className={`${toastStyles['toast']} ${toastStyles['info']} ${glassClass('strong', 2)} ${styles['toastRow']}`}
          >
            <Settings size={16} aria-hidden="true" className={toastStyles['icon']} />
            <p className={toastStyles['message']}>
              {L(
                'Visual effects reduced for smoother performance',
                'جلوه‌های بصری برای روانی بیشتر کاهش یافت',
              )}
            </p>
            <button type="button" className={toastStyles['action']}>
              {L('Undo', 'بازگردانی')}
            </button>
          </div>

          <GlassSurface
            data-glass-sample="tabs"
            className={styles['sample']}
            tone="strong"
            elevation={1}
            radius="m"
          >
            <div className={dbStyles['tabList']} role="tablist" aria-label={L('Views', 'نماها')}>
              <button type="button" role="tab" aria-selected="true" className={dbStyles['tab']}>
                {L('Table', 'جدول')}
              </button>
              <button type="button" role="tab" aria-selected="false" className={dbStyles['tab']}>
                {L('Board', 'تخته')}
              </button>
              <button type="button" role="tab" aria-selected="false" className={dbStyles['tab']}>
                {L('List', 'فهرست')}
              </button>
            </div>
          </GlassSurface>

          <div
            data-glass-sample="palette"
            className={`${paletteStyles['content']} ${glassClass('strong', 3)} ${styles['static']}`}
          >
            <div className={paletteStyles['inputRow']}>
              <Search size={16} aria-hidden="true" className={paletteStyles['inputIcon']} />
              <input
                className={paletteStyles['input']}
                aria-label={L('Search', 'جست‌وجو')}
                placeholder={L(
                  'Search pages or type a command…',
                  'جست‌وجوی صفحه‌ها یا نوشتن فرمان…',
                )}
              />
            </div>
            <div className={paletteStyles['list']} style={{ blockSize: 'auto' }}>
              <div className={paletteStyles['item']} data-selected="true" aria-selected="true">
                <span className={paletteStyles['itemBody']}>
                  <span className={paletteStyles['itemTitle']}>
                    {L('Weekly planning', 'برنامه‌ریزی هفتگی')}
                  </span>
                </span>
              </div>
              <div className={paletteStyles['item']}>
                <span className={paletteStyles['itemBody']}>
                  <span className={paletteStyles['itemTitle']}>
                    {L('Reading list', 'فهرست مطالعه')}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div
            data-glass-sample="sheet"
            className={`${dialogStyles['content']} ${dialogStyles['md']} ${glassClass('strong', 3)} ${styles['static']}`}
          >
            <header className={dialogStyles['header']}>
              <div>
                <h2 className={dialogStyles['title']}>{L('Rename page', 'تغییر نام صفحه')}</h2>
                <p className={dialogStyles['description']}>
                  {L('Choose a short, clear title.', 'یک عنوان کوتاه و روشن انتخاب کنید.')}
                </p>
              </div>
            </header>
            <Input
              aria-label={L('Title', 'عنوان')}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={L('Untitled', 'بدون عنوان')}
            />
            <Input
              aria-label={L('Empty field', 'فیلد خالی')}
              placeholder={L('Placeholder text', 'متن راهنما')}
              style={{ marginBlockStart: 8 }}
            />
            <div className={styles['row']} style={{ marginBlockStart: 12 }}>
              <Button variant="primary">{L('Save', 'ذخیره')}</Button>
              <Button variant="secondary">{L('Cancel', 'انصراف')}</Button>
            </div>
          </div>

          <div
            data-glass-sample="bubble"
            className={`dc-bubble ${glassClass('strong', 1)}`}
            style={{
              position: 'relative',
              inset: 'auto',
              animation: 'none',
              inlineSize: 'fit-content',
            }}
          >
            <IconButton label={L('Bold', 'پررنگ')} size="sm" tooltip={false}>
              <Bold size={15} aria-hidden="true" />
            </IconButton>
            <IconButton label={L('Italic', 'کج')} size="sm" tooltip={false}>
              <Italic size={15} aria-hidden="true" />
            </IconButton>
            <span className="dc-bubble-sep" role="separator" aria-orientation="vertical" />
            <button type="button" className="dc-bubble-turn">
              {L('Text', 'متن')}
            </button>
          </div>

          <GlassSurface
            data-glass-sample="sidebar"
            className={styles['sample']}
            tone="default"
            elevation={2}
            radius="l"
          >
            <p className={styles['caption']}>{L('Pages', 'صفحه‌ها')}</p>
            <Button variant="ghost" size="sm">
              {L('Search', 'جست‌وجو')}
            </Button>
            <Button variant="ghost" size="sm">
              {L('Weekly planning', 'برنامه‌ریزی هفتگی')}
            </Button>
            <p className={styles['caption']}>{L('No favorites yet.', 'هنوز موردی نیست.')}</p>
          </GlassSurface>
        </div>

        <div
          className={`${styles['paper']} ${styles['brand']}`}
          style={{ marginBlockStart: 24 }}
          data-glass-skip
        >
          <LogoMark size={48} />
          <LogoMark size={24} variant="mono" />
          <LogoMark size={16} />
        </div>

        <div
          className={`${styles['paper']} ${styles['empties']}`}
          style={{ marginBlockStart: 24 }}
          data-glass-skip
        >
          {EMPTY_KINDS.map((kind) => (
            <EmptyState key={kind} kind={kind} onAction={() => undefined} />
          ))}
        </div>
      </div>
    </div>
  );
}
