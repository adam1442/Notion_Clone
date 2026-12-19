import { toolWindows } from '@/shell/toolWindows';
import { registerSettings } from '@/features/settings/registry';
import type { SettingDefinition } from '@/features/settings/types';
import { registerBookmarkActions } from './actions';
import { installBookmarkGutter } from './gutter';
import { bookmarksProvider } from './searchProvider';
import { wireBookmarkPersistence } from './store';

const CAT = ['Editor', 'Bookmarks'];
const def = (key: string, def: boolean, title: string, description: string): SettingDefinition => ({ key, type: 'boolean', default: def, title, description, category: CAT, scope: 'app' });
/** `bookmarks.*` */
const BOOKMARK_SETTINGS: SettingDefinition[] = [
  def('bookmarks.showGutterIcons', true, 'Show bookmark icons in the gutter', 'Drawn in the right lane of the glyph margin (breakpoints use the left lane).'),
  def('bookmarks.wrapAround', true, 'Wrap around at the first / last bookmark', 'Next / Previous Bookmark continue from the other end of the list.'),
  def('bookmarks.confirmDeleteAll', true, 'Confirm “Delete All Bookmarks”', 'Ask before the tool window / action removes every bookmark of the workspace.'),
];

registerSettings(BOOKMARK_SETTINGS);
registerBookmarkActions();
installBookmarkGutter();
wireBookmarkPersistence();
toolWindows.register({ id: 'bookmarks', category: 'Code', defaultVisible: false, description: 'Bookmarks and breakpoints list.', title: 'Bookmarks', icon: 'star', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 240, component: () => import('./BookmarksPanel') });

/** Lazy: the search controller (and its providers) is only evaluated when Search Everywhere is first needed or this idle import settles. */
void import('@/features/search/controller').then(({ ALL_ORDER, PROVIDERS }) => {
  if (ALL_ORDER.includes('bookmarks')) return;
  PROVIDERS.bookmarks = bookmarksProvider;
  ALL_ORDER.splice(Math.max(0, ALL_ORDER.indexOf('text')), 0, 'bookmarks');
});
