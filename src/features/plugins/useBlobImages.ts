import { useEffect, useMemo, useState } from 'react';
import { collectRelativeImages } from '@/ui/markdown';
import { imageMime } from './assets';

/**
 * Loads the package-relative images of a Markdown document as `blob:` URLs and revokes them when the document changes or the
 * view unmounts. Returns the `resolveImage` function the `<Markdown>` component expects.
 */
export function useBlobImages(source: string | null, read: (path: string) => Promise<Uint8Array | null>): (path: string) => string | undefined {
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map());
  const paths = useMemo(() => (source ? collectRelativeImages(source).slice(0, 40) : []), [source]);

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    setUrls(new Map());
    void (async () => {
      const next = new Map<string, string>();
      for (const path of paths) {
        const mime = imageMime(path);
        const bytes = mime ? await read(path) : null;
        if (cancelled) return;
        if (!bytes || !mime) continue;
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
        created.push(url);
        next.set(path, url);
      }
      if (!cancelled) setUrls(next);
      else created.forEach((u) => URL.revokeObjectURL(u));
    })();
    return () => {
      cancelled = true;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
    // `read` is intentionally not a dependency: callers pass a closure over the same plugin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths]);

  return useMemo(() => (path: string) => urls.get(path), [urls]);
}
