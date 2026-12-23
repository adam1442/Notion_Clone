import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.mvvm`: the feature itself lives in `features/mvvm` and stays lazy. */
export const activate = activateFeature(() => import('@/features/mvvm/register'));
