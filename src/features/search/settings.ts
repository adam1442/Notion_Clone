import { useSettings } from '@/state/settings.store';
import { TODO_SETTING_DEFS } from './panels/todoStore';

/** Setting definitions for agent 8's Settings UI (values live in `useSettings.values[key]`). */
export const SEARCH_SETTING_DEFS = [
  { key: 'search.maxResults', title: 'Find in Files: maximum results', type: 'number', default: 20000, min: 100, max: 200000 },
  { key: 'search.maxFileSizeMb', title: 'Find in Files: skip files larger than (MB)', type: 'number', default: 2, min: 0.1, max: 200 },
  { key: 'search.respectGitignore', title: 'Find in Files: respect .gitignore', type: 'boolean', default: true },
  { key: 'ui.mainMenuSeparateToolbar', title: 'Show main menu in a separate toolbar', type: 'boolean', default: false },
  ...TODO_SETTING_DEFS,
] as const;

const num = (k: string, d: number): number => { const v = useSettings.getState().values[k]; return typeof v === 'number' && v > 0 ? v : d; };
export const searchLimits = (): { maxResults: number; maxFileBytes: number } => ({ maxResults: num('search.maxResults', 20000), maxFileBytes: Math.round(num('search.maxFileSizeMb', 2) * 1024 * 1024) });
