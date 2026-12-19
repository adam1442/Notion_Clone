import { menuSeparator, type MenuItem } from '@/ui/menuStore';
import { openSettings } from '@/features/settings/dialogStore';
import { getDoc } from '@/features/editor/service/documents';
import { getDiagConfig } from './config';
import { getFileLevel, setFileLevel } from './highlightLevel';
import { HIGHLIGHT_LABELS, type HighlightLevel } from './types';

export const DIAGNOSTICS_SETTINGS_PAGE = 'Inspections & Diagnostics ▸ Display';
const LEVELS: readonly HighlightLevel[] = ['all', 'errors', 'syntax'];

export const modelUriOfPath = (path: string): string | null => getDoc(path)?.model.uri.toString() ?? null;

export function currentLevelOfPath(path: string): HighlightLevel {
  const uri = modelUriOfPath(path);
  return uri ? getFileLevel(uri, getDiagConfig().defaultLevel) : getDiagConfig().defaultLevel;
}

export function setLevelOfPath(path: string, level: HighlightLevel): void {
  const uri = modelUriOfPath(path);
  if (!uri) return;
  // Only deviations from the default are stored.
  setFileLevel(uri, level === getDiagConfig().defaultLevel ? null : level);
}

/** Radio items “All problems / Errors only / Syntax only” for a file (used by the status-bar widget and the tab context menu). */
export function highlightMenuItems(path: string, withSettings = true): MenuItem[] {
  const cur = currentLevelOfPath(path);
  const items: MenuItem[] = LEVELS.map((l) => ({ id: `hl-${l}`, label: HIGHLIGHT_LABELS[l], checked: cur === l, run: () => setLevelOfPath(path, l) }));
  if (withSettings) items.push(menuSeparator('hl-sep'), { id: 'hl-settings', label: 'Open Diagnostics Settings…', run: () => openSettings(DIAGNOSTICS_SETTINGS_PAGE) });
  return items;
}
