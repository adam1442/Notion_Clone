import type { Language } from '@/core/model/types';
import { translate, DIRECTION, type Translator } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';

/**
 * Editor extensions are created once per page. They read the active language lazily through
 * these helpers, so switching the language mid-session relabels menus, placeholders and
 * accessible names without destroying the editor (and without risking in-flight edits).
 */
export const getLanguage = (): Language => useSettingsStore.getState().language;
export const getDirection = (): 'ltr' | 'rtl' => DIRECTION[getLanguage()];
export const tEditor: Translator = (key, params) => translate(getLanguage(), key, params);
