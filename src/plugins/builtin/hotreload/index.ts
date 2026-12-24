import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.hotreload`: the feature itself lives in `features/hotreload` and stays lazy. */
export const activate = activateFeature(() => import('@/features/hotreload/register'));
