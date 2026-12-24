import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.scratch`: the feature itself lives in `features/scratch` and stays lazy. */
export const activate = activateFeature(() => import('@/features/scratch/register'));
