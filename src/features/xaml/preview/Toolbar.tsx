import { executeAction, shortcutOf } from '@/actions/registry';
import { useSetting, setSetting } from '@/features/settings/api';
import { promptDialog } from '@/features/explorer/dialogsUi';
import { IconButton } from '@/ui/IconButton';
import { menuSeparator, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { UiIcon } from '@/ui/icons/UiIcon';
import { copyPreviewImage, savePreviewPng } from './exportImage';
import { usePreviewHost } from './hostStore';
import { previewHost } from './hostClient';
import type { PreviewBackground } from './protocol';
import { sessionManager } from './runtime';
import { useSession, useSessionView } from './sessions';
import { SIZE_PRESETS, type RefreshMode } from './settings';
import { useSplitPreview } from './split';
import type { SizeMode, ZoomMode } from './viewPrefs';

const MODE_LABEL: Record<RefreshMode, string> = { onSave: 'On save', onTypeDebounced: 'While typing', manual: 'Manual' };
const BG_LABEL: Record<PreviewBackground, string> = { checker: 'Checkerboard', white: 'White', dark: 'Dark', transparent: 'Transparent' };
const CULTURES: [string, string][] = [['', 'Host default'], ['en-US', 'English (en-US)'], ['fa-IR', 'Persian (fa-IR)'], ['ar-SA', 'Arabic (ar-SA)'], ['he-IL', 'Hebrew (he-IL)'], ['de-DE', 'German (de-DE)'], ['ja-JP', 'Japanese (ja-JP)']];

function useMenu(build: () => MenuItem[]): (e: React.MouseEvent<HTMLButtonElement>) => void {
  return (e) => showMenuBelow(e.currentTarget, build());
}

/** Toolbar of ONE session (split pane or tool window). Every setting is that file's own and is remembered per file. */
export function PreviewToolbar({ path, compact }: { path: string | null; compact?: boolean }) {
  const v = useSessionView(path);
  const hasImage = useSession(path, (s) => !!s.image);
  const host = usePreviewHost((h) => h.state);
  const demo = usePreviewHost((h) => h.demo);
  const overrides = usePreviewHost((h) => !!h.capabilities?.includes('viewOverrides'));
  const mode = useSetting<RefreshMode>('xaml.preview.refresh');
  const split = useSplitPreview((x) => (path ? x.has(path) : false));
  const orient = useSplitPreview((x) => (path ? x.get(path).orient : 'side'));
  const set = (p: Parameters<typeof sessionManager.setView>[1]): void => { if (path) sessionManager.setView(path, p); };

  const refreshMenu = useMenu(() => (['onSave', 'onTypeDebounced', 'manual'] as RefreshMode[]).map((m) => ({ id: m, label: MODE_LABEL[m], checked: mode === m, radio: true, run: () => void setSetting('xaml.preview.refresh', m) })));
  const zoomMenu = useMenu(() => [
    ...([['fit', 'Fit to window'], ['100', '100 %'], ['200', '200 %']] as [ZoomMode, string][]).map(([m, l]) => ({ id: m, label: l, checked: v.zoomMode === m, radio: true, run: () => { set({ zoomMode: m }); if (path) sessionManager.setPan(path, 0, 0); } })),
    menuSeparator('z1'),
    { id: 'in', label: 'Zoom In', shortcut: '+', run: () => set({ zoomMode: 'custom', zoom: Math.min(16, v.zoom * 1.25) }) },
    { id: 'out', label: 'Zoom Out', shortcut: '-', run: () => set({ zoomMode: 'custom', zoom: Math.max(0.05, v.zoom / 1.25) }) },
  ]);
  const bgMenu = useMenu(() => (Object.keys(BG_LABEL) as PreviewBackground[]).map((b) => ({ id: b, label: BG_LABEL[b], checked: v.background === b, radio: true, run: () => set({ background: b }) })));
  const askCustom = async (): Promise<void> => {
    const { promptSize } = await import('./sizeDialog');
    const r = await promptSize(v.customW, v.customH);
    if (r) set({ sizeMode: 'custom', customW: r[0], customH: r[1] });
  };
  const sizeMenu = useMenu(() => {
    const setSize = (m: SizeMode, extra: Partial<typeof v> = {}): void => set({ sizeMode: m, ...extra });
    return [
      { id: 'doc', label: 'From XAML (Width/Height, d:DesignWidth/Height)', checked: v.sizeMode === 'doc', radio: true, run: () => setSize('doc') },
      { id: 'content', label: 'Auto Size to Content', checked: v.sizeMode === 'content', radio: true, run: () => setSize('content') },
      menuSeparator('s1'),
      ...Object.entries(SIZE_PRESETS).map(([id, [w, h]]) => ({ id, label: `${w} × ${h}`, checked: v.sizeMode === 'preset' && v.presetW === w && v.presetH === h, radio: true, run: () => setSize('preset', { presetW: w, presetH: h }) })),
      { id: 'custom', label: `Custom… (${v.customW} × ${v.customH})`, checked: v.sizeMode === 'custom', radio: true, run: () => void askCustom() },
      menuSeparator('s2'),
      { id: 'orient', label: v.landscape ? 'Orientation: Landscape → Portrait' : 'Orientation: Portrait → Landscape', run: () => set({ landscape: !v.landscape }) },
      menuSeparator('s3'),
      ...[100, 125, 150, 200].map((d) => ({ id: `dpi${d}`, label: `DPI ${d} %`, checked: v.dpi === d, radio: true, run: () => set({ dpi: d }) })),
    ];
  });
  const overlayMenu = useMenu(() => [
    { id: 'hover', label: 'Hovered Element Outline + Label', checked: v.showHover, run: () => set({ showHover: !v.showHover }) },
    { id: 'bounds', label: 'All Element Bounds', checked: v.showBounds, run: () => set({ showBounds: !v.showBounds }) },
    { id: 'grid', label: 'Grid Lines', checked: v.showGrid, run: () => set({ showGrid: !v.showGrid }) },
    { id: 'rulers', label: 'Crosshair + Pixel Coordinates', checked: v.showRulers, run: () => set({ showRulers: !v.showRulers }) },
  ]);
  const askCulture = async (): Promise<void> => {
    const r = await promptDialog({ title: 'Preview language', label: 'Culture tag (BCP-47), e.g. fa-IR', initial: v.culture || 'fa-IR' });
    if (r !== undefined) set({ culture: r.trim() });
  };
  const viewMenu = useMenu(() => [
    { id: 'th', label: overrides ? 'Theme' : 'Theme (needs a host with theme override)', disabled: !overrides, submenu: (['default', 'light', 'dark'] as const).map((t) => ({ id: `th-${t}`, label: t === 'default' ? 'Default (from XAML)' : t === 'light' ? 'Light' : 'Dark', checked: v.theme === t, radio: true, run: () => set({ theme: t }) })) },
    { id: 'fd', label: 'Flow Direction', submenu: (['default', 'ltr', 'rtl'] as const).map((f) => ({ id: `fd-${f}`, label: f === 'default' ? 'Default (from XAML)' : f === 'ltr' ? 'Left to Right' : 'Right to Left (Persian / Arabic)', checked: v.flow === f, radio: true, run: () => set({ flow: f }) })) },
    { id: 'lang', label: 'Language / Culture', submenu: [...CULTURES.map(([c, l]) => ({ id: `lg-${c || 'def'}`, label: l, checked: v.culture === c, radio: true, run: () => set({ culture: c }) })), menuSeparator('lg-s'), { id: 'lg-custom', label: 'Custom…', checked: !!v.culture && !CULTURES.some(([c]) => c === v.culture), run: () => void askCulture() }] },
  ]);

  const zoomLabel = v.zoomMode === 'fit' ? 'Fit' : v.zoomMode === 'custom' ? `${Math.round(v.zoom * 100)} %` : `${v.zoomMode} %`;
  const viewActive = v.theme !== 'default' || v.flow !== 'default' || !!v.culture;
  const off = !path;
  return (
    <div className="xp-bar" role="toolbar" aria-label="XAML preview">
      <IconButton icon="refresh" title="Refresh preview" shortcut={shortcutOf('xaml.preview.refresh')} size="sm" disabled={off} onClick={() => path && sessionManager.refresh(path, 'manual')} />
      <button className="btn" onClick={refreshMenu} title="Refresh mode">{MODE_LABEL[mode]} <UiIcon name="chevron-down" size={11} /></button>
      <span className="xp-sep" />
      <button className="btn" onClick={zoomMenu} title="Zoom (Ctrl+wheel, + / − / 0 / 1)" disabled={off}>{zoomLabel} <UiIcon name="chevron-down" size={11} /></button>
      <button className="btn" onClick={bgMenu} title="Background" disabled={off}>{compact ? 'Bg' : BG_LABEL[v.background]} <UiIcon name="chevron-down" size={11} /></button>
      <button className="btn" onClick={sizeMenu} title="Size and DPI" disabled={off}>Size / DPI <UiIcon name="chevron-down" size={11} /></button>
      <button className="btn" onClick={overlayMenu} title="Overlays" disabled={off}><UiIcon name="eye" size={13} /> <UiIcon name="chevron-down" size={11} /></button>
      <button className="btn" onClick={viewMenu} title="Theme, flow direction (RTL) and language of this preview" disabled={off} data-on={viewActive ? 1 : undefined}>{viewActive ? [v.flow !== 'default' ? v.flow.toUpperCase() : '', v.culture, v.theme !== 'default' ? v.theme : ''].filter(Boolean).join(' · ') : 'View'} <UiIcon name="chevron-down" size={11} /></button>
      <span className="xp-sep" />
      <IconButton icon="copy" title="Copy image" size="sm" onClick={() => void copyPreviewImage(path)} disabled={!hasImage} />
      <IconButton icon="download" title="Save PNG…" size="sm" onClick={() => void savePreviewPng(path)} disabled={!hasImage} />
      <IconButton icon="columns" title={split ? 'Close the preview next to the editor' : 'Open as split preview next to the editor'} size="sm" active={split} disabled={off} onClick={() => path && useSplitPreview.getState().toggle(path)} />
      {split && <IconButton icon={orient === 'side' ? 'arrow-down' : 'columns'} title={orient === 'side' ? 'Stack the preview below the editor' : 'Put the preview beside the editor'} size="sm" onClick={() => path && useSplitPreview.getState().toggleOrientation(path)} />}
      <IconButton icon="run" title="Restart host" size="sm" onClick={() => void previewHost.restart()} />
      <IconButton icon="settings" title="Preview settings" size="sm" onClick={() => void executeAction('settings.open', { page: 'xaml.preview.refresh' })} />
      <span style={{ flex: 1 }} />
      {demo && <span className="xp-badge" data-k="demo" title="Browser preview: a canvas approximation, not WPF">demo renderer</span>}
      {host !== 'ready' && host !== 'stopped' && <span className="xp-badge" data-k={host === 'starting' || host === 'restarting' ? undefined : 'err'}>{host === 'runtimeMissing' ? 'runtime missing' : host}</span>}
    </div>
  );
}
