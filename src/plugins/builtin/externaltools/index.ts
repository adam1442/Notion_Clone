import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.externaltools`: the feature itself lives in `features/externalTools` and stays lazy. */
export const activate = activateFeature(() => import('@/features/externalTools/register'));
