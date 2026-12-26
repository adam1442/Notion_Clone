import { platform } from '@/app/services';

/** Younger files may belong to another running IDE window that has not read them yet. */
const MIN_AGE_MS = 5 * 60_000;

/** Deletes pictures left behind by hosts that were killed or crashed. */
export async function removeOldPreviewPngs(dir: string, now = Date.now()): Promise<void> {
  try {
    const fs = platform().fs;
    for (const e of await fs.readDir(dir)) {
      if (e.kind === 'file' && /^xaml-preview-.*\.png$/i.test(e.name) && now - e.mtimeMs > MIN_AGE_MS) await fs.remove(e.path).catch(() => undefined);
    }
  } catch {
    /* cleanup is best effort */
  }
}
