import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.profiler`: the feature itself lives in `features/profiler` and stays lazy. */
export const activate = activateFeature(() => import('@/features/profiler/register'));
