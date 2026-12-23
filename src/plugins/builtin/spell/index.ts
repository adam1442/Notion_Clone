import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.spell`: the feature itself lives in `features/spell` and stays lazy. */
export const activate = activateFeature(() => import('@/features/spell/register'));
