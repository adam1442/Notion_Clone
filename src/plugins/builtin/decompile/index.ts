import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.decompile`: the feature itself lives in `features/decompile` and stays lazy. */
export const activate = activateFeature(() => import('@/features/decompile/register'));
