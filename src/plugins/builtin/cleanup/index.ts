import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.cleanup`: the feature itself lives in `features/cleanup` and stays lazy. */
export const activate = activateFeature(() => import('@/features/cleanup/register'));
