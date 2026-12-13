import { ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { newId } from '@/core/model/ids';
import type { Page } from '@/core/model/types';
import { assetRepo } from '@/core/repo/assetRepo';
import { ALLOWED_IMAGE_TYPES } from '@/core/io/imageTypes';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { Button } from '@/ui/Button';
import { Popover } from '@/ui/Popover';
import styles from './Cover.module.css';
import { setPageCover } from './pageOptions';

export const COVER_GRADIENTS = ['dawn', 'ocean', 'forest', 'dusk', 'rose', 'sand', 'slate', 'aurora'] as const;
const MAX_COVER_WIDTH = 1600;

/** Downscales to at most 1600 px wide JPEG: covers are decoration, not an archive of originals. */
async function toCoverBlob(file: File): Promise<Blob | null> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) return null;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_COVER_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
}

function useCoverUrl(cover: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!cover?.startsWith('asset:')) {
      setUrl(null);
      return undefined;
    }
    let objectUrl: string | null = null;
    let cancelled = false;
    void assetRepo.get(cover.slice(6)).then((asset) => {
      if (cancelled || !asset) return;
      objectUrl = URL.createObjectURL(asset.blob);
      setUrl(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [cover]);
  return url;
}

function CoverPicker({ page, children }: { page: Page; children: React.ReactNode }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);

  const upload = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const blob = await toCoverBlob(file);
      if (!blob) throw new Error('unsupported');
      const id = newId();
      await assetRepo.put({ id, pageId: page.id, name: 'cover.jpg', type: 'image/jpeg', size: blob.size, blob, createdAt: Date.now() });
      setPageCover(page.id, `asset:${id}`);
      setOpen(false);
    } catch {
      useUiStore.getState().pushToast({ key: 'cover.uploadFailed', tone: 'danger' });
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Content label={t('cover.picker')}>
        <div className={styles['picker']}>
          <p className={styles['pickerTitle']}>{t('cover.gradients')}</p>
          <div className={styles['swatches']}>
            {COVER_GRADIENTS.map((name) => (
              <button
                key={name}
                type="button"
                className={styles['swatch']}
                style={{ background: `var(--cover-${name})` }}
                aria-label={t(`cover.g.${name}` as MessageKey)}
                aria-pressed={page.cover === `gradient:${name}`}
                onClick={() => {
                  setPageCover(page.id, `gradient:${name}`);
                  setOpen(false);
                }}
              />
            ))}
          </div>
          <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => void upload(e.target.files?.[0])} />
          <Button onClick={() => fileRef.current?.click()}>
            <ImagePlus size={15} aria-hidden="true" />
            {t('cover.upload')}
          </Button>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}

/** Cover strip with change/remove, or an "Add cover" button when the page has none. Hidden for locked pages' controls. */
export function Cover({ page }: { page: Page }) {
  const t = useT();
  const url = useCoverUrl(page.cover);
  const locked = page.locked === true;

  if (!page.cover) {
    return locked ? null : (
      <div className={styles['addRow']} data-chrome data-print-hide>
        <CoverPicker page={page}>
          <Button variant="ghost" size="sm">
            <ImagePlus size={15} aria-hidden="true" />
            {t('cover.add')}
          </Button>
        </CoverPicker>
      </div>
    );
  }

  const gradient = page.cover.startsWith('gradient:') ? page.cover.slice(9) : null;
  const background = gradient ? `var(--cover-${gradient})` : url ? `url(${url})` : undefined;
  return (
    <div className={styles['cover']} style={background ? { backgroundImage: background } : undefined} role="img" aria-label={t('cover.label')}>
      {locked ? null : (
        <div className={styles['coverActions']} data-print-hide>
          <CoverPicker page={page}>
            <Button size="sm">{t('cover.change')}</Button>
          </CoverPicker>
          <Button size="sm" onClick={() => setPageCover(page.id, null)}>
            <Trash2 size={14} aria-hidden="true" />
            {t('cover.remove')}
          </Button>
        </div>
      )}
    </div>
  );
}
