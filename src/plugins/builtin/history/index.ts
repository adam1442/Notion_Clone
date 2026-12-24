import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.history`: the feature itself lives in `features/history` and stays lazy. */
export const activate = activateFeature(() => import('@/features/history/register'));
