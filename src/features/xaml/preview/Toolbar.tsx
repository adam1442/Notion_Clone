import { useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { executeAction, shortcutOf } from '@/actions/registry';
import { getSetting, setSetting, useSetting } from '@/features/settings/api';
import { IconButton } from '@/ui/IconButton';
import { menuSeparator, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { UiIcon } from '@/ui/icons/UiIcon';
import { previewController } from './controller';
import { copyPreviewImage, savePreviewPng } from './exportImage';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import type { PreviewBackground } from './protocol';
import { SIZE_PRESETS, type RefreshMode } from './settings';
import { patchPreview, usePreview, type SizeMode, type ZoomMode } from './store';
import { useSplitPreview } from './split';

const MODE_LABEL: Record<RefreshMode, string> = { onSave: 'On save', onTypeDebounced: 'While typing', manual: 'Manual' };
const BG_LABEL: Record<PreviewBackground, string> = { checker: 'Checkerboard', white: 'White', dark: 'Dark', transparent: 'Transparent' };

function useMenu(build: () => MenuItem[]): (e: React.MouseEvent<HTMLButtonElement>) => void {
  return (e) => showMenuBelow(e.currentTarget, build());
}

const rerender = (): void => void previewController.refresh('settings');

export function PreviewToolbar({ compact }: { compact?: boolean }) {
  // Everything except the hover/caret uids (those change on every mouse move and must not re-render the toolbar).
  const s = usePreview(useShallow(({ hoverUid, caretUid, selectedUid, outlineUid, elements, index, ...rest }) => rest));
  const host = usePreviewHost((h) => h.state);
  const demo = usePreviewHost((h) => h.demo);
  const mode = useSetting<RefreshMode>('xaml.preview.refresh');
  const split = useSplitPreview((x) => (s.path ? x.has(s.path) : false));
  const barRef = useRef<HTMLDivElement>(null);

  const refreshMenu = useMenu(() => (['onSave', 'onTypeDebounced', 'manual'] as RefreshMode[]).map((m) => ({ id: m, label: MODE_LABEL[m], checked: mode === m, run: () => void setSetting('xaml.preview.refresh', m) })));
  const zoomMenu = useMenu(() => [
    ...([['fit', 'Fit to window'], ['100', '100 %'], ['200', '200 %']] as [ZoomMode, string][]).map(([m, l]) => ({ id: m, label: l, checked: s.zoomMode === m, run: () => patchPreview({ zoomMode: m }) })),
    menuSeparator('z1'),
    { id: 'in', label: 'Zoom in', run: () => patchPreview({ zoomMode: 'custom', zoom: Math.min(16, s.zoom * 1.25) }) },
    { id: 'out', label: 'Zoom out', run: () => patchPreview({ zoomMode: 'custom', zoom: Math.max(0.05, s.zoom / 1.25) }) },
  ]);
  const bgMenu = useMenu(() => (Object.keys(BG_LABEL) as PreviewBackground[]).map((b) => ({ id: b, label: BG_LABEL[b], checked: s.background === b, run: () => patchPreview({ background: b }) })));
  const sizeMenu = useMenu(() => {
    const setSize = (m: SizeMode, extra: Partial<typeof s> = {}): void => { patchPreview({ sizeMode: m, ...extra }); rerender(); };
    return [
      { id: 'doc', label: 'From XAML (Width/Height, d:DesignWidth/Height)', checked: s.sizeMode === 'doc', run: () => setSize('doc') },
      { id: 'content', label: 'Auto size to content', checked: s.sizeMode === 'content', run: () => setSize('content') },
      menuSeparator('s1'),
      ...Object.entries(SIZE_PRESETS).map(([id, [w, h]]) => ({ id, label: `${w} × ${h}`, checked: s.sizeMode === 'preset' && s.presetW === w && s.presetH === h, run: () => setSize('preset', { presetW: w, presetH: h }) })),
      { id: 'custom', label: `Custom… (${s.customW} × ${s.customH})`, checked: s.sizeMode === 'custom', run: () => void askCustom() },
      menuSeparator('s2'),
      { id: 'orient', label: s.landscape ? 'Orientation: landscape → portrait' : 'Orientation: portrait → landscape', run: () => { patchPreview({ landscape: !s.landscape }); rerender(); } },
      menuSeparator('s3'),
      ...[100, 125, 150, 200].map((d) => ({ id: `dpi${d}`, label: `DPI ${d} %`, checked: s.dpi === d, run: () => { patchPreview({ dpi: d }); rerender(); } })),
    ];
  });
  const askCustom = async (): Promise<void> => {
    const { promptSize } = await import('./sizeDialog');
    const r = await promptSize(s.customW, s.customH);
    if (r) {
      patchPreview({ sizeMode: 'custom', customW: r[0], customH: r[1] });
      rerender();
    }
  };
  const overlayMenu = useMenu(() => [
    { id: 'hover', label: 'Hovered element outline + label', checked: s.showHover, run: () => patchPreview({ showHover: !s.showHover }) },
    { id: 'bounds', label: 'All element bounds', checked: s.showBounds, run: () => patchPreview({ showBounds: !s.showBounds }) },
    { id: 'grid', label: 'Grid lines', checked: s.showGrid, run: () => patchPreview({ showGrid: !s.showGrid }) },
    { id: 'rulers', label: 'Crosshair + pixel coordinates', checked: s.showRulers, run: () => patchPreview({ showRulers: !s.showRulers }) },
  ]);

  const zoomLabel = s.zoomMode === 'fit' ? 'Fit' : s.zoomMode === 'custom' ? `${Math.round(s.zoom * 100)} %` : `${s.zoomMode} %`;
  return (
    <div className="xp-bar" ref={barRef} role="toolbar" aria-label="XAML preview">
      <IconButton icon="refresh" title="Refresh preview" shortcut={shortcutOf('xaml.preview.refresh')} size="sm" onClick={() => void previewController.refresh('manual')} />
      <button className="btn" onClick={refreshMenu} title="Refresh mode">{MODE_LABEL[mode]} <UiIcon name="chevron-down" size={11} /></button>
      <span className="xp-sep" />
      <button className="btn" onClick={zoomMenu} title="Zoom (Ctrl+wheel)">{zoomLabel} <UiIcon name="chevron-down" size={11} /></button>
      <button className="btn" onClick={bgMenu} title="Background">{compact ? 'Bg' : BG_LABEL[s.background]} <UiIcon name="chevron-down" size={11} /></button>
      <button className="btn" onClick={sizeMenu} title="Size and DPI">Size / DPI <UiIcon name="chevron-down" size={11} /></button>
      <button className="btn" onClick={overlayMenu} title="Overlays"><UiIcon name="eye" size={13} /> <UiIcon name="chevron-down" size={11} /></button>
      <span className="xp-sep" />
      <IconButton icon="copy" title="Copy image" size="sm" onClick={() => void copyPreviewImage()} disabled={!s.image} />
      <IconButton icon="download" title="Save PNG…" size="sm" onClick={() => void savePreviewPng()} disabled={!s.image} />
      <IconButton icon="columns" title={split ? 'Close split preview' : 'Open as split preview next to the editor'} size="sm" active={split} onClick={() => void executeAction('xaml.preview.split')} />
      <IconButton icon="run" title="Restart host" size="sm" onClick={() => void previewHost.restart()} />
      <IconButton icon="settings" title="Preview settings" size="sm" onClick={() => void executeAction('settings.open', { page: 'xaml.preview.refresh' })} />
      <span style={{ flex: 1 }} />
      {demo && <span className="xp-badge" data-k="demo" title="Browser preview: a canvas approximation, not WPF">demo renderer</span>}
      {host !== 'ready' && host !== 'stopped' && <span className="xp-badge" data-k={host === 'starting' || host === 'restarting' ? undefined : 'err'}>{host === 'runtimeMissing' ? 'runtime missing' : host}</span>}
    </div>
  );
}

void getSetting;
