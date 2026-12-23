import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.performance`: the feature itself lives in `features/performance` and stays lazy. */
export const activate = activateFeature(() => import('@/features/performance/register'));
