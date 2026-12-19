import { platform } from '@/app/services';
import { basename, dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { usePreview } from './store';

/** Copies the current preview PNG to the clipboard (transparent background kept; the checker/white/dark backdrop is only CSS). */
export async function copyPreviewImage(): Promise<void> {
  const img = usePreview.getState().image;
  if (!img) return void notify({ kind: 'info', title: 'XAML preview', message: 'Nothing rendered yet.', timeoutMs: 2500 });
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': img.blob })]);
    notify({ kind: 'info', title: 'XAML preview', message: 'Image copied to the clipboard.', timeoutMs: 2000 });
  } catch (e) {
    notify({ kind: 'warning', title: 'Copy image failed', message: `${e instanceof Error ? e.message : String(e)} — use “Save PNG” instead.`, timeoutMs: 4000 });
  }
}

export async function savePreviewPng(): Promise<void> {
  const { image, path } = usePreview.getState();
  if (!image) return void notify({ kind: 'info', title: 'XAML preview', message: 'Nothing rendered yet.', timeoutMs: 2500 });
  const base = path ? basename(path).replace(/\.xaml$/i, '') : 'preview';
  const target = await platform().dialog.saveAs({ defaultPath: path ? join(dirname(path), `${base}.png`) : `${base}.png` });
  if (!target) return;
  try {
    await platform().fs.writeBytes(target, new Uint8Array(await image.blob.arrayBuffer()));
    notify({ kind: 'info', title: 'XAML preview', message: `Saved ${basename(target)}`, timeoutMs: 2500 });
  } catch (e) {
    notify({ kind: 'error', title: 'Save PNG failed', message: e instanceof Error ? e.message : String(e) });
  }
}
