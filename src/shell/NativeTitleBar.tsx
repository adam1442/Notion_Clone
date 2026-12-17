import { APP_NAME } from '@/app/brand';
import { WindowControls } from './toolbarWidgets';

/** True only inside the Tauri desktop shell (decorations are off there, so the app draws the title bar). */
export const IS_NATIVE = typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

/** The Kekenik "K" mark (matches packaging/icon-source.png). `pointer-events: none` keeps drags on the drag region. */
export function AppMark() {
  return (
    <span className="app-mark" data-tauri-drag-region aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 1024 1024">
        <defs>
          <linearGradient id="kk-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9B59E8" />
            <stop offset="1" stopColor="#3C8DEB" />
          </linearGradient>
        </defs>
        <rect width="1024" height="1024" rx="230" fill="url(#kk-mark)" />
        <path fill="#fff" d="M300 230h100v564H300zM400 560 690 230h122L520 512zM480 470 812 794H690L420 540z" />
      </svg>
    </span>
  );
}

/** Slim title bar for screens that have no main toolbar (Welcome). */
export function NativeTitleBar() {
  return (
    <header className="toolbar toolbar-slim" data-tauri-drag-region>
      <AppMark />
      <span className="toolbar-title" data-tauri-drag-region>{APP_NAME}</span>
      <div className="toolbar-drag" data-tauri-drag-region />
      <WindowControls />
    </header>
  );
}
