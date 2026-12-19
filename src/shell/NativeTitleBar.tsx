import { APP_NAME } from '@/app/brand';
import appIcon from '@/assets/brand/app-icon-64.png';
import { WindowControls } from './toolbarWidgets';

/** True only inside the Tauri desktop shell (decorations are off there, so the app draws the title bar). */
export const IS_NATIVE = typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

/** The Kekenik app icon (the same artwork as src-tauri/icons and packaging/icon-source.png). `pointer-events: none` keeps drags on the drag region. */
export function AppMark() {
  return (
    <span className="app-mark" data-tauri-drag-region aria-hidden="true">
      <img src={appIcon} width={22} height={22} alt="" draggable={false} />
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
