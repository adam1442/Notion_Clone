import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.assets`: the feature itself lives in `features/assets` and stays lazy. */
export const activate = activateFeature(() => import('@/features/assets/register'));
