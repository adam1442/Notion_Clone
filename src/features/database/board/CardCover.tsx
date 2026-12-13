import { useEffect, useRef, useState } from 'react';
import { findFirstImage } from '@/core/editor/docQuery';
import type { Page } from '@/core/model/types';
import { getAssetUrl } from '@/features/editor/assets';
import styles from './board.module.css';

/**
 * First image block of the row page as a card cover. Lazy twice over: the page JSON is only
 * scanned and the asset only read from IndexedDB once the card scrolls near the viewport
 * (IntersectionObserver; browsers without it load immediately). Decorative: the card title is the
 * accessible name, so the image has an empty alt.
 */
export function CardCover({ row }: { row: Page }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const image = findFirstImage(row.content);
    if (!image) {
      setUrl(null);
      return;
    }
    if (image.assetId === null) {
      setUrl(image.src);
      return;
    }
    let cancelled = false;
    void getAssetUrl(image.assetId).then((resolved) => {
      if (!cancelled) setUrl(resolved ?? image.src);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, row.content]);

  return (
    <div ref={hostRef} className={styles['cover']} data-loaded={url ? 'true' : undefined}>
      {url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} /> : null}
    </div>
  );
}
