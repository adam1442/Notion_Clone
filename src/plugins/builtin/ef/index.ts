import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.ef`: the feature itself lives in `features/ef` and stays lazy. */
export const activate = activateFeature(() => import('@/features/ef/register'));
