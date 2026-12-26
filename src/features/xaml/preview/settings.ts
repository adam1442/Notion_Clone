import { getSetting } from '@/features/settings/api';
import type { SettingDefinition } from '@/features/settings/types';
import type { PreviewBackground } from './protocol';

export type RefreshMode = 'onSave' | 'onTypeDebounced' | 'manual';
export const SIZE_PRESETS: Record<string, [number, number]> = { '1280x720': [1280, 720], '1920x1080': [1920, 1080], '800x600': [800, 600], '1024x768': [1024, 768] };

const CAT = ['Editor', 'XAML Preview'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', group, ...extra });

export const PREVIEW_DEFINITIONS: SettingDefinition[] = [
  d('xaml.preview.enabled', 'boolean', true, 'Enable XAML preview', 'General', { description: 'Renders the active XAML file with the companion host (XamlPreviewHost.exe, WPF). The host only runs while a preview is visible.' }),
  d('xaml.preview.hostPath', 'path', '', 'Host executable', 'General', { description: 'Empty = <app folder>\\tools\\xaml-preview\\XamlPreviewHost.exe. Needs the .NET 8+ Desktop Runtime.' }),
  d('xaml.preview.autoOpen', 'boolean', false, 'Open the preview when a XAML file is opened', 'General'),
  d('xaml.preview.timeoutSeconds', 'number', 20, 'Render timeout', 'General', { min: 5, max: 120, step: 5, unit: 's', description: 'How long one render may take. The first render after the host starts always gets at least 60 s.' }),
  d('xaml.preview.idleStopMinutes', 'number', 5, 'Stop the host after N minutes without a visible preview', 'General', { min: 1, max: 120, step: 1, unit: 'min' }),
  d('xaml.preview.refresh', 'enum', 'onSave', 'Refresh mode', 'Refresh', { enum: ['onSave', 'onTypeDebounced', 'manual'], enumLabels: { onSave: 'On save', onTypeDebounced: 'While typing (debounced)', manual: 'Manual' }, description: 'Typing mode is treated as “On save” in Power Save Mode and for large files.' }),
  d('xaml.preview.debounceMs', 'number', 800, 'Typing debounce', 'Refresh', { min: 200, max: 5000, step: 100, unit: 'ms', visibleWhen: (g) => g('xaml.preview.refresh') === 'onTypeDebounced' }),
  d('xaml.preview.defaultSize', 'enum', '1280x720', 'Default size (when the XAML has none)', 'Layout', { enum: ['1280x720', '1920x1080', '1024x768', '800x600'] }),
  d('xaml.preview.defaultDpi', 'enum', '100', 'Default DPI scale (%)', 'Layout', { enum: ['100', '125', '150', '200'] }),
  d('xaml.preview.defaultBackground', 'enum', 'checker', 'Default background', 'Layout', { enum: ['checker', 'white', 'dark', 'transparent'] }),
  d('xaml.preview.overlays', 'boolean', true, 'Show hovered-element outline by default', 'Layout'),
  d('xaml.preview.imageCapMb', 'number', 48, 'Picture memory cap (all visible previews)', 'Memory', { min: 8, max: 512, step: 8, unit: 'MB', description: 'Decoded estimate (width × height × 4). Hidden previews keep only the compressed PNG (or nothing); Power Save Mode caps this at 16 MB.' }),
  d('xaml.preview.maxRenderSize', 'number', 4096, 'Maximum render size (DIPs per side)', 'Layout', { min: 256, max: 4096, step: 64 }),
  d('xaml.preview.designPromotion', 'boolean', true, 'Promote design-time d: attributes (d:Width, d:Text …)', 'Rendering'),
  d('xaml.preview.imageThresholdKb', 'number', 192, 'Images larger than this travel through a temp file', 'Rendering', { min: 32, max: 4096, step: 32, unit: 'KB' }),
  d('xaml.preview.loadAssemblies', 'boolean', false, 'Load project assemblies (experimental)', 'Project code', { experimental: true, description: 'Lets the preview resolve your own controls and view-models. This RUNS PROJECT CODE (static constructors, view-model constructors) inside the preview process; a one-time confirmation per workspace is required.' }),
];

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = getSetting<T>(key);
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
};

export const pvEnabled = (): boolean => read('xaml.preview.enabled', true);
export const pvHostPath = (): string => read('xaml.preview.hostPath', '').trim();
export const pvRefresh = (): RefreshMode => read<RefreshMode>('xaml.preview.refresh', 'onSave');
export const pvDebounce = (): number => read('xaml.preview.debounceMs', 800);
export const pvIdleMinutes = (): number => read('xaml.preview.idleStopMinutes', 5);
export const pvTimeoutSeconds = (): number => Math.min(120, Math.max(5, Number(read('xaml.preview.timeoutSeconds', 20)) || 20));
export const pvAutoOpen = (): boolean => read('xaml.preview.autoOpen', false);
export const pvLoadAssemblies = (): boolean => read('xaml.preview.loadAssemblies', false);
export const pvPromotion = (): boolean => read('xaml.preview.designPromotion', true);
export const pvMaxSize = (): number => read('xaml.preview.maxRenderSize', 4096);
export const pvThresholdKb = (): number => read('xaml.preview.imageThresholdKb', 192);
export const pvDefaultSize = (): [number, number] => SIZE_PRESETS[read('xaml.preview.defaultSize', '1280x720')] ?? [1280, 720];
export const pvDefaultDpi = (): number => Number(read('xaml.preview.defaultDpi', '100')) || 100;
export const pvDefaultBackground = (): PreviewBackground => read<PreviewBackground>('xaml.preview.defaultBackground', 'checker');
export const pvDefaultOverlays = (): boolean => read('xaml.preview.overlays', true);
export const pvImageCapMb = (): number => read('xaml.preview.imageCapMb', 48);
