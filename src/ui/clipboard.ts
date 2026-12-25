import { isElement, overlayDoc } from './overlayDoc';
/**
 * Clipboard access with fallbacks. `navigator.clipboard` needs a user gesture + secure context (`tauri://localhost`
 * qualifies in WebView2, `readText()` may show a one-time permission prompt); older/blocked paths fall back to
 * `document.execCommand`. Never throws.
 */
function legacyCopy(text: string): boolean {
  const active = isElement(overlayDoc().activeElement) ? (overlayDoc().activeElement as HTMLElement) : null;
  const ta = overlayDoc().createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  overlayDoc().body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = overlayDoc().execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  active?.focus({ preventScroll: true });
  return ok;
}

export async function writeClipboard(text: string): Promise<boolean> {
  try {
    await (overlayDoc().defaultView ?? window).navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopy(text);
  }
}

/** Resolves with the clipboard text, or null when reading is not permitted / unavailable. */
export async function readClipboard(): Promise<string | null> {
  try {
    return await (overlayDoc().defaultView ?? window).navigator.clipboard.readText();
  } catch {
    return null;
  }
}
